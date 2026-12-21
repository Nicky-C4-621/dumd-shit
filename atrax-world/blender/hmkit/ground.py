"""Hollowmere's ground: what the streets are made of, and the stones and iron along them.

Three tileable PBR sets, each modelled stone by stone in Blender and baked
selected-to-active onto a flat plane (client/assets/tex/<set>_<map>.jpg):

    cobble     road setts in courses: wet basalt, a few rust and ochre stones,
               mud and standing water in the joints              (2.4 m a tile)
    flagstone  worn slabs for squares and pavements: chipped edges, cracks,
               grime and black moss in the gaps                  (3.6 m a tile)
    mud        ashen mud between: gravel, bone shards, dead grass,
               small puddles                                     (5 m a tile)
    macro      256 px of slow variation (R dirt, G wetness), laid over
               every ground material at a large scale so nothing tiles (72 m)

Each set has _albedo (sRGB), _normal (tangent space, OpenGL +Y, as Blender
bakes it and three.js reads it) and _orm (R ambient occlusion, G roughness,
B metalness = 0). Tiling is exact: the stone layouts are periodic (anything
that crosses the tile's edge is copied to the opposite side before baking) and
all the noise is periodic, so a tile meets its neighbours without a seam.

The models: `kerb` (a metre of worn granite kerbstone, front face toward +z,
the road side), `drain` (an iron gutter grate) and `manhole` (a slotted iron
cover with a faint glow beneath). client/ground.js lays all of it out from
content/world.json "ground".

Interface used by blender/build.py:
    BUDGETS                    triangle budget per asset this module builds
    build_all(coll, kit)       build the module's models into collection `coll`
                               (exported as client/assets/ground.glb); returns {name: root}
    bake_textures(tex_dir)     write the texture files into tex_dir
                               (client/assets/tex), returns {name: path}
"""
import math
import time

import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

from .core import Part, _fbm_tile, empty, glow, lathe, material

BUDGETS = {"kerb": 120, "drain": 150, "manhole": 200}

# Metres one texture tile covers. client/ground.js uses the same numbers.
TILE = {"cobble": 2.4, "flagstone": 3.6, "mud": 5.0, "macro": 72.0}

JPEG_QUALITY = 88
THREADS = 3  # the build machine is shared; Cycles gets three cores


# ---------------------------------------------------------------- small numpy helpers

def _smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def _noise(n, seed, beta, lo=0.0, hi=1.0):
    """Periodic fractal noise (n x n), stretched to [lo, hi]."""
    return lo + (hi - lo) * _fbm_tile(n, seed, beta)


def _band(n, seed, f_lo, f_hi):
    """Periodic band-limited noise in [0, 1]: features between f_lo and f_hi cycles a tile."""
    rng = np.random.default_rng(seed)
    spec = np.fft.fft2(rng.standard_normal((n, n)))
    fy = np.fft.fftfreq(n)[:, None] * n
    fx = np.fft.fftfreq(n)[None, :] * n
    f = np.sqrt(fx * fx + fy * fy)
    spec *= _smooth(f_lo * 0.7, f_lo, f) * (1 - _smooth(f_hi, f_hi * 1.4, f))
    img = np.real(np.fft.ifft2(spec))
    img -= img.min()
    return img / max(1e-9, img.max())


def _sample(img, x, y, tile):
    """Bilinear lookup of a periodic image (row 0 = y 0) at tile coordinates in metres."""
    n = img.shape[0]
    u = (np.asarray(x) / tile * n - 0.5) % n
    v = (np.asarray(y) / tile * n - 0.5) % n
    i0 = np.floor(u).astype(int)
    j0 = np.floor(v).astype(int)
    fu = u - i0
    fv = v - j0
    i1 = (i0 + 1) % n
    j1 = (j0 + 1) % n
    return (img[j0, i0] * (1 - fu) * (1 - fv) + img[j0, i1] * fu * (1 - fv) + img[j1, i0] * (1 - fu) * fv + img[j1, i1] * fu * fv)


def _resize(img, n):
    """Resize a periodic square image (N, N) or (N, N, C): area-average down, bilinear up."""
    N = img.shape[0]
    if N == n:
        return img
    if N > n:
        k = N // n
        return img.reshape(n, k, n, k, *img.shape[2:]).mean(axis=(1, 3))
    c = (np.arange(n) + 0.5) / n * N - 0.5
    i0 = np.floor(c).astype(int)
    f = c - i0
    i0 %= N
    i1 = (i0 + 1) % N
    fx = f[None, :] if img.ndim == 2 else f[None, :, None]
    fy = f[:, None] if img.ndim == 2 else f[:, None, None]
    rows0, rows1 = img[i0], img[i1]
    a = rows0[:, i0] * (1 - fx) + rows0[:, i1] * fx
    b = rows1[:, i0] * (1 - fx) + rows1[:, i1] * fx
    return a * (1 - fy) + b * fy


def _detail_normals(nrm, height, strength):
    """Fold fine periodic surface detail (a height field) into a tangent-space normal map."""
    n = nrm.shape[0]
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength * n / 1024
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength * n / 1024
    base = nrm * 2 - 1
    # whiteout blend
    out = np.stack([base[..., 0] - dx, base[..., 1] - dy, base[..., 2]], axis=-1)
    out /= np.linalg.norm(out, axis=-1, keepdims=True)
    return out * 0.5 + 0.5


def _renormalise(nrm):
    v = nrm * 2 - 1
    v[..., 2] = np.maximum(v[..., 2], 0.05)
    v /= np.linalg.norm(v, axis=-1, keepdims=True)
    return v * 0.5 + 0.5


def _save_jpeg(path, rgb, quality=JPEG_QUALITY):
    """Write an (n, n, 3) array (row 0 = bottom, as Blender stores images) as a JPEG, values as given."""
    n = rgb.shape[0]
    img = bpy.data.images.new("hm_out", rgb.shape[1], n, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    rgba = np.concatenate([np.clip(rgb, 0, 1), np.ones((n, rgb.shape[1], 1))], axis=-1).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel())
    img.file_format = "JPEG"
    img.save(filepath=str(path), quality=quality)
    bpy.data.images.remove(img)
    return path


# ---------------------------------------------------------------- stones as meshes

def _inside(pts, poly):
    x = pts[:, 0:1]
    y = pts[:, 1:2]
    x1, y1 = poly[:, 0], poly[:, 1]
    x2, y2 = np.roll(x1, -1), np.roll(y1, -1)
    cross = ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-12) + x1)
    return cross.sum(axis=1) % 2 == 1


def _seg_dist(pts, a, b):
    """Distance from each point to the nearest of the segments a[i] -> b[i]."""
    ab = b - a
    ap = pts[:, None, :] - a[None]
    t = np.clip((ap * ab[None]).sum(-1) / np.maximum((ab * ab).sum(-1), 1e-12)[None], 0, 1)
    d = ap - t[..., None] * ab[None]
    return np.sqrt((d * d).sum(-1)).min(axis=1)


def _poly_dist(pts, poly):
    return _seg_dist(pts, poly, np.roll(poly, -1, axis=0))


