"""Add a `label_anchor` empty on the front of a blank signpost board (headless Blender).

Blender -b --python tools/blender/sign_anchor.py -- in.glb out.glb [--from 0.55]

The board is every vertex above --from of the height. The anchor sits just in front of the board's
face (glTF +Z), at its centre, scaled to the face's width and height (a 1 x 1 plane parented to it
covers the face). src/render/loader.ts paints the sign's label there.
"""
import argparse
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
p = argparse.ArgumentParser()
p.add_argument('inp')
p.add_argument('out')
p.add_argument('--from', dest='zfrom', type=float, default=0.55)
p.add_argument('--inset', type=float, default=0.85, help='share of the face the label covers')
a = p.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(a.inp))
body = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
vs = [body.matrix_world @ v.co for v in body.data.vertices]
top = max(v.z for v in vs)
board = [v for v in vs if v.z > a.zfrom * top]
lo = Vector((min(v.x for v in board), min(v.y for v in board), min(v.z for v in board)))
hi = Vector((max(v.x for v in board), max(v.y for v in board), max(v.z for v in board)))
# glTF +Z (front) is Blender -Y, so the face is at the board's lowest y.
anchor = bpy.data.objects.new('label_anchor', None)
bpy.context.scene.collection.objects.link(anchor)
anchor.empty_display_type = 'PLAIN_AXES'
anchor.location = ((lo.x + hi.x) / 2, lo.y - 0.004, (lo.z + hi.z) / 2)
anchor.rotation_euler = (1.5707963, 0, 0)  # local +Z (plane normal) points to glTF +Z
anchor.scale = ((hi.x - lo.x) * a.inset, (hi.z - lo.z) * a.inset, 1)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(a.out), export_format='GLB', export_yup=True,
                          export_apply=True, export_animations=False)
print('ANCHOR', [round(x, 3) for x in anchor.location], 'face', round(hi.x - lo.x, 3), round(hi.z - lo.z, 3))
