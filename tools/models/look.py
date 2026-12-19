import bpy, sys, math, mathutils
src, out = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
if src.endswith('.obj'): bpy.ops.wm.obj_import(filepath=src)
else: bpy.ops.import_scene.gltf(filepath=src)
ms=[o for o in bpy.context.scene.objects if o.type=='MESH']
print("REPORT objects", len(ms), "tris", sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in ms))
for o in ms[:60]: print("  ", o.name, len(o.data.polygons), [m.name for m in o.data.materials][:3])
import bmesh
mn=mathutils.Vector((1e9,)*3); mx=-mn
for o in ms:
    for c in o.bound_box:
        w=o.matrix_world@mathutils.Vector(c); mn=mathutils.Vector(map(min,mn,w)); mx=mathutils.Vector(map(max,mx,w))
print("REPORT bbox", tuple(round(v,3) for v in mx-mn))
cen=(mn+mx)/2; r=(mx-mn).length
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.cycles.device='CPU'
sc.render.resolution_x=900; sc.render.resolution_y=600
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.35,.37,1)
for i,(d,e) in enumerate([((1,-1,2),3),((-2,1,1),1.5)]):
    l=bpy.data.lights.new('l%d'%i,'SUN'); l.energy=e; lo=bpy.data.objects.new('l%d'%i,l); sc.collection.objects.link(lo)
    lo.rotation_euler=mathutils.Vector(d).to_track_quat('Z','Y').to_euler()
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera=cam
for k,dirv in enumerate([(0,-0.35,1),(0.6,-1,0.7)]):
    # guess up axis: largest-two dims form face plane; assume Z up for obj import, Y->Z after gltf import (Blender converts)
    d=mathutils.Vector(dirv).normalized(); cam.location=cen+d*r*1.4
    cam.rotation_euler=(cen-cam.location).to_track_quat('-Z','Y').to_euler()
    sc.render.filepath=out+'-%d.png'%k; bpy.ops.render.render(write_still=True)
