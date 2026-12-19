import bpy, sys, bmesh, mathutils
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[-1])
for o in bpy.context.scene.objects:
    if o.type!='MESH': continue
    bm=bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
    seen=set(); isl=[]
    for v in bm.verts:
        if v.index in seen: continue
        st=[v]; seen.add(v.index); vs=[]
        while st:
            x=st.pop(); vs.append(x.co.copy())
            for e in x.link_edges:
                y=e.other_vert(x)
                if y.index not in seen: seen.add(y.index); st.append(y)
        mn=[min(p[i] for p in vs) for i in range(3)]; mx=[max(p[i] for p in vs) for i in range(3)]
        isl.append((len(vs),mn,mx))
    a=[min(i[1][k] for i in isl) for k in range(3)]; b=[max(i[2][k] for i in isl) for k in range(3)]
    print("O",o.name,len(bm.faces),"islands",len(isl),"bbox",[round(x,3) for x in a],[round(x,3) for x in b], [m.name for m in o.data.materials])
    for n,mn,mx in sorted(isl,key=lambda t:-t[0])[:40]:
        print("   %5d c=(%6.3f %6.3f %6.3f) size=(%5.3f %5.3f %5.3f)"%(n,*[(p+q)/2 for p,q in zip(mn,mx)],*[q-p for p,q in zip(mn,mx)]))
