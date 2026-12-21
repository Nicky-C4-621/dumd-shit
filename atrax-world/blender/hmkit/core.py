"""Hollowmere modelling kit: the small set of helpers every asset script uses.

Everything is modelled in three.js coordinates (x right, y up, z toward the
viewer) so numbers here match the client code one-for-one. The conversion to
Blender's z-up space happens once, when a part becomes an object, and the glTF
exporter's +Y-up conversion turns it back on export.

Budgets matter more than detail: every asset declares a triangle budget and the
build fails if it goes over, so the world stays light enough for a laptop GPU.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

TO_BL = Matrix.Rotation(math.radians(90), 4, "X")  # three (x, y, z) -> blender (x, -z, y)


def to_bl(v):
    x, y, z = v
    return Vector((x, -z, y))


def M(pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """A transform in three.js space. rot is Euler radians (applied X, then Y, then Z)."""
    if isinstance(scale, (int, float)):
        scale = (scale, scale, scale)
    return Matrix.LocRotScale(Vector(pos), Euler(rot, "XYZ"), Vector(scale))


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)


# ---------------------------------------------------------------- primitives
# Each returns a fresh bmesh in three.js space, centred on the origin.

def _axis_z_to_y(bm):
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-90), 3, "X"))


def bevel(bm, offset, segments=1, edges=None):
    if offset <= 0:
        return bm
    bmesh.ops.bevel(
        bm,
        geom=list(edges if edges is not None else bm.edges),
        offset=offset,
        offset_type="OFFSET",
        segments=segments,
        profile=0.5,
        affect="EDGES",
        clamp_overlap=True,
    )
    return bm


def box(w, h, d, bev=0.0, seg=1):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts)
    return bevel(bm, bev, seg)


def cyl(r_top, r_bot, h, n=12, caps=True):
    """A cylinder or frustum along +y. r_top=0 makes a cone."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=n, radius1=r_bot, radius2=r_top, depth=h)
    _axis_z_to_y(bm)
    return bm


def cone(r, h, n=8):
    return cyl(0.0, r, h, n)


