"""Pose augmentations from labeled captures. Discard overlay pixels before assembly."""
from pathlib import Path
import cv2 as cv,numpy as np,sys,json
from collections import Counter
root=Path(__file__).resolve().parents[1]
out=root.parent/'Wood360'
sys.path.insert(0,str(root/'Camera/live'))
import wood
cv.setNumThreads(1)
def read(k):return cv.imdecode(np.fromfile(root/'Tests/wood-samples'/(k+'.png'),np.uint8),1)
src=[(10,read('8613f914')[146:501,124:536]),(10,read('0dcceffb')[314:955,213:843]),
     (11,read('f5850e72')[50:331,44:483]),(11,read('486a746b')[103:419,107:526]),
     (11,read('836797c9')[68:381,80:495]),(3,read('e73132ba')[287:605,209:631]),
     (12,read('03de21dd')[:325,30:550]),(11,read('655b9ed4')[92:418,52:465])]
bg=cv.resize(read('b58c0a70')[5:202,117:433],(288,216))
def images(held):
    rng=np.random.default_rng(822+held)
    for i,(kind,im) in enumerate(src):
        h,w=im.shape[:2]
        for roll in (range(3,360,10) if held else range(0,360,5)):
            for size in ([103,133,161] if held else [86,111,123,147,170]):
                a=cv.getRotationMatrix2D((w/2,h/2),roll,(size+rng.uniform(-5,5))/max(w,h))
                a[:,2]+=[144-w/2+rng.uniform(-22,22),108-h/2+rng.uniform(-7,7)]
                img=bg.copy()
                cv.warpAffine(im,a,(288,216),img,borderMode=cv.BORDER_TRANSPARENT)
                img=cv.convertScaleAbs(img,alpha=rng.uniform(.72,1.13),beta=rng.uniform(-6,6))
                if rng.random()<.4:img=cv.GaussianBlur(img,(3,3),.58)
                raw=cv.imencode('.jpg',img,[cv.IMWRITE_JPEG_QUALITY,int(rng.integers(73,96))])[1]
                yield i,kind,roll,raw
if __name__=='__main__':
    folder=out/'waist';folder.mkdir(exist_ok=True)
    for held in (False,True):
        stats=[Counter() for _ in src]
        with (folder/('test.jsonl' if held else 'train.jsonl')).open('w') as f:
            for n,(i,kind,r,raw) in enumerate(images(held)):
                file=('test' if held else 'train')+f'-{n:04}.jpg'
                (folder/file).write_bytes(raw)
                f.write(json.dumps(dict(file=file,index=kind,roll=r,source=i))+'\n')
                if held:stats[i][(wood.pin_view(cv.imdecode(raw,1)) or ['-'])[0]]+=1
        if held:print(stats)
