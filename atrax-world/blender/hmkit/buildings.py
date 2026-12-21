"""Hollowmere's city blocks: the tenements, towers and ruins between the landmarks.

Interface used by blender/build.py:
    BUDGETS                    triangle budget per asset this module builds
    build_all(coll, kit)       the building kit (exported as client/assets/buildings.glb)
    bake_textures(tex_dir)     the facade, wall and roof textures (client/assets/tex)

Facades are baked, not modelled on every building. bake_textures() models one
high-detail facade tile per style (gothic ashlar with pointed-arch windows;
brutalist-gothic concrete with deep rectangular windows), bakes it in Cycles
onto a plane (tangent-space normal, AO, material masks) and composes the
albedo, normal and window-mask images with numpy:

    facade_<style>_albedo/_normal/_mask   one tile = 8 m x 8 m: 4 bays of 2 m,
                                          2 storeys of 4 m; mask white on glass
    facade_<style>_plain_albedo/_normal   the same wall without windows, 4 m tile
    roof_slate_albedo/_normal             slates (and lead), 2 m tile

The kit's walls are UV'd in metres so any wall whose corners sit on even metres
gets whole windows: u = metres along the wall / 8 (to the right, seen from
outside), v = height / 8. Faces that should show plain wall (buttresses,
gables, chimneys, parapets) carry u + PLAIN_FLAG and are UV'd for the 4 m plain
tile; the client's facade shader picks the plain textures for them. On the
dark material (slate, lead, iron) the same flag means bare metal, no slates.

Every model stands on y = 0, centred on x = z = 0, front toward +z, with its
footprint in multiples of 4 m. The client (client/buildings.js) can raise
everything above SPLIT_Y by whole storeys (a vertex-shader lift), so nothing
but vertical walls, pipes and buttresses may cross y = SPLIT_Y.
"""
import math
from pathlib import Path

import bmesh
import bpy
import numpy as np

from .architecture import arch_curve, arch_frame, arch_outline, pinnacle
from .core import M, Part, _fbm_tile, box, cone, cyl, empty, glow, hexrgb, material, prism, sphere, torus, tube, xf

FACADE_TILE = 8.0
PLAIN_TILE = 4.0
SLATE_TILE = 2.0
PLAIN_FLAG = 1000.0
SPLIT_Y = 6.0
STOREY = 4.0

# ================================================================ baking

_CLASS_A = {"glass": (1, 0, 0), "iron": (0, 1, 0), "trim": (0, 0, 1)}


class Tile:
    """The pieces of one high-detail tile, in tile space: x right, y up, z out
    of the wall, metres. The tile covers x 0..w, y 0..h and must repeat: the
    bake surrounds it with copies of itself."""

    def __init__(self, w, h, seed):
        self.w, self.h = w, h
        self.rng = np.random.default_rng(seed)
        self.items = []
        # a dark backstop, so every bake ray hits something
        self.add(box(w, h, 0.02), "mortar", M((w / 2, h / 2, -0.5)), tint=0.0)

    def add(self, piece, cls, matrix=None, tint=None):
        if matrix is not None:
            xf(piece, matrix)
        self.items.append((piece, cls, float(self.rng.uniform(0, 1) if tint is None else tint)))

    def shim(self, cls, tint=None):
        tile = self

        class _S:
            def add(self, piece, mat=None, matrix=None, smooth=False):
                tile.add(piece, cls, matrix, tint)

        return _S()


