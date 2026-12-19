# Xbox Series X|S from the CAD model (STL, every part its own piece), normalised by norm.py ('yup').
# Usage: bl/bin/python -I -u build_xs2.py -- in.blend out.glb
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *; import overlay as OV
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2]); out = sys.argv[-1]
src = [o for o in bpy.data.objects if o.type == 'MESH'][0]
ps = sorted(split_loose(src), key=lambda p: -len(p.data.vertices))
C = {p: centre(p) for p in ps}

def near(x, y, r=0.03, pool=None):
    best = [p for p in (pool or ps) if (V((C[p].x - x, C[p].y - y))).length < r]
    return best
def mat(name, rgb, rough, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    return m
def paint(o, m):
    o.data.materials.clear(); o.data.materials.append(m)

WHITE = mat('robot_white', (0.80, 0.80, 0.79), 0.55)
KEYW = mat('key_white', (0.84, 0.84, 0.83), 0.45)
BLACK = mat('stick_black', (0.018, 0.018, 0.02), 0.62)
DPAD = mat('dpad_black', (0.02, 0.02, 0.022), 0.32, 0.15)
FACE = mat('face_black', (0.012, 0.012, 0.014), 0.18)
ICON = mat('icon_grey', (0.22, 0.22, 0.23), 0.5)
LOGO = mat('logo_black', (0.02, 0.02, 0.02), 0.4)
LETTER = {'south': mat('a_green', (0.10, 0.62, 0.16), 0.35), 'east': mat('b_red', (0.80, 0.06, 0.06), 0.35),
          'west': mat('x_blue', (0.08, 0.36, 0.90), 0.35), 'north': mat('y_yellow', (0.92, 0.70, 0.04), 0.35)}

body = ps[0]; used = {body}
def take(lst, n=1):
    assert len(lst) == n, lst
    for p in lst: used.add(p)
    return lst
# pieces by place (see the top render): sizes tell buttons from their letters
big = lambda p: max(*(bbox(p)[1] - bbox(p)[0])[:2]) > 0.1
small = lambda p: not big(p)
dpad = take([p for p in near(-0.260, -0.048) if big(p)])[0]
ls = take([p for p in near(-0.517, 0.257) if big(p)])[0]
rs = take([p for p in near(0.257, -0.017) if big(p)])[0]
lt = take([p for p in ps if C[p].x < -0.4 and C[p].z < -0.1 and C[p].y > 0.45])[0]
rt = take([p for p in ps if C[p].x > 0.4 and C[p].z < -0.1 and C[p].y > 0.45])[0]
lb = take([p for p in ps if C[p].x < -0.3 and -0.1 < C[p].z < 0.15 and C[p].y > 0.55])[0]
rb = take([p for p in ps if C[p].x > 0.3 and -0.1 < C[p].z < 0.15 and C[p].y > 0.55])[0]
strip = take([p for p in ps if abs(C[p].x) < 0.1 and C[p].y > 0.55])[0]        # top edge between the bumpers
view = take(near(-0.144, 0.279))[0]; menu = take(near(0.144, 0.279))[0]; share = take(near(0.0, 0.167))[0]
FB = {'south': (0.511, 0.144), 'east': (0.635, 0.267), 'west': (0.376, 0.272), 'north': (0.510, 0.408)}
pairs = {}
for n, (x, y) in FB.items():
    here = near(x, y, 0.02)
    pairs[n] = (take([p for p in here if big(p)])[0], take([p for p in here if small(p)])[0])
left = [p for p in ps if p not in used]
keys = {}
for n, (btn, let) in pairs.items():
    # the letter sits inside the clear key on the real thing: keep its top faces and lay them on the key
    import bmesh
    kt = OV.bvh_of([btn]); bm = bmesh.new(); bm.from_mesh(let.data); bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < 0.3], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    for v in bm.verts:
        hit, *_ = kt.ray_cast(V((v.co.x, v.co.y, 10)), V((0, 0, -1)))
        if hit is not None: v.co = hit + V((0, 0, 0.0012))
    bm.to_mesh(let.data); bm.free(); let.data.update()
    paint(btn, FACE); paint(let, LETTER[n])
    keys[n] = join([btn, let], 'part_' + n)
print('REPORT leftover', len(left))
body = join([body, strip] + left, 'body')

# body: lighter mesh, crisp edges, smooth curves
def tidy(o, tris=None):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode='OBJECT')
    if tris and len(o.data.polygons) > tris:
        d = o.modifiers.new('d', 'DECIMATE'); d.ratio = tris / len(o.data.polygons); bpy.ops.object.modifier_apply(modifier='d')
    bpy.ops.object.shade_smooth()
    e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(32); bpy.ops.object.modifier_apply(modifier='e')
for o, t in [(body, 60000), (dpad, 6000), (ls, None), (rs, None), (lt, None), (rt, None), (lb, None), (rb, None),
             (view, None), (menu, None), (share, None)] + [(k, None) for k in keys.values()]:
    tidy(o, t)
