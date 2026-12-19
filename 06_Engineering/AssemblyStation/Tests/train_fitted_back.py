"""Train socket classifiers on the two marked back views and loose controls.
Usage: python Tests/train_fitted_back.py <folder of original clipboard captures>
"""
import sys
from pathlib import Path
import cv2 as cv
import numpy as np

root = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'Camera/live'))
import fitted_back as model


def photo(folder,key):
    file, = Path(folder).glob('codex-clipboard-'+key+'*.png')
    return cv.imdecode(np.fromfile(file,np.uint8),cv.IMREAD_COLOR)


def captures(folder):
    # Exclude all coloured detection borders, text and other dashboard panels.
    side = photo(folder,'b6ffabd7')[31:296,16:523]
    top = photo(folder,'62f3b3fe')[505:875,641:915]
    flat = photo(folder,'a77e0aea')
    parts = dict(keys=flat[275:454,333:493],bar=flat[276:462,574:746],
                 dial=flat[482:659,103:283],base=flat[274:457,114:295])
    return side,top,parts


def place(im,size=0,angle=0,brightness=1,offset=(0,0)):
    h,w = im.shape[:2]
    t = cv.getRotationMatrix2D((w/2,h/2),angle,size/max(h,w) if size else 1.)
    t[:,2] += [288-w/2+offset[0],216-h/2+offset[1]]
    return cv.warpAffine(cv.convertScaleAbs(im,alpha=brightness),t,(576,432),borderValue=(190,190,190))


def small(im):
    return cv.resize(im,(288,216),interpolation=cv.INTER_AREA)


def train(folder):
    side,top,parts = captures(folder)
    samples = {k:[] for k in (*parts,'stick')}
    # Annotate the two faces before augmentation. Assign by transformed
    # centres, never by the old classifier or by left/right after rotation.
    images = [(side,[(160,42,'bar'),(407,54,'dial')]),
              (top,[(98,83,'dial'),(177,253,'bar')])]
    for name,im in parts.items():
        h,w = im.shape[:2]
        images.append((im,[(w/2,h/2,name)]))
    for im,labels in images:
        h,w = im.shape[:2]
        for angle in range(0,360,15):
            for size in ([180,265,350] if len(labels)==2 else [64,100,164]):
                t = cv.getRotationMatrix2D((w/2,h/2),angle,size/max(h,w))
                t[:,2] += [288-w/2,216-h/2]
                for light in (.81,1.12):
                    roi = small(place(im,size,angle,light))
                    for f,(x,y,d),_,_ in model.faces(model.colors(roi)):
                        for u,v,key in labels:
                            if np.linalg.norm(t@[u,v,1]-[2*x,2*y]) < .52*d:
                                samples[key].append(f)
    # Larger, concentric joystick caps as hard negatives.
    for r in range(13,16):
        for dx in (-2,0,2):
            mask = np.hypot(model.X-dx,model.Y)<r+.6
            samples['stick'].append(model.describe(mask,mask))
    labels,centers = [],[]
    cv.setRNGSeed(19507)
    for name,rows in samples.items():
        print(name,len(rows))
        assert len(rows)>8
        _,_,c = cv.kmeans(np.array(rows),min(12,len(rows)),None,
                          (cv.TERM_CRITERIA_EPS|cv.TERM_CRITERIA_MAX_ITER,40,.0001),
                          5,cv.KMEANS_PP_CENTERS)
        centers.extend(c)
        labels.extend([name]*len(c))
    np.savez_compressed(model.CACHE,labels=labels,centers=centers)
    model.model.cache_clear()
    for im in (side,top):
        print(model.detect(small(place(im))))
        assert model.detect(small(place(im)))


if __name__=='__main__':
    train(sys.argv[1])