def _line_dist(pts, line):
    return _seg_dist(pts, line[:-1], line[1:])


def _inward(poly):
    """Unit inward normals at the vertices of a counter-clockwise polygon, mitred."""
    e = np.roll(poly, -1, axis=0) - poly
    e /= np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-9)
    ne = np.stack([-e[:, 1], e[:, 0]], axis=1)  # left of travel = inside
    nv = ne + np.roll(ne, 1, axis=0)
    nv /= np.maximum(np.linalg.norm(nv, axis=1, keepdims=True), 1e-9)
    cos = np.clip((nv * ne).sum(1), 0.5, 1.0)
    return nv / cos[:, None]


def _resample(poly, step):
    """Resample a closed outline at an even spacing along its length."""
    seg = np.linalg.norm(np.roll(poly, -1, axis=0) - poly, axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(8, int(round(s[-1] / step)))
    t = np.linspace(0, s[-1], n, endpoint=False)
    closed = np.vstack([poly, poly[:1]])
    return np.stack([np.interp(t, s, closed[:, 0]), np.interp(t, s, closed[:, 1])], axis=1)


def _ccw(poly):
    area = 0.5 * np.sum(poly[:, 0] * np.roll(poly[:, 1], -1) - np.roll(poly[:, 0], -1) * poly[:, 1])
    return poly if area > 0 else poly[::-1].copy()


class _Stone:
    """One stone: a closed outline, rounded over its top edge and skirted down to `base`.

    top(xy) gives the height of the top surface before rounding; `extra` are
    additional interior points (along cracks) the surface needs to resolve.
    """

    def __init__(self, outline, top, base, rh, rv, spacing, rng, extra=None, rings=(0.12, 0.35, 0.65, 1.0)):
        outline = _ccw(np.asarray(outline, float))
        n = len(outline)
        nrm = _inward(outline)
        pts = [outline]
        for f in rings:
            d = f * rh
            ring = outline + nrm * d
            ok = _inside(ring, outline) & (np.abs(_poly_dist(ring, outline) - d) < 0.4 * d + 2e-4)
            pts.append(ring[ok])
        lo, hi = outline.min(0), outline.max(0)
        gx = np.arange(lo[0] + spacing * 0.5, hi[0], spacing)
        gy = np.arange(lo[1] + spacing * 0.5, hi[1], spacing)
        g = np.stack(np.meshgrid(gx, gy), -1).reshape(-1, 2)
        g += rng.uniform(-0.25, 0.25, g.shape) * spacing
        clear = max(rh * 1.2, spacing * 0.55)
        if extra is not None and len(extra):
            ex = extra[_inside(extra, outline)]
            ex = ex[_poly_dist(ex, outline) > min(clear, 0.006)]
            pts.append(ex)
        if len(g):
            g = g[_inside(g, outline)]
            if len(g):
                g = g[_poly_dist(g, outline) > clear]
        if extra is not None and len(extra) and len(g):
            # keep grid points off the extra lines so the triangles stay well shaped
            dd = np.sqrt(((g[:, None, :] - extra[None]) ** 2).sum(-1)).min(1)
            g = g[dd > spacing * 0.45]
        pts.append(g)
        allp = np.vstack([p for p in pts if len(p)])
        out = delaunay_2d_cdt([Vector(p) for p in allp], [], [list(range(n))], 1, 1e-7)
        v2 = np.array([v[:] for v in out[0]])
        tris = np.array([f for f in out[2] if len(f) == 3], dtype=np.int64)
        ring_idx = np.full(n, -1)
        for i, orig in enumerate(out[3]):
            for j in orig:
                if j < n:
                    ring_idx[j] = i
        # top surface with the rounded edge
        d = _poly_dist(v2, outline)
        t = np.clip(d / rh, 0, 1)
        drop = rv * (1 - np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1)))
        z = top(v2) - drop
        # orient the triangles up
        a, b, c = v2[tris[:, 0]], v2[tris[:, 1]], v2[tris[:, 2]]
        area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
        tris[area < 0] = tris[area < 0][:, ::-1]
        nb = len(v2)
        bottom = np.column_stack([v2[ring_idx], np.full(n, base)])
        verts = np.vstack([np.column_stack([v2, z]), bottom])
        j = np.arange(n)
        k = (j + 1) % n
        skirt = np.concatenate([
            np.stack([ring_idx[j], nb + j, nb + k], 1),
            np.stack([ring_idx[j], nb + k, ring_idx[k]], 1),
        ])
        self.verts = verts
        self.tris = np.vstack([tris, skirt])
        self.lo = outline.min(0)
        self.hi = outline.max(0)


class _Soup:
    """Triangles collected for one bake object, with per-vertex colour, data and aux attributes."""

    def __init__(self):
        self.v, self.t, self.col, self.dat, self.aux = [], [], [], [], []
        self.count = 0

    def add(self, verts, tris, col, dat=(1.0, 0.0), aux=(0.5, 0.0, 0.0)):
        n = len(verts)
        self.v.append(np.asarray(verts, float))
        self.t.append(np.asarray(tris, np.int64) + self.count)
        for store, val in ((self.col, col), (self.dat, dat), (self.aux, aux)):
            val = np.asarray(val, float)
            if val.ndim == 1:
                val = np.broadcast_to(val, (n, len(val)))
            if val.shape[1] == 2:
                val = np.column_stack([val, np.zeros(n)])
            store.append(val)
        self.count += n

    def add_tiled(self, verts, tris, lo, hi, tile, margin, **attrs):
        """Add a piece and every copy of it, shifted a tile over, that reaches into the tile (+ margin)."""
        for dx in (-tile, 0.0, tile):
            for dy in (-tile, 0.0, tile):
                if hi[0] + dx < -margin or lo[0] + dx > tile + margin or hi[1] + dy < -margin or lo[1] + dy > tile + margin:
                    continue
                self.add(verts + np.array([dx, dy, 0.0]), tris, **attrs)

    def arrays(self):
        return (np.vstack(self.v), np.vstack(self.t), np.vstack(self.col), np.vstack(self.dat), np.vstack(self.aux))


def _grid(tile, margin, step, height):
    """A heightfield grid over [-margin, tile + margin]^2; height(x, y) -> z."""
    xs = np.arange(-margin, tile + margin + step * 0.5, step)
    gx, gy = np.meshgrid(xs, xs)
    z = height(gx, gy)
    verts = np.column_stack([gx.ravel(), gy.ravel(), z.ravel()])
    n = len(xs)
    i = np.arange(n - 1)
    a = (i[None, :] + i[:, None] * n).ravel()
    tris = np.concatenate([np.stack([a, a + 1, a + n + 1], 1), np.stack([a, a + n + 1, a + n], 1)])
    return verts, tris


def _blob(rng, r, sub=1, squash=(1.0, 1.0, 0.5), rough=0.18):
    """A pebble-ish lump: a jittered, squashed icosphere (verts, tris) around the origin."""
    import bmesh

    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    verts = np.array([v.co[:] for v in bm.verts])
    tris = np.array([[v.index for v in f.verts] for f in bm.faces])
    bm.free()
    k = rng.integers(2, 5)
    d = np.ones(len(verts))
    for _ in range(k):
        axis = rng.normal(size=3)
        axis /= np.linalg.norm(axis)
        d += rng.uniform(-rough, rough) * (verts @ axis / r) ** 2
    d += rng.uniform(-rough * 0.3, rough * 0.3, len(verts))
    return verts * d[:, None] * np.array(squash), tris


