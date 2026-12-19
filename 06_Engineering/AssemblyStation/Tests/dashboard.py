import pathlib,subprocess,os,sys,time,json,base64,threading,asyncio,contextlib
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.async_api import async_playwright
from synthetic import make
from itertools import count
root=pathlib.Path(__file__).resolve().parents[1]
import cv2 as cv,numpy as np
from views import subjects
from vision import locate,read
from multi import batch_report
import wood
from synthetic import green,orange,pink
def sample(k):
 im=np.full((720,1280,3),230,np.uint8)
 if k.startswith('pair') or k=='wrongpair':
  n=1 if k=='wrongpair' else int(k[4:])
  if n==1:
   cv.circle(im,(476,275),54,green,-1)
   cv.circle(im,(476,275),11,orange,-1)
   if k=='wrongpair':cv.rectangle(im,(706,266),(774,284),orange,-1)
   else:cv.circle(im,(740,275),29,orange,-1)
  else:
   if n==2:cv.rectangle(im,(430,360),(850,530),pink,-1)
   else:
    prev=cv.imdecode(np.frombuffer(make(n-1)[0],np.uint8),1)
    im[330:540]=prev[330:540]
   if n in (2,3):cv.rectangle(im,(602,223),(674,241),orange,-1)
   if n==4:cv.rectangle(im,(431,161),(849,314),pink,-1)
   if n in (5,6,7,8):
    cv.circle(im,(640,242),57,green,-1)
    if n==5:
     cv.line(im,(430,445),(850,445),(94,33,139),5)
     cv.rectangle(im,(597,230),(683,254),orange,-1)
    if n==6:cv.circle(im,(640,242),32,orange,-1)
    if n==7:
     for x,y in [(0,25),(0,-25),(25,0),(-25,0)]:cv.circle(im,(640+x,242+y),9,orange,-1)
    if n==8:cv.circle(im,(640,242),46,orange,-1)
 elif k in ('excess','five'):
  cv.circle(im,(460,247),54,green,-1)
  cv.circle(im,(460,247),11,orange,-1)
  cv.circle(im,(640,247),29,orange,-1)
  cv.circle(im,(807,247),56,green,-1)
  cv.rectangle(im,(764,235),(850,259),orange,-1)
  for x in (460,640):cv.rectangle(im,(x-34,417),(x+34,435),orange,-1)
  if k=='excess':
   cv.circle(im,(807,424),56,green,-1)
   cv.circle(im,(807,424),32,orange,-1)
 elif k=='batch':
  cv.circle(im,(476,275),54,green,-1)
  cv.circle(im,(476,275),11,orange,-1)
  cv.circle(im,(740,275),29,orange,-1)
  for x in (510,):cv.rectangle(im,(x-34,417),(x+34,435),orange,-1)
 elif k=='covers':
  for x in (404,670):cv.rectangle(im,(x,235),(x+205,330),pink,-1)
  cv.circle(im,(638,448),57,green,-1)
  for x,y in [(0,25),(0,-25),(25,0),(-25,0)]:cv.circle(im,(638+x,448+y),9,orange,-1)
 elif k=='controls':
  for x in [494,765]:cv.circle(im,(x,360),57,green,-1)
  cv.rectangle(im,(451,348),(537,372),orange,-1)
  cv.circle(im,(765,360),32,orange,-1)
  cv.rectangle(im,(606,443),(674,461),orange,-1)
 elif k.startswith('m'):
  im=cv.imdecode(np.frombuffer(make(int(k[1]))[0],np.uint8),1)
  im[:190]=230
  if k=='m4':cv.line(im,(430,445),(850,445),(94,33,139),5)
 elif k=='shell':cv.rectangle(im,(430,275),(850,445),pink,-1)
 elif k=='axle':cv.rectangle(im,(608,352),(672,368),orange,-1)
 elif k=='cap':cv.circle(im,(640,360),27,orange,-1)
 elif k in ('base','dial','wheel','keys'):
  cv.circle(im,(640,360),57,green,-1)
  if k=='wheel':cv.rectangle(im,(597,348),(683,372),orange,-1)
  elif k=='keys':
   for dx,dy in [(0,25),(0,-25),(25,0),(-25,0)]:cv.circle(im,(640+dx,360+dy),9,orange,-1)
  else:cv.circle(im,(640,360),12 if k=='base' else 32,orange,-1)
 jpg=cv.imencode('.jpg',im)[1].tobytes()
 frame=read(jpg)
 roi=frame[72:288,176:464];fitted=[]
 zone=wood.predict(roi,assemblies=fitted)
 return base64.b64encode(jpg).decode(),[[k,x*2,y*2,w*2,h*2] for k,x,y,w,h in locate(frame)],[] if zone else subjects(frame),batch_report(frame),zone,wood.pin_view(roi),fitted
