import pathlib,subprocess,os,sys,time,json,base64,threading,asyncio,contextlib
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.async_api import async_playwright
from synthetic import make
from itertools import count
root=pathlib.Path(__file__).resolve().parents[1]
frames={}
for i in range(9):
 for sw in (False,True):
  pic,items=make(i,sw);frames[i,sw]=(base64.b64encode(pic).decode(),items)
step=0;swap=False;held=[];hand=0
seq=count(1)
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path=='/api/state':d={'running':True,'source':'uvc','session':'qa','token':'test'}
  elif self.path=='/api/sample':
   jpg,items=frames[step,swap]
   d=dict(running=True,source='uvc',session='qa',jpeg=jpg,vision=dict(held=held,ready=True,hands=hand,inventory=items,seq=next(seq),boxes=[]))
  else:self.send_error(404);return
  self.send_response(200);self.end_headers();self.wfile.write(json.dumps(d).encode())
 def do_POST(self):
  self.send_response(200);self.end_headers();self.wfile.write(b'{}')
http=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=http.serve_forever,daemon=True).start()
app=subprocess.Popen([root/('mockpc.exe' if os.name=='nt' else 'mockpc'),'-test.run=TestBrowser'],env=dict(os.environ,MOCK_PANEL='1',MAIX_PORT=str(http.server_port)),stdout=subprocess.PIPE)
app.stdout.readline()
base=app.stdout.readline().decode().split(' ')[-1].strip()
async def run():
 global step,swap,held,hand
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ.get('BROWSER_BIN'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
  pc=await b.new_page(viewport={'width':1380,'height':1000})
  phone=await b.new_page(viewport={'width':640,'height':300},is_mobile=True,has_touch=True)
  errors=[]
  for p in [pc,phone]:p.on('pageerror',lambda e:errors.append(str(e)))
  await pc.goto(base+"console")
  await pc.evaluate('''()=>{window.events=[];let old=ProgressGate.prototype.observe;ProgressGate.prototype.observe=function(...args){const r=old.apply(this,args);window.events.push([args[0],args[1].visible,this.before,this.frames,Math.round(args[4]),r]);return r}}''')
  await pc.wait_for_function('document.querySelector("#addr").textContent.includes("display")')
  await pc.locator('#ip').select_option('127.0.0.1')
  await pc.locator('#toggle').click()
  await phone.goto(await pc.locator('#addr').inner_text())
  await phone.get_by_role('button',name='暂停',exact=True).click()
  # Use the actual pause button after step changes on a software GPU.
  await phone.evaluate("""()=>{setInterval(()=>document.querySelector('button[aria-label="暂停"]')?.click(),200)}""")
  await pc.bring_to_front()
  await pc.locator('#cameraStart').click()
  await pc.locator('#cameraPreview').wait_for()
  await pc.locator('#calibrate').click()
  canvas=pc.locator('#cameraPreview')
  await canvas.scroll_into_view_if_needed()
  for x,y,x2,y2 in [(3,4,307,182),(325,4,631,182),(646,4,948,182),(960,4,1270,182),(30,208,1240,695)]:
   for a,c in [(x,y),(x2,y2)]:
    await canvas.evaluate('(e,p)=>{let r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent("click",{clientX:r.x+p[0]*r.width/1280,clientY:r.y+p[1]*r.height/720}))}',[a,c])
  async def check(cond):
   for _ in range(110):
    d=await (await pc.request.get(base+'state')).json()
    if cond(d) and d['clients'] and d['clients'][0]['Revision']==d['state']['revision'] and d['panel']['Confirmed'] and d['panel']['Groups']==d['target']:
     print(d['step'],d['status'],d['locations'],d['target'],flush=True);return d
    await asyncio.sleep(.12)
   print((await pc.evaluate('events.slice(-32)')),flush=True);print(d,await pc.locator('#camNote').inner_text(),await pc.locator('#roiNote').inner_text(),errors,flush=True)
   print(await pc.evaluate('''()=>{const c=document.createElement('canvas');c.width=480;c.height=270;let ctx=c.getContext('2d');ctx.drawImage(document.querySelector('#cameraPreview'),0,0,480,270);ctx.fillStyle='#ddd';ctx.fillRect(0,0,480,90);return inspectKit(ctx.getImageData(0,0,480,270).data)}'''))
   raise AssertionError('timeout')
  await check(lambda d:d['locations'].get('base')==[1] and d['locations'].get('cap')==[2])
  swap=True
  await check(lambda d:d['locations'].get('base')==[2] and d['locations'].get('cap')==[1])
  hand=1;held=['dial']
  await check(lambda d:d['status']=='incorrect')
  held=['base']
  await check(lambda d:d['status']=='ready' and d['step']==1)
  held=[]
  for n in range(1,9):
   await pc.wait_for_function('k=>events.some(v=>v[0]===k && v[2] && !v[1].includes(k))',arg=n-1,timeout=11000)
   await asyncio.sleep(.25)
   step=n
   await check(lambda d:d['step']==n+1)
   if n==3:
    await asyncio.sleep(1.3)
    assert (await (await pc.request.get(base+'state')).json())['step']==4
  await phone.get_by_role('heading',name='拼搭完成').wait_for(timeout=5000)
  await pc.locator('#cameraStart').wait_for()
  await pc.locator('[data-do="1"]').click()
  step=3;hand=0
  await check(lambda d:d['step']==1)
  await pc.locator('#cameraStart').click()
  await pc.locator('#handover').click()
  await pc.locator('#takeConfirm').wait_for(timeout=15000)
  assert '合上外壳' in await pc.locator('#takeConfirm').inner_text()
  assert (await (await pc.request.get(base+'state')).json())['step']==1
  await pc.locator('#takeConfirm').click()
  await check(lambda d:d['step']==4)
  await pc.locator('#cameraEnd').click()
  print('HANDOVER OK',flush=True)
  assert not errors,errors
  await b.close()
  print('SYNTHETIC CAMERA OK',flush=True)
try:asyncio.run(run())
finally:app.terminate();app.wait();http.shutdown()
