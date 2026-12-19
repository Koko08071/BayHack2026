"""Local second opinion for separate controller parts on the warm worktop."""
from pathlib import Path
import cv2 as cv
import numpy as np
from views import features, classes
import poses

MODEL = Path(__file__).with_name('wood-views.xml.gz')
_forest = None

def masks(bgr):
    h,s,v=cv.split(cv.cvtColor(bgr,cv.COLOR_BGR2HSV))
    b,g,r=[c.astype(np.int16) for c in cv.split(bgr)]
    m=np.zeros(h.shape,np.uint8)
    m[(h>=144)&(h<179)&(s>=74)&(v>46)]=1
    m[(h>=24)&(h<=83)&(s>=83)&(g-b>36)&(v>=55)]=2
    # Bright amber highlights are less saturated than in the original studio.
    # Reject skin and pale wood before fitting the relative cap and base shapes.
    m[(h<=21)&(s>=119)&(v>=85)&(r-g>=33)&((g-b>=20)|(s>=185))]=3
    return m

def components(mask):
    merged=cv.morphologyEx(np.uint8(mask!=0),cv.MORPH_CLOSE,np.ones((5,5),np.uint8))
    _,labels,stats,_=cv.connectedComponentsWithStats(merged)
    for i,(x,y,w,h,a) in enumerate(stats[1:],1):
        if a<36 or max(w,h)<10:continue
        crop=mask[y:y+h,x:x+w].copy()
        crop[labels[y:y+h,x:x+w]!=i]=0
        yield int(x),int(y),int(w),int(h),crop

def descriptor(m):
    f=features(m)
    if f is None:return None
    gg,oo=(np.column_stack(np.nonzero(m==i)).astype('float32') for i in [2,3])
    if min(len(gg),len(oo))<5:return f+[0.]*9
    gc,(gw,gh),_=cv.minAreaRect(gg)
    oc,(ow,oh),_=cv.minAreaRect(oo)
    scale=max(1,gw,gh)
    d=np.subtract(oc,gc)
    _,axes=cv.PCACompute(gg,mean=None)
    delta=np.abs(axes@d)/scale
    spans=np.ptp(oo@axes.T,axis=0)/scale
    return f+[max(ow,oh)/scale,min(ow,oh)/scale,min(gw,gh)/scale,
              *delta,*spans,len(oo)/max(1,ow*oh),len(gg)/max(1,gw*gh)]

def predict(roi,forest=None,*,assemblies=None,mask=None,occlusion=True,batch=None):
    global _forest
    if forest is None:
        if _forest is None:
            if not MODEL.is_file():return []
            _forest=cv.ml.RTrees_load(str(MODEL))
        forest=_forest
    result=[]
    if mask is None:mask=masks(roi)
    regions=list(components(mask))
    for x,y,w,h,m in regions:
        # Ignore anything clipped by the boundary. A partial ring is ambiguous.
        if min(x,y,roi.shape[1]-x-w,roi.shape[0]-y-h)<2:continue
        f=descriptor(m)
        if f is None:continue
        labels,votes=forest.getVotes(np.float32([f]),0)
        j=int(votes.argmax())
        k=classes[int(labels[j])]
        p=float(votes[j])/max(1,float(votes.sum()))
        recovered=False
        green,orange,pink=[np.count_nonzero(m==i) for i in (2,3,1)]
        if assemblies is not None:
            view,score,ends,(alt,confidence)=poses.infer(m,f,occlusion)
            # Only recover an uncertain view. A hand or a loose overlay is
            # never evidence of seating, even with a high classifier vote.
            if (pink>=430 and confidence>=.78 and alt in ('m5','m6','m7','m8')
                    and (score<.78 or view in ('hidden','shell','m4'))
                    and poses.seated(alt,ends,m)):
                view,score=alt,confidence
            if pink>=430 and score>=.78 and poses.seated(view,ends,m):
                assemblies.append([view,352+2*x,144+2*y,2*w,2*h,round(score,3)])
            # Prefer the original calibrated labels. Use the rendered views
            # to recover uncertain loose parts, still applying all colour gates.
            if p<.64 and view in classes and score>=.86:
                k,p=view,score
            # One hand cutting through a part can create multiple independent
            # fragments. A supplemental vote is allowed on one intact proposal
            # only. Multi-part recognition stays with the instance detector.
            if (len(regions)==1 and confidence>=.85 and alt in classes and alt!='stick'
                    and p<.85 and (p<.64 or k==alt or confidence>=.92)):
                if alt in ('axle','cap'):
                    # The centre of a dial exposed through a finger is not a cap.
                    sat=cv.cvtColor(roi[y:y+h,x:x+w],cv.COLOR_BGR2HSV)[:,:,1]
                    core=np.count_nonzero((m==3)&(sat>=158))
                    ratio=f[0]
                    if (confidence>=.92 and not pink and green<4 and core>=max(18,.43*orange)
                            and ((alt=='axle' and .12<ratio<.51 and 14<=max(w,h)<=62)
                                 or (alt=='cap' and ratio>.65 and orange>=180))):
                        k,p=alt,confidence
                elif alt=='keys':
                    if f[26]>=3:
                        k,p=alt,confidence
                        recovered=True
                elif alt!='shell' or pink>=550:
                    k,p=alt,confidence
                    recovered=True
        if p<.64:continue
        if k=='shell':
            if pink<430: continue
        elif k in ('cap','axle'):
            if green>35 or pink>45 or orange<42 or max(w,h)>90:continue
        else:
            if green<80 or orange<9 or pink>max(30,.12*green) or not 17<=max(w,h)<=150:continue
            if k=='stick':
                # Require broad round cap or a displaced lip parallel to the rim.
                wide,narrow,base,along,across,length,thick,fill,_=f[-9:]
                top=(.68<=wide<=1.16 and narrow>.43 and along<.25 and across<.4
                     and orange>.62*green and fill>.48)
                side=(.37<length<1.12 and thick<.45 and across>.25 and along<.24
                      and .24<base<1.08 and orange>.046*green)
                if not(top or side):continue
        box=[k,352+2*x,144+2*y,2*w,2*h,round(p,3)]
        if recovered and batch and len(batch)==1:
            reconcile(batch,box)
        result.append(box)
    return result


