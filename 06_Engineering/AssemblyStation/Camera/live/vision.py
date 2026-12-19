"""Offline hand landmarks + colour/shape recognition for this nine-part kit."""
from pathlib import Path
from collections import deque,Counter
import time,math
import cv2 as cv
import numpy as np
import mediapipe as mp
from views import subjects
from multi import batch_report
import hand_shell, plane_vision, fitted_back, wood
cv.setNumThreads(1)
def read(buf):
 im=cv.imdecode(np.frombuffer(buf,np.uint8),cv.IMREAD_COLOR)
 if im is None:raise ValueError('invalid JPEG')
 return cv.resize(im,(640,360),interpolation=cv.INTER_AREA)
def blobs(mask,area):
 for c in cv.findContours(mask,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)[0]:
  a=cv.contourArea(c)
  if a<area:continue
  (x,y),(w,h),ang=cv.minAreaRect(c)
  if min(w,h)<2:continue
  yield (round(x),round(y),max(w,h),min(w,h),a,c)
def contacts(im,hsv=None):
 # In near-field views a wrist can be outside the field of view. Look for
 # extended skin regions on opposite sides of the visible component.
 if hsv is None:hsv=cv.cvtColor(im,cv.COLOR_BGR2HSV)
 skin=cv.inRange(cv.cvtColor(im,cv.COLOR_BGR2YCrCb),(38,137,67),(250,189,132))
 # Warm light on a white table also passes YCrCb. Exclude low-chroma
 # background from the contact fallback, independently of hand landmarks.
 skin[(hsv[:,:,1]<56)|(hsv[:,:,1]>182)|((hsv[:,:,0]>24)&(hsv[:,:,0]<170))]=0
 _,labels,stats,_=cv.connectedComponentsWithStats(skin)
 skin=(stats[labels,4]>950)&(labels>0)
 theta=np.arange(40)*math.pi/20
 def touching(item):
  name,x,y,w,h=item
  samples=[skin[np.clip((y+h*r*np.sin(theta)).astype(int),0,359),np.clip((x+w*r*np.cos(theta)).astype(int),0,639)] for r in [.57,.70,.84]]
  coverage=np.mean(samples); opposite=np.sum(samples[0]&np.roll(samples[1],20))
  if name=='shell':return coverage>.30
  if name in ('axle','cap'):return .29<coverage<.83 and opposite>=3
  return .38<coverage<.88 and (opposite>=1 or coverage>.48)
 return touching
def locate(im,hsv=None):
 if hsv is None:hsv=cv.cvtColor(im,cv.COLOR_BGR2HSV)
 green=cv.inRange(hsv,(29,95,45),(85,255,255))
 orange=cv.inRange(hsv,(0,186,102),(18,255,255))
 pink=cv.inRange(hsv,(145,96,62),(175,255,255))
 gs=list(blobs(cv.morphologyEx(green,cv.MORPH_CLOSE,np.ones((3,3),np.uint8)),140))
 os=list(blobs(orange,13)); result=[];used=set()
 def put(name,x,y,w,h=None):
  result.append((name,int(x),int(y),round(w),round(h or w)))
 for x,y,w,h,a,c in blobs(pink,740):
  if w>=55 and h>22 and 1.13<w/h<3.8:
   l,t,r,b=cv.boundingRect(c);put('shell',l+r/2,t+b/2,r,b)
 for x,y,w,h,a,c in gs:
  if w<21 or w>150 or w/h>2.1:continue
  near=[(i,p) for i,p in enumerate(os) if math.hypot(p[0]-x,p[1]-y)<w*.49]
  if not near:continue
  nearby=[p for _,p in near if .095*w<p[2]<.45*w and p[2]/p[3]<2]
  i,(u,v,l,s,area,cont)=max(near,key=lambda k:k[1][4])
  bars=[p for _,p in near if .32*w<p[2]<.68*w and .13*w<p[3]<.4*w]
  if len(nearby)>=3 or len(bars)>=2:category='keys'
  elif l/s>1.87 and .38*w<l<1.13*w and s>.09*w:category='wheel'
  elif l<.36*w and math.hypot(u-x,v-y)<w*.21 and a>.39*w*h:category='base'
  elif l/s<1.72 and .45*w<l<1.2*w:
   category='stick' if l/w>.745 else 'dial'
  else:continue
  used.update(i for i,_ in near)
  put(category,x,y,w)
 for i,(x,y,w,h,a,c) in enumerate(os):
  if i in used or any(math.hypot(x-u,y-v)<.58*l for u,v,l,_,_,_ in gs):continue
  if 2.12<w/h<6 and 11<w<45 and 3.1<h<15 and a>.55*w*h:put('axle',x,y,w,w*.58)
  elif 1<=w/h<2.18 and 19<w<73 and h>15 and a>.51*w*h:put('cap',x,y,w)
 return result
