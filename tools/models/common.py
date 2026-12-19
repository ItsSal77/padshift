import bpy, mathutils
V = mathutils.Vector
def split_loose(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='LOOSE')
    bpy.ops.object.mode_set(mode='OBJECT')
    return [x for x in bpy.context.selected_objects]
def join(objs, name):
    objs = [o for o in objs if o]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name; return o
def bbox(o):
    vs = [o.matrix_world @ v.co for v in o.data.vertices]
    return V([min(p[i] for p in vs) for i in range(3)]), V([max(p[i] for p in vs) for i in range(3)])
def centre(o):
    a, b = bbox(o); return (a+b)/2
def pivot(name, at, child, cname):
    e = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(e); e.location = at
    child.name = cname; child.data.name = cname
    child.data.transform(mathutils.Matrix.Translation(-at)); child.data.update(); child.parent = e
    return e
def export(path, fmt='JPEG'):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_image_format=fmt, export_jpeg_quality=88, export_animations=False)
