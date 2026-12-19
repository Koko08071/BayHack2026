"""Check controller states at the 288 x 216 camera crop size."""
from pathlib import Path
import cv2 as cv
import numpy as np
import sys,json
from collections import Counter
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'Camera/live'))
import wood, hand_shell
cv.setNumThreads(1)
folder=root/'Tests/wood-samples'
def load(key):
    return cv.imdecode(np.fromfile(folder/(key+'.png'),np.uint8),1)
cases={
    'two-hand-a':load('f5850e72')[50:332,43:482],
    'two-hand-b':load('486a746b')[103:418,107:526],
    'two-table':load('836797c9')[67:381,80:496],
    'one':load('0dcceffb')[300:945,200:810],
    'closed':load('03de21dd')[:325,30:550],
    'open-top':load('b39fb614')[95:419,37:386],
    'open-side':load('e6a27db6')[176:352,153:562],
    'empty-shell':load('e73132ba')[287:605,209:631],
}
background=cv.resize(load('b58c0a70')[10:210,114:631],(288,216))
result={}
for name,c in cases.items():
    h,w=c.shape[:2]
    stats=Counter()
    for angle in range(3,360,15):
        for size,light in ((118,.89),(148,1.05)):
            a=cv.getRotationMatrix2D((w/2,h/2),angle,size/max(w,h))
            a[:,2]+=[144-w/2,108-h/2]
            roi=background.copy()
            cv.warpAffine(c,a,(288,216),roi,borderMode=cv.BORDER_TRANSPARENT)
            roi=cv.convertScaleAbs(roi,alpha=light)
            roi=cv.imdecode(cv.imencode('.jpg',roi,[cv.IMWRITE_JPEG_QUALITY,91])[1],1)
            p=wood.pin_view(roi)
            shell=hand_shell.match(roi)
            stats[(p or shell or ['unknown'])[0]]+=1
    result[name]=dict(stats)
    print(name,result[name],flush=True)
(root/'Tests/wood-housing.json').write_text(json.dumps(result,indent=2))
for name,row in result.items():
    if name.startswith('two-'):assert row.get('m3',0)>=44,name
    elif name=='one':assert row.get('m2',0)>=44 and not row.get('m3'),name
    elif name=='closed':assert row.get('joined',0)>=44,name
    else:assert not row.get('joined') and not row.get('m3'),name
