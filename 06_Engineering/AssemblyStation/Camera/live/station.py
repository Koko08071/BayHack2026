"""Local-only assembly monitor. No camera access until the start button is pressed."""
from pathlib import Path
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
import base64,time,os,re,json,threading,subprocess as sp,sys,tempfile,shlex,webbrowser,urllib.parse,secrets
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
FRAMES=HERE/'frames'
PORT=int(os.getenv('MAIX_PORT','18765'))
RECORD=os.getenv('MAIX_SAVE_FRAMES')=='1'
KEEP=150
FPS=10
TOKEN=secrets.token_urlsafe(24)
lock=threading.RLock()
changed=threading.Condition(lock)
stop=threading.Event()
state={'running':False,'seq':0,'message':'相机未启动','last':0,'fps':0,'kit':'19507D'}
latest=None
paired=None
state.update(version=2,vision=None,source=os.getenv('MAIX_SOURCE','demo').lower())
def detect_loop():
 global paired
 # Drop intermediate frames instead of delaying camera capture or the preview.
 prev_session=None
 seen=0
 detector=None
 while True:
  with lock:
   changed.wait_for(lambda:state['running'] and latest is not None and
                    (state.get('session')!=prev_session or state['seq']!=seen))
   session=state['session'];seq=state['seq'];image=latest;kit=state['kit'];captured=state['last']
  try:
   if detector is None:
    from vision import Monitor
    detector=Monitor()
   if session!=prev_session:
    detector.reset();prev_session=session
   seen=seq
   report=detector.observe(image,kit=kit)
   now=time.time()
   report.update(seq=seq,at=now,captured=captured,latencyMs=round((now-captured)*1000,1))
  except Exception as e:
   import traceback
   traceback.print_exc()
   report=dict(ready=False,error='视觉服务不可用，请查看服务终端输出并重新启动组装台。')
   time.sleep(1)
  with lock:
   if state['running'] and state.get('session')==session:
    state['vision']=report
    paired=image
    changed.notify_all()
last_seen=time.monotonic()
def save_frame(folder,buf,stamp):
 p=folder/('frame-%013d.jpg'%int(stamp*1000))
 temp=p.with_suffix('.part')
 temp.write_bytes(buf);os.replace(temp,p)
 return p
def prune(folder,now):
 if folder.is_symlink() or getattr(folder,'is_junction',lambda:False)():raise RuntimeError('Unsafe frame path')
 for p in folder.iterdir():
  m=re.fullmatch(r'frame-(\d{13})\.(?:jpg|part)',p.name)
  if m and int(m[1])<int((now-KEEP)*1000) and not p.is_symlink() and p.is_file():
   try:p.unlink()
   except (FileNotFoundError,PermissionError):pass
def monitor():
 global latest
 while True:
  if RECORD:prune(FRAMES,time.time())
  with lock:
   if time.time()-state['last']>KEEP:latest=None
   if state['running'] and time.monotonic()-last_seen>18:stop.set()
  time.sleep(1)
def frames(pipe):
 buf=bytearray()
 while True:
  chunk=pipe.read1(65536)
  if not chunk:return
  buf.extend(chunk)
  while True:
   a=buf.find(b'\xff\xd8')
   if a<0:
    del buf[:-1];break
   z=buf.find(b'\xff\xd9',a+2)
   if z<0:
    del buf[:a];break
   yield bytes(buf[a:z+2]);del buf[:z+2]
  if len(buf)>5000000:raise ValueError('JPEG stream invalid')
def usb_greeting(ip):
 import socket
 try:
  with socket.create_connection((ip,22),timeout=2.5) as conn:
   try:
    with conn.makefile('rb') as stream:
     return 'ok' if stream.readline(256).startswith(b'SSH-') else 'banner'
   except OSError:return 'banner'
 except OSError:return 'offline'

def usb_route(args,probe=usb_greeting):
 # Only these two interfaces of the same paired board share the pinned identity.
 primary=os.getenv('MAIX_USB_PRIMARY','')
 backup=os.getenv('MAIX_USB_SECONDARY','')
 if not primary or not backup or args[-2]!='root@'+primary:return args
 import ipaddress
 for address in (primary,backup):
  ipaddress.IPv4Address(address)
 results=[]
 for ip in (primary,backup):
  status=probe(ip)
  if status=='ok':return args[:-2]+['root@'+ip,args[-1]]
  results.append(status)
 if 'banner' in results:
  raise RuntimeError('USB 已连通，松果 SSH 握手超时。请检查板端运行状态，回到主菜单后关闭并重新开启相机。')
 raise RuntimeError('松果 USB 网络不可达，请检查数据线及两张 USB 网卡，关闭并重新开启相机。')

