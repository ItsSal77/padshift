import bpy, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=sys.argv[-2])
for o in bpy.context.scene.objects: print('OBJ', o.name, o.type, tuple(round(x,3) for x in o.dimensions), [m.name for m in getattr(o.data,'materials',[])])
for im in bpy.data.images: print('IMG', im.name, im.filepath, im.size[:])
bpy.ops.export_scene.gltf(filepath=sys.argv[-1], export_format='GLB', export_image_format='JPEG')
