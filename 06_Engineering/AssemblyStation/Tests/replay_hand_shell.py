"""Replay the marked hand-held samples at the station's actual two inference scales."""
import base64,json,sys,subprocess
from pathlib import Path
import cv2 as cv
import numpy as np
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/"Camera/live"))
from hand_shell import match
from vision import locate
from multi import batch_report
from views import subjects
folder=Path(sys.argv[1])
cases=[]
for name,x,y,w,h in [
 ('954d1b3f-6809-4047-acea-8904e1ac1e74',43,85,331,266),
 ('23d0166b-373b-4876-b840-aaa731c9b9b8',59,94,256,251),
 ('b39fb614-a7b9-4a43-b377-fc3702b0d1b4',37,95,349,324),
 ('e6a27db6-342c-4e3f-8d72-e15efccefc62',153,176,409,176)]:
    sample=cv.imdecode(np.fromfile(folder/('codex-clipboard-'+name+'.png'),np.uint8),1)[y:y+h,x:x+w]
    im=np.full((720,1280,3),185,np.uint8)
    im[360-h//2:360-h//2+h,640-w//2:640-w//2+w]=sample
    frame=cv.resize(im,(640,360),interpolation=cv.INTER_AREA)
    result=match(frame[72:288,176:464])
    k,x,y,w,h=result
    d=dict(shellView=[k,352+2*x,144+2*y,2*w,2*h],hands=1,batch=batch_report(frame),views=subjects(frame),
           inventory=[[k,x*2,y*2,w*2,h*2] for k,x,y,w,h in locate(frame)])
    def rgba(a):
        return base64.b64encode(cv.cvtColor(a,cv.COLOR_BGR2RGBA).tobytes()).decode()
    cases.append([d,rgba(cv.resize(im,(480,270),interpolation=cv.INTER_AREA)),rgba(im[144:576,352:928])])
js="""
const classify=require('./Workbench/subject.js'),{inspectKit}=require('./Source/completion.js')
const seam=require('./Source/seam.js'),model=require('./Source/seam-model.json')
for(const [i,[d,small,large]] of JSON.parse(require('fs').readFileSync(0,'utf8')).entries()){
 const verify=s=>d.shellView[0]!=='single'&&seam.seamMatch(seam.seamFeatures(s,{data:Buffer.from(large,'base64'),x:352,y:144,width:576,height:432}),model)
 const scene=inspectKit(Buffer.from(small,'base64'),verify)
 const names=[[4,'join'],[5,'pick']].map(([n,p])=>classify.assembly(d,scene,n,p).map(b=>b[0]).join(','))
 console.log(i+1,d.shellView[0],scene.visible,names)
 if(names.some(k=>i<2?k!=='m4':k.includes('m4')))process.exitCode=1
}
"""
subprocess.run(["node","-e",js],cwd=root,input=json.dumps(cases).encode(),check=True)