def camera(td):
 source=state['source']
 if source=='local-maix':
  # Only use the existing workstation transport. Keep the server's paired
  # JPEG and detection API, detector, session handling and camera watchdog.
  import importlib.util
  adapter=HERE.parents[3]/'MaixCAM2'/'live'/'station.py'
  if not adapter.is_file():raise RuntimeError('未找到本机 MaixCAM2 取流模块')
  spec=importlib.util.spec_from_file_location('workstation_camera',adapter)
  local=importlib.util.module_from_spec(spec)
  spec.loader.exec_module(local)
  args,env=local.camera(td)
  return usb_route(args),env
 if source in ('uvc','demo'):
  return [sys.executable,'-u',str(HERE/'capture.py'),source],dict(os.environ)
 if source=='droidcam-usb':
  return [sys.executable,'-B','-u',str(HERE/'phone_usb.py')],dict(os.environ)
 if source=='droidcam':
  return ['ffmpeg.exe','-hide_banner','-loglevel','error','-f','dshow','-rtbufsize','32M',
          '-i','video=DroidCam Video','-an','-vf',
          'fps=10,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2',
          '-c:v','mjpeg','-q:v','4','-f','image2pipe','pipe:1'],dict(os.environ)
 if source!='ssh':raise RuntimeError('不支持该相机来源')
 host=os.environ.get('MAIX_SSH_HOST','')
 if not re.fullmatch(r'[a-zA-Z0-9_][a-zA-Z0-9_.-]*',host):
  raise RuntimeError('请配置 MAIX_SSH_HOST 为已验证的 SSH 主机别名')
 code="""from maix import camera,image
import time,sys,select,os
cam=camera.Camera(1280,720,image.Format.FMT_RGB888,fps=30)
try:
 for _ in range(10):cam.read()
 due=time.monotonic()
 while not select.select([sys.stdin],[],[],0)[0]:
  im=cam.read()
  now=time.monotonic()
  if now<due:continue
  data=im.to_jpeg(quality=83).to_bytes()
  sys.stdout.buffer.write(data)
  sys.stdout.buffer.flush()
  due=max(due+.1,now+.03)
finally:
 del cam
"""
 remote="python3 -u -c "+shlex.quote(code)
 if os.environ.get("MAIX_MANAGE_LAUNCHER")=="1":
  remote="""set -eu
systemctl is-active --quiet launcher.service
pgrep -x launcher >/dev/null
trap 'systemctl start launcher.service >&2' EXIT
trap 'exit 1' HUP INT TERM
systemctl stop launcher.service >&2
sleep .6
python3 -u -c """+shlex.quote(code)
 return ['ssh','-T','-o','ConnectTimeout=8','-o','ServerAliveInterval=5','-o','ServerAliveCountMax=2','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes',host,remote],dict(os.environ)
