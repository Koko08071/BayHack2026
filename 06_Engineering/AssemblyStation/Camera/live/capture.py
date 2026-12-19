"""JPEG producer for the portable demo and an OpenCV-compatible camera."""
import os
import sys
import threading
import time

import cv2 as cv
import numpy as np

def demo(t):
    frame = np.full((720,1280,3), (236,242,242), np.uint8)
    green, orange = (20,162,111), (19,76,231)
    cv.ellipse(frame, (640,428), (89,17), 0,0,360,(215,222,220),-1)
    cv.rectangle(frame,(570,338),(710,408),green,-1)
    cv.ellipse(frame,(640,408),(70,12),0,0,360,green,-1)
    cv.ellipse(frame,(640,338),(70,12),0,0,360,(25,184,120),-1)
    y = round(315-105*max(0,1-t/3))
    cv.ellipse(frame,(640,y),(51,13),0,0,360,orange,-1)
    cv.putText(frame,'DEMO  /  NO CAMERA',(45,65),cv.FONT_HERSHEY_SIMPLEX,1,(74,89,84),2)
    return frame

def main(source):
    if source not in ('demo','uvc'):
        raise ValueError('Expected demo or uvc')
    done = threading.Event()
    def wait_for_close():
        try:
            sys.stdin.buffer.read(1)
        finally:
            done.set()
    threading.Thread(target=wait_for_close,daemon=True).start()
    cap = None
    try:
        if source=='uvc':
            cap=cv.VideoCapture(int(os.getenv('MAIX_CAMERA_INDEX','0')))
            if not cap.isOpened():
                raise RuntimeError('Cannot open camera. Check index and device access.')
            cap.set(cv.CAP_PROP_FRAME_WIDTH,1280)
            cap.set(cv.CAP_PROP_FRAME_HEIGHT,720)
        start=time.monotonic()
        while not done.is_set():
            now=time.monotonic()
            if cap is None:
                frame=demo(now-start)
            else:
                ok,frame=cap.read()
                if not ok:
                    raise RuntimeError('Camera read failed')
                h,w=frame.shape[:2]
                cw,ch=min(w,h*16//9),min(h,w*9//16)
                x,y=(w-cw)//2,(h-ch)//2
                frame=cv.resize(frame[y:y+ch,x:x+cw],(1280,720))
            ok,jpg=cv.imencode('.jpg',frame,[cv.IMWRITE_JPEG_QUALITY,85])
            if not ok:
                raise RuntimeError('JPEG encoding failed')
            sys.stdout.buffer.write(jpg.tobytes())
            sys.stdout.buffer.flush()
            done.wait(max(0,.1-(time.monotonic()-now)))
    finally:
        if cap is not None:
            cap.release()

if __name__=='__main__':
    main(sys.argv[1])
