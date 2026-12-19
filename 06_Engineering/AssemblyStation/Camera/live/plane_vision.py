"""Overhead inspection for Plane-Steps. Nose towards operator, light desk or dark matte pad."""
import json
from pathlib import Path
import cv2 as cv
import numpy as np

PLAN=json.loads((Path(__file__).resolve().parents[2]/"Source/plane.json").read_bytes())
COLORS=["background","white","yellow","pink","blue"]


def templates():
    # Topmost occupied studs, in camera coordinates (tail at top).
    grid=np.zeros((7,10),np.uint8)
    result={}
    for i,step in enumerate(PLAN["steps"],1):
        key=step["kind"]
        _,_,color,w,h=PLAN["parts"][key]
        x=int(5+step["x"]-w/2)
        y=int(3.5+step["z"]-h/2)
        if key=="tile":
            # Half-stud offset for the centred tail tile, drawn below.
            pass
        else:
            for v in range(h):
                for u in range(w):
                    if key=="corner" and (u,v)==((1,0) if i==7 else (0,1)):continue
                    grid[y+v,x+u]=COLORS.index(color)
        rect=cv.boundingRect(grid)
        a,b,w,h=rect
        cells=grid[b:b+h,a:a+w]
        raster=np.repeat(np.repeat(cells,10,axis=0),10,axis=1)
        if i>=13:raster[:20,45-10*a:55-10*a]=4
        result[i]=(raster,w/h)
    return result


STAGES=templates()


def inspect_body(labels,gray):
    h,w=labels.shape
    if min(w,h)<24:return None
    errors=[]
    for i,(expected,ratio) in STAGES.items():
        if i<3 or i in (6,12) or abs(w/h/ratio-1)>.23:continue
        observed=cv.resize(labels,expected.shape[::-1],interpolation=cv.INTER_NEAREST)
        diff=(expected!=observed)
        area=np.count_nonzero(expected)
        # Distinct coloured regions must exist in the right part of the image.
        if any(np.count_nonzero((expected==c)&(observed==c))<.55*np.count_nonzero(expected==c)
               for c in (1,2,3,4) if np.any(expected==c)):continue
        if (np.count_nonzero(observed==4)>area*.012 and not np.any(expected==4)) or (
                np.count_nonzero(observed==3)>area*.02 and not np.any(expected==3)):continue
        errors.append((diff.sum()/area+.30*abs(w/h/ratio-1),i))
    if not errors:return None
    errors.sort()
    score,i=errors[0]
    if score>.21 or len(errors)>1 and errors[1][0]-score<.008:return None
    if i==5:
        # Nose cover and bare nose occupy the same two white rows. Check
        # the four stud rims against the exposed studs on the rear deck.
        pitch=h/7
        if pitch<9:return None
        edge=cv.magnitude(cv.Sobel(gray,cv.CV_32F,1,0),cv.Sobel(gray,cv.CV_32F,0,1))
        yy,xx=np.indices((h,w))
        def rims(rows):
            values=[]
            for r in rows:
                for dx in (-.5,.5):
                    radius=np.hypot(xx-w*.5-dx*pitch,yy-r*pitch)/pitch
                    values.append(float(edge[(radius>.18)&(radius<.39)].mean()))
            return np.median(values)
        deck=rims((.5,1.5,2.5))
        nose=rims((5.5,6.5))
        if deck<14:return None
        if nose<.48*deck:i=6
        elif nose<.64*deck:return None
    if i==11:
        # The jumper has the same outline and colour as the tail. Require a
        # central circular raised stud instead of assuming the next stage.
        pitch=h/7
        if pitch<9:return None
        x,y=w*.5,1.5*pitch
        yy,xx=np.indices((h,w))
        edge=cv.magnitude(cv.Sobel(gray,cv.CV_32F,1,0),cv.Sobel(gray,cv.CV_32F,0,1))
        def ring(cx):
            radius=np.hypot(xx-cx,yy-y)/pitch
            return float(edge[(radius>.19)&(radius<.40)].mean())
        center=ring(x)
        sides=(ring(x-pitch*.5)+ring(x+pitch*.5))*.5
        if center>max(22,1.18*sides):i=12
        elif sides<max(12,1.06*center):return None
    return 'a'+str(i)


# Features are learned from the objects themselves. Never include image
# coordinates or dashboard overlays in the model.
PROFILE = Path(__file__).with_name("plane-parts.json")
PROTOTYPES = json.loads(PROFILE.read_bytes()) if PROFILE.exists() else {}
KERNEL = np.ones((3,3),np.uint8)


def surface(hsv,mask,short,long):
    """Colour, dimensions and brightness variation inside an oriented face."""
    core=cv.erode(mask,KERNEL,borderType=cv.BORDER_CONSTANT,borderValue=0)>0
    if core.sum()<30:return None
    h,s,v=hsv[core].T
    return np.array([np.median(h),np.median(s),np.median(v),
                     np.percentile(v,90)-np.percentile(v,10),short,long],float)


def learned(features,choices):
    if features is None:return None
    scores=[]
    for key in choices:
        if key not in PROTOTYPES:continue
        mean,scale=PROTOTYPES[key]
        scores.append((np.max(np.abs(features-mean)/scale),key))
    scores.sort()
    if scores and scores[0][0]<1 and (len(scores)==1 or scores[1][0]-scores[0][0]>.18):
        return scores[0][1]
    return None


