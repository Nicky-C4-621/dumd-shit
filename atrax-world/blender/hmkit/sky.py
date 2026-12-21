"""Hollowmere's sky: a 360-degree panorama rendered with Cycles.

A storm deck lit from below by the city's neon, a drowned moon, a few stars in
the breaks, and far beyond the walls a ring of dead megastructures with a few
thousand lit windows. The horizon fades into the same haze colour the client
uses for its fog (HAZE_SRGB), so distant buildings melt into the sky.

Everything here is emission (no light transport), so a 4096 x 2048 render takes
seconds and has no noise. The output is an equirectangular JPEG laid out the
way three.js reads one: the centre column looks down +x, and +z (toward the
Ashen Gate) is three-quarters of the way across.
"""
import math

import bpy
import numpy as np
from mathutils import Vector

# The fog colour in client/main.js must match this (sRGB hex).
HAZE_SRGB = "#1b1826"
# Where the moon hangs, as a three.js direction (x, y, z): north-west, low.
MOON_DIR = (-0.55, 0.42, -0.72)


def _lin(hexstr):
    h = int(hexstr.lstrip("#"), 16)
    out = []
    for s in (16, 8, 0):
        c = ((h >> s) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


HAZE = _lin(HAZE_SRGB)


def _three_to_bl(v):
    x, y, z = v
    return Vector((x, -z, y))


class _Nodes:
    """A tiny helper for building node trees by hand without the noise."""

    def __init__(self, tree):
        self.t = tree
        self.n = tree.nodes
        self.l = tree.links

    def node(self, kind, **inputs):
        nd = self.n.new(kind)
        for k, v in inputs.items():
            if k.startswith("_"):
                setattr(nd, k[1:], v)
            else:
                self.link_or_set(nd.inputs[k], v)
        return nd

    def link_or_set(self, sock, v):
        if hasattr(v, "is_output") or hasattr(v, "links"):
            self.l.new(v, sock)
        else:
            sock.default_value = v

    def math(self, op, a, b=0.0, clamp=False):
        nd = self.n.new("ShaderNodeMath")
        nd.operation = op
        nd.use_clamp = clamp
        self.link_or_set(nd.inputs[0], a)
        self.link_or_set(nd.inputs[1], b)
        return nd.outputs[0]

    def vmath(self, op, a, b=None, scale=None):
        nd = self.n.new("ShaderNodeVectorMath")
        nd.operation = op
        self.link_or_set(nd.inputs[0], a)
        if b is not None:
            self.link_or_set(nd.inputs[1], b)
        if scale is not None:
            self.link_or_set(nd.inputs["Scale"], scale)
        return nd.outputs["Vector"] if op not in ("DOT_PRODUCT", "LENGTH", "DISTANCE") else nd.outputs["Value"]

    def mix(self, fac, a, b):
        nd = self.n.new("ShaderNodeMix")
        nd.data_type = "RGBA"
        self.link_or_set(nd.inputs["Factor"], fac)
        self.link_or_set(nd.inputs[6], a)
        self.link_or_set(nd.inputs[7], b)
        return nd.outputs[2]

    def smooth(self, x, lo, hi):
        nd = self.n.new("ShaderNodeMapRange")
        nd.interpolation_type = "SMOOTHSTEP"
        self.link_or_set(nd.inputs["Value"], x)
        nd.inputs["From Min"].default_value = lo
        nd.inputs["From Max"].default_value = hi
        return nd.outputs["Result"]

    def noise(self, vec, scale, detail=6.0, rough=0.55, w=0.0, distortion=0.0, dims="4D"):
        nd = self.n.new("ShaderNodeTexNoise")
        nd.noise_dimensions = dims
        self.link_or_set(nd.inputs["Vector"], vec)
        nd.inputs["Scale"].default_value = scale
        nd.inputs["Detail"].default_value = detail
        nd.inputs["Roughness"].default_value = rough
        nd.inputs["Distortion"].default_value = distortion
        if dims == "4D":
            nd.inputs["W"].default_value = w
        return nd

    def rgb(self, c):
        nd = self.n.new("ShaderNodeRGB")
        nd.outputs[0].default_value = (*c, 1.0)
        return nd.outputs[0]

    def scale_col(self, col, s):
        return self.vmath("SCALE", col, scale=s)


def _world(scene):
    world = bpy.data.worlds.new("hm_sky")
    scene.world = world
    nt = world.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    N = _Nodes(nt)
    out = N.node("ShaderNodeOutputWorld")
    tc = N.node("ShaderNodeTexCoord")
    d = tc.outputs["Generated"]  # the view direction, blender z-up
    sep = N.node("ShaderNodeSeparateXYZ", Vector=d)
    dz = sep.outputs["Z"]

    # --- the storm deck: project onto a plane overhead so clouds converge on the horizon
    zc = N.math("MAXIMUM", dz, 0.035)
    px = N.math("DIVIDE", sep.outputs["X"], zc)
    py = N.math("DIVIDE", sep.outputs["Y"], zc)
    plane = N.node("ShaderNodeCombineXYZ", X=px, Y=py, Z=0.0).outputs[0]
    cover = N.noise(plane, 0.35, detail=3, rough=0.5, w=1.7).outputs["Fac"]  # where the breaks are
    body = N.noise(plane, 1.6, detail=9, rough=0.62, w=4.2, distortion=0.35).outputs["Fac"]
    wisp = N.noise(plane, 5.5, detail=6, rough=0.6, w=9.1).outputs["Fac"]
    dens = N.math("ADD", N.math("MULTIPLY", body, 0.75), N.math("MULTIPLY", wisp, 0.25))
    dens = N.math("ADD", dens, N.math("MULTIPLY", N.math("SUBTRACT", cover, 0.5), 0.55))
    dens = N.smooth(dens, 0.40, 0.63)  # 0 = clear gap, 1 = thick cloud

    # city glow on the cloud base: strongest overhead, coloured by district
    r2 = N.math("ADD", N.math("MULTIPLY", px, px), N.math("MULTIPLY", py, py))
    overhead = N.math("DIVIDE", 1.0, N.math("ADD", 1.0, N.math("MULTIPLY", r2, 0.55)))
    region = N.noise(plane, 0.22, detail=1, rough=0.3, w=7.7).outputs["Fac"]
    region2 = N.noise(plane, 0.31, detail=1, rough=0.3, w=2.3).outputs["Fac"]
    magenta = N.rgb((0.5, 0.04, 0.26))
    teal = N.rgb((0.02, 0.22, 0.26))
    bile = N.rgb((0.16, 0.24, 0.03))
    glow_col = N.mix(N.smooth(region, 0.36, 0.56), teal, magenta)
    glow_col = N.mix(N.math("MULTIPLY", N.smooth(region2, 0.6, 0.75), 0.7), glow_col, bile)
    ember = N.rgb((0.55, 0.12, 0.02))
    region3 = N.noise(plane, 0.27, detail=1, rough=0.3, w=5.1).outputs["Fac"]
    glow_col = N.mix(N.math("MULTIPLY", N.smooth(region3, 0.62, 0.78), 0.8), glow_col, ember)
    lit = N.math("ADD", 0.08, N.math("MULTIPLY", overhead, 0.92))
    base_shade = N.math("ADD", 0.25, N.math("MULTIPLY", body, 0.75))  # lumpy undersides
    cloud = N.scale_col(glow_col, N.math("MULTIPLY", N.math("MULTIPLY", lit, base_shade), 0.16))
    cloud = N.vmath("ADD", cloud, N.rgb(tuple(c * 0.55 for c in HAZE)))

    # --- the moon, mostly drowned
    mdir = _three_to_bl(MOON_DIR).normalized()
    mvec = N.node("ShaderNodeCombineXYZ", X=mdir.x, Y=mdir.y, Z=mdir.z).outputs[0]
    cosang = N.vmath("DOT_PRODUCT", d, mvec)
    r_moon = math.radians(2.1)
    disc = N.smooth(cosang, math.cos(r_moon * 1.04), math.cos(r_moon * 0.96))
    maria = N.noise(d, 90.0, detail=4, rough=0.6, w=3.0).outputs["Fac"]
    moon_col = N.scale_col(N.rgb((0.62, 0.68, 0.85)), N.math("ADD", 0.5, N.math("MULTIPLY", maria, 0.5)))
    halo_tight = N.math("POWER", N.math("MAXIMUM", cosang, 0.0), 900.0)
    halo_wide = N.math("POWER", N.math("MAXIMUM", cosang, 0.0), 30.0)
    halo = N.math("ADD", N.math("MULTIPLY", halo_tight, 0.1), N.math("MULTIPLY", halo_wide, 0.011))
    see_moon = N.math("SUBTRACT", 1.0, N.math("MULTIPLY", dens, 0.86))
    moon_lit = N.math("MULTIPLY", disc, see_moon)
    # silver lining: cloud edges near the moon
    edge = N.math("MULTIPLY", dens, N.math("SUBTRACT", 1.0, dens))
    lining = N.math("MULTIPLY", N.math("MULTIPLY", edge, 4.0), N.math("MULTIPLY", halo_wide, 0.12))

    # --- the sky behind: near-black zenith, a few stars in the breaks
    zenith = N.rgb((0.0012, 0.0014, 0.0032))
    sky = N.mix(N.smooth(dz, 0.0, 0.55), N.rgb(tuple(c * 0.7 for c in HAZE)), zenith)
    vor = N.node("ShaderNodeTexVoronoi", Vector=d, _voronoi_dimensions="3D")
    vor.inputs["Scale"].default_value = 520.0
    star = N.math("MULTIPLY", N.smooth(vor.outputs["Distance"], 0.07, 0.0), N.smooth(N.node("ShaderNodeSeparateColor", Color=vor.outputs["Color"]).outputs[0], 0.82, 1.0))
    star = N.math("MULTIPLY", star, N.math("MULTIPLY", N.smooth(dz, 0.12, 0.4), 0.05))
    sky = N.vmath("ADD", sky, N.scale_col(N.rgb((0.85, 0.9, 1.0)), star))
    sky = N.vmath("ADD", sky, N.scale_col(N.rgb((0.6, 0.66, 0.85)), halo))

    col = N.mix(dens, sky, cloud)
    col = N.vmath("ADD", col, N.scale_col(N.rgb((0.55, 0.6, 0.8)), lining))
    col = N.mix(moon_lit, col, moon_col)

    # --- haze: everything melts into the fog colour at the horizon
    haze_f = N.math("SUBTRACT", 1.0, N.smooth(dz, -0.02, 0.32))
    col = N.mix(haze_f, col, N.rgb(HAZE))
    # below the horizon: haze darkening toward the ground
    below = N.smooth(dz, 0.0, -0.25)
    col = N.mix(below, col, N.rgb(tuple(c * 0.45 for c in HAZE)))

    bg = N.node("ShaderNodeBackground", Color=col, Strength=1.0)
    N.l.new(bg.outputs[0], out.inputs["Surface"])
    return world


def _skyline_material(windows=True, name="hm_skyline", haze_k=0.00055, lit=0.93):
    """Silhouette stone with a few lit windows, melting into haze with distance and height."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    N = _Nodes(nt)
    out = N.node("ShaderNodeOutputMaterial")
    geo = N.node("ShaderNodeNewGeometry")
    pos = geo.outputs["Position"]
    sep = N.node("ShaderNodeSeparateXYZ", Vector=pos)
    # windows: a brick grid in (along-the-wall, up), with random lit cells
    along = N.math("ADD", sep.outputs["X"], sep.outputs["Y"])
    wc = N.node("ShaderNodeCombineXYZ", X=along, Y=sep.outputs["Z"], Z=0.0).outputs[0]
    brick = N.node("ShaderNodeTexBrick", Vector=wc)
    brick.inputs["Scale"].default_value = 1.0
    brick.inputs["Mortar Size"].default_value = 1.1
    brick.inputs["Brick Width"].default_value = 3.2
    brick.inputs["Row Height"].default_value = 4.2
    brick.inputs["Color1"].default_value = (0, 0, 0, 1)
    brick.inputs["Color2"].default_value = (1, 1, 1, 1)
    brick.offset = 0.0
    cell = N.node("ShaderNodeTexWhiteNoise", Vector=N.vmath("FLOOR", N.vmath("DIVIDE", wc, (3.2, 4.2, 1.0))), _noise_dimensions="3D")
    pick = cell.outputs["Value"]
    on = N.math("MULTIPLY", N.math("GREATER_THAN", pick, lit), N.math("SUBTRACT", 1.0, brick.outputs["Fac"]))
    warm = N.rgb((1.0, 0.55, 0.22))
    cyan = N.rgb((0.3, 0.9, 1.0))
    mag = N.rgb((1.0, 0.25, 0.6))
    wcol = N.mix(N.math("GREATER_THAN", pick, 0.985), warm, cyan)
    wcol = N.mix(N.math("LESS_THAN", N.math("FRACT", N.math("MULTIPLY", pick, 37.0)), 0.18), wcol, mag)
    win = N.scale_col(wcol, N.math("MULTIPLY", on, 0.42 if windows else 0.0))
    stone = N.rgb((0.0016, 0.0016, 0.0024))
    body = N.vmath("ADD", stone, win)
    # haze by distance from the camera and by height above the ground
    cam = N.node("ShaderNodeCameraData")
    dist = cam.outputs["View Distance"]
    far = N.math("SUBTRACT", 1.0, N.math("EXPONENT", N.math("MULTIPLY", dist, -haze_k)))
    low = N.math("EXPONENT", N.math("MULTIPLY", N.math("MAXIMUM", sep.outputs["Z"], 0.0), -0.016))
    f = N.math("MINIMUM", N.math("ADD", N.math("MULTIPLY", far, 0.7), N.math("MULTIPLY", low, 0.5)), 0.96)
    col = N.mix(f, body, N.rgb(HAZE))
    em = N.node("ShaderNodeEmission", Color=col, Strength=1.0)
    N.l.new(em.outputs[0], out.inputs["Surface"])
    return m


def _light_material(name, rgb, strength):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*rgb, 1)
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def _skyline(scene, seed=1666):
    """A ring of dead towers, spires, masts and smokestacks far beyond the walls."""
    import bmesh

    rng = np.random.default_rng(seed)
    bm = bmesh.new()
    giants = bmesh.new()
    lights = bmesh.new()
    glow = bmesh.new()

    def box(cx, cy, w, d, z0, h, rot, target=None):
        target = bm if target is None else target
        m = (
            __import__("mathutils").Matrix.Translation((cx, cy, z0 + h / 2))
            @ __import__("mathutils").Matrix.Rotation(rot, 4, "Z")
            @ __import__("mathutils").Matrix.Diagonal((w, d, h, 1))
        )
        bmesh.ops.create_cube(target, size=1.0, matrix=m)

    def cone(target, cx, cy, r, z0, h, segs=4, rot=0.0):
        m = __import__("mathutils").Matrix.Translation((cx, cy, z0 + h / 2)) @ __import__("mathutils").Matrix.Rotation(rot, 4, "Z")
        bmesh.ops.create_cone(target, cap_ends=True, segments=segs, radius1=r, radius2=0.0, depth=h, matrix=m)

    def beacon(target, cx, cy, z, r):
        m = __import__("mathutils").Matrix.Translation((cx, cy, z))
        bmesh.ops.create_icosphere(target, subdivisions=1, radius=r, matrix=m)

    for _ in range(420):
        a = rng.uniform(0, math.tau)
        dist = rng.uniform(650, 1700)
        cx, cy = math.cos(a) * dist, math.sin(a) * dist
        rot = rng.uniform(0, math.pi)
        kind = rng.random()
        w = rng.uniform(25, 80)
        d = rng.uniform(25, 80)
        h = rng.uniform(50, 190) * (1.0 + 0.6 * (dist > 1200))
        if kind < 0.45:  # stepped block
            z = -40.0
            for _step in range(rng.integers(1, 4)):
                box(cx, cy, w, d, z, h, rot)
                z += h
                w *= rng.uniform(0.55, 0.8)
                d *= rng.uniform(0.55, 0.8)
                h *= rng.uniform(0.35, 0.7)
            if rng.random() < 0.4:
                cone(bm, cx, cy, min(w, d) * 0.6, z, h * 1.6, 4, rot)
        elif kind < 0.7:  # gothic spire
            box(cx, cy, w * 0.7, w * 0.7, -40, h, rot)
            cone(bm, cx, cy, w * 0.5, h - 40, h * rng.uniform(0.8, 1.6), 8, rot)
            for s in (-1, 1):
                box(cx + s * w * 0.55, cy, w * 0.25, w * 0.25, -40, h * 0.6, rot)
                cone(bm, cx + s * w * 0.55, cy, w * 0.18, h * 0.6 - 40, h * 0.35, 4, rot)
        elif kind < 0.82:  # mast
            mh = rng.uniform(180, 420)
            box(cx, cy, 5, 5, -40, mh, rot)
            for k in range(3):
                box(cx, cy, 26 - k * 7, 2, -40 + mh * (0.45 + k * 0.17), 2, rot)
            beacon(lights, cx, cy, mh - 38, 3.5)
        elif kind < 0.92:  # smokestack, its mouth still burning
            sh = rng.uniform(120, 260)
            bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=14, radius2=9, depth=sh, matrix=__import__("mathutils").Matrix.Translation((cx, cy, -40 + sh / 2)))
            bmesh.ops.create_cone(glow, cap_ends=True, segments=10, radius1=9.5, radius2=9.5, depth=3, matrix=__import__("mathutils").Matrix.Translation((cx, cy, -40 + sh)))
        else:  # arcology slab
            box(cx, cy, w * 2.2, d * 0.8, -40, h * 1.4, rot)
            box(cx, cy, w * 1.4, d * 0.6, h * 1.4 - 40, h * 0.5, rot)
        if h > 150 and rng.random() < 0.5:
            beacon(lights, cx, cy, -40 + h + 4, 3.0)

    # Three colossi that stand above the city's own towers: the drowned
    # basilica to the north, a broken signal spire to the east, and a vast
    # sunken arcology to the south-west.
    def colossus(angle_deg, dist, scale, spire):
        a = math.radians(angle_deg)
        cx, cy = math.cos(a) * dist, math.sin(a) * dist
        rot = a + math.pi / 2
        G = giants
        box(cx, cy, 300 * scale, 180 * scale, -40, 380 * scale, rot, G)
        box(cx, cy, 170 * scale, 130 * scale, 340 * scale, 260 * scale, rot, G)
        cone(G, cx, cy, 110 * scale, 600 * scale, 220 * scale, 4, rot)
        for s_ in (-1, 1):
            for k, off in enumerate((160, 250)):
                ox = cx + math.cos(rot) * s_ * off * scale
                oy = cy + math.sin(rot) * s_ * off * scale
                th = (780 - k * 220) * scale
                box(ox, oy, 56 * scale, 56 * scale, -40, th, rot, G)
                cone(G, ox, oy, 44 * scale, th - 40, 300 * scale, 8, rot)
                if k == 0:
                    beacon(lights, ox, oy, th + 262 * scale, 6)
        if spire:
            cone(G, cx, cy, 60 * scale, 800 * scale, spire * scale, 8, rot)
            beacon(lights, cx, cy, 800 * scale + spire * scale - 30, 7)

    colossus(90, 2600, 1.5, 700)  # blender +y is three -z: north, behind the cathedral
    colossus(-20, 3000, 1.2, 0)
    colossus(205, 2700, 1.3, 520)

    def to_obj(b, name, mat):
        me = bpy.data.meshes.new(name)
        b.to_mesh(me)
        b.free()
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        scene.collection.objects.link(ob)
        return ob

    to_obj(bm, "skyline", _skyline_material())
    to_obj(giants, "colossi", _skyline_material(name="hm_colossi", haze_k=0.00028, lit=0.985))
    to_obj(lights, "beacons", _light_material("beacon", (1.0, 0.05, 0.04), 2.2))
    to_obj(glow, "stack_fire", _light_material("stack_fire", (1.0, 0.32, 0.06), 1.6))

    # The land under it all, hazed like everything else.
    gb = bmesh.new()
    bmesh.ops.create_grid(gb, x_segments=1, y_segments=1, size=6000, matrix=__import__("mathutils").Matrix.Translation((0, 0, -40)))
    to_obj(gb, "ground", _skyline_material(windows=False, name="hm_skyline_ground"))


def render_sky(path, width=4096, samples=12):
    """Render the panorama to `path` (JPEG). Returns the file path."""
    scene = bpy.data.scenes.new("hm_sky")
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.render.resolution_x = width
    scene.render.resolution_y = width // 2
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 88
    _world(scene)
    _skyline(scene)
    cam_data = bpy.data.cameras.new("hm_sky_cam")
    cam_data.type = "PANO"
    cam_data.panorama_type = "EQUIRECTANGULAR"
    cam_data.clip_end = 10000
    cam = bpy.data.objects.new("hm_sky_cam", cam_data)
    scene.collection.objects.link(cam)
    # Looking down blender +x (three +x), level: that direction lands in the
    # centre column, which is where three.js puts +x too.
    cam.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    cam.location = (0, 0, 22)
    scene.camera = cam
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True, scene=scene.name)
    return path
