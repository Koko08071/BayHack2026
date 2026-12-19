"""Occlusion scenes for 19507D. Archive original instance visibility and observed pixels separately."""
import json
from collections import Counter,defaultdict
from zipfile import ZipFile,ZIP_DEFLATED
import cv2 as cv
import numpy as np
from render_views import root
from train_360 import target
cv.setNumThreads(1)
out=root.parent/'WoodOcclusion'
archive=out/'occlusion-scenes.zip'
shape=(216,288)
Y,X=np.indices(shape,dtype=np.float32)
types=('finger','pinch','edge','cross','overlap')
def backgrounds():
    tex=cv.imread(str(root/'Tests/wood-samples/b58c0a70.png'))[8:207,113:641]
    return [cv.flip(cv.resize(tex[:,x:x+252],shape[::-1]),f) for x in (0,273) for f in (-1,0,1)]
def glb(atlas,k,roll,size,center):
    a=cv.getRotationMatrix2D((79.5,79.5),roll,size/155)
    a[:,2]+=np.subtract(center,79.5)
    return cv.split(cv.warpAffine(atlas[k],a,shape[::-1],flags=cv.INTER_NEAREST))
def paint(im,m,lum,rng):
    x,y,w,h=cv.boundingRect(m)
    if w==0:return
    shift=cv.warpAffine(np.uint8(m>0),np.float32([[1,0,rng.uniform(-.12,.16)*w],[0,1,.11*h]]),shape[::-1])
    cv.subtract(im,(28,30,32,0),dst=im,mask=shift)
    pal=np.float32([[0,0,0],[149,65,211],[47,166,151],[62,134,247],[31,28,42]])+rng.uniform(-12,12,(5,3))
    if rng.random()<.35:pal[3]=[88,155,252]
    sub=np.s_[y:y+h,x:x+w]
    a=m[sub]>0
    l=lum[sub][a,None].astype('float32')
    im[sub][a]=np.clip(pal[m[sub][a]]*(l/193)**.83+np.maximum(0,l-193)*1.14,0,255)
def foreground(im,body,center,extent,mode,want,rng):
    # A fingertip is a rounded capsule entering from the edge of the image.
    # Choose penetration against actual surface pixels, not the rectangular box.
    theta=rng.uniform(0,2*np.pi)
    c,s=np.float32(np.cos(theta)),np.float32(np.sin(theta))
    dx=X-center[0];dy=Y-center[1]
    a=dx*c+dy*s
    b=dy*c-dx*s
    y,x=np.nonzero(body)
    r=np.float32(rng.uniform(.18,.33)*extent+9)
    offset=rng.uniform(-.16,.16)*extent
    if mode=='pinch':r*=.8
    u=b-offset
    if mode=='edge':
        limit=np.quantile(a[y,x],1-want)
        cover=np.uint8(a>=limit)
        cv.subtract(im,(30,31,32,0),dst=im,mask=np.uint8(a>limit-4))
        tone=int(rng.integers(28,130))
        im[cover>0]=(tone,tone+3,tone+6)
        return cover
    if mode=='cross':
        d=np.abs(u)
        r=max(np.quantile(d[y,x],want),4)
        z=np.zeros_like(a)
    else:
        if mode=='pinch':a=np.abs(a)
        q=a[y,x]+np.sqrt(np.maximum(0,r*r-u[y,x]**2))
        q[np.abs(u[y,x])>=r]=-1e4
        limit=max(np.quantile(q,1-want),-.4*extent)
        z=np.minimum(a-limit,0)
        d=cv.magnitude(z,u)
    cover=np.uint8(d<r)
    cv.subtract(im,(23,28,31,0),dst=im,mask=cv.dilate(cover,np.ones((6,6),np.uint8)))
    # Shading, warm and cool skin tones, edge shadow and nail bed.
    sel=cover>0
    v=u[sel]/r
    lum=1-.32*(d[sel]/r)**3-.09*v
    color=np.float32(rng.choice([[128,154,202],[90,116,165],[165,183,221],[105,135,180],[80,103,144]]))
    rgb=lum[:,None]*color
    if mode!='cross' and rng.random()<.64:
        nail=((a[sel]-limit+.08*r)/(.74*r))**2+(v/.64)**2
        rgb[nail<1]+=[22,12,9]
        rgb[(nail<1)&(nail>.84)]+=[8,11,14]
    im[sel]=np.clip(rgb,0,255)
    return cover
