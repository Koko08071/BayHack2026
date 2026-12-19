"""Train a second pass using actual connected components of the occluded GLB scenes.
Visibility annotations supervise targets; neither the detector nor RTrees receives them.
"""
from pathlib import Path
import cv2 as cv
import numpy as np
import sys,json
from zipfile import ZipFile
from collections import Counter
from train_360 import root,poses,wood
from generate_occlusion import out,archive
cv.setNumThreads(1)
base=root.parent/'Wood360'
def supervision(row):
    name=row['category']
    if row['other'] is not None or row['occlusion']>=.58:return 'hidden'
    full=row['fullPixels'];seen=row['visiblePixels']
    # The back and front of the assembled controller are different observations.
    required={'stick':[4,6],'m2':[7],'m3':[7,8],'m4':[0,3],
              'm5':[1],'m6':[1,2],'m7':[5],'m8':[4,5,6]}.get(name,[])
    if any(seen[j]<max(6,.38*full[j]) for j in required):return 'hidden'
    return name

def extract():
    X=[];Y=[];held=[];ids=[];miss=Counter()
    with ZipFile(archive) as z:
        for i,line in enumerate(z.read('labels.jsonl').splitlines()):
            row=json.loads(line)
            test=row['file'].startswith('test/')
            img=cv.imdecode(np.frombuffer(z.read(row['file']),np.uint8),1)
            props=list(wood.components(wood.masks(img)))
            if not props:
                miss[str(test)]+=1
                continue
            # Never isolate training pixels with the synthetic segmentation.
            m=max(props,key=lambda p:cv.countNonZero(p[4]))[4]
            f=wood.descriptor(m)
            if f is None:continue
            info,_=poses.describe(m,f)
            X.append(info);Y.append(poses.KINDS.index(supervision(row)))
            held.append(test);ids.append(i)
            if i%4000==0:print(i,flush=True)
    np.savez_compressed(out/'occlusion.npz',X=np.float32(X),Y=np.int32(Y),held=held,ids=ids)
    print('No proposal',miss,flush=True)
def evaluate(model,x,y):
    before=poses.load().predict(x)[1].ravel().astype(int)
    after=model.predict(x)[1].ravel().astype(int)
    def counts(g):
        return {'n':int(g.sum()),'baseline':int(((before==y)&g).sum()),'new':int(((after==y)&g).sum())}
    return {'all':counts(y>=0),'visible':counts(y!=15),'uncertain':counts(y==15),
            'kinds':{k:counts(y==i) for i,k in enumerate(poses.KINDS)}}
def train():
    cv.setRNGSeed(28761)
    with np.load(base/'features.npz') as d:
        x,y,h=d['X'],d['Y'],d['held']==1
    with np.load(base/'control-features.npz') as d:
        X=[x[~h],d['X']];Y=[y[~h],d['Y']]
    with np.load(out/'occlusion.npz') as d:
        xx,yy,th=d['X'],d['Y'],d['held']
    X.append(xx[~th]);Y.append(yy[~th])
    a,b=np.vstack(X),np.concatenate(Y)
    model=cv.ml.RTrees_create()
    model.setMaxDepth(19);model.setMinSampleCount(3);model.setActiveVarCount(12)
    model.setTermCriteria((cv.TERM_CRITERIA_MAX_ITER,105,0))
    model.train(a,cv.ml.ROW_SAMPLE,b)
    model.save(str(out/'occlusion.xml.gz'))
    report={'training':len(b),'trainingOcc':int((~th).sum()),'occluded':evaluate(model,xx[th],yy[th]),
            'original':evaluate(model,x[h],y[h])}
    (out/'metrics.json').write_text(json.dumps(report,indent=2))
    print(report['training'],report['trainingOcc'])
    for k in ('occluded','original'):print(k,{n:v for n,v in report[k].items() if n!='kinds'})
if __name__=='__main__':
    if '--reuse' not in sys.argv:extract()
    train()
