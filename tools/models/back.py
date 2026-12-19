import bpy, sys, math
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2]); out=sys.argv[-1]
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=16
sc.render.resolution_x=2000; sc.render.resolution_y=1000
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=1.2
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera=cam
cam.data.type='ORTHO'; cam.data.ortho_scale=2.2; cam.location=(0,5,0); cam.rotation_euler=(math.radians(90),0,math.radians(180))
sc.render.filepath=out; bpy.ops.render.render(write_still=True)
