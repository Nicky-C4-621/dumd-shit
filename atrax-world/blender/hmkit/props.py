"""Curiosities in the streets, the things Atrax can buy for its home, and the
stones travellers carve. Items stand on their base at y=0 so the client can set
them straight onto a shelf, a sill or the mantel.
"""
import math

from .architecture import arch_frame, arch_outline, mats
from .core import M, Part, box, cone, cyl, empty, glow, hexrgb, ico, jitter, lathe, material, plane, prism, sphere, torus, tube

TAU = math.tau
CURIOSITY_KINDS = ["courier_drone", "bottlecap_shrine", "drowned_bell_rope", "static_mirror", "empty_armour_stand", "choir_grate"]
ITEM_KINDS = ["clock", "book", "vial", "plant", "lamp", "banner", "bell", "furniture", "art", "relic"]


def _extra():
    return {
        "mirror": material("mirror", (0.6, 0.62, 0.66), metal=1.0, rough=0.06),
        "leather_red": material("leather_red", (0.12, 0.01, 0.015), rough=0.7),
        "leather_teal": material("leather_teal", (0.01, 0.05, 0.05), rough=0.7),
        "leather_black": material("leather_black", (0.015, 0.015, 0.018), rough=0.7),
        "paper": material("paper", (0.5, 0.46, 0.38), rough=0.9),
        "glass": material("glass", (0.3, 0.35, 0.35), metal=0.0, rough=0.05, alpha=0.35),
        "rust": material("rust", (0.12, 0.04, 0.015), metal=0.6, rough=0.7),
        "teal_cap": material("teal_cap", (0.0, 0.12, 0.11), metal=0.8, rough=0.35),
        "puddle": material("puddle", (0.0, 0.0, 0.004), metal=0.9, rough=0.03),
        "moss": glow("moss", (0.35, 0.75, 0.45)),
        "green": glow("green", hexrgb("#9dff4f")),
        "map_ink": glow("map_ink", (0.04, 0.12, 0.13)),
        "grate_glow": glow("grate_glow", (0.02, 0.13, 0.15)),
    }


# ---------------------------------------------------------------- curiosities

