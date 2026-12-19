"""Offline paired tests using the actual camera crop at 288x216. No camera or network."""
import json
from collections import Counter
import numpy as np,cv2 as cv
from zipfile import ZipFile
from train_occlusion import supervision,archive,out,root,wood
from collections import defaultdict
from generate_occlusion import foreground
def cases():
    with ZipFile(archive) as z:
        for raw in z.read('labels.jsonl').splitlines():
            row=json.loads(raw)
            if row['file'].startswith('test/'):
                yield row,cv.imdecode(np.frombuffer(z.read(row['file']),np.uint8),1)
def reference():
    from augment_controls import controls
    from augment_pins import src,bg
    rng=np.random.default_rng(85378)
    for tag,im in [('m2',src[0][1]),('m3',src[7][1]),('m7',controls[0][1]),('m6',controls[1][1]),('plain',src[5][1])]:
        h,w=im.shape[:2]
        for j in range(120):
            roi=bg.copy()
            size=int(rng.integers(104,171))
            t=cv.getRotationMatrix2D((w/2,h/2),float(rng.uniform(0,360)),size/max(w,h))
            t[:,2]+=[144-w/2,108-h/2]
            cv.warpAffine(im,t,(288,216),roi,borderMode=cv.BORDER_TRANSPARENT)
            m=wood.masks(roi)
            kind=('finger','edge','pinch','cross')[j%4]
            cover=foreground(roi,m,(144,108),size,kind,rng.uniform(.08,.38),rng)
            total=cv.countNonZero(m)
            occl=np.count_nonzero((m!=0)&(cover!=0))/max(1,total)
            if tag not in ('plain',) and np.count_nonzero((m==3)&(cover==0))<.68*np.count_nonzero(m==3):continue
            roi=cv.imdecode(cv.imencode('.jpg',roi,[cv.IMWRITE_JPEG_QUALITY,86])[1],1)
            yield dict(file=f'{tag}-{j}',category=tag,occlusion=occl,mode=kind),roi

def evaluate_crop():
    rows=defaultdict(Counter)
    for row,img in cases():
        name=supervision(row)
        good=name!='hidden'
        group='loose' if name in wood.classes else 'fitted'
        ids=['reject'] if not good else [group,name,'occluded' if row['occlusion']>=.25 else 'light']
        for key in ids:rows[key]['total']+=1
        mask=wood.masks(img)
        for active in [False,True]:
            mode='after' if active else 'before'
            fitted=[]
            result=wood.predict(img,assemblies=fitted,mask=mask,occlusion=active)
            parts=[p[0] for p in result if p[5]>=.85]
            if group=='fitted':
                pins=wood.pin_view(img)
                parts=[p[0] for p in fitted]+([pins[0]] if pins else [])
            for key in ids:
                rows[key][mode]+=int(parts==[name])
                rows[key][mode+'Other']+=int(bool(parts) and parts!=[name])
    for key in rows:print(key,dict(rows[key]))
    (out/'crop.json').write_text(json.dumps(rows,indent=2))
if __name__=='__main__':evaluate_crop()
