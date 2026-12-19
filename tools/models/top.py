# orthographic top render of a .blend with grid (0.1 units) for locating painted buttons
import bpy, sys, mathutils
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2]); out=sys.argv[-1]
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=16
sc.render.resolution_x=2000; sc.render.resolution_y=1400
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=1.2
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera=cam
cam.data.type='ORTHO'; cam.data.ortho_scale=2.2; cam.location=(0,0,5); cam.rotation_euler=(0,0,0)
sc.render.filepath=out; bpy.ops.render.render(write_still=True)
