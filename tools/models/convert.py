# Convert a downloaded controller model to Padshift's part contract.
import bpy, sys, json, mathutils
src, out, mapf = sys.argv[-3], sys.argv[-2], sys.argv[-1]
M = json.load(open(mapf))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
meshes = [o for o in sc.objects if o.type == 'MESH']
# bake transforms, unparent
for o in meshes:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(sc.objects):
    if o.type != 'MESH': bpy.data.objects.remove(o)
# normalise: width 2, centred
mn = mathutils.Vector((1e9,)*3); mx = -mn
for o in meshes:
    for v in o.data.vertices:
        mn = mathutils.Vector(map(min, mn, v.co)); mx = mathutils.Vector(map(max, mx, v.co))
s = 2.0 / (mx.x - mn.x); c = (mn + mx) / 2
for o in meshes:
    for v in o.data.vertices: v.co = (v.co - c) * s
    o.data.update()
def bb(o):
    xs = [v.co for v in o.data.vertices]
    return (mathutils.Vector([min(p[i] for p in xs) for i in range(3)]),
            mathutils.Vector([max(p[i] for p in xs) for i in range(3)]))
def pivot(name, at, child, cname):
    e = bpy.data.objects.new(name, None); sc.collection.objects.link(e); e.location = at
    child.name = cname
    for v in child.data.vertices: v.co -= at
    child.data.update(); child.parent = e
by = {o.name: o for o in meshes}
for src_name, role in M["parts"].items():
    o = by[src_name]; a, b = bb(o)
    if role in ("lt", "rt", "lb", "rb"):           # hinge at back-top edge
        pivot("part_" + role, mathutils.Vector(((a.x+b.x)/2, b.y, b.z)), o, "part_%s_mesh" % role)
    elif role in ("ls", "rs"):                      # pivot below the cap
        pivot("part_" + role, mathutils.Vector(((a.x+b.x)/2, (a.y+b.y)/2, a.z - M.get("stick_drop", 0.12))), o, role + "_cap")
    else:
        o.name = "part_" + role
for name, mat in M.get("rename_mats", {}).items():
    if name in bpy.data.materials: bpy.data.materials[name].name = mat
a = mathutils.Vector((1e9,)*3); b = -a
for o in meshes:
    p, q = bb(o); w = o.matrix_world
    a = mathutils.Vector(map(min, a, w @ p)); b = mathutils.Vector(map(max, b, w @ q))
print("REPORT size", tuple(round(x, 3) for x in b - a))
print("REPORT names", sorted(o.name for o in sc.objects if o.name.startswith(("part_", "ls_", "rs_"))))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=88)
