"""Hollowmere buildings: placeholder until this module is written (see docs/EXTENDING.md).

Interface used by blender/build.py:
    BUDGETS                    triangle budget per asset this module builds
    build_all(coll, kit)       build the module's models into collection `coll`
                               (exported as client/assets/buildings.glb); returns {name: root}
    bake_textures(tex_dir)     optional: write texture files into tex_dir
                               (client/assets/tex), returns {name: path}
"""
BUDGETS = {}


def build_all(coll, kit):
    return {}


def bake_textures(tex_dir):
    return {}