def _rot(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s], [s, c]])


# ---------------------------------------------------------------- the bake rig

class _Baker:
    """A temporary Cycles setup: high-poly pieces over a plane covering [0, tile]^2.

    The plane is baked selected-to-active, so whatever the rays from above hit
    first (a stone, the joint fill, standing water) lands in the texture.
    """

    def __init__(self, tile):
        sc = bpy.context.scene
        self.sc = sc
        self.tile = tile
        self.saved = (sc.render.engine, sc.render.threads_mode, sc.render.threads)
        sc.render.engine = "CYCLES"
        sc.cycles.device = "CPU"
        sc.cycles.use_denoising = False
        sc.render.threads_mode = "FIXED"
        sc.render.threads = THREADS
        self.made_world = sc.world is None
        if self.made_world:
            sc.world = bpy.data.worlds.new("hm_ground_bake_world")
        self.hidden = []
        for o in sc.objects:
            if not o.hide_render:
                o.hide_render = True
                self.hidden.append(o)
        self.coll = bpy.data.collections.new("hm_ground_bake")
        sc.collection.children.link(self.coll)
        self.objs = []
        self.mat = self._emit_material()
        self.plane = self._plane()

    def _emit_material(self):
        m = bpy.data.materials.new("hm_ground_bake_emit")
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Strength"].default_value = 1.0
        attrs = {}
        for name in ("hm_col", "hm_dat", "hm_aux"):
            a = nt.nodes.new("ShaderNodeAttribute")
            a.attribute_type = "GEOMETRY"
            a.attribute_name = name
            attrs[name] = a
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(geo.outputs["Position"], sep.inputs[0])
        mr = nt.nodes.new("ShaderNodeMapRange")  # height: -0.05 .. 0.15 m -> 0 .. 1
        mr.inputs["From Min"].default_value = -0.05
        mr.inputs["From Max"].default_value = 0.15
        mr.clamp = True
        nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
        sd = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(attrs["hm_dat"].outputs["Color"], sd.inputs[0])
        cc = nt.nodes.new("ShaderNodeCombineColor")
        nt.links.new(sd.outputs[0], cc.inputs[0])
        nt.links.new(sd.outputs[1], cc.inputs[1])
        nt.links.new(mr.outputs[0], cc.inputs[2])
        self.mode = nt.nodes.new("ShaderNodeValue")
        g1 = nt.nodes.new("ShaderNodeMath")
        g1.operation = "GREATER_THAN"
        g1.inputs[1].default_value = 0.5
        nt.links.new(self.mode.outputs[0], g1.inputs[0])
        g2 = nt.nodes.new("ShaderNodeMath")
        g2.operation = "GREATER_THAN"
        g2.inputs[1].default_value = 1.5
        nt.links.new(self.mode.outputs[0], g2.inputs[0])
        m1 = nt.nodes.new("ShaderNodeMix")
        m1.data_type = "RGBA"
        nt.links.new(g1.outputs[0], m1.inputs["Factor"])
        nt.links.new(attrs["hm_col"].outputs["Color"], m1.inputs[6])
        nt.links.new(cc.outputs[0], m1.inputs[7])
        m2 = nt.nodes.new("ShaderNodeMix")
        m2.data_type = "RGBA"
        nt.links.new(g2.outputs[0], m2.inputs["Factor"])
        nt.links.new(m1.outputs[2], m2.inputs[6])
        nt.links.new(attrs["hm_aux"].outputs["Color"], m2.inputs[7])
        nt.links.new(m2.outputs[2], em.inputs["Color"])
        nt.links.new(em.outputs[0], out.inputs["Surface"])
        return m

    def _plane(self):
        T = self.tile
        me = bpy.data.meshes.new("hm_bake_plane")
        me.from_pydata([(0, 0, -0.06), (T, 0, -0.06), (T, T, -0.06), (0, T, -0.06)], [], [(0, 1, 2, 3)])
        uv = me.uv_layers.new(name="UVMap")
        for loop, co in zip(uv.data, ((0, 0), (1, 0), (1, 1), (0, 1))):
            loop.uv = co
        m = bpy.data.materials.new("hm_ground_bake_target")
        nt = m.node_tree
        self.target = nt.nodes.new("ShaderNodeTexImage")
        nt.nodes.active = self.target
        me.materials.append(m)
        obj = bpy.data.objects.new("hm_bake_plane", me)
        self.coll.objects.link(obj)
        self.target_mat = m
        return obj

    def add(self, name, soup):
        v, t, col, dat, aux = soup.arrays()
        me = bpy.data.meshes.new(name)
        me.from_pydata(v.astype(np.float32), [], t.astype(np.int32))
        me.shade_smooth()
        for nm, vals in (("hm_col", col), ("hm_dat", dat), ("hm_aux", aux)):
            a = me.color_attributes.new(nm, "FLOAT_COLOR", "POINT")
            rgba = np.column_stack([vals, np.ones(len(vals))]).astype(np.float32)
            a.data.foreach_set("color", rgba.ravel())
        me.materials.append(self.mat)
        obj = bpy.data.objects.new(name, me)
        self.coll.objects.link(obj)
        self.objs.append(obj)
        return len(t)

    def bake(self, kind, res, samples, mode=0, ao_distance=0.1):
        img = bpy.data.images.new(f"hm_bake_{kind.lower()}", res, res, alpha=False, float_buffer=True)
        img.colorspace_settings.name = "Non-Color"
        self.target.image = img
        self.target_mat.node_tree.nodes.active = self.target
        self.mode.outputs[0].default_value = float(mode)
        self.sc.cycles.samples = samples
        self.sc.world.light_settings.distance = ao_distance
        vl = bpy.context.view_layer
        vl.update()
        for o in self.sc.objects:
            if o is not None:
                o.select_set(False)
        for o in self.objs:
            o.select_set(True)
        self.plane.select_set(True)
        vl.objects.active = self.plane
        kw = dict(type=kind, use_selected_to_active=True, cage_extrusion=0.4, max_ray_distance=0.0, margin=0, use_clear=True, target="IMAGE_TEXTURES")
        if kind == "NORMAL":
            kw["normal_space"] = "TANGENT"
        bpy.ops.object.bake(**kw)
        buf = np.empty(res * res * 4, np.float32)
        img.pixels.foreach_get(buf)
        bpy.data.images.remove(img)
        return buf.reshape(res, res, 4)[..., :3].astype(np.float64)

    def close(self):
        for o in self.objs + [self.plane]:
            me = o.data
            bpy.data.objects.remove(o)
            bpy.data.meshes.remove(me)
        bpy.data.materials.remove(self.mat)
        bpy.data.materials.remove(self.target_mat)
        bpy.data.collections.remove(self.coll)
        for o in self.hidden:
            o.hide_render = False
        if self.made_world:
            w = self.sc.world
            self.sc.world = None
            bpy.data.worlds.remove(w)
        self.sc.render.engine, self.sc.render.threads_mode, self.sc.render.threads = self.saved
        bpy.context.view_layer.update()


