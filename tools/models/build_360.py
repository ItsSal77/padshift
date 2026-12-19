import bpy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *; import overlay as OV
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2]); out = sys.argv[-1]
O = {o.name.split('_low')[0].strip(): o for o in bpy.data.objects if o.type == 'MESH'}
print('REPORT names', list(O))
side = lambda objs, s: [o for o in objs if (centre(o).x < 0) == (s < 0)]
# face buttons: cluster loose bits by direction from the cluster centre
fb = split_loose(O['XYAB']); cs = [centre(o) for o in fb]
mid = sum(cs, V((0, 0, 0))) / len(cs); grp = {'north': [], 'south': [], 'east': [], 'west': []}
for o, c in zip(fb, cs):
    d = c - mid
    grp[('east' if d.x > 0 else 'west') if abs(d.x) > abs(d.y) else ('north' if d.y > 0 else 'south')].append(o)
for k, v in grp.items(): print('REPORT', k, len(v)); join(v, 'part_' + k)
bs = split_loose(O['Back Start']); g = [side(bs, -1), side(bs, 1)]
join(g[0], 'part_back'); join(g[1], 'part_start')
join([O['main switch']], 'part_guide')
for nm, a, b in (('Button', 'lb', 'rb'), ('Trigger', 'lt', 'rt')):
    p = split_loose(O[nm]); g = [side(p, -1), side(p, 1)]
    for objs, n in ((g[0], a), (g[1], b)):
        o = join(objs, n); lo, hi = bbox(o)
        pivot('part_' + n, V(((lo.x+hi.x)/2, lo.y if n in ('lt','rt') else hi.y, hi.z)), o, 'part_%s_mesh' % n)
for nm, n in (('Left Stick', 'ls'), ('Right Stick', 'rs')):
    o = join([O[nm]], n); lo, hi = bbox(o); pivot('part_' + n, V(((lo.x+hi.x)/2, (lo.y+hi.y)/2, lo.z - 0.06)), o, n + '_cap')
dp = join([O['arrows']], 'dpad'); lo, hi = bbox(dp); c = (lo + hi) / 2; L = (hi.x - lo.x) / 2 * 0.92; h = L * 0.36
cx, cy = c.x, c.y; print('REPORT dpad', round(cx, 3), round(cy, 3), round(L, 3))
tree = OV.bvh_of([dp]); hl = OV.hl_material()
arms = {
 'part_up':    [[cx-h, cy+h], [cx, cy+0.01], [cx+h, cy+h], [cx+h, cy+L], [cx-h, cy+L]],
 'part_down':  [[cx-h, cy-h], [cx-h, cy-L], [cx+h, cy-L], [cx+h, cy-h], [cx, cy-0.01]],
 'part_left':  [[cx-h, cy+h], [cx-L, cy+h], [cx-L, cy-h], [cx-h, cy-h], [cx-0.01, cy]],
 'part_right': [[cx+h, cy+h], [cx+0.01, cy], [cx+h, cy-h], [cx+L, cy-h], [cx+L, cy+h]],
}
for n, p in arms.items():
    ob, miss = OV.make(n, {'poly': p}, tree, 'z', lift=0.005, step=0.007, mat=hl); print('REPORT', n, 'miss', miss)
join([O['gamepad'], O['Cube']], 'body')
export(out)
print('REPORT objects', sorted(o.name for o in bpy.context.scene.objects))