reverse='--reverse' in sys.argv
kit=('cap base axle shell axle shell wheel dial keys' if reverse else 'base cap shell axle axle shell wheel dial keys').split()
frames={k:sample(k) for k in kit+['empty','batch','excess','five','covers','controls','wrongpair']+[prefix+str(i) for prefix in ('m','pair') for i in range(1,9)]}
# Optional end-to-end regression with a real inclined controller instead
# of the separate synthetic step-6 inputs. Hold the same pose across epochs.
back_sample=None
if '--fitted-back' in sys.argv:
 from train_fitted_back import captures,place
 from vision import Monitor
 side=captures(sys.argv[sys.argv.index('--fitted-back')+1])[0]
 frame=np.full((720,1280,3),190,np.uint8)
 frame[144:576,352:928]=place(side)
 jpg=cv.imencode('.jpg',frame)[1].tobytes()
 monitor=Monitor()
 try:
  for _ in range(5):report=monitor.observe(jpg)
 finally:
  monitor.model.close()
 assert report.get('backView'),report
 back_sample=base64.b64encode(jpg).decode(),report
 print('Real step 6',report['backView'],flush=True)
current='empty'
seq=count(1)
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path=='/api/state':d={'running':True,'source':'uvc','session':'qa','token':'test'}
  elif self.path=='/api/sample':
   item=current
   if back_sample and item in ('pair6','m6'):
    jpg,report=back_sample
   else:
    jpg,items,views,batch,zone,pins,fitted=frames[item]
    report=dict(ready=True,inventory=items,views=views,batch=batch,zoneParts=zone,pinView=pins,fittedViews=fitted,hands=0,held=[],boxes=[])
   d=dict(running=True,source='uvc',session='qa',jpeg=jpg,vision=dict(report,seq=next(seq)))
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
 global current
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ.get('BROWSER_BIN'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
  pc=await b.new_page(viewport={'width':951,'height':593})
  phone=await b.new_page(viewport={'width':640,'height':300},is_mobile=True,has_touch=True)
  errors=[]
  for p in [pc,phone]:p.on('pageerror',lambda e:errors.append(str(e)))
  await pc.goto(base)
  async def check_layout():
   watch=await pc.locator('#watch').bounding_box()
   zone=await pc.get_by_text('5 号区域',exact=True).bounding_box(timeout=3000)
   middle=watch['x']+watch['width']/2
   assert abs(zone['x']+zone['width']/2-middle)<2
   for i in range(1,5):
    card=pc.locator(f'#bins [data-bin="{i}"]')
    assert await card.locator('strong').inner_text()==str(i)
    box=await card.bounding_box()
    assert (box['x']+box['width']/2<middle)==(i in (1,2))
    assert (box['y']+box['height']/2<watch['y']+watch['height']/2)==(i in (1,3))
  await check_layout()
  pc.on('pageerror',lambda e:print('PAGE ERROR',e,flush=True))
  await pc.screenshot(path=str(root.parent/'first.png'))
  print('Page errors', errors,flush=True)
  await pc.locator('#rightSide #stage canvas').wait_for(state='attached',timeout=12000)
  assert await pc.locator('#rightSide #stage canvas').is_hidden()
  assert await pc.locator('#cameraStart').inner_text()=='开始'
  await pc.locator('#openConsole').click()
  await pc.wait_for_function('document.querySelector("#addr").textContent.includes("display")')
  await pc.locator('#ip').select_option('127.0.0.1')
  await pc.locator('#toggle').click()
  await phone.goto(await pc.locator('#addr').inner_text())
  await phone.locator('main[data-blank]').wait_for(state='attached')
  assert await phone.locator('.stage canvas').is_hidden()
  # Use the actual pause button after step changes on a software GPU.
  await phone.evaluate("""()=>{setInterval(()=>document.querySelector('button[aria-label="暂停"]')?.click(),200)}""")
  await pc.bring_to_front()
  await pc.locator('#backHome').click()
  await pc.locator('#cameraStart').click()
  try:
   await pc.locator('#cameraPreview').wait_for(timeout=12000)
  except Exception:
   print('Preview error',await pc.locator('#camNote').inner_text(),errors,flush=True)
   raise
  async def show(item,cond):
   global current
   current=item
   for i in range(100):
    d=await (await pc.request.get(base+'state')).json()
    q=d['state'].get('queue')
    if q and cond(q,d) and d['clients'] and d['clients'][0]['Revision']==d['state']['revision'] and d['panel']['Confirmed'] and d['panel']['Groups']==d['target']:
     print(item,d['step'],q['Phase'],q['Message'],flush=True);return d
    await asyncio.sleep(.12)
   print('FAILED',item,q,frames[item][1:],errors,await pc.locator('#camNote').inner_text(),flush=True)
   await pc.screenshot(path=str(root.parent/'queue-fail.png'))
   raise AssertionError(item)
  async def clear():
   return await show('empty',lambda q,d:not q['Release'] and d['status']!='incorrect')
  await clear()
  if '--resilience' in sys.argv:
   # Reload the owner tab while the source remains live. Force a dropped
   # sample and require the real recovery path to resume new observations.
   await pc.reload()
   await pc.locator('#cameraPreview').wait_for(timeout=12000)
   await pc.route('**/camera?do=sample',lambda route:route.fulfill(json={'running':False}),times=1)
   async with pc.expect_response(lambda r:'do=recover' in r.url,timeout=12000) as event:
    await asyncio.sleep(.15)
   assert (await event.value).status==200
   await pc.wait_for_function("document.querySelector('#camNote').textContent.includes('帧 ')",timeout=12000)
   assert not (await clear())['state']['queue']['Items']
   print('Owner reload and interrupted stream OK',flush=True)
  async def blank():
   await pc.locator('#rightSide[data-blank]').wait_for()
   for part in ['canvas','#title','#chips','#play','#reset','#counter','#next']:
    assert await pc.locator('#rightSide #stage '+part).is_hidden(),part
   await phone.locator('main[data-blank]').wait_for(state='attached')
   assert await phone.locator('.stage canvas').is_hidden()
  await blank()
  await check_layout()
  await pc.locator('#fitFrame').click()
  await check_layout()
  await pc.locator('#fitFrame').click()
  async def restart():
   await pc.locator('#cameraEnd').click()
   await pc.locator('#cameraStart').wait_for()
   for action in ['reset','1']:
    r=await pc.request.post(base+'action?do='+action,headers={'Origin':base.rstrip('/'),'X-Matter':'1'})
    assert r.ok
   await pc.locator('#cameraStart').click()
   await clear()
  d=await show('excess',lambda q,d:d['status']=='incorrect' and all(rgb==[255,0,0] for rgb in d['target'].values()))
  assert not d['state']['queue']['Items'] and d['state']['queue']['Next']==1
  await pc.wait_for_function("document.querySelectorAll('#bins .wrong').length===4")
  await pc.screenshot(path=str(root.parent/'batch-limit.png'))
  d=await show('five',lambda q,d:q['Release'])
  assert d['status']=='ready' and d['state']['queue']['Next']==2
  assert sorted(p['Kind'] for p in d['state']['queue']['Items'] if p['Box']==1)==['axle','axle','base','cap','wheel']
  await pc.wait_for_function("document.querySelectorAll('#bins [data-bin] .piece').length===5")
  await pc.locator('#undoEntry').click()
  await clear()
  for slot,(frame,kinds) in enumerate([('batch',['base','cap','axle']),('covers',['shell','shell','keys']),('controls',['dial','wheel','axle'])],1):
   d=await show(frame,lambda q,d:q['Release'])
   row=[p['Kind'] for p in d['state']['queue']['Items'] if p['Box']==slot]
   assert sorted(row)==sorted(kinds),(row,frames[frame][1:])
   assert d['state']['queue']['Next']==slot+1 and d['target'][str(slot)]==[255,180,80]
   await pc.wait_for_function(f"""document.querySelectorAll('#bins [data-bin="{slot}"] .piece').length==={len(kinds)}""")
   await blank()
   if slot==1:
    await pc.screenshot(path=str(root.parent/'batch-intake.png'))
    current='cap'
    await asyncio.sleep(1.25)
    same=await (await pc.request.get(base+'state')).json()
    assert same['state']['queue']==d['state']['queue']
   d=await clear()
  assert d['state']['queue']['Phase']=='pick'
  assert len(d['state']['queue']['Items'])==9
  await pc.locator('#rightSide #stage[data-step="1"] canvas').wait_for()
  await phone.locator('.stage canvas').wait_for()
  assert await pc.locator('#rightSide #play').inner_text()=='暂停'
  await pc.locator('#queueMode').click()
  await blank()
  await pc.locator('#queueMode').click()
  await pc.locator('#rightSide #stage[data-step="1"] canvas').wait_for()
  await phone.locator('.stage canvas').wait_for()
  await pc.locator('#rightSide #play').click()
  async def cue(mode,kind,slot):
   selector=f'canvas[data-cue="{mode}"][data-part="{kind}"]'
   await phone.locator(selector).wait_for(timeout=6000)
   await pc.locator(f'#rightSide #stage[data-cue="{mode}"][data-part="{kind}"]').wait_for(timeout=6000)
   await pc.wait_for_function(f'''document.querySelectorAll('#bins .needed').length===1&&document.querySelector('#bins [data-bin="{slot}"] .needed[data-part="{kind}"]')!==null''')
   state=await (await pc.request.get(base+'state')).json()
   assert state['state']['cue']['box']==slot
   assert all(v==([255,180,80] if int(k)==slot else [0,0,0]) for k,v in state['target'].items())
  await cue('single','base',1)
  await pc.screenshot(path=str(root.parent/'ordered-first.png'))
  await phone.screenshot(path=str(root.parent/'ordered-phone-first.png'))
  d=await show('cap',lambda q,d:d['status']=='incorrect')
  assert not any(p['Taken'] for p in d['state']['queue']['Items'])
  d=await show('base',lambda q,d:q['Phase']=='pick' and any(p['Taken'] for p in q['Items']) and d['status']=='ready')
  await cue('assembly','cap',1)
  await pc.screenshot(path=str(root.parent/'ordered-second.png'))
  await phone.screenshot(path=str(root.parent/'ordered-phone-second.png'))
  await clear()
  assert d['state']['queue']['Phase']=='pick'
  d=await show('wrongpair',lambda q,d:d['status']=='incorrect' and all(rgb==[255,0,0] for rgb in d['target'].values()))
  d=await show('cap',lambda q,d:q['Phase']=='join' and d['status']=='ready')
  assert sum(p['Taken'] for p in d['state']['queue']['Items'])==2 and d['step']==1
  await pc.wait_for_function("document.querySelectorAll('#bins .taken').length===2")
  await pc.screenshot(path=str(root.parent/'pair-confirm.png'))
  d=await show('m1',lambda q,d:q['Phase']=='return')
  assert d['step']==2 and d['state']['queue']['Items'][-1]['Box']==1
  await pc.locator('#restartBins').click()
  await pc.get_by_role('button',name='取消',exact=True).click()
  assert (await (await pc.request.get(base+'state')).json())['step']==2
  await pc.locator('#restartBins').click()
  await pc.locator('#confirmRestart').click()
  await blank()
  d=await show('m1',lambda q,d:q['Phase']=='load' and d['step']==1 and not q['Items'] and q['Next']==1)
  assert d['vision']['Mode']=='camera' and d['panel']['Active'] and d['target']['1']==[255,180,80]
  await clear()
  print('RESTART, BLACKOUT AND CONNECTIONS OK',flush=True)
  assert not errors,errors
  print('BATCH INTAKE AND MERGE OK',flush=True)
  if '--batch-only' in sys.argv:
   await b.close()
   return
  await restart()
  # No real camera or lamp is touched by this fixture. Delete one of two
  # identical parts, then keep showing it before removing it from the picture.
  await show('shell',lambda q,d:len(q['Items'])==1)
  await clear()
  await show('shell',lambda q,d:len(q['Items'])==2)
  await pc.wait_for_function("document.querySelectorAll('#bins [data-part=shell]').length===2")
  await pc.get_by_role('button',name='删除 1 号框的壳片',exact=True).click(timeout=4000)
  await pc.wait_for_function("!document.querySelector('#bins [data-bin=\"1\"] [data-part=shell]')")
  await asyncio.sleep(1.1)
  assert await pc.locator('#bins [data-bin="2"] [data-part=shell]').count()==1
  assert await pc.locator('#bins [data-bin="1"] [data-part=shell]').count()==0
  await pc.get_by_role('button',name='删除 2 号框的壳片',exact=True).click()
  d=await clear()
  assert not d['state']['queue']['Items']
  print('DELETE AND CLEAR OK',flush=True)
  # Start a fresh round for the eight-step test with the original slot order.
  await restart()
  for i,k in enumerate(kit):
   d=await show(k,lambda q,d:len(q['Items'])==i+1 and q['Release'])
   assert d['state']['queue']['Items'][-1]['Box']==i%4+1
   if i==1:await asyncio.sleep(.7)
   await clear()
  await pc.wait_for_function("document.querySelectorAll('#bins img').length===9")
  assert await pc.locator('#bins canvas').count()==0
  await pc.screenshot(path=str(root.parent/'queue.png'))
  await show('dial',lambda q,d:d['status']=='incorrect' and all(v==[255,0,0] for v in d['target'].values()))
  await clear()
  recipes=[('base','cap'),('shell','axle'),('m2','axle'),('m3','shell'),('m4','wheel'),('m5','dial'),('m6','keys'),('m7','m1')]
  for i,pair in enumerate(recipes,1):
   if i<=2:
    if i==2:await show('empty',lambda q,d:q['Phase']=='pick')
    first,second=pair[::-1] if reverse else pair
    await cue('single',first,1 if i==1 else 3)
    if reverse:
     await phone.screenshot(path=str(root.parent/f'reverse-phone-{i}-first.png'))
    d=await show(first,lambda q,d:q['Phase']=='pick' and sum(p['Taken'] for p in q['Items'])==1)
    await cue('assembly',second,2 if i==1 else 4)
    if reverse:
     assert d['state']['cue']['side']==0
     await pc.screenshot(path=str(root.parent/f'reverse-pc-{i}-second.png'))
     await phone.screenshot(path=str(root.parent/f'reverse-phone-{i}-second.png'))
   if i==7:
    current='m5'
    await asyncio.sleep(1.8)
    remembered=await (await pc.request.get(base+'state')).json()
    assert remembered['status']!='incorrect' and remembered['state']['completedThrough']==6 and remembered['state']['cue']['kind']=='keys'
   d=await show('pair'+str(i),lambda q,d:q['Phase']=='join' and d['status']=='ready')
   assert sorted(p['Kind'] for p in d['state']['queue']['Items'] if p['Taken'])==sorted(pair)
   assert d['step']==i
   next_phase='return' if i==1 else 'done' if i==8 else 'pick'
   d=await show('m'+str(i),lambda q,d:q['Phase']==next_phase and d['step']==i+1)
   assert len(d['state']['queue']['Items'])==9-i
   slot=[0,1,3,1,1,1,1,1,1][i]
   assert d['state']['queue']['Items'][-1]==dict(Kind='m'+str(i),Box=slot,Taken=1<i<8)
   light=slot if i==1 else None if i==8 else next(p['Box'] for p in d['state']['queue']['Items'] if p['Kind']==recipes[i][1])
   assert all(v==([255,180,80] if int(k)==light else [0,0,0]) for k,v in d['target'].items())
   if i==1:
    await pc.wait_for_function("document.querySelector('#bins [data-part=m1]')!==null")
    await pc.locator('#rightSide #stage[data-step="2"]').wait_for()
    assert await pc.locator('#rightSide #play').is_enabled()
    assert await pc.locator('#rightSide #play').inner_text()=='暂停'
    await pc.screenshot(path=str(root.parent/'queue-merge.png'))
   # Pause after verifying auto-play so software-rendered 3D doesn't starve
   # the camera and the second (phone) tab in the next pickup cycle.
   if i<8:
    await pc.locator(f'#rightSide #stage[data-step="{i+1}"]').wait_for()
    await pc.locator('#rightSide #play').click()
   # The reused body may stay in frame while presenting the next new part.
  assert not errors,errors
  print('SINGLE ZONE END-TO-END OK',flush=True)
  await b.close()
try:asyncio.run(run())
finally:app.terminate();app.wait();http.shutdown()