def sphere(r, seg=12, rings=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    _axis_z_to_y(bm)
    return bm


def ico(r, sub=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    return bm


def torus(R, r, n_major=24, n_minor=6, arc=math.tau):
    """Like THREE.TorusGeometry: lies in the XY plane, around the z axis, arc from +x."""
    bm = bmesh.new()
    closed = abs(arc - math.tau) < 1e-6
    rings = n_major if closed else n_major + 1
    grid = []
    for i in range(rings):
        u = arc * i / n_major
        row = []
        for j in range(n_minor):
            v = math.tau * j / n_minor
            x = (R + r * math.cos(v)) * math.cos(u)
            y = (R + r * math.cos(v)) * math.sin(u)
            z = r * math.sin(v)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for i in range(n_major):
        a, b = grid[i], grid[(i + 1) % rings]
        for j in range(n_minor):
            k = (j + 1) % n_minor
            bm.faces.new((a[j], b[j], b[k], a[k]))
    if not closed:
        for row, flip in ((grid[0], True), (grid[-1], False)):
            bm.faces.new(list(reversed(row)) if flip else row)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def lathe(profile, n=16, arc=math.tau, start=0.0):
    """Spin a list of (radius, y) points around +y, starting from +z.

    Radius-0 points close neatly. A partial arc (arc < 2 pi) leaves an opening,
    centred on +z when start = (2 pi - arc) / 2.
    """
    bm = bmesh.new()
    closed = abs(arc - math.tau) < 1e-6
    steps = n if closed else n + 1
    rings = []
    for i in range(steps):
        a = start + arc * i / n
        ring = []
        for r, y in profile:
            ring.append(bm.verts.new((r * math.sin(a), y, r * math.cos(a))))
        rings.append(ring)
    for i in range(n):
        a, b = rings[i], rings[(i + 1) % steps]
        for j in range(len(profile) - 1):
            quad = [a[j], a[j + 1], b[j + 1], b[j]]
            uniq = []
            for v in quad:
                if all((v.co - u.co).length > 1e-6 for u in uniq):
                    uniq.append(v)
            if len(uniq) >= 3:
                try:
                    bm.faces.new(uniq)
                except ValueError:
                    pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def tube(points, radii, n=6):
    """Sweep a circle along a polyline of three.js-space points; radii taper per point."""
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = t.cross(Vector((0, 0, 1)))
        if side.length < 1e-4:
            side = t.cross(Vector((1, 0, 0)))
        side.normalize()
        up = side.cross(t).normalized()
        r = radii[i]
        if r <= 1e-5:
            rings.append([bm.verts.new(p)])
            continue
        rings.append([bm.verts.new(p + (side * math.cos(a) + up * math.sin(a)) * r) for a in (math.tau * j / n for j in range(n))])
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1 and len(b) == 1:
            continue
        if len(b) == 1:
            for j in range(n):
                bm.faces.new((a[j], a[(j + 1) % n], b[0]))
        elif len(a) == 1:
            for j in range(n):
                bm.faces.new((b[(j + 1) % n], b[j], a[0]))
        else:
            for j in range(n):
                k = (j + 1) % n
                bm.faces.new((a[j], a[k], b[k], b[j]))
    if len(rings[0]) > 1:
        bm.faces.new(list(reversed(rings[0])))
    if len(rings[-1]) > 1:
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def prism(points, depth, bev=0.0):
    """Extrude a 2D outline (in the XY plane) along z, centred on z=0."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, -depth / 2)) for x, y in points]
    face = bm.faces.new(vs)
    ret = bmesh.ops.extrude_face_region(bm, geom=[face])
    top = [e for e in ret["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, depth), verts=top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bev:
        bevel(bm, bev, 1)
    return bm


def plane(w, h, cols=1, rows=1):
    """A plane in the XY plane facing +z, like THREE.PlaneGeometry, with 0..1 UVs."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    grid = [[bm.verts.new(((i / cols - 0.5) * w, (j / rows - 0.5) * h, 0)) for i in range(cols + 1)] for j in range(rows + 1)]
    for j in range(rows):
        for i in range(cols):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            for loop in f.loops:
                loop[uv].uv = (loop.vert.co.x / w + 0.5, loop.vert.co.y / h + 0.5)
    return bm


def arch_outline(w, h, spring, n=6, pointed=True):
    """Outline (XY plane) of a door or window: straight jambs to `spring`, then a
    pointed gothic arch (two arcs, each centred on the opposite jamb) or a round one."""
    hw = w / 2
    pts = [(-hw, 0.0), (hw, 0.0)]
    if spring > 1e-6:
        pts.append((hw, spring))
    if pointed:
        k = (h - spring) / (w * math.sin(math.radians(60)))
        for i in range(1, n + 1):
            a = math.radians(60) * i / n
            pts.append((-hw + w * math.cos(a), spring + k * w * math.sin(a)))
        for i in range(1, n):
            a = math.radians(120) + math.radians(60) * i / n
            pts.append((hw + w * math.cos(a), spring + k * w * math.sin(a)))
    else:
        k = (h - spring) / hw
        for i in range(1, 2 * n):
            a = math.pi * i / (2 * n)
            pts.append((hw * math.cos(a), spring + k * hw * math.sin(a)))
    if spring > 1e-6:
        pts.append((-hw, spring))
    return pts


def xf(bm, matrix):
    bmesh.ops.transform(bm, matrix=matrix, verts=bm.verts)
    return bm


def jitter(bm, amount, seed=1):
    rng = np.random.default_rng(seed)
    for v in bm.verts:
        v.co += Vector(rng.uniform(-amount, amount, 3))
    return bm


# ---------------------------------------------------------------- textures

def _fbm_tile(n, seed, beta=2.0):
    """Tileable fractal noise in [0, 1] by shaping white noise in frequency space."""
    rng = np.random.default_rng(seed)
    white = rng.standard_normal((n, n))
    fy = np.fft.fftfreq(n)[:, None]
    fx = np.fft.fftfreq(n)[None, :]
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1.0
    spec = np.fft.fft2(white) / f ** (beta / 2)
    spec[0, 0] = 0
    img = np.real(np.fft.ifft2(spec))
    img -= img.min()
    return img / max(1e-9, img.max())


def _normal_from_height(h, strength):
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nz = np.ones_like(h)
    length = np.sqrt(dx * dx + dy * dy + nz * nz)
    return np.stack([(-dx / length) * 0.5 + 0.5, (-dy / length) * 0.5 + 0.5, (nz / length) * 0.5 + 0.5], axis=-1)


def _image(name, rgb, non_color=False):
    n = rgb.shape[0]
    img = bpy.data.images.new(name, n, n, alpha=False)
    if non_color:
        # set before the pixels: changing a generated image's colour space
        # regenerates it, which would wipe what was written
        img.colorspace_settings.name = "Non-Color"
    rgba = np.concatenate([rgb, np.ones((n, n, 1))], axis=-1).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def masonry_textures(n=512, seed=7):
    """Dark gothic ashlar: courses of blocks with mortar, grime and wet streaks.

    One tile covers 4 m x 4 m: eight courses of 0.5 m blocks, 1 m long.
    """
    y, x = np.mgrid[0:n, 0:n] / n
    course = np.floor(y * 8)
    offset = (course % 2) * 0.5
    bx = (x * 4 + offset) % 1.0
    by = (y * 8) % 1.0
    joint = np.minimum(np.minimum(bx, 1 - bx) * 1.0, np.minimum(by, 1 - by) * 0.5)  # metres to the nearest joint
    mortar = np.clip((joint - 0.006) / 0.022, 0, 1)  # 0 in the joints, 1 on the block face
    rng = np.random.default_rng(seed)
    block_id = (course * 7 + np.floor(x * 4 + offset)).astype(int)
    tint = rng.uniform(0.75, 1.15, block_id.max() + 1)[block_id]
    grime = _fbm_tile(n, seed + 1, 2.2)
    fine = _fbm_tile(n, seed + 2, 1.2)
    s0 = _fbm_tile(n, seed + 3, 2.0)
    streaks = sum(np.roll(s0, k, axis=0) for k in range(0, 96, 6)) / 16  # rain runs downward
    # values are sRGB (the image is colour-managed): ~0.3-0.4 on a block face, darker joints
    # sRGB values (the image is colour-managed): about 0.28 on an average block face,
    # i.e. ~6% linear albedo, dark wet stone that still shows its courses at night
    v = (0.32 + 0.12 * grime + 0.06 * fine) * tint * (0.45 + 0.55 * mortar) * (0.72 + 0.28 * streaks)
    albedo = np.stack([v * 0.9, v * 0.93, v * 1.02], axis=-1)
    height = mortar * 0.7 + fine * 0.2 + grime * 0.1
    return _image("hm_masonry", np.clip(albedo, 0, 1)), _image("hm_masonry_n", _normal_from_height(height, 3.0), non_color=True)


def hammered_textures(n=256, seed=11):
    """A faint hammered-plate normal map for blackened iron."""
    h = _fbm_tile(n, seed, 1.6) * 0.6 + _fbm_tile(n, seed + 1, 2.6) * 0.4
    return _image("hm_hammered_n", _normal_from_height(h, 1.6), non_color=True)


# ---------------------------------------------------------------- materials

_MATS = {}


def material(name, color=(0.1, 0.1, 0.1), metal=0.0, rough=0.6, emit=None, tex=None, normal=None, normal_strength=1.0, alpha=None, double=False):
    """A Principled material the glTF exporter understands.

    Name a material glow_* to have the client render it unlit and bloom-bright
    (its emissive colour becomes the colour).
    """
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    m.use_backface_culling = not double  # glTF doubleSided only where it is needed
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    if emit is not None:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    if tex is not None:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = tex
        nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    if normal is not None:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = normal
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(t.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if alpha is not None:
        bsdf.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    _MATS[name] = m
    return m


def glow(name, rgb):
    return material(f"glow_{name}", color=(0, 0, 0), rough=1.0, emit=rgb)


def hexrgb(h):
    """'#ff2a3d' or 0xff2a3d -> linear RGB floats (glTF stores linear factors)."""
    if isinstance(h, str):
        h = int(h.lstrip("#"), 16)
    srgb = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


# ---------------------------------------------------------------- parts -> objects

class Part:
    """Collects bmesh pieces (each with a material) into one mesh object."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []

    def add(self, piece, mat, matrix=None, smooth=False):
        if matrix is not None:
            xf(piece, matrix)
        if mat not in self.mats:
            self.mats.append(mat)
        idx = self.mats.index(mat)
        for f in piece.faces:
            f.material_index = idx
            f.smooth = smooth
        tmp = bpy.data.meshes.new("_tmp")
        piece.to_mesh(tmp)
        piece.free()
        self.bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        return self

    def build(self, parent=None, location=(0, 0, 0), uv_tile=4.0, sharp_deg=38, collection=None):
        bm = self.bm
        if uv_tile:
            _box_uv(bm, uv_tile)
        bmesh.ops.transform(bm, matrix=TO_BL, verts=bm.verts)
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for m in self.mats:
            me.materials.append(m)
        me.set_sharp_from_angle(angle=math.radians(sharp_deg))
        obj = bpy.data.objects.new(self.name, me)
        (collection or bpy.context.scene.collection).objects.link(obj)
        obj.location = to_bl(location)
        if parent is not None:
            obj.parent = parent
        return obj


def _box_uv(bm, tile):
    """World-scale box mapping: each face projects along its dominant axis.

    Keeps UVs that a piece already has (planes for signs and screens), so only
    faces with no UV yet (all zeros) are mapped.
    """
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        if any(loop[uv].uv.length_squared > 0 for loop in f.loops):
            continue
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for loop in f.loops:
            co = loop.vert.co
            if ax == 0:
                u, v = co.z, co.y
            elif ax == 1:
                u, v = co.x, co.z
            else:
                u, v = co.x, co.y
            loop[uv].uv = (u / tile, v / tile)


def empty(name, parent=None, location=(0, 0, 0), collection=None):
    obj = bpy.data.objects.new(name, None)
    (collection or bpy.context.scene.collection).objects.link(obj)
    obj.location = to_bl(location)
    if parent is not None:
        obj.parent = parent
    return obj


def collection(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


# ---------------------------------------------------------------- budgets and export

def triangles(obj):
    total = 0
    stack = [obj]
    while stack:
        o = stack.pop()
        if o.type == "MESH":
            total += sum(len(p.vertices) - 2 for p in o.data.polygons)
        stack.extend(o.children)
    return total


def export_glb(coll, path):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    stack = list(coll.objects)
    for o in stack:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_image_format="JPEG",
        export_jpeg_quality=82,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_apply=False,
        export_yup=True,
    )