def _emit_mat(name, rgb=None, height=False):
    """An emission-only material for ID bakes. With height=True the blue
    channel is the surface's depth (z + 0.5), for cavity and streaks."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    comb = nt.nodes.new("ShaderNodeCombineColor")
    nt.links.new(comb.outputs["Color"], em.inputs["Color"])
    comb.inputs["Red"].default_value, comb.inputs["Green"].default_value, comb.inputs["Blue"].default_value = rgb
    if height:
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        add = nt.nodes.new("ShaderNodeMath")
        add.operation = "ADD"
        add.inputs[1].default_value = 0.5
        nt.links.new(geo.outputs["Position"], sep.inputs["Vector"])
        nt.links.new(sep.outputs["Z"], add.inputs[0])
        nt.links.new(add.outputs["Value"], comb.inputs["Blue"])
    return m


def _bake(tile, res, ao_samples=16, threads=3):
    """Bake a tile: returns float arrays (res x res, row 0 = bottom) for
    pass A (glass, iron, trim), pass B (tint, mortar, height), normal, AO."""
    scene = bpy.context.scene
    prev_engine = scene.render.engine
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = threads
    made = {"objects": [], "meshes": [], "materials": [], "images": []}

    # the high-detail pieces, one material slot per (class, tint level)
    levels = 8
    p = Part("_bake_hi")
    slots = {}
    for piece, cls, tint in tile.items:
        key = (cls, min(levels - 1, int(tint * levels)))
        if key not in slots:
            slots[key] = bpy.data.materials.new(f"_bk_{cls}_{key[1]}")
            made["materials"].append(slots[key])
        p.add(piece, slots[key])
    me = bpy.data.meshes.new("_bake_hi")
    p.bm.to_mesh(me)
    p.bm.free()
    made["meshes"].append(me)
    keys = list(slots)
    mats_a, mats_b = [], []
    for cls, lvl in keys:
        mats_a.append(_emit_mat(f"_a_{cls}{lvl}", _CLASS_A.get(cls, (0, 0, 0))))
        mats_b.append(_emit_mat(f"_b_{cls}{lvl}", ((lvl + 0.5) / levels, 1.0 if cls == "mortar" else 0.0, 0.0), height=True))
    made["materials"] += mats_a + mats_b
    for m in mats_a:
        me.materials.append(m)
    his = []
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            o = bpy.data.objects.new(f"_bake_hi_{dx}_{dy}", me)
            o.location = (dx * tile.w, dy * tile.h, 0)
            scene.collection.objects.link(o)
            his.append(o)
    made["objects"] += his

    # the low plane, behind everything: the bake casts from 0.8 m in front of the wall
    lo_me = bpy.data.meshes.new("_bake_lo")
    lo_me.from_pydata([(0, 0, -0.6), (tile.w, 0, -0.6), (tile.w, tile.h, -0.6), (0, tile.h, -0.6)], [], [(0, 1, 2, 3)])
    uvl = lo_me.uv_layers.new(name="UVMap")
    for li, (u, v) in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uvl.data[li].uv = (u, v)
    made["meshes"].append(lo_me)
    lo = bpy.data.objects.new("_bake_lo", lo_me)
    scene.collection.objects.link(lo)
    made["objects"].append(lo)
    lo_mat = bpy.data.materials.new("_bake_lo")
    made["materials"].append(lo_mat)
    lo_me.materials.append(lo_mat)
    tex_node = lo_mat.node_tree.nodes.new("ShaderNodeTexImage")
    lo_mat.node_tree.nodes.active = tex_node

    for o in scene.objects:
        o.select_set(False)
    for o in his:
        o.select_set(True)
    lo.select_set(True)
    bpy.context.view_layer.objects.active = lo
    bk = scene.render.bake
    bk.use_selected_to_active = True
    bk.cage_extrusion = 1.4
    bk.max_ray_distance = 0.0
    bk.margin = 0
    bk.use_clear = True

    def run(kind, samples, **kw):
        img = bpy.data.images.new(f"_bake_{kind}", res, res, alpha=False, float_buffer=True)
        img.colorspace_settings.name = "Non-Color"
        made["images"].append(img)
        tex_node.image = img
        scene.cycles.samples = samples
        bpy.ops.object.bake(type=kind, **kw)
        return np.array(img.pixels[:], dtype=np.float32).reshape(res, res, 4)[..., :3]

    out = {}
    out["size"] = tile.w
    out["A"] = run("EMIT", 4)
    for i, m in enumerate(mats_b):
        me.materials[i] = m
    out["B"] = run("EMIT", 4)
    out["N"] = run("NORMAL", 4, normal_space="TANGENT")
    if scene.world is None:
        scene.world = bpy.data.worlds.new("_bake_world")
    scene.world.light_settings.distance = 0.7
    out["AO"] = run("AO", ao_samples)[..., 0]

    for o in made["objects"]:
        bpy.data.objects.remove(o)
    for me_ in made["meshes"]:
        bpy.data.meshes.remove(me_)
    for m in made["materials"]:
        bpy.data.materials.remove(m)
    for im in made["images"]:
        bpy.data.images.remove(im)
    scene.render.engine = prev_engine
    return out


def _down(a, k=2):
    """Box-filter downsample by k (keeps the tile seamless)."""
    if k == 1:
        return a
    h, w = a.shape[:2]
    return a.reshape(h // k, k, w // k, k, *a.shape[2:]).mean(axis=(1, 3))


def _blur(a, r):
    """A cheap wrap-around blur (three box passes)."""
    for _ in range(3):
        acc = np.zeros_like(a)
        for d in range(-r, r + 1):
            acc += np.roll(a, d, axis=0)
        a = acc / (2 * r + 1)
        acc = np.zeros_like(a)
        for d in range(-r, r + 1):
            acc += np.roll(a, d, axis=1)
        a = acc / (2 * r + 1)
    return a


def _resample(a, n):
    """Nearest-ish resample of a square tileable array to n x n."""
    m = a.shape[0]
    idx = (np.arange(n) * m // n) % m
    return a[idx][:, idx]


def _trail(src, length, decay, up=False):
    """A fading trail from every source pixel, downward (rain runs) or upward
    (soot). Row 0 is the bottom of the tile; wraps, so the tile stays seamless."""
    out = src.copy()
    run = src.copy()
    step = 1 if up else -1
    for _ in range(length):
        run = np.roll(run, step, axis=0) * decay
        out = np.maximum(out, run)
    return out


def _save_jpg(path, rgb, quality, srgb):
    n_h, n_w = rgb.shape[:2]
    if rgb.ndim == 2:
        rgb = np.repeat(rgb[..., None], 3, axis=-1)
    img = bpy.data.images.new("_out", n_w, n_h, alpha=False)
    img.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
    rgba = np.concatenate([np.clip(rgb, 0, 1), np.ones((n_h, n_w, 1))], axis=-1).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(path)
    img.file_format = "JPEG"
    img.save(filepath=str(path), quality=quality)
    bpy.data.images.remove(img)
    return str(path)


def _normal_out(baked, detail=None, strength=1.0):
    """Baked tangent normal (0..1 encoded), optionally with fine detail mixed in (height field)."""
    n = baked * 2 - 1
    if detail is not None:
        dx = (np.roll(detail, -1, axis=1) - np.roll(detail, 1, axis=1)) * strength
        dy = (np.roll(detail, -1, axis=0) - np.roll(detail, 1, axis=0)) * strength
        n = n + np.stack([-dx, -dy, np.zeros_like(dx)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-6
    return n * 0.5 + 0.5


# ---------------------------------------------------------------- tiles

def _ashlar(t, x0, x1, y0, y1, holes, course=0.5, block=1.0, joint=0.022):
    """Coursed ashlar between x0..x1, y0..y1 with rectangular holes (x0, x1, y0, y1)
    for the windows; a mortar bed sits 4 cm behind the block faces. Each course
    is periodic over the tile (its blocks partition one tile width)."""
    rng = t.rng
    W = x1 - x0
    rows = int(round((y1 - y0) / course))
    for r in range(rows):
        ya, yb = y0 + r * course, y0 + (r + 1) * course
        off = (r % 2) * block * 0.5
        n = int(round(W / block))
        lens = block * (1 + rng.uniform(-0.25, 0.25, n) * (rng.uniform(0, 1, n) < 0.4))
        lens *= W / lens.sum()
        cuts = []
        for hx0, hx1, hy0, hy1 in holes:
            if min(yb, hy1) - max(ya, hy0) > 0.1:
                cuts += [(hx0 + k * W, hx1 + k * W) for k in (-1, 0, 1)]
        xa = x0 + off
        for ln in lens:
            segs = [(xa, xa + ln)]
            for cx0, cx1 in cuts:
                nxt = []
                for s0, s1 in segs:
                    if cx1 <= s0 or cx0 >= s1:
                        nxt.append((s0, s1))
                        continue
                    if cx0 > s0:
                        nxt.append((s0, cx0))
                    if cx1 < s1:
                        nxt.append((cx1, s1))
                segs = nxt
            for s0, s1 in segs:
                if s1 - s0 < 0.07:
                    continue
                d = 0.2
                piece = box(s1 - s0 - joint, course - joint, d, bev=0.018)
                m = M(((s0 + s1) / 2, (ya + yb) / 2, -d / 2 + rng.uniform(-0.008, 0.01)), (rng.uniform(-0.01, 0.01), rng.uniform(-0.012, 0.012), rng.uniform(-0.004, 0.004)))
                t.add(piece, "wall", m)
            xa += ln
    # the mortar bed, holed (a little inside the cut) where the windows are
    _bed(t, x0, x1, y0, y1, [(a + 0.03, b - 0.03, c + 0.03, d - 0.03) for a, b, c, d in holes], z=-0.04)


def _bed(t, x0, x1, y0, y1, holes, z):
    ys = sorted({y0, y1, *[max(y0, min(y1, h[2])) for h in holes], *[max(y0, min(y1, h[3])) for h in holes]})
    for ya, yb in zip(ys, ys[1:]):
        if yb - ya < 1e-4:
            continue
        cuts = sorted((hx0, hx1) for hx0, hx1, hy0, hy1 in holes if hy0 < yb - 1e-4 and hy1 > ya + 1e-4)
        xa = x0
        for cx0, cx1 in cuts + [(x1, x1)]:
            if cx0 - xa > 1e-4:
                t.add(box(cx0 - xa, yb - ya, 0.02), "mortar", M(((xa + cx0) / 2, (ya + yb) / 2, z - 0.01)), tint=0.5)
            xa = max(xa, cx1)


def _lattice(t, cx, y0, w, top, spacing=0.2, z=-0.205):
    """Diamond lead cames over a pane (the frame hides their ends)."""
    span = (max(w, top - y0) + 0.4) * 1.5
    yc = (y0 + top) / 2
    for a in (math.radians(62), math.radians(118)):
        nx, ny = -math.sin(a), math.cos(a)
        n = int(span / spacing / 2) + 1
        for k in range(-n, n + 1):
            t.add(box(span, 0.014, 0.014), "iron", M((cx + nx * k * spacing, yc + ny * k * spacing, z), (0, 0, a)), tint=0.4)


def _gothic_window(t, cx, y0, w, h, spring, blind=False, tracery=True):
    """A pointed window: quoined jambs, voussoirs, a flat spandrel stone to the
    rectangle (x cx +- hw_rect, y y0-0.16 .. rect_top) the ashlar is cut around."""
    vt = 0.2
    w_out = w + 2 * vt
    h_out = h + vt * 1.05
    # jamb quoins, alternating long and short
    n_q = max(2, int(round(spring / 0.5)))
    qh = spring / n_q
    for s in (-1, 1):
        for k in range(n_q):
            wq = vt + (0.08 if (k + (s > 0)) % 2 else 0.0)
            xq = cx + s * (w / 2 + wq / 2)
            t.add(box(wq - 0.02, qh - 0.02, 0.26, bev=0.02), "trim", M((xq, y0 + qh * (k + 0.5), -0.1)))
    # voussoirs around the arch
    curve = arch_curve(w, h, spring, 7)
    for i in range(len(curve) - 1):
        (x0_, y0_), (x1_, y1_) = curve[i], curve[i + 1]
        dx, dy = x1_ - x0_, y1_ - y0_
        ln = math.hypot(dx, dy)
        ox, oy = dy / ln, -dx / ln
        mx, my = (x0_ + x1_) / 2 + ox * vt / 2, (y0_ + y1_) / 2 + oy * vt / 2
        t.add(box(ln * 1.08, vt, 0.26, bev=0.02), "trim", M((cx + mx, y0 + my, -0.1), (0, 0, math.atan2(dy, dx))))
    # the spandrel stone, flush with the ashlar, from the voussoirs out to the rectangle
    border = 0.12
    rect_top = math.ceil((y0 + h_out + border) / 0.5 - 1e-6) * 0.5
    arch_frame(t.shim("wall"), None, w_out - 0.04, h_out - 0.02, spring, border, 0.2, M((cx, y0, -0.1)), n=8, sill=False, top_border=rect_top - y0 - (h_out - 0.02))
    # hood mould over the arch, with label stops
    hc = arch_curve(w_out + 0.12, h_out + 0.1, spring, 10)
    pts = [(cx + x, y0 + y, 0.06) for x, y in hc]
    t.add(tube(pts, [0.055] * len(pts), 6), "trim", None, tint=0.3)
    for s in (-1, 1):
        t.add(box(0.16, 0.2, 0.14, bev=0.03), "trim", M((cx + s * (w_out / 2 + 0.06), y0 + spring - 0.08, 0.05)), tint=0.3)
    # sill with a drip
    t.add(box(w_out + 0.22, 0.13, 0.36, bev=0.025), "trim", M((cx, y0 - 0.065, 0.02)))
    t.add(box(w + 0.1, 0.05, 0.3), "trim", M((cx, y0 + 0.02, -0.1)))
    if blind:
        # bricked up: small dark blocks in the opening
        for k in range(int(h / 0.25)):
            yy = y0 + 0.125 + k * 0.25
            t.add(box(w + 0.04, 0.23, 0.1, bev=0.01), "wall", M((cx, yy, -0.16)), tint=0.05)
        return rect_top
    # glass, leading, mullion and a little tracery
    t.add(prism(arch_outline(w + 0.06, h + 0.04, spring, 8), 0.02), "glass", M((cx, y0 - 0.02, -0.22)))
    _lattice(t, cx, y0, w, y0 + h, 0.19)
    if tracery:
        rise = (h - spring) * 0.55
        t.add(box(0.08, spring, 0.14, bev=0.015), "trim", M((cx, y0 + spring / 2, -0.15)))
        for sx in (-1, 1):
            sub = arch_curve(w / 2 - 0.04, spring + rise, spring, 6)
            pts = [(cx + sx * w / 4 + x, y0 + y, -0.15) for x, y in sub]
            t.add(tube(pts, [0.03] * len(pts), 5), "trim", None, tint=0.35)
        r_o = min(0.12, (h - spring - rise) * 0.4)
        t.add(torus(r_o, 0.026, 12, 5), "trim", M((cx, y0 + spring + rise + (h - spring - rise) * 0.42, -0.15)), tint=0.35)
        t.add(box(w + 0.05, 0.05, 0.1), "trim", M((cx, y0 + spring * 0.52, -0.17)), tint=0.35)
    return rect_top


def _string_course(t, y, w, cls="trim"):
    prof = [(-0.13, -0.02), (-0.13, 0.08), (-0.09, 0.12), (0.0, 0.17), (0.09, 0.05), (0.13, 0.03), (0.13, -0.02)]
    piece = prism([(z, yy) for yy, z in prof], w)  # outline in (depth, y), extruded along x
    t.add(piece, cls, M((w / 2, y, 0), (0, -math.pi / 2, 0)), tint=0.45)


def gothic_tile(seed=3):
    W = H = FACADE_TILE
    t = Tile(W, H, seed)
    holes = []
    storeys = [(0.0, 1.1, 2.35, 1.6), (4.0, 5.1, 2.15, 1.45)]
    for si, (base, y0, h, spring) in enumerate(storeys):
        for b in range(4):
            cx = 1.0 + 2.0 * b
            blind = si == 1 and b == 2
            top = _gothic_window(t, cx, y0, 0.96, h, spring, blind=blind, tracery=not (si == 1 and b == 0))
            holes.append((cx - 0.78, cx + 0.78, y0 - 0.12, top))
    _ashlar(t, 0.0, W, 0.0, H, holes)
    _string_course(t, 0.0, W)
    _string_course(t, 4.0, W)
    # a corbel table under the course at y = 8, and iron tie-rod anchors on the piers
    for k in range(16):
        x = 0.25 + k * 0.5
        t.add(box(0.16, 0.22, 0.14, bev=0.03), "trim", M((x, H - 0.24, 0.04)), tint=0.4)
    for b in range(4):
        x = 2.0 * b
        t.add(box(0.04, 0.34, 0.03), "iron", M((x, 4.55, 0.02), (0, 0, 0.6)), tint=0.6)
        t.add(box(0.04, 0.34, 0.03), "iron", M((x, 4.55, 0.02), (0, 0, -0.6)), tint=0.6)
        t.add(cyl(0.04, 0.04, 0.06, 8), "iron", M((x, 4.55, 0.04), (math.pi / 2, 0, 0)), tint=0.6)
    return t


def gothic_plain_tile(seed=5):
    t = Tile(PLAIN_TILE, PLAIN_TILE, seed)
    _ashlar(t, 0.0, PLAIN_TILE, 0.0, PLAIN_TILE, [])
    return t


def _panel(t, x0, x1, y0, y1, depth=0.24, joint=0.03, tint=None):
    t.add(box(x1 - x0 - joint, y1 - y0 - joint, depth, bev=0.012), "wall", M(((x0 + x1) / 2, (y0 + y1) / 2, -depth / 2)), tint)


def concrete_tile(seed=9):
    W = H = FACADE_TILE
    t = Tile(W, H, seed)
    rng = t.rng
    holes = []
    for si, base in enumerate((0.0, 4.0)):
        yb, yt = base + 0.2, base + 4.0 - 0.2
        for b in range(4):
            bx = 2.0 * b
            cx = bx + 1.0
            ww, wh, wy = 1.24, 2.0, base + 1.15
            tint = rng.uniform(0, 1)
            # the cast panel around the opening (piers, apron, lintel); fins on the 4 m lines
            left = bx + (0.13 if b % 2 == 0 else 0.0)
            right = bx + 2.0 - (0.13 if b % 2 == 1 else 0.0)
            _panel(t, left, cx - ww / 2, yb, yt, tint=tint)
            _panel(t, cx + ww / 2, right, yb, yt, tint=tint)
            _panel(t, cx - ww / 2, cx + ww / 2, yb, wy, tint=tint)
            _panel(t, cx - ww / 2, cx + ww / 2, wy + wh, yt, tint=tint)
            # a pointed relief cast into the lintel: the gothic in the brutalism
            t.add(prism([(-0.45, 0), (0.45, 0), (0, 0.38)], 0.04), "wall", M((cx, wy + wh + 0.1, 0.0)), tint=max(0.0, tint - 0.3))
            # tie holes from the formwork
            for hx in (-0.75, 0.75):
                for hy in (0.35, 3.45):
                    t.add(cyl(0.035, 0.035, 0.02, 8), "mortar", M((cx + hx, base + hy, 0.0), (math.pi / 2, 0, 0)), tint=0.5)
            # reveal liner, frame and glass
            for s in (-1, 1):
                t.add(box(0.06, wh, 0.3), "iron", M((cx + s * (ww / 2 - 0.03), wy + wh / 2, -0.15)), tint=0.3)
            t.add(box(ww, 0.06, 0.3), "iron", M((cx, wy + wh - 0.03, -0.15)), tint=0.3)
            sill = box(ww + 0.16, 0.07, 0.34, bev=0.015)
            t.add(sill, "trim", M((cx, wy - 0.035, 0.04)))
            kind = ("grille", "glass", "glass", "glass", "louvre", "ac", "glass", "grille")[si * 4 + b]
            if kind == "louvre":
                for k in range(13):
                    t.add(box(ww - 0.06, 0.13, 0.02), "iron", M((cx, wy + 0.08 + k * 0.15, -0.2), (-0.6, 0, 0)), tint=0.25)
            else:
                t.add(box(ww, wh, 0.02), "glass", M((cx, wy + wh / 2, -0.3)))
                t.add(box(0.05, wh, 0.05), "iron", M((cx, wy + wh / 2, -0.27)), tint=0.3)  # mullion
                t.add(box(ww, 0.05, 0.05), "iron", M((cx, wy + wh * 0.72, -0.27)), tint=0.3)  # transom
            if kind == "grille":
                for k in range(7):
                    t.add(cyl(0.014, 0.014, wh + 0.1, 6), "iron", M((cx - ww / 2 + 0.1 + k * (ww - 0.2) / 6, wy + wh / 2, -0.05)), tint=0.7)
                for yy in (wy + 0.25, wy + wh - 0.25):
                    t.add(box(ww + 0.1, 0.05, 0.02), "iron", M((cx, yy, -0.03)), tint=0.7)
            if kind == "ac":
                t.add(box(0.86, 0.52, 0.5, bev=0.02), "iron", M((cx + 0.15, wy - 0.45, 0.2)), tint=0.85)
                t.add(torus(0.18, 0.02, 14, 4), "iron", M((cx + 0.2, wy - 0.45, 0.46)), tint=0.85)
                for k in range(5):
                    t.add(box(0.36, 0.015, 0.02), "iron", M((cx + 0.2, wy - 0.6 + k * 0.075, 0.46)), tint=0.85)
                t.add(cyl(0.025, 0.025, 1.6, 6), "iron", M((cx - 0.35, wy - 1.2, 0.08)), tint=0.85)
            holes.append((cx - ww / 2, cx + ww / 2, wy, wy + wh))
        # the floor slab's edge
        t.add(box(W, 0.4, 0.42, bev=0.02), "trim", M((W / 2, base, 0.0)))
        # the panels' bed (joints)
        _bed(t, 0.0, W, yb - 0.2, yt + 0.2, holes[-4:], z=-0.2)
    # fins on every other bay line, running through the slabs
    for x in (0.0, 4.0):
        t.add(box(0.26, H, 0.66, bev=0.02), "trim", M((x, H / 2, 0.1)), tint=0.6)
        for k in range(2):
            t.add(prism([(-0.13, 0), (0.13, 0), (0, 0.3)], 0.62), "trim", M((x, 3.4 + 4 * k, 0.1)), tint=0.6)
    return t


def concrete_plain_tile(seed=13):
    t = Tile(PLAIN_TILE, PLAIN_TILE, seed)
    for b in range(2):
        _panel(t, 2.0 * b, 2.0 * b + 2.0, 0.0, 4.0)
        for hx in (0.4, 1.6):
            for hy in (0.5, 2.0, 3.5):
                t.add(cyl(0.035, 0.035, 0.02, 8), "mortar", M((2.0 * b + hx, hy, 0.0), (math.pi / 2, 0, 0)), tint=0.5)
    _bed(t, 0.0, PLAIN_TILE, 0.0, PLAIN_TILE, [], z=-0.2)
    return t


# ---------------------------------------------------------------- composing

STYLE = {
    # sRGB albedo of each material class (wall gets a per-piece tint)
    "gothic": {"wall": (0.27, 0.275, 0.3), "trim": (0.33, 0.33, 0.345), "mortar": (0.1, 0.1, 0.105), "glass": (0.03, 0.04, 0.055), "iron": (0.07, 0.062, 0.058), "tint": 0.28, "streak": (0.06, 0.07, 0.06), "runs": 0.5, "boards": 0.0},
    "concrete": {"wall": (0.33, 0.325, 0.31), "trim": (0.36, 0.355, 0.34), "mortar": (0.08, 0.08, 0.08), "glass": (0.03, 0.04, 0.05), "iron": (0.09, 0.085, 0.08), "tint": 0.2, "streak": (0.11, 0.07, 0.045), "runs": 0.85, "boards": 1.0},
}


def _compose(style, baked, seed, n_out, n_norm):
    """Albedo (n_out, sRGB values), normal (n_norm) and window mask (n_norm) from a bake."""
    A, B, N, AO = baked["A"], baked["B"], baked["N"], baked["AO"]
    n = A.shape[0]
    glass, iron, trim = A[..., 0], A[..., 1], A[..., 2]
    tint, mortar, height = B[..., 0], B[..., 1], B[..., 2]
    wall = np.clip(1 - glass - iron - trim - mortar, 0, 1)
    st = STYLE[style]

    def col(k):
        return np.array(st[k])[None, None, :]

    tint_k = (1 - st["tint"]) + 2 * st["tint"] * tint[..., None]
    alb = wall[..., None] * col("wall") * tint_k + trim[..., None] * col("trim") * (0.92 + 0.16 * tint[..., None])
    alb += mortar[..., None] * col("mortar") + glass[..., None] * col("glass") + iron[..., None] * col("iron")
    # weather: broad grime, fine pitting, rain runs from the underside of every ledge
    grime = _resample(_fbm_tile(256, seed + 1, 2.3), n)
    fine = _resample(_fbm_tile(512, seed + 2, 1.1), n)
    rough = _resample(_fbm_tile(256, seed + 3, 1.4), n)
    ledge = np.clip((height - 0.55) * 8, 0, 1) * np.clip(trim + iron, 0, 1)
    ledge = np.clip(ledge - np.roll(ledge, 3, axis=0), 0, 1)
    runs = _trail(ledge * (0.3 + rough), int(n * 0.2), 0.988) * (0.3 + 1.1 * rough ** 2)
    runs = np.clip(_blur(runs, 1), 0, 1)
    surface = np.clip(wall + trim + mortar, 0, 1)
    alb *= ((0.72 + 0.42 * grime) * (0.9 + 0.2 * fine))[..., None]
    k = st["runs"]
    alb = alb * (1 - k * (surface * runs))[..., None] + (surface * runs * k)[..., None] * col("streak")
    # board-marked formwork on cast concrete: 16 cm boards
    boards = np.zeros_like(wall)
    if st["boards"]:
        yy = (np.arange(n) + 0.5) / n * baked["size"] / 0.16
        board = np.abs(((yy % 1.0) - 0.5))[:, None] * np.ones((1, n))
        bid = np.floor(yy)[:, None] + np.floor(np.arange(n) / n * baked["size"] / 1.2)[None, :] * 7
        boards = (np.clip((board - 0.44) * 30, 0, 1) * 0.6 + 0.4 * (np.sin(bid * 12.9898) * 0.5 + 0.5)) * wall * st["boards"]
        alb *= (0.94 + 0.1 * boards)[..., None]
    # soot above the windows
    soot = np.clip(_trail(glass, int(n * 0.035), 0.95, up=True) - glass, 0, 1) * surface
    alb *= (1 - 0.3 * _blur(soot, 2))[..., None]
    # ambient occlusion, firm in the joints and reveals
    alb *= (0.22 + 0.78 * np.clip(AO, 0, 1) ** 1.4)[..., None]
    alb = _down(alb, n // n_out)
    # normal: the bake plus fine pitting on the stone
    det = (fine - _blur(fine, 2)) * (wall + trim) + boards * 0.15
    nrm = _down(_normal_out(N, det, strength=2.5), n // n_norm)
    nrm = (nrm * 2 - 1) / (np.linalg.norm(nrm * 2 - 1, axis=-1, keepdims=True) + 1e-6) * 0.5 + 0.5
    mask = _down(np.clip(glass * 1.1, 0, 1), n // n_norm)
    return alb, nrm, mask


def _slate(n=512, seed=21):
    """Slates (and lead): rows of rough-cut slates, 2 m tile, numpy only."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:n, 0:n] / n
    rows = 9
    r = np.floor(y * rows)
    off = (r % 2) * 0.5
    cols = 7
    cx = x * cols + off
    cid = (r * 31 + np.floor(cx)).astype(int) % 997
    fx = cx % 1.0
    fy = (y * rows) % 1.0
    jit = rng.uniform(-0.06, 0.06, 997)[cid]
    # each slate's lower edge is ragged and overlaps the course below
    edge = 0.08 + 0.05 * np.sin(fx * 9 + cid) + jit
    lip = np.clip((fy - edge) / 0.04, 0, 1)
    side = np.clip(np.minimum(fx, 1 - fx) / 0.02, 0, 1)
    h = fy * 0.6 * lip * side + (1 - side) * 0.0
    tone = rng.uniform(0.7, 1.25, 997)[cid]
    grime = _resample(_fbm_tile(256, seed + 1, 2.2), n)
    fine = _resample(_fbm_tile(256, seed + 2, 1.0), n)
    v = 0.12 * tone * (0.75 + 0.35 * grime) * (0.85 + 0.25 * fine) * (0.35 + 0.65 * lip * side)
    alb = np.stack([v * 0.92, v * 0.98, v * 1.1], axis=-1)
    hgt = h + fine * 0.08
    dx = (np.roll(hgt, -1, axis=1) - np.roll(hgt, 1, axis=1)) * 6
    dy = (np.roll(hgt, -1, axis=0) - np.roll(hgt, 1, axis=0)) * 6
    nn = np.stack([-dx, -dy, np.ones_like(dx)], axis=-1)
    nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
    return alb, nn * 0.5 + 0.5


