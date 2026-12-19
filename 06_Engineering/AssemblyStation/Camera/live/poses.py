"""A shared classifier for the 9 GLB instances and their 8 fitted poses."""
from pathlib import Path
from functools import lru_cache
import cv2 as cv
import numpy as np

KINDS=('shell','wheel','dial','base','keys','cap','axle','stick','m2','m3','m4','m5','m6','m7','m8','hidden')
MODEL=Path(__file__).with_name('poses.xml.gz')

@lru_cache(maxsize=1)
def load():
    return cv.ml.RTrees_load(str(MODEL))

def describe(mask,features):
    # The same descriptor for both proposal and training. Orient the assembly
    # with its longest axis horizontal, folding end order for camera rotation.
    y,x=np.nonzero(mask==1)
    if len(x)<160:
        return features+[0.]*22,[]
    p=np.column_stack((x,y)).astype('float32')
    (cx,cy),(a,b),angle=cv.minAreaRect(p)
    span=max(a,b,1)
    rad=np.deg2rad(angle+(90 if a<b else 0))
    co,si=np.cos(rad),np.sin(rad)
    y,x=np.nonzero((mask==2)|(mask==3))
    u=((x-cx)*co+(y-cy)*si)/span
    v=((y-cy)*co-(x-cx)*si)/span
    col=mask[y,x];area=span*span
    ends=[]
    for sign in (-1,1):
        side=(sign*u>.095)&(sign*u<.48)&(np.abs(v)<.34)
        green=side&(col==2)
        orange=side&(col==3)
        ng,no=np.count_nonzero(green),np.count_nonzero(orange)
        if no>=5:
            o=np.column_stack((x[orange],y[orange])).astype('float32')
            _,(w,h),_=cv.minAreaRect(o)
            length=max(w,h,1);ratio=min(w,h)/length
            binary=np.zeros_like(mask);binary[y[orange],x[orange]]=1
            n,_,stats,_=cv.connectedComponentsWithStats(binary)
            blobs=sorted((int(z) for z in stats[1:,4] if z>=max(3,.04*no)),reverse=True)
            count=len(blobs);dominant=max(blobs,default=0)/no
        else:length=ratio=dominant=count=0
        ends.append([ng/area,no/area,length/span,ratio,count,dominant,
                     abs(float(u[side].mean())) if ng+no else 0.,
                     abs(float(v[side].mean())) if ng+no else 0.,
                     no/max(1,ng+no)])
    ends.sort(key=lambda r:(r[4],r[1],r[0]),reverse=True)
    center=(np.abs(u)<=.095)&(col==3)
    return features+[min(a,b)/span,len(p)/area,np.count_nonzero(center)/area,
                     float(np.ptp(v[center])) if center.any() else 0.,*ends[0],*ends[1]],ends

def classify(data,model):
    labels,votes=model.getVotes(data,0)
    j=int(votes.argmax())
    return KINDS[int(labels[j])],float(votes[j])/max(1,float(votes.sum()))

OCCLUSION=MODEL.with_name('occlusion.xml.gz')

@lru_cache(maxsize=1)
def occlusion_model():
    return cv.ml.RTrees_load(str(OCCLUSION)) if OCCLUSION.is_file() else None

def infer(mask,features,occlusion=True):
    f,ends=describe(mask,features)
    row=np.float32([f])
    primary=classify(row,load())
    second=occlusion_model() if occlusion else None
    rescue=classify(row,second) if second is not None else ('hidden',0.)
    return *primary,ends,rescue

def button_centers(mask):
    # JPEG can bridge adjacent orange buttons. Count thick local maxima,
    # not the number of connected orange islands.
    orange=np.uint8(mask==3)
    d=cv.distanceTransform(orange,cv.DIST_L2,5)
    peak=float(d.max())
    if peak<1.6:return False
    maxima=np.uint8((d>=max(.55*peak,1.5))&(d==cv.dilate(d,np.ones((5,5),np.uint8))))
    _,_,_,centers=cv.connectedComponentsWithStats(maxima)
    points=[]
    for x,y in centers[1:]:
        if all(np.hypot(x-u,y-v)>1.45*peak for u,v in points):
            points.append((x,y))
    if not 3<=len(points)<=5:return False
    pts=np.float32(points)
    # Exclude bars and a row of loose shafts.
    _,(w,h),_=cv.minAreaRect(pts)
    if min(w,h)<1.2*peak or max(w,h)>6*peak:return False
    x,y=pts.mean(0)
    py,px=np.nonzero(mask==1)
    if len(px)<350:return False
    # Pink housing must wrap the key cluster, not touch just one edge.
    angles=np.arctan2(py-y,px-x)
    return len(np.unique(np.floor((angles+np.pi)*(12/np.pi))))>=15

def seated(kind,ends,mask=None):
    # Never pass a covered face merely because the preceding step was known.
    if len(ends)!=2:return False
    def module(r):
        g,o,length,aspect,count,major,x,y,fraction=r
        return g>.011 and o>.003 and .145<x<.37 and y<.162 and .072<length<.38 and fraction<.82
    def keys(r):return module(r) and 3<=r[4]<=5 and r[5]<.58
    def bar(r):return module(r) and r[3]<.51 and r[5]>.74 and r[2]>.15
    def disc(r):return module(r) and r[3]>.47 and r[5]>.72 and r[8]>.27
    a,b=ends
    if kind=='m7' and mask is not None and b[0]+b[1]<.004:
        valid=a[0]>.012 and a[1]>.005 and .145<a[6]<.36 and a[7]<.23 and .17<a[8]<.66
        return valid and button_centers(mask)
    if kind in ('m5','m7'):
        return (bar(a) if kind=='m5' else keys(a)) and b[0]+b[1]<.004
    if kind not in ('m6','m8'):return False
    first=bar if kind=='m6' else keys
    return (first(a) and disc(b)) or (first(b) and disc(a))
