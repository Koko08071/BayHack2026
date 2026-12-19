"""Offline GLB surface sampling with a depth buffer. Only features and the forest are saved."""
from pathlib import Path
import sys,json,struct,math
import numpy as np, cv2 as cv
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'Camera/live'))
from views import classes,features,masks
cv.setNumThreads(1);cv.setRNGSeed(42)
from glb_views import clouds,combo,view,rng
def augment(m):
 out=cv.warpAffine(m,cv.getRotationMatrix2D((32,32),rng.uniform(0,360),rng.uniform(.63,1.04))+np.array([[0,0,16],[0,0,16]]),(96,96),flags=cv.INTER_NEAREST)
 palette=np.array([[205,212,217],[122,41,203],[16,167,122],[10,82,235]],float)
 rgb=np.clip(palette*rng.uniform(.6,1.18)+rng.uniform(-13,13,(4,3)),0,255).astype(np.uint8)[out]
 if rng.random()<.3:cv.circle(rgb,(int(rng.integers(12,84)),int(rng.choice([20,76]))),int(rng.integers(4,14)),(135,166,201),-1)
 n=int(rng.integers(28,85))
 return masks(cv.resize(rgb,(n,n),interpolation=cv.INTER_AREA))
X=[];Y=[];T=[];U=[]
for j,ids in enumerate([(0,3),(1,),(2,),(4,),(5,),(6,),(7,),(8,)]):
 for test in (False,True):
  for angle in (range(13,360,45) if test else range(0,360,15)):
   for tilt in ([7,22,37,52,67] if test else range(0,76,8)):
    for part in ids:
     image=view(combo if part==8 else clouds[part],angle,tilt)
     for _ in range(2 if test else 5):
      f=features(augment(image))
      if f is not None:(T if test else X).append(f);(U if test else Y).append(j)
 print(classes[j],len(X),flush=True)
model=cv.ml.RTrees_create();model.setMaxDepth(14);model.setMinSampleCount(4);model.setTermCriteria((cv.TERM_CRITERIA_MAX_ITER,90,0))
model.train(np.float32(X),cv.ml.ROW_SAMPLE,np.int32(Y))
model.save(str(root/'Camera/live/views.xml.gz'))
pred=model.predict(np.float32(T))[1].ravel().astype(int)
matrix=np.zeros((8,8),int);np.add.at(matrix,(U,pred),1)
report=dict(classes=classes,training=len(X),heldout=len(T),accuracy=float(np.mean(pred==U)),confusion=matrix.tolist())
print(report);(root/'Tests/views-report.json').write_text(json.dumps(report,indent=2))