def worker():
 global latest,paired
 proc=None
 try:
  with tempfile.TemporaryDirectory(prefix='maix-view-') as td,open(HERE/'camera.log','wb') as log:
   args,env=camera(td)
   proc=sp.Popen(args,env=env,stdout=sp.PIPE,stdin=sp.PIPE,stderr=log,creationflags=getattr(sp,'CREATE_NO_WINDOW',0))
   def watch():
    started=time.time()
    while proc.poll() is None:
     if stop.wait(.25) or time.time()-max(started,state['last'])>18:
      if state['source']=='droidcam':
       try:proc.stdin.write(b'q');proc.stdin.flush()
       except (OSError,ValueError):pass
      proc.stdin.close()
      try:proc.wait(timeout=6)
      except sp.TimeoutExpired:proc.terminate()
      return
   threading.Thread(target=watch,daemon=True).start()
   batch=[]
   for buf in frames(proc.stdout):
    if stop.is_set():break
    stamp=time.time()
    batch=[b for b in batch if stamp-b<=3]+[stamp]
    with lock:
     latest=buf
     state.update(last=stamp,seq=state['seq']+1,message='连拍中',fps=round((len(batch)-1)/max(.01,stamp-batch[0]),1))
     changed.notify_all()
    if RECORD:save_frame(FRAMES,buf,stamp)
   if not stop.is_set():
    if state['source']=='droidcam-usb':raise RuntimeError('请确认 USB 手机已授权，DroidCam 位于前台，且电脑客户端未占用视频')
    if state['source']=='droidcam':raise RuntimeError('请检查 DroidCam 客户端的 USB 连接和视频输出')
    raise RuntimeError('连接已断开，请检查 USB 和相机占用')
   with lock:state.update(message='连拍已停止')
 except Exception as e:
  with lock:state.update(message='相机未连接 · '+str(e)[:90])
 finally:
  stop.set()
  if proc is not None:
   if not proc.stdin.closed:proc.stdin.close()
   try:proc.wait(timeout=8)
   except sp.TimeoutExpired:proc.terminate()
  with lock:
   latest=paired=None
   state.update(vision=None,running=False,fps=0)
   changed.notify_all()
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def send(self,body,typ='application/json',code=200):
  if isinstance(body,dict):body=json.dumps(body,ensure_ascii=False).encode()
  self.send_response(code);self.send_header('Content-Type',typ);self.send_header('Content-Length',str(len(body)))
  self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Cross-Origin-Resource-Policy','same-origin');self.send_header('X-Frame-Options','DENY');self.end_headers()
  try:self.wfile.write(body)
  except (ConnectionAbortedError,ConnectionResetError,BrokenPipeError):pass
 def valid(self):return self.headers.get('Host')=='127.0.0.1:'+str(PORT)
 def do_GET(self):
  global last_seen
  if not self.valid():return self.send({},code=403)
  path=urllib.parse.urlsplit(self.path).path
  if path=='/':return self.send({'app':'Matter camera adapter','control':'Use the PC console'})
  if path=='/api/sample':
   last_seen=time.monotonic()
   try:after=int(self.headers.get('X-After-Frame','0'))
   except ValueError:return self.send({},code=400)
   with changed:
    if after>0:
     changed.wait_for(lambda:not state['running'] or (state.get('vision') or {}).get('seq',0)>after,.12)
    d=state['vision']
    good=d and d.get('ready') and time.time()-d['captured']<1.5 and paired
    frame=paired if good and d['seq']>after else None
    sample=dict(running=state['running'],source=state['source'],session=state.get('session'),message=state['message'],
      vision=d if good else None,error=(d or {}).get('error',''))
   sample['jpeg']=base64.b64encode(frame).decode('ascii') if frame else ''
   return self.send(sample)
  if path=='/api/state':
   last_seen=time.monotonic()
   with lock:s=dict(state,token=TOKEN,age=time.time()-state['last'])
   if s.get('vision',None) and s['vision'].get('ready') and time.time()-s['vision']['at']>1.5:s['vision']=None
   return self.send(s)
  if path=='/frame.jpg' and latest and time.time()-state['last']<3:return self.send(latest,'image/jpeg')
  self.send({},code=404)
 def do_POST(self):
  global last_seen,latest
  if not self.valid() or self.headers.get('X-Session')!=TOKEN or self.headers.get('Origin')!='http://127.0.0.1:'+str(PORT):return self.send({},code=403)
  last_seen=time.monotonic()
  with lock:
   if self.path=='/api/start' and not state['running']:
    kit=self.headers.get('X-Matter-Kit','19507D')
    if kit not in ('19507D','plane'):return self.send({},code=400)
    latest=None;stop.clear();state.update(kit=kit,vision=None,running=True,last=0,seq=0,message='正在连接相机',session=str(time.time_ns()))
    (HERE/'session.txt').write_text(state['session'],encoding='ascii')
    threading.Thread(target=worker,daemon=True).start()
   elif self.path=='/api/stop':stop.set()
   else:return self.send({},code=409)
  self.send({'ok':True})
if __name__=='__main__':
 if RECORD:FRAMES.mkdir(exist_ok=True)
 url='http://127.0.0.1:'+str(PORT)+'/'
 server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
 if RECORD:prune(FRAMES,time.time())
 threading.Thread(target=monitor,daemon=True).start()
 threading.Thread(target=detect_loop,daemon=True).start()
 if '--quiet' not in sys.argv:webbrowser.open(url)
 try:server.serve_forever()
 finally:stop.set();server.server_close()
