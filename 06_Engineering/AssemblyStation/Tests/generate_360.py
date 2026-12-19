"""Create labeled 5-zone JPEG scenes from GLB z-buffer / normal passes."""
import csv,json,math
from pathlib import Path
import cv2 as cv,numpy as np
from render_views import out,root,names,pairs
cv.setNumThreads(1)
rows=json.loads((out/'poses.json').read_text())
atlas=np.memmap(out/'poses.raw',np.uint8,'r',shape=(len(rows),160,160,2))
textures=cv.imread(str(root/'Tests/wood-samples/b58c0a70.png'))[8:207,113:641]
rng=np.random.default_rng(81957)
def wood(held):
    x=int(rng.integers(0,12)) if not held else 271
    bg=cv.resize(textures[:,x:x+252],(288,216))
    return cv.flip(bg,int(rng.choice([-1,0,1])))
def layer(k,angle,extent,x,y):
    mat=atlas[k]
    A=cv.getRotationMatrix2D((79.5,79.5),angle,extent/155)
    A[:,2]+=[x-79.5,y-79.5]
    data=cv.warpAffine(mat,A,(288,216),flags=cv.INTER_NEAREST)
    mask=data[:,:,0]
    return mask,data[:,:,1],cv.boundingRect(mask)
def scene(held,objects,clean=False):
    img=wood(held)
    palettes=np.array([[0,0,0],[143,67,208],[46,172,148],[67,140,251],[35,32,42]],np.float32)
    palettes+=rng.uniform(-14,14,(5,3))
    if rng.random()<.33:palettes[3]=[98,159,252]
    records=[]
    for k,angle,extent,x,y in objects:
        m,light,(u,v,w,h)=layer(k,angle,extent,x,y)
        if not w:raise ValueError(rows[k])
        shade=cv.warpAffine(np.uint8(m!=0),np.float32([[1,0,rng.uniform(-.1,.17)*extent],[0,1,rng.uniform(.04,.18)*extent]]),(288,216))
        img[shade>0]=(img[shade>0]*rng.uniform(.66,.88)).astype('uint8')
        choose=m>0
        lum=light[choose,None].astype('float32')
        img[choose]=np.clip(palettes[m[choose]]*(lum/193)**.85+np.maximum(0,lum-193)*1.1,0,255)
        records.append([k,u,v,w,h])
    if not clean and objects and rng.random()<.19:
        # Partially hide a rim or add an adjacent finger-coloured distractor.
        _,x,y,w,h=records[0]
        cv.ellipse(img,(x,y+h//2),(int(.15*w)+1,int(.23*h)+1),20,0,360,(130,161,201),-1)
    img=cv.convertScaleAbs(img,alpha=rng.uniform(.77,1.11) if not clean else 1.,beta=rng.uniform(-4,4))
    return cv.GaussianBlur(img,(3,3),rng.uniform(.44,.98) if not clean else .6),records
def generate():
    dataset=out/'images'
    for split in ('train','test'):(dataset/split).mkdir(exist_ok=True,parents=True)
    writer=(dataset/'labels.jsonl').open('w',encoding='utf8')
    count=0
    def emit(held,objs,tag):
        nonlocal count
        img,rects=scene(held,objs)
        file=('test' if held else 'train')+f'/{count:05}.jpg'
        assert cv.imwrite(str(dataset/file),img,[cv.IMWRITE_JPEG_QUALITY,int(rng.integers(74,97))])
        labels=[dict(**rows[k],bbox=[x,y,w,h],roll=round(r,2)) for (k,x,y,w,h),(_,r,*_) in zip(rects,objs)]
        writer.write(json.dumps(dict(file=file,scene=tag,objects=labels),separators=(',',':'))+'\n')
        count+=1
    idx={}
    for k,t in enumerate(rows):
        n=t['index'];held=t['held']
        idx.setdefault((held,n),[]).append(k)
        for _ in range(2 if held else 4):
            length=rng.uniform(93,161) if n in (0,3) or n>=10 else rng.uniform(23,48) if n in (7,8) else rng.uniform(34,76)
            emit(held,[(k,rng.uniform(0,360),length,rng.uniform(101,187),rng.uniform(95,121))],'single')
    print(count,'single',flush=True)
    for held in [0,1]:
        for i,(a,b) in enumerate(pairs,1):
            for _ in range(48 if held else 150):
                first,second=(76,213) if rng.random()<.5 else (213,76)
                def part(n,x):
                    candidates=[k for k in idx[held,n] if rows[k]['pitch']<=72 or n in (7,8)]
                    extent=117 if n in (0,3) or n>=10 else 38 if n in (7,8) else 61
                    return (int(rng.choice(candidates)),rng.uniform(0,360),extent,x,rng.uniform(76,140))
                emit(held,[part(a,first),part(b,second)],'pair'+str(i))
        for j in range(150 if held else 500):
            ids=rng.choice(9,3+j%3,replace=False)
            centers=[(52,56),(145,56),(233,56),(93,158),(194,158)]
            emit(held,[(int(rng.choice(idx[held,n])),rng.uniform(0,360),81 if n in (0,3) else 32 if n in (7,8) else 55,x,y) for n,(x,y) in zip(ids,centers)],'batch')
        for j in range(32 if held else 96):emit(held,[],'empty')
    writer.close()
    print(count,'all',flush=True)
def preview():
    labels=['A  BACK','B  BAR','C  DIAL','D  FRONT','E  BASE','F  BUTTONS','G  CAP','H1  AXLE','H2  AXLE']+[f'M{i}  STEP {i}' for i in range(1,9)]
    sheet=np.full((17*100+20,1080,3),[37,40,43],np.uint8)
    for i,name in enumerate(labels):
        cv.putText(sheet,name,(12,i*100+67),cv.FONT_HERSHEY_DUPLEX,.55,(215,230,240),1,cv.LINE_AA)
        for j,pitch in enumerate([0,30,60,80,110,150]):
            k=next(k for k,t in enumerate(rows) if t['index']==i and t['pitch']==pitch and t['yaw']==(45 if j in (2,4) else 0))
            im,_=scene(0,[(k,(-10 if j==0 else 7),117 if i in (0,3) or i>=10 else 81,144,108)],True)
            x,y=155+j*154,i*100+15
            sheet[y:y+96,x:x+151]=cv.resize(im[44:172,44:244],(151,96),interpolation=cv.INTER_AREA)
    cv.imwrite(str(out/'GLB-views.jpg'),sheet,[cv.IMWRITE_JPEG_QUALITY,94])
if __name__=='__main__':
    preview()
    generate()
