"""Isolated test input. No camera, no network listener, no production imports from this file."""
import sys, pathlib
import cv2 as cv,numpy as np
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'Camera/live'))
from vision import read,locate
pink=(130,47,207)
orange=(14,78,232)
green=(10,156,99)
def make(n,swap=False):
 a=np.full((720,1280,3),230,dtype=np.uint8)
 def disk(x,y,r,color):cv.circle(a,(x,y),r,color,-1)
 def rect(x,y,w,h,color):cv.rectangle(a,(x-w//2,y-h//2),(x+w//2,y+h//2),color,-1)
 def module(x,y,k):
  disk(x,y,57,green)
  if k=='bar':rect(x,y,86,24,orange)
  if k=='keys':
   for u,v in [(0,25),(0,-25),(25,0),(-25,0)]:disk(x+u,y+v,9,orange)
  if k=='dial':disk(x,y,32,orange)
  if k=='stick':disk(x,y,46,orange)
  if k=='base':disk(x,y,12,orange)
 # Objects in bins, independent of the assembly view.
 module(460 if swap else 150,92,'base')
 disk(150 if swap else 460,92,23,orange)
 rect(783,92,64,17,orange)
 module(1118,92,'dial')
 if n==1:
  rect(640,437,142,70,green)
  rect(640,400,100,20,orange)
 if 2<=n<=8:
  rect(640,445,420,170,pink)
  if n in (2,3):disk(617,445,11,orange)
  if n==3:disk(663,445,11,orange)
  if n>=5:module(525,445,'bar' if n<=6 else 'keys')
  if n in (6,8):module(755,445,'dial' if n==6 else 'stick')
 data=cv.imencode('.jpg',a,[cv.IMWRITE_JPEG_QUALITY,93])[1]
 return data.tobytes(),[[k,x*2,y*2,w*2,h*2] for k,x,y,w,h in locate(read(data))]
if __name__=='__main__':
 for i in range(9):print(i,make(i)[1])