def generate():
    rows=json.loads((out/'poses.json').read_text())
    atlas=np.memmap(out/'poses.raw',np.uint8,'r',shape=(len(rows),160,160,3))
    woods=backgrounds()
    ids=defaultdict(list)
    for i,t in enumerate(rows):ids[t['held'],t['index']].append(i)
    n=0;labels=[];stats=Counter()
    examples={}
    with ZipFile(archive,'w') as z:
        for held in (0,1):
            rng=np.random.default_rng(51707+held)
            for idx in range(17):
                choices=ids[held,idx]
                for j in range(144 if held else 720):
                    # Cycle every angle and repeat the more informative working faces.
                    k=choices[j%len(choices)]
                    if j>=len(choices) and rows[k]['pitch']>86 and j%4:
                        k=int(rng.choice([v for v in choices if rows[v]['pitch']<=78]))
                    item=rows[k]
                    mode=types[(j//3+idx)%5]
                    size=rng.uniform(95,167) if idx in (0,3) or idx>=10 else rng.uniform(29,54) if idx in (7,8) else rng.uniform(43,86)
                    center=(int(rng.integers(115,174)),int(rng.integers(93,123)))
                    roll=rng.uniform(0,360)
                    m,l,node=glb(atlas,k,roll,size,center)
                    im=woods[held*3+int(rng.integers(0,3))].copy()
                    paint(im,m,l,rng)
                    low,high=[(.08,.21),(.21,.37),(.37,.61)][j%3]
                    want=rng.uniform(low,high)
                    other=None
                    if mode=='overlap':
                        oid=int(rng.choice([q for q in range(9) if q not in item['nodes']] or list(range(9))))
                        other=int(rng.choice(ids[held,oid]))
                        theta=rng.uniform(0,2*np.pi)
                        length=rng.uniform(.45,.84)*size
                        d=rng.uniform(.14,.43)*size
                        pos=np.add(center,[np.cos(theta)*d,np.sin(theta)*d])
                        f,fl,_=glb(atlas,other,rng.uniform(0,360),length,pos)
                        paint(im,f,fl,rng)
                        cover=np.uint8(f!=0)
                        other=dict(pose=other,index=oid,box=cv.boundingRect(f))
                    else:
                        cover=foreground(im,m,center,size,mode,want,rng)
                    visible=node.copy()
                    visible[cover!=0]=0
                    counts=np.bincount(node.ravel(),minlength=10)[1:]
                    exposed=np.bincount(visible.ravel(),minlength=10)[1:]
                    lost=1-exposed.sum()/max(1,counts.sum())
                    if lost<.03 or lost>.86:continue
                    # Per-node evidence is metadata for supervision only.
                    im=cv.convertScaleAbs(im,alpha=rng.uniform(.74,1.1),beta=rng.uniform(-6,6))
                    im=cv.GaussianBlur(im,(3,3),rng.uniform(.44,1.08))
                    raw=cv.imencode('.jpg',im,[cv.IMWRITE_JPEG_QUALITY,int(rng.integers(71,97))])[1]
                    split='test' if held else 'train'
                    file=f'{split}/{n:05}.jpg'
                    z.writestr(file,raw.tobytes())
                    label=dict(file=file,pose=k,index=idx,category=target(item),roll=round(roll,2),box=cv.boundingRect(node),
                               visibleBox=cv.boundingRect(visible),occlusion=round(lost,4),mode=mode,
                               fullPixels=counts.tolist(),visiblePixels=exposed.tolist(),other=other)
                    labels.append(json.dumps(label,separators=(',',':')))
                    stats[split,mode]+=1
                    if held and item['pitch']<=65 and .14<lost<.45 and (idx,mode) not in examples:
                        examples[idx,mode]=im
                    n+=1
                if idx%4==0:print(split,idx,n,flush=True)
        z.writestr('labels.jsonl','\n'.join(labels)+'\n',compress_type=ZIP_DEFLATED)
        z.write(out/'poses.json','poses.json')
    print(stats,flush=True)
    sheet=np.full((6*150+35,1000,3),38,np.uint8)
    for j,mode in enumerate(types):
        cv.putText(sheet,mode.upper(),(10+200*j,24),cv.FONT_HERSHEY_DUPLEX,.6,(215,230,240),1,cv.LINE_AA)
        for r,idx in enumerate([5,9,11,12,15,16]):
            im=examples.get((idx,mode))
            if im is not None:sheet[35+150*r:185+150*r,200*j:200*(j+1)]=cv.resize(im,(200,150))
    cv.imwrite(str(out/'coverage.jpg'),sheet)
if __name__=='__main__':generate()
