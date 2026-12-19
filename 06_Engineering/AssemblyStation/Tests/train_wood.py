"""Rebuild the warm-worktop model. Pass a directory containing the five supplied PNGs."""
from pathlib import Path
import sys,json
import cv2 as cv,numpy as np
from glb_views import view,combo,clouds
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'Camera/live'))
import wood
cv.setNumThreads(1)
cv.setRNGSeed(409)
rng=np.random.default_rng(19507)
source=Path(sys.argv[1]) if len(sys.argv)>1 else root/'Tests/wood-samples'
def supplied(key):
    f=next(source.glob('*'+key+'*.png'))
    return cv.imdecode(np.fromfile(f,np.uint8),1)
top=supplied('b58c0a70')
sheet=supplied('a77e0aea')
edge=supplied('e73132ba')
# The raised buttons and offset knob can resemble a cap when seen edge-on.
sides=[(4,edge[135:308,598:765]),(2,edge[299:466,683:818])]
background=top[5:202,115:636]
swatches=[top[219:429,336:532],supplied('2f310741')[:227,57:228],supplied('c0edc997')[70:287,58:289]]
pieces=[(0,310,469,747,731),(1,566,269,764,445),(2,106,475,290,666),
        (3,115,271,300,454),(4,330,273,511,449),(5,139,112,289,263),(6,402,115,484,249)]
templates=[(j,wood.masks(sheet[y:v,x:u])) for j,x,y,u,v in pieces]
templates.extend((7,wood.masks(c)) for c in swatches)
templates.extend((j,wood.masks(c)) for j,c in sides)
def bg():
    x=int(rng.integers(background.shape[1]-112));y=int(rng.integers(background.shape[0]-112))
    return background[y:y+112,x:x+112].copy()
def render(mask,angle,size):
    im=bg()
    h,w=mask.shape
    A=cv.getRotationMatrix2D((w/2,h/2),angle,size/max(w,h))
    A[:,2]+=[56-w/2,56-h/2]
    lab=cv.warpAffine(mask,A,(112,112),flags=cv.INTER_NEAREST)
    palette=np.array([[0,0,0],[129,62,184],[59,159,150],[90,162,249]],float)
    if rng.random()<.4:palette[2:]=[[25,141,120],[33,104,219]]
    palette+=rng.uniform(-13,13,(4,3))
    shadow=cv.warpAffine(np.uint8(lab!=0),np.float32([[1,0,6],[0,1,5]]),(112,112))>0
    im[shadow]=im[shadow]*.77
    im[lab>0]=np.clip(palette[lab[lab>0]],0,255)
    if rng.random()<.26:
        cv.circle(im,(int(rng.integers(30,80)),int(rng.choice([48-size*.43,64+size*.43]))),int(rng.integers(4,11)),(126,152,203),-1)
    im=np.clip(im.astype(float)*rng.uniform(.71,1.09)+rng.uniform(-5,5),0,255).astype('uint8')
    return cv.GaussianBlur(im,(3,3),rng.uniform(.33,.8))
def describe(im):
    m=wood.masks(im)
    parts=list(wood.components(m))
    if not parts:return None
    return wood.descriptor(max(parts,key=lambda p:np.count_nonzero(p[4]))[4])
def train():
    X,Y,T,U=[],[],[],[]
    for j,ids in enumerate([(0,3),(1,),(2,),(4,),(5,),(6,),(7,),(8,)]):
        for held in [False,True]:
            for yaw in (range(11,360,45) if held else range(0,360,24)):
                for ang in (range(5,108,15) if held else range(0,111,10)):
                    for k in ids:
                        mask=view(combo if k==8 else clouds[k],yaw,ang)
                        for _ in range(2 if held else 4):
                            f=describe(render(mask,rng.uniform(0,360),rng.uniform(33,74)))
                            if f is not None:
                                (T if held else X).append(f)
                                (U if held else Y).append(j)
        print(wood.classes[j],Y.count(j),flush=True)
    synth=len(X)
    for j,mask in templates:
        for _ in range(250):
            f=describe(render(mask,rng.uniform(0,360),rng.uniform(32,78)))
            if f is not None:X.append(f);Y.append(j)
    # Reproduce the loss of edge detail after the USB camera's JPEG transfer.
    for j,img in [(7,c) for c in swatches]+sides:
        for _ in range(220):
            part=img.copy()
            h,w=part.shape[:2]
            a=cv.getRotationMatrix2D((w/2,h/2),rng.uniform(0,360),rng.uniform(36,76)/max(w,h))
            a[:,2]+=[56-w/2,56-h/2]
            tile=bg()
            cv.warpAffine(part,a,(112,112),tile,borderMode=cv.BORDER_TRANSPARENT)
            tile=cv.convertScaleAbs(tile,alpha=rng.uniform(.73,1.11),beta=rng.uniform(-6,7))
            tile=cv.imdecode(cv.imencode('.jpg',tile,[cv.IMWRITE_JPEG_QUALITY,int(rng.integers(72,97))])[1],1)
            f=describe(tile)
            if f is not None:X.append(f);Y.append(j)
    model=cv.ml.RTrees_create()
    model.setMaxDepth(15)
    model.setMinSampleCount(4)
    model.setTermCriteria((cv.TERM_CRITERIA_MAX_ITER,100,0))
    model.train(np.float32(X),cv.ml.ROW_SAMPLE,np.int32(Y))
    model.save(str(wood.MODEL))
    pred=model.predict(np.float32(T))[1].ravel().astype(int)
    matrix=np.zeros((8,8),int);np.add.at(matrix,(U,pred),1)
    report=dict(classes=wood.classes,training=len(X),glb=synth,photo_augmented=len(X)-synth,
        heldout=len(T),accuracy=float(np.mean(pred==U)),confusion=matrix.tolist())
    print(report)
    (root/'Tests/wood-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))

if __name__=='__main__':train()
