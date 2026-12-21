"""Build Hollowmere's 3D assets with Blender and export them for the browser.

    pip install bpy==5.3.1            # Blender as a Python module (needs Python 3.13)
    python blender/build.py           # writes client/assets/*.glb + manifest.json

or, with a Blender install:

    blender -b -P blender/build.py -- [options]

Options:
    --out DIR        where the .glb files and manifest go (default: client/assets)
    --blend FILE     also save the generated scene as a .blend you can open and edit
    --preview DIR    render a Cycles preview PNG of every asset (slow-ish, CPU)
    --only a,b       preview only these assets
    --no-sky         keep the existing sky.jpg instead of rendering it again
    --no-bake        keep the existing baked textures in tex/ instead of baking again

Models go to <out>/<group>.glb (characters, city, ground, buildings, clutter);
the sky and baked textures go to <out>/tex/. manifest.json lists them all with
content hashes, so browsers cache them until they change.

Every asset has a triangle budget. The build fails if one is exceeded, so the
world stays light enough to run well in a browser on modest hardware.
"""
import argparse
import hashlib
import json
import math
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from hmkit import architecture, buildings, characters, clutter, core, ground, props, sky  # noqa: E402

# Triangle budgets per asset (a whole asset, all its parts). The full city is
# drawn at once, so these add up: keep the total under ~250k triangles.
BUDGETS = {
    "knight": 14000,
    "traveller": 2500,
    "gate": 9000,
    "cathedral": 32000,
    "market_stall": 1600,
    "pool_rim": 3000,
    "server_rack": 300,
    "antenna": 9000,
    "shrine": 12000,
    "well": 3500,
    "shop": 6500,
    "home": 9000,
    "lamp": 900,
    "inscription_stone": 400,
    "tower_crown": 1200,
    **{f"curio_{k}": 3500 for k in props.CURIOSITY_KINDS},
    **{f"item_{k}": 900 for k in props.ITEM_KINDS},
    **ground.BUDGETS,
    **buildings.BUDGETS,
    **clutter.BUDGETS,
}
TOTAL_BUDGET = 260000
MAX_FILE_MB = 6.0


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=str(HERE.parent / "client" / "assets"))
    ap.add_argument("--blend", default=None)
    ap.add_argument("--preview", default=None)
    ap.add_argument("--only", default=None)
    ap.add_argument("--no-sky", action="store_true")
    ap.add_argument("--no-bake", action="store_true")
    return ap.parse_args(argv)


def build(tex_dir, bake=True):
    core.reset_scene()
    masonry, masonry_n = core.masonry_textures()
    hammered = core.hammered_textures()
    kit = {"masonry": masonry, "masonry_n": masonry_n, "hammered": hammered, "tex_dir": tex_dir}
    if bake:
        tex_dir.mkdir(parents=True, exist_ok=True)
        for mod in (ground, buildings, clutter):
            for name, path in mod.bake_textures(tex_dir).items():
                print(f"  baked {name}: {Path(path).name}")
    colls = {name: core.collection(name) for name in ("characters", "city", "ground", "buildings", "clutter")}
    groups = {
        "characters": {
            "knight": characters.build_knight(colls["characters"], hammered),
            "traveller": characters.build_traveller(colls["characters"]),
        },
        "city": {**architecture.build_all(colls["city"], masonry, masonry_n, hammered), **props.build_all(colls["city"], masonry, masonry_n)},
        "ground": ground.build_all(colls["ground"], kit),
        "buildings": buildings.build_all(colls["buildings"], kit),
        "clutter": clutter.build_all(colls["clutter"], kit),
    }
    roots, where = {}, {}
    for group, made in groups.items():
        for name, root in made.items():
            if name in roots:
                raise SystemExit(f"two assets are named {name}")
            roots[name] = root
            where[name] = group
    # Every root sits at the origin (the client places copies itself and
    # ignores the root's own transform); hm_index keeps the build order.
    for i, (name, root) in enumerate(roots.items()):
        root.location = core.to_bl((0, 0, 0))
        root["hm_index"] = i
    return roots, {g: colls[g] for g, made in groups.items() if made}, where


def check_budgets(roots):
    report = {}
    over = []
    for name, root in roots.items():
        tris = core.triangles(root)
        budget = BUDGETS.get(name)
        report[name] = {"triangles": tris, "budget": budget}
        if budget is None:
            over.append(f"{name}: no budget declared")
        elif tris > budget:
            over.append(f"{name}: {tris} triangles > budget {budget}")
    total = sum(r["triangles"] for r in report.values())
    if total > TOTAL_BUDGET:
        over.append(f"total {total} triangles > {TOTAL_BUDGET}")
    return report, total, over


