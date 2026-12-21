# Extending Hollowmere

Hollowmere is meant to keep growing. Most additions are data or a plugin; a
new kind of place also wants a builder in the client and, if it should look
its best, a model in Blender.

## Places, curiosities and weather: `content/world.json`

A **landmark** is a place Atrax can walk to, inspect and remember:

```json
{
  "id": "salt_chapel",
  "name": "The Salt Chapel",
  "type": "shrine",
  "x": 40, "z": 60, "radius": 8,
  "color": "#c06bff",
  "description": "What anyone can see.",
  "lore": "What Atrax knows about it.",
  "details": ["Small things noticed only up close, revealed by look_around."]
}
```

`type` picks the client builder (`gate`, `cathedral`, `market`, `pool`,
`antenna`, `shrine`, `well`, `shop`, `home`); an unknown type gets a glowing
monolith until you write one. Keep landmarks off the roads (below) and clear
of each other; `npm test` checks the roads.

A **curiosity** is a small hidden thing that `look_around` can reveal within
22 m. Give it an `id`, `name`, `x`, `z` and a `description`; with a Blender
model named `curio_<id>` it appears in the world, otherwise it is a faint
floating mote.

`weather` is the list the bells-and-weather plugin cycles through.

### Streets: `ground`

The street plan says where the cobbles run, so the ground, the buildings and
the clutter all follow it:

```json
"ground": {
  "roads": [
    { "name": "Lantern Street", "width": 6, "points": [[-4.5, 36], [-74, 36]] }
  ],
  "paved": [
    { "name": "Market square", "shape": "rect", "x": -58, "z": 9, "w": 38, "d": 41 },
    { "name": "Well plaza", "shape": "circle", "x": -14, "z": 22, "r": 7 },
    { "name": "Pool walk", "shape": "ring", "x": 62, "z": 6, "r0": 19.5, "r1": 25 }
  ]
}
```

A road is a polyline of `[x, z]` points with a width in metres; a paved area
is a `rect` (centre and size), a `circle` or a `ring`. Everything else is mud,
moss and grave-dirt. A new landmark usually wants a short road or a yard to
reach it. `client/layout.js` reads the plan for the builders:
`layout.onRoad(x, z, pad)`, `layout.onPaved(x, z)`, `layout.isClear(x, z, r)`
(off the roads, landmarks and curiosities, and not taken), and
`layout.claim(x, z, r)` so two builders don't put things in the same spot.

`lamps` are `[x, z]` street lamps: put them beside a road, never on it (the
tests check both).

## Shops, wares and the home: `content/city.json`

A shop is a landmark (id, name, x, z, radius, color, description, lore,
details) with a keeper (`keeper`, `keeperDescription`, `greetings`,
`farewells`) and `wares`. Shops with z below 36 face +z and those above face
-z, so both rows look onto the high street at z = 36. A ware:

```json
{ "id": "rain_hourglass", "name": "an hourglass of black rain", "category": "clock",
  "price": 25, "description": "Instead of sand, fine black rain falls through the glass." }
```

`category` decides how the thing looks in Atrax's home. The client draws
`art`, `banner`, `bell`, `book`, `clock`, `furniture`, `lamp`, `plant`,
`relic` and `vial`; a test checks every ware uses one of them. A new category
needs an `item_<category>` model (see below) or a case in
`makeItemProp` in `client/scene.js`.

`economy` sets the currency, starting purse and dawn stipend. `home` is Atrax's
house, a landmark of type `home`; `home.spots` are
the places in the house Atrax can set things; their positions are in
`MODEL_SPOTS` (and `PRIMITIVE_SPOTS`) in `client/scene.js`.

## Plugins: `plugins/*.js`

Drop in a file that exports a default function. It is called at startup, in
filename order, with this API:

| | |
|---|---|
| `api.on(event, fn)` | `playerJoin`, `playerLeave`, `speech`, `atraxSpoke`, `atraxArrived`, `worldEvent`, `weather`, `tick` |
| `api.every(ms, fn)` | a timer that is stopped with the server |
| `api.worldEvent({ text, importance, fx, x, z, radius })` | narrate something that happens. Players see it; Atrax remembers it if within `radius` and wakes for importance 5+. `fx`: `bell`, `lightning`, `wisps`, `flicker` |
| `api.addAtraxTool(definition, handler)` | give Atrax a new ability |
| `api.world`, `api.config`, `api.log`, `api.broadcast` | |

