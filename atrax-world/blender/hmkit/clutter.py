"""Hollowmere clutter: the small things that make the city feel lived-in and dead.

Graves and their iron fences, dead trees, rubble and fallen columns, oil drums
(one burning), crates, bollards, steam vents, cable, a broken cart, candles and
tufts of dead grass. client/clutter.js scatters them with instancing, so every
asset here is one draw call per material for all of its copies: each one uses
at most two materials (plus a glow), and its colours live in vertex colours
over a shared grime texture rather than in more materials.

Interface used by blender/build.py:
    BUDGETS                    triangle budget per asset this module builds
    build_all(coll, kit)       build the models into collection `coll`
                               (exported as client/assets/clutter.glb); returns {name: root}
    bake_textures(tex_dir)     nothing to bake: the two small grime maps ride inside the .glb

Everything stands on y = 0, centred on x = z = 0, front toward +z. Many copies
of each are drawn at once, so the budgets are small (the client places a few
thousand of these in all: keep it that way).
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector

from .core import (
    M,
    Part,
    _fbm_tile,
    _image,
    _normal_from_height,
    arch_outline,
    box,
    cone,
    cyl,
    empty,
    glow,
    hexrgb,
    ico,
    jitter,
    lathe,
    material,
    plane,
    prism,
    sphere,
    torus,
    tube,
    xf,
)

TAU = math.tau

BUDGETS = {
    "grave_cross": 240,
    "grave_slab": 180,
    "grave_obelisk": 200,
    "fence_iron": 130,
    "fence_post": 140,
    "tree_dead_a": 1200,
    "tree_dead_b": 1000,
    "tree_dead_c": 500,
    "rubble_a": 420,
    "rubble_b": 480,
    "column_fallen": 420,
    "drum_rusty": 200,
    "drum_burning": 260,
    "crates": 260,
    "bollard": 180,
    "steam_vent": 120,
    "cable_coil": 420,
    "cart_broken": 460,
    "candles": 300,
    "grass_dead": 40,
}

# Vertex colours (sRGB, multiplied by the material's grime texture).
STONE = (0.56, 0.56, 0.58)
STONE_OLD = (0.47, 0.47, 0.47)
MOSS = (0.2, 0.25, 0.14)
MUD = (0.2, 0.16, 0.12)
BARK = (0.2, 0.18, 0.165)
DEADWOOD = (0.44, 0.42, 0.38)
WOOD = (0.36, 0.28, 0.2)
WOOD_DARK = (0.2, 0.15, 0.11)
IRON = (0.2, 0.2, 0.21)
RUST = (0.42, 0.19, 0.08)
PAINT = (0.6, 0.6, 0.6)  # drums: tinted per copy by the client
RUBBER = (0.08, 0.08, 0.085)
WAX = (0.78, 0.73, 0.6)
BONE = (0.62, 0.58, 0.48)


# ---------------------------------------------------------------- vertex colour

class VPart(Part):
    """A Part whose pieces each carry a vertex colour (sRGB), optionally shaded
    per vertex by `shade(co, colour)`, so one material can be many tones."""

    def add(self, piece, mat, matrix=None, smooth=False, color=(0.5, 0.5, 0.5), shade=None):
        n0 = len(self.bm.faces)
        super().add(piece, mat, matrix, smooth)
        # look the layer up each time: the first from_mesh may reset the layout
        layer = self.bm.loops.layers.color.get("Col") or self.bm.loops.layers.color.new("Col")
        faces = self.bm.faces
        faces.ensure_lookup_table()
        for i in range(n0, len(faces)):
            for loop in faces[i].loops:
                c = shade(loop.vert.co, color) if shade else color
                loop[layer] = (min(1.0, max(0.0, c[0])), min(1.0, max(0.0, c[1])), min(1.0, max(0.0, c[2])), 1.0)
        return self


def _hash(ix, iy, iz, seed):
    h = ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791) ^ (seed * 2654435761)) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def noise3(x, y, z, seed=0):
    """Smooth value noise in [0, 1]."""
    ix, iy, iz = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - ix, y - iy, z - iz
    ux, uy, uz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)

    def h(a, b, c):
        return _hash(ix + a, iy + b, iz + c, seed)

    def lerp(a, b, t):
        return a + (b - a) * t

    x00 = lerp(h(0, 0, 0), h(1, 0, 0), ux)
    x10 = lerp(h(0, 1, 0), h(1, 1, 0), ux)
    x01 = lerp(h(0, 0, 1), h(1, 0, 1), ux)
    x11 = lerp(h(0, 1, 1), h(1, 1, 1), ux)
    return lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz)


def _smooth(a, b, t):
    t = min(1.0, max(0.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def _mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def weather(scale=2.5, var=0.22, wet=0.45, wet_h=0.45, stain=None, amount=0.0, stain_lo=0.5, stain_hi=0.72, seed=0):
    """Vertex shading: mottled, darker and wetter near the ground, with patches
    of `stain` (moss, rust) where a second noise runs high."""

    def shade(co, base):
        n = noise3(co.x * scale, co.y * scale, co.z * scale, seed)
        k = (1 - var) + 2 * var * n
        g = 1 - wet * max(0.0, 1 - co.y / wet_h) if wet_h > 0 else 1
        c = tuple(b * k * g for b in base)
        if stain is not None and amount > 0:
            s = noise3(co.x * scale * 1.7 + 11.3, co.y * scale * 1.7, co.z * scale * 1.7 - 4.1, seed + 1)
            # stains gather low down
            s += 0.18 * max(0.0, 1 - co.y / 0.8)
            c = _mix(c, stain, _smooth(stain_lo, stain_hi, s) * amount)
        return c

    return shade


# ---------------------------------------------------------------- materials

def _grime_textures(n=256, seed=303):
    """Two small tiling maps shared by every clutter asset: a grey grime
    (multiplied by vertex colour) and its normal map. Mean about 0.8 sRGB so the
    vertex colours carry the tone."""
    a = _fbm_tile(n, seed, 2.3)
    b = _fbm_tile(n, seed + 1, 1.2)
    c = _fbm_tile(n, seed + 2, 2.9)
    rng = np.random.default_rng(seed)
    pits = (rng.random((n, n)) < 0.012).astype(float)
    pits = np.maximum(pits, np.roll(pits, 1, axis=0) * 0.6)
    v = 0.7 + 0.22 * a + 0.1 * b - 0.22 * np.clip((c - 0.62) / 0.2, 0, 1) - 0.25 * pits
    v = np.clip(v, 0.3, 1.0)
    albedo = np.stack([v, v * 0.99, v * 0.97], axis=-1)
    height = 0.55 * b + 0.35 * a - 0.4 * pits
    return _image("cl_grime", albedo), _image("cl_grime_n", _normal_from_height(height, 2.4), non_color=True)


def _rust_texture(n=256, seed=311):
    """Grey metal with orange-brown rust blooms and streaks running down."""
    a = _fbm_tile(n, seed, 2.0)
    f = _fbm_tile(n, seed + 1, 1.1)
    s0 = _fbm_tile(n, seed + 2, 2.4)
    streak = sum(np.roll(s0, k, axis=0) for k in range(0, 48, 4)) / 12
    m = np.clip((a + 0.35 * streak - 0.72) / 0.22, 0, 1)
    grey = np.array([0.74, 0.74, 0.76])
    rust = np.array([0.95, 0.52, 0.26])
    col = grey[None, None, :] * (1 - m[..., None]) + rust[None, None, :] * m[..., None]
    col *= (0.82 + 0.18 * f)[..., None]
    return _image("cl_rust", np.clip(col, 0, 1))


def _vc_material(name, rough, metal=0.0, tex=None, normal=None, ns=1.0, double=False):
    """Base colour = vertex colour (x texture): one material, many tones."""
    m = material(name, (1.0, 1.0, 1.0), metal=metal, rough=rough, normal=normal, normal_strength=ns, double=double)
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    if tex is None:
        nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = tex
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        nt.links.new(t.outputs["Color"], mix.inputs[6])
        nt.links.new(vc.outputs["Color"], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    return m


def _scaled(hexcol, k):
    return tuple(c * k for c in hexrgb(hexcol))


def materials(kit):
    grime, grime_n = _grime_textures()
    rust = _rust_texture()
    return {
        "rough": _vc_material("cl_rough", rough=0.9, tex=grime, normal=grime_n, ns=0.8),
        "metal": _vc_material("cl_metal", rough=0.55, metal=0.6, tex=rust, normal=kit.get("hammered") or grime_n, ns=0.6),
        "grass": _vc_material("cl_grass", rough=0.85, double=True),
        "fire": glow("cl_fire", hexrgb("#ff8a3d")),
        "candle": glow("cl_candle", hexrgb("#ffb36b")),
        "vent": glow("cl_vent", _scaled("#9dff4f", 0.18)),
        "band": glow("cl_band", _scaled("#ff2a3d", 0.55)),
    }


# ---------------------------------------------------------------- small helpers

def _mound(length=1.8, width=0.8, height=0.2):
    """A low hump of grave earth, centred on the origin (only the top half exists)."""
    bm = lathe([(0.0, 1.0), (0.5, 0.8), (0.85, 0.35), (1.0, -0.15)], 10)
    return xf(bm, M(scale=(width / 2, height, length / 2)))


def _reverse(bm):
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return bm


MOSS_STONE = weather(scale=3.0, var=0.2, wet=0.5, wet_h=0.5, stain=MOSS, amount=0.6, seed=1)
EARTH = weather(scale=2.0, var=0.3, wet=0.0, wet_h=0, stain=(0.14, 0.15, 0.09), amount=0.7, seed=5)


def _root_and_part(coll, name):
    return empty(name, collection=coll), VPart(f"{name}_mesh")


# ---------------------------------------------------------------- graves

def grave_slab(coll, mt):
    root, p = _root_and_part(coll, "grave_slab")
    S = mt["rough"]
    stone = prism(arch_outline(0.64, 1.0, 0.74, 4, pointed=False), 0.13)
    for v in stone.verts:  # a chip out of the right shoulder
        if v.co.x > 0.14 and v.co.y > 0.76:
            v.co.y -= 0.45 * (v.co.x - 0.12)
            v.co.x -= 0.03
    jitter(stone, 0.006, seed=3)
    p.add(stone, S, M((0, 0.06, 0), (-0.035, 0, 0)), color=STONE, shade=MOSS_STONE)
    p.add(box(0.8, 0.14, 0.3), S, M((0, 0.04, 0.02)), color=STONE_OLD, shade=MOSS_STONE)
    p.add(box(0.42, 0.34, 0.012), S, M((0, 0.6, 0.07), (-0.035, 0, 0)), color=(0.3, 0.3, 0.31), shade=MOSS_STONE)  # worn epitaph
    p.add(_mound(1.7, 0.72, 0.17), S, M((0, 0, 1.0)), color=MUD, shade=EARTH, smooth=True)
    p.build(parent=root, collection=coll, uv_tile=1.2)
    return root


def grave_cross(coll, mt):
    root, p = _root_and_part(coll, "grave_cross")
    S = mt["rough"]
    p.add(box(0.62, 0.2, 0.46), S, M((0, 0.07, 0)), color=STONE_OLD, shade=MOSS_STONE)
    p.add(box(0.44, 0.16, 0.32), S, M((0, 0.24, 0)), color=STONE, shade=MOSS_STONE)
    p.add(box(0.15, 1.32, 0.12), S, M((0, 0.98, 0)), color=STONE, shade=MOSS_STONE)
    arm = box(0.56, 0.14, 0.12)
    for v in arm.verts:  # the right arm snapped off short
        if v.co.x > 0:
            v.co.x -= 0.1
            v.co.y += 0.025 * (1 if v.co.z > 0 else -1)
    p.add(arm, S, M((-0.02, 1.38, 0)), color=STONE, shade=MOSS_STONE)
    ring = torus(0.2, 0.03, 9, 3, arc=TAU * 0.76)
    p.add(ring, S, M((0, 1.38, 0), (0, 0, TAU * 0.235)), color=STONE, shade=MOSS_STONE)
    p.add(_mound(1.65, 0.7, 0.16), S, M((0, 0, 0.98)), color=MUD, shade=EARTH, smooth=True)
    p.add(xf(jitter(box(0.1, 0.08, 0.12), 0.015, seed=4), M((0.42, 0.04, 0.35), (0.3, 0.8, 0.2))), S, color=STONE, shade=MOSS_STONE)  # the lost arm
    p.build(parent=root, collection=coll, uv_tile=1.2)
    return root


def grave_obelisk(coll, mt):
    root, p = _root_and_part(coll, "grave_obelisk")
    S = mt["rough"]
    p.add(box(0.86, 0.24, 0.86, bev=0.03), S, M((0, 0.1, 0)), color=STONE_OLD, shade=MOSS_STONE)
    p.add(box(0.64, 0.34, 0.64, bev=0.025), S, M((0, 0.39, 0)), color=STONE, shade=MOSS_STONE)
    p.add(cyl(0.21, 0.3, 1.95, 4), S, M((0, 1.535, 0), (0, math.pi / 4, 0)), color=STONE, shade=MOSS_STONE)
    p.add(cone(0.225, 0.3, 4), S, M((0, 2.66, 0), (0, math.pi / 4, 0)), color=STONE, shade=MOSS_STONE)
    p.add(box(0.3, 0.24, 0.012), S, M((0, 0.72, 0.21), (-0.04, 0, 0)), color=(0.3, 0.3, 0.31), shade=MOSS_STONE)  # plaque
    p.add(xf(jitter(box(0.2, 0.12, 0.16), 0.02, seed=6), M((0.48, 0.05, 0.36), (0.2, 0.6, 0.1))), S, color=STONE, shade=MOSS_STONE)
    p.build(parent=root, collection=coll, uv_tile=1.2)
    return root


# ---------------------------------------------------------------- fence

RUSTY = weather(scale=4.0, var=0.25, wet=0.3, wet_h=0.4, stain=RUST, amount=0.7, seed=9)


def fence_iron(coll, mt):
    """A 2 m run of spiked railing along x (posts stand at x = +-1)."""
    root, p = _root_and_part(coll, "fence_iron")
    I = mt["metal"]
    h = 1.3
    for i in range(7):
        x = -0.86 + i * 0.2867
        if i == 4:
            continue  # one bar gone
        if i == 2:  # one bent outward, its spike snapped off
            p.add(tube([(x, 0.0, 0), (x + 0.02, 0.75, 0.04), (x + 0.1, 1.2, 0.2)], [0.015] * 3, 3), I, color=IRON, shade=RUSTY)
            continue
        p.add(cyl(0.019, 0.019, h, 3, caps=False), I, M((x, h / 2, 0)), color=IRON, shade=RUSTY)
        p.add(cone(0.034, 0.14, 3), I, M((x, h + 0.07, 0)), color=IRON, shade=RUSTY)
    for y in (0.16, 1.12):
        p.add(box(2.0, 0.045, 0.028), I, M((0, y, 0)), color=IRON, shade=RUSTY)
    p.build(parent=root, collection=coll, uv_tile=1.0)
    return root


def fence_post(coll, mt):
    """A stone pier for the railings and the graveyard gates."""
    root, p = _root_and_part(coll, "fence_post")
    S = mt["rough"]
    p.add(box(0.48, 0.24, 0.48), S, M((0, 0.1, 0)), color=STONE_OLD, shade=MOSS_STONE)
    p.add(box(0.36, 1.36, 0.36, bev=0.02), S, M((0, 0.9, 0)), color=STONE, shade=MOSS_STONE)
    p.add(box(0.48, 0.1, 0.48), S, M((0, 1.63, 0)), color=STONE, shade=MOSS_STONE)
    p.add(cone(0.31, 0.3, 4), S, M((0, 1.83, 0), (0, math.pi / 4, 0)), color=STONE_OLD, shade=MOSS_STONE)
    p.add(sphere(0.08, 6, 4), S, M((0, 2.02, 0)), color=STONE, shade=MOSS_STONE)
    p.build(parent=root, collection=coll, uv_tile=1.2)
    return root


# ---------------------------------------------------------------- dead trees

BARK_SHADE = weather(scale=1.6, var=0.25, wet=0.35, wet_h=0.8, stain=(0.13, 0.15, 0.1), amount=0.45, seed=13)


def _polyline_at(pts, t):
    """Point and direction a fraction t along a polyline."""
    segs = len(pts) - 1
    f = min(segs - 1e-6, max(0.0, t * segs))
    i = int(f)
    a, b = Vector(pts[i]), Vector(pts[i + 1])
    return a.lerp(b, f - i), (b - a).normalized()


def _basis(d):
    helper = Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))
    u = d.cross(helper).normalized()
    return u, d.cross(u).normalized()


class _Tree:
    """Gnarled branches swept with tube(). Each branch hands on to a `leader`
    that carries on from its end (so no blunt ends show), and forks side
    branches off at an angle; the last level ends in points."""

    def __init__(self, p, mat, seed, cfg):
        self.p, self.mat, self.cfg = p, mat, cfg
        self.rng = np.random.default_rng(seed)
        self.limbs = []  # (points, level)

    def grow(self, start, direction, length, radius, level=0, leader=True):
        cfg, rng = self.cfg, self.rng
        levels = len(cfg["segs"])
        segs, sides = cfg["segs"][level], cfg["sides"][level]
        last = level == levels - 1
        d = Vector(direction).normalized()
        pos = Vector(start)
        pts, radii = [pos.copy()], [radius]
        r_end = 0.0 if last else radius * (1 - cfg["taper"][level])
        for i in range(segs):
            bend = Vector(rng.normal(0, cfg["gnarl"][level], 3))
            d = (d + bend + Vector((0, cfg["rise"][level], 0))).normalized()
            pos = pos + d * (length / segs)
            pts.append(pos.copy())
            radii.append(radius + (r_end - radius) * (i + 1) / segs)
        broken = level == 0 and cfg.get("broken_top")
        piece = tube([tuple(q) for q in pts], radii, sides)
        if broken:  # a jagged, split top
            top = max(v.co.y for v in piece.verts)
            for v in piece.verts:
                if v.co.y > top - 0.12:
                    v.co.y -= rng.uniform(0.0, 0.22)
        tone = _mix(BARK, DEADWOOD, (level / max(1, levels - 1)) ** 1.2)
        self.p.add(piece, self.mat, color=tone, shade=BARK_SHADE, smooth=True)
        self.limbs.append((pts, level))
        if last:
            return
        if leader and not broken and cfg.get("leader", (True,) * levels)[level]:
            self.grow(pts[-1] - d * r_end, d, length * cfg["shrink"][level] * 1.1, r_end * 1.08, level + 1)
        u, v = _basis(d)
        az0 = rng.uniform(0, TAU)
        kids = cfg["kids"][level]
        for k in range(kids):
            t = rng.uniform(*cfg["fork"][level])
            at, along = _polyline_at(pts, t)
            r_at = radius + (r_end - radius) * t
            phi = az0 + TAU * k / kids + rng.uniform(-0.6, 0.6)
            theta = rng.uniform(*cfg["angle"][level])
            perp = u * math.cos(phi) + v * math.sin(phi)
            nd = along * math.cos(theta) + perp * math.sin(theta)
            self.grow(at, nd, length * cfg["shrink"][level] * rng.uniform(0.8, 1.15), r_at * cfg["ratio"], level + 1)

    def roots(self, n, radius, reach):
        for k in range(n):
            a = TAU * k / n + self.rng.uniform(-0.35, 0.35)
            out = Vector((math.cos(a), 0, math.sin(a)))
            r = reach * self.rng.uniform(0.75, 1.15)
            pts = [(0, 0.5, 0), tuple(out * r * 0.4 + Vector((0, 0.07, 0))), tuple(out * r + Vector((0, -0.1, 0)))]
            self.p.add(tube(pts, [radius * 0.7, radius * 0.38, radius * 0.1], 4), self.mat, color=BARK, shade=BARK_SHADE, smooth=True)


def tree_dead_a(coll, mt):
    """A tall, spreading dead oak: the graveyard tree."""
    root, p = _root_and_part(coll, "tree_dead_a")
    t = _Tree(p, mt["rough"], 21, {
        "segs": [4, 4, 3, 2], "sides": [7, 5, 4, 3], "kids": [3, 2, 2], "leader": (False, True, True, True),
        "taper": [0.3, 0.5, 0.5, 1.0], "rise": [0.02, 0.06, 0.08, 0.1],
        "gnarl": [0.08, 0.16, 0.24, 0.3], "fork": [(0.82, 0.98), (0.3, 0.8), (0.25, 0.8)],
        "angle": [(0.55, 0.9), (0.5, 0.95), (0.45, 0.9)], "shrink": [1.0, 0.58, 0.6], "ratio": 0.72,
    })
    t.grow((0, -0.25, 0), (0.05, 1, 0.03), 2.6, 0.34)
    t.roots(5, 0.34, 1.25)
    p.build(parent=root, collection=coll, uv_tile=1.5, sharp_deg=80)
    return root


def tree_dead_b(coll, mt):
    """A leaning, twisted dead tree, its top broken off, its limbs reaching out
    like arms; a frayed rope hangs from one."""
    root, p = _root_and_part(coll, "tree_dead_b")
    t = _Tree(p, mt["rough"], 34, {
        "segs": [6, 4, 3, 2], "sides": [6, 5, 4, 3], "kids": [3, 2, 2],
        "taper": [0.4, 0.45, 0.5, 1.0], "rise": [0.0, 0.02, 0.08, 0.14],
        "gnarl": [0.14, 0.26, 0.28, 0.3], "fork": [(0.5, 0.9), (0.35, 0.85), (0.3, 0.85)],
        "angle": [(0.9, 1.25), (0.5, 0.9), (0.45, 0.85)], "shrink": [0.72, 0.6, 0.55], "ratio": 0.8,
        "broken_top": True,
    })
    t.grow((0, -0.25, 0), (0.3, 1, 0.12), 4.0, 0.3)
    t.roots(4, 0.28, 1.0)
    # a frayed rope from the most level of the big limbs
    big = [l for l in t.limbs if l[1] == 1]
    best = min(big, key=lambda l: abs(_polyline_at(l[0], 0.55)[1].y))
    hang, _ = _polyline_at(best[0], 0.55)
    pts = [tuple(hang), tuple(hang + Vector((0.02, -0.6, 0.01))), tuple(hang + Vector((0.05, -1.2, 0.03)))]
    p.add(tube(pts, [0.022, 0.02, 0.01], 3), mt["rough"], color=(0.36, 0.3, 0.21))
    p.build(parent=root, collection=coll, uv_tile=1.5, sharp_deg=80)
    return root


def tree_dead_c(coll, mt):
    """A stunted, broken snag."""
    root, p = _root_and_part(coll, "tree_dead_c")
    t = _Tree(p, mt["rough"], 55, {
        "segs": [5, 3, 2], "sides": [6, 4, 3], "kids": [2, 2],
        "taper": [0.3, 0.5, 1.0], "rise": [0.02, 0.06, 0.12],
        "gnarl": [0.12, 0.22, 0.3], "fork": [(0.5, 0.85), (0.3, 0.85)],
        "angle": [(0.7, 1.1), (0.5, 0.9)], "shrink": [0.55, 0.6], "ratio": 0.6,
        "broken_top": True,
    })
    t.grow((0, -0.25, 0), (-0.12, 1, 0.06), 2.4, 0.3)
    t.roots(4, 0.3, 0.9)
    p.build(parent=root, collection=coll, uv_tile=1.5, sharp_deg=80)
    return root


# ---------------------------------------------------------------- rubble and ruins

RUBBLE = weather(scale=2.2, var=0.28, wet=0.4, wet_h=0.5, stain=MOSS, amount=0.45, seed=17)


def _chunk(rng, w, h, d, rough=0.05):
    """A broken block: a box with its corners knocked about and one corner sheared off."""
    bm = box(w, h, d)
    jitter(bm, rough, seed=int(rng.integers(1 << 30)))
    corner = max(bm.verts, key=lambda v: v.co.x + v.co.y * 1.3 + v.co.z * rng.uniform(-1, 1))
    corner.co -= Vector((w * 0.25, h * 0.35, 0))
    return bm


def _rock(rng, r):
    bm = ico(r, 1)
    return jitter(bm, r * 0.3, seed=int(rng.integers(1 << 30)))


def rubble_a(coll, mt):
    """A heap of broken masonry, about 2 m across."""
    root, p = _root_and_part(coll, "rubble_a")
    S = mt["rough"]
    rng = np.random.default_rng(41)
    p.add(_mound(2.3, 2.0, 0.3), S, M((0, 0, 0)), color=(0.25, 0.23, 0.21), shade=RUBBLE, smooth=True)  # grit and broken mortar
    spots = [(-0.35, 0.12, 0.1, 0.0), (0.3, 0.12, -0.15, 0.0), (0.1, 0.05, 0.6, 0.0), (-0.1, 0.36, -0.05, 0.4), (0.7, 0.0, 0.35, 0.0), (-0.8, 0.0, -0.35, 0.0)]
    for x, y, z, tilt in spots:
        w, h, d = rng.uniform(0.3, 0.55), rng.uniform(0.18, 0.3), rng.uniform(0.22, 0.4)
        tone = tuple(c * rng.uniform(0.8, 1.1) for c in STONE_OLD)
        p.add(_chunk(rng, w, h, d), S, M((x, y + h * 0.4, z), (rng.uniform(-0.3, 0.3) + tilt, rng.uniform(0, TAU), rng.uniform(-0.3, 0.3))), color=tone, shade=RUBBLE)
    for k in range(6):
        a = rng.uniform(0, TAU)
        r = rng.uniform(0.4, 1.1)
        s = rng.uniform(0.07, 0.14)
        p.add(_rock(rng, s), S, M((math.cos(a) * r, s * 0.4 + 0.25 * max(0.0, 1 - r), math.sin(a) * r)), color=STONE_OLD, shade=RUBBLE)
    # a fragment of a pointed arch, its curve still visible
    p.add(prism([(0, 0), (0.55, 0), (0.5, 0.16), (0.08, 0.3)], 0.28), S, M((-0.2, 0.42, 0.2), (0.2, 0.7, 0.35)), color=STONE, shade=RUBBLE)
    p.build(parent=root, collection=coll, uv_tile=1.2)
    return root


def rubble_b(coll, mt):
    """A stub of collapsed wall, its courses broken off, the fallen blocks at its foot."""
    root, p = _root_and_part(coll, "rubble_b")
    S = mt["rough"]
    rng = np.random.default_rng(57)
    courses = [(-1.15, [0.62, 0.58, 0.6, 0.5]), (-0.85, [0.6, 0.58, 0.45]), (-1.1, [0.55, 0.4]), (-0.95, [0.38])]
    for c, (x0, widths) in enumerate(courses):
        x = x0
        for w in widths:
            tone = tuple(v * rng.uniform(0.82, 1.08) for v in STONE)
            p.add(_chunk(rng, w - 0.03, 0.3, 0.46, 0.015), S, M((x + w / 2, 0.15 + c * 0.31, rng.uniform(-0.02, 0.02))), color=tone, shade=RUBBLE)
            x += w
    p.add(_mound(1.1, 2.8, 0.26), S, M((0.1, 0, 0.42), (0, math.pi / 2, 0)), color=(0.25, 0.23, 0.21), shade=RUBBLE, smooth=True)
    for x, z in ((0.85, 0.55), (0.2, 0.75), (-0.6, 0.6), (1.2, -0.1)):
        w, h, d = rng.uniform(0.4, 0.6), 0.28, 0.44
        p.add(_chunk(rng, w, h, d, 0.03), S, M((x, h * 0.4, z), (rng.uniform(-0.25, 0.25), rng.uniform(0, TAU), rng.uniform(-0.3, 0.3))), color=STONE_OLD, shade=RUBBLE)
    for k in range(4):
        s = rng.uniform(0.08, 0.14)
        p.add(_rock(rng, s), S, M((rng.uniform(-1.0, 1.2), s * 0.4, rng.uniform(0.3, 1.0))), color=STONE_OLD, shade=RUBBLE)
    p.build(parent=root, collection=coll, uv_tile=1.2)
    return root


def _shaft(length, seed):
    """A clustered gothic pier shaft along +y (y from 0 to length), both ends broken."""
    pieces = [cyl(0.26, 0.26, length, 8)]
    for k in range(4):
        a = TAU * k / 4
        pieces.append(xf(cyl(0.09, 0.09, length, 5), M((math.cos(a) * 0.27, 0, math.sin(a) * 0.27))))
    rng = np.random.default_rng(seed)
    out = bmesh.new()
    for pc in pieces:
        xf(pc, M((0, length / 2, 0)))
        for v in pc.verts:
            if v.co.y > length - 0.01 or v.co.y < 0.01:
                v.co.y += rng.uniform(-0.07, 0.07)
        tmp = bpy.data.meshes.new("_tmp")
        pc.to_mesh(tmp)
        pc.free()
        out.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    return out


def column_fallen(coll, mt):
    """A fallen gothic column, broken in two, its capital rolled away."""
    root, p = _root_and_part(coll, "column_fallen")
    S = mt["rough"]
    sh = weather(scale=2.0, var=0.2, wet=0.35, wet_h=0.4, stain=MOSS, amount=0.5, seed=19)
    lie = M(rot=(0, math.pi / 4, -math.pi / 2))  # the shaft's +y axis laid along +x, two colonnettes down
    p.add(_shaft(2.3, 1), S, M((-1.5, 0.3, 0)) @ lie, color=STONE, shade=sh)
    p.add(_shaft(0.9, 2), S, M((0.98, 0.3, 0.1), (0, -0.55, 0)) @ lie, color=STONE, shade=sh)
    # the capital: a bell under a square abacus, rolled onto its side
    cap = M((-2.1, 0.47, -0.9), (0, 0.5, 0)) @ M(rot=(0, 0, math.pi / 2))
    p.add(cyl(0.42, 0.3, 0.42, 8), S, cap @ M((0, 0.0, 0)), color=STONE, shade=sh)
    p.add(box(0.95, 0.16, 0.95, bev=0.02), S, cap @ M((0, 0.29, 0)), color=STONE_OLD, shade=sh)
    rng = np.random.default_rng(23)
    for k in range(3):
        p.add(_rock(rng, rng.uniform(0.08, 0.13)), S, M((0.35 + k * 0.25, 0.06, rng.uniform(-0.5, 0.5))), color=STONE_OLD, shade=sh)
    p.build(parent=root, collection=coll, uv_tile=1.2)
    return root


# ---------------------------------------------------------------- street things

PAINTED = weather(scale=3.5, var=0.15, wet=0.35, wet_h=0.35, stain=RUST, amount=0.75, stain_lo=0.5, stain_hi=0.75, seed=29)


def _drum_body(p, I, open_top=False):
    body = cyl(0.29, 0.29, 0.86, 14, caps=not open_top)
    for v in body.verts:  # a dent
        if v.co.x > 0.2 and 0.0 < v.co.y < 0.3:
            v.co.x -= 0.05
    p.add(body, I, M((0, 0.43, 0)), color=PAINT, shade=PAINTED)
    for y in (0.29, 0.58):
        p.add(cyl(0.302, 0.302, 0.035, 14, caps=False), I, M((0, y, 0)), color=PAINT, shade=PAINTED)
    p.add(cyl(0.297, 0.297, 0.025, 14, caps=False), I, M((0, 0.855, 0)), color=PAINT, shade=PAINTED)


def drum_rusty(coll, mt):
    root, p = _root_and_part(coll, "drum_rusty")
    I = mt["metal"]
    _drum_body(p, I)
    p.add(cyl(0.035, 0.035, 0.025, 6), I, M((0.15, 0.87, 0.06)), color=IRON, shade=RUSTY)
    p.build(parent=root, collection=coll, uv_tile=1.0)
    return root


def drum_burning(coll, mt):
    root, p = _root_and_part(coll, "drum_burning")
    I, F = mt["metal"], mt["fire"]
    _drum_body(p, I, open_top=True)
    p.add(_reverse(cyl(0.285, 0.285, 0.12, 14, caps=False)), I, M((0, 0.8, 0)), color=(0.05, 0.045, 0.04))  # sooty inner wall
    p.add(cyl(0.28, 0.28, 0.02, 10), F, M((0, 0.79, 0)), color=(1, 1, 1))  # coals
    rng = np.random.default_rng(61)
    for k in range(6):
        a = TAU * k / 6 + rng.uniform(-0.3, 0.3)
        r = 0.03 if k == 0 else rng.uniform(0.08, 0.17)
        h = rng.uniform(0.3, 0.5) * (1.5 if k == 0 else 1.0)
        pts = [(0, 0, 0), (rng.uniform(-0.04, 0.04), h * 0.45, rng.uniform(-0.04, 0.04)), (rng.uniform(-0.07, 0.07), h, rng.uniform(-0.07, 0.07))]
        flame = tube(pts, [rng.uniform(0.06, 0.09), 0.045, 0.0], 3)
        p.add(flame, F, M((math.cos(a) * r, 0.78, math.sin(a) * r)), color=(1, 1, 1))
    for k in range(4):  # air holes punched near the foot, lit from inside
        a = TAU * k / 4 + 0.4
        hole = plane(0.07, 0.05)
        p.add(hole, F, M((math.sin(a) * 0.293, 0.13, math.cos(a) * 0.293), (0, a, 0)), color=(1, 1, 1))
    p.build(parent=root, collection=coll, uv_tile=1.0)
    return root


WOODY = weather(scale=3.0, var=0.25, wet=0.4, wet_h=0.4, stain=(0.12, 0.13, 0.1), amount=0.4, seed=31)


def _crate(p, W, w, h, d, matrix, tone):
    p.add(box(w - 0.04, h - 0.04, d - 0.04), W, matrix, color=tone, shade=WOODY)
    dark = tuple(c * 0.6 for c in tone)
    for y in (-h / 2 + 0.05, h / 2 - 0.05):
        p.add(box(w, 0.09, d), W, matrix @ M((0, y, 0)), color=dark, shade=WOODY)
    for x in (-w / 2 + 0.045, w / 2 - 0.045):
        p.add(box(0.09, h - 0.18, d), W, matrix @ M((x, 0, 0)), color=dark, shade=WOODY)


def crates(coll, mt):
    root, p = _root_and_part(coll, "crates")
    W = mt["rough"]
    _crate(p, W, 0.78, 0.62, 0.62, M((-0.42, 0.31, 0), (0, 0.06, 0)), WOOD)
    _crate(p, W, 0.7, 0.56, 0.56, M((0.38, 0.28, 0.06), (0, -0.14, 0)), (0.32, 0.27, 0.22))
    _crate(p, W, 0.62, 0.5, 0.5, M((-0.12, 0.87, -0.02), (0, 0.38, 0.02)), (0.4, 0.33, 0.24))
    p.add(box(0.13, 0.95, 0.025), W, M((0.86, 0.45, 0.25), (0.05, 0.3, -0.28)), color=WOOD_DARK, shade=WOODY)  # a loose plank
    p.build(parent=root, collection=coll, uv_tile=1.0)
    return root


def bollard(coll, mt):
    """An iron bollard with a thin failing neon band."""
    root, p = _root_and_part(coll, "bollard")
    prof = [(0.0, 0.96), (0.08, 0.95), (0.115, 0.9), (0.12, 0.84), (0.14, 0.82), (0.14, 0.76), (0.115, 0.74), (0.105, 0.16), (0.15, 0.1), (0.16, 0.0)]
    p.add(lathe(prof, 8), mt["metal"], color=IRON, shade=RUSTY, smooth=True)
    p.add(cyl(0.142, 0.142, 0.022, 8, caps=False), mt["band"], M((0, 0.79, 0)), color=(1, 1, 1))
    p.build(parent=root, collection=coll, uv_tile=1.0)
    return root


def steam_vent(coll, mt):
    """A grate in the pavement, a sick green light far below (the client adds the steam)."""
    root, p = _root_and_part(coll, "steam_vent")
    I = mt["metal"]
    for z in (-0.33, 0.33):
        p.add(box(1.02, 0.05, 0.07), I, M((0, 0.025, z)), color=IRON, shade=RUSTY)
    for x in (-0.48, 0.48):
        p.add(box(0.07, 0.05, 0.6), I, M((x, 0.025, 0)), color=IRON, shade=RUSTY)
    for k in range(6):
        p.add(cyl(0.02, 0.02, 0.62, 3, caps=False), I, M((-0.35 + k * 0.14, 0.03, 0), (math.pi / 2, 0, 0)), color=IRON, shade=RUSTY)
    p.add(plane(0.9, 0.6), mt["vent"], M((0, 0.006, 0), (-math.pi / 2, 0, 0)), color=(1, 1, 1))
    p.build(parent=root, collection=coll, uv_tile=1.0)
    return root


def cable_coil(coll, mt):
    """A coil of heavy cable dumped in the street, one end snaking off to a junction box."""
    root, p = _root_and_part(coll, "cable_coil")
    R = mt["rough"]
    pts = []
    for i in range(22):
        a = i / 21 * 2.5 * TAU
        r = 0.42 - 0.035 * a / TAU
        pts.append((math.cos(a) * r, 0.04 + 0.05 * a / TAU, math.sin(a) * r))
    p.add(tube(pts, [0.036] * len(pts), 5), R, color=RUBBER, smooth=True)
    trail = [(0.42, 0.04, 0.0), (0.85, 0.035, 0.25), (1.35, 0.035, 0.05), (1.85, 0.035, 0.35), (2.2, 0.05, 0.3), (2.33, 0.16, 0.3)]
    p.add(tube(trail, [0.036] * len(trail), 5), R, color=RUBBER, smooth=True)
    thin = [(-0.3, 0.03, 0.2), (-0.7, 0.025, 0.6), (-0.6, 0.025, 1.1), (-0.95, 0.025, 1.5)]
    p.add(tube(thin, [0.018] * len(thin), 4), R, color=(0.3, 0.07, 0.06), smooth=True)
    p.add(box(0.34, 0.46, 0.2, bev=0.015), R, M((2.42, 0.23, 0.3), (0, -0.2, 0)), color=(0.22, 0.25, 0.23), shade=RUBBLE)
    p.build(parent=root, collection=coll, uv_tile=1.0)
    return root


def _wheel(p, W, matrix):
    rim = (0.2, 0.19, 0.18)
    p.add(torus(0.42, 0.035, 12, 3), W, matrix, color=rim, shade=RUSTY)
    p.add(cyl(0.07, 0.07, 0.16, 6), W, matrix @ M(rot=(math.pi / 2, 0, 0)), color=WOOD_DARK, shade=WOODY)
    for k in range(6):
        if k == 4:
            continue  # a spoke gone
        a = TAU * k / 6
        p.add(cyl(0.022, 0.022, 0.38, 3, caps=False), W, matrix @ M((math.cos(a) * 0.23, math.sin(a) * 0.23, 0), (0, 0, a - math.pi / 2)), color=WOOD, shade=WOODY)


def cart_broken(coll, mt):
    """A hand cart that lost a wheel and was left where it fell."""
    root, p = _root_and_part(coll, "cart_broken")
    W = mt["rough"]
    T = M((0.15, -0.15, 0.0), (-0.15, 0.0, -0.33))  # tipped onto its broken right side, handles down
    p.add(box(1.0, 0.06, 1.5), W, T @ M((0, 0.45, 0)), color=WOOD, shade=WOODY)
    for s in (-1, 1):
        p.add(box(0.05, 0.32, 1.5), W, T @ M((s * 0.5, 0.63, 0)), color=WOOD_DARK, shade=WOODY)
        p.add(box(0.06, 0.06, 1.25), W, T @ M((s * 0.36, 0.42, -1.3)), color=WOOD_DARK, shade=WOODY)  # handles
    p.add(box(1.0, 0.32, 0.05), W, T @ M((0, 0.63, 0.74)), color=WOOD_DARK, shade=WOODY)
    p.add(cyl(0.03, 0.03, 1.2, 5), W, T @ M((0, 0.4, 0), (0, 0, math.pi / 2)), color=IRON, shade=RUSTY)  # axle
    _wheel(p, W, T @ M((-0.6, 0.42, 0), (0, math.pi / 2, 0)))
    _wheel(p, W, M((1.15, 0.04, 0.75), (math.pi / 2, 0.3, 0)))  # the lost wheel, flat in the mud
    p.add(box(0.14, 0.03, 0.9), W, M((0.9, 0.02, -0.6), (0, 0.7, 0)), color=WOOD, shade=WOODY)
    p.build(parent=root, collection=coll, uv_tile=1.0)
    return root


def candles(coll, mt):
    """Votive candles burnt down around a small skull."""
    root, p = _root_and_part(coll, "candles")
    R, F = mt["rough"], mt["candle"]
    wax = weather(scale=6.0, var=0.12, wet=0.25, wet_h=0.08, seed=37)
    p.add(lathe([(0.0, 0.012), (0.16, 0.01), (0.25, 0.004), (0.28, -0.01)], 8), R, color=(0.42, 0.39, 0.32), shade=wax)
    spots = [(-0.12, 0.05, 0.3), (0.05, -0.1, 0.22), (0.16, 0.07, 0.26), (-0.04, 0.15, 0.14), (0.2, -0.13, 0.17), (-0.2, -0.12, 0.09)]
    for k, (x, z, h) in enumerate(spots):
        r = 0.022 + 0.006 * (k % 3)
        p.add(cyl(r * 0.95, r * 1.08, h, 6), R, M((x, h / 2, z)), color=WAX, shade=wax)
        if k != 3:  # one has gone out
            p.add(cone(0.016, 0.075, 4), F, M((x, h + 0.045, z)), color=(1, 1, 1))
    skull = M((-0.02, 0.07, -0.02), (0.15, 0.5, 0))
    p.add(sphere(0.07, 6, 4), R, skull @ M(scale=(0.9, 0.85, 1.1)), color=BONE, shade=wax)
    p.add(box(0.07, 0.04, 0.06), R, skull @ M((0, -0.05, 0.035)), color=BONE, shade=wax)
    for s in (-1, 1):
        p.add(box(0.024, 0.022, 0.01), R, skull @ M((s * 0.023, 0.0, 0.074)), color=(0.03, 0.03, 0.03))
    p.build(parent=root, collection=coll, uv_tile=0.6)
    return root


def grass_dead(coll, mt):
    """A tuft of dead grass: seven thin blades, pale at the tips."""
    root = empty("grass_dead", collection=coll)
    p = VPart("grass_dead_mesh")
    rng = np.random.default_rng(83)
    base_c, tip_c = (0.2, 0.17, 0.1), (0.62, 0.55, 0.38)

    def shade(co, h):
        return _mix(base_c, tip_c, min(1.0, max(0.0, co.y / 0.45)))

    for k in range(7):
        a = TAU * k / 7 + rng.uniform(-0.3, 0.3)
        out = Vector((math.cos(a), 0, math.sin(a)))
        side = Vector((-math.sin(a), 0, math.cos(a)))
        h = rng.uniform(0.28, 0.5)
        lean = rng.uniform(0.15, 0.4)
        w = 0.022
        foot = out * 0.03
        bm = bmesh.new()
        b0 = bm.verts.new(foot - side * w)
        b1 = bm.verts.new(foot + side * w)
        if k < 5:  # bent blades: a quad and a tip
            mid = foot + out * (lean * h * 0.35) + Vector((0, h * 0.55, 0))
            m0 = bm.verts.new(mid - side * w * 0.7)
            m1 = bm.verts.new(mid + side * w * 0.7)
            tip = bm.verts.new(foot + out * (lean * h * 1.3) + Vector((0, h * (0.85 + 0.1 * rng.random()), 0)))
            bm.faces.new((b0, b1, m1, m0))
            bm.faces.new((m0, m1, tip))
        else:
            tip = bm.verts.new(foot + out * (lean * h * 0.5) + Vector((0, h, 0)))
            bm.faces.new((b0, b1, tip))
        p.add(bm, mt["grass"], color=(0, 0, 0), shade=shade)
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


# ---------------------------------------------------------------- interface

def build_all(coll, kit):
    mt = materials(kit)
    builders = [
        grave_cross, grave_slab, grave_obelisk, fence_iron, fence_post,
        tree_dead_a, tree_dead_b, tree_dead_c, rubble_a, rubble_b, column_fallen,
        drum_rusty, drum_burning, crates, bollard, steam_vent, cable_coil, cart_broken,
        candles, grass_dead,
    ]
    return {b.__name__: b(coll, mt) for b in builders}


def bake_textures(tex_dir):
    return {}
