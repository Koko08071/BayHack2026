"""Synthetic overhead scenes for Plane-Steps, including asymmetric L plates."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'Camera/live'))
import cv2 as cv
import numpy as np
from plane_vision import detect, STAGES

palette=np.array([[34,30,32],[228,226,220],[52,208,248],[167,86,242],[236,142,69]],np.uint8)
def board():return np.full((216,288,3),31,np.uint8)
def stamp(im,i,cx=144,cy=108,pitch=17):
    template=STAGES[i][0]
    w=round(template.shape[1]*pitch/10);h=round(template.shape[0]*pitch/10)
    x,y=cx-w//2,cy-h//2
    im[y:y+h,x:x+w]=palette[cv.resize(template,(w,h),interpolation=cv.INTER_NEAREST)]
    if i in (5,6):
        for r in ([.5,1.5,2.5,5.5,6.5] if i==5 else [.5,1.5,2.5]):
            for dx in (-.5,.5):
                cv.circle(im,(cx+round(dx*pitch),y+round(r*pitch)),round(.27*pitch),(162,164,166),2)
    if i in (11,12):
        for dx in ((-.5,.5) if i==11 else (0,)):
            cv.circle(im,(cx+round(dx*pitch),y+round(pitch*1.5)),round(.27*pitch),(135,43,186),2)
def loose(im,k,x,y,p=15):
    from plane_vision import PLAN,COLORS
    _,_,c,w,h=PLAN["parts"][k]
    im[y:y+h*p,x:x+w*p]=palette[COLORS.index(c)]
    if k=="corner":im[y:y+p,x+p:x+2*p]=31
def verify():
    assert detect(board())==(True,[])
    assert detect(255-board())==(False,[])
    for p in (13,17,21):
        for i in range(1,16):
            im=board();stamp(im,i,pitch=p)
            expected='white23' if i==1 else 'a'+str(i)
            raw=detect(im)[1]
            assert len(raw)==1 and raw[0][0]==expected,(p,i,raw)
    for batch in [['white23','white23','white23','tail','jumper'],['wing','curve','corner','slope','tile'],['curve','corner','tile','wing','jumper','slope']]:
        im=board()
        for i,k in enumerate(batch):loose(im,k,15+i%3*90,20+i//3*95)
        out=detect(im)[1]
        assert sorted(b[0] for b in out)==sorted(batch),(batch,out)
    print("45 stage images, 3 mixed batches, bright and empty checks OK")
if __name__=='__main__': verify()