# ---------------------------------------------------------------- cobble: road setts

def _sett_outline(rng, a, b):
    """A sett seen from above: a squarish superellipse, a little lumpy, sometimes chipped."""
    t = np.linspace(0, math.tau, 360, endpoint=False)
    ex = rng.uniform(3.5, 6.0)
    c, s = np.cos(t), np.sin(t)
    x = a * np.sign(c) * np.abs(c) ** (2 / ex)
    y = b * np.sign(s) * np.abs(s) ** (2 / ex)
    r = np.ones_like(t)
    for k in range(2, 6):
        r += rng.uniform(-0.025, 0.025) * np.cos(k * t + rng.uniform(0, math.tau))
    if rng.random() < 0.35:  # a chipped corner or flank
        t0 = rng.uniform(0, math.tau)
        w = rng.uniform(0.15, 0.4)
        dt = np.angle(np.exp(1j * (t - t0)))
        r -= rng.uniform(0.05, 0.12) * np.clip(1 - (dt / w) ** 2, 0, 1)
    return _resample(np.stack([x * r, y * r], 1), 0.006)


def _cobble(baker, rng):
    T = baker.tile
    courses = 16
    pitch = T / courses
    margin = 0.12
    stones = _Soup()
    tri_count = 0
    for j in range(courses):
        k = int(rng.integers(11, 15))
        lens = rng.uniform(0.75, 1.25, k)
        lens *= T / lens.sum()
        x = rng.uniform(0, T)
        sag = rng.uniform(-0.004, 0.004)  # a whole course sits a little high or low
        for L in lens:
            cx = x + L / 2 + rng.uniform(-0.003, 0.003)
            x += L
            cy = (j + 0.5) * pitch + rng.uniform(-0.003, 0.003)
            gap = rng.uniform(0.012, 0.02)
            a = (L - gap) / 2 - rng.uniform(0, 0.004)
            b = (pitch - gap) / 2 - rng.uniform(0, 0.004)
            rot = _rot(rng.uniform(-0.05, 0.05))
            outline = _sett_outline(rng, a, b) @ rot.T + (cx, cy)
            top = 0.036 + sag + rng.normal(0, 0.0025) - (0.006 if rng.random() < 0.07 else 0.0)
            tilt = rng.normal(0, 0.03, 2)
            dome = rng.uniform(0.003, 0.008)
            bumps = [(rng.uniform(-a, a), rng.uniform(-b, b), rng.uniform(0.015, 0.04), rng.uniform(-0.0015, 0.0012)) for _ in range(3)]

            def top_fn(p, cx=cx, cy=cy, a=a, b=b, top=top, tilt=tilt, dome=dome, bumps=bumps, rot=rot):
                q = (p - (cx, cy)) @ rot
                z = top + q @ tilt + dome * (1 - np.clip((q[:, 0] / a) ** 2 + (q[:, 1] / b) ** 2, 0, 1.5))
                for bx, by, s, h in bumps:
                    z += h * np.exp(-((q[:, 0] - bx) ** 2 + (q[:, 1] - by) ** 2) / (s * s))
                return z

            st = _Stone(outline, top_fn, -0.02, rng.uniform(0.018, 0.03), rng.uniform(0.011, 0.018), 0.011, rng)
            kind = rng.random()
            if kind < 0.07:  # rust and ochre
                col = np.array([0.36, 0.2, 0.1]) * rng.uniform(0.7, 1.05)
            elif kind < 0.12:
                col = np.array([0.33, 0.27, 0.15]) * rng.uniform(0.75, 1.0)
            elif kind < 0.18:  # dark red granite
                col = np.array([0.26, 0.16, 0.15]) * rng.uniform(0.8, 1.05)
            elif kind < 0.27:  # pale worn grey
                col = np.array([0.32, 0.33, 0.35]) * rng.uniform(0.85, 1.05)
            else:  # wet basalt, blue-grey
                col = np.array([0.18, 0.195, 0.225]) * rng.uniform(0.7, 1.25)
            polish = rng.uniform(0.0, 1.0)
            stones.add_tiled(st.verts, st.tris, st.lo, st.hi, T, margin, col=col, dat=(1.0, 0.0), aux=(polish, 0.0, 0.0))
    tri_count += baker.add("hm_setts", stones)
    # the joints: gritty mud, a little uneven
    n1 = _noise(256, 31, 1.6)
    n2 = _band(256, 32, 6, 30)
    fill = _Soup()

    def joint_h(x, y):
        return 0.0105 + 0.006 * (_sample(n1, x, y, T) - 0.5) + 0.003 * (_sample(n2, x, y, T) - 0.5)

    v, t = _grid(T, margin, 0.008, joint_h)
    grit = _sample(_noise(256, 33, 0.6), v[:, 0], v[:, 1], T)
    silt = _sample(_band(256, 34, 4, 16), v[:, 0], v[:, 1], T)
    col = np.array([0.075, 0.068, 0.058])[None] * (0.75 + 0.5 * grit[:, None])
    col = col * (1 - 0.5 * silt[:, None]) + np.array([0.16, 0.12, 0.07])[None] * 0.5 * silt[:, None]
    fill.add(v, t, col=col, dat=(0.0, 0.0), aux=(0.0, 0.0, 0.0))
    # standing water, wherever the joints are low enough
    w = 0.0095
    fill.add(np.array([[-margin, -margin, w], [T + margin, -margin, w], [T + margin, T + margin, w], [-margin, T + margin, w]]), np.array([[0, 1, 2], [0, 2, 3]]),
             col=(0.02, 0.024, 0.03), dat=(0.0, 1.0), aux=(0.0, 0.0, 0.0))
    tri_count += baker.add("hm_joints", fill)
    return tri_count


def _compose_cobble(maps, seed):
    col, dat, aux, nrm, ao = maps["col"], maps["dat"], maps["aux"], maps["normal"], maps["ao"]
    n = col.shape[0]
    stone = dat[..., 0]
    water = dat[..., 1]
    joint = np.clip(1 - stone - water, 0, 1)
    h = dat[..., 2] * 0.2 - 0.05  # metres
    ao_hi = _resize(ao[..., 0], n)
    fine = _noise(n, seed, 0.9)
    mottle = _noise(n, seed + 1, 1.7)
    grime_lo = _noise(n, seed + 2, 2.6)
    top = _smooth(0.022, 0.04, h)  # 0 low on the stone, 1 on its crown
    st = col * (0.86 + 0.28 * fine[..., None]) * (0.85 + 0.3 * mottle[..., None])
    st *= (0.72 + 0.42 * top)[..., None]
    grime = np.clip((1 - top) * (0.45 + 0.55 * grime_lo) * 0.75, 0, 1)
    st = st * (1 - grime[..., None]) + np.array([0.07, 0.06, 0.05]) * grime[..., None]
    st *= (0.4 + 0.6 * ao_hi ** 1.3)[..., None]
    jc = col * (0.6 + 0.4 * ao_hi[..., None])
    wc = np.array([0.04, 0.038, 0.036])[None, None] * (0.8 + 0.4 * fine[..., None])
    albedo = st * stone[..., None] + jc * joint[..., None] + wc * water[..., None]
    polish = aux[..., 0]
    rs = 0.6 - 0.2 * top - 0.1 * polish + 0.08 * (fine - 0.5) + 0.06 * grime
    rough = np.clip(rs * stone + (0.1 + 0.06 * (fine - 0.5)) * joint + 0.04 * water, 0.03, 1)
    # fine pitting in the stone, folded into the normals
    pits = (_noise(n, seed + 3, 0.6) - 0.5) * 0.6 + (mottle - 0.5) * 0.4
    nrm = _detail_normals(nrm, pits * stone, 1.2)
    return albedo, nrm, rough


