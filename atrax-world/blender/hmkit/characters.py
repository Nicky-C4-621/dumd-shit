"""Atrax and the travellers.

Node names are a contract with client/atrax-model.js, which animates them:

  knight            root, feet at the origin, facing +z
    K_Body          leans and drops (bow, kneel); holds everything but the sword
      K_Plate       the armour that does not move on its own
      K_Tabard      a plane the client paints with the Order's sigil
      K_Cape        a plane hung from the shoulders; the client ripples it
      K_ArmL/K_ArmR pivots at the shoulders; the arm hangs down -y
        K_Lantern   (in K_ArmR) shown only for raise_lantern
      K_Head        pivot at the neck
        K_Visor     the ember slit; the client drives its colour
    K_Sword         pivot at the cross-guard; the blade points down -y
      K_Rune        the cold blue fuller; flickers when Atrax is dormant

  traveller         a hooded visitor, feet at the origin, facing +z
    T_Cloak         cloak, hood, staff
    T_Eyes, T_Hem   recoloured per traveller
    T_Lantern       bobs as they walk
      T_LanternCore recoloured per traveller
"""
import math

from .core import M, Part, box, cone, cyl, empty, glow, hexrgb, jitter, lathe, material, plane, sphere, torus, tube, xf

TAU = math.tau


def _materials(hammered):
    return {
        "plate": material("knight_plate", (0.035, 0.037, 0.045), metal=0.92, rough=0.34),
        "trim": material("knight_trim", (0.16, 0.11, 0.05), metal=0.9, rough=0.45),  # tarnished bell-bronze edging
        "leather": material("knight_leather", (0.03, 0.02, 0.018), rough=0.8),
        "cape": material("knight_cape", (0.045, 0.006, 0.01), rough=0.95, double=True),
        "tabard": material("knight_tabard", (0.08, 0.005, 0.01), rough=0.9, double=True),
        "steel": material("knight_blade", (0.09, 0.095, 0.11), metal=1.0, rough=0.22),
        "ember": glow("ember", hexrgb("#ff2a3d")),
        "rune": glow("rune", hexrgb("#7df9ff")),
        "flame": glow("flame", hexrgb("#ffb36b")),
    }


