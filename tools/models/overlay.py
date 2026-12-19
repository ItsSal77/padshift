# Helpers: build a thin highlight mesh that hugs the model surface over a 2D shape.
import bpy, bmesh, math, mathutils
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
V = mathutils.Vector

def bvh_of(objs):
    bm = bmesh.new()
    for o in objs:
        t = bmesh.new(); t.from_mesh(o.data); t.transform(o.matrix_world)
        me = bpy.data.meshes.new('tmp'); t.to_mesh(me); bm.from_mesh(me); bpy.data.meshes.remove(me); t.free()
    tree = BVHTree.FromBMesh(bm); bm.free(); return tree

def shape_pts(shape, step):
    if 'circle' in shape:
        cx, cy, r = shape['circle']; n = max(24, int(2*math.pi*r/step))
        return [(cx + r*math.cos(2*math.pi*i/n), cy + r*math.sin(2*math.pi*i/n)) for i in range(n)]
    if 'rrect' in shape:   # x0,y0,x1,y1,radius
        x0, y0, x1, y1, rr = shape['rrect']; pts = []
        for cx, cy, a0 in ((x1-rr, y1-rr, 0), (x0+rr, y1-rr, 90), (x0+rr, y0+rr, 180), (x1-rr, y0+rr, 270)):
            for k in range(7):
                a = math.radians(a0 + 15*k); pts.append((cx + rr*math.cos(a), cy + rr*math.sin(a)))
        return resample(pts, step)
    return resample([tuple(p) for p in shape['poly']], step)

def resample(pts, step):
    out = []
    for i in range(len(pts)):
        a = V(pts[i]); b = V(pts[(i+1) % len(pts)]); n = max(1, int((b-a).length/step))
        out += [tuple(a + (b-a)*(k/n)) for k in range(n)]
    return out

def inside(p, poly):
    x, y = p; c = False; j = len(poly)-1
    for i in range(len(poly)):
        xi, yi = poly[i]; xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj-xi)*(y-yi)/(yj-yi) + xi: c = not c
        j = i
    return c

def make(name, shape, tree, axis='z', lift=0.006, step=0.008, mat=None):
    """axis 'z': shape is in XY, projected down from +Z.  axis 'y': shape in XZ, projected from +Y toward -Y."""
    ring = shape_pts(shape, step)
    xs = [p[0] for p in ring]; ys = [p[1] for p in ring]
    pts = list(ring)
    g = step*1.2; x = min(xs)+g
    while x < max(xs):
        y = min(ys)+g
        while y < max(ys):
            if inside((x, y), ring) and min((V((x, y))-V(q)).length for q in ring) > step*0.7: pts.append((x, y))
            y += g
        x += g
    vc, ec, fc, *_ = delaunay_2d_cdt([V(p) for p in pts], [], [list(range(len(ring)))], 1, 1e-6)
    if axis == 'z': up = V((0, 0, 1)); to3 = lambda u, v, h: V((u, v, h))
    else:           up = V((0, 1, 0)); to3 = lambda u, v, h: V((u, h, v))
    verts = []; miss = 0; bad = set()
    for i, p in enumerate(vc):
        o = to3(p.x, p.y, 10); hit, nrm, *_ = tree.ray_cast(o, -up)
        if hit is None: miss += 1; bad.add(i); hit = to3(p.x, p.y, 0)
        verts.append(hit + up*lift)
    # drop triangles that hit nothing or bridge a cliff (overhangs seen from the side)
    keep = []
    for f in fc:
        if any(i in bad for i in f): continue
        e3 = max((verts[f[k]] - verts[f[(k+1) % 3]]).length for k in range(3))
        e2 = max((vc[f[k]] - vc[f[(k+1) % 3]]).length for k in range(3))
        if e3 > 2.2 * e2 + 1e-6: continue
        keep.append(list(f))
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], keep); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bm.to_mesh(me); bm.free()
    for poly in me.polygons:   # face the viewer
        if poly.normal.dot(up) < 0: poly.flip()
    me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    if mat: me.materials.append(mat)
    return ob, miss

def hl_material():
    m = bpy.data.materials.get('hl') or bpy.data.materials.new('hl'); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (1, 1, 1, 1); b.inputs['Alpha'].default_value = 0.0
    b.inputs['Roughness'].default_value = 0.4
    try: m.surface_render_method = 'BLENDED'
    except Exception: m.blend_method = 'BLEND'
    return m
