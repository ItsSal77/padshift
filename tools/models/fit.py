# For models already in the part contract: decimate heavy meshes, scale to width 2 centred, export.
import bpy, sys, os, mathutils
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import export
src, out, maxtri = sys.argv[-3], sys.argv[-2], int(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
for o in sc.objects: o.animation_data_clear()
bpy.context.view_layer.update()
for o in sc.objects:
    if o.type == 'MESH':
        t = sum(len(p.vertices) - 2 for p in o.data.polygons)
        lim = maxtri if o.name == 'body' else 3000
        if t > lim:
            m = o.modifiers.new('d', 'DECIMATE'); m.ratio = lim / t
            bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='d')
            print('REPORT decimated', o.name, t, '->', sum(len(p.vertices) - 2 for p in o.data.polygons))
mn = mathutils.Vector((1e9,)*3); mx = -mn
for o in sc.objects:
    if o.type == 'MESH':
        for v in o.data.vertices:
            w = o.matrix_world @ v.co; mn = mathutils.Vector(map(min, mn, w)); mx = mathutils.Vector(map(max, mx, w))
s = 2 / (mx.x - mn.x); c = (mn + mx) / 2
root = bpy.data.objects.new('model', None); sc.collection.objects.link(root)
for o in list(sc.objects):
    if o is not root and o.parent is None:
        mw = o.matrix_world.copy(); o.parent = root; o.matrix_world = mw
root.matrix_world = mathutils.Matrix.Scale(s, 4) @ mathutils.Matrix.Translation(-c)
bpy.context.view_layer.update()
for n in ('part_south', 'part_north', 'part_east', 'part_lt', 'part_ls'):
    if n in sc.objects: print('REPORT', n, tuple(round(x, 3) for x in sc.objects[n].matrix_world.translation))
print('REPORT tris', sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in sc.objects if o.type == 'MESH'))
export(out)
