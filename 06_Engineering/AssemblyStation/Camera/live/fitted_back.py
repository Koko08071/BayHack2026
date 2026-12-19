"""Detect two individually visible controls seated on the same pink housing."""
from pathlib import Path
from functools import lru_cache
import cv2 as cv
import numpy as np

CACHE = Path(__file__).with_name('fitted-back.npz')
Y, X = np.mgrid[-24:25,-24:25]
R = np.hypot(X,Y) / 16
INNER = R <= 1.02
RING = (R > 1.06) & (R <= 1.39)
KERNEL = np.ones((3,3),np.uint8)


def contours(mask):
    return cv.findContours(mask,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)[0]


def colors(im):
    hsv = cv.cvtColor(im,cv.COLOR_BGR2HSV)
    pink = cv.inRange(hsv,(146,65,43),(178,255,255))
    green = cv.inRange(hsv,(26,65,40),(68,255,255))
    orange = cv.inRange(hsv,(4,125,80),(23,255,255))
    return cv.merge((pink,green,orange))


def faces(masks):
    """Rectify each rim independently before measuring the orange insert."""
    _,green,orange = cv.split(masks)
    for contour in contours(cv.morphologyEx(green|orange,cv.MORPH_CLOSE,KERNEL)):
        if cv.contourArea(contour) < 140:
            continue
        hull = cv.convexHull(contour)
        if len(hull) < 5:
            continue
        (x,y),(minor,diam),angle = cv.fitEllipse(hull)
        if not (18 <= diam <= 132 and minor >= .29*diam):
            continue
        affine = cv.getRotationMatrix2D((x,y),angle,1)
        affine *= np.array([[32/minor],[32/diam]])
        affine[:,2] += [24-x*32/minor,24-y*32/diam]
        p,g,o = cv.split(cv.warpAffine(masks,affine,(49,49)))
        if np.mean(g[INNER]>100) < .17:
            continue
        orange_pixels = (o>105) & INNER
        n,lab,stats,_ = cv.connectedComponentsWithStats(orange_pixels.astype(np.uint8))
        if n<2:
            continue
        areas = stats[1:,cv.CC_STAT_AREA]
        main = int(areas.argmax())
        insert = lab==main+1
        f = describe(insert,orange_pixels)
        if f is not None:
            yield f, (x,y,diam), cv.boundingRect(contour), float(np.mean(p[RING]>80))


def describe(insert,orange):
    y,x = np.nonzero(insert)
    if len(x)<30:
        return None
    minor,major = np.linalg.eigvalsh(np.cov(x,y))
    return np.float32([len(x)/800, np.sqrt(max(0,minor)/max(1,major)),
                       np.hypot(x.mean()-24,y.mean()-24)/16, len(x)/orange.sum(),
                       *(np.mean(insert[(R>=r)&(R<r+.2)]) for r in (0,.2,.4,.6,.8))])


@lru_cache(maxsize=1)
def model():
    with np.load(CACHE,allow_pickle=False) as data:
        return data['labels'],data['centers']


def classify(f):
    labels,centers = model()
    errors = np.linalg.norm(centers-f,axis=1)
    i = int(errors.argmin())
    if errors[i] > .34 or errors[i] >= .72*np.min(errors[labels!=labels[i]]):
        return None
    return str(labels[i])


def detect(im):
    masks = colors(im)
    shells = [c for c in contours(cv.morphologyEx(masks[:,:,0],cv.MORPH_CLOSE,KERNEL))
              if cv.contourArea(c)>800]
    if len(shells)!=1:
        return None
    shell = shells[0]
    (cx,cy),size,_ = cv.minAreaRect(shell)
    span = max(size)
    if not 1.38*min(size) < span < 2.75*min(size):
        return None

    found = {}
    for f,(x,y,d),rect,pink in faces(masks):
        # A face viewed from the side can sit just above the pink contour.
        if not .28*span < d < .47*span or pink<.32 or cv.pointPolygonTest(shell,(x,y),True)<-.34*d:
            continue
        kind = classify(f)
        if kind not in ('bar','dial') or kind in found:
            return None
        found[kind] = (x,y,d,rect)
    if len(found)!=2:
        return None
    ax,ay,a,bar = found['bar']
    bx,by,b,dial = found['dial']
    dist = np.hypot(bx-ax,by-ay)
    if not (.73 < a/b < 1.37 and .41*span < dist < .59*span and 1.03 < 2*dist/(a+b) < 1.54):
        return None
    # Opposite sockets on this housing, not a loose control beside one end.
    along = ((ax+bx-2*cx)*(bx-ax)+(ay+by-2*cy)*(by-ay))/(2*dist)
    if abs(along) > .105*span:
        return None
    x,y,w,h = cv.boundingRect(shell)
    x0,y0 = min(x,bar[0],dial[0]),min(y,bar[1],dial[1])
    x1 = max(x+w,bar[0]+bar[2],dial[0]+dial[2])
    y1 = max(y+h,bar[1]+bar[3],dial[1]+dial[3])
    if min(x0,y0,im.shape[1]-x1,im.shape[0]-y1)<2:
        return None
    def full(rect):
        u,v,w,h = rect
        return [352+2*u,144+2*v,2*w,2*h]
    return dict(body=full((x0,y0,x1-x0,y1-y0)),bar=full(bar),dial=full(dial))