def segment(roi):
    hsv=cv.cvtColor(roi,cv.COLOR_BGR2HSV)
    hue,sat,val=cv.split(hsv)
    # Choose the backing material by its dominant intensity. A light desk
    # must not itself become a single huge white plate.
    dark=np.mean(val<123)>.5
    colors=np.zeros(hue.shape,np.uint8)
    if dark:
        white=(sat<64)&(val>=137)
    else:
        # Compare against the neutral desk and reject gray shadows.
        low=np.min(roi,axis=2)
        baseline=np.median(low)
        white=(sat<46)&(val>=135)&(low>baseline+16)
        white=cv.morphologyEx(white.astype(np.uint8),cv.MORPH_OPEN,KERNEL)>0
    colors[white]=1
    colors[(hue>=18)&(hue<=39)&(sat>52)&(val>=123)]=2
    colors[(hue>=144)&(hue<=179)&(sat>34)&(val>=97)]=3
    colors[(hue>=91)&(hue<=127)&(sat>59)&(val>=64)]=4
    return hsv,colors,dark


def components(colors):
    binary=cv.morphologyEx((colors>0).astype(np.uint8),cv.MORPH_CLOSE,KERNEL)
    contours=cv.findContours(binary,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)[0]
    for c in sorted(contours,key=lambda c:cv.boundingRect(c)[:2]):
        x,y,w,h=cv.boundingRect(c)
        if min(w,h)<7 or cv.contourArea(c)<84:continue
        mask=np.zeros((h,w),np.uint8)
        cv.drawContours(mask,[c],0,1,-1,offset=(-x,-y))
        yield c,(x,y,w,h),mask


def loose_kind(c,crop,mask,hsv,main):
    (cx,cy),(rw,rh),angle=cv.minAreaRect(c)
    short,long=sorted((rw+1,rh+1))
    aspect=long/short
    fill=cv.countNonZero((crop==main).astype(np.uint8))/(long*short)
    if short<7 or fill<.57 or aspect>3.36:return 'unknown'
    if main==1:
        if 2.65<=aspect and crop.shape[0]>crop.shape[1] and fill>.80:return 'a2'
        if 1.29<aspect<1.81 and fill>.76:return 'white23'
        if aspect<1.27:
            # Check the missing quadrant in part coordinates, not camera axes.
            x,y,_,_=cv.boundingRect(c)
            t=cv.getRotationMatrix2D((cx-x,cy-y),angle,1)
            t[:,2]+=[rw/2-cx+x,rh/2-cy+y]
            front=cv.warpAffine(crop,t,(round(rw+1),round(rh+1)),flags=cv.INTER_NEAREST)
            quadrants=[np.mean(r==1) for row in np.array_split(front,2) for r in np.array_split(row,2,axis=1)]
            if min(quadrants)<.34 and sum(q>.67 for q in quadrants)==3:return 'corner'
            if fill>.81:return 'curve'
    if fill>.69 and 1.55<aspect<2.52:
        if main==2:return 'wing'
        features=surface(hsv,mask,short,long)
        if main==4:
            match=learned(features,('tile','slope'))
            if match:return match
            # The outline alone is ambiguous. Keep the placement convention
            # for uncalibrated surfaces and the original dark-board kit.
            return 'slope' if crop.shape[1]>crop.shape[0] else 'tile'
        if main==3:
            match=learned(features,('tail','jumper'))
            if match:return match
            if short>=22:return 'tail'
            if short<=18:return 'jumper'
    return 'unknown'


def detect(roi,margin=0):
    """Only admit parts inside zone 5. Optional context resolves edge contacts."""
    hsv,colors,dark=segment(roi)
    h0,w0=colors.shape
    output=[]
    for c,(x,y,w,h),mask in components(colors):
        if x+w<=margin or y+h<=margin or x>=w0-margin or y>=h0-margin:continue
        crop=colors[y:y+h,x:x+w]*mask
        counts=np.bincount(crop.ravel(),minlength=5)
        main=int(np.argmax(counts[1:]))+1
        single=counts[main]>=.94*counts[1:].sum()
        view=hsv[y:y+h,x:x+w]
        if single:
            name=loose_kind(c,crop,mask,view,main)
        else:
            name=inspect_body(crop,view[:,:,2]) or 'unknown'
        if not dark and main==1 and single:
            # Suppress the edge of the table, watermark and light spill.
            if name=='unknown' and (cv.contourArea(c)<140 or cv.contourArea(c)<.54*w*h):continue
        if x<margin or y<margin or x+w>w0-margin or y+h>h0-margin or (
                not margin and (x==0 or y==0 or x+w==w0 or y+h==h0)):
            name='unknown'
        rect=[352+2*(x-margin),144+2*(y-margin),2*w,2*h]
        output.append([name,*rect])
    # Empty neutral desks are valid for the release check. A blown-out
    # sensor or covered lens must not count as evidence of removal.
    usable=bool(dark or np.mean(hsv[:,:,2]>=224)<.97 or output)
    return usable,output[:32]
