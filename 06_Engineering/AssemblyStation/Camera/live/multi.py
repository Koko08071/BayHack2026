"""Separate touching pieces before classifying each proposal, for intake only.
Image coordinates use the 640 x 360 working frame. Output uses camera pixels.
"""
from pathlib import Path
from itertools import combinations
from math import hypot
import cv2 as cv
import numpy as np

CLASSES = ('other', 'shell', 'base', 'keys', 'wheel', 'dial', 'cap', 'axle', 'twin')
MODEL = Path(__file__).with_name('multi.xml.gz')
_forest = None

def contours(mask):
    return cv.findContours(mask, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)[0]

def peaks(mask, minimum, nominal):
    # A connected blob may contain several discs. The local maxima still
    # provide separate centres even where the rims touch.
    filled = np.zeros_like(mask)
    cv.drawContours(filled, contours(mask), -1, 255, -1)
    dt = cv.GaussianBlur(cv.distanceTransform(filled, cv.DIST_L2, 5), (5, 5), 1)
    y, x = np.where((dt == cv.dilate(dt, np.ones((13, 13), np.uint8))) & (dt >= minimum))
    found = []
    for i in np.argsort(-dt[y, x]):
        a,b,r = int(x[i]),int(y[i]),float(dt[y[i],x[i]])
        if not any(hypot(a-u,b-v)<1.12*s for u,v,s in found):
            found.append((a,b,r))
        if len(found)>=16:
            break
    # A rim partially covered by a neighbour may have no distance maximum.
    # Recover missing arcs in compact connected clusters at desktop scale.
    if any(cv.contourArea(c)>2.2*np.pi*nominal**2 for c in contours(mask)):
        rings=cv.HoughCircles(cv.GaussianBlur(mask,(5,5),.9),cv.HOUGH_GRADIENT,
                             1.2,int(nominal*1.22),param1=88,param2=14 if nominal<20 else 15,
                             minRadius=int(.8*nominal),maxRadius=int(1.18*nominal))
        if rings is not None:
            for a,b,r in np.rint(rings[0]).astype(int).tolist():
                if any(hypot(a-u,b-v)<.95*nominal for u,v,_ in found):continue
                found.append((a,b,r))
    return found, dt

def proposals(bgr):
    hsv = cv.cvtColor(bgr, cv.COLOR_BGR2HSV)
    pink = cv.inRange(hsv,(144,75,47),(179,255,255))
    green = cv.inRange(hsv,(24,90,50),(86,255,255))
    orange = cv.inRange(hsv,(2,148,85),(21,255,255))
    faces, thickness = peaks(pink, 14, 27)
    discs,_ = peaks(green, 6, 19)
    # A side-on disc often has several local maxima along a single narrow rim.
    for c in contours(green):
        (x,y),wh,_=cv.minAreaRect(c)
        if 11<min(wh)<24 and 27<max(wh)<49 and max(wh)>1.6*min(wh) and cv.contourArea(c)>.54*wh[0]*wh[1]:
            discs=[p for p in discs if cv.pointPolygonTest(c,p[:2],False)<0]
            discs.append((round(x),round(y),min(wh)/2))
    out = []
    def put(source,box,shape,extra=(),pair=()):
        x,y,w,h = box
        feat=[int(source==k) for k in ('pink','green','orange')]
        feat.extend(shape)
        feat.extend(extra)
        feat.extend([0.]*(23-len(feat)))
        out.append((source,box,feat,pair))
    # Intact outside outlines also provide proposals for hollow or covered faces.
    for c in contours(pink):
        (_, _),wh,_=cv.minAreaRect(c)
        w,h=sorted(wh)
        if w>30 and 1.43*w<h<2.5*w and cv.contourArea(c)>.30*w*h:
            x,y,bw,bh=cv.boundingRect(c)
            put('pink',(x,y,bw,bh),[h/w,1,w/2,0,0,0])
    for a,b in combinations(faces,2):
        x,y,r=a
        u,v,s=b
        d=hypot(x-u,y-v)
        k=(r+s)*.5
        if not 1.25*k<d<2.55*k or min(r,s)<.66*k:
            continue
        t=np.linspace(.25,.75,13)
        mid=thickness[np.rint(y+t*(v-y)).astype(int),np.rint(x+t*(u-x)).astype(int)]/k
        if mid.min()<.18:
            continue
        l,top=min(x-r,u-s),min(y-r,v-s)
        w,h=max(x+r,u+s)-l,max(y+r,v+s)-top
        put('pink',(l,top,w,h),[d/k,min(r,s)/max(r,s),k,mid.min(),mid.mean(),mid.max()],pair=(a,b))
    # Orange pixels on a green disc are features, not additional loose items.
    def orange_blobs(mask):
        blobs=[]
        for c in contours(mask):
            area=cv.contourArea(c)
            if area<8:continue
            rect=cv.minAreaRect(c)
            (x,y),(w,h),angle=rect
            if min(w,h)<1:continue
            blobs.append((x,y,max(w,h),min(w,h),area,rect))
        return blobs
    blobs=orange_blobs(orange)
    # A side view shows a narrow shaded band. Keep its full width, including
    # the offset peg on a dial, without relaxing the free-part threshold.
    shaded=cv.inRange(hsv,(1,108,74),(22,255,255))
    lips=orange_blobs(shaded)
    # A partly hidden disc can shift an arc fit towards a neighbouring rim.
    # Refine that centre using a long orange inset bracketed by green.
    for u,v,l,s,area,_ in blobs:
        if not (20<l<57 and 2.1<l/s<3.45 and area>.55*l*s):continue
        radius=.61*l
        angle=np.arange(32)*(np.pi/16)
        xx=np.clip(np.rint(u+np.cos(angle)*.8*radius).astype(int),0,green.shape[1]-1)
        yy=np.clip(np.rint(v+np.sin(angle)*.8*radius).astype(int),0,green.shape[0]-1)
        if np.count_nonzero(green[yy,xx])<12:continue
        discs=[p for p in discs if hypot(p[0]-u,p[1]-v)>radius]
        discs.append((round(u),round(v),radius))
    for x,y,r in discs:
        if r>53:continue
        side=r<11.5
        radius=18 if side else r*1.1
        nearby=[o for o in (lips if side else blobs) if hypot(x-o[0],y-o[1])<radius*.97]
        if not nearby:continue
        o=max(nearby,key=lambda b:b[4])
        u,v,l,s,area,_=o
        # Normalized radial distribution distinguishes a centre post, a bar,
        # a dial and a four-button face. Side views retain the offset of the lip.
        left,top=max(0,int(x-radius)),max(0,int(y-radius))
        patch=(shaded if side else orange)[top:int(y+radius)+1,left:int(x+radius)+1]
        py,px=np.nonzero(patch)
        radial=np.hypot(px+left-x,py+top-y)/radius
        rings=np.histogram(radial,bins=np.linspace(0,1,8))[0]/(radius*radius)
        visible=sum(1 for b in nearby if b[4]>.04*radius**2)
        shape=[l/radius,s/radius,r,area/radius**2,s/l,hypot(u-x,v-y)/radius]
        extra=[visible,len(nearby),sum(b[4] for b in nearby)/radius**2,*rings,s/r,s/l,area/(s*l)]
        put('green',(x-radius,y-radius,radius*2,radius*2),shape,extra)
    for x,y,l,s,area,rect in blobs:
        if not 10<l<74 or s<2.6 or area<34:continue
        if area<.5*l*s:continue
        if any(hypot(x-u,y-v)<(18 if r<11.5 else 1.12*r) for u,v,r in discs):continue
        corners=cv.boxPoints(rect)
        a,b=corners.min(axis=0)
        w,h=np.ptp(corners,axis=0)
        shape=[l,s,area,area/(l*s),s/l,area/(l*l)]
        put('orange',(a,b,w,h),shape,pair=rect)
    return out