```js
// plugins/03-salt-chapel.js
export default function saltChapel(api) {
  const chapel = api.world.landmarks.find((l) => l.id === 'salt_chapel');
  if (!chapel) return;

  api.every(20 * 60_000, () =>
    api.worldEvent({ text: 'Salt hisses down the Chapel walls like slow rain.', importance: 2, fx: 'flicker', x: chapel.x, z: chapel.z, radius: 40 }),
  );

  api.addAtraxTool(
    {
      name: 'taste_the_salt',
      description: 'At the Salt Chapel, taste the salt on the walls. It holds one memory of the drowned.',
      strict: true,
      input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
    },
    () => {
      const a = api.world.atrax;
      if (Math.hypot(a.x - chapel.x, a.z - chapel.z) > chapel.radius + 3) {
        return { content: 'You are not at the Salt Chapel.', isError: true };
      }
      return { content: 'Brine, and under it the taste of a summer that ended a century ago.' };
    },
  );
}
```

Tool definitions follow the Claude tool format; use `strict: true` with a
complete schema (every property required, `additionalProperties: false`).
Handlers are called as `handler(input, ctx)` and return `{ content, isError? }`; they never throw at Atrax: an error is
something it can read and respond to. Tools from plugins join the cached tool
list, so add them at startup, not later.

`plugins/02-whispering-well.js` shows both halves: a place that reacts to
visitors, and a tool that only works there.

## Atrax's own abilities: `server/atrax/tools.js` and `mind.js`

Core tools live in `BASE_TOOLS` in `tools.js` (definitions) and
`Mind.executeTool` in `mind.js` (what they do). Add both, plus a line in the persona's "Acting" section if Atrax
needs to know when the tool is useful. Remember that a tool's result is all
Atrax learns about what happened.

## A new kind of place in the client: `client/scene.js`

Builders are keyed by landmark `type`:

```js
const builders = { gate: buildGate, cathedral: buildCathedral, /* … */ };
```

A builder gets a group already placed at the landmark, the landmark, and
`ctx`: `ctx.model` (a copy of the Blender model named like the type, or
`null`), `ctx.colliders` (`{ x, z, r }` circles in world coordinates that the
camera keeps out of),
`ctx.animated` (per-frame callbacks) and `ctx.lights`. Always build something
when `ctx.model` is `null`: the city must still render without the models.
Make what moves or glows (lights, signs, flicker) in code either way.

## 3D models

The models are built by a script, in Blender, so they can be reviewed,
diffed and rebuilt like code.

```bash
pip install bpy==5.3.1        # Blender 5.3 as a Python module (Python 3.13)
npm run assets                # python3 blender/build.py
npm run assets:preview        # also renders blender/previews/<name>.png
python3 blender/build.py --blend city.blend   # save the scene to open in Blender
```

`blender -b -P blender/build.py -- [options]` works too with a Blender install.
The output is in `client/assets/`: one GLB per group (`characters`, `city`,
`ground`, `buildings`, `clutter`), the baked textures and the sky in `tex/`,
and `manifest.json`, which lists every file with its hash. Commit them, so
nobody needs Blender to run the world. `--no-sky` skips the sky (it takes
about 40 s) and keeps the last one; `--no-bake` skips the texture bakes.

### The sky

`blender/hmkit/sky.py` renders the sky as one 4096×2048 equirectangular
panorama, from a panoramic camera standing in the middle of the city:

- the storm deck: noise projected onto a flat ceiling so the clouds shrink
  toward the horizon, lit from below by the city's neon (teal, magenta, ember
  and bile, in patches);
- the moon (`MOON_DIR`, in three.js axes) with a faint halo and a silver
  lining on the clouds near it, and a few stars where the clouds break;
- 420 dead towers, spires, masts and smokestacks 650 to 1700 m out, with lit
  windows, red beacons and fires, and three colossi behind them, all fading
  into the horizon haze.

Every material is pure emission, so the render has no lights and no noise.
The client uses the image as the background and as the source of
reflections. Two values must match between `sky.py` and `client/main.js`:
`HAZE` (the horizon colour, which is also the fog colour, so far buildings
melt into the sky) and `MOON_DIR` (where the moonlight comes from). Change
them together.

### How the kit works

`blender/hmkit/core.py` has the building blocks. Everything is modelled in
**three.js coordinates** (+y up, +z toward the viewer, metres); the build
converts once to Blender's axes and the glTF exporter converts back.

