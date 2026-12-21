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
monolith until you write one. Keep landmarks clear of the processional road
(|x| < 9 between z = -40 and 80) and of each other.

A **curiosity** is a small hidden thing that `look_around` can reveal within
22 m. Give it an `id`, `name`, `x`, `z` and a `description`; with a Blender
model named `curio_<id>` it appears in the world, otherwise it is a faint
floating mote.

`weather` is the list the bells-and-weather plugin cycles through.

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
The output is `client/assets/characters.glb`, `city.glb` and `manifest.json`;
commit them, so nobody needs Blender to run the world.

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
`ITEM_KINDS` in `props.py`; anything else: `build_all` in `architecture.py`),
give it a budget in `BUDGETS` in `build.py`, and rebuild. The build fails if
any asset is over its budget, the whole set is over 260,000 triangles, or a
file is over 6 MB.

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
laptop a visitor has. The current set is about 50,000 triangles and 2.6 MB
(the city draws about 90,000 triangles in its busiest view, with instancing).
Prefer silhouette over detail: a few well-placed pinnacles read better in the
fog than a thousand small bevels. The pip build of `bpy` cannot compress
meshes (no Draco or meshopt); if the files grow large, run them through
`gltfpack` and load `MeshoptDecoder` in `client/assets.js`.