def export(colls, roots, out):
    out.mkdir(parents=True, exist_ok=True)
    files = {}
    for name, coll in colls.items():
        path = out / f"{name}.glb"
        core.export_glb(coll, path)
        data = path.read_bytes()
        mb = len(data) / 1e6
        if mb > MAX_FILE_MB:
            raise SystemExit(f"{path.name} is {mb:.1f} MB, over the {MAX_FILE_MB} MB limit")
        files[name] = {"url": f"assets/{path.name}?v={hashlib.sha1(data).hexdigest()[:10]}", "bytes": len(data)}
    return files


def texture_files(tex_dir):
    out = {}
    for path in sorted(tex_dir.glob("*")) if tex_dir.exists() else []:
        if path.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"):
            data = path.read_bytes()
            out[path.stem] = {"url": f"assets/tex/{path.name}?v={hashlib.sha1(data).hexdigest()[:10]}", "bytes": len(data)}
    return out


def preview(roots, names, outdir):
    outdir.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = 560
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("preview") if not scene.world else scene.world
    scene.world = world
    world.color = (0.012, 0.014, 0.022)
    cam = bpy.data.objects.new("PreviewCam", bpy.data.cameras.new("PreviewCam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    lights = []
    for nm, energy, color, pos in (
        ("key", 900, (1.0, 0.92, 0.85), (-0.7, 0.9, 1.0)),
        ("rim", 1200, (0.45, 0.95, 1.0), (1.0, 0.6, -1.0)),
        ("ember", 500, (1.0, 0.2, 0.25), (0.9, 0.2, 0.9)),
    ):
        ld = bpy.data.lights.new(nm, "AREA")
        ld.energy = energy
        ld.color = color
        ld.size = 3
        lo = bpy.data.objects.new(nm, ld)
        scene.collection.objects.link(lo)
        lights.append((lo, Vector(pos)))
    for name in names:
        root = roots[name]
        for other in roots.values():
            for o in [other, *other.children_recursive]:
                o.hide_render = other is not root
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ Vector(c) for o in root.children_recursive if o.type == "MESH" for c in o.bound_box]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        centre = (lo + hi) / 2
        size = max((hi - lo).length, 0.5)
        # three.js front (+z) is blender -y: look from the front-right, a little above
        d = Vector((0.55, -1.0, 0.38)).normalized()
        cam.location = centre + d * size * 1.25
        cam.data.lens = 50
        cam.data.clip_end = size * 10
        cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
        for lobj, rel in lights:
            lobj.location = centre + Vector((rel.x, -rel.z, rel.y)) * size * 1.4
            lobj.rotation_euler = (centre - lobj.location).to_track_quat("-Z", "Y").to_euler()
            lobj.data.energy = {"key": 900, "rim": 1200, "ember": 500}[lobj.name] * (size / 3) ** 2
        scene.render.filepath = str(outdir / f"{name}.png")
        bpy.ops.render.render(write_still=True)


def main():
    args = parse_args()
    t0 = time.time()
    out = Path(args.out)
    tex_dir = out / "tex"
    roots, colls, where = build(tex_dir, bake=not args.no_bake)
    report, total, over = check_budgets(roots)
    width = max(len(n) for n in report)
    for name, r in report.items():
        print(f"  {name:<{width}}  {r['triangles']:>6} / {r['budget']} triangles")
    print(f"  {'TOTAL':<{width}}  {total:>6} / {TOTAL_BUDGET}")
    if over:
        raise SystemExit("Over budget:\n  " + "\n  ".join(over))
    files = export(colls, roots, out)
    for stale in out.glob("*.glb"):
        if stale.stem not in files:
            stale.unlink()
    if not args.no_sky:
        tex_dir.mkdir(parents=True, exist_ok=True)
        t1 = time.time()
        sky.render_sky(tex_dir / "sky.jpg")
        print(f"  rendered sky.jpg in {time.time() - t1:.1f}s")
    textures = texture_files(tex_dir)
    manifest = {
        "generator": "blender/build.py",
        "blender": bpy.app.version_string,
        "files": {k: v["url"] for k, v in files.items()},
        "bytes": {k: v["bytes"] for k, v in files.items()},
        "assets": {n: {"file": where[n], "triangles": r["triangles"]} for n, r in report.items()},
        "totalTriangles": total,
        "textures": {k: v["url"] for k, v in textures.items()},
        "textureBytes": {k: v["bytes"] for k, v in textures.items()},
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    for k, v in files.items():
        print(f"  wrote {k}.glb  {v['bytes'] / 1e6:.2f} MB")
    print(f"  textures: {len(textures)} files, {sum(v['bytes'] for v in textures.values()) / 1e6:.2f} MB")
    if args.blend:
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(args.blend).resolve()), compress=True)
        print(f"  saved {args.blend}")
    if args.preview:
        names = args.only.split(",") if args.only else list(roots)
        preview(roots, names, Path(args.preview))
        print(f"  previews in {args.preview}")
    print(f"done in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
