"""Nearest-view classifier for oblique, hand-held double-shell views."""
from pathlib import Path
import cv2 as cv
import numpy as np

CACHE = Path(__file__).with_name("hand-shell.npz")
bank = None


def describe(im):
    hsv = cv.cvtColor(im,cv.COLOR_BGR2HSV)
    mask = cv.inRange(hsv,(148,65,43),(178,255,255))
    contours = cv.findContours(cv.morphologyEx(mask,cv.MORPH_CLOSE,np.ones((5,5),np.uint8)),cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)[0]
    if not contours:return None,None
    c=max(contours,key=cv.contourArea)
    x,y,w,h=cv.boundingRect(c)
    if min(w,h)<30 or max(w,h)>2.85*min(w,h) or cv.contourArea(c)<.42*w*h:return None,None
    shape=np.zeros_like(mask)
    cv.drawContours(shape,[c],-1,255,-1)
    light=hsv[:,:,2].astype(np.float32)
    light[mask==0]=0
    light/=max(1,np.percentile(light[shape>0],85))
    feature=cv.resize(np.dstack((shape.astype(np.float32)/255,np.clip(light,0,1)))[y:y+h,x:x+w],(24,24),interpolation=cv.INTER_AREA)
    return feature.ravel(),(x,y,w,h)


def match(im):
    global bank
    feat,rect=describe(im)
    if feat is None:return None
    if bank is None:
        with np.load(CACHE) as data:bank=data['positive'],data['negative']
    def error(samples):
        # OpenCV computes the same nearest squared distance without building
        # and squaring a multi-megabyte array for every image.
        d,_=cv.batchDistance(feat[None,:],samples,cv.CV_32F,normType=cv.NORM_L2SQR,K=1)
        return float(d[0,0])/feat.size
    positive,negative=map(error,bank)
    if negative<.038 and negative<.81*positive:
        return ["single",*map(int,rect)]
    if positive<.049 and positive<.76*negative:
        return ["joined",*map(int,rect)]
    return None