def build_knight(coll, hammered):
    mt = _materials(hammered)
    root = empty("knight", collection=coll)
    body = empty("K_Body", parent=root, collection=coll)

    plate = Part("K_Plate")
    P, T, L = mt["plate"], mt["trim"], mt["leather"]
    for s in (-1, 1):
        x = s * 0.19
        # sabaton: overlapping lames ending in a blunt point
        for i in range(3):
            plate.add(box(0.2 - i * 0.01, 0.07, 0.16, bev=0.02), P, M((x, 0.05 + i * 0.012, 0.13 - i * 0.1)), smooth=True)
        plate.add(cone(0.07, 0.14, 6), P, M((x, 0.05, 0.27), (math.radians(90), 0, 0), (1, 0.5, 1)), smooth=True)
        # greave
        plate.add(lathe([(0.0, 0.1), (0.1, 0.11), (0.11, 0.2), (0.13, 0.4), (0.115, 0.58), (0.0, 0.6)], 12), P, M((x, 0, 0), scale=(0.95, 1, 1.1)), smooth=True)
        # poleyn (knee) with a fan on the outside
        plate.add(sphere(0.105, 14, 8), P, M((x, 0.63, 0.04), scale=(1, 0.9, 1.1)), smooth=True)
        plate.add(sphere(0.09, 10, 6), P, M((x + s * 0.08, 0.63, 0.02), scale=(0.35, 1.1, 1)), smooth=True)
        # cuisse (thigh)
        plate.add(lathe([(0.0, 0.66), (0.12, 0.67), (0.14, 0.85), (0.16, 1.02), (0.0, 1.04)], 12), P, M((x, 0, 0)), smooth=True)
        # tasset hanging over the thigh
        plate.add(box(0.2, 0.24, 0.03, bev=0.01), P, M((x * 1.05, 0.98, 0.17), (-0.18, s * 0.25, 0)), smooth=True)
    # faulds: stacked hoops over the hips
    for i in range(3):
        y = 1.02 + i * 0.07
        r = 0.36 - i * 0.015
        plate.add(lathe([(r + 0.015, y), (r, y + 0.1)], 18), P, M(scale=(1, 1, 0.8)), smooth=True)
        plate.add(torus(r + 0.012, 0.008, 18, 4), T, M((0, y + 0.005, 0), (math.radians(90), 0, 0), (1, 1, 0.8)))
    # belt and buckle
    plate.add(torus(0.335, 0.03, 20, 6), L, M((0, 1.235, 0), (math.radians(90), 0, 0), (1, 1, 0.78)), smooth=True)
    plate.add(box(0.1, 0.08, 0.03, bev=0.01), T, M((0, 1.235, 0.27)))
    # cuirass: breast and back in one turned shell, then a raised medial ridge
    plate.add(
        lathe([(0.0, 1.2), (0.31, 1.21), (0.35, 1.32), (0.41, 1.52), (0.44, 1.7), (0.41, 1.86), (0.3, 1.97), (0.15, 2.02), (0.0, 2.03)], 18),
        P,
        M(scale=(1, 1, 0.74)),
        smooth=True,
    )
    plate.add(box(0.035, 0.62, 0.05, bev=0.012), P, M((0, 1.6, 0.31), (-0.08, 0, 0)), smooth=True)
    plate.add(torus(0.3, 0.012, 18, 4, TAU / 2), T, M((0, 1.96, 0.0), (math.radians(90), 0, math.pi), (1, 0.74, 1)))  # bronze neckline edge
    # gorget: two lames round the throat
    for i in range(2):
        plate.add(lathe([(0.19 - i * 0.03, 1.98 + i * 0.07), (0.15 - i * 0.03, 2.08 + i * 0.07)], 14), P, smooth=True)
    # pauldrons: a dome and two lames, a raised neck-guard, a spike
    for s in (-1, 1):
        cx = s * 0.52
        plate.add(sphere(0.27, 18, 10), P, M((cx, 1.97, 0.0), scale=(1.15, 0.8, 1.05)), smooth=True)
        for i in range(2):
            y = 1.83 - i * 0.1
            plate.add(lathe([(0.25 - i * 0.02, y + 0.07), (0.27 - i * 0.02, y)], 14, TAU * 0.62, start=-TAU * 0.31 + (math.pi / 2 if s > 0 else -math.pi / 2)), P, M((cx + s * 0.04, 0, 0)), smooth=True)
        plate.add(box(0.04, 0.16, 0.34, bev=0.012), P, M((cx - s * 0.12, 2.16, 0.0), (0, 0, s * 0.35)), smooth=True)
        plate.add(tube([(cx + s * 0.18, 2.12, -0.02), (cx + s * 0.3, 2.25, -0.04), (cx + s * 0.36, 2.4, -0.08)], [0.055, 0.03, 0.0], 6), P, smooth=True)
    plate.build(parent=body, collection=coll, uv_tile=1.0)

    # tabard: hangs from the belt over the faulds (the client paints the sigil)
    tab = plane(0.42, 0.86, 1, 6)
    for v in tab.verts:
        drop = (0.43 - v.co.y) / 0.86  # 0 at top, 1 at the hem
        v.co.z += 0.06 * drop * drop
        if v.co.y < -0.42:
            v.co.y += 0.05 * math.sin(v.co.x * 40)
    Part("K_Tabard").add(tab, mt["tabard"]).build(parent=body, location=(0, 0.79, 0.325), uv_tile=None, collection=coll)

    # cape: top edge at local y=0, falling 2 m, curved round the back, ragged hem
    cape = plane(1.1, 2.0, 8, 14)
    xf(cape, M((0, -1.0, 0)))
    for v in cape.verts:
        u = v.co.x / 0.55
        v.co.z -= 0.12 * (1 - u * u)
        if v.co.y < -1.86:
            v.co.y += 0.16 * abs(math.sin(v.co.x * 17.0 + 1.3)) + 0.05 * math.sin(v.co.x * 41)
        v.co.x *= 0.78 + 0.22 * (-v.co.y / 2.0)  # gathered at the shoulders, wider at the hem
    Part("K_Cape").add(cape, mt["cape"], smooth=True).build(parent=body, location=(0, 2.06, -0.3), uv_tile=None, collection=coll)

    # arms: pivots at the shoulders
    for s, name in ((-1, "K_ArmL"), (1, "K_ArmR")):
        pivot = empty(name, parent=body, location=(s * 0.6, 1.93, 0.02), collection=coll)
        arm = Part(f"{name}_Plate")
        arm.add(lathe([(0.0, -0.02), (0.1, -0.05), (0.095, -0.38), (0.0, -0.4)], 12), P, smooth=True)  # rerebrace
        arm.add(sphere(0.095, 12, 8), P, M((0, -0.44, 0)), smooth=True)  # couter
        arm.add(sphere(0.08, 10, 6), P, M((s * 0.06, -0.44, -0.02), scale=(0.35, 1.2, 1)), smooth=True)
        arm.add(lathe([(0.0, -0.47), (0.085, -0.5), (0.072, -0.78), (0.0, -0.8)], 12), P, smooth=True)  # vambrace
        arm.add(lathe([(0.0, -0.78), (0.078, -0.79), (0.1, -0.9), (0.0, -0.91)], 12), P, smooth=True)  # gauntlet cuff
        arm.add(box(0.1, 0.15, 0.085, bev=0.025, seg=2), P, M((0, -0.98, 0.01)), smooth=True)  # hand
        arm.add(box(0.035, 0.08, 0.04, bev=0.012), P, M((-s * 0.05, -0.95, 0.05), (0, 0, -s * 0.5)), smooth=True)  # thumb
        for i in range(3):
            arm.add(torus(0.088 - i * 0.004, 0.008, 12, 4), T, M((0, -0.52 - i * 0.12, 0), (math.radians(90), 0, 0)))
        arm.build(parent=pivot, collection=coll, uv_tile=1.0)
        if s > 0:
            lan = Part("K_Lantern")
            lan.add(cyl(0.07, 0.09, 0.2, 8, caps=False), mt["trim"], M((0, -1.18, 0)))
            lan.add(cone(0.09, 0.08, 8), mt["trim"], M((0, -1.04, 0)))
            lan.add(torus(0.05, 0.008, 10, 4), mt["trim"], M((0, -0.97, 0)))
            lan.add(sphere(0.06, 10, 6), mt["flame"], M((0, -1.18, 0)))
            lan.build(parent=pivot, collection=coll, uv_tile=None)

    # head: pivot at the neck; a great helm with a crown of thorns and swept horns
    head = empty("K_Head", parent=body, location=(0, 2.12, 0), collection=coll)
    helm = Part("K_Helm")
    helm.add(
        lathe([(0.0, 0.0), (0.19, 0.01), (0.215, 0.07), (0.228, 0.24), (0.224, 0.37), (0.19, 0.46), (0.11, 0.52), (0.0, 0.54)], 22),
        P,
        M(scale=(1, 1, 1.12)),
        smooth=True,
    )
    helm.add(box(0.028, 0.44, 0.05, bev=0.01), P, M((0, 0.27, 0.235), (0.06, 0, 0)), smooth=True)  # face ridge
    helm.add(box(0.36, 0.07, 0.03, bev=0.01), mt["leather"], M((0, 0.27, 0.25)))  # the dark slit the ember sits in
    for i in range(5):
        a = (i - 2) * 0.32
        helm.add(box(0.012, 0.05, 0.02), mt["leather"], M((math.sin(a) * 0.2, 0.14, math.cos(a) * 0.235)))  # breaths
    helm.add(torus(0.205, 0.012, 18, 4), T, M((0, 0.43, 0), (math.radians(90), 0, 0), (1, 1.1, 1)))
    for i in range(7):
        a = TAU * i / 7
        helm.add(cone(0.026, 0.14, 5), T, M((math.sin(a) * 0.17, 0.5, math.cos(a) * 0.19), (0.35 * math.cos(a), 0, -0.35 * math.sin(a))))
    for s in (-1, 1):
        pts = [(s * 0.19, 0.4, -0.01), (s * 0.31, 0.48, -0.03), (s * 0.41, 0.6, -0.07), (s * 0.46, 0.76, -0.13), (s * 0.45, 0.88, -0.21), (s * 0.41, 0.95, -0.27)]
        helm.add(tube(pts, [0.058, 0.05, 0.04, 0.028, 0.016, 0.0], 7), P, smooth=True)
    helm.build(parent=head, collection=coll, uv_tile=1.0)
    visor = Part("K_Visor")
    visor.add(box(0.31, 0.032, 0.02), mt["ember"], M((0, 0.27, 0.262)))
    visor.add(box(0.016, 0.14, 0.02), mt["ember"], M((0.07, 0.2, 0.258), (0, 0, 0.4)))  # the crack
    visor.build(parent=head, collection=coll, uv_tile=None)

    # sword: pivot at the cross-guard, blade down -y (1.2 m to the point)
    sword = empty("K_Sword", parent=root, location=(0, 1.22, 0.55), collection=coll)
    blade = Part("K_Blade")
    blade.add(lathe([(0.0, -1.2), (0.045, -1.04), (0.052, -0.3), (0.048, -0.02), (0.0, -0.01)], 4), mt["steel"], M(scale=(1, 1, 0.32)))
    blade.add(box(0.46, 0.045, 0.07, bev=0.012), mt["plate"], M((0, 0.0, 0)), smooth=True)
    for s in (-1, 1):
        blade.add(tube([(s * 0.22, 0, 0), (s * 0.28, -0.04, 0), (s * 0.3, -0.11, 0)], [0.022, 0.016, 0.0], 5), mt["plate"], smooth=True)
    blade.add(cyl(0.026, 0.03, 0.24, 8), mt["leather"], M((0, 0.14, 0)), smooth=True)
    for i in range(4):
        blade.add(torus(0.03, 0.006, 8, 3), mt["trim"], M((0, 0.05 + i * 0.06, 0), (math.radians(90), 0, 0)))
    blade.add(sphere(0.05, 10, 6), mt["ember"], M((0, 0.3, 0), scale=(1, 1.2, 1)))
    blade.build(parent=sword, collection=coll, uv_tile=None)
    rune = Part("K_Rune")
    rune.add(box(0.012, 0.9, 0.034), mt["rune"], M((0, -0.62, 0)))
    for i, y in enumerate((-0.34, -0.58, -0.86)):
        rune.add(box(0.034, 0.01, 0.034), mt["rune"], M((0, y, 0), (0, 0, 0.7 * (1 if i % 2 else -1))))
    rune.build(parent=sword, collection=coll, uv_tile=None)
    return root


