import bpy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *; import overlay as OV
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2]); out = sys.argv[-1]
src = [o for o in bpy.data.objects if o.type == 'MESH'][0]
pieces = {o.name.replace('M_Case_LOW001', '') or '.000': o for o in split_loose(src)}
G = lambda *ids: [pieces.pop('.%03d' % i) for i in ids]
groups = {
 'part_south': G(117), 'part_east': G(118), 'part_west': G(114), 'part_north': G(119),
 'part_back': G(113), 'part_start': G(120), 'part_guide': G(115, 116),
 'ls': G(123, 124, 125, 126, 127), 'rs': G(128, 129, 130, 131, 132),
 'lb': G(111), 'rb': G(112), 'lt': G(133, 134), 'rt': G(135, 136), 'dpad': G(121, 122),
}
J = {n: join(objs, n) for n, objs in groups.items()}
body = join(list(pieces.values()), 'body')
for n in ('ls', 'rs'):
    a, b = bbox(J[n]); pivot('part_' + n, V(((a.x+b.x)/2, (a.y+b.y)/2, a.z - 0.08)), J[n], n + '_cap')
for n in ('lt', 'rt'):
    a, b = bbox(J[n]); pivot('part_' + n, V(((a.x+b.x)/2, a.y, b.z)), J[n], 'part_%s_mesh' % n)
for n in ('lb', 'rb'):
    a, b = bbox(J[n]); pivot('part_' + n, V(((a.x+b.x)/2, a.y, (a.z+b.z)/2)), J[n], 'part_%s_mesh' % n)
# d-pad is one moulded cross: glow per direction with overlays on top of it
tree = OV.bvh_of([J['dpad']]); hl = OV.hl_material()
cx, cy, h, L = -0.257, -0.009, 0.042, 0.130
arms = {
 'part_up':    [[cx-h, cy+0.03], [cx, cy+0.005], [cx+h, cy+0.03], [cx+h, cy+L], [cx-h, cy+L]],
 'part_down':  [[cx-h, cy-0.03], [cx-h, cy-L], [cx+h, cy-L], [cx+h, cy-0.03], [cx, cy-0.005]],
 'part_left':  [[cx-0.03, cy+h], [cx-L, cy+h], [cx-L, cy-h], [cx-0.03, cy-h], [cx-0.005, cy]],
 'part_right': [[cx+0.03, cy+h], [cx+0.005, cy], [cx+0.03, cy-h], [cx+L, cy-h], [cx+L, cy+h]],
}
for n, p in arms.items():
    ob, miss = OV.make(n, {'poly': p}, tree, 'z', lift=0.005, step=0.007, mat=hl); print('REPORT', n, 'miss', miss)
J['dpad'].name = 'dpad'
for m in bpy.data.materials:
    if m.name.startswith('xbox_one'): m.name = 'body'
export(out)
print('REPORT objects', sorted(o.name for o in bpy.context.scene.objects))
