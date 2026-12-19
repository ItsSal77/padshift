# split .blend meshes into loose parts, colour each, render back view, print island table
import bpy, sys, mathutils, colorsys
bpy.ops.wm.open_mainfile(filepath=sys.argv[-3]); out=sys.argv[-2]; view=sys.argv[-1]
sc=bpy.context.scene
for o in [o for o in sc.objects if o.type=='MESH']:
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
ms=sorted([o for o in sc.objects if o.type=='MESH'],key=lambda o:o.name)
for i,o in enumerate(ms):
    vs=[v.co for v in o.data.vertices]; a=[min(p[k] for p in vs) for k in range(3)]; b=[max(p[k] for p in vs) for k in range(3)]
    print("ISL %-14s n=%4d c=(%6.3f %6.3f %6.3f) s=(%5.3f %5.3f %5.3f)"%(o.name,len(vs),*[(p+q)/2 for p,q in zip(a,b)],*[q-p for p,q in zip(a,b)]))
    m=bpy.data.materials.new('m%d'%i); m.diffuse_color=(*colorsys.hsv_to_rgb((i*0.137)%1,0.8,0.9),1); m.use_nodes=True
    m.node_tree.nodes['Principled BSDF'].inputs[0].default_value=m.diffuse_color
    o.data.materials.clear(); o.data.materials.append(m)
sc.render.engine='CYCLES'; sc.cycles.samples=8; sc.render.resolution_x=1400; sc.render.resolution_y=900
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[1].default_value=2
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera=cam
d=mathutils.Vector(eval(view)).normalized(); cam.location=d*4; cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
sc.render.filepath=out; bpy.ops.render.render(write_still=True)