def reconcile(batch,box):
    # The batch proposal can describe just the orange face of a larger green
    # module. Correct its label only when both detectors locate the same item.
    name,x,y,w,h,score=box
    kind,u,v,a,b,prior=batch[0]
    if name not in ('base','wheel','dial','keys') or name==kind:return
    weak=prior<.68 and score-prior>.2 and kind in ('base','wheel','dial','keys')
    inset=kind=='cap' and name=='dial' and score>=.96 and a<=1.1*w and b<=1.1*h
    if not (weak or inset):return
    dx=max(0,min(x+w,u+a)-max(x,u))
    dy=max(0,min(y+h,v+b)-max(y,v))
    if dx*dy>=.7*min(w*h,a*b) and abs(x+w/2-u-a/2)<.26*w and abs(y+h/2-v-b/2)<.26*h:
        batch[0]=box.copy()

def pin_view(roi):
    # Measure the waist in the housing's own axes. The end sockets and an
    # axle resting lengthwise on the worktop are outside this geometry.
    h,s,v=cv.split(cv.cvtColor(roi,cv.COLOR_BGR2HSV))
    pink=np.uint8((h>=144)&(h<179)&(s>=65)&(v>46))
    orange=np.uint8((h<=21)&(s>=115)&(v>=91))
    pink=cv.morphologyEx(pink,cv.MORPH_CLOSE,np.ones((5,5),np.uint8))
    shells=[c for c in cv.findContours(pink,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)[0]
            if cv.contourArea(c)>750]
    if len(shells)!=1:return None
    c=shells[0]
    left,top,w,h=cv.boundingRect(c)
    if min(left,top,roi.shape[1]-left-w,roi.shape[0]-top-h)<2:return None
    (x,y),(a,b),angle=cv.minAreaRect(c)
    span=max(a,b)
    if span<66 or not .37*span<min(a,b)<.72*span:return None
    theta=np.deg2rad(angle+(90 if a<b else 0))
    co,si=np.cos(theta),np.sin(theta)
    pins=[]
    _,_,boxes,centers=cv.connectedComponentsWithStats(orange)
    for (_,_,pw,ph,n),(u,v) in zip(boxes[1:],centers[1:]):
        dx,dy=(u-x)/span,(v-y)/span
        along,cross=dx*co+dy*si,dy*co-dx*si
        if abs(along)>.09 or abs(cross)>.164:continue
        if not .0013*span**2<n<.014*span**2 or n<10 or max(pw,ph)>.171*span:continue
        if min(pw,ph)<.34*max(pw,ph) or n<.36*pw*ph:continue
        # A raised shaft occludes its own pink rim in the oblique view.
        depth=cv.pointPolygonTest(c,(float(u),float(v)),True)
        if depth<-.5*max(pw,ph):continue
        pins.append((along,cross,n,depth))
    if len(pins)==2:
        (u,v,n,d1),(r,t,m,d2)=pins
        if max(d1,d2)<0:return None
        if abs(u-r)>.072 or not .089<abs(v-t)<.219 or min(n,m)<.26*max(n,m):return None
        if abs(v+t)>.18:return None
    elif len(pins)!=1:return None
    elif pins[0][3]<0:
        # If the rim is interrupted, require pink on both sides of the
        # socket along the long axis. A loose shaft beside it fails this.
        along,cross,_,depth=pins[0]
        if depth<-.045*span:return None
        for sign in (-1,1):
            off=along+sign*.085
            u=int(round(x+span*(off*co-cross*si)))
            v=int(round(y+span*(off*si+cross*co)))
            if not pink[v-2:v+3,u-2:u+3].any():return None
    return ['m'+str(1+len(pins)),352+2*left,144+2*top,2*w,2*h]