def curio_courier_drone(coll, mt, x):
    root = empty("curio_courier_drone", collection=coll)
    p = Part("curio_courier_drone_mesh")
    tilt = M((0, 0.32, 0), (0.25, 0.6, -0.35))
    p.add(box(0.9, 0.28, 0.6, bev=0.06, seg=2), mt["iron"], tilt, smooth=True)
    p.add(sphere(0.2, 10, 6), mt["stone_dark"], tilt @ M((0, -0.05, 0.3), scale=(1, 0.7, 0.6)))
    p.add(sphere(0.07, 8, 6), mt["ember"], tilt @ M((0, -0.04, 0.41)))
    for k, (ax, az, broken) in enumerate(((1, 1, False), (1, -1, True), (-1, 1, False), (-1, -1, True))):
        length = 0.35 if broken else 0.7
        arm = M((ax * 0.45 + ax * length * 0.35, 0, az * 0.3 + az * length * 0.35), (0, math.atan2(ax, az), 0))
        p.add(box(0.08, 0.06, length), mt["iron"], tilt @ arm)
        if not broken:
            hub = tilt @ M((ax * (0.45 + length * 0.7), 0.06, az * (0.3 + length * 0.7)))
            p.add(cyl(0.05, 0.05, 0.08, 8), mt["iron"], hub)
            p.add(box(0.62, 0.012, 0.07), mt["stone_dark"], hub @ M((0, 0.05, 0), (0, 0.4 * k, 0)))
    p.add(box(0.06, 0.04, 0.3), mt["iron"], M((0.9, 0.03, -0.6), (0, 1.2, 0.2)))  # a snapped-off arm in the street
    p.add(box(0.62, 0.012, 0.07), mt["stone_dark"], M((-0.8, 0.02, 0.7), (0, 0.9, 0)))
    pod = cyl(0.17, 0.17, 0.5, 10)
    p.add(pod, x["rust"], M((-0.25, 0.17, -0.65), (math.pi / 2, 0.8, 0)), smooth=True)
    for k in range(3):
        p.add(box(0.18, 0.02, 0.26), x["paper"], M((-0.6 + k * 0.25, 0.012, -0.95 - k * 0.12), (0, 0.5 * k, 0)))  # spilled letters
    p.add(cyl(1.0, 1.0, 0.01, 16), x["puddle"], M((0, 0.006, 0)))
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def curio_bottlecap_shrine(coll, mt, x):
    root = empty("curio_bottlecap_shrine", collection=coll)
    p = Part("curio_bottlecap_shrine_mesh")
    p.add(box(0.9, 0.7, 0.6, bev=0.02), mt["wood"], M((0, 0.35, -0.2)))
    p.add(box(0.7, 0.5, 0.5, bev=0.02), mt["wood"], M((0.1, 0.95, -0.25), (0, 0.2, 0)))
    caps = (mt["bronze"], x["rust"], x["teal_cap"], mt["stone_dark"])
    for k in range(40):
        a = k * 2.399  # golden angle: a spiral of caps on the ground
        r = 0.12 + 0.065 * math.sqrt(k) * 2.2
        p.add(cyl(0.045, 0.045, 0.018, 8), caps[k % 4], M((math.sin(a) * r, 0.01, 0.35 + math.cos(a) * r * 0.8)))
    for k in range(14):
        p.add(cyl(0.045, 0.045, 0.018, 8), caps[(k + 1) % 4], M((-0.35 + (k % 7) * 0.11, 0.42 + (k // 7) * 0.2, 0.11), (math.pi / 2, 0, 0)))
    p.add(cyl(0.05, 0.05, 0.16, 6), mt["plaster"], M((0.1, 1.28, -0.2)))
    p.add(cone(0.035, 0.1, 5), mt["amber"], M((0.1, 1.41, -0.2)))
    p.add(lathe([(0.0, 0.0), (0.07, 0.0), (0.08, 0.15), (0.03, 0.22), (0.025, 0.3), (0.0, 0.3)], 8), x["glass"], M((-0.25, 1.2, -0.3)), smooth=True)
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def curio_drowned_bell_rope(coll, mt, x):
    root = empty("curio_drowned_bell_rope", collection=coll)
    p = Part("curio_drowned_bell_rope_mesh")
    p.add(cyl(1.4, 1.4, 0.01, 20), x["puddle"], M((0, 0.006, 0)))
    for r in (0.35, 0.7, 1.05):
        p.add(torus(r, 0.008, 24, 3), mt["stone_dark"], M((0.1, 0.013, 0.05), (math.pi / 2, 0, 0)))
    # a leaning, broken bell-frame post
    p.add(box(0.22, 4.2, 0.22), mt["wood"], M((-0.9, 2.0, -0.4), (0.0, 0.0, -0.12)))
    p.add(box(1.5, 0.16, 0.16), mt["wood"], M((-0.25, 4.1, -0.4), (0, 0, -0.12)))
    p.add(torus(0.08, 0.02, 8, 3), mt["iron"], M((0.32, 3.95, -0.4)))
    # the rope descends into the water and does not come out
    pts = [(0.3, 3.9, -0.4), (0.26, 2.8, -0.3), (0.18, 1.6, -0.15), (0.12, 0.6, 0.0), (0.1, -0.3, 0.05)]
    p.add(tube(pts, [0.03] * 5, 5), mt["wood"], smooth=True)
    p.add(cyl(0.05, 0.05, 0.28, 6), x["leather_red"], M((0.15, 0.9, -0.05)))  # the bell-pull
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def curio_static_mirror(coll, mt, x):
    root = empty("curio_static_mirror", collection=coll)
    p = Part("curio_static_mirror_frame")
    arch_frame(p, mt["iron"], 1.1, 2.1, 1.5, 0.14, 0.12, M((0, 0.35, 0)), sill=False)
    p.add(box(1.5, 0.12, 0.3), mt["iron"], M((0, 0.3, 0)))
    for s in (-1, 1):
        p.add(box(0.1, 0.35, 0.5), mt["iron"], M((s * 0.55, 0.12, 0)))
        p.add(sphere(0.07, 8, 6), mt["bronze"], M((s * 0.63, 0.36 + 2.25, 0.0)))
    p.add(cone(0.06, 0.35, 4), mt["iron"], M((0, 0.35 + 2.42, 0)))
    p.build(parent=root, collection=coll, uv_tile=None)
    glass = prism(arch_outline(1.1, 2.1, 1.5, 6), 0.02)
    Part("CM_Surface").add(glass, x["mirror"], M((0, 0.35, 0.0))).build(parent=root, collection=coll, uv_tile=None)
    return root


def curio_empty_armour_stand(coll, mt, x):
    root = empty("curio_empty_armour_stand", collection=coll)
    p = Part("curio_empty_armour_stand_mesh")
    W, I = mt["wood"], mt["iron"]
    for k in range(3):
        a = TAU * k / 3
        p.add(box(0.1, 0.08, 0.7), W, M((math.sin(a) * 0.3, 0.04, math.cos(a) * 0.3), (0, a, 0)))
    p.add(cyl(0.05, 0.06, 1.75, 8), W, M((0, 0.9, 0)))
    p.add(box(1.0, 0.1, 0.12), W, M((0, 1.72, 0)))  # shoulders
    p.add(box(0.5, 0.08, 0.1), W, M((0, 1.1, 0)))  # hips
    p.add(sphere(0.13, 10, 6), W, M((0, 1.95, 0)))  # the helm peg, empty
    for s in (-1, 1):
        p.add(cyl(0.02, 0.02, 0.24, 6), I, M((s * 0.48, 1.6, 0.05), (0.4, 0, 0)))  # gauntlet hooks
    drape = plane(0.4, 0.9, 2, 4)
    for v in drape.verts:
        v.co.z += 0.08 * math.sin(v.co.y * 4)
    p.add(drape, mt["cloth_red"], M((0.42, 1.3, 0.06), (0, 0, 0.05)), smooth=True)
    p.add(box(0.28, 0.12, 0.02), mt["bronze"], M((0, 0.55, 0.07)))  # the plaque: FOR THE NEXT ONE
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def curio_choir_grate(coll, mt, x):
    root = empty("curio_choir_grate", collection=coll)
    p = Part("curio_choir_grate_mesh")
    p.add(lathe([(0.75, 0.0), (0.75, 0.04), (0.95, 0.06), (1.05, 0.0)], 20), mt["stone"])
    p.add(cyl(0.74, 0.74, 0.01, 20), x["grate_glow"], M((0, 0.008, 0)))  # light from far below, seen through the bars
    for k in range(-4, 5):
        z = k * 0.15
        half = math.sqrt(max(0.0, 0.74 ** 2 - z * z))
        p.add(box(half * 2, 0.05, 0.04), mt["iron"], M((0, 0.03, z)))
    p.add(torus(0.74, 0.04, 24, 4), mt["iron"], M((0, 0.03, 0), (math.pi / 2, 0, 0)))
    p.build(parent=root, collection=coll, uv_tile=1.0)
    return root


# ---------------------------------------------------------------- items for the home

def item_clock(coll, mt, x):
    root = empty("item_clock", collection=coll)
    p = Part("item_clock_mesh")
    p.add(box(0.34, 0.42, 0.18, bev=0.015), mt["wood"], M((0, 0.21, 0)))
    p.add(prism(arch_outline(0.34, 0.2, 0.0, 6, pointed=False), 0.18), mt["wood"], M((0, 0.42, 0)))
    p.add(cyl(0.12, 0.12, 0.02, 16), mt["bronze"], M((0, 0.43, 0.09), (math.pi / 2, 0, 0)))
    p.add(cyl(0.1, 0.1, 0.022, 16), mt["warm_dim"], M((0, 0.43, 0.095), (math.pi / 2, 0, 0)))
    p.add(box(0.012, 0.08, 0.01), mt["iron"], M((0.02, 0.45, 0.11), (0, 0, -0.5)))
    p.add(box(0.1, 0.16, 0.01), mt["stone_dark"], M((0, 0.15, 0.092)))
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def item_book(coll, mt, x):
    root = empty("item_book", collection=coll)
    p = Part("item_book_mesh")
    y = 0.0
    for k, (cover, w, h) in enumerate(((x["leather_red"], 0.32, 0.06), (x["leather_black"], 0.28, 0.05), (x["leather_teal"], 0.3, 0.07))):
        rot = (0, 0.25 * (k - 1), 0)
        p.add(box(w, h, 0.22, bev=0.008), cover, M((0, y + h / 2, 0), rot))
        p.add(box(w - 0.02, h - 0.012, 0.215), x["paper"], M((0.012, y + h / 2, 0), rot))
        y += h
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def item_vial(coll, mt, x):
    root = empty("item_vial", collection=coll)
    p = Part("item_vial_mesh")
    p.add(lathe([(0.0, 0.0), (0.07, 0.0), (0.085, 0.04), (0.085, 0.16), (0.04, 0.22), (0.03, 0.27), (0.0, 0.27)], 12), x["glass"], smooth=True)
    p.add(lathe([(0.0, 0.01), (0.07, 0.01), (0.075, 0.12), (0.0, 0.12)], 10), x["green"])
    p.add(cyl(0.032, 0.028, 0.06, 8), mt["wood"], M((0, 0.29, 0)))
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def item_plant(coll, mt, x):
    root = empty("item_plant", collection=coll)
    p = Part("item_plant_mesh")
    p.add(lathe([(0.0, 0.0), (0.12, 0.0), (0.16, 0.22), (0.18, 0.24), (0.17, 0.26), (0.0, 0.25)], 12), mt["stone"], smooth=True)
    for k in range(5):
        a = TAU * k / 5
        tip = (math.sin(a) * 0.12, 0.45 + (k % 2) * 0.12, math.cos(a) * 0.12)
        p.add(tube([(0, 0.24, 0), (tip[0] * 0.5, 0.35, tip[2] * 0.5), tip], [0.012, 0.01, 0.006], 4), mt["wood"])
        leaf = ico(0.06, 1)
        p.add(leaf, x["moss"], M(tip, scale=(1, 0.6, 1.4)))
    p.add(ico(0.1, 1), x["moss"], M((0, 0.32, 0), scale=(1.3, 0.5, 1.3)))
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def item_lamp(coll, mt, x):
    root = empty("item_lamp", collection=coll)
    p = Part("item_lamp_mesh")
    I = mt["iron"]
    p.add(lathe([(0.0, 0.0), (0.12, 0.0), (0.1, 0.03), (0.03, 0.06), (0.025, 0.32), (0.0, 0.32)], 10), I, smooth=True)
    for s in (-1, 0, 1):
        tip = (s * 0.16, 0.36 + (0.06 if s == 0 else 0), 0)
        p.add(tube([(0, 0.24, 0), (s * 0.12, 0.26, 0), tip], [0.01, 0.01, 0.01], 4), I)
        p.add(cyl(0.025, 0.025, 0.1, 6), mt["plaster"], M((tip[0], tip[1] + 0.05, 0)))
        p.add(cone(0.02, 0.06, 5), mt["violet"], M((tip[0], tip[1] + 0.13, 0)))
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def item_banner(coll, mt, x):
    root = empty("item_banner", collection=coll)
    p = Part("item_banner_mesh")
    p.add(cyl(0.015, 0.015, 0.9, 6), mt["iron"], M((0, 1.25, 0.03), (0, 0, math.pi / 2)))
    cloth = plane(0.8, 1.3, 2, 6)
    for v in cloth.verts:
        v.co.z += 0.03 * math.sin(v.co.y * 5 + v.co.x * 3)
        if v.co.y < -0.6:
            v.co.y -= 0.12 * (1 - abs(v.co.x) / 0.4)  # a swallowtail point
    p.add(cloth, mt["cloth_red"], M((0, 0.6, 0.03)), smooth=True)
    p.add(torus(0.17, 0.02, 18, 4), mt["bronze"], M((0, 0.75, 0.06)))
    p.add(box(0.03, 0.42, 0.01), mt["bronze"], M((0, 0.75, 0.065), (0, 0, -0.75)))
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def item_bell(coll, mt, x):
    root = empty("item_bell", collection=coll)
    p = Part("item_bell_mesh")
    p.add(lathe([(0.0, 0.2), (0.05, 0.19), (0.08, 0.12), (0.1, 0.03), (0.125, 0.0), (0.0, 0.01)], 14), mt["bronze"], smooth=True)
    p.add(cyl(0.02, 0.025, 0.14, 8), mt["wood"], M((0, 0.27, 0)))
    p.add(sphere(0.03, 8, 6), mt["wood"], M((0, 0.35, 0)))
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def item_furniture(coll, mt, x):
    root = empty("item_furniture", collection=coll)
    p = Part("item_furniture_mesh")
    I = mt["iron"]
    p.add(box(0.5, 0.06, 0.48, bev=0.01), I, M((0, 0.46, 0)))
    p.add(box(0.46, 0.08, 0.44, bev=0.03), mt["cloth_red"], M((0, 0.53, 0)), smooth=True)
    for sx in (-0.22, 0.22):
        for sz in (-0.2, 0.2):
            p.add(box(0.04, 0.46, 0.04), I, M((sx, 0.23, sz)))
    p.add(box(0.5, 0.7, 0.05), I, M((0, 0.86, -0.22)))
    p.add(box(0.4, 0.55, 0.04), mt["cloth_red"], M((0, 0.84, -0.19)), smooth=True)
    p.add(prism(arch_outline(0.5, 0.25, 0.0, 5), 0.05), I, M((0, 1.21, -0.22)))
    p.add(box(0.12, 0.04, 0.01), mt["bronze"], M((0, 1.04, -0.195)))  # OPERATOR 7
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def item_art(coll, mt, x):
    root = empty("item_art", collection=coll)
    p = Part("item_art_mesh")
    p.add(box(0.6, 0.45, 0.02), x["paper"], M((0, 0.3, 0)))
    for k in range(5):
        p.add(box(0.5 - k * 0.07, 0.006, 0.004), x["map_ink"], M((0.02 * k, 0.16 + k * 0.06, 0.013), (0, 0, 0.12 * k)))
    for sx, sy, w, h in ((0, 0.06, 0.68, 0.06), (0, 0.54, 0.68, 0.06), (-0.31, 0.3, 0.06, 0.48), (0.31, 0.3, 0.06, 0.48)):
        p.add(box(w, h, 0.05), mt["bronze"], M((sx, sy, 0.01)))
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def item_relic(coll, mt, x):
    root = empty("item_relic", collection=coll)
    p = Part("item_relic_mesh")
    p.add(box(0.32, 0.18, 0.2, bev=0.01), mt["bronze"], M((0, 0.09, 0)))
    p.add(box(0.28, 0.12, 0.16), x["glass"], M((0, 0.24, 0)))
    p.add(sphere(0.04, 8, 6), mt["amber"], M((0, 0.23, 0)))
    for cx in (-1, 1):
        for cz in (-1, 1):
            p.add(cone(0.02, 0.14, 4), mt["bronze"], M((cx * 0.15, 0.25, cz * 0.09)))
    p.add(prism([(-0.16, 0), (0.16, 0), (0, 0.1)], 0.2), mt["bronze"], M((0, 0.3, 0)))
    p.build(parent=root, collection=coll, uv_tile=None)
    return root


def inscription_stone(coll, mt, x):
    root = empty("inscription_stone", collection=coll)
    p = Part("inscription_stone_mesh")
    p.add(prism(arch_outline(1.1, 1.75, 1.2, 5), 0.25), mt["stone"], M((0, 0.1, 0), (0, 0, 0.04)))
    p.add(box(1.4, 0.2, 0.5, bev=0.04), mt["stone"], M((0, 0.1, 0)))
    p.build(parent=root, collection=coll, uv_tile=1.5)
    return root


def build_all(coll, masonry, masonry_n):
    mt = mats(masonry, masonry_n, None)
    x = _extra()
    roots = {"inscription_stone": inscription_stone(coll, mt, x)}
    for kind in CURIOSITY_KINDS:
        roots[f"curio_{kind}"] = globals()[f"curio_{kind}"](coll, mt, x)
    for kind in ITEM_KINDS:
        roots[f"item_{kind}"] = globals()[f"item_{kind}"](coll, mt, x)
    return roots
