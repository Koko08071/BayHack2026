"""Real reference augmentations + GLB pairs through the actual web assembly gates."""
import sys,subprocess,base64,json,cv2 as cv,numpy as np
from collections import Counter
from augment_pins import root,out,wood,images,bg
from augment_controls import control_images
from vision import locate
from multi import batch_report
from fitted_back import detect
cv.setNumThreads(1)
js="""const classify=require('./Workbench/subject.js'),{inspectKit}=require('./Source/completion.js')
const fs=require('fs')
for(const [n,small,d] of JSON.parse(fs.readFileSync(0,'utf8'))){
 const scene=inspectKit(Buffer.from(small,'base64'))
 let hit=d=>{const s=classify.assembly(d,scene,n,'join');return s.length===1?s[0][0]:'multi'}
 console.log([hit({...d,fittedViews:[],pinView:null}),hit(d)].join('/'))
}"""
def run():
    summary={}
    data=[];names=[]
    def flush():
        if not data:return
        proc=subprocess.run(['node','-e',js],input=json.dumps(data).encode(),cwd=root,check=True,capture_output=True)
        for name,line,record in zip(names,proc.stdout.decode().splitlines(),data,strict=True):
            before,after=line.split('/')
            n=record[0]
            c=summary.setdefault(name,Counter())
            c['n']+=1;c['previewOnly']+=int(before=='m'+str(n));c['new']+=int(after=='m'+str(n))
            c['wrongStage']+=int(after.startswith('m') and after!='multi' and after!='m'+str(n))
        data.clear();names.clear()
    def submit(n,name,im):
        f=cv.copyMakeBorder(im,72,72,176,176,cv.BORDER_CONSTANT)
        fits=[]
        d=dict(zoneParts=wood.predict(im,assemblies=fits),pinView=wood.pin_view(im),fittedViews=fits,
            batch=batch_report(f),inventory=[[k,2*x,2*y,2*w,2*h] for k,x,y,w,h in locate(f)],
            backView=detect(im) if n==6 else None)
        small=cv.cvtColor(cv.resize(f,(480,270)),cv.COLOR_BGR2RGBA)
        data.append([n,base64.b64encode(small).decode(),d]);names.append(name)
        if len(data)>=24:flush()
    for i,kind,r,raw in images(True):
        submit(kind-8 if kind in (10,11) else 3,'waist'+str(i),cv.imdecode(raw,1))
    for i,kind,r,raw in control_images(True):
        submit(kind-8,'control'+str(i),cv.imdecode(raw,1))
    flush()
    print(summary,flush=True)
    assert summary['waist0']['new']>=104 and summary['waist7']['new']>=102
    assert not summary['waist5']['new'] and not summary['waist6']['new']
    assert summary['control0']['new']>=110
    (out/'replay.json').write_text(json.dumps(summary,indent=2))
if __name__=='__main__':run()
