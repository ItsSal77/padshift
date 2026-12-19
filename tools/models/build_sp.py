import bpy, sys, os, bmesh, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *; import overlay as OV
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2]); out = sys.argv[-1]
body = [o for o in bpy.data.objects if o.type == 'MESH'][0]; body.name = 'body'
t = len(body.data.polygons); m = body.modifiers.new('d', 'DECIMATE'); m.ratio = 70000 / t
bpy.context.view_layer.objects.active = body; bpy.ops.object.modifier_apply(modifier='d')
print('REPORT decimated', t, '->', len(body.data.polygons))
for im in bpy.data.images:
    if im.size[0] > 1024: im.scale(1024, 1024)
tree = OV.bvh_of([body])
def h(x, y):
    hit, *_ = tree.ray_cast(V((x, y, 10)), V((0, 0, -1))); return hit.z if hit else None
# cut the sticks out of the solid AI mesh so they can tilt
for n, (cx, cy) in (('ls', (-0.539, 0.286)), ('rs', (0.236, 0.0165))):
    ring = [h(cx + 0.165*math.cos(a), cy + 0.165*math.sin(a)) for a in [i*math.pi/8 for i in range(16)]]
    zc = sum(z for z in ring if z) / len([z for z in ring if z]) + 0.012
    bm = bmesh.new(); bm.from_mesh(body.data)
    sel = [f for f in bm.faces if (V((f.calc_center_median().x - cx, f.calc_center_median().y - cy)).length < 0.135 and f.calc_center_median().z > zc)]
    print('REPORT', n, 'faces', len(sel), 'cut z', round(zc, 3))
    new = bmesh.new(); vm = {}
    for f in sel:
        vs = []
        for v in f.verts:
            if v.index not in vm: vm[v.index] = new.verts.new(v.co)
            vs.append(vm[v.index])
        nf = new.faces.new(vs)
    uvl = bm.loops.layers.uv.active
    if uvl:
        nuv = new.loops.layers.uv.new('UVMap')
        for f, nf in zip(sel, new.faces):
            for l, nl in zip(f.loops, nf.loops): nl[nuv].uv = l[uvl].uv
    bmesh.ops.delete(bm, geom=sel, context='FACES_ONLY'); bm.to_mesh(body.data); bm.free()
    me = bpy.data.meshes.new(n); new.to_mesh(me); new.free(); me.materials.append(body.data.materials[0])
    ob = bpy.data.objects.new(n, me); bpy.context.scene.collection.objects.link(ob)
    # plug the hole left under the cap with a dark disc so tilting never shows through
    disc = bpy.data.meshes.new(n + '_well'); seg = 32
    disc.from_pydata([(cx, cy, zc - 0.02)] + [(cx + 0.13*math.cos(2*math.pi*i/seg), cy + 0.13*math.sin(2*math.pi*i/seg), zc - 0.004) for i in range(seg)], [], [(0, i+1, (i+1) % seg + 1) for i in range(seg)])
    dm = bpy.data.materials.get('well') or bpy.data.materials.new('well'); dm.use_nodes = True
    dm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.02, 0.02, 0.022, 1); disc.materials.append(dm)
    do = bpy.data.objects.new(n + '_well', disc); bpy.context.scene.collection.objects.link(do)
    a, b = bbox(ob); pivot('part_' + n, V((cx, cy, zc - 0.08)), ob, n + '_cap')
body.data.update()
tree = OV.bvh_of([body]); hl = OV.hl_material(); r = 0.072
top = {
 'part_north': {'circle': [0.506, 0.416, r]}, 'part_west': {'circle': [0.352, 0.286, r]},
 'part_east':  {'circle': [0.669, 0.286, r]}, 'part_south': {'circle': [0.506, 0.152, r]},
 'part_back':  {'circle': [-0.244, 0.432, 0.04]}, 'part_start': {'circle': [0.236, 0.432, 0.04]},
 'part_guide': {'circle': [0.123, 0.286, 0.045]}, 'part_misc1': {'rrect': [-0.19, 0.25, -0.118, 0.322, 0.012]},
}
cx, cy, w = -0.267, 0.0165, 0.046
top.update({
 'part_up':    {'poly': [[cx-w, cy+w], [cx, cy+0.012], [cx+w, cy+w], [cx+w, cy+0.142], [cx-w, cy+0.142]]},
 'part_down':  {'poly': [[cx-w, cy-w], [cx-w, cy-0.138], [cx+w, cy-0.138], [cx+w, cy-w], [cx, cy-0.012]]},
 'part_left':  {'poly': [[cx-w, cy+w], [cx-0.125, cy+w], [cx-0.125, cy-w], [cx-w, cy-w], [cx-0.012, cy]]},
 'part_right': {'poly': [[cx+w, cy+w], [cx+0.012, cy], [cx+w, cy-w], [cx+0.128, cy-w], [cx+0.128, cy+w]]},
})
for n, s in top.items():
    ob, miss = OV.make(n, s, tree, 'z', mat=hl); print('REPORT', n, 'miss', miss)
for n, x0, x1, z0, z1 in (('part_rb', 0.32, 0.75, 0.02, 0.15), ('part_lb', -0.75, -0.32, 0.02, 0.15),
                          ('part_rt', 0.42, 0.68, -0.27, -0.03), ('part_lt', -0.68, -0.42, -0.27, -0.03)):
    ob, miss = OV.make(n, {'rrect': [x0, z0, x1, z1, 0.03]}, tree, 'y', lift=0.012, mat=hl); print('REPORT', n, 'miss', miss)
body.data.materials[0].name = 'body'
export(out)
print('REPORT objects', sorted(o.name for o in bpy.context.scene.objects))
