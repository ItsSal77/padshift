import bpy, sys, mathutils
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[-1])
for o in bpy.context.scene.objects:
    if o.type!='MESH': continue
    ws=[o.matrix_world@mathutils.Vector(c) for c in o.bound_box]
    mn=[min(w[i] for w in ws) for i in range(3)]; mx=[max(w[i] for w in ws) for i in range(3)]
    print("P %-22s c=(%6.3f %6.3f %6.3f) z=[%6.3f %6.3f] par=%s"%(o.name,*[(a+b)/2 for a,b in zip(mn,mx)],mn[2],mx[2],o.parent.name if o.parent else '-'))
for im in bpy.data.images: print("I",im.name,im.size[:])
