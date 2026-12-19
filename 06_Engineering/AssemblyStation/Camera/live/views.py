"""Compact view classifier for the foreground object. 1=pink, 2=lime, 3=orange."""
from pathlib import Path
import cv2 as cv,numpy as np
classes=['shell','wheel','dial','base','keys','cap','axle','stick']
model=None
def masks(im):
 hsv=cv.cvtColor(im,cv.COLOR_BGR2HSV)
 out=np.zeros(im.shape[:2],np.uint8)
 for i,(lo,hi) in enumerate([((144,80,50),(178,255,255)),((26,79,42),(85,255,255)),((0,150,82),(19,255,255))],1):
  out[cv.inRange(hsv,lo,hi)>0]=i
 return out
def features(im):
 y,x=np.nonzero(im)
 if len(x)<10:return None
 points=np.column_stack((x,y)).astype('float32')
 (_, _),(w,h),_=cv.minAreaRect(points)
 span=max(w,h,1);area=len(x)
 f=[min(w,h)/span,area/max((w+1)*(h+1),1)]
 cx,cy=x.mean(),y.mean()
 for i in (1,2,3):
  mask=np.uint8(im==i)
  y,x=np.nonzero(mask)
  if len(x)<3:f.extend([0]*10);continue
  cs=cv.findContours(mask,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)[0]
  sizes=sorted([cv.contourArea(c) for c in cs if cv.contourArea(c)>area*.009],reverse=True)
  (_, _),(a,b),_=cv.minAreaRect(np.column_stack((x,y)).astype('float32'))
  r=np.hypot(x-cx,y-cy)/span
  f.extend([len(x)/area,min(a,b)/max(a,b,1),max(a,b)/span,np.hypot(x.mean()-cx,y.mean()-cy)/span,
            len(sizes),(sizes or [0])[0]/area,(sizes+[0,0])[1]/area,r.mean(),r.std(),np.mean(r<.17)])
 return f
def classify(im):
 global model
 f=features(im)
 if f is None:return '',0.
 if model is None:
  file=Path(__file__).with_name('views.xml.gz')
  if not file.is_file():return '',0.
  model=cv.ml.RTrees_load(str(file))
 labels,votes=model.getVotes(np.array([f],'float32'),0)
 j=int(votes.argmax())
 return classes[int(labels[j])],float(votes[j]/max(votes.sum(),1))
def subjects(im):
 mask=masks(im)
 # Group touching colours. Crop by the component, not the enclosing background.
 n,l,stats,_=cv.connectedComponentsWithStats(cv.morphologyEx(np.uint8(mask>0),cv.MORPH_CLOSE,np.ones((5,5),np.uint8)))
 result=[]
 for i,(x,y,w,h,a) in enumerate(stats):
  if i==0 or a<50 or max(w,h)<10 or max(w,h)>320:continue
  roi=np.where(l[y:y+h,x:x+w]==i,mask[y:y+h,x:x+w],0).astype('uint8')
  k,p=classify(roi)
  if not k or p<.67:continue
  if k=='shell' and (w*h<750 or (roi==1).sum()<450):continue
  if k in ('base','wheel','dial','keys','stick') and ((roi==2).sum()<60 or (roi==3).sum()<7):continue
  if k in ('axle','cap') and (max(w,h)>90 or (roi==3).sum()<45):continue
  result.append([k,int(2*x),int(2*y),int(2*w),int(2*h),round(p,3)])
 return result