# ---------------------------------------------------------------- flagstone: squares and pavements

def _slab_outline(rng, w, h):
    """A worn rectangular slab: rounded corners, a wavy edge, bites out of it."""
    rc = rng.uniform(0.008, 0.03)
    pts = []
    corners = ((w / 2 - rc, h / 2 - rc, 0), (-w / 2 + rc, h / 2 - rc, 90), (-w / 2 + rc, -h / 2 + rc, 180), (w / 2 - rc, -h / 2 + rc, 270))
    for cx, cy, a0 in corners:
        for a in np.radians(np.linspace(a0, a0 + 90, 7)):
            pts.append((cx + rc * math.cos(a), cy + rc * math.sin(a)))
    poly = _resample(np.array(pts), 0.012)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(poly, axis=0), axis=1))])
    nrm = _inward(poly)
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    inset = np.zeros(len(poly))
    for k in (3, 7, 13, 23):
        inset += rng.uniform(0, 0.0012) * (1 + np.sin(k * math.tau * s / s[-1] + rng.uniform(0, math.tau)))
    inset += rng.uniform(0, 0.0012, len(poly))
    for _ in range(int(rng.integers(1, 5))):  # chips and bites
        s0 = rng.uniform(0, s[-1])
        r = rng.uniform(0.015, 0.06)
        depth = r * rng.uniform(0.25, 0.6)
        ds = np.abs((s - s0 + s[-1] / 2) % s[-1] - s[-1] / 2)
        inset += depth * np.sqrt(np.clip(1 - (ds / r) ** 2, 0, 1))
    if rng.random() < 0.3:  # a broken corner
        cn = rng.integers(0, 4)
        cx, cy = (w / 2 * (1 if cn in (0, 3) else -1), h / 2 * (1 if cn in (0, 1) else -1))
        dc = np.hypot(poly[:, 0] - cx, poly[:, 1] - cy)
        r = rng.uniform(0.05, 0.12)
        inset += np.clip(r - dc, 0, None) * rng.uniform(0.4, 0.8)
    return poly + nrm * inset[:, None]


def _crack(rng, w, h):
    """A jagged crack across a slab (in its local coordinates), or None."""
    side = rng.integers(0, 4)
    u = rng.uniform(-0.35, 0.35)
    start = [(u * w, h / 2), (-w / 2, u * h), (u * w, -h / 2), (w / 2, u * h)][side]
    heading = [-math.pi / 2, 0, math.pi / 2, math.pi][side] + rng.uniform(-0.6, 0.6)
    length = rng.uniform(0.4, 1.1) * min(w, h) * (1.4 if rng.random() < 0.4 else 1.0)
    pts = [np.array(start, float)]
    step = 0.02
    for _ in range(int(length / step)):
        heading += rng.normal(0, 0.35)
        nxt = pts[-1] + step * np.array([math.cos(heading), math.sin(heading)])
        if abs(nxt[0]) > w / 2 + 0.01 or abs(nxt[1]) > h / 2 + 0.01:
            break
        pts.append(nxt)
    return np.array(pts) if len(pts) > 4 else None


def _flagstones(baker, rng):
    T = baker.tile
    margin = 0.15
    rects = []
    rows = int(rng.integers(4, 6))
    hs = rng.uniform(0.7, 1.3, rows)
    hs *= T / hs.sum()
    y = rng.uniform(0, T)
    for rh in hs:
        k = int(rng.integers(3, 6))
        ws = rng.uniform(0.6, 1.4, k)
        ws *= T / ws.sum()
        x = rng.uniform(0, T)
        for w in ws:
            if rng.random() < 0.3 and rh > 0.7:  # two half-height slabs in the course
                f = rng.uniform(0.4, 0.6)
                cut = rng.uniform(0.35, 0.65) * w
                rects.append((x, y, cut, rh))
                rects.append((x + cut, y, w - cut, rh * f))
                rects.append((x + cut, y + rh * f, w - cut, rh * (1 - f)))
            elif rng.random() < 0.25 and w > 0.9:
                f = rng.uniform(0.4, 0.6)
                rects.append((x, y, w * f, rh))
                rects.append((x + w * f, y, w * (1 - f), rh))
            else:
                rects.append((x, y, w, rh))
            x += w
        y += rh
    slabs = _Soup()
    for (x0, y0, w, h) in rects:
        gap = rng.uniform(0.012, 0.024)
        sw, sh = w - gap - rng.uniform(0, 0.012), h - gap - rng.uniform(0, 0.012)
        cx, cy = x0 + w / 2 + rng.uniform(-0.005, 0.005), y0 + h / 2 + rng.uniform(-0.005, 0.005)
        rot = _rot(rng.normal(0, 0.008))
        local = _slab_outline(rng, sw, sh)
        outline = local @ rot.T + (cx, cy)
        top = 0.05 + rng.normal(0, 0.0025) - (0.007 if rng.random() < 0.12 else 0.0)
        tilt = rng.normal(0, 0.006, 2)
        bumps = [(rng.uniform(-sw / 2, sw / 2), rng.uniform(-sh / 2, sh / 2), rng.uniform(0.06, 0.25), rng.uniform(-0.0028, 0.0015)) for _ in range(7)]
        cracks = []
        if rng.random() < 0.5:
            c = _crack(rng, sw, sh)
            if c is not None:
                cracks.append(c)
        extra = []
        for c in cracks:
            seg = np.diff(c, axis=0)
            nrm = np.stack([-seg[:, 1], seg[:, 0]], 1)
            nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
            mid = (c[:-1] + c[1:]) / 2
            for off in (-0.008, -0.003, 0.0, 0.003, 0.008):
                extra.append(mid + nrm * off)
            extra.append(c)
        extra = (np.vstack(extra) @ rot.T + (cx, cy)) if extra else None
        cracks_w = [c @ rot.T + (cx, cy) for c in cracks]

        def top_fn(p, cx=cx, cy=cy, rot=rot, top=top, tilt=tilt, bumps=bumps, cracks_w=cracks_w):
            q = (p - (cx, cy)) @ rot
            z = top + q @ tilt
            for bx, by, s, hh in bumps:
                z += hh * np.exp(-((q[:, 0] - bx) ** 2 + (q[:, 1] - by) ** 2) / (s * s))
            for c in cracks_w:
                d = _line_dist(p, c)
                z -= 0.006 * np.clip(1 - d / 0.0045, 0, 1) ** 1.5
            return z

        st = _Stone(outline, top_fn, -0.01, rng.uniform(0.01, 0.018), rng.uniform(0.005, 0.009), 0.02, rng, extra=extra, rings=(0.2, 0.5, 1.0))
        kind = rng.random()
        if kind < 0.2:  # dark slate
            col = np.array([0.165, 0.17, 0.185]) * rng.uniform(0.9, 1.08)
        elif kind < 0.32:  # warm sandstone, soot-black
            col = np.array([0.245, 0.225, 0.205]) * rng.uniform(0.85, 1.02)
        else:  # grey limestone, worn
            col = np.array([0.225, 0.225, 0.23]) * rng.uniform(0.85, 1.12)
        polish = rng.uniform(0, 1)
        slabs.add_tiled(st.verts, st.tris, st.lo, st.hi, T, margin, col=col, dat=(1.0, 0.0), aux=(polish, 0.0, 0.0))
    tris = baker.add("hm_slabs", slabs)
    # the gaps: grime and black moss
    n1 = _noise(256, 51, 1.8)
    n2 = _band(256, 52, 8, 40)
    moss = _band(256, 53, 3, 12)
    fill = _Soup()

    def joint_h(x, y):
        return 0.036 + 0.007 * (_sample(n1, x, y, T) - 0.5) + 0.004 * (_sample(n2, x, y, T) - 0.5)

    v, t = _grid(T, margin, 0.01, joint_h)
    m = _smooth(0.55, 0.75, _sample(moss, v[:, 0], v[:, 1], T))
    grit = _sample(_noise(256, 54, 0.6), v[:, 0], v[:, 1], T)
    col = np.array([0.065, 0.06, 0.055])[None] * (0.7 + 0.6 * grit[:, None])
    col = col * (1 - m[:, None]) + np.array([0.07, 0.09, 0.045])[None] * m[:, None]
    fill.add(v, t, col=col, dat=(0.0, 0.0), aux=np.column_stack([m, np.zeros(len(m)), np.zeros(len(m))]))
    w = 0.034
    fill.add(np.array([[-margin, -margin, w], [T + margin, -margin, w], [T + margin, T + margin, w], [-margin, T + margin, w]]), np.array([[0, 1, 2], [0, 2, 3]]),
             col=(0.02, 0.024, 0.03), dat=(0.0, 1.0), aux=(0.0, 0.0, 0.0))
    tris += baker.add("hm_gaps", fill)
    return tris


