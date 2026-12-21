"""Hollowmere's buildings: gothic stone, leaded roofs, blackened iron.

Each builder returns a root whose local frame is the landmark's frame in the
client (client/scene.js). The client keeps everything that moves or glows on
a timer (lights, the static saints, shop signs, keepers, LEDs) and places it at
fixed coordinates, so these models leave room for those pieces:

  cathedral  facade front at z=9; rose window r=4 at (0,13); saint lancets
             1.8 x 5 at x=+-3.2, +-6.4, y=4.5..9.5; door 3.6 x 6
  gate       pillars at x=+-6, front faces at z=1.1 (the sigils hang there)
  shop       front at z=2; window 5.5 x 2.6 centred (-0.8, 2.2); door at x=3.1;
             sign 6 x 1.2 at (0, 5.6); a display bay behind the glass for the keeper
  home       back wall inner face z=-2.8; open front at z=+3; furniture spots
             match MODEL_SPOTS in scene.js
  well       the client's glowing cable rings it at r=1.75, y=0.9
"""
import math

from .core import (
    M,
    Part,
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


def mats(masonry, masonry_n, hammered):
    return {
        "stone": material("stone", (0.2, 0.2, 0.22), rough=0.88, tex=masonry, normal=masonry_n, normal_strength=0.8),
        "stone_dark": material("stone_dark", (0.03, 0.03, 0.035), rough=0.9),
        "slate": material("slate", (0.018, 0.02, 0.028), metal=0.55, rough=0.42),
        "iron": material("iron", (0.025, 0.027, 0.032), metal=0.88, rough=0.42),
        "bronze": material("bronze", (0.14, 0.09, 0.04), metal=0.9, rough=0.5),
        "wood": material("wood", (0.04, 0.026, 0.016), rough=0.85),
        "plaster": material("plaster", (0.09, 0.085, 0.08), rough=0.95),
        "void": material("void", (0.0, 0.0, 0.0), rough=1.0),
        "cloth_red": material("cloth_red", (0.06, 0.008, 0.012), rough=0.95, double=True),
        "bone": material("bone", (0.33, 0.3, 0.24), rough=0.8),
        "glass_dim": glow("window_dim", (0.01, 0.045, 0.06)),
        "warm_dim": glow("warm_dim", (0.09, 0.035, 0.008)),
        "ember": glow("ember", hexrgb("#ff2a3d")),
        "violet": glow("violet", hexrgb("#c06bff")),
        "cyan": glow("cyan", hexrgb("#7df9ff")),
        "amber": glow("amber", hexrgb("#ffb36b")),
    }


# ---------------------------------------------------------------- gothic vocabulary

def arch_curve(w, h, spring, n=6):
    """The arch part of an outline: from (w/2, spring) over the apex to (-w/2, spring)."""
    pts = arch_outline(w, h, spring, n)
    if spring > 1e-6:
        return pts[2:]
    return pts[1:] + [(-w / 2, 0.0)]


def arch_frame(part, mat, w, h, spring, border, depth, matrix, n=6, sill=True, top_border=None):
    """A stone surround for a pointed opening (opening bottom at y=0, centred on x=0).
    `border` is the width of the jambs; `top_border` how far it rises above the apex."""
    hw = w / 2
    curve = arch_curve(w, h, spring, n)
    right = curve[: n + 1]
    left = curve[n:]
    top = h + (border if top_border is None else top_border)
    pieces = [
        xf(box(border, spring, depth), M((-hw - border / 2, spring / 2, 0))),
        xf(box(border, spring, depth), M((hw + border / 2, spring / 2, 0))),
        prism([(hw + border, spring), (hw + border, top), (0.0, top)] + list(reversed(right)), depth),
        prism([(0.0, top), (-hw - border, top), (-hw - border, spring)] + list(reversed(left)), depth),
    ]
    if sill:
        pieces.append(xf(box(w + 2 * border + 0.12, border * 0.6, depth * 1.2), M((0, -border * 0.3, 0))))
    for p in pieces:
        part.add(xf(p, matrix), mat)


def arch_panel(w, h, spring, depth=0.05, n=6):
    """A filled pointed-arch shape: a dark recess, a pane of glass, a door leaf."""
    return prism(arch_outline(w, h, spring, n), depth)


def voussoirs(part, mat, w, h, spring, thick, depth, matrix, n=7, skip=()):
    """An arch of wedge-like blocks following a pointed curve (bottom of opening at y=0)."""
    curve = arch_curve(w, h, spring, n)
    for i in range(len(curve) - 1):
        if i in skip:
            continue
        (x0, y0), (x1, y1) = curve[i], curve[i + 1]
        dx, dy = x1 - x0, y1 - y0
        length = math.hypot(dx, dy)
        ox, oy = dy / length, -dx / length  # outward normal for a right-to-left sweep
        mx, my = (x0 + x1) / 2 + ox * thick / 2, (y0 + y1) / 2 + oy * thick / 2
        piece = box(length * 1.04, thick, depth, bev=0.04)
        part.add(xf(piece, matrix @ M((mx, my, 0), (0, 0, math.atan2(dy, dx)))), mat)


def pinnacle(part, mats_, base, height, matrix, crockets=True):
    shaft_h = height * 0.38
    part.add(box(base, shaft_h, base, bev=0.03), mats_[0], matrix @ M((0, shaft_h / 2, 0)))
    part.add(cone(base * 0.78, height * 0.62, 4), mats_[1], matrix @ M((0, shaft_h + height * 0.31, 0), (0, math.pi / 4, 0)))
    if crockets:
        for k in range(4):
            a = k * math.pi / 2 + math.pi / 4
            for j, t in enumerate((0.35, 0.65)):
                r = base * 0.78 * (1 - t) * 0.72
                y = shaft_h + height * 0.62 * t
                part.add(cone(0.06 + base * 0.04, 0.22 * base + 0.05, 4), mats_[1], matrix @ M((math.sin(a) * r, y, math.cos(a) * r), (math.cos(a) * 0.9, 0, -math.sin(a) * 0.9)))
    part.add(sphere(base * 0.12, 6, 4), mats_[1], matrix @ M((0, height + base * 0.08, 0)))


def gable(part, mat, width, rise, length, matrix):
    """A triangular prism roof: ridge along z, eaves at y=0."""
    hw = width / 2
    part.add(xf(prism([(-hw, 0.0), (hw, 0.0), (0.0, rise)], length), matrix), mat)


def string_course(part, mat, w, y, z, depth=0.4, matrix=None):
    m = M((0, y, z))
    part.add(box(w, 0.28, depth, bev=0.05), mat, (matrix @ m) if matrix is not None else m)


# ---------------------------------------------------------------- landmarks

def build_gate(coll, mt):
    root = empty("gate", collection=coll)
    p = Part("gate_stone")
    S, D, I = mt["stone"], mt["stone_dark"], mt["iron"]
    for s in (-1, 1):
        x = s * 6
        p.add(box(3.0, 1.2, 3.0, bev=0.08), S, M((x, 0.6, 0)))
        p.add(box(2.2, 10.0, 2.2, bev=0.14, seg=1), S, M((x, 6.2, 0), (0, 0, s * -0.02)))
        p.add(box(2.7, 0.55, 2.7, bev=0.08), S, M((x, 11.35, 0)))
        string_course(p, S, 2.5, 4.2, 0, depth=2.5, matrix=M((x, 0, 0)))
        # a stepped buttress on the outside
        p.add(box(1.0, 6.5, 1.8, bev=0.06), S, M((x + s * 1.55, 3.25, 0)))
        p.add(prism([(0, 0), (1.0, 0), (0, 1.6)], 1.8), S, M((x + s * 1.05 + (0 if s > 0 else 0), 6.5, 0), (0, 0 if s > 0 else math.pi, 0)))
        pinnacle(p, (S, mt["slate"]), 1.5, 6.5, M((x, 11.6, 0)))
        # ruined curtain wall running off into the dark
        for i in range(3):
            h = 6.5 - i * 1.6 + (0.6 if i == 1 else 0)
            seg = box(2.4, h, 1.4, bev=0.06)
            jitter(seg, 0.05, seed=i + (7 if s > 0 else 3))
            p.add(seg, S, M((x + s * (3.0 + i * 2.3), h / 2, -0.2 * i), (0, s * 0.06 * i, 0)))
    # the pointed arch, a broken stretch to the right of the apex
    voussoirs(p, S, 9.8, 17.0 - 10.6, 0.0, 1.15, 2.0, M((0, 10.6, 0)), n=8, skip=(5, 6))
    p.add(box(1.1, 1.5, 2.2, bev=0.06), S, M((0, 17.15, 0)))  # keystone
    for k in range(6):
        r = ico(0.55 + (k % 3) * 0.35, 1)
        jitter(r, 0.18, seed=40 + k)
        p.add(r, S, M((3.2 + k * 0.7 - (k % 2) * 1.3, 0.35 + (k % 3) * 0.2, 2.2 + (k % 3) * 0.9), (k, k * 2, 0)))
    p.build(parent=root, collection=coll)

    # a portcullis, rusted half-open
    g = Part("gate_iron")
    for i in range(9):
        x = -4.2 + i * 1.05
        top = 10.6 + math.sqrt(max(0.0, 1 - (x / 4.9) ** 2)) * 6.0
        length = top - 8.2
        g.add(box(0.12, length, 0.12), I, M((x, 8.2 + length / 2, 0)))
        g.add(cone(0.12, 0.6, 4), I, M((x, 7.9, 0), (math.pi, 0, 0)))
    for y in (8.6, 11.0, 13.4):
        g.add(box(9.2, 0.14, 0.16), I, M((0, y, 0)))
    for s in (-1, 1):
        g.add(tube([(s * 4.8, 15.5, 0.3), (s * 4.0, 12.5, 0.5), (s * 3.6, 9.0, 0.35)], [0.05, 0.05, 0.05], 4), I)
    g.build(parent=root, collection=coll, uv_tile=None)
    return root


def build_cathedral(coll, mt):
    root = empty("cathedral", collection=coll)
    S, SL, I, V = mt["stone"], mt["slate"], mt["iron"], mt["void"]
    p = Part("cathedral_stone")
    # facade wall and gable
    p.add(box(16.0, 18.0, 1.2), S, M((0, 9.0, 8.4)))
    p.add(prism([(-8.0, 0.0), (8.0, 0.0), (0.0, 9.0)], 1.2), S, M((0, 18.0, 8.4)))
    for y in (10.6, 17.8):
        string_course(p, S, 16.6, y, 9.05)
    # portal: nested archivolts around the code's door plane, a wimperg above
    arch_frame(p, S, 3.6, 6.4, 4.2, 0.35, 0.5, M((0, 0, 9.25)))
    arch_frame(p, S, 4.4, 7.4, 4.5, 0.35, 0.4, M((0, 0, 9.15)), sill=False)
    p.add(prism([(-3.2, 0), (3.2, 0), (0, 3.4)], 0.5), S, M((0, 7.5, 9.25)))
    pinnacle(p, (S, SL), 0.55, 2.8, M((-3.3, 7.0, 9.25)))
    pinnacle(p, (S, SL), 0.55, 2.8, M((3.3, 7.0, 9.25)))
    # lancet frames over the saints (their tops overlap the panes' corners)
    for x in (-6.4, -3.2, 3.2, 6.4):
        arch_frame(p, S, 1.8, 5.0, 3.5, 0.28, 0.3, M((x, 4.5, 9.2)))
    # rose window tracery
    p.add(torus(4.3, 0.38, 40, 4), S, M((0, 13, 9.12)))
    p.add(torus(1.05, 0.14, 16, 4), S, M((0, 13, 9.14)))
    for k in range(12):
        a = TAU * k / 12
        p.add(box(0.14, 3.2, 0.2), S, M((math.sin(a) * 2.65, 13 + math.cos(a) * 2.65, 9.14), (0, 0, -a)))
        b = a + TAU / 24
        p.add(torus(0.5, 0.06, 10, 3), S, M((math.sin(b) * 2.75, 13 + math.cos(b) * 2.75, 9.16)))
    # nave walls, with buttress piers and flying buttresses
    for s in (-1, 1):
        p.add(box(1.0, 17.0, 29.0), S, M((s * 7.5, 8.5, -6.5)))
        string_course(p, S, 1.3, 17.6, 0, depth=29.5, matrix=M((s * 7.5, 0, -6.5)))
        for z in (-18.0, -12.0, -6.0, 0.0):
            p.add(box(1.5, 13.0, 1.5, bev=0.08), S, M((s * 12.0, 6.5, z)))
            pinnacle(p, (S, SL), 1.1, 4.2, M((s * 12.0, 13.0, z)), crockets=False)
            fly = [(s * 11.3, 11.6, z), (s * 10.0, 13.9, z), (s * 8.1, 15.5, z)]
            p.add(tube(fly, [0.55, 0.48, 0.42], 4), S)
            # a clerestory lancet between each pair of buttresses
            arch_frame(p, S, 1.6, 5.2, 3.6, 0.22, 0.3, M((s * 8.05, 8.0, z - 3.0), (0, s * math.pi / 2, 0)))
    # apse
    p.add(lathe([(0.0, 0.0), (7.9, 0.0), (7.9, 16.0), (0.0, 16.0)], 8, math.pi, start=math.pi / 2), S, M((0, 0, -21.0)))
    # twin towers
    for s in (-1, 1):
        tx = s * 10.0
        p.add(box(6.0, 34.0, 6.0, bev=0.1), S, M((tx, 17.0, 9.0)))
        for y in (12.0, 22.0, 33.6):
            string_course(p, S, 6.5, y, 0, depth=6.5, matrix=M((tx, 0, 9.0)))
        for cx in (-1, 1):
            for cz in (-1, 1):
                for tier, (y0, y1, w) in enumerate(((0, 14, 1.4), (14, 25, 1.1), (25, 33, 0.8))):
                    p.add(box(w, y1 - y0, w, bev=0.05), S, M((tx + cx * 3.1, (y0 + y1) / 2, 9.0 + cz * 3.1)))
                pinnacle(p, (S, SL), 0.9, 5.0, M((tx + cx * 2.7, 34.0, 9.0 + cz * 2.7)))
        # belfry and lower lancets on all four faces (frames only; the dark is a panel)
        for k in range(4):
            a = k * math.pi / 2
            face = M((tx, 0, 9.0), (0, a, 0))
            for ox in (-1.0, 1.0):
                arch_frame(p, S, 1.2, 6.0, 4.6, 0.2, 0.25, face @ M((ox, 24.5, 3.1)))
            arch_frame(p, S, 1.3, 4.6, 3.4, 0.2, 0.25, face @ M((0, 13.2, 3.1)))
    p.build(parent=root, collection=coll)

    # dark recesses behind the tracery, leaded roofs and spires, ember tips
    r = Part("cathedral_roof")
    for s in (-1, 1):
        tx = s * 10.0
        for k in range(4):
            a = k * math.pi / 2
            face = M((tx, 0, 9.0), (0, a, 0))
            for ox in (-1.0, 1.0):
                r.add(arch_panel(1.2, 6.0, 4.6), V, face @ M((ox, 24.5, 3.03)))
            r.add(arch_panel(1.3, 4.6, 3.4), mt["glass_dim"], face @ M((0, 13.2, 3.03)))
        r.add(cone(4.0, 22.0, 8), SL, M((tx, 45.0, 9.0), (0, math.pi / 8, 0)))
        for y in (36.5, 41.0):
            r.add(torus(3.2 - (y - 36.5) * 0.32, 0.12, 8, 3), I, M((tx, y, 9.0), (math.pi / 2, 0, math.pi / 8)))
        for k in range(4):
            a = k * math.pi / 2
            # lucarnes: little gabled windows on the spire
            r.add(box(0.9, 1.4, 0.8), SL, M((tx + math.sin(a) * 3.0, 37.6, 9.0 + math.cos(a) * 3.0), (0, a, 0)))
            r.add(arch_panel(0.5, 1.0, 0.6), V, M((tx + math.sin(a) * 3.42, 37.1, 9.0 + math.cos(a) * 3.42), (0, a, 0)))
        r.add(sphere(0.42, 10, 6), mt["ember"], M((tx, 56.5, 9.0)))
        r.add(cone(0.12, 1.4, 4), I, M((tx, 57.4, 9.0)))
        # clerestory glass, faintly lit from within
        for z in (-18.0, -12.0, -6.0, 0.0):
            r.add(arch_panel(1.6, 5.2, 3.6), mt["glass_dim"], M((s * 8.0, 8.0, z - 3.0), (0, s * math.pi / 2, 0)))
    gable(r, SL, 17.2, 9.5, 29.6, M((0, 17.0, -6.5)))
    r.add(cone(8.2, 9.0, 8), SL, M((0, 20.5, -21.0), (0, math.pi / 8, 0), (1, 1, 1)))
    for z in range(-20, 8, 2):
        r.add(cone(0.12, 0.9, 4), I, M((0, 26.9, z)))  # cresting along the ridge
    r.add(cyl(0.9, 1.3, 3.0, 8), SL, M((0, 27.5, -8.0)))  # crossing fleche
    r.add(cone(1.0, 11.0, 8), SL, M((0, 34.5, -8.0)))
    r.add(sphere(0.25, 8, 6), mt["ember"], M((0, 40.2, -8.0)))
    r.add(arch_panel(3.0, 6.2, 4.0, 0.04), V, M((0, 0, 9.0)))  # the dark behind the door
    r.build(parent=root, collection=coll, uv_tile=None)
    return root


def build_market_stall(coll, mt):
    root = empty("market_stall", collection=coll)
    W, I = mt["wood"], mt["iron"]
    p = Part("MS_Frame")
    p.add(box(3.0, 0.12, 1.4, bev=0.02), W, M((0, 0.95, 0)))
    for sx in (-1.35, 1.35):
        for sz in (-0.55, 0.55):
            p.add(box(0.1, 0.9, 0.1), W, M((sx, 0.45, sz)))
    p.add(box(2.8, 0.06, 1.2), W, M((0, 0.3, 0)))  # lower shelf
    for sx in (-1.6, 1.6):
        p.add(cyl(0.05, 0.05, 3.0, 6), I, M((sx, 1.5, -0.6)))
        p.add(cyl(0.04, 0.04, 2.5, 6), I, M((sx, 1.25, 0.75)))
    p.add(tube([(-1.6, 2.4, 0.6), (-0.8, 2.3, 0.62), (0, 2.27, 0.63), (0.8, 2.3, 0.62), (1.6, 2.4, 0.6)], [0.015] * 5, 4), I)  # lantern cord
    # wares: crates, a sack, jars
    p.add(box(0.6, 0.45, 0.5, bev=0.02), W, M((-0.9, 1.23, -0.2), (0, 0.2, 0)))
    p.add(box(0.5, 0.35, 0.45, bev=0.02), W, M((-0.85, 1.63, -0.2), (0, -0.3, 0)))
    sack = sphere(0.32, 8, 6)
    jitter(sack, 0.03, seed=5)
    p.add(sack, mt["plaster"], M((0.2, 1.25, -0.1), scale=(1, 0.8, 0.9)), smooth=True)
    for k in range(4):
        p.add(cyl(0.08, 0.1, 0.26, 7), mt["stone_dark"], M((0.8 + (k % 2) * 0.22, 1.14, 0.25 - (k // 2) * 0.25)))
    p.add(box(0.7, 0.4, 0.6, bev=0.02), W, M((1.6, 0.2, 0.4), (0, 0.5, 0)))
    p.build(parent=root, collection=coll, uv_tile=1.0)
    tarp = plane(3.6, 2.4, 6, 4)
    for v in tarp.verts:
        v.co.z -= 0.12 * math.cos(v.co.x / 1.8 * math.pi / 2) * (1 - (v.co.y / 1.2) ** 2)  # sag between the poles
        if v.co.y < -1.15:
            v.co.y += 0.12 * abs(math.sin(v.co.x * 5))
    Part("MS_Tarp").add(tarp, mt["cloth_red"], M((0, 2.75, 0.1), (-math.pi / 2 + 0.35, 0, 0)), smooth=True).build(parent=root, collection=coll, uv_tile=None)
    return root


def build_pool_rim(coll, mt, radius=20.0):
    root = empty("pool_rim", collection=coll)
    p = Part("pool_rim_stone")
    n = 44
    for k in range(n):
        a = TAU * k / n
        if k in (5, 6, 29):
            continue  # gaps where the coping has fallen in
        blk = box(radius * TAU / n * 0.96, 0.4, 1.0, bev=0.06)
        sink = 0.25 if k in (4, 7, 30) else 0.0
        p.add(blk, mt["stone"], M((math.sin(a) * radius, 0.2 - sink, math.cos(a) * radius), (0.06 * (k % 3 - 1), a, 0.04 * (k % 2))))
        if k % 4 == 0 and k not in (4, 28):
            h = 1.1 if k % 8 else 0.55
            p.add(box(0.35, h, 0.35, bev=0.04), mt["stone"], M((math.sin(a) * radius, 0.4 + h / 2, math.cos(a) * radius), (0, a, 0)))
            p.add(box(0.5, 0.14, 0.5, bev=0.03), mt["stone"], M((math.sin(a) * radius, 0.47 + h, math.cos(a) * radius), (0, a, 0)))
    for k, (a, d) in enumerate(((0.9, 0.55), (3.6, 0.7))):
        col = cyl(0.45, 0.45, 5.0, 10)
        p.add(col, mt["stone"], M((math.sin(a) * radius * d, 0.1, math.cos(a) * radius * d), (math.pi / 2 - 0.06, a, 0)))
    p.build(parent=root, collection=coll, uv_tile=4.0)
    return root


def build_server_rack(coll, mt):
    root = empty("server_rack", collection=coll)
    p = Part("server_rack_body")
    p.add(box(0.9, 1.0, 1.8, bev=0.02), mt["iron"], M((0, 0.5, 0)))
    p.add(box(0.8, 0.9, 0.02), mt["void"], M((0, 0.5, 0.905)))
    for k in range(6):
        p.add(box(0.7, 0.025, 0.02), mt["stone_dark"], M((0, 0.15 + k * 0.13, 0.92)))
    p.add(tube([(0.3, 0.95, -0.9), (0.4, 0.6, -1.2), (0.55, 0.0, -1.4)], [0.05, 0.05, 0.05], 4), mt["stone_dark"])
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def build_antenna(coll, mt):
    root = empty("antenna", collection=coll)
    I, B = mt["iron"], mt["bone"]
    m = Part("antenna_mast")
    H = 40.0

    def leg_xz(y, cx, cz):
        r = 1.5 - 1.05 * (y / H)
        return cx * r, cz * r

    corners = ((1, 1), (1, -1), (-1, -1), (-1, 1))
    for cx, cz in corners:
        pts = [(*leg_xz(y, cx, cz)[:1], y, leg_xz(y, cx, cz)[1]) for y in (0.0, H)]
        m.add(tube(pts, [0.13, 0.07], 5), I)
    levels = 16
    for i in range(levels):
        y0, y1 = H * i / levels, H * (i + 1) / levels
        for j in range(4):
            (ax, az), (bx, bz) = corners[j], corners[(j + 1) % 4]
            p0 = leg_xz(y0, ax, az)
            p1 = leg_xz(y1, bx, bz)
            m.add(tube([(p0[0], y0, p0[1]), (p1[0], y1, p1[1])], [0.035, 0.035], 3), I)
            q0 = leg_xz(y1, ax, az)
            m.add(tube([(q0[0], y1, q0[1]), (p1[0], y1, p1[1])], [0.03, 0.03], 3), I)
    m.add(cyl(1.0, 2.6, 1.2, 8), mt["stone"], M((0, 0.6, 0)))
    for k, y in enumerate((24.0, 31.5)):
        a = k * 2.4 + 0.6
        dish = lathe([(0.0, 0.0), (0.6, 0.05), (1.2, 0.22), (1.7, 0.5)], 12)
        m.add(dish, mt["stone_dark"], M((math.sin(a) * 1.5, y, math.cos(a) * 1.5), (math.pi / 2 - 0.4, a, 0)), smooth=True)
        m.add(tube([(0, y, 0), (math.sin(a) * 1.3, y, math.cos(a) * 1.3)], [0.06, 0.06], 4), I)
    # cables sagging from the mast to the ground
    for k in range(4):
        a = TAU * k / 4 + 0.5
        pts = []
        for t in (0.0, 0.25, 0.5, 0.75, 1.0):
            r = 1.0 + 13.0 * t
            y = 30.0 * (1 - t) - 7.0 * math.sin(math.pi * t)
            pts.append((math.sin(a) * r, max(0.05, y), math.cos(a) * r))
        m.add(tube(pts, [0.04] * 5, 4), I)
    m.build(parent=root, collection=coll, uv_tile=2.0)

    b = Part("antenna_bone")
    for i in range(14):
        y = 4.0 + i * 2.4
        rr = 1.5 - 1.05 * (y / H) + 0.25
        # a vertebra round the mast
        b.add(torus(rr, 0.16, 12, 5), B, M((0, y, 0), (math.pi / 2, 0, 0)), smooth=True)
        for s in (-1, 1):
            a0 = (i * math.pi / 3.5) + (0 if s > 0 else math.pi)
            span = 3.0 - i * 0.14
            pts = []
            for t in (0.0, 0.3, 0.6, 0.85, 1.0):
                ang = a0 + t * 1.5
                rad = rr + span * math.sin(t * math.pi * 0.9)
                pts.append((math.cos(ang) * rad, y - t * 1.6 + math.sin(t * math.pi) * 0.6, math.sin(ang) * rad))
            b.add(tube(pts, [0.17, 0.15, 0.12, 0.08, 0.03], 6), B, smooth=True)
    b.build(parent=root, collection=coll, uv_tile=None)
    return root


def _skull(part, bone, socket, eye, matrix, glowing):
    part.add(sphere(0.3, 10, 7), bone, matrix @ M((0, 0.06, -0.02), scale=(0.9, 0.85, 1.05)), smooth=True)
    part.add(box(0.36, 0.2, 0.26, bev=0.06, seg=1), bone, matrix @ M((0, -0.16, 0.08)), smooth=True)  # jaw and cheeks
    part.add(box(0.07, 0.07, 0.04), socket, matrix @ M((0, -0.08, 0.27)))  # nasal cavity
    for s in (-1, 1):
        part.add(sphere(0.075, 6, 4), eye if glowing else socket, matrix @ M((s * 0.1, 0.02, 0.24), scale=(1, 0.85, 0.5)))


def build_shrine(coll, mt):
    root = empty("shrine", collection=coll)
    p = Part("shrine_body")
    S, B = mt["stone"], mt["bone"]
    p.add(cyl(3.2, 3.4, 0.35, 8), S, M((0, 0.17, 0), (0, math.pi / 8, 0)))
    p.add(cyl(2.7, 2.8, 0.3, 8), S, M((0, 0.5, 0), (0, math.pi / 8, 0)))
    base_y = 0.65
    for layer in range(5):
        n = 9 - layer * 2
        for i in range(n):
            a = (i / n) * TAU + layer * 0.3
            r = 2.05 - layer * 0.42
            y = base_y + 0.3 + layer * 0.5
            _skull(p, B, mt["void"], mt["violet"], M((math.sin(a) * r, y, math.cos(a) * r), (0.15 * (layer % 2), a, 0.1 * ((i % 3) - 1))), (i + layer) % 2 == 0)
    # crossed long bones round the plinth
    for k in range(8):
        a = TAU * k / 8 + 0.2
        cx, cz = math.sin(a) * 2.95, math.cos(a) * 2.95
        for s in (-1, 1):
            d = (math.cos(a) * 0.45 * s, 0.25, -math.sin(a) * 0.45 * s)
            p.add(tube([(cx - d[0], 0.4 - d[1] * 0.4, cz - d[2]), (cx + d[0], 0.4 + d[1] * 0.4, cz + d[2])], [0.06, 0.06], 5), B, smooth=True)
            for e in (-1, 1):
                p.add(sphere(0.085, 6, 4), B, M((cx + e * d[0], 0.4 + e * d[1] * 0.4, cz + e * d[2])))
    # candles round the edge
    for k in range(12):
        a = TAU * k / 12 + 0.13
        r = 3.0 + (k % 3) * 0.18
        h = 0.25 + (k % 4) * 0.08
        p.add(cyl(0.055, 0.065, h, 6), mt["plaster"], M((math.sin(a) * r, 0.35 + h / 2, math.cos(a) * r)))
        p.add(cone(0.035, 0.1, 5), mt["violet"], M((math.sin(a) * r, 0.42 + h, math.cos(a) * r)))
    # the Order's sigil behind: a circle cut in two
    p.add(box(0.18, 4.2, 0.18), mt["iron"], M((0, 2.1, -2.4)))
    p.add(torus(0.75, 0.07, 20, 4), mt["iron"], M((0, 4.6, -2.4)))
    p.add(box(0.1, 1.9, 0.12), mt["violet"], M((0, 4.6, -2.32), (0, 0, -0.75)))
    p.build(parent=root, collection=coll, uv_tile=2.0)
    return root


def build_well(coll, mt):
    root = empty("well", collection=coll)
    p = Part("well_body")
    S, W, I = mt["stone"], mt["wood"], mt["iron"]
    p.add(lathe([(1.5, 0.0), (1.5, 1.0), (1.56, 1.1), (1.72, 1.1), (1.72, 0.98), (1.66, 0.92), (1.66, 0.84), (1.72, 0.78), (1.72, 0.0)], 20), S)
    p.add(cyl(1.5, 1.5, 0.02, 20), mt["void"], M((0, 0.4, 0)))
    for s in (-1, 1):
        p.add(box(0.2, 2.9, 0.2), W, M((s * 1.85, 1.45, 0)))
    p.add(cyl(0.09, 0.09, 4.0, 8), W, M((0, 2.55, 0), (0, 0, math.pi / 2)))  # windlass
    p.add(box(0.06, 0.4, 0.06), I, M((2.05, 2.4, 0)))
    p.add(box(0.06, 0.06, 0.3), I, M((2.05, 2.2, 0.13)))
    for s in (-1, 1):
        p.add(box(4.3, 0.06, 1.5), mt["slate"], M((0, 3.2, s * 0.6), (s * 0.55, 0, 0)))
    p.add(box(0.03, 2.0, 0.03), I, M((0, 1.6, 0)))  # the rope into the dark
    p.add(cyl(0.22, 0.17, 0.32, 8, caps=True), W, M((1.0, 1.27, 0.85)))  # a bucket left on the rim
    p.add(torus(0.21, 0.015, 10, 3), I, M((1.0, 1.32, 0.85), (math.pi / 2, 0, 0)))
    p.build(parent=root, collection=coll, uv_tile=1.5)
    return root


def build_shop(coll, mt):
    """A narrow gothic shop-house: masonry ground floor, a timber-framed upper
    floor, a display bay behind the glass for the shopkeeper."""
    root = empty("shop", collection=coll)
    S, W, P, SL, I = mt["stone"], mt["wood"], mt["plaster"], mt["slate"], mt["iron"]
    p = Part("shop_body")
    # ground floor front, leaving the window (x -3.55..1.95, y 0.9..3.5) and door (x 2.4..3.8)
    front = 2.0
    p.add(box(0.95, 4.6, 0.4), S, M((-4.05, 2.3, front - 0.2)))
    p.add(box(0.45, 4.6, 0.4), S, M((2.175, 2.3, front - 0.2)))
    p.add(box(0.7, 4.6, 0.4), S, M((4.15, 2.3, front - 0.2)))
    p.add(box(5.5, 0.9, 0.4), S, M((-0.8, 0.45, front - 0.2)))
    p.add(box(6.5, 1.1, 0.4), S, M((-0.55, 4.05, front - 0.2)))
    p.add(box(1.4, 2.0, 0.4), S, M((3.1, 3.6, front - 0.2)))
    p.add(box(5.9, 0.16, 0.55), S, M((-0.8, 0.86, front - 0.1)))  # sill
    # the display bay and the shop beyond it
    p.add(box(9.0, 4.6, 5.25), S, M((0, 2.3, -2.375)))
    for s in (-1, 1):
        p.add(box(0.4, 4.6, 1.8), S, M((s * 4.3, 2.3, 0.9)))
    p.add(box(5.6, 2.7, 0.1), mt["stone_dark"], M((-0.8, 2.2, 0.3)))  # back of the bay
    p.add(box(5.6, 0.1, 1.5), W, M((-0.8, 0.9, 1.0)))  # floor of the bay
    p.add(box(5.6, 0.1, 1.5), W, M((-0.8, 3.5, 1.0)))
    for x in (-3.55, 1.95):
        p.add(box(0.1, 2.7, 1.5), mt["stone_dark"], M((x, 2.2, 1.0)))
    for y in (1.7, 2.6):
        p.add(box(5.4, 0.05, 0.35), W, M((-0.8, y, 0.48)))  # shelves of wares at the back
        for k in range(9):
            h = 0.12 + (k * 37 % 5) * 0.04
            p.add(cyl(0.05, 0.06, h, 6), mt["stone_dark"], M((-3.2 + k * 0.6, y + 0.025 + h / 2, 0.45)))
    p.add(box(2.0, 0.9, 0.5), W, M((0.6, 1.35, 0.9)))  # counter
    # window frame (the client adds glass in front)
    for x in (-3.55, -2.2, -0.8, 0.6, 1.95):
        p.add(box(0.1, 2.7, 0.12), W, M((x, 2.2, front + 0.0)))
    p.add(box(5.6, 0.1, 0.12), W, M((-0.8, 2.6, front)))
    p.add(box(5.7, 0.12, 0.14), W, M((-0.8, 3.5, front)))
    # door: a recessed plank door under a pointed head
    p.add(box(1.36, 2.6, 0.1), W, M((3.1, 1.3, front - 0.32)))
    for k in range(4):
        p.add(box(0.03, 2.55, 0.02), mt["stone_dark"], M((2.6 + k * 0.33, 1.3, front - 0.26)))
    p.add(box(0.12, 0.05, 0.08), I, M((3.6, 1.25, front - 0.24)))
    arch_frame(p, S, 1.4, 3.1, 2.6, 0.18, 0.45, M((3.1, 0.0, front - 0.18)), sill=False)
    # upper floor: jettied timber frame and plaster, flush with the sign line at z=2
    p.add(box(9.2, 0.3, 0.5), W, M((0, 4.7, front - 0.15)))  # jetty beam
    p.add(box(9.0, 3.4, 6.8), P, M((0, 6.55, -1.5)))
    for x in (-4.4, -2.9, -1.45, 1.45, 2.9, 4.4):
        p.add(box(0.16, 3.4, 0.08), W, M((x, 6.55, front + 0.0)))
    for x0, x1 in ((-4.4, -2.9), (2.9, 4.4)):
        cx, ln = (x0 + x1) / 2, math.hypot(x1 - x0, 1.6)
        p.add(box(0.12, ln, 0.06), W, M((cx, 7.5, front + 0.01), (0, 0, math.atan2(x1 - x0, 1.6))))
    p.add(box(9.2, 0.2, 0.2), W, M((0, 4.95, front + 0.02)))
    p.add(box(9.2, 0.2, 0.2), W, M((0, 8.2, front - 0.02)))
    # gable roof (ridge along x) with a front dormer, a chimney
    gable(p, SL, 7.8, 4.2, 9.8, M((0, 8.25, -1.5), (0, math.pi / 2, 0)))
    p.add(prism([(-1.3, 0), (1.3, 0), (0, 1.6)], 1.8), SL, M((0, 9.6, 1.0)))
    p.add(box(2.0, 1.4, 1.8), P, M((0, 8.9, 1.0)))
    p.add(arch_panel(0.9, 1.1, 0.7), mt["warm_dim"], M((0, 8.3, 1.92)))
    p.add(box(0.9, 3.5, 0.9), S, M((3.2, 10.8, -3.0)))
    p.add(cyl(0.18, 0.2, 0.5, 6), mt["stone_dark"], M((3.0, 12.8, -3.0)))
    p.add(cyl(0.18, 0.2, 0.4, 6), mt["stone_dark"], M((3.4, 12.75, -2.9)))
    # an iron bracket and a lamp over the door
    p.add(tube([(3.8, 4.4, front), (3.8, 4.4, front + 0.7), (3.8, 4.1, front + 0.8)], [0.03, 0.03, 0.03], 4), I)
    p.build(parent=root, collection=coll)

    # a tattered awning over the window
    awn = plane(7.4, 1.8, 8, 3)
    for v in awn.verts:
        if v.co.y < -0.85:
            v.co.y += 0.14 * abs(math.sin(v.co.x * 3.1)) + 0.05
        v.co.z += 0.06 * math.sin(v.co.x * 1.7)
    Part("shop_awning").add(awn, mt["cloth_red"], M((-0.6, 4.05, 2.62), (-math.pi / 2 + 0.55, 0, 0)), smooth=True).build(parent=root, collection=coll, uv_tile=None)
    return root


def build_home(coll, mt):
    """The Bell-Ringer's House. Open-fronted so visitors can see how Atrax keeps it."""
    root = empty("home", collection=coll)
    S, W, SL, I = mt["stone"], mt["wood"], mt["slate"], mt["iron"]
    p = Part("home_body")
    # foundation and plank floor
    p.add(box(6.8, 0.22, 6.8, bev=0.03), S, M((0, 0.06, 0)))
    for k in range(9):
        p.add(box(0.7, 0.05, 6.3), W, M((-2.8 + k * 0.7, 0.2, 0.0)))
    # walls: back (inner face z=-2.8), left and right (inner faces x=-+2.8)
    p.add(box(6.8, 4.6, 0.4), S, M((0, 2.3, -3.0)))
    p.add(box(0.4, 4.6, 6.4), S, M((-3.0, 2.3, 0)))
    # right wall with a window: sill at y=1.65 under the spot at (2.7, 1.7, -1.6)
    p.add(box(0.4, 1.6, 6.4), S, M((3.0, 0.8, 0)))
    p.add(box(0.4, 1.4, 6.4), S, M((3.0, 3.9, 0)))
    p.add(box(0.4, 1.6, 4.2), S, M((3.0, 2.4, 1.1)))
    p.add(box(0.4, 1.6, 1.0), S, M((3.0, 2.4, -2.7)))
    p.add(box(0.75, 0.1, 1.3), S, M((2.83, 1.6, -1.6)))
    p.add(arch_panel(1.0, 1.5, 0.9, 0.05), mt["glass_dim"], M((3.22, 1.65, -1.6), (0, math.pi / 2, 0)))
    for z in (-1.9, -1.3):
        p.add(box(0.1, 1.6, 0.1), I, M((3.15, 2.4, z)))
    # front: two piers and a pointed arch over a wide opening
    arch_frame(p, S, 4.8, 4.5, 3.1, 1.0, 0.5, M((0, 0, 3.0)), sill=False, top_border=0.1)
    voussoirs(p, S, 4.8, 4.5 - 3.1, 0.0, 0.32, 0.56, M((0, 3.1, 3.02)), n=6)
    # gable end over the arch, with an oculus
    p.add(prism([(-3.4, 0), (3.4, 0), (0, 3.2)], 0.45), S, M((0, 4.6, 2.95)))
    p.add(prism([(-3.4, 0), (3.4, 0), (0, 3.2)], 0.45), S, M((0, 4.6, -3.0)))
    p.add(torus(0.5, 0.1, 14, 4), S, M((0, 6.0, 3.22)))
    p.add(cyl(0.45, 0.45, 0.04, 14), mt["warm_dim"], M((0, 6.0, 3.15), (math.pi / 2, 0, 0)))
    # the hearth: firebox open to z=-2.85 (so a thing set "at the hearth" shows),
    # a mantel shelf at y~1.95, the flue recessed above it
    for s in (-1, 1):
        p.add(box(0.45, 1.7, 0.6), S, M((s * 0.85, 0.95, -2.55)))
    p.add(box(2.15, 0.25, 0.6), S, M((0, 1.68, -2.55)))
    p.add(box(1.25, 0.1, 0.55), mt["stone_dark"], M((0, 0.25, -2.55)))  # hearthstone
    p.add(box(1.25, 1.4, 0.05), mt["void"], M((0, 0.95, -2.83)))  # soot at the back of the firebox
    p.add(box(2.4, 0.12, 0.75), W, M((0, 1.88, -2.5)))  # the mantel: its top is at 1.94
    p.add(box(1.4, 2.55, 0.3), S, M((0, 3.25, -2.75)))  # flue above the mantel
    for k in range(3):
        log = cyl(0.07, 0.07, 0.8, 6)
        p.add(log, W, M((0, 0.37 + (k == 2) * 0.12, -2.55 + (k - 1) * 0.15 * (k < 2)), (0, 0.3 * (k - 1), math.pi / 2)))
    # a shelf on the left wall (spot at (-2.6, 1.8, -1.2))
    p.add(box(0.5, 0.07, 1.8), W, M((-2.55, 1.72, -1.2)))
    for z in (-1.9, -0.5):
        p.add(tube([(-2.8, 1.4, z), (-2.4, 1.69, z)], [0.03, 0.03], 4), I)
    # the table (spot at (1.6, 1.0, -0.6)) and a bench
    p.add(box(1.7, 0.1, 1.0, bev=0.02), W, M((1.5, 0.92, -0.6)))
    for sx in (0.8, 2.2):
        for sz in (-1.0, -0.2):
            p.add(box(0.1, 0.7, 0.1), W, M((sx, 0.55, sz)))
    p.add(box(1.4, 0.08, 0.35), W, M((1.5, 0.62, 0.3)))
    for sx in (0.95, 2.05):
        p.add(box(0.08, 0.4, 0.3), W, M((sx, 0.4, 0.3)))
    # a weapon rack by the door, empty for now
    p.add(box(0.1, 1.8, 0.1), W, M((-2.6, 1.1, 1.8)))
    p.add(box(0.1, 1.8, 0.1), W, M((-2.6, 1.1, 2.5)))
    for y in (0.6, 1.5):
        p.add(box(0.12, 0.08, 0.9), W, M((-2.6, y, 2.15)))
    # chimney stack through the roof
    p.add(box(1.4, 4.4, 1.1), S, M((0, 7.1, -2.85)))
    for x in (-0.3, 0.3):
        p.add(cyl(0.16, 0.19, 0.5, 6), mt["stone_dark"], M((x, 9.5, -2.85)))
    # an iron arm for the porch lantern (the client hangs the light at (2.7, 3.4, 3.2))
    p.add(tube([(3.1, 3.85, 3.0), (2.9, 3.85, 3.25), (2.7, 3.7, 3.25)], [0.03, 0.03, 0.03], 4), I)
    # and a bracket with the bell that names the house
    p.add(tube([(-3.1, 4.1, 3.0), (-3.1, 4.1, 3.7)], [0.035, 0.035], 4), I)
    p.add(lathe([(0.0, 0.42), (0.12, 0.4), (0.18, 0.25), (0.22, 0.05), (0.27, 0.0), (0.0, 0.02)], 12), mt["bronze"], M((-3.1, 3.55, 3.7)), smooth=True)
    p.build(parent=root, collection=coll, uv_tile=3.0)
    roof = Part("home_roof")
    gable(roof, SL, 7.6, 3.5, 7.2, M((0, 4.55, 0)))
    roof.build(parent=root, collection=coll, uv_tile=None)
    return root


def build_lamp(coll, mt):
    root = empty("lamp", collection=coll)
    I = mt["iron"]
    p = Part("lamp_iron")
    p.add(lathe([(0.0, 0.0), (0.32, 0.0), (0.3, 0.12), (0.2, 0.2), (0.18, 0.4), (0.1, 0.5), (0.0, 0.5)], 8), I, smooth=True)
    p.add(cyl(0.06, 0.09, 3.5, 8), I, M((0, 2.2, 0)), smooth=True)
    for y in (0.9, 2.6, 3.9):
        p.add(torus(0.1, 0.025, 8, 3), I, M((0, y, 0), (math.pi / 2, 0, 0)))
    # cage round the client's bulb at y=4.3
    p.add(cyl(0.22, 0.14, 0.08, 6), I, M((0, 3.98, 0)))
    for k in range(6):
        a = TAU * k / 6
        p.add(box(0.025, 0.6, 0.025), I, M((math.sin(a) * 0.22, 4.3, math.cos(a) * 0.22)))
    p.add(cone(0.34, 0.35, 6), I, M((0, 4.75, 0)))
    p.add(cone(0.05, 0.3, 4), I, M((0, 5.05, 0)))
    for s in (-1, 1):
        p.add(tube([(0, 3.4, 0), (s * 0.35, 3.55, 0), (s * 0.3, 3.85, 0), (s * 0.18, 3.85, 0)], [0.02, 0.02, 0.02, 0.0], 4), I)
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def build_tower_crown(coll, mt):
    """One material, unit footprint: instanced on the city's towers and scaled."""
    root = empty("tower_crown", collection=coll)
    p = Part("tower_crown_mesh")
    I = mt["slate"]
    for k in range(4):
        a = k * math.pi / 2
        p.add(box(1.0, 0.08, 0.06), I, M((math.sin(a) * 0.47, 0.04, math.cos(a) * 0.47), (0, a, 0)))
        for j in range(5):
            p.add(box(0.1, 0.06, 0.06), I, M((math.sin(a) * 0.47 + math.cos(a) * (-0.4 + j * 0.2), 0.11, math.cos(a) * 0.47 - math.sin(a) * (-0.4 + j * 0.2)), (0, a, 0)))
    for cx in (-1, 1):
        for cz in (-1, 1):
            p.add(cone(0.07, 0.5, 4), I, M((cx * 0.44, 0.33, cz * 0.44), (0, math.pi / 4, 0)))
    p.add(cyl(0.22, 0.28, 0.2, 4), I, M((0, 0.1, 0), (0, math.pi / 4, 0)))
    p.add(cone(0.22, 0.85, 4), I, M((0, 0.62, 0), (0, math.pi / 4, 0)))
    p.add(cone(0.02, 0.15, 4), I, M((0, 1.1, 0)))
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def build_all(coll, masonry, masonry_n, hammered):
    mt = mats(masonry, masonry_n, hammered)
    return {
        "gate": build_gate(coll, mt),
        "cathedral": build_cathedral(coll, mt),
        "market_stall": build_market_stall(coll, mt),
        "pool_rim": build_pool_rim(coll, mt),
        "server_rack": build_server_rack(coll, mt),
        "antenna": build_antenna(coll, mt),
        "shrine": build_shrine(coll, mt),
        "well": build_well(coll, mt),
        "shop": build_shop(coll, mt),
        "home": build_home(coll, mt),
        "lamp": build_lamp(coll, mt),
        "tower_crown": build_tower_crown(coll, mt),
    }
