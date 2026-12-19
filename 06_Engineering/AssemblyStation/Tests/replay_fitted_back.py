"""Replay the 5-zone recognizer at the camera and dashboard inference scales."""
import base64
import json
import subprocess
import sys
import numpy as np
import cv2 as cv
from train_fitted_back import captures,photo,place,small,root,model
from vision import locate
from multi import batch_report
from views import subjects


def observation(label,roi):
    im = np.full((720,1280,3),190,np.uint8)
    im[144:576,352:928] = roi
    frame = cv.resize(im,(640,360),interpolation=cv.INTER_AREA)
    d = dict(hands=1,batch=batch_report(frame),views=subjects(frame),
             backView=model.detect(frame[72:288,176:464]),
             inventory=[[k,x*2,y*2,w*2,h*2] for k,x,y,w,h in locate(frame)])
    raw = cv.cvtColor(cv.resize(im,(480,270),interpolation=cv.INTER_AREA),cv.COLOR_BGR2RGBA)
    return [label,d,base64.b64encode(raw.tobytes()).decode()]


def replay(folder):
    side,top,parts = captures(folder)
    count = 0
    for im in (side,top):
        for size in (180,230,320):
            for angle in range(7,360,15):
                for light in (.94,1.04):
                    assert model.detect(small(place(im,size,angle,light))), (size,angle,light)
                    count += 1
    print('Transformed views of the two training photos:', count)
    cases = [observation('back',place(side,size)) for size in (0,370,240)]
    cases.append(observation('back',place(top)))
    pair = place(top,246,0,1,(-90,0))
    pair[91:270,366:526] = parts['keys']
    cases.append(observation('pair',pair))
    negatives = [photo(folder,'b39fb614')[95:419,37:386],
                 photo(folder,'e6a27db6')[176:352,153:562],
                 photo(folder,'954d1b3f')[85:351,43:374],
                 photo(folder,'23d0166b')[94:345,59:315]]
    # Ablate one feature at a time. Keep the other socket, housing and hand.
    for left,right in ((0,265),(270,507)):
        view = side.copy()
        view[:110,left:right] = view[142,90]
        negatives.append(view)
    # Swap in a second rocker, four keys or a bare base in the round socket.
    for kind in ('bar','keys','base'):
        view = top.copy()
        part = cv.resize(parts[kind],(152,152))
        region = view[13:165,22:174]
        yy,xx = np.ogrid[-76:76,-76:76]
        circle = xx*xx+yy*yy < 68**2
        region[circle] = part[circle]
        negatives.append(view)
    for im in negatives:
        for a in range(0,360,30):
            assert model.detect(small(place(im,290,a))) is None
        cases.append(observation('negative',place(im)))
    print('Single/empty shells, missing controls and wrong controls:',12*len(negatives))
    js = """
const assert=require('node:assert/strict'), classify=require('./Workbench/subject.js')
const {inspectKit}=require('./Source/completion.js')
for(const [label,d,s] of JSON.parse(require('fs').readFileSync(0,'utf8'))){
 const scene=inspectKit(Buffer.from(s,'base64'))
 const names=(step,phase,data=d,carry='m5')=>classify.assembly(data,scene,step,phase,carry).map(b=>b[0]).sort()
 const pick=names(6,'pick'), fit=names(6,'join')
 if(label==='back'){
  assert.deepEqual(pick,['dial','m5'])
  assert.deepEqual(fit,['m6'])
  assert.deepEqual(names(7,'pick'),['m6'])
  assert.deepEqual(names(7,'join'),['m6'])
  assert.notDeepEqual(names(6,'pick',d,''),pick)
  assert.notDeepEqual(names(6,'pick',{...d,backView:null}),pick)
  assert.notDeepEqual(names(6,'pick',{...d,backView:{...d.backView,dial:d.backView.bar}}),pick)
  const extra={...d,batch:[...d.batch,['keys',368,152,52,52,.96]]}
  assert.notDeepEqual(names(6,'pick',extra),pick)
  assert.notDeepEqual(names(6,'join',extra),fit)
 }else{
  assert.notDeepEqual(pick,['dial','m5'])
  assert.notDeepEqual(fit,['m6'])
  if(label==='pair')assert.deepEqual(names(7,'pick'),['keys','m6'])
 }
}
console.log('Step 6 pickup, separate fit, rejection and step 7 reuse OK')
"""
    subprocess.run(['node','-e',js],cwd=root,input=json.dumps(cases).encode(),check=True)


if __name__=='__main__':
    replay(sys.argv[1])