def _compose_flagstone(maps, seed):
    col, dat, aux, nrm, ao = maps["col"], maps["dat"], maps["aux"], maps["normal"], maps["ao"]
    n = col.shape[0]
    stone = dat[..., 0]
    water = dat[..., 1]
    joint = np.clip(1 - stone - water, 0, 1)
    h = dat[..., 2] * 0.2 - 0.05
    ao_hi = _resize(ao[..., 0], n)
    fine = _noise(n, seed, 0.8)
    mottle = _noise(n, seed + 1, 1.8)
    stain = _noise(n, seed + 2, 2.8)
    speck = _noise(n, seed + 4, 0.2)
    worn = _smooth(0.044, 0.053, h)
    st = col * (0.84 + 0.3 * fine[..., None]) * (0.8 + 0.4 * mottle[..., None])
    st *= (0.85 + 0.2 * worn)[..., None]
    soot = _smooth(0.45, 0.85, stain) * 0.55
    st = st * (1 - soot[..., None]) + np.array([0.05, 0.045, 0.04]) * soot[..., None]
    pale = _smooth(0.82, 0.95, speck) * 0.35  # lime bloom and ash in the pores
    st = st * (1 - pale[..., None]) + np.array([0.42, 0.41, 0.39]) * pale[..., None]
    st *= (0.42 + 0.58 * ao_hi ** 1.2)[..., None]
    jc = col * (0.55 + 0.45 * ao_hi[..., None])
    wc = np.array([0.04, 0.038, 0.036])[None, None] * (0.8 + 0.4 * fine[..., None])
    albedo = st * stone[..., None] + jc * joint[..., None] + wc * water[..., None]
    polish = aux[..., 0]
    mossy = aux[..., 0] * joint
    rs = 0.62 - 0.12 * worn - 0.12 * polish + 0.1 * (fine - 0.5) + 0.1 * soot
    rough = np.clip(rs * stone + (0.14 + 0.3 * mossy + 0.05 * (fine - 0.5)) * joint + 0.04 * water, 0.03, 1)
    pits = (_noise(n, seed + 3, 0.5) - 0.5) * 0.5 + (mottle - 0.5) * 0.5
    nrm = _detail_normals(nrm, pits * stone, 1.0)
    return albedo, nrm, rough


# ---------------------------------------------------------------- mud: the ground between

