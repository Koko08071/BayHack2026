"""Reproducible reference views for handheld keys and the reverse controls."""
from augment_pins import out,read,wood,bg,images
import numpy as np,cv2 as cv,json,poses
cv.setNumThreads(1)
controls=[(15,read('44b14f1d')[21:346,32:505]),(14,read('62f3b3fe')[505:874,643:915]),
          (14,read('b6ffabd7')[33:291,19:519])]
def control_images(held):
    rng=np.random.default_rng(2554+held)
    for src,(kind,pic) in enumerate(controls):
        h,w=pic.shape[:2]
        for roll in range(2 if held else 0,360,12 if held else 5):
            for size in ([103,127,146,164] if held else [87,108,120,138,153,172]):
                a=cv.getRotationMatrix2D((w/2,h/2),roll,size/max(w,h))
                a[:,2]+=[144-w/2+rng.uniform(-27,27),108-h/2+rng.uniform(-6,6)]
                im=bg.copy()
                cv.warpAffine(pic,a,(288,216),im,borderMode=cv.BORDER_TRANSPARENT)
                im=cv.convertScaleAbs(im,alpha=rng.uniform(.75,1.12),beta=rng.uniform(-5,5))
                if rng.random()<.31:im=cv.GaussianBlur(im,(3,3),.56)
                raw=cv.imencode('.jpg',im,[cv.IMWRITE_JPEG_QUALITY,int(rng.integers(78,96))])[1]
                yield src,kind,roll,raw
def main():
    folder=out/'controls';folder.mkdir(exist_ok=True)
    X=[];Y=[]
    for held in (False,True):
        with (folder/('test.jsonl' if held else 'train.jsonl')).open('w') as f:
            for n,(i,kind,r,raw) in enumerate(control_images(held)):
                file=('test' if held else 'train')+f'-{n:04}.jpg'
                (folder/file).write_bytes(raw)
                f.write(json.dumps(dict(file=file,index=kind,roll=r,source=i))+'\n')
                if held:continue
                mask=wood.masks(cv.imdecode(raw,1))
                m=max(wood.components(mask),key=lambda a:np.count_nonzero(a[4]==1))[4]
                X.append(poses.describe(m,wood.descriptor(m))[0]);Y.append(poses.KINDS.index('m'+str(kind-8)))
    np.savez_compressed(out/'control-features.npz',X=np.float32(X),Y=np.int32(Y))
    print(len(Y),'control training samples')
if __name__=='__main__':main()
