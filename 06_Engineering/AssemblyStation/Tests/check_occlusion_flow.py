"""Paired 5-zone replay through the same preview and subject gates as the workbench."""
import numpy as np,cv2 as cv,json
from collections import Counter,defaultdict
from check_occlusion import cases,reference,supervision,out,root,wood
import subprocess,base64
from multi import batch_report
from vision import locate,subjects
import fitted_back,hand_shell
js="""const read=require('readline').createInterface({input:process.stdin})
const subject=require('./Workbench/subject.js'), {inspectKit}=require('./Source/completion.js')
read.on('line',line=>{
 const [small,n,original,modified]=JSON.parse(line)
 const image=Buffer.alloc(480*270*4),patch=Buffer.from(small,'base64')
 for(let y=0;y<162;y++)patch.copy(image,4*((54+y)*480+132),y*864,(y+1)*864)
 const scene=inspectKit(image)
 function processSample(data){
    const boxes=n?subject.assembly(data,scene,n,'join'):subject.batch(data,scene)
    return boxes.map(b=>b[0]).join('+')
 }
 console.log([processSample(original),processSample(modified)].join('/'))
})
"""
def verify():
    summary=defaultdict(Counter)
    changes=[]
    samples=[];info=[]
    def flush():
        if not samples:return
        response=subprocess.run(['node','-e',js],input='\n'.join(samples).encode(),cwd=root,capture_output=True,check=True)
        for (row,name,n,keys),line in zip(info,response.stdout.decode().splitlines(),strict=True):
            old,new=line.split('/')
            if old!=new:changes.append([row['file'],name,n,old,new])
            for key in keys:
                s=summary[key];s['n']+=1
                for label,got in (('before',old),('after',new)):
                    s[label]+=int(got==name)
                    s[label+'Pass']+=int(bool(n) and got=='m'+str(n))
                    s[label+'Wrong']+=int(not n and got!=name and got not in ('empty','unknown'))
        samples.clear();info.clear()
    def run(row,im,real=False):
        name=row['category'] if real else supervision(row)
        idx=row.get('index',-1)
        if name=='stick':name='m1'
        if real and name=='plain':n=3
        elif name=='hidden':
            if row['mode']!='overlap':return
            n=idx-8 if idx>=9 else 1 if idx in (4,6) else 7
        else:n=int(name[1:]) if name.startswith('m') else 0
        if real:keys=['real-'+name]
        elif name=='hidden':keys=['overlap','loose-overlap' if idx<9 else 'fitted-overlap']
        else:keys=['GLB-'+name,'GLB-join' if n else 'GLB-intake']
        full=cv.copyMakeBorder(im,72,72,176,176,cv.BORDER_CONSTANT)
        mask=wood.masks(im)
        p=wood.pin_view(im)
        back=fitted_back.detect(im) if n in (6,7) else None
        shell=hand_shell.match(im) if n==4 and not p else None
        if shell:
            k,x,y,w,h=shell
            shell=[k,352+2*x,144+2*y,2*w,2*h]
        initial=dict(pinView=p,shellView=shell,backView=back,batch=batch_report(full),hands=1,
            inventory=[[k,2*x,2*y,2*w,2*h] for k,x,y,w,h in locate(full)])
        both=[]
        for on in [False,True]:
            fits=[]
            batch=list(initial['batch'])
            parts=wood.predict(im,assemblies=fits,mask=mask,occlusion=on,batch=batch)
            d=dict(initial,batch=batch,zoneParts=parts,fittedViews=fits,views=[] if parts else subjects(full))
            both.append(d)
        preview=cv.cvtColor(cv.resize(im,(216,162)),cv.COLOR_BGR2RGBA)
        samples.append(json.dumps([base64.b64encode(preview).decode(),n,*both],separators=(',',':')))
        info.append((row,name,n,keys))
        if len(samples)>=128:flush()
    for i,(row,im) in enumerate(cases()):
        if i%800==0:print('Replayed',i,flush=True)
        run(row,im)
    for row,im in reference():run(row,im,True)
    flush()
    for key in ('GLB-intake','GLB-join','loose-overlap','overlap','real-m2','real-m3','real-m7','real-m6','real-plain'):
        print(key,dict(summary[key]),flush=True)
    (out/'flow.json').write_text(json.dumps(dict(summary=summary,changes=changes),indent=2))
    assert summary['GLB-intake']['after']>summary['GLB-intake']['before']
    assert summary['GLB-join']['after']>=summary['GLB-join']['before']
    assert not summary['real-plain']['afterPass']
    assert summary['loose-overlap']['afterPass']<=summary['loose-overlap']['beforePass']
if __name__=='__main__':verify()