def _mud(baker, rng):
    T = baker.tile
    margin = 0.15
    lo = _noise(256, 71, 3.2)
    mid = _band(256, 72, 6, 22)
    hi = _band(256, 73, 25, 90)
    puddle = _band(256, 74, 3, 7)

    def mud_h(x, y):
        p = _smooth(0.62, 0.85, _sample(puddle, x, y, T))
        return 0.02 + 0.018 * (_sample(lo, x, y, T) - 0.5) + 0.008 * (_sample(mid, x, y, T) - 0.5) + 0.0025 * (_sample(hi, x, y, T) - 0.5) - 0.012 * p

    ground = _Soup()
    v, t = _grid(T, margin, 0.014, mud_h)
    ragged = _sample(_band(256, 78, 18, 60), v[:, 0], v[:, 1], T)
    ash = _smooth(0.6, 0.8, _sample(_band(256, 75, 3, 10), v[:, 0], v[:, 1], T) * 0.8 + ragged * 0.3)
    tone = _sample(_noise(256, 76, 1.2), v[:, 0], v[:, 1], T)
    col = np.array([0.105, 0.095, 0.085])[None] * (0.75 + 0.5 * tone[:, None])
    col = col * (1 - 0.45 * ash[:, None]) + np.array([0.24, 0.235, 0.225])[None] * 0.45 * ash[:, None]
    ground.add(v, t, col=col, dat=(0.0, 0.0), aux=np.column_stack([0.45 + 0.3 * ash, np.zeros(len(v)), np.zeros(len(v))]))
    hvals = v[:, 2]
    w = float(np.quantile(hvals, 0.018))
    ground.add(np.array([[-margin, -margin, w], [T + margin, -margin, w], [T + margin, T + margin, w], [-margin, T + margin, w]]), np.array([[0, 1, 2], [0, 2, 3]]),
               col=(0.02, 0.023, 0.028), dat=(0.0, 1.0), aux=(0.03, 0.0, 0.0))
    tris = baker.add("hm_mud", ground)

    bits = _Soup()
    dens = _noise(256, 77, 2.4)
    # gravel, thick in drifts
    placed = 0
    while placed < 1300:
        x, y = rng.uniform(0, T, 2)
        if rng.random() > 0.15 + 0.85 * _smooth(0.35, 0.75, _sample(dens, x, y, T)):
            continue
        r = rng.uniform(0.005, 0.016) * (1.8 if rng.random() < 0.1 else 1.0)
        pv, pt = _blob(rng, r, 1, (1.0, rng.uniform(0.65, 1.0), rng.uniform(0.4, 0.65)))
        pv[:, :2] = pv[:, :2] @ _rot(rng.uniform(0, math.tau)).T
        pv += (x, y, float(mud_h(np.array([x]), np.array([y]))[0]) + r * 0.05)
        kind = rng.random()
        col = (np.array([0.13, 0.13, 0.14]) if kind < 0.55 else np.array([0.17, 0.13, 0.095]) if kind < 0.85 else np.array([0.3, 0.29, 0.27])) * rng.uniform(0.7, 1.2)
        bits.add_tiled(pv, pt, pv.min(0)[:2], pv.max(0)[:2], T, margin, col=col, dat=(1.0, 0.0), aux=(0.38, 0.0, 0.0))
        placed += 1
    # bone shards and splinters, pale and filthy
    for _ in range(70):
        x, y = rng.uniform(0, T, 2)
        L = rng.uniform(0.02, 0.07) * (2.0 if rng.random() < 0.12 else 1.0)
        wd = L * rng.uniform(0.15, 0.35)
        pv, pt = _blob(rng, 1.0, 2, (L / 2, wd / 2, wd * rng.uniform(0.3, 0.45)), rough=0.12)
        bend = rng.uniform(-0.25, 0.25)
        pv[:, 1] += bend * (pv[:, 0] / max(L / 2, 1e-6)) ** 2 * wd
        pv[:, :2] = pv[:, :2] @ _rot(rng.uniform(0, math.tau)).T
        pv += (x, y, float(mud_h(np.array([x]), np.array([y]))[0]) + wd * 0.08)
        col = np.array([0.52, 0.49, 0.41]) * rng.uniform(0.6, 1.0)
        bits.add_tiled(pv, pt, pv.min(0)[:2], pv.max(0)[:2], T, margin, col=col, dat=(1.0, 0.0), aux=(0.62, 0.0, 0.0))
    # dead grass: tufts beaten flat by the rain
    for _ in range(26):
        x, y = rng.uniform(0, T, 2)
        base = float(mud_h(np.array([x]), np.array([y]))[0])
        tint = rng.choice([np.array([0.36, 0.31, 0.2]), np.array([0.22, 0.2, 0.13]), np.array([0.3, 0.29, 0.25])]) * rng.uniform(0.7, 1.05)
        lean = rng.uniform(0, math.tau)
        for _b in range(int(rng.integers(14, 30))):
            ang = lean + rng.normal(0, 0.55)
            L = rng.uniform(0.08, 0.24)
            wd = rng.uniform(0.006, 0.012)
            bx, by = rng.normal(0, 0.025, 2)
            steps = 5
            s = np.linspace(0, 1, steps)
            dirv = np.array([math.cos(ang), math.sin(ang)])
            side = np.array([-dirv[1], dirv[0]])
            curl = rng.uniform(-0.4, 0.4)
            pts2 = (x + bx, y + by) + np.outer(s * L, dirv) + np.outer(curl * s * s * L, side)
            z = base + 0.002 + rng.uniform(0.004, 0.016) * np.sin(np.pi * np.clip(s * 1.3, 0, 1)) * (1 - s * 0.6)
            half = wd * (1 - 0.8 * s) / 2
            left = np.column_stack([pts2 + side * half[:, None], z])
            right = np.column_stack([pts2 - side * half[:, None], z + 0.0005])
            pv = np.vstack([left, right])
            i = np.arange(steps - 1)
            pt = np.concatenate([np.stack([i, i + steps, i + 1], 1), np.stack([i + 1, i + steps, i + 1 + steps], 1)])
            pt = np.vstack([pt, pt[:, ::-1]])  # both sides: blades are thin
            bits.add_tiled(pv, pt, pv.min(0)[:2], pv.max(0)[:2], T, margin, col=tint * rng.uniform(0.85, 1.1), dat=(1.0, 0.0), aux=(0.8, 0.0, 0.0))
    tris += baker.add("hm_bits", bits)
    return tris


def _compose_mud(maps, seed):
    col, dat, aux, nrm, ao = maps["col"], maps["dat"], maps["aux"], maps["normal"], maps["ao"]
    n = col.shape[0]
    bit = dat[..., 0]
    water = dat[..., 1]
    mud = np.clip(1 - bit - water, 0, 1)
    ao_hi = _resize(ao[..., 0], n)
    fine = _noise(n, seed, 0.7)
    clump = _band(n, seed + 1, 20, 120)
    speck = _noise(n, seed + 2, 0.1)
    # mud: clumps and grit, pale ash flecks
    mc = col * (0.8 + 0.4 * fine[..., None]) * (0.85 + 0.3 * clump[..., None])
    flecks = _smooth(0.86, 0.97, speck)[..., None] * 0.5
    mc = mc * (1 - flecks) + np.array([0.33, 0.32, 0.3]) * flecks
    mc *= (0.55 + 0.45 * ao_hi ** 1.5)[..., None]
    bc = col * (0.75 + 0.35 * ao_hi[..., None]) * (0.9 + 0.2 * fine[..., None])
    wc = np.array([0.065, 0.058, 0.05])[None, None] * (0.85 + 0.3 * fine[..., None])
    # a dark wet rim around the standing water
    rim = np.clip(_blur(water, 6) * 2.2 - water, 0, 1)
    mc *= (1 - 0.25 * rim)[..., None]
    albedo = mc * mud[..., None] + bc * bit[..., None] + wc * water[..., None]
    rbase = aux[..., 0]
    rough = rbase * (mud + bit) + 0.035 * water
    rough = rough - 0.25 * rim * mud + 0.08 * (fine - 0.5)
    rough = np.clip(rough, 0.03, 1)
    detail = (fine - 0.5) * 0.35 + (clump - 0.5) * 0.65
    nrm = _detail_normals(nrm, detail * mud, 0.7)
    return albedo, nrm, rough


def _blur(img, r):
    """A periodic box blur, a few passes, radius r pixels."""
    out = img
    for _ in range(3):
        acc = np.zeros_like(out)
        for k in range(-r, r + 1):
            acc += np.roll(out, k, axis=0)
        out = acc / (2 * r + 1)
        acc = np.zeros_like(out)
        for k in range(-r, r + 1):
            acc += np.roll(out, k, axis=1)
        out = acc / (2 * r + 1)
    return out


# ---------------------------------------------------------------- baking the sets

SETS = {
    # name: (builder, composer, albedo px, normal px, orm px, ao distance, seed)
    "cobble": (_cobble, _compose_cobble, 1024, 1024, 512, 0.05, 1101),
    "flagstone": (_flagstones, _compose_flagstone, 1024, 1024, 512, 0.08, 1202),
    "mud": (_mud, _compose_mud, 1024, 512, 512, 0.06, 1303),
}


