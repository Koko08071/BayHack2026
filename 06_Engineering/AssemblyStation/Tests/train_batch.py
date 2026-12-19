"""Train the intake proposal classifier. Pass the folder containing the original
clipboard PNGs as the first argument. No screenshots are copied into the app.
"""
from pathlib import Path
from collections import Counter
import sys,json,time,math
import cv2 as cv
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'Camera/live'))
import multi
cv.setNumThreads(1)
IDS="""a77e0aea-0a22-451b-9aea-6efa3649881b
4b20643b-b9d1-4be8-901b-5b9ae80006f5
4d5054fa-38e1-4e0b-b674-9c9d84cbb5f0
937fa8a5-b6bf-40fc-8ed1-9bad11e42e29
f8f1b4e2-6f90-45e7-aca7-e51cb7cac89c
d12cd8b9-785b-472d-b638-b1141a0586f4
364513d6-bb5a-41e0-ab54-701806c48317
e73132ba-c052-44f7-966a-06d8506d8dc1""".split()
# Annotations are source-pixel instance centres, in the order of LABELS.
# Image seven is an occlusion stress case, not a labelled training example.
LABELS='cap axle axle base keys wheel dial shell shell'.split()
POINTS=[
 [(218,194),(441,179),(659,184),(211,362),(420,358),(664,361),(201,566),(535,594),(907,363)],
 [(350,134),(445,111),(709,175),(323,246),(458,221),(595,299),(212,333),(382,555),(690,469)],
 [(195,297),(490,113),(515,132),(300,200),(460,223),(632,340),(361,348),(340,517),(780,345)],
 [(398,368),(588,103),(703,78),(458,118),(620,236),(677,359),(507,312),(585,561),(812,407)],
 [(175,403),(366,145),(482,121),(237,156),(392,265),(437,378),(284,353),(324,648),(531,523)],
 [(439,222),(121,355),(530,260),(247,451),(331,376),(601,609),(695,506),(495,456),(703,239)],
 [],
 [(0,0)]*4+[(670,225),(0,0),(747,369),(431,444),(0,0)]
]
TRAIN=(0,1,2,3,5,7)
def load(folder,i):
    src=cv.imdecode(np.fromfile(folder/('codex-clipboard-'+IDS[i]+'.png'),np.uint8),1)
    # Normalize to the capture resolution and centre the cropped subject.
    im=cv.resize(src,None,fx=.275,fy=.275,interpolation=cv.INTER_AREA)
    h,w=im.shape[:2]
    x,y=(336-w)//2,(264-h)//2
    canvas=np.full((264,336,3),(169,183,190),np.uint8)
    canvas[y:y+h,x:x+w]=im
    pts=np.float32(POINTS[i])*.275+[x,y] if POINTS[i] else []
    if i==7:pts[[0,1,2,3,5,8]]=-10000
    return canvas,pts

def augment(im,pts,rng):
    scale=rng.uniform(.75,1.19)
    m=cv.getRotationMatrix2D((168,132),rng.uniform(0,360),scale)
    m[:,2]+=[24,60]
    m[1,0]+=rng.normal(0,.026)
    img=cv.warpAffine(im,m,(384,384),borderValue=(169,183,190))
    img=cv.convertScaleAbs(img,alpha=rng.uniform(.76,1.15),beta=rng.uniform(-10,10))
    if rng.random()<.5:img=cv.GaussianBlur(img,(3,3),rng.uniform(.3,.92))
    quality=int(rng.integers(60,96))
    if rng.random()<.8:
        img=cv.imdecode(cv.imencode('.jpg',img,[cv.IMWRITE_JPEG_QUALITY,quality])[1],1)
    return img,pts@m[:,:2].T+m[:,2],scale

def label(candidate,pts,scale):
    source,(x,y,w,h),_,_=candidate
    ds=np.linalg.norm(pts-[x+w/2,y+h/2],axis=1)/scale
    j=int(ds.argmin())
    if source=='orange' and max(ds[1],ds[2])<8:return 'twin'
    if source=='pink':
        return 'shell' if j in (7,8) and ds[j]<10 else 'other'
    if source=='green':
        return LABELS[j] if j in (3,4,5,6) and ds[j]<9 else 'other'
    return LABELS[j] if j in (0,1,2) and ds[j]<6 else 'other'

def fit(folder,cycles=110):
    cv.setRNGSeed(193)
    rng=np.random.default_rng(193)
    samples=[];ys=[]
    for i in TRAIN:
        im,pts=load(folder,i)
        for _ in range(cycles):
            frame,centers,scale=augment(im,pts,rng)
            for p in multi.proposals(frame):
                kind=label(p,centers,scale)
                for _ in range(4 if kind=='twin' else 1):
                    samples.append(p[2])
                    ys.append(multi.CLASSES.index(kind))
        print('source',i+1,'total proposals',len(samples),flush=True)
    # Add distractors with no kit parts (orange strips, tiny flecks, warm patches).
    for _ in range(cycles*2):
        im=np.full((110,130,3),178,np.uint8)
        cv.rectangle(im,(12,12),(int(rng.integers(49,78)),int(rng.integers(16,24))),(33,97,202),-1)
        cv.circle(im,(24,61),int(rng.integers(6,10)),(28,83,194),-1)
        cv.ellipse(im,(91,72),(31,17),22,0,360,(55,95,179),-1)
        for p in multi.proposals(im):
            samples.append(p[2]);ys.append(0)
    forest=cv.ml.RTrees_create()
    forest.setMaxDepth(15);forest.setMinSampleCount(3);forest.setActiveVarCount(12)
    forest.setTermCriteria((cv.TERM_CRITERIA_MAX_ITER,96,0))
    assert forest.train(np.float32(samples),cv.ml.ROW_SAMPLE,np.int32(ys))
    return forest,dict(Counter(multi.CLASSES[y] for y in ys))

def evaluate(folder,model):
    results=[]
    for i in range(len(IDS)):
        im,pts=load(folder,i)
        boxes=multi.detect(im,model)
        matches=set()
        for k,x,y,w,h,conf in boxes:
            candidates=[(math.hypot(u-x-w/2,v-y-h/2),j) for j,(u,v) in enumerate(pts) if j not in matches and LABELS[j]==k]
            if candidates:
                d,j=min(candidates)
                if d<(12 if k=='shell' else 8):matches.add(j)
        case=dict(source=i+1,split='train' if i in TRAIN else 'validation' if i==4 else 'occlusion',
                  detected=len(boxes),objects=boxes)
        if len(pts):case.update(matched=len(matches),missing=[LABELS[j] for j in range(9) if pts[j,0]>0 and j not in matches])
        results.append(case)
        print(i+1,case['split'],len(boxes),case.get('matched'),case.get('missing'),[b[0] for b in boxes])
    return results

if __name__=='__main__':
    folder=Path(sys.argv[1])
    model,counts=fit(folder)
    print('training:',counts)
    results=evaluate(folder,model)
    model.save(str(multi.MODEL))
    report=dict(classes=multi.CLASSES,training_counts=counts,examples=results)
    (ROOT/'Tests/batch-report.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
