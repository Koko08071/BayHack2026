"""Shared depth-buffered GLB surface samples for controller training."""
from pathlib import Path
import json,struct
import numpy as np
root=Path(__file__).resolve().parents[1]
rng=np.random.default_rng(19507)
data=(root/'Workbench/Assembly.glb').read_bytes()
size=struct.unpack_from('<I',data,12)[0];doc=json.loads(data[20:20+size])
def acc(i):
 a=doc['accessors'][i];v=doc['bufferViews'][a['bufferView']]
 n={'VEC3':3,'VEC4':4,'SCALAR':1}[a['type']]
 return np.frombuffer(data,{5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']],a['count']*n,28+size+v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,n)
def cloud(idx):
 tris=[];colors=[]
 for p in doc['meshes'][idx]['primitives']:
  faces=acc(p['indices']).reshape(-1,3)
  tris.append(acc(p['attributes']['POSITION'])[faces])
  colors.extend([[1,2,3,0][p['material']]]*len(faces))
 tri=np.concatenate(tris)
 areas=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)
 ind=rng.choice(len(areas),35000,p=areas/areas.sum())
 xyz=(tri[ind]*rng.dirichlet([1,1,1],len(ind))[:,:,None]).sum(axis=1)
 if idx in (1,2):xyz[:,1:]*=-1 # show the face that carries the orange control
 if idx==7:xyz=xyz[:,[0,2,1]] # long axis across the table
 return xyz,np.array(colors,np.uint8)[ind]
clouds=[cloud(i) for i in range(8)]
def joined():
 out=[]
 for i in (4,6):
  xyz,c=clouds[i]
  v,q=[acc(doc['animations'][0]['samplers'][i*2+k]['output'])[840] for k in (0,1)]
  t=2*np.cross(q[:3],xyz)
  out.append((xyz+q[3]*t+np.cross(q[:3],t)+v,c))
 return tuple(np.concatenate(a) for a in zip(*out))
combo=joined()
def view(points,yaw,pitch):
 xyz,c=points
 a,b=np.deg2rad([yaw,pitch])
 co,si=np.cos(a),np.sin(a)
 X,Y,Z=xyz.T;u=co*X-si*Z;z=si*X+co*Z;v=np.cos(b)*z-np.sin(b)*Y;d=np.cos(b)*Y+np.sin(b)*z
 scale=63/max(np.ptp(u),np.ptp(v))
 ind=np.rint((v-v.min())*scale).astype(int)*66+np.rint((u-u.min())*scale).astype(int)
 depth=np.zeros(66*66,np.int64)
 np.maximum.at(depth,ind,((d-d.min())*1e8).astype(np.int64)*4+c.astype(np.int64))
 return (depth.reshape(66,66)%4).astype(np.uint8)