def build_traveller(coll):
    cloth = material("traveller_cloth", (0.06, 0.06, 0.075), rough=0.85)
    lining = material("traveller_lining", (0.004, 0.004, 0.006), rough=1.0, double=True)
    wood = material("traveller_wood", (0.05, 0.035, 0.022), rough=0.8)
    iron = material("traveller_iron", (0.03, 0.03, 0.035), metal=0.85, rough=0.45)
    white = glow("traveller_white", (0.8, 0.8, 0.8))  # placeholder: the client recolours per traveller

    root = empty("traveller", collection=coll)
    c = Part("T_Cloak")
    body = lathe([(0.0, 0.02), (0.47, 0.02), (0.44, 0.25), (0.36, 0.75), (0.28, 1.15), (0.24, 1.32), (0.16, 1.42), (0.0, 1.44)], 16)
    for v in body.verts:
        if v.co.y < 0.05:
            v.co.y += 0.06 * abs(math.sin(math.atan2(v.co.x, v.co.z) * 5))  # a ragged hem
    c.add(body, cloth, smooth=True)
    c.add(lathe([(0.0, 1.0), (0.38, 1.0), (0.33, 1.22), (0.2, 1.4), (0.0, 1.42)], 16), cloth, M(scale=(1.05, 1, 1)), smooth=True)  # mantle
    hood_profile = [(0.0, 1.86), (0.12, 1.84), (0.21, 1.76), (0.25, 1.62), (0.24, 1.48), (0.19, 1.39)]
    gap = 1.5
    c.add(lathe(hood_profile, 14, TAU - gap, start=gap / 2), cloth, smooth=True)
    c.add(lathe([(r * 0.93, y) for r, y in hood_profile], 14, TAU - gap, start=gap / 2), lining)
    c.add(sphere(0.16, 10, 6), lining, M((0, 1.58, 0.02)))  # the dark where a face should be
    c.add(cyl(0.022, 0.026, 1.9, 6), wood, M((-0.4, 0.95, 0.12), (0.06, 0, -0.06)), smooth=True)  # staff
    c.add(box(0.07, 0.12, 0.07, bev=0.02), iron, M((-0.41, 1.92, 0.18)))
    c.build(parent=root, collection=coll, uv_tile=None)

    eyes = Part("T_Eyes")
    for s in (-1, 1):
        eyes.add(box(0.05, 0.018, 0.01), white, M((s * 0.045, 1.6, 0.186)))
    eyes.build(parent=root, collection=coll, uv_tile=None)
    Part("T_Hem").add(torus(0.455, 0.018, 28, 4), white, M((0, 0.05, 0), (math.radians(90), 0, 0))).build(parent=root, collection=coll, uv_tile=None)

    lan = empty("T_Lantern", parent=root, location=(0.38, 0.85, 0.15), collection=coll)
    cage = Part("T_LanternCage")
    cage.add(torus(0.07, 0.009, 10, 4), iron, M((0, 0.1, 0), (math.radians(90), 0, 0)))
    cage.add(torus(0.07, 0.009, 10, 4), iron, M((0, -0.1, 0), (math.radians(90), 0, 0)))
    for i in range(4):
        a = TAU * i / 4 + 0.4
        cage.add(box(0.012, 0.2, 0.012), iron, M((math.sin(a) * 0.07, 0, math.cos(a) * 0.07)))
    cage.add(cone(0.08, 0.07, 8), iron, M((0, 0.14, 0)))
    cage.add(torus(0.035, 0.007, 8, 3), iron, M((0, 0.2, 0)))
    cage.build(parent=lan, collection=coll, uv_tile=None)
    Part("T_LanternCore").add(sphere(0.055, 10, 6), white).build(parent=lan, collection=coll, uv_tile=None)
    return root
