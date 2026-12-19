# import, bake transforms, optional axis fix, normalise to width 2 centred (XY), z: base at 0? keep centred. save .blend
import bpy, sys, mathutils, math
src, out, fix = sys.argv[-3], sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
if src.endswith('.obj'): bpy.ops.wm.obj_import(filepath=src)
elif src.lower().endswith('.stl'): bpy.ops.wm.stl_import(filepath=src)
else: bpy.ops.import_scene.gltf(filepath=src)
sc=bpy.context.scene
ms=[o for o in sc.objects if o.type=='MESH']
for o in sc.objects: o.animation_data_clear()
for o in ms:
    mw=o.matrix_world.copy(); o.parent=None; o.matrix_world=mw
for o in list(sc.objects):
    if o.type!='MESH': bpy.data.objects.remove(o)
R={'none':mathutils.Matrix.Identity(3),
   'ps3':mathutils.Matrix(((1,0,0),(0,0,1),(0,-1,0))),
   'rz180':mathutils.Matrix(((-1,0,0),(0,-1,0),(0,0,1))),
   'yup':mathutils.Matrix(((1,0,0),(0,0,-1),(0,1,0)))}[fix]
for o in ms:
    o.data.transform(o.matrix_world); o.matrix_world=mathutils.Matrix.Identity(4)
    o.data.transform(R.to_4x4()); o.data.update()
mn=mathutils.Vector((1e9,)*3); mx=-mn
for o in ms:
    for v in o.data.vertices: mn=mathutils.Vector(map(min,mn,v.co)); mx=mathutils.Vector(map(max,mx,v.co))
s=2/(mx.x-mn.x); c=(mn+mx)/2
for o in ms:
    o.data.transform(mathutils.Matrix.Scale(s,4)@mathutils.Matrix.Translation(-c)); o.data.update()
print("REPORT size",[round((b-a)*s,3) for a,b in zip(mn,mx)])
bpy.ops.wm.save_as_mainfile(filepath=out)
