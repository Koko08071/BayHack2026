"""Render 9 GLB instances and all 8 assembly snapshots to material / lighting atlases."""
from pathlib import Path
import numpy as np,struct,subprocess,json
from glb_views import doc,acc,root
out=root.parent/'Wood360'
nodes=[[i] for i in range(9)]+[[4,6],[3,7],[3,7,8],[0,3,7,8],[0,1,3,7,8],[0,1,2,3,7,8],[0,1,2,3,5,7,8],list(range(9))]
names=['back','wheel','dial','front','base','keys','cap','axle1','axle2']+['m'+str(i) for i in range(1,9)]
pairs=[(4,6),(3,7),(10,8),(11,0),(12,1),(13,2),(14,5),(15,9)]
def geometry(i):
    mesh=doc['meshes'][i]
    def track(k):
        return acc(doc['animations'][0]['samplers'][i*2+k]['output'])[-1]
    tr,q=track(0),track(1)
    def rot(p):
        a=2*np.cross(q[:3],p)
        return p+q[3]*a+np.cross(q[:3],a)
    verts=[];faces=[];offset=0
    for p in mesh['primitives']:
        x=rot(acc(p['attributes']['POSITION']))+tr
        normals=rot(acc(p['attributes']['NORMAL']))
        tri=acc(p['indices']).reshape(-1,3)+offset
        verts.append(np.column_stack((x,normals)))
        faces.append(np.column_stack((tri,np.full(len(tri),p['material']))))
        offset+=len(x)
    v,f=np.vstack(verts),np.vstack(faces)
    return struct.pack('<II',len(v),len(f))+v.astype('<f4').tobytes()+f.astype('<u4').tobytes()
def tasks():
    for k,ids in enumerate(nodes):
        for held in (0,1):
            for pitch in (range(5,180,20) if held else range(0,181,10)):
                for yaw in (range(17,360,90) if held else range(0,360,45)):
                    tilt=180-pitch if k in (0,1,2,10,11,13,14) else pitch
                    yield dict(index=k,name=names[k],nodes=ids,held=held,tilt=tilt,yaw=yaw,pitch=pitch)
def render(folder,instances=False):
    rows=list(tasks())
    data=b''.join(geometry(i) for i in range(9))+b''.join(struct.pack('<Iff',sum(1<<i for i in t['nodes']),t['yaw'],t['tilt']) for t in rows)
    args=[str(folder/'render.exe'),str(folder/'poses.raw')]
    if instances:args.append('--instances')
    subprocess.run(args,input=data,check=True)
    (folder/'poses.json').write_text(json.dumps(rows,separators=(',',':')))
    print(len(rows),'views')

if __name__=='__main__':
    import sys
    with_ids='--instances' in sys.argv
    render(root.parent/'WoodOcclusion' if with_ids else out,with_ids)