def bake_textures(tex_dir):
    tex_dir = Path(tex_dir)
    tex_dir.mkdir(parents=True, exist_ok=True)
    out = {}
    jobs = [
        ("facade_gothic", "gothic", gothic_tile, 1024, 31),
        ("facade_concrete", "concrete", concrete_tile, 1024, 37),
    ]
    for name, style, make, res, seed in jobs:
        baked = _bake(make(), res, ao_samples=16)
        alb, nrm, mask = _compose(style, baked, seed, res, res // 2)
        out[f"{name}_albedo"] = _save_jpg(tex_dir / f"{name}_albedo.jpg", alb, 86, True)
        out[f"{name}_normal"] = _save_jpg(tex_dir / f"{name}_normal.jpg", nrm, 88, False)
        out[f"{name}_mask"] = _save_jpg(tex_dir / f"{name}_mask.jpg", mask, 85, False)
    for name, style, make, seed in (("facade_gothic_plain", "gothic", gothic_plain_tile, 41), ("facade_concrete_plain", "concrete", concrete_plain_tile, 43)):
        baked = _bake(make(), 512, ao_samples=16)
        alb, nrm, _ = _compose(style, baked, seed, 512, 512)
        out[f"{name}_albedo"] = _save_jpg(tex_dir / f"{name}_albedo.jpg", alb, 86, True)
        out[f"{name}_normal"] = _save_jpg(tex_dir / f"{name}_normal.jpg", nrm, 88, False)
    alb, nrm = _slate()
    out["roof_slate_albedo"] = _save_jpg(tex_dir / "roof_slate_albedo.jpg", alb, 86, True)
    out["roof_slate_normal"] = _save_jpg(tex_dir / "roof_slate_normal.jpg", nrm, 86, False)
    return out


# ================================================================ the kit

BUDGETS = {
    "bldg_narrow": 1000,
    "bldg_tenement": 2000,
    "bldg_corner": 2800,
    "bldg_tower": 3400,
    "bldg_block": 3000,
    "bldg_highrise": 2600,
    "bldg_ruin": 1800,
    "bldg_sil_spire": 400,
    "bldg_sil_slab": 400,
    "bldg_sil_crown": 400,
}


def kit_mats():
    return {
        "gothic": material("bk_facade_gothic", (0.075, 0.075, 0.085), rough=0.85),
        "concrete": material("bk_facade_concrete", (0.1, 0.1, 0.095), rough=0.9),
        "dark": material("bk_dark", (0.02, 0.022, 0.03), metal=0.6, rough=0.45),
        "neon": glow("bk_neon", hexrgb("#7df9ff")),
    }


def _uv(bm, mode):
    """UVs in metres, from each face's own frame: u to the right seen from
    outside, v up the wall (or up the slope). Walls in 'facade' mode get the
    8 m window tile; everything else in a facade material gets the plain 4 m
    tile, flagged by u + PLAIN_FLAG. 'slate' is the 2 m roof tile; 'iron' is
    the dark material without slates (flagged)."""
    uv = bm.loops.layers.uv.verify()
    bm.normal_update()
    for f in bm.faces:
        n = f.normal
        if mode == "neon":
            for loop in f.loops:
                loop[uv].uv = (0.5, 0.5)
            continue
        hz = math.hypot(n.x, n.z)
        tx, tz = (n.z / hz, -n.x / hz) if hz > 1e-4 else (1.0, 0.0)
        # b = n x t: up the wall, or up the slope
        bx, by, bz = n.y * tz, n.z * tx - n.x * tz, -n.y * tx
        if mode == "facade" and hz > 0.7:
            tile, flag = FACADE_TILE, 0.0
        elif mode in ("facade", "plain"):
            tile, flag = PLAIN_TILE, PLAIN_FLAG
        elif mode == "slate":
            tile, flag = SLATE_TILE, 0.0
        else:
            tile, flag = SLATE_TILE, PLAIN_FLAG
        for loop in f.loops:
            co = loop.vert.co
            loop[uv].uv = ((co.x * tx + co.z * tz) / tile + flag, (co.x * bx + co.y * by + co.z * bz) / tile)


class KPart(Part):
    """A Part whose pieces get their UVs as they are added (see _uv). The mode
    defaults by material: plain wall, bare iron, neon."""

    def __init__(self, name, mt):
        super().__init__(name)
        self._default = {mt["gothic"].name: "plain", mt["concrete"].name: "plain", mt["dark"].name: "iron", mt["neon"].name: "neon"}

    def add(self, piece, mat, matrix=None, smooth=False, mode=None):
        if matrix is not None:
            xf(piece, matrix)
        _uv(piece, mode or self._default.get(mat.name, "iron"))
        return super().add(piece, mat, None, smooth)

    def done(self, root, coll):
        return self.build(parent=root, collection=coll, uv_tile=None)


def shell(w, h, d, top=False, bottom=False):
    """A box without its top and bottom faces (walls under a roof)."""
    bm = box(w, h, d)
    bm.normal_update()
    kill = [f for f in bm.faces if (f.normal.y > 0.9 and not top) or (f.normal.y < -0.9 and not bottom)]
    bmesh.ops.delete(bm, geom=kill, context="FACES_ONLY")
    return bm


def quad(w, h):
    """A single face in the XY plane facing +z."""
    bm = bmesh.new()
    vs = [bm.verts.new(c) for c in ((-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0))]
    bm.faces.new(vs)
    return bm


def roof_gable(p, mt, base, span, length, rise, over=0.35, thick=0.22, ends=None, parapet=0.0, ridge=True):
    """Two slate slopes, eaves at y = 0 along +-z (span across z, ridge along x),
    transformed by `base`. ends: a facade material for the gable triangles."""
    hs = span / 2
    a = math.atan2(rise, hs)
    L = math.hypot(hs, rise)
    for s in (1, -1):
        dz, dy = s * math.cos(a), -math.sin(a)
        nz, ny = s * math.sin(a), math.cos(a)
        c = (0.0, rise / 2 + dy * over / 2 - ny * thick / 2, s * hs / 2 + dz * over / 2 - nz * thick / 2)
        p.add(box(length + 2 * over, thick, L + over), mt["dark"], base @ M(c, (s * a, 0, 0)), mode="slate")
    if ridge:
        p.add(box(length + 2 * over, 0.2, 0.2), mt["dark"], base @ M((0, rise + 0.02, 0), (math.pi / 4, 0, 0)))
    if ends is not None:
        k = 1 + parapet / max(rise, 1e-3)
        tri = [(-hs * k, 0.0), (hs * k, 0.0), (0.0, rise + parapet)]
        for s in (1, -1):
            p.add(prism(tri, 0.4), ends, base @ M((s * (length / 2 - 0.2 + (0.2 if parapet else 0)), 0, 0), (0, math.pi / 2, 0)))


def crow_steps(p, mat, base, span, rise, n=4):
    """A stepped gable parapet in the plane x = 0 of `base` (span along z)."""
    hs = span / 2
    sw = hs / n
    for s in (1, -1):
        for k in range(n):
            z0 = hs - k * sw
            top = rise * (k + 1) / n + 0.45
            p.add(box(0.5, top, sw), mat, base @ M((0, top / 2, s * (z0 - sw / 2))))
    p.add(box(0.6, 1.1, 0.6), mat, base @ M((0, rise + 0.9, 0)))


def dormer(p, mt, wall, cx, y, zf, h=3.0, depth=3.2, w=1.6):
    """A gabled dormer whose front (facade mode, one window wide) stands at z = zf,
    from y to y + h; x = cx should be a bay centre (an odd number of metres)."""
    p.add(shell(w + 0.3, h, depth), wall, M((cx, y + h / 2, zf - depth / 2)))
    p.add(quad(w, h - 0.15), wall, M((cx, y + (h - 0.15) / 2, zf + 0.005)), mode="facade")
    roof_gable(p, mt, M((cx, y + h, zf - depth / 2), (0, math.pi / 2, 0)), w + 0.3, depth, 1.3, over=0.2, thick=0.14, ends=wall)
    p.add(cone(0.08, 0.7, 4), mt["dark"], M((cx, y + h + 1.6, zf + 0.05)))


def chimney(p, mt, mat, x, z, y0, h, w=1.0, d=1.6, pots=2):
    p.add(box(w, h, d), mat, M((x, y0 + h / 2, z)))
    p.add(box(w + 0.24, 0.25, d + 0.24), mat, M((x, y0 + h + 0.12, z)))
    for k in range(pots):
        p.add(cyl(0.15, 0.18, 0.6, 6), mt["dark"], M((x, y0 + h + 0.55, z + (k - (pots - 1) / 2) * 0.6)))


def buttress(p, mat, base, steps):
    """A stepped buttress against the plane z = 0 of `base`, standing out along +z.
    steps: [(y_top, depth, width)] from the ground up; each offset is a weathered slope."""
    y = 0.0
    prev = None
    for k, (yt, dep, wid) in enumerate(steps):
        y0 = y if prev is None else y + 0.6
        if prev is not None:
            # the slope from the wider step below to this one
            prof = [(0.0, y), (prev, y), (dep, y + 0.6), (0.0, y + 0.6)]
            p.add(prism(prof, wid), mat, base @ M((0, 0, 0), (0, -math.pi / 2, 0)))
        p.add(box(wid, yt - y0, dep), mat, base @ M((0, (y0 + yt) / 2, dep / 2)))
        y, prev = yt, dep
    p.add(prism([(0.0, y), (prev, y), (0.0, y + prev * 1.2)], steps[-1][2]), mat, base @ M((0, 0, 0), (0, -math.pi / 2, 0)))


def neon_strip(p, mt, a, b, r=0.05):
    p.add(tube([a, b], [r, r], 4), mt["neon"])


def _done(root, p, coll):
    p.done(root, coll)
    return root


# ---------------------------------------------------------------- variants

def build_narrow(coll, mt):
    """A narrow gothic townhouse, 4 x 12, three storeys, its crow-stepped gable to the street."""
    root = empty("bldg_narrow", collection=coll)
    p = KPart("bldg_narrow_mesh", mt)
    G, D = mt["gothic"], mt["dark"]
    w, d, H, rise = 4.0, 12.0, 12.0, 6.5
    p.add(shell(w, H, d), G, M((0, H / 2, 0)), mode="facade")
    p.add(box(w + 0.3, 0.6, d + 0.3), G, M((0, 0.3, 0)))
    p.add(box(w + 0.4, 0.35, d + 0.1), G, M((0, H - 0.1, 0)))
    roof_gable(p, mt, M((0, H, 0), (0, math.pi / 2, 0)), w, d, rise, over=0.25, ends=G)
    for s in (1, -1):
        crow_steps(p, G, M((0, H, s * (d / 2 - 0.25)), (0, math.pi / 2, 0)), w + 0.2, rise, n=4)
    # a chimney stack climbing the side wall from the ground
    p.add(box(0.9, H + rise * 0.55 + 1.5, 1.4), G, M((w / 2 + 0.45, (H + rise * 0.55 + 1.5) / 2, -3.0)))
    for k in range(3):
        p.add(cyl(0.14, 0.17, 0.55, 6), D, M((w / 2 + 0.45, H + rise * 0.55 + 1.75, -3.45 + k * 0.45)))
    # an iron balcony at the second floor, a hanging lantern bracket
    p.add(box(2.4, 0.14, 0.9), D, M((1.0, 8.0, d / 2 + 0.45)))
    p.add(box(2.4, 0.9, 0.04), D, M((1.0, 8.5, d / 2 + 0.88)))
    for x in (-0.18, 2.18):
        p.add(box(0.04, 0.9, 0.9), D, M((x, 8.5, d / 2 + 0.45)))
    p.add(tube([(-1.6, 7.2, d / 2), (-1.6, 7.2, d / 2 + 0.8), (-1.6, 6.9, d / 2 + 0.95)], [0.035] * 3, 4), D)
    p.add(box(0.2, 0.3, 0.2), mt["neon"], M((-1.6, 6.65, d / 2 + 0.95)))
    return _done(root, p, coll)


def build_tenement(coll, mt):
    """A gothic tenement, 8 x 12, four storeys, slate roof with dormers, parapet
    gables with chimney stacks, an iron shopfront at street level."""
    root = empty("bldg_tenement", collection=coll)
    p = KPart("bldg_tenement_mesh", mt)
    G, D = mt["gothic"], mt["dark"]
    w, d, H, rise = 8.0, 12.0, 16.0, 7.0
    p.add(shell(w, H, d), G, M((0, H / 2, 0)), mode="facade")
    p.add(box(w + 0.3, 0.6, d + 0.3), G, M((0, 0.3, 0)))
    p.add(box(w + 0.6, 0.45, d + 0.6), G, M((0, H - 0.15, 0)))
    roof_gable(p, mt, M((0, H + 0.08, 0)), d, w, rise, over=0.45, ends=G, parapet=0.5)
    for s in (1, -1):
        chimney(p, mt, G, s * (w / 2 - 0.4), 0.0, H + rise - 1.0, 3.2, w=1.1, d=2.2, pots=3)
    for cx in (-3.0, 3.0):
        dormer(p, mt, G, cx, H + 0.9, d / 2 - 1.0)
    # shopfront: iron frame, a fascia for a sign, a glass front, a neon line
    z = d / 2
    p.add(box(w - 0.6, 0.7, 0.3), D, M((0, 3.75, z + 0.15)))
    p.add(box(w - 1.0, 2.9, 0.06), D, M((0, 1.75, z + 0.05)), mode="slate")
    for x in (-3.4, -1.2, 1.2, 3.4):
        p.add(box(0.16, 3.4, 0.22), D, M((x, 1.7, z + 0.11)))
    neon_strip(p, mt, (-3.4, 3.35, z + 0.32), (3.4, 3.35, z + 0.32))
    # rain pipes down the corners
    for x in (-w / 2 + 0.15, w / 2 - 0.15):
        p.add(cyl(0.08, 0.08, H, 6), D, M((x, H / 2, z + 0.12)))
    return _done(root, p, coll)


def build_corner(coll, mt):
    """A wide gothic house, 12 x 12, four storeys, a slate mansard with dormers
    and a corbelled corner turret with a candle-snuffer roof."""
    root = empty("bldg_corner", collection=coll)
    p = KPart("bldg_corner_mesh", mt)
    G, D = mt["gothic"], mt["dark"]
    w = d = 12.0
    H = 16.0
    p.add(shell(w, H, d), G, M((0, H / 2, 0)), mode="facade")
    p.add(box(w + 0.3, 0.6, d + 0.3), G, M((0, 0.3, 0)))
    p.add(box(w + 0.7, 0.5, d + 0.7), G, M((0, H - 0.1, 0)))
    # mansard: steep lower slopes, a low hipped cap
    r0 = (w + 0.6) / math.sqrt(2)
    r1 = (w - 3.0) / math.sqrt(2)
    p.add(cyl(r1, r0, 4.2, 4, caps=False), D, M((0, H + 0.15 + 2.1, 0), (0, math.pi / 4, 0)), mode="slate")
    p.add(cone(r1 + 0.25, 2.2, 4), D, M((0, H + 4.35 + 1.1, 0), (0, math.pi / 4, 0)), mode="slate")
    p.add(box(0.25, 0.25, 0.25), D, M((0, H + 6.6, 0)))
    for cx in (-3.0, 3.0):
        dormer(p, mt, G, cx, H + 0.5, d / 2 - 0.55, h=3.2, depth=2.6)
    for cz in (-3.0, 1.0):
        # dormers on the west slope too (z = bay centres, seen from the side street)
        _side_dormer(p, mt, G, M((-(w / 2 - 0.55), 0, cz), (0, -math.pi / 2, 0)), H + 0.5)
    for s in (1, -1):
        chimney(p, mt, G, s * 2.5, -2.0, H + 3.5, 3.0, w=1.0, d=1.8, pots=2)
    # the corner turret
    tx, tz, tr = w / 2, d / 2, 1.8
    p.add(cyl(tr, 0.3, 1.5, 8), G, M((tx, 7.25, tz)))  # wholly above the split
    p.add(cyl(tr, tr, 12.0, 8, caps=False), G, M((tx, 14.0, tz)))
    p.add(cyl(tr + 0.25, tr + 0.25, 0.4, 8), G, M((tx, 20.1, tz)))
    p.add(cone(tr + 0.4, 7.5, 8), D, M((tx, 20.3 + 3.75, tz)), mode="slate")
    p.add(cone(0.06, 1.2, 4), D, M((tx, 28.6, tz)))
    for a in (0.3, 1.9):
        p.add(quad(0.35, 1.6), mt["neon"], M((tx + math.sin(a) * (tr + 0.01), 13.0 + a * 2, tz + math.cos(a) * (tr + 0.01)), (0, a, 0)))
    return _done(root, p, coll)


def _side_dormer(p, mt, wall, frame, y, h=3.2, depth=2.6, w=1.6):
    """dormer() turned by `frame` (its front faces +z of the frame)."""
    p.add(shell(w + 0.3, h, depth), wall, frame @ M((0, y + h / 2, -depth / 2)))
    p.add(quad(w, h - 0.15), wall, frame @ M((0, y + (h - 0.15) / 2, 0.005)), mode="facade")
    roof_gable(p, mt, frame @ M((0, y + h, -depth / 2), (0, math.pi / 2, 0)), w + 0.3, depth, 1.3, over=0.2, thick=0.14, ends=wall)


def build_tower(coll, mt):
    """A gothic tower on a buttressed hall: pinnacles, a lead spire, a neon halo."""
    root = empty("bldg_tower", collection=coll)
    p = KPart("bldg_tower_mesh", mt)
    G, D = mt["gothic"], mt["dark"]
    w = d = 12.0
    H = 12.0
    p.add(shell(w, H, d, top=True), G, M((0, H / 2, 0)), mode="facade")
    p.add(box(w + 0.4, 0.8, d + 0.4), G, M((0, 0.4, 0)))
    p.add(box(w + 0.5, 0.4, d + 0.5), G, M((0, H + 0.2, 0)))
    # battlements round the hall roof
    for s in (1, -1):
        for k in range(6):
            x = -w / 2 + 1.0 + k * 2.0
            p.add(box(1.0, 0.9, 0.4), G, M((x, H + 0.85, s * (d / 2 + 0.05))))
            p.add(box(0.4, 0.9, 1.0), G, M((s * (w / 2 + 0.05), H + 0.85, x)))
    # diagonal buttresses with pinnacles at the four corners
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        cx, cz = math.sin(a) * w / 2 * math.sqrt(2), math.cos(a) * d / 2 * math.sqrt(2)
        buttress(p, G, M((cx, 0, cz), (0, a, 0)), [(4.6, 1.6, 1.2), (H - 0.6, 1.1, 1.0)])
        pinnacle(p, [G, G], 0.9, 4.0, M((cx + math.sin(a) * 0.45, H, cz + math.cos(a) * 0.45)), crockets=False)
    # the tower
    tw, T0, T1 = 8.0, H, 32.0
    p.add(shell(tw, T1 - T0, tw), G, M((0, (T0 + T1) / 2, 0)), mode="facade")
    p.add(box(tw + 0.5, 0.45, tw + 0.5), G, M((0, 24.0, 0)))
    p.add(box(tw + 0.7, 0.6, tw + 0.7), G, M((0, T1 + 0.3, 0)))
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        cx, cz = math.sin(a) * tw / 2 * math.sqrt(2), math.cos(a) * tw / 2 * math.sqrt(2)
        p.add(box(1.0, T1 - T0, 1.0), G, M((cx, (T0 + T1) / 2, cz)))
        pinnacle(p, [G, G], 1.1, 5.5, M((cx, T1 + 0.6, cz)), crockets=True)
    # octagonal lead spire with lucarnes, a finial, a neon halo
    S0, S1 = T1 + 0.6, T1 + 18.0
    p.add(cone(3.9, S1 - S0, 8), D, M((0, (S0 + S1) / 2, 0), (0, math.pi / 8, 0)), mode="slate")
    for k in range(4):
        a = k * math.pi / 2
        fr = M((math.sin(a) * 2.6, S0 + 1.2, math.cos(a) * 2.6), (0, a, 0))
        p.add(box(1.1, 2.2, 1.6), G, fr @ M((0, 1.1, -0.4)))
        p.add(prism([(-0.75, 0), (0.75, 0), (0, 1.4)], 1.8), D, fr @ M((0, 2.2, -0.4)), mode="slate")
        p.add(quad(0.6, 1.4), mt["neon"], fr @ M((0, 1.0, 0.41)))
    p.add(sphere(0.35, 8, 6), D, M((0, S1 + 0.2, 0)))
    p.add(cone(0.05, 2.2, 4), D, M((0, S1 + 1.4, 0)))
    ry = S0 + (S1 - S0) * 0.45
    p.add(torus(3.9 * 0.55 + 0.12, 0.07, 20, 4), mt["neon"], M((0, ry, 0), (math.pi / 2, 0, 0)))
    return _done(root, p, coll)


def _balcony(p, mt, x, y, z, w=1.8, depth=1.1):
    D = mt["dark"]
    p.add(box(w, 0.16, depth), D, M((x, y, z + depth / 2)))
    p.add(box(w, 1.0, 0.05), D, M((x, y + 0.58, z + depth - 0.02)), mode="slate")
    for s in (1, -1):
        p.add(box(0.05, 1.0, depth), D, M((x + s * (w / 2 - 0.02), y + 0.58, z + depth / 2)))


def _antennas(p, mt, x, y, z, n=3, h=7.0, seed=1):
    rng = np.random.default_rng(seed)
    D = mt["dark"]
    for k in range(n):
        ax, az = x + rng.uniform(-1.5, 1.5), z + rng.uniform(-1.5, 1.5)
        hh = h * rng.uniform(0.6, 1.0)
        p.add(box(0.14, hh, 0.14), D, M((ax, y + hh / 2, az)))
        for j in range(2):
            p.add(box(1.4 - j * 0.5, 0.06, 0.06), D, M((ax, y + hh * (0.55 + j * 0.25), az), (0, rng.uniform(0, 3), 0)))
        p.add(box(0.22, 0.22, 0.22), mt["neon"], M((ax, y + hh + 0.1, az)))


def build_block(coll, mt):
    """A brutalist-gothic block, 16 x 12, six storeys of cast concrete: balconies,
    pipes, air-con boxes, a water tank, a lift house and a nest of antennas."""
    root = empty("bldg_block", collection=coll)
    p = KPart("bldg_block_mesh", mt)
    C, D = mt["concrete"], mt["dark"]
    w, d, H = 16.0, 12.0, 24.0
    p.add(shell(w, H, d, top=True), C, M((0, H / 2, 0)), mode="facade")
    # parapet
    for s in (1, -1):
        p.add(box(w + 0.3, 1.2, 0.3), C, M((0, H + 0.6, s * (d / 2))))
        p.add(box(0.3, 1.2, d), C, M((s * (w / 2), H + 0.6, 0)))
    # a cantilevered canopy over the street, with a neon underline
    p.add(box(w - 2.0, 0.3, 2.2), C, M((0, 4.35, d / 2 + 1.1)))
    neon_strip(p, mt, (-6.8, 4.15, d / 2 + 2.15), (6.8, 4.15, d / 2 + 2.15))
    # balconies on the upper floors, never quite in a row
    for y, xs in ((8.0, (-7.0, 1.0, 5.0)), (12.0, (-3.0, 5.0)), (16.0, (-7.0, -3.0, 1.0)), (20.0, (1.0, 5.0))):
        for x in xs:
            _balcony(p, mt, x, y, d / 2)
    # pipes and air-con boxes
    for x in (-6.0, 2.0):
        p.add(cyl(0.13, 0.13, H, 6), D, M((x, H / 2, d / 2 + 0.2)))
    for z in (-4.0, 0.3):
        p.add(cyl(0.18, 0.18, H + 0.8, 6), D, M((w / 2 + 0.25, (H + 0.8) / 2, z)))
    rng = np.random.default_rng(5)
    for k in range(7):
        side = 1 if k % 2 else -1
        y = 7.0 + k * 2.3
        p.add(box(0.6, 0.6, 1.0), D, M((side * (w / 2 + 0.3), y, rng.uniform(-4.5, 4.5))))
    # the roof: lift house with a gothic gable, water tank on legs, antennas
    p.add(box(4.0, 3.5, 4.0), C, M((-4.0, H + 1.75, -1.0)))
    roof_gable(p, mt, M((-4.0, H + 3.5, -1.0), (0, math.pi / 2, 0)), 4.0, 4.0, 2.6, over=0.2, ends=C)
    p.add(cyl(1.6, 1.6, 3.0, 10), D, M((3.5, H + 3.7, 1.0)))
    p.add(cone(1.7, 0.6, 10), D, M((3.5, H + 5.5, 1.0)))
    for a in range(4):
        aa = math.pi / 4 + a * math.pi / 2
        p.add(box(0.15, 2.2, 0.15), D, M((3.5 + math.sin(aa) * 1.2, H + 1.1, 1.0 + math.cos(aa) * 1.2)))
    _antennas(p, mt, 4.0, H, -3.0, n=3, h=8.0, seed=3)
    p.add(cyl(0.9, 0.05, 0.4, 10), D, M((-6.0, H + 1.6, 3.5), (0.9, 0.6, 0)))
    return _done(root, p, coll)


def build_highrise(coll, mt):
    """A cast-concrete tower, 12 x 12, nine storeys with corner piers, a set-back
    crown of pointed blades, a mast with beacons."""
    root = empty("bldg_highrise", collection=coll)
    p = KPart("bldg_highrise_mesh", mt)
    C, D = mt["concrete"], mt["dark"]
    w, H = 12.0, 36.0
    p.add(shell(w, H, w, top=True), C, M((0, H / 2, 0)), mode="facade")
    p.add(box(w + 0.6, 1.2, w + 0.6), C, M((0, 0.6, 0)))
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        cx, cz = math.sin(a) * w / 2 * math.sqrt(2), math.cos(a) * w / 2 * math.sqrt(2)
        p.add(box(1.2, H + 1.0, 1.2), C, M((cx, (H + 1.0) / 2, cz)))
        p.add(cone(0.85, 3.5, 4), C, M((cx, H + 2.75, cz), (0, math.pi / 4, 0)))
    p.add(box(w + 0.8, 0.6, w + 0.8), C, M((0, H, 0)))
    neon_strip(p, mt, (-w / 2 - 0.42, H - 0.35, w / 2 + 0.42), (w / 2 + 0.42, H - 0.35, w / 2 + 0.42))
    # set-back crown
    s, T1 = 8.0, H + 8.0
    p.add(shell(s, T1 - H, s, top=True), C, M((0, (H + T1) / 2, 0)), mode="facade")
    for k in range(4):
        a = k * math.pi / 2
        fr = M((math.sin(a) * s / 2, 0, math.cos(a) * s / 2), (0, a, 0))
        for x in (-2.6, 2.6):
            p.add(prism([(-0.7, 0), (0.7, 0), (0, 9.0)], 0.4), C, fr @ M((x, H + 3.0, 0.2)))
        p.add(prism([(-2.0, 0), (2.0, 0), (0, 5.0)], 0.5), C, fr @ M((0, T1, -0.25)))
    p.add(cone(2.8, 6.0, 4), D, M((0, T1 + 3.0, 0), (0, math.pi / 4, 0)), mode="slate")
    p.add(box(0.3, 12.0, 0.3), D, M((0, T1 + 6.0 + 6.0, 0)))
    for y in (T1 + 9.0, T1 + 13.0, T1 + 18.1):
        p.add(box(0.35, 0.35, 0.35), mt["neon"], M((0, y, 0)))
    p.add(box(2.4, 0.08, 0.08), D, M((0, T1 + 11.0, 0), (0, 0.5, 0)))
    # pipes and boxes on the flanks
    for z in (-3.0, 3.0):
        p.add(cyl(0.16, 0.16, H, 6), D, M((-(w / 2 + 0.2), H / 2, z)))
    for k in range(5):
        p.add(box(0.6, 0.6, 1.0), D, M(((1 if k % 2 else -1) * (w / 2 + 0.3), 8.0 + k * 5.3, -1.0 + k * 0.6)))
    return _done(root, p, coll)


def build_ruin(coll, mt):
    """A burnt-out gothic shell, 12 x 12: walls broken off at ragged heights,
    charred beams, rubble. No roof, no lights."""
    root = empty("bldg_ruin", collection=coll)
    p = KPart("bldg_ruin_mesh", mt)
    G, D = mt["gothic"], mt["dark"]
    w = 12.0
    t = 0.6
    rng = np.random.default_rng(17)
    heights = {
        "front": [5.5, 9.0, 13.0, 11.0, 6.5, 2.5],
        "back": [14.0, 15.5, 12.0, 14.5, 13.0, 9.0],
        "left": [12.5, 14.0, 10.0, 15.0, 12.0, 14.0],
        "right": [3.5, 8.0, 12.5, 7.0, 11.0, 13.5],
    }
    frames = {
        "front": M((0, 0, w / 2 - t / 2)),
        "back": M((0, 0, -w / 2 + t / 2), (0, math.pi, 0)),
        "left": M((-w / 2 + t / 2, 0, 0), (0, -math.pi / 2, 0)),
        "right": M((w / 2 - t / 2, 0, 0), (0, math.pi / 2, 0)),
    }
    for side, hs in heights.items():
        fr = frames[side]
        p.add(box(w, 4.0, t), G, fr @ M((0, 2.0, 0)), mode="facade")
        for k, h in enumerate(hs):
            x = -w / 2 + 1.0 + k * 2.0
            if h > 4.0:
                p.add(box(2.0, h - 4.0, t), G, fr @ M((x, 4.0 + (h - 4.0) / 2, 0)), mode="facade")
            top = max(h, 4.0)
            jag = rng.uniform(0.4, 1.4)
            p.add(prism([(-1.0, 0), (1.0, 0), (rng.uniform(-0.6, 0.6), jag)], t), G, fr @ M((x, top, 0)))
    # charred beams, one fallen
    for k, z in enumerate((-3.0, 1.0)):
        p.add(box(w - 0.4, 0.35, 0.35), D, M((0, 9.6, z)))
    p.add(box(0.35, 0.35, 9.0), D, M((-2.0, 4.5, 1.0), (0.7, 0.2, 0)))
    # rubble
    for k in range(9):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(1.0, 5.0)
        sz = rng.uniform(0.6, 1.4)
        p.add(box(sz, sz * 0.6, sz * 0.9), G, M((math.sin(a) * r, sz * 0.25, math.cos(a) * r), tuple(rng.uniform(-0.4, 0.4, 3))))
    for k in range(4):
        p.add(box(1.2, 0.7, 0.9), G, M((4.8 - k * 0.9, 0.3, w / 2 + 0.6 + k * 0.2), tuple(rng.uniform(-0.4, 0.4, 3))))
    return _done(root, p, coll)


# ---------------------------------------------------------------- the far ring: cheap silhouettes

def build_sil_spire(coll, mt):
    root = empty("bldg_sil_spire", collection=coll)
    p = KPart("bldg_sil_spire_mesh", mt)
    G, D = mt["gothic"], mt["dark"]
    p.add(shell(16.0, 40.0, 16.0, top=True), G, M((0, 20.0, 0)), mode="facade")
    p.add(shell(8.0, 12.0, 8.0, top=True), G, M((0, 46.0, 0)), mode="facade")
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        for r, y0, hh, bw in ((8 * math.sqrt(2), 40.0, 7.0, 1.4), (4 * math.sqrt(2), 52.0, 5.0, 1.0)):
            p.add(cone(bw, hh, 4), G, M((math.sin(a) * r, y0 + hh / 2, math.cos(a) * r), (0, math.pi / 4, 0)))
    p.add(cone(4.5, 22.0, 4), D, M((0, 63.0, 0), (0, math.pi / 4, 0)), mode="slate")
    p.add(box(0.5, 0.5, 0.5), mt["neon"], M((0, 74.4, 0)))
    return _done(root, p, coll)


def build_sil_slab(coll, mt):
    root = empty("bldg_sil_slab", collection=coll)
    p = KPart("bldg_sil_slab_mesh", mt)
    C, D = mt["concrete"], mt["dark"]
    p.add(shell(24.0, 44.0, 12.0, top=True), C, M((0, 22.0, 0)), mode="facade")
    p.add(shell(16.0, 12.0, 8.0, top=True), C, M((0, 50.0, 0)), mode="facade")
    for x in (-8.0, 0.0, 8.0):
        p.add(prism([(-2.6, 0), (2.6, 0), (0, 4.0)], 0.6), C, M((x, 44.0, 6.0)))
    for x, h in ((-5.0, 18.0), (3.0, 11.0), (6.5, 14.0)):
        p.add(box(0.5, h, 0.5), D, M((x, 56.0 + h / 2, 0)))
        p.add(box(0.6, 0.6, 0.6), mt["neon"], M((x, 56.0 + h + 0.3, 0)))
    return _done(root, p, coll)


def build_sil_crown(coll, mt):
    root = empty("bldg_sil_crown", collection=coll)
    p = KPart("bldg_sil_crown_mesh", mt)
    G, D = mt["gothic"], mt["dark"]
    p.add(shell(16.0, 48.0, 16.0, top=True), G, M((0, 24.0, 0)), mode="facade")
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        cx, cz = math.sin(a) * 8 * math.sqrt(2), math.cos(a) * 8 * math.sqrt(2)
        p.add(cyl(2.2, 2.2, 12.0, 6, caps=False), G, M((cx, 50.0, cz)))
        p.add(cone(2.6, 8.0, 6), D, M((cx, 60.0, cz)), mode="slate")
    p.add(cone(9.0, 14.0, 4), D, M((0, 55.0, 0), (0, math.pi / 4, 0)), mode="slate")
    p.add(torus(6.5, 0.12, 12, 3), mt["neon"], M((0, 50.5, 0), (math.pi / 2, 0, 0)))
    return _done(root, p, coll)


VARIANTS = {
    "bldg_narrow": build_narrow,
    "bldg_tenement": build_tenement,
    "bldg_corner": build_corner,
    "bldg_tower": build_tower,
    "bldg_block": build_block,
    "bldg_highrise": build_highrise,
    "bldg_ruin": build_ruin,
    "bldg_sil_spire": build_sil_spire,
    "bldg_sil_slab": build_sil_slab,
    "bldg_sil_crown": build_sil_crown,
}


def build_all(coll, kit):
    mt = kit_mats()
    return {name: make(coll, mt) for name, make in VARIANTS.items()}
