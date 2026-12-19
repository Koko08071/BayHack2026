"""Run the local capture service and the embedded Matter server together."""
from pathlib import Path
import subprocess as sp
import sys,time,os,http.client,socket
root=Path(__file__).resolve().parents[1]
port=int(os.getenv('MAIX_PORT','18765'))
if not 1024<=port<=65535: raise ValueError('Invalid MAIX_PORT')
with socket.socket() as probe:
    if probe.connect_ex(('127.0.0.1',port))==0:
        sys.exit('Camera port already in use. Close the previous camera window first.')
cam=sp.Popen([sys.executable,str(root/'Camera/live/station.py'),'--quiet'],cwd=root)
pc=None
def request(method,path,token=None):
    c=http.client.HTTPConnection('127.0.0.1',port,timeout=2)
    try:
        c.request(method,path,headers={'Origin':f'http://127.0.0.1:{port}','X-Session':token} if token else {})
        r=c.getresponse()
        if r.status!=200: raise RuntimeError('Unexpected camera service response')
        import json
        return json.loads(r.read())
    finally:
        c.close()
try:
    for _ in range(60):
        if cam.poll() is not None: sys.exit('Camera service did not start.')
        try:
            if request('GET','/api/state').get('version')==2:break
        except OSError: time.sleep(.15)
    else:sys.exit('Camera service startup timed out.')
    pc=sp.Popen([str(root/'Matter-Server.exe')],cwd=root)
    while pc.poll() is None and cam.poll() is None:time.sleep(.25)
    if pc.returncode or cam.poll() is not None:sys.exit('Service stopped unexpectedly. Check the output above.')
except KeyboardInterrupt:
    pass
finally:
    if pc and pc.poll() is None:pc.terminate()
    if cam.poll() is None:
        try:
            d=request('GET','/api/state')
            if d['running']:
                request('POST','/api/stop',d['token'])
                for _ in range(40):
                    if not request('GET','/api/state')['running']:break
                    time.sleep(.1)
        except Exception:pass
        cam.terminate()
    cam.wait()
    if pc:pc.wait()
