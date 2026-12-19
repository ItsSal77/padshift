import bpy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *; import overlay as OV
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2]); out = sys.argv[-1]
O = bpy.data.objects
body = O['01']; sticks = split_loose(O['02']); l2 = split_loose(O['03'])
body = join([body], 'body')
L = lambda objs, s: [o for o in objs if (centre(o).x < 0) == (s < 0)]
g = [L(sticks, -1), L(sticks, 1), L(l2, -1), L(l2, 1)]
ls = join(g[0], 'ls'); rs = join(g[1], 'rs'); lt = join(g[2], 'lt'); rt = join(g[3], 'rt')
for o, n in ((ls, 'ls'), (rs, 'rs')):
    a, b = bbox(o); pivot('part_' + n, V(((a.x+b.x)/2, (a.y+b.y)/2, a.z - 0.10)), o, n + '_cap')
for o, n in ((lt, 'lt'), (rt, 'rt')):
    a, b = bbox(o); pivot('part_' + n, V(((a.x+b.x)/2, (a.y+b.y)/2, b.z)), o, 'part_%s_mesh' % n)
tree = OV.bvh_of([body]); hl = OV.hl_material()
r = 0.047
top = {
 'part_north': {'circle': [0.588, 0.327, r]}, 'part_west': {'circle': [0.445, 0.187, r]},
 'part_east':  {'circle': [0.731, 0.187, r]}, 'part_south': {'circle': [0.591, 0.044, r]},
 'part_guide': {'circle': [-0.011, 0.080, 0.046]},
 'part_back':  {'rrect': [-0.242, 0.160, -0.1375, 0.223, 0.012]},
 'part_start': {'poly': [[0.124, 0.160], [0.236, 0.191], [0.124, 0.223]]},
 'part_up':    {'poly': [[-0.638, 0.343], [-0.638, 0.253], [-0.590, 0.218], [-0.541, 0.253], [-0.541, 0.343]]},
 'part_down':  {'poly': [[-0.638, 0.028], [-0.541, 0.028], [-0.541, 0.118], [-0.590, 0.152], [-0.638, 0.118]]},
 'part_left':  {'poly': [[-0.748, 0.134], [-0.660, 0.134], [-0.626, 0.183], [-0.660, 0.231], [-0.748, 0.231]]},
 'part_right': {'poly': [[-0.433, 0.134], [-0.433, 0.231], [-0.522, 0.231], [-0.556, 0.183], [-0.522, 0.134]]},
}
for n, s in top.items():
    ob, miss = OV.make(n, s, tree, 'z', mat=hl); print('REPORT', n, 'miss', miss)
# L1 / R1 are moulded into the shoulder block: glow over their back face (shape in X,Z)
for n, x0, x1 in (('part_lb', -0.735, -0.453), ('part_rb', 0.453, 0.735)):
    ob, miss = OV.make(n, {'rrect': [x0, 0.044, x1, 0.220, 0.015]}, tree, 'y', mat=hl); print('REPORT', n, 'miss', miss)
body.data.materials[0].name = 'body'
export(out)
print('REPORT objects', sorted(o.name for o in bpy.context.scene.objects))