def split_axes(rect):
    (x,y),(w,h),angle=rect
    axis=0 if w<h else 1
    half=[w,h]
    half[axis]*=.49
    t=np.deg2rad(angle+axis*90)
    dx,dy=np.cos(t)*half[axis]/2,np.sin(t)*half[axis]/2
    for sign in (-1,1):
        c=cv.boxPoints(((x+sign*dx,y+sign*dy),tuple(half),angle))
        yield (*c.min(axis=0),*np.ptp(c,axis=0))

def detect(im,forest):
    regions=proposals(im)
    if not regions:return []
    votes=forest.getVotes(np.float32([row[2] for row in regions]),0)
    result=[]
    links=[]
    for (source,box,_,pair),row in zip(regions,votes[1:]):
        j=int(row.argmax())
        p=float(row[j]/row.sum())
        kind=CLASSES[int(votes[0,j])]
        if p<.55 or kind=='other':continue
        if source=='pink' and kind=='shell':
            links.append((p,box,pair))
        elif source=='orange' and kind=='twin':
            result.extend(('axle',b,p) for b in split_axes(pair))
        elif (source=='green' and kind in ('base','keys','wheel','dial')) or (source=='orange' and kind in ('axle','cap')):
            result.append((kind,box,p))
    # A lobe can belong to only one shell. Choose the best non-conflicting
    # pair of links (the kit has two shells).
    if links:
        def apart(a,b):
            x,y,w,h=a
            u,v,l,m=b
            return hypot(x+w/2-u-l/2,y+h/2-v-m/2)>.42*max(w,h,l,m)
        options=[(p,[(p,b,a)]) for p,b,a in links]
        for a,b in combinations(links,2):
            if apart(a[1],b[1]) and not set(a[2]).intersection(b[2]):
                options.append((a[0]+b[0],[a,b]))
        for p,b,_ in max(options,key=lambda t:t[0])[1]:
            result.append(('shell',b,p))
    return [[k,*[round(float(v)) for v in box],round(p,3)] for k,box,p in result]

def batch_report(im):
    global _forest
    if _forest is None:
        if not MODEL.exists():return None
        _forest=cv.ml.RTrees_load(str(MODEL))
    # Include a margin to avoid classifying a part sliced by the dashed guide.
    x0,y0=152,48
    roi=im[y0:312,x0:488]
    rows=detect(roi,_forest)
    return [[k,2*(x+x0),2*(y+y0),2*w,2*h,p] for k,x,y,w,h,p in rows]
