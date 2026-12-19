"""Train and evaluate using disjoint GLB angles, rolls and wood texture regions."""
import sys,json,time
from pathlib import Path
from collections import Counter
import cv2 as cv,numpy as np
root=Path(__file__).resolve().parents[1]
out=root.parent/'Wood360'
sys.path.insert(0,str(root/'Camera/live'))
import wood,poses
cv.setNumThreads(1)
cv.setRNGSeed(247)
def target(o):
    n=o['index'];p=o['pitch']
    if n in (1,2,4,5,9) and p>110:return 'hidden'
    if n in (10,11) and p>88:return 'hidden'
    if n==12 and abs(p-90)>58:return 'hidden'
    if n>=13 and p>80:
        # The reverse side is either empty or identical to step 6.
        return 'm6' if n>=15 and p>=120 else 'hidden'
    return ['shell','wheel','dial','shell','base','keys','cap','axle','axle','stick'][n] if n<10 else 'm'+str(n-8)
def extract():
    base=out/'images'
    X=[];Y=[];H=[];G=[];ids=[];scenes=Counter();lost=Counter()
    for i,line in enumerate((base/'labels.jsonl').read_text().splitlines()):
        z=json.loads(line);scenes[z['scene']]+=1
        if not z['objects']:continue
        mask=wood.masks(cv.imread(str(base/z['file'])))
        for o in z['objects']:
            key=target(o)
            x,y,w,h=o['bbox'];m=mask[y:y+h,x:x+w]
            f=wood.descriptor(m)
            if f is None:lost[key]+=1;continue
            a,ends=poses.describe(m,f)
            X.append(a);Y.append(poses.KINDS.index(key));H.append(o['held'])
            G.append(o['pitch']);ids.append(i)
    assert len(scenes)==11 and len(H)>14500,scenes
    # Only the train split of the labeled tabletop shots enters the model.
    for line in (out/'waist/train.jsonl').read_text().splitlines():
        row=json.loads(line)
        m=wood.masks(cv.imread(str(out/'waist'/row['file'])))
        parts=list(wood.components(m))
        if not parts:continue
        mask=max(parts,key=lambda a:np.count_nonzero(a[4]==1))[4]
        f=wood.descriptor(mask)
        if f is None:continue
        a,_=poses.describe(mask,f)
        X.append(a);Y.append(poses.KINDS.index({10:'m2',11:'m3',3:'shell',12:'m4'}[row['index']]))
        H.append(0);G.append(-1);ids.append(-1)
    print(scenes,lost,len(X),flush=True)
    np.savez_compressed(out/'features.npz',X=np.float32(X),Y=np.int32(Y),held=H,pitch=G,frame=ids)
def train():
    with np.load(out/'features.npz') as data:
        x=data['X'];y=data['Y'];test=data['held']==1;p=data['pitch']
    with np.load(out/'control-features.npz') as control:
        cnt=len(control['Y'])
        x=np.vstack([x,control['X']])
        y=np.concatenate([y,control['Y']])
        test=np.concatenate([test,np.zeros(cnt,bool)])
        p=np.concatenate([p,np.full(cnt,-1)])
    model=cv.ml.RTrees_create()
    model.setMaxDepth(16);model.setMinSampleCount(4);model.setActiveVarCount(10)
    model.setTermCriteria((cv.TERM_CRITERIA_MAX_ITER,90,0))
    model.train(x[~test],cv.ml.ROW_SAMPLE,y[~test])
    model.save(str(poses.MODEL))
    pred=model.predict(x[test])[1].ravel().astype(int)
    mat=np.zeros((16,16),int);np.add.at(mat,(y[test],pred),1)
    t=y[test]
    visible=(t!=15)&(p[test]<=65)
    summary=dict(training=int((~test).sum()),test=len(t),matched=int((t==pred).sum()),
                 front=int(visible.sum()),frontMatched=int((visible&(t==pred)).sum()),
                 kinds=poses.KINDS,trainingCounts=np.bincount(y[~test]).tolist(),confusion=mat.tolist())
    (out/'classifier.json').write_text(json.dumps(summary,indent=2))
    print({k:v for k,v in summary.items() if k!='confusion'})
    print(dict(zip(poses.KINDS,np.round(np.diag(mat)/mat.sum(1),3))))
if __name__=='__main__':
    if '--reuse' not in sys.argv:extract()
    train()