paint(body, WHITE); paint(dpad, DPAD); paint(ls, BLACK); paint(rs, BLACK)
for o in (lt, rt, lb, rb): paint(o, WHITE)
for o in (view, menu, share): paint(o, KEYW)

# little icons on View / Menu / Share (drawn on, like the real keys)
def icon(target, name, shapes, z_lift=0.0015):
    tree = OV.bvh_of([target]); obs = []
    for i, s in enumerate(shapes):
        ob, miss = OV.make('%s_%d' % (name, i), s, tree, 'z', lift=z_lift, step=0.003, mat=ICON); obs.append(ob)
    return obs
vx, vy = -0.144, 0.279; mx, my = 0.144, 0.279; sx, sy = 0.0, 0.167
vi = icon(view, 'view', [{'rrect': (vx - 0.017, vy - 0.006, vx + 0.005, vy + 0.016, 0.003)},
                         {'rrect': (vx - 0.005, vy - 0.016, vx + 0.017, vy + 0.006, 0.003)}])
mi = icon(menu, 'menu', [{'rrect': (mx - 0.016, my + d - 0.0025, mx + 0.016, my + d + 0.0025, 0.0024)} for d in (-0.009, 0, 0.009)])
si = icon(share, 'share', [{'poly': [(sx, sy + 0.017), (sx - 0.010, sy + 0.007), (sx - 0.0035, sy + 0.007), (sx - 0.0035, sy - 0.004),
                                     (sx + 0.0035, sy - 0.004), (sx + 0.0035, sy + 0.007), (sx + 0.010, sy + 0.007)]},
                           {'rrect': (sx - 0.016, sy - 0.015, sx + 0.016, sy - 0.0095, 0.002)}])
view = join([view] + vi, 'part_back'); menu = join([menu] + mi, 'part_start'); share = join([share] + si, 'part_misc1')

# Xbox button: part of the shell, so a drawn logo plus a glow skin
tree = OV.bvh_of([body]); hl = OV.hl_material()
gx, gy = 0.0, 0.478
logo, _ = OV.make('guide_logo', {'circle': (gx, gy, 0.036)}, tree, 'z', lift=0.0015, step=0.003, mat=LOGO)
bars = []
for a in (45, -45):
    r = math.radians(a); ca, sa = math.cos(r), math.sin(r); L, W = 0.03, 0.0055
    poly = [(gx + ca * u - sa * v, gy + sa * u + ca * v) for u, v in ((-L, -W), (L, -W), (L, W), (-L, W))]
    b, _ = OV.make('guide_x%d' % a, {'poly': poly}, tree, 'z', lift=0.0028, step=0.003, mat=KEYW); bars.append(b)
join([logo] + bars, 'guide_logo')
OV.make('part_guide', {'circle': (gx, gy, 0.072)}, tree, 'z', lift=0.006, step=0.006, mat=hl)

# D-pad: one piece; four glow skins, one per direction
dt = OV.bvh_of([dpad]); dcx, dcy = -0.260, -0.048
dpad.name = 'dpad'; dpad.data.name = 'dpad'
for n, ang in (('right', 0), ('up', 90), ('left', 180), ('down', 270)):
    r = math.radians(ang); ca, sa = math.cos(r), math.sin(r)
    loc = [(0.03, 0), (0.065, -0.052), (0.168, -0.052), (0.168, 0.052), (0.065, 0.052)]
    poly = [(dcx + ca * u - sa * v, dcy + sa * u + ca * v) for u, v in loc]
    ob, miss = OV.make('part_' + n, {'poly': poly}, dt, 'z', lift=0.005, step=0.006, mat=hl); print('REPORT', n, 'miss', miss)

# moving parts
for n, o in (('ls', ls), ('rs', rs)):
    a, b = bbox(o); pivot('part_' + n, V(((a.x + b.x) / 2, (a.y + b.y) / 2, a.z - 0.08)), o, n + '_cap')
for n, o in (('lt', lt), ('rt', rt)):
    a, b = bbox(o); pivot('part_' + n, V(((a.x + b.x) / 2, a.y, b.z)), o, 'part_%s_mesh' % n)
for n, o in (('lb', lb), ('rb', rb)):
    a, b = bbox(o); pivot('part_' + n, V(((a.x + b.x) / 2, a.y, (a.z + b.z) / 2)), o, 'part_%s_mesh' % n)
# dark well under each stick so tilting never shows the inside
for n, (cx, cy) in (('ls', (-0.517, 0.257)), ('rs', (0.257, -0.017))):
    seg = 48; me = bpy.data.meshes.new(n + '_well'); z = 0.212
    me.from_pydata([(cx, cy, z)] + [(cx + 0.15 * math.cos(2 * math.pi * i / seg), cy + 0.15 * math.sin(2 * math.pi * i / seg), z) for i in range(seg)], [],
                   [(0, i + 1, (i + 1) % seg + 1) for i in range(seg)])
    me.materials.append(BLACK); bpy.context.scene.collection.objects.link(bpy.data.objects.new(n + '_well', me))
export(out, 'AUTO')
print('REPORT tris', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'))
print('REPORT objects', sorted(o.name for o in bpy.context.scene.objects))
