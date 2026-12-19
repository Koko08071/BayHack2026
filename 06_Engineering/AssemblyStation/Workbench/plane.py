"""Build the 15-piece animated GLB and matching guide from the supplied Plane-Steps plan."""
import json, math, struct
from pathlib import Path
import numpy as np

# x across the wings, z towards the viewer. Grid coordinates in 8 mm pitches.
parts={
 "white23":["白色 2×3 板","3021","white",2,3],
 "wing":["浅黄 2×4 板","3020","yellow",4,2],
 "curve":["白色弧面件","15068","white",2,2],
 "corner":["白色 L 形板","2420","white",2,2],
 "slope":["蓝色斜面件","85984","blue",2,1],
 "tail":["粉色 2×4 板","3020","pink",4,2],
 "jumper":["粉色单凸点板","15573","pink",2,1],
 "tile":["蓝色光面板","3069b","blue",1,2]}
plan=[
 ("white23",0,0,2,0,"摆好前机身","凸点朝上，短边朝自己，机头朝下。先平放在台面。"),
 ("white23",0,0,-1,0,"对齐后机身","第二块白板紧贴第一块后方。两块对齐为 2×6，暂不扣合。"),
 ("wing",-2,1,.5,0,"扣住左翼根","右端跨接两块白板的左列，第 3、4 排各扣一颗，向左伸三格。"),
 ("wing",2,1,.5,0,"装上右主翼","左端扣住接缝右列。两翼前后齐平，中线相接。"),
 ("white23",0,1,-2,0,"延长机尾","紧贴机翼后缘，扣在第 5、6 排，尾端悬出一格。"),
 ("curve",0,1,2.5,0,"装上弧形机头","弧面低端朝自己，扣在第 1 排，后半段留空。"),
 ("corner",0,2,.5,0,"跨接两片主翼","第 3 排盖两颗，第 4 排盖左侧一颗。缺角朝右后方。"),
 ("corner",0,2,-.5,2,"补齐座舱底板","第二块转半圈补齐缺角，再扣住第 5 排，组成 2×3 平台。"),
 ("slope",0,3,1,0,"装前排舱窗","蓝色斜面横跨第 3 排，低边朝机头。"),
 ("slope",0,3,0,0,"装后排舱窗","同向紧贴前窗，后方留两颗白色凸点。"),
 ("tail",0,2,-2.5,0,"居中装尾翼","粉板横跨第 6、7 排，左右各伸一格，与主翼平行。"),
 ("jumper",0,3,-2,0,"安放居中板","粉色单凸点板横放在尾翼前排正中，凸点对准中线。"),
 ("tile",0,4,-2.5,0,"盖上蓝色尾片","蓝色光面板纵向放，前端扣住居中凸点，后端悬出。"),
 ("curve",-4,1,.5,-1,"包住左翼尖","缺口罩住左翼末端，低端向外伸一格，底面齐平。"),
 ("curve",4,1,.5,1,"包住右翼尖","反向装右翼尖，轻压并核对左右对称。翼展十格，机长七格。")]
colors=dict(white="f5f6fb",yellow="ffda46",blue="4098e8",pink="f569ae")
root=Path(__file__).resolve().parents[1]/"Source"
steps=[dict(kind=k,x=x,level=l,z=z,turn=t,title=title,action=action) for k,x,l,z,t,title,action in plan]
meta=dict(id="plane",title="黄翼飞机",parts=parts,colors=colors,steps=steps)
(root/'plane.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n',encoding="utf8")
buf=bytearray()
doc=dict(asset=dict(version="2.0",generator="BayHack Plane"),scene=0,scenes=[dict(nodes=list(range(len(plan))))],nodes=[],meshes=[],accessors=[],bufferViews=[],materials=[],extras=meta)
anim=dict(name="Plane assembly",channels=[],samplers=[])
doc["animations"]=[anim]
for c,hexcode in colors.items():
 rgb=[(v/255)**2.2 for v in bytes.fromhex(hexcode)]
 doc['materials'].append(dict(name=c,pbrMetallicRoughness=dict(baseColorFactor=rgb+[1],roughnessFactor=.32,metallicFactor=.03)))
