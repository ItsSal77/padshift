import bpy, sys, math, mathutils
src, out, press = sys.argv[-3], sys.argv[-2], sys.argv[-1].split(',')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene; O = sc.objects
def glow(n, col=(0.2,0.6,1)):
    o = O[n]
    if o.type == 'EMPTY': o = o.children[0]
    m = o.active_material.copy(); o.active_material = m
    b = m.node_tree.nodes.get('Principled BSDF')
    for l in list(b.inputs['Emission Color'].links): m.node_tree.links.remove(l)
    b.inputs['Emission Color'].default_value = (*col,1); b.inputs['Emission Strength'].default_value = 6
    if b.inputs['Alpha'].default_value < 0.5: b.inputs['Alpha'].default_value = 0.85; b.inputs['Base Color'].default_value = (*col,1)
for n in press:
    if n in O: glow(n, (1,0.1,0.6) if n=='part_lightbar' else (0.2,0.6,1))
O["part_rt"].rotation_mode='XYZ'; O["part_rt"].rotation_euler.x = math.radians(25)
O["part_ls"].rotation_mode='XYZ'; O["part_ls"].rotation_euler = (math.radians(-18), math.radians(18), 0)
sc.render.engine='CYCLES'; sc.cycles.samples=32; sc.render.resolution_x=1200; sc.render.resolution_y=800
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.5,.5,.52,1)
l=bpy.data.lights.new('k','SUN'); l.energy=3; lo=bpy.data.objects.new('k',l); sc.collection.objects.link(lo); lo.rotation_euler=(0.6,0.3,0.4)
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera=cam
for k,d in enumerate([(0,-0.55,1),(0.9,1.3,0.8)]):
    d=mathutils.Vector(d).normalized(); cam.location=d*3.4
    cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
    sc.render.filepath=out+'-%d.png'%k; bpy.ops.render.render(write_still=True)
