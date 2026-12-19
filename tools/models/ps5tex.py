# import assimp glb, hook up the PS5 textures by material name, save blend normalised
import bpy, sys, os, mathutils
src, texdir, out = sys.argv[-3], sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
for o in sc.objects: o.animation_data_clear()
for m in bpy.data.materials:
    key = m.name.split('.')[0].split('_')[0]
    if not os.path.exists(os.path.join(texdir, key + '_albedo.jpg')): print('REPORT no tex for', m.name); continue
    m.use_nodes = True; nt = m.node_tree; b = nt.nodes.get('Principled BSDF')
    def tex(kind, colour=True):
        p = os.path.join(texdir, '%s_%s.%s' % (key, kind, 'png' if kind == 'normal' else 'jpg'))
        if not os.path.exists(p): return None
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(p)
        if not colour: n.image.colorspace_settings.name = 'Non-Color'
        return n
    t = tex('albedo'); nt.links.new(t.outputs[0], b.inputs['Base Color'])
    t = tex('roughness', False); t and nt.links.new(t.outputs[0], b.inputs['Roughness'])
    t = tex('metallic', False); t and nt.links.new(t.outputs[0], b.inputs['Metallic'])
    t = tex('normal', False)
    if t:
        nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
    t = tex('emissive')
    if t: nt.links.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1
    t = tex('opacity', False)
    if t:
        nt.links.new(t.outputs[0], b.inputs['Alpha'])
        try: m.surface_render_method = 'BLENDED'
        except Exception: pass
    print('REPORT textured', m.name)
for o in sc.objects:
    if o.type == 'MESH': print('REPORT obj', o.name, len(o.data.polygons), [x.name for x in o.data.materials], tuple(round(v, 3) for v in o.dimensions))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='JPEG', export_animations=False)
