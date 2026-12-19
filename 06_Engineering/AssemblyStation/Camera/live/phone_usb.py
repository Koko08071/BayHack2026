"""Receive DroidCam's MJPEG over a temporary, USB-only ADB forward."""
import http.client
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import threading
import time
import xml.etree.ElementTree as ET
from station import frames

PACKAGE = 'com.dev47apps.obsdroidcam'

def active_facing(report):
    """Match the active client to its HAL metadata. The event history can be stale."""
    client = re.search(r'\(Camera ID:\s*(\d+),[^\n]*Client Package Name:\s*'
                       + re.escape(PACKAGE) + r'(?=,|\s|\))', report)
    if client:
        for section in re.split(r'(?m)^\s*== Camera HAL device ', report)[1:]:
            header = section.splitlines()[0]
            if 'static information' in header and re.search(r'/' + client[1] + r'\s',header):
                facing = re.search(r'Facing:\s*(Back|Front)\b', section, re.I)
                return facing[1].lower() if facing else None
    return None

def select_rear(usb, stopped, live=False):
    # Use only the verified DroidCam menu. Never guess screen coordinates.
    def foreground():
        if stopped():
            return False
        return any(PACKAGE+'/' in line and 'ResumedActivity' in line
                   for line in usb('shell','dumpsys','activity','activities').splitlines())
    def controls():
        if not foreground():
            return []
        xml = usb('exec-out','uiautomator','dump','/dev/tty')
        body = re.search(r'<hierarchy\b.*?</hierarchy>',xml,re.S)
        if not body:
            return []
        return [n for n in ET.fromstring(body[0]).iter('node') if n.get('package')==PACKAGE]
    def tap(nodes):
        if len(nodes)!=1 or nodes[0].get('enabled')!='true':
            return False
        box = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]',nodes[0].get('bounds',''))
        if not box or not foreground() or stopped():
            return False
        x,y,r,b=map(int,box.groups())
        if x>=r or y>=b:
            return False
        usb('shell','input','tap',str((x+r)//2),str((y+b)//2))
        time.sleep(.35)
        return True
    def button(name):
        return [n for n in nodes if n.get('resource-id')==PACKAGE+':id/'+name]
    nodes=controls()
    if live and not button('camera_swap_button') and tap(button('camera_surface')):
        nodes=controls()
    if tap(button('camera_swap_button' if live else 'action_camera')):
        nodes=controls()
    if not any(n.get('resource-id')=='android:id/alertTitle' and n.get('text') in
               ('Default Camera','默认相机','默认摄像头','Camera','相机','摄像头') for n in nodes):
        return False
    options=[n for n in nodes if n.get('resource-id')=='android:id/text1'
             and re.fullmatch(r'\d+\s*-\s*(Back|后置|后置摄像头)',n.get('text',''),re.I)]
    return tap(options[:1])

def verified_frames(res, usb, stop):
    # Keep draining MJPEG while Android opens the lens menu. No pre-switch
    # frames may reach the recorder, the browser, or inventory recognition.
    ready = threading.Event()
    failed = threading.Event()
    def verify():
        try:
            corrected = False
            for _ in range(8):
                if stop.is_set():
                    return
                lens = active_facing(usb('shell','dumpsys','media.camera'))
                if lens == 'back':
                    if not stop.wait(.3) and active_facing(usb('shell','dumpsys','media.camera'))=='back':
                        ready.set()
                        return
                elif lens == 'front' and not corrected:
                    corrected = True
                    select_rear(usb,stop.is_set,live=True)
                stop.wait(.2)
        finally:
            if not ready.is_set():
                failed.set()
    verifier=threading.Thread(target=verify,daemon=True)
    verifier.start()
    discard_first=True
    for jpg in frames(res):
        if stop.is_set():
            return
        if failed.is_set():
            raise RuntimeError('Rear camera not confirmed. Select Back in DroidCam.')
        if not ready.is_set():
            continue
        if discard_first:
            discard_first=False
            continue
        yield jpg

def camera_serial(listing, has_app, preferred=''):
    # Pin every command, including the cleanup, to the same authorized USB phone.
    devices = [row[0] for row in map(str.split, listing.splitlines())
               if len(row)>=2 and row[1]=='device' and ':' not in row[0]
               and not row[0].startswith(('emulator-', 'adb-'))
               and (not preferred or row[0]==preferred)]
    eligible = [s for s in devices if has_app(s)]
    if len(eligible)!=1:
        raise RuntimeError('Select one authorized USB DroidCam phone with DROIDCAM_SERIAL.')
    return eligible[0]

def select_camera(adb):
    def run(*cmd):
        return subprocess.check_output([adb,*cmd], stdin=subprocess.DEVNULL,
            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0), timeout=5,
            encoding='utf-8', errors='replace').strip()
    def has_app(serial):
        try:
            return run('-s',serial,'shell','pm','path',PACKAGE).startswith('package:')
        except subprocess.CalledProcessError:
            return False
    pinned = Path(__file__).with_name('droidcam-serial.local')
    preferred = os.getenv('DROIDCAM_SERIAL','').strip()
    if not preferred and pinned.is_file():
        preferred = pinned.read_text(encoding='utf-8-sig').strip()
    serial = camera_serial(run('devices','-l'),has_app,preferred)
    return serial, lambda *cmd: run('-s',serial,*cmd)

def main():
    bundled = Path(os.getenv('ProgramFiles', 'C:/Program Files')) / 'DroidCam/Client/data/obs-plugins/droidcam-obs/adb/adb.exe'
    adb = str(bundled) if bundled.is_file() else shutil.which('adb')
    if not adb:
        raise RuntimeError('DroidCam ADB not installed')
    _,usb = select_camera(adb)
    stop = threading.Event()
    def watch():
        os.read(0,1)
        stop.set()
    threading.Thread(target=watch, daemon=True).start()
    try:
        select_rear(usb,stop.is_set)
    except (subprocess.SubprocessError,ET.ParseError):
        # A sleeping phone may already be set to Back. Verify it before output.
        pass
    if stop.is_set():
        return
    port = int(usb('forward','tcp:0','tcp:4747'))
    conn = http.client.HTTPConnection('127.0.0.1',port,timeout=4)
    try:
        conn.request('GET','/video/1280x720')
        res = conn.getresponse()
        if res.status!=200 or res.headers.get_content_type()!='multipart/x-mixed-replace':
            raise RuntimeError('DroidCam not streaming or already in use')
        due=0
        for jpg in verified_frames(res,usb,stop):
            if stop.is_set():break
            now=time.monotonic()
            if now < due:continue
            sys.stdout.buffer.write(jpg)
            sys.stdout.buffer.flush()
            due=max(due+.1,now+.045)
    finally:
        conn.close()
        usb('forward','--remove','tcp:'+str(port))

if __name__=='__main__':
    main()
