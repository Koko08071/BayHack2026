// Runs only on the PC. The paired JPEG and all observations share vision.seq.
;(()=>{
const $=id=>document.getElementById(id), surface=$('cameraPreview'),pen=surface.getContext('2d')
const scan=document.createElement('canvas');scan.width=480;scan.height=270
const ctx=scan.getContext('2d',{willReadFrequently:true}),gate=new ProgressGate()
let boxes=[],draft=[],first=null,calibrating=false
const key='matter-fixed-rois-v2'
const names={base:'摇杆座',cap:'摇杆帽',axle:'轴',shell:'壳片',wheel:'长条',dial:'旋钮',keys:'四键',stick:'摇杆'}
const labels=['1 号格','2 号格','3 号格','4 号格','展示区']
const allowed=['base cap','shell axle','shell axle','shell','wheel','dial','keys','stick'].map(x=>x.split(' '))
const valid=rs=>Array.isArray(rs)&&rs.length===5&&rs.every((r,i)=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[0]>=0&&r[1]>=0&&r[2]>=30&&r[3]>=30&&r[0]+r[2]<=1280&&r[1]+r[3]<=720&&!rs.slice(0,i).some(b=>intersects(r,b)))
function intersects([x,y,w,h],[a,b,c,d]){return x<a+c&&a<x+w&&y<b+d&&b<y+h}
try{const r=JSON.parse(localStorage.getItem(key));if(valid(r))boxes=r}catch{}
const inside=([x,y,w,h],a,b)=>a>x&&a<x+w&&b>y&&b<y+h
let session='',source='',epoch=0,step=0,seq=-1,polling=false,active=false,locked=false,runId=0
let confirmedPins=false, takeover=false, proposal=-1, candidate=-1, count=0, since=0
let stable={},history=[],wrongCount=0,wrongName='',clearCount=0,blind=0,lastTime=0,heldError=false
function reset(previous=-1){confirmedPins=previous===2;gate.reset(previous);wrongCount=clearCount=blind=0;heldError=false;lastTime=0}
function resetScan(){stable={};history=[]}
function show(t){$('camNote').textContent=t}
function clearCandidate(){candidate=proposal=-1;count=0;since=0;$('takeConfirm').hidden=true}
function leaveCheck(){takeover=false;clearCandidate();$('handover').textContent='接手检查';$('takeNote').textContent=''}
$('handover').onclick=()=>{
 if(takeover){leaveCheck();reset();return}
 if(!active||!boxes.length||calibrating){show('先开启相机并完成标定');return}
 reset();resetScan();clearCandidate();takeover=true
 $('handover').textContent='取消接手检查'
 $('takeNote').textContent='将当前合件单独放入展示区。请核对建议后再继续。'
}
$('takeConfirm').onclick=async()=>{
 if(proposal<0||!takeover)return
 const n=proposal+2
 await refresh(n===9?'finish':String(n))
 leaveCheck();reset(n===4?2:-1)
}
function propose(scene,now){
 const visible=[...new Set(scene.visible)]
 const k=visible.length===1?visible[0]:-1
 if(candidate!==k||k<0){clearCandidate();candidate=k;since=now}
 if(k<0){$('takeNote').textContent='没有唯一可判断的合件，请调整朝向或人工选步。';return}
 if(++count<5||now-since<1200)return
 const seen=['摇杆组件','单轴正壳','双轴正壳','无可见轴的壳片','背面长条','背面长条与旋钮','正面四键','正面四键与摇杆'][k]
 const to=['插第一根轴','插第二根轴','合上外壳','装背面长条','装偏心旋钮','翻面装四键','装入摇杆','完成'][k]
 $('takeNote').textContent='看到'+seen+'。'+(k===3?'裸壳与合壳外观相近，请先检查是否合拢。':'请核对实物，特别是背面和已暂存的零件。')
 proposal=k;$('takeConfirm').hidden=false;$('takeConfirm').textContent='确认 · '+to
}
function guide(){
 $('roiNote').textContent=calibrating?'点击'+labels[draft.length]+'的'+(first?'右下角':'左上角')+'，区域之间请勿重叠。':boxes.length?'已保存四格和展示区。镜头移动后请重新标定。':'先开相机，再按实体灯号框选 4 个格子和展示区。'
 $('calibrate').textContent=calibrating?'取消标定':'标定五个区域'
}
guide()
$('rescan').onclick=()=>{window.resetBins?.();resetScan();reset();show('扫描中，请移开双手')}
$('calibrate').onclick=()=>{
 leaveCheck();calibrating=!calibrating;draft=[];first=null;resetScan();reset();guide()
}
surface.onclick=e=>{
 if(!calibrating)return
 const b=surface.getBoundingClientRect()
 const x=Math.round((e.clientX-b.left)*1280/b.width),y=Math.round((e.clientY-b.top)*720/b.height)
 if(!first){first=[x,y];guide();return}
 const r=[...first,x-first[0],y-first[1]]
 first=null
 if(r[2]<30||r[3]<30||draft.some(b=>intersects(r,b))){$('roiNote').textContent='区域太小或重叠，请重新点击'+labels[draft.length]+'左上角。';return}
 draft.push(r)
 if(draft.length===5){boxes=draft;calibrating=false;localStorage.setItem(key,JSON.stringify(boxes));resetScan();reset()}
 guide()
}
function mark(image,d){
 pen.drawImage(image,0,0,1280,720)
 if(window.singleCamera&&source!=='demo'&&!takeover){
  const {x,y,w,h}=singleSubject.zone
  ctx.clearRect(0,0,480,270)
  ctx.drawImage(image,x,y,w,h,x*.375,y*.375,w*.375,h*.375)
  const q=window.currentSnapshot?.state.queue
  if(window.currentSnapshot?.state.modelId==='plane'){
   let rows=(d.plane||[]).map(b=>b.slice())
   if(!rows.length)rows=[[d.planeReady&&!d.hands?'empty':'unknown']]
   if(q?.Phase!=='load'){
    const whites=rows.filter(b=>b[0]==='white23')
    if(step===1&&q?.Phase==='join'&&rows.length===1&&whites[0]&&whites[0][4]>whites[0][3]*1.2)whites[0][0]='a1'
    // Both inputs are white 2×3 plates. An unmoved first plate alone
    // cannot prove a second instance was picked.
    if(step===2&&whites.length)whites.sort((a,b)=>b[2]-a[2])[0][0]='a1'
   }
   window.singleCamera(image,rows,pen)
   const detected=rows.length>1?{parts:rows.map(b=>b[0])}:{part:rows[0][0]}
   return {event:'subject',...detected,locations:{}}
  }
  // The 480px preview can erase the thin line between the two fitted halves.
  // Read the original pixels only for a single candidate after pair validation.
  const verify=(step===4&&q?.Phase==='join'||step===5)?shell=>{
   if(d.shellView?.[0]==='single')return false
   const {data}=pen.getImageData(x,y,w,h)
   return seamMatch(seamFeatures(shell,{data,width:w,height:h,x,y}),shellSeamModel)
  }:null
  const pixels=ctx.getImageData(0,0,480,270).data
  let scene=inspectKit(pixels,verify,false,q?.Phase==='pick'||q?.Phase==='join'?step:0)
  if(step===1&&q?.Phase==='join'&&!scene.assembled||step===8&&['pick','join'].includes(q?.Phase)&&!scene.visible.includes(7)&&!scene.loose.length){
   const bright=inspectKit(pixels,verify,true)
   if(bright.assembled||step===8&&(bright.loose.length||bright.visible.includes(7)))scene=bright
  }
  let subjects=q?.Phase==='load'?singleSubject.batch(d,scene):
   (['pick','join'].includes(q?.Phase)||q?.Phase==='return'&&step===2)?singleSubject.assembly(d,scene,step,q.Phase,q.Carry):[singleSubject(d,scene,step,q?.Phase)]
  if(q?.Refill&&subjects.length===1)subjects=[singleSubject(d,scene,step,q.Phase)]
  window.singleCamera(image,subjects,pen)
  const detected=subjects.length>1?{parts:subjects.map(b=>b[0])}:{part:subjects[0][0]}
  return {event:'subject',...detected,locations:{}}
 }
 window.singleCamera?.(image,[['demo']],pen)
 if(!calibrating&&surface.parentElement.id==='stream'){
  if(boxes.length){
   pen.save();pen.strokeStyle='#43ebbd';pen.lineWidth=3;pen.setLineDash([14,10]);pen.strokeRect(...boxes[4]);pen.restore()
  }
  return
 }
 pen.font='bold 24px sans-serif';pen.lineWidth=4
 ;(calibrating?draft:boxes).forEach(([x,y,w,h],i)=>{
  pen.strokeStyle=i===4?'#31d4ac':'#ffb44a';pen.strokeRect(x,y,w,h)
  pen.fillStyle='#171a20';pen.fillRect(x,y,90,32);pen.fillStyle='white';pen.fillText(labels[i],x+2,y+25)
 })
 if(first){pen.fillStyle='#ffb44a';pen.fillRect(first[0]-5,first[1]-5,10,10)}
 for(const [k,x,y,w,h] of d.inventory||[]){
  pen.strokeStyle='#66baff';pen.lineWidth=2;pen.strokeRect(x-w/2,y-h/2,w,h)
  pen.fillStyle='#153457';pen.fillRect(x-41,y-12,82,26);pen.fillStyle='#fff';pen.font='18px sans-serif';pen.fillText(names[k]||k,x-38,y+8)
 }
}
function locate(d){
 // A hand crossing a bin should not relabel the remaining inventory.
 if(d.hands>0){history=[];return stable}
 const sample={}
 for(const [k,x,y,w,h] of d.inventory||[]){
  if(!names[k])continue
  const rect=[x-w/2,y-h/2,w,h]
  const hit=boxes.slice(0,4).map((b,i)=>intersects(b,rect)?i+1:0).filter(Boolean)
  if(hit.length!==1)continue
  const b=boxes[hit[0]-1]
  if(!inside(b,x,y)||x-w/2<b[0]-4||x+w/2>b[0]+b[2]+4||y-h/2<b[1]-4||y+h/2>b[1]+b[3]+4)continue
  const ids=sample[k]??=[]
  if(!ids.includes(hit[0]))ids.push(hit[0])
 }
 history.push(sample);if(history.length>5)history.shift()
 if(history.length<5)return stable
 const out={}
 for(const k of Object.keys(names))for(let id=1;id<=4;id++){
  if(history.filter(f=>f[k]?.includes(id)).length>=4)(out[k]??=[]).push(id)
 }
 stable=out;return out
}
function judge(image,d){
 const now=performance.now()
 if(now-lastTime>1500&&lastTime){if(now-lastTime>4000)reset(confirmedPins?2:-1);resetScan();clearCandidate()}
 lastTime=now
 if(calibrating||(!boxes.length&&source!=='demo'))return {event:'idle',locations:{}}
 const i=step-1
 const locations=source==='demo'?{}:locate(d)
 ctx.fillStyle='#eee';ctx.fillRect(0,0,480,270)
 const [x,y,w,h]=source==='demo'?[0,0,1280,720]:boxes[4]
 ctx.drawImage(image,x,y,w,h,x*.375,y*.375,w*.375,h*.375)
 const scene=inspectKit(ctx.getImageData(0,0,480,270).data)
 if(takeover){propose(scene,now);return {event:'idle',locations}}
 if(i===3&&scene.visible.includes(2))confirmedPins=true
 if(i===3&&confirmedPins){
  // The preceding action already verified two pins. A render stall may invalidate
  // consecutive frames but cannot undo a completed action in the same session.
  if(gate.last!==null&&now-gate.last>1100)gate.reset(2)
  gate.pins=true;gate.before=true
 }
 const result=heldReport(i,scene,d)
 const held=[...new Set(result.held)].filter(k=>names[k])
 const bad=held.find(k=>!allowed[i].includes(k)&&!(k==='shell'&&(i>=4||held.length>1)))
 const good=held.find(k=>allowed[i].includes(k))
 if(bad){wrongCount=wrongName===bad?wrongCount+1:1;wrongName=bad;clearCount=0}
 else{wrongCount=0;clearCount++}
 const pass=gate.observe(i,scene,d.hands>0,!!bad,now,i===0&&allowResume)
 if(pass){return {event:'pass',locations}}
 if(bad&&wrongCount>=2){heldError=true;return {event:'wrong',part:bad,locations}}
 if(!bad&&heldError&&clearCount>=4&&(good||!d.hands)){heldError=false;return {event:'clear',locations}}
 if(gate.frames>0)return {event:'checking',locations}
 if(good&&!bad)return {event:'pick',part:good,locations}
 return {event:'idle',locations}
}
// Per-frame data URLs remain in Chrome's image cache long after the element
// is gone. A bitmap has explicit ownership, even on stale or failed frames.
async function decodeCameraFrame(jpeg){
 let bytes
 if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(jpeg)
 else{
  const raw=atob(jpeg)
  bytes=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
 }
 return createImageBitmap(new Blob([bytes],{type:'image/jpeg'}))
}
let allowResume=true
const ownerKey='matter.camera.owner.v1'
let ownerServer='',retryAt=0,failures=0,ownerChecked=false
function owner(){
 try{return JSON.parse(sessionStorage.getItem(ownerKey))}catch{return null}
}
function remember(value){
 try{if(value)sessionStorage.setItem(ownerKey,JSON.stringify(value));else sessionStorage.removeItem(ownerKey)}catch{}
}
function attach(a,state){
 ownerServer=state.state.sessionId
 active=true;epoch=a.epoch;step=state.step;seq=a.seq??-1;session=a.session;source=a.source
 ownerChecked=true;retryAt=failures=0
 remember({server:ownerServer,session,source})
 reset();resetScan();allowResume=true
 $('cameraStart').disabled=true;$('cameraEnd').hidden=false;$('cameraDetails').open=true
 show('正在初始化相机…');sample(++runId)
}
async function recover(id){
 if(!active||id!==runId||Date.now()<retryAt||failures>=4)return
 retryAt=Date.now()+Math.min(15000,2000*2**failures++)
 try{
  const a=await post('/camera?do=recover',{session,epoch})
  if(id!==runId||!active)return
  session=a.session;source=a.source;seq=a.seq;sync(a.step,a.epoch)
  remember({server:ownerServer,session,source})
  clearCandidate();resetScan();reset()
  show('已重新连接，正在等待新画面')
 }catch{if(id===runId)show('相机暂时离线，已保留装配进度')}
}
async function post(url,data={}){
 const r=await fetch(url,{method:'POST',headers:{'X-Matter':'1','Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(5000)})
 if(!r.ok)throw Error(await r.text())
 return r.json()
}
function sync(n,e){
 if(n!==step||e!==epoch){
  reset();step=n;epoch=e;allowResume=false
 }
}
async function sample(id){
 if(!active||id!==runId)return
 const started=performance.now()
 let interval=120
 try{
  const sampledEpoch=epoch
  const data=await post('/camera?do=sample')
  if(id!==runId)return
  if(!data.running||data.session!==session){
   show(data.message||'取流中断，已保留进度')
   if(failures<4)await recover(id)
   else show('连接未恢复，请检查 USB 和 DroidCam，关闭相机后重新开启')
   interval=1000;return
  }
  const d=data.vision
  if(d&&d.seq<=seq)return
  if(!d||!data.jpeg){clearCandidate();show(data.error||data.message||'等待相机与手部识别就绪…');return}
  interval=75
  seq=d.seq
  const img=await decodeCameraFrame(data.jpeg)
  let verdict
  try{
   if(id!==runId||!active)return
   if(sampledEpoch!==epoch||window.currentSnapshot&&window.currentSnapshot.epoch!==epoch)return
   verdict=mark(img,d)||judge(img,d)
  }finally{img.close()}
  failures=0;retryAt=0
  const sentStep=step
  const reply=await post('/observe',{seq,session,epoch,step,...verdict})
  if(id!==runId)return
  if(verdict.event==='pass'&&reply.step===sentStep+1&&reply.status==='correct'){
   reset(reply.step-2);step=reply.step;epoch=reply.epoch;allowResume=false
  }
  if(verdict.event==='subject'&&(reply.epoch>epoch||reply.revision>window.currentSnapshot?.state.revision)){
   if(reply.epoch>epoch)sync(reply.step,reply.epoch)
   await refresh()
  }
  if(!reply.active){await end('组装完成');return}
  show((source==='demo'?'合成画面 · 只演示摇杆':window.singleCamera?'单区识别':calibrating||!boxes.length?'仅预览 · 完成标定后开始判定':'实时识别')+' · 帧 '+seq)
 }catch(e){if(id===runId)show(e.message.includes('stale')?'正在同步服务器进度':e.message)}
 finally{if(active&&id===runId)setTimeout(()=>sample(id),Math.max(4,interval-(performance.now()-started)))}
}
async function end(msg,notify=true){
 remember(null)
 active=false;runId++;window.onCameraEnd?.();resetScan();reset();leaveCheck()
 try{if(notify)await post('/camera?do=stop');show(msg)}
 catch(e){show(e.message)}
 $('cameraStart').disabled=false
 $('cameraEnd').hidden=true
 pen.clearRect(0,0,1280,720);refresh()
}
$('cameraStart').onclick=async()=>{
 if(locked||active)return
 locked=true
 try{
  const a=await post(window.singleCamera?'/camera?do=start&queue=1':'/camera?do=start')
  const state=await (await fetch('/state',{signal:AbortSignal.timeout(5000)})).json()
  if(state.vision.Mode!=='camera')throw Error('相机状态已改变')
  if(window.singleCamera)render(state)
  attach(a,state)
 }catch(e){show(e.message)}
 finally{locked=false}
}
$('cameraEnd').onclick=()=>end('已停止相机')
window.cameraRender=d=>{
 if(!active){
  if(!ownerChecked&&!locked&&d.resumeCamera&&window.singleCamera&&!d.vision.Mode&&document.visibilityState==='visible'){
   ownerChecked=true
   queueMicrotask(()=>$('cameraStart').click())
   return
  }
  if(!ownerChecked&&!locked&&d.vision.Mode==='camera'){
   const previous=owner()
   ownerChecked=true
   if(previous&&previous.server===d.state.sessionId&&!!d.state.queue===!!window.singleCamera){
    // The page can reload mid-step. Reuse only this tab's existing session.
    queueMicrotask(()=>{if(!locked&&!active)attach({...previous,epoch:d.epoch},d)})
   }
  }
  return
 }
 if(ownerServer!==d.state.sessionId||d.vision.Mode!=='camera'){
  end('已停止相机',false);return
 }
 if(d.epoch>epoch){sync(d.step,d.epoch);leaveCheck()}
}
})()
