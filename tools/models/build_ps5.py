import bpy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *; import overlay as OV
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2]); out = sys.argv[-1]
src = [o for o in bpy.data.objects if o.type == 'MESH'][0]
pieces = split_loose(src)
spots = {   # name: (x, y, radius, min z)
 'part_north': (0.623, 0.423, 0.07, 0.2), 'part_west': (0.476, 0.276, 0.07, 0.2),
 'part_east': (0.770, 0.276, 0.07, 0.2), 'part_south': (0.623, 0.129, 0.07, 0.2),
 'part_up': (-0.620, 0.376, 0.072, 0.2), 'part_left': (-0.723, 0.280, 0.072, 0.2),
 'part_right': (-0.524, 0.274, 0.072, 0.2), 'part_down': (-0.626, 0.177, 0.072, 0.2),
 'part_back': (-0.467, 0.492, 0.05, 0.2), 'part_start': (0.467, 0.492, 0.05, 0.2),
 'part_guide': (0.0, 0.02, 0.085, 0.2), 'part_misc1': (0.0, -0.103, 0.06, 0.18),
 'ls': (-0.318, -0.001, 0.14, 0.15), 'rs': (0.318, -0.001, 0.14, 0.15),
}
G = {k: [] for k in spots}; G.update({'part_touchpad': [], 'lb': [], 'rb': [], 'lt': [], 'rt': []}); body = []
for p in pieces:
    c = centre(p); a, b = bbox(p); s = b - a; hit = None
    for k, (x, y, r, z) in spots.items():
        if (V((c.x - x, c.y - y))).length < r and c.z > z and max(s.x, s.y) < 2.2 * r: hit = k; break
    if not hit and abs(c.x) < 0.45 and 0.35 < c.y < 0.45 and c.z > 0.2 and s.x > 0.7 and s.y < 0.5: hit = 'part_touchpad'
    if not hit and 0.45 < abs(c.x) < 0.8 and c.y > 0.45 and s.z < 0.26 and s.x > 0.2:
        hit = ('lb' if c.x < 0 else 'rb') if c.z > 0.05 else ('lt' if c.x < 0 else 'rt') if c.z < -0.05 else None
    (G[hit] if hit else body).append(p)
for k, v in G.items(): print('REPORT', k, len(v))
J = {k: join(v, k) for k, v in G.items()}
bodyo = join(body, 'body')
for n in ('ls', 'rs'):
    a, b = bbox(J[n]); pivot('part_' + n, V(((a.x+b.x)/2, (a.y+b.y)/2, a.z - 0.08)), J[n], n + '_cap')
for n in ('lt', 'rt'):
    a, b = bbox(J[n]); pivot('part_' + n, V(((a.x+b.x)/2, a.y, b.z)), J[n], 'part_%s_mesh' % n)
for n in ('lb', 'rb'):
    a, b = bbox(J[n]); pivot('part_' + n, V(((a.x+b.x)/2, a.y, (a.z+b.z)/2)), J[n], 'part_%s_mesh' % n)
import math
for n, cx in (('ls', -0.318), ('rs', 0.318)):     # dark well under each stick so tilting never shows the inside
    seg = 40; me = bpy.data.meshes.new(n + '_well')
    me.from_pydata([(cx, -0.001, 0.262)] + [(cx + 0.128*math.cos(2*math.pi*i/seg), -0.001 + 0.128*math.sin(2*math.pi*i/seg), 0.27) for i in range(seg)], [], [(0, i+1, (i+1) % seg + 1) for i in range(seg)])
    dm = bpy.data.materials.get('well') or bpy.data.materials.new('well'); dm.use_nodes = True
    dm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.015, 0.016, 0.02, 1); me.materials.append(dm)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(n + '_well', me))
# light strips beside the touchpad -> one overlay mesh coloured by the app
tree = OV.bvh_of([J['part_touchpad'], bodyo]); hl = OV.hl_material()
l, _ = OV.make('lb_strip', {'poly': [[-0.425, 0.625], [-0.398, 0.625], [-0.356, 0.275], [-0.383, 0.275]]}, tree, 'z', lift=0.004, step=0.006, mat=hl)
r, _ = OV.make('rb_strip', {'poly': [[0.398, 0.625], [0.425, 0.625], [0.383, 0.275], [0.356, 0.275]]}, tree, 'z', lift=0.004, step=0.006, mat=hl)
join([l, r], 'part_lightbar')
for im in bpy.data.images:
    if im.size[0] > 1024: im.scale(1024, 1024)
export(out, 'AUTO')
print('REPORT objects', sorted(o.name for o in bpy.context.scene.objects))