def bake_set(name, tex_dir, log=print):
    build, compose, n_alb, n_nrm, n_orm, ao_dist, seed = SETS[name]
    t0 = time.time()
    baker = _Baker(TILE[name])
    try:
        rng = np.random.default_rng(seed)
        tris = build(baker, rng)
        t1 = time.time()
        maps = {
            "col": baker.bake("EMIT", n_alb, 4, mode=0),
            "dat": baker.bake("EMIT", n_alb, 4, mode=1),
            "aux": baker.bake("EMIT", n_alb, 2, mode=2),
            "normal": baker.bake("NORMAL", n_alb, 6),
            "ao": baker.bake("AO", n_orm, 24, ao_distance=ao_dist),
        }
    finally:
        baker.close()
    t2 = time.time()
    albedo, nrm, rough = compose(maps, seed)
    nrm = _renormalise(_resize(nrm, n_nrm))
    orm = np.stack([maps["ao"][..., 0], _resize(rough, n_orm), np.zeros((n_orm, n_orm))], axis=-1)
    out = {
        f"{name}_albedo": _save_jpeg(tex_dir / f"{name}_albedo.jpg", albedo),
        f"{name}_normal": _save_jpeg(tex_dir / f"{name}_normal.jpg", nrm),
        f"{name}_orm": _save_jpeg(tex_dir / f"{name}_orm.jpg", orm),
    }
    log(f"  ground {name}: {tris} triangles modelled in {t1 - t0:.1f}s, baked in {t2 - t1:.1f}s, composed in {time.time() - t2:.1f}s")
    return out, maps


def bake_macro(tex_dir, n=256, seed=1404):
    """Slow variation for the whole city: R dirt, G wetness (both periodic)."""
    dirt = _noise(n, seed, 2.6) * 0.65 + _noise(n, seed + 1, 1.6) * 0.35
    dirt = _smooth(0.25, 0.8, dirt)
    wet = _noise(n, seed + 2, 2.4) * 0.75 + _noise(n, seed + 3, 1.4) * 0.25
    wet = _smooth(0.3, 0.75, wet)
    rgb = np.stack([dirt, wet, np.zeros_like(dirt)], axis=-1)
    return {"macro": _save_jpeg(tex_dir / "macro.jpg", rgb, quality=92)}


def bake_textures(tex_dir):
    out = {}
    for name in SETS:
        files, _maps = bake_set(name, tex_dir)
        out.update(files)
    out.update(bake_macro(tex_dir))
    return out


# ---------------------------------------------------------------- models

def _bm(verts, faces):
    import bmesh

    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for f in faces:
        bm.faces.new([vs[i] for i in f])
    return bm


def _open_box(lo, hi, sides):
    """Some faces of an axis-aligned box (three.js space), wound to face outward."""
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    quads = {
        "top": [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)],
        "+x": [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
        "-x": [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
        "+z": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
        "-z": [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
    }
    verts, faces = [], []
    for sd in sides:
        faces.append(list(range(len(verts), len(verts) + 4)))
        verts.extend(quads[sd])
    return _bm(verts, faces)


def build_kerb(coll, mt):
    """A metre of granite kerbstone: x along the street, +z toward the road.

    Stands on y = 0 with its top 9 cm up; the client lays one every metre along
    the road edges, sunk to the road surface, a little crooked each.
    """
    root = empty("kerb", collection=coll)
    rng = np.random.default_rng(7)
    #       z (road side +)  y: a worn front arris, a flat top, sunk sides
    prof = [(0.15, -0.06), (0.15, 0.06), (0.125, 0.087), (-0.15, 0.092), (-0.15, -0.03)]
    xs = (-0.5, 0.5)
    verts = []
    for x in xs:
        for j, (z, y) in enumerate(prof):
            if j in (1, 2, 3):  # no two ends quite alike
                y -= rng.uniform(0, 0.004)
                z -= rng.uniform(0, 0.004) if j == 2 else 0.0
            verts.append((x, y, z))
    n = len(prof)
    faces = [[j, n + j, n + j + 1, j + 1] for j in range(n - 1)]
    faces.append(list(range(n)))  # end at -x
    faces.append([n + j for j in reversed(range(n))])  # end at +x
    p = Part("kerb_stone")
    p.add(_bm(verts, faces), mt["kerb"])
    p.build(parent=root, collection=coll, uv_tile=1.0, sharp_deg=30)
    return root


def build_drain(coll, mt):
    """An iron gutter grate, 0.6 m along the kerb (x) by 0.38 m, sitting just proud of the road."""
    root = empty("drain", collection=coll)
    p = Part("drain_grate")
    y0, top = 0.026, 0.05
    for lo, hi, sides in (
        ((-0.3, y0, 0.14), (0.3, top, 0.19), ("top", "+z", "-z")),
        ((-0.3, y0, -0.19), (0.3, top, -0.14), ("top", "-z", "+z")),
        ((-0.3, y0, -0.14), (-0.25, top, 0.14), ("top", "-x", "+x")),
        ((0.25, y0, -0.14), (0.3, top, 0.14), ("top", "+x", "-x")),
    ):
        p.add(_open_box(lo, hi, sides), mt["iron"])
    for k in range(7):
        x = -0.25 + (k + 0.5) * 0.5 / 7
        p.add(_open_box((x - 0.012, 0.03, -0.14), (x + 0.012, 0.047, 0.14), ("top", "+x", "-x")), mt["iron"])
    p.add(_open_box((-0.25, 0.03, -0.012), (0.25, 0.044, 0.012), ("top", "+z", "-z")), mt["iron"])
    p.add(_open_box((-0.25, 0.0, -0.14), (0.25, 0.036, 0.14), ("top",)), mt["iron"])  # the dark below
    p.build(parent=root, collection=coll, uv_tile=1.0)
    return root


def build_manhole(coll, mt):
    """A round slotted iron cover over the undercity: something down there still glows."""
    root = empty("manhole", collection=coll)
    p = Part("manhole_cover")
    p.add(lathe([(0.31, 0.034), (0.31, 0.05), (0.38, 0.05), (0.38, 0.026)], 12), mt["iron"])
    for z in (-0.2, -0.1, 0.0, 0.1, 0.2):
        half = math.sqrt(0.31 ** 2 - (abs(z) + 0.025) ** 2)
        p.add(_open_box((-half, 0.036, z - 0.025), (half, 0.047, z + 0.025), ("top", "+z", "-z")), mt["iron"])
    ring = [(0.31 * math.sin(a), 0.037, 0.31 * math.cos(a)) for a in np.linspace(0, math.tau, 12, endpoint=False)]
    p.add(_bm(ring, [list(range(12))]), mt["undercity"])
    p.build(parent=root, collection=coll, uv_tile=1.0)
    return root


def build_all(coll, kit):
    mt = {
        "kerb": material("ground_kerb", (0.07, 0.068, 0.068), rough=0.55),
        "iron": material("ground_iron", (0.02, 0.021, 0.024), metal=0.85, rough=0.45),
        "undercity": glow("ground_undercity", (0.16, 0.16, 0.16)),  # tinted per manhole by the client
    }
    return {
        "kerb": build_kerb(coll, mt),
        "drain": build_drain(coll, mt),
        "manhole": build_manhole(coll, mt),
    }