def accessor(values,scale=1):
 a=np.array(values,dtype="<f4")*scale
 view=dict(buffer=0,byteOffset=len(buf),byteLength=a.nbytes)
 buf.extend(a.tobytes())
 doc["bufferViews"].append(view)
 a=a.reshape(len(values),-1)
 doc["accessors"].append(dict(bufferView=len(doc["bufferViews"])-1,componentType=5126,count=len(values),type="VEC3" if a.shape[1]==3 else "SCALAR",min=a.min(0).tolist(),max=a.max(0).tolist()))
 return len(doc["accessors"])-1
def tri(a,b,c):
 normal=np.cross(np.subtract(b,a),np.subtract(c,a))
 normal/=np.linalg.norm(normal)
 vertices.extend([a,b,c]);normals.extend([normal]*3)
def quad(a,b,c,d):
 tri(a,b,c);tri(a,c,d)
def profile(width,zy,dx=0):
 # Cross-section goes along the bottom edge first. z cross y points toward -x.
 left=[(dx-width/2,y,z) for z,y in zy]
 right=[(dx+width/2,y,z) for z,y in zy]
 for i in range(len(zy)):
  j=(i+1)%len(zy)
  quad(left[i],right[i],right[j],left[j])
  if i>0 and j:
   tri(left[0],left[i],left[j]);tri(right[0],right[j],right[i])
def block(w,d,x=0,z=0):
 w-=.025
 profile(w,[(z-d/2+.013,0.),(z+d/2-.013,0.),(z+d/2-.013,.398),(z-d/2+.013,.398)],x)
def stud(x,z):
 def pt(i,r,y):
  a=i*math.pi/14
  return (x+math.cos(a)*r,y,z+math.sin(a)*r)
 for i in range(28):
  for r,h,R,H in [(.3,.398,.3,.595),(.3,.595,.285,.616)]:
   quad(pt(i,r,h),pt(i,R,H),pt(i+1,R,H),pt(i+1,r,h))
  tri((x,.616,z),pt(i+1,.285,.616),pt(i,.285,.616))
for k,(name,no,color,w,d) in parts.items():
 vertices=[];normals=[]
 if k=="curve":
  # Raised rear lip and curved overhang. Two convex pieces around the underside notch.
  arc=[(.99-1.98*i/24,.39+.43*math.sin(i/24*math.pi/2)) for i in range(25)]
  profile(1.976,[(-.99,.25),(.99,.25)]+arc)
  profile(1.976,[(.01,-.398),(.99,-.398),(.99,.25),(.01,.25)])
 elif k=="slope":
  profile(1.976,[(-.486,.0),(.486,.0),(.486,.29),(-.39,.8),(-.486,.8)])
 elif k=="corner":
  block(2,1,0,.5);block(1,1,-.5,-.5)
 else:block(w,d)
 if k=="jumper":stud(0,0)
 elif k not in ("curve","slope","tile"):
  for x in range(w):
   for z in range(d):
    if k!="corner" or (x,z)!=(1,0):stud(x-(w-1)/2,z-(d-1)/2)
 doc["meshes"].append(dict(name=k,primitives=[dict(attributes=dict(POSITION=accessor(vertices,.008),NORMAL=accessor(normals)),material=list(colors).index(color))]))
for i,(k,x,h,z,t,*_) in enumerate(plan):
 a=t*math.pi/4
 p=[x*.008,(h+(i==5))*.0032,z*.008]
 start=i*3
 doc["nodes"].append(dict(name=f"{i+1:02} {parts[k][0]}",mesh=list(parts).index(k),translation=p,rotation=[0,math.sin(a),0,math.cos(a)]))
 for path,times,values,interp in [
  ("translation",[start,start+1,start+2.35,start+3],[[p[0],p[1]+.024,p[2]]]*2+[p,p],"LINEAR"),
  ("scale",([0,start,45] if i else [0,45]),([[0,0,0]] if i else [])+[[1,1,1]]*2,"STEP")]:
  anim["channels"].append(dict(sampler=len(anim["samplers"]),target=dict(node=i,path=path)))
  anim["samplers"].append(dict(input=accessor(times),output=accessor(values),interpolation=interp))
doc["buffers"]=[dict(byteLength=len(buf))]
raw=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode()
raw+=b' '*(-len(raw)%4)
(root/'Plane.glb').write_bytes(struct.pack("<4sIII4s",b'glTF',2,28+len(raw)+len(buf),len(raw),b'JSON')+raw+struct.pack("<I4s",len(buf),b'BIN\0')+buf)
print("Plane.glb",len(buf),len(doc["nodes"]),"pieces")