- Primitives return a bmesh: `box`, `cyl`, `cone`, `sphere`, `ico`, `torus`
  (in the XY plane, like three's), `lathe` (a profile turned around +y),
  `tube` (a swept path), `prism` (an extruded outline), `plane`,
  `arch_outline` (a pointed or round arch).
- `M(pos, rot, scale)` makes a placement matrix.
- `Part(name).add(piece, material, M(...), smooth=False)` collects pieces into
  one mesh; `.build(parent=root)` gives it world-scale box UVs, sharp edges by
  angle, and links it in. One Part is one object and one draw call per material.
- `material(name, color, metal, rough, ...)` makes a glTF-friendly material.
  Name a material `glow_*` (or use `glow(name, rgb)`) and the client draws it
  unlit and un-tonemapped, so the bloom pass makes it shine.
- `masonry_textures()` makes the tiling stone (colour and normal maps) with
  numpy; one tile covers 4 m.

A builder makes a root empty named after the asset and hangs Parts under it:

```python
def curio_salt_font(coll, mt, x):
    root = empty("curio_salt_font", collection=coll)
    p = Part("curio_salt_font_body")
    p.add(cyl(0.6, 0.7, 0.9, 12), mt["stone"], M((0, 0.45, 0)))
    p.add(cyl(0.5, 0.5, 0.02, 12), mt["violet"], M((0, 0.9, 0)))  # glows
    p.build(parent=root, collection=coll, uv_tile=2.0)
    return root
```

Register it (curiosities and items: add the kind to `CURIOSITY_KINDS` or
`ITEM_KINDS` in `props.py`; landmarks and the knight: `build_all` in
`architecture.py` or `characters.py`, with a budget in `BUDGETS` in
`build.py`), and rebuild. The street furniture, the building kit and the
clutter live in their own modules, `ground.py`, `buildings.py` and
`clutter.py`: each has its own `build_all`, `BUDGETS` and `bake_textures`,
and its own GLB. The build fails if any asset is over its budget, the whole
set is over 260,000 triangles, or a file is over 6 MB.

### The city around the landmarks

Three client modules dress the city from the street plan, each with a Blender
module behind it:

- `client/ground.js` (`ground.py`): mud everywhere, cobbled roads, flagstone
  squares and pavements, kerbs, drains, manholes and puddles. The textures are
  real stones modelled in Blender and baked into tiling colour, normal and
  ORM maps (`<set>_albedo`, `_normal`, `_orm`), with a slow dirt-and-wetness
  map (`macro`) over everything so wet patches catch the neon. A paved area
  marked `"kind": "pavement"` runs beside a road and keeps its kerbs; any
  other paved area is a square, and roads lose their kerbs inside it.
- `client/buildings.js` (`buildings.py`): seven building types (narrow,
  tenement, corner, tower, block, highrise, ruin) and three far silhouettes,
  with baked gothic and brutalist facades. The buildings line the roads, fill
  the open ground and ring the city; their windows are lit in the shader
  (about one in five, mostly amber, a few flickering), and each copy can be a
  few storeys taller than the model.
- `client/clutter.js` (`clutter.py`): graveyards with railings, graves, dead
  trees and candles; drums (some burning), crates, rubble, cable and carts
  against the walls; bollards, steam vents and dead grass.

Each places things with `layout.isClear` and takes them with `layout.claim`,
so they never land on a road, a landmark or each other; each is seeded, so
the city is the same on every visit. Each draws every copy of a model in one
draw call (`instanceAsset` in `client/util.js`), and adds no lights. Without
the models (`?noassets`) the ground and buildings fall back to the plain city
and the clutter is left out.

### Conventions the client relies on

- Things stand on y = 0, centred on x = 0, z = 0, front toward +z.
- `market_stall`, `pool_rim` (radius 20, scaled to the pool), `server_rack`
  (1 m tall, scaled) and `tower_crown` (1 m footprint, instanced on towers,
  one material) are scaled by the client; keep their units.
- The knight's nodes are animated by name: `K_Body`, `K_Head`, `K_ArmL`,
  `K_ArmR` (shoulder pivots), `K_Sword` (pivot at the cross-guard, blade down
  -y), `K_Rune`, `K_Visor`, `K_Cape` (top edge at its origin), `K_Tabard`,
  `K_Lantern`. Travellers: `T_Cloak`, `T_Eyes`, `T_Hem`, `T_Lantern`,
  `T_LanternCore`. `test/assets.test.js` checks they are present.
- Where the client adds something live (the shop's window glass and sign, the
  cathedral's rose of static, the well's cable, lamp bulbs, the home's
  hearth-glow and porch light), the model leaves room for it. The comment at
  the top of `architecture.py` lists those positions.

### Budgets, and why

Everything is in view at once at night across a 250 m city, on whatever
laptop a visitor has. The current set is about 61,000 triangles in 3.5 MB of
models, plus 2.8 MB of textures and the sky. With instancing, the busiest view
(above the city) draws about 200,000 triangles in about 480 draw calls; a
street view draws about 150,000 in 300. The tests fail if the textures pass
6 MB.
Prefer silhouette over detail: a few well-placed pinnacles read better in the
fog than a thousand small bevels. The pip build of `bpy` cannot compress
meshes (no Draco or meshopt); if the files grow large, run them through
`gltfpack` and load `MeshoptDecoder` in `client/assets.js`.
