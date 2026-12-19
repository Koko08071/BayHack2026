"""Replay the supplied example scenes through both the CPU detector and browser intake."""
import json,sys,base64,subprocess
from pathlib import Path
import numpy as np,cv2 as cv
from train_batch import ROOT,IDS,load,multi
from views import subjects
from vision import locate

def report(im):
    frame=np.full((360,640,3),180,np.uint8)
    frame[48:312,152:488]=im
    vision=dict(batch=multi.batch_report(frame),views=subjects(frame),
                inventory=[[k,x*2,y*2,w*2,h*2] for k,x,y,w,h in locate(frame)])
    rgba=cv.cvtColor(cv.resize(frame,(480,270),interpolation=cv.INTER_AREA),cv.COLOR_BGR2RGBA)
    rgba[:54]=rgba[216:]=rgba[:,:132]=rgba[:,348:]=0
    return [vision,base64.b64encode(rgba.tobytes()).decode()]

def replay(cases):
    js="""
    const kit=require('./Source/completion.js'),fn=require('./Workbench/subject.js')
    const rows=JSON.parse(require('fs').readFileSync(0,'utf8'))
    console.log(JSON.stringify(rows.map(([d,buf])=>{
       const scene=kit.inspectKit(Buffer.from(buf,'base64'))
       return [fn.batch(d,scene).map(b=>b[0]),scene.visible]
    })))
    """
    return json.loads(subprocess.check_output(['node','-e',js],input=json.dumps(cases).encode(),cwd=ROOT))

if __name__=='__main__':
    folder=Path(sys.argv[1])
    cases=[report(load(folder,i)[0]) for i in range(len(IDS))]
    results=replay(cases)
    for i,(row,vis) in enumerate(results):
        print(i+1,'raw:',[k[0] for k in cases[i][0]['batch']],'intake:',row,'state:',vis)
    assert all(len(row)>5 for row,_ in results[:7])
    assert sorted(results[7][0])==['dial','keys','shell']
    empty=report(np.full((264,336,3),182,np.uint8))
    assert replay([empty])[0][0]==['empty']
    print('7 over-limit scenes, three-piece side view and empty table OK')
