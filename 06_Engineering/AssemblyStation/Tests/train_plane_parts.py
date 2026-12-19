"""Fit the desk camera's loose-part profiles from labelled feature rows.
Use extract() with the 640-pixel detector ROI and verify each label by eye.
The saved training rows have no photographs or position information.
"""
from pathlib import Path
import csv
import json
import sys

import cv2 as cv
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'Camera/live'))
import plane_vision as m

DATA=Path(__file__).with_name('plane-parts.csv')
HEADER=['kind','hue','saturation','value','contrast','short','long']


def extract(frame):
    hsv,colors,_=m.segment(frame)
    for c,(x,y,w,h),mask in m.components(colors):
        crop=colors[y:y+h,x:x+w]*mask
        _,(a,b),_=cv.minAreaRect(c)
        s,l=sorted((a+1,b+1))
        if not (1.55<l/s<2.52 and cv.contourArea(c)/(s*l)>.63):continue
        features=m.surface(hsv[y:y+h,x:x+w],mask,s,l)
        if features is None:continue
        label=np.argmax(np.bincount(crop[mask>0],minlength=5))
        yield label,(x+w/2,y+h/2),features


def train():
    samples={}
    with DATA.open(newline='',encoding='utf8') as stream:
        for row in csv.DictReader(stream):
            samples.setdefault(row['kind'],[]).append([float(row[k]) for k in HEADER[1:]])
    profile={}
    for kind,values in samples.items():
        center=np.median(values,axis=0)
        # Bound the spread for repeated views, including the flat blue tile:
        # a prominent luminance change across a slope must not match the tile.
        floor=np.array([9,27,44,12,.3*center[4],.3*center[5]])
        spread=np.percentile(np.abs(values-center),95,axis=0)
        scale=np.clip(1.5*spread,floor,floor*1.4)
        profile[kind]=[center.round(2).tolist(),scale.round(2).tolist()]
        print(kind,len(values),profile[kind])
    m.PROFILE.write_text(json.dumps(profile,indent=2)+'\n',encoding='utf8')


if __name__=='__main__':
    train()
