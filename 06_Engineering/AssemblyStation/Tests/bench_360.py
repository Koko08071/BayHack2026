"""Compare per-frame CPU inference on the same held controller screenshots."""
import sys,time,json
from pathlib import Path
import cv2 as cv,numpy as np
app=Path(__file__).resolve().parents[1]
out=app.parent/'Wood360'
sys.path.insert(0,str(app/'Camera/live'))
from vision import Monitor
def frames():
    def get(k):return cv.imread(str(app/'Tests/wood-samples'/f'{k}.png'))
    bg=cv.resize(get('b58c0a70')[8:200,120:640],(1280,720))
    for p in [None,get('f5850e72')[51:332,42:477],get('03de21dd'),get('b58c0a70')[219:429,336:532],get('a77e0aea')[130:442,115:735],get('836797c9')[67:380,79:495],get('c0edc997'),get('a77e0aea')[477:710,321:753]]:
        a=bg.copy()
        if p is not None:
            h,w=p.shape[:2]
            size=min(425/w,295/h,.68)
            c=cv.resize(p,None,fx=size,fy=size,interpolation=cv.INTER_AREA)
            h,w=c.shape[:2];x,y=640-w//2,360-h//2
            a[y:y+h,x:x+w]=c
        yield cv.imencode('.jpg',a)[1].tobytes()
if __name__=='__main__':
    tone=sys.argv[1]
    mon=Monitor()
    data=list(frames());times=[]
    for i in range(12):
        for f in data:
            t=time.perf_counter()
            result=mon.observe(f)
            assert result['ready']
            if i:times.append((time.perf_counter()-t)*1000)
    mon.model.close()
    q=dict(samples=len(times),median=round(float(np.median(times)),2),p95=round(float(np.percentile(times,95)),2),mean=round(float(np.mean(times)),2))
    print(q)
    (out/('inference-'+tone+'.json')).write_text(json.dumps(q,indent=2))
