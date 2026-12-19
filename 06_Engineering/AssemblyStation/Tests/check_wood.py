"""Replay supplied crops on a wood background through the actual step-one gates.
These are robustness checks on augmented reference material, not new real users.
"""
from train_wood import swatches, sides, pieces, sheet, background, root, wood, cv, np, json
import subprocess, base64
from views import subjects
from multi import batch_report
from vision import locate
from collections import Counter

rng=np.random.default_rng(7812)
def mount(im,part,angle,size,x):
    h,w=part.shape[:2]
    a=cv.getRotationMatrix2D((w/2,h/2),angle,size/max(w,h))
    a[:,2]+=[x-w/2,108-h/2]
    cv.warpAffine(part,a,(288,216),im,borderMode=cv.BORDER_TRANSPARENT)
def cases():
    control=[sheet[y:v,x:u] for j,x,y,u,v in pieces]
    for k,crop in list(zip(wood.classes,control))+list(zip(['top','side','under'],swatches))+[('empty',None),('separate',None)]+[('side_'+wood.classes[j],c) for j,c in sides]:
        for angle in range(7,360,30):
            for size in (48,61,73):
                im=cv.resize(background,(288,216))
                if crop is not None:mount(im,crop,angle,size*(1.8 if k=='shell' else 1),144)
                if k=='separate':
                    mount(im,control[3],angle,size,94)
                    mount(im,control[5],-angle,size*.85,190)
                if k=='empty' and angle>180:cv.ellipse(im,(110,40),(72,23),angle,0,360,(119,148,190),-1)
                im=cv.convertScaleAbs(im,alpha=rng.uniform(.81,1.06),beta=rng.uniform(-5,7))
                yield k,cv.imdecode(cv.imencode('.jpg',im,[cv.IMWRITE_JPEG_QUALITY,89])[1],1)
js='''const fs=require('fs'),run=require('./Workbench/subject.js'),{inspectKit}=require('./Source/completion.js')
for(const [p,d] of JSON.parse(fs.readFileSync(0))){
 const x=Buffer.from(p,'base64'),normal=inspectKit(x),bright=inspectKit(x,null,true)
 const s=normal.assembled?normal:bright.assembled?bright:normal
 const out=run.assembly(d,s,1,'join')
 console.log(out.length===1?out[0][0]:'multiple')
}'''
def check():
    counts={}
    data=[];categories=[]
    for k,im in cases():
        frame=cv.copyMakeBorder(im,72,72,176,176,cv.BORDER_CONSTANT)
        d=dict(inventory=[[k,2*x,2*y,2*w,2*h] for k,x,y,w,h in locate(frame)],zoneParts=wood.predict(im),views=subjects(frame),batch=batch_report(frame))
        preview=cv.cvtColor(cv.resize(frame,(480,270)),cv.COLOR_BGR2RGBA)
        data.append([base64.b64encode(preview).decode(),d]);categories.append(k)
        c=counts.setdefault(k,dict(frames=0,labels=Counter(),passed=0))
        c['frames']+=1
        c['labels'][','.join(b[0] for b in d['zoneParts']) or '-']+=1
        if len(data)==36:
            out=subprocess.run(['node','-e',js],input=json.dumps(data).encode(),capture_output=True,cwd=root,check=True)
            for key,observed,(_,detail) in zip(categories,out.stdout.decode().splitlines(),data,strict=True):
                counts[key]['passed']+=int(observed=='m1')
                if (key in ('top','side','under'))!=(observed=='m1'):
                    print(key,observed,detail)
            data.clear();categories.clear()
    assert not data
    print(counts)
    (root/'Tests/wood-validation.json').write_text(json.dumps(counts,indent=2))
    for k,c in counts.items():
        if k in ('top','side','under'):assert c['passed']>=.9*c['frames'],k
        else:assert c['passed']==0,k
if __name__=='__main__':check()