class Monitor:
 def __init__(self):
  vision=mp.tasks.vision
  options=vision.HandLandmarkerOptions(base_options=mp.tasks.BaseOptions(model_asset_buffer=Path(__file__).with_name('hand_landmarker.task').read_bytes()),num_hands=2,min_hand_detection_confidence=.33,min_hand_presence_confidence=.33,min_tracking_confidence=.40,running_mode=vision.RunningMode.IMAGE)
  self.model=vision.HandLandmarker.create_from_options(options)
  self.reset()
 def reset(self):
  self.votes=deque(maxlen=5);self.stationary=[];self.frame=0;self.rest={}
 def observe(self,buf,debug=False,kit="19507D"):
  im=read(buf);self.frame+=1
  roi=im[72:288,176:464]
  if kit=='plane':
   ready,parts=plane_vision.detect(roi)
   return dict(ready=True,planeReady=ready,plane=parts,hands=0)
  hsv=cv.cvtColor(im,cv.COLOR_BGR2HSV)
  candidates=locate(im,hsv)
  # Skin-like regions in the central workspace trigger landmarks. Recheck
  # periodically even if the colour gate misses a hand. Never reuse a verdict.
  crop=hsv[72:288:3,176:464:3]
  potential=cv.countNonZero(cv.inRange(crop,(0,54,55),(23,142,253)))>90
  hands=[]
  if potential or self.frame%4==1 or debug:
   mpim=mp.Image(image_format=mp.ImageFormat.SRGB,data=cv.cvtColor(im,cv.COLOR_BGR2RGB))
   hands=self.model.detect(mpim).hand_landmarks
  result={};tips=[];hand_regions=[];touching=contacts(im,hsv) if candidates else None
  for hand in hands:
   pts=np.array([(p.x*640,p.y*360) for p in hand])
   lo,hi=pts.min(axis=0)*2,pts.max(axis=0)*2
   hand_regions.append([int(lo[0]),int(lo[1]),int(hi[0]-lo[0]),int(hi[1]-lo[1])])
   a,b=pts[4],pts[8];mid=(a+b)/2
   tips.append((a.round().tolist(),b.round().tolist()))
   gap=np.linalg.norm(a-b);palm=np.linalg.norm(pts[0]-pts[9])
   if gap>max(108,palm*1.35):continue
   choices=[]
   for item in candidates:
    name,x,y,w,h=item
    d=np.linalg.norm(mid-[x,y])
    if name!='shell' and name!='axle' and any(k=='shell' and abs(x-u)<.49*ww and abs(y-v)<.49*hh for k,u,v,ww,hh in candidates):continue
    if name=='shell':
     if d>max(w,h)*.55+13:continue
    elif d>w*.68+12 or min(np.linalg.norm(a-[x,y]),np.linalg.norm(b-[x,y]))>w*.88+16:continue
    resting=any(k==name and math.hypot(x-u,y-v)<max(4,w*.14) and abs(w-l)<w*.17 for k,u,v,l,_ in self.stationary)
    if resting:continue
    if name in ('axle','cap') and not touching(item):continue
    score=d/(min(65,max(w,h))*.5+12)
    choices.append((score,item))
   if choices:
    _,item=min(choices);result[item[0]]=item
  for item in candidates:
   name,x,y,w,h=item
   if name in result or not touching(item):continue
   if any(k==name and math.hypot(x-u,y-v)<max(5,w*.18) and abs(w-l)<w*.20 for k,u,v,l,_ in self.stationary):continue
   if name!='shell' and any(k=='shell' and abs(x-u)<.55*ww and abs(y-v)<.55*hh for k,u,v,ww,hh in candidates):continue
   result[name]=item
  if not hands and not result:self.stationary=candidates
  else:
   for item in candidates:
    name,x,y,w,h=item
    if name not in result and not touching(item) and all(min(math.dist([x,y],p) for p in pair)>max(35,w*.88) for pair in tips):
     self.stationary=[p for p in self.stationary if p[0]!=name or math.dist(p[1:3],(x,y))>15]
     self.stationary.append(item)
   self.stationary=self.stationary[-24:]
  # Remember unoccluded modules. When a fingertip covers the coloured face,
  # match the first few centimetres of movement to its former location.
  for name,x,y,w,h in candidates:
   if name in ('shell','axle') or touching((name,x,y,w,h)):continue
   if any(k=='shell' and abs(x-u)<ww*.57 and abs(y-v)<hh*.57 for k,u,v,ww,hh in candidates):continue
   if all(math.dist(p,(x,y))>w*.8 for pair in tips for p in pair):
    old=self.rest.get(name)
    count=old[4]+1 if old and math.dist(old[:2],(x,y))<7 else 1
    if not old or count>1 or self.frame-old[3]>4:self.rest[name]=(x,y,w,self.frame,count)
  for name,(x,y,w,seen,count) in list(self.rest.items()):
   if count<3 or not 1<=self.frame-seen<=12:continue
   if any(k==name and math.dist((x,y),(u,v))<w*.17 for k,u,v,_,_ in candidates):continue
   for pair in tips:
    mid=np.mean(pair,axis=0)
    if math.dist(*pair)>w*1.55 or math.dist(mid,(x,y))>w*.88:continue
    if not touching((name,x,y,w,w)):continue
    if any(k not in ('shell',name) and math.dist((x,y),(u,v))<w*.82 for k,u,v,_,_ in result.values()):continue
    if any(k=='shell' and math.dist((x,y),(u,v))<max(ww,hh)*.6 for k,u,v,ww,hh in candidates):continue
    if name not in result:result[name]=(name,round(mid[0]),round(mid[1]),w,w)
  self.votes.append(result)
  if debug:print('tips',tips,'found',candidates,'match',list(result))
  wins=Counter(k for r in self.votes for k in r)
  held=[k for k,n in wins.items() if n>=3 and any(k in r for r in list(self.votes)[-2:])] if hands or result else []
  if 'shell' in held and len(held)>1:held.remove('shell')
  boxes=[]
  for k in held:
   _,x,y,w,h=next(r[k] for r in reversed(self.votes) if k in r)
   boxes.append([k,max(0,2*x-w-9),max(0,2*y-h-9),2*w+18,2*h+18])
  mask=wood.masks(roi)
  has_shell=cv.countNonZero(cv.inRange(mask,1,1))>=400
  pins=wood.pin_view(roi) if has_shell else None
  shell=hand_shell.match(roi) if has_shell and not pins else None
  if shell:
   k,x,y,w,h=shell
   shell=[k,352+2*x,144+2*y,2*w,2*h]
  fitted=[]
  batch=batch_report(im)
  parts=wood.predict(roi,assemblies=fitted,mask=mask,batch=batch)
  back=fitted_back.detect(roi) if has_shell and not pins and cv.countNonZero(cv.inRange(mask,2,2))>=120 else None
  return dict(ready=True,zoneParts=parts,fittedViews=fitted,pinView=pins,shellView=shell,backView=back,
              views=[] if parts else subjects(im),batch=batch,
              inventory=[[k,2*x,2*y,2*w,2*h] for k,x,y,w,h in candidates],
              held=held,hands=max(len(hands),int(bool(result))),boxes=boxes,handRegions=hand_regions)
