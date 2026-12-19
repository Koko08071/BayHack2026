;(()=>{
 const $=id=>document.getElementById(id)
 const slots=['cameraPreview','cameraStart','cameraEnd'].map(id=>{
  const node=$(id),mark=document.createComment(id);node.before(mark);return {node,mark}
 })
 function switchView(home){
  $('workbench').hidden=!home;$('original').hidden=home
  for(const {node,mark} of slots){
   if(!home)mark.after(node)
   else if(node.id==='cameraPreview')$('ambient').after(node)
   else $('queueMode').before(node)
  }
  if(!home)$('cameraDetails').open=true
  if(window.currentSnapshot)syncCamera()
  window.scrollTo(0,0)
 }
 $('backHome').onclick=()=>switchView(true)
 $('openConsole').onclick=()=>switchView(false)
 switchView(true)
 // Align the label to the bottom edge of the guide in both cover and fit views.
 const preview=$('cameraPreview'),zone=singleSubject.zone
 const guideOffset=zone.y+zone.h-preview.height/2
 $('visionZone').style.setProperty('--zoneByWidth',100*guideOffset/preview.width+'cqw')
 $('visionZone').style.setProperty('--zoneByHeight',100*guideOffset/preview.height+'cqh')
 $('fitFrame').onclick=()=>{
  const overview=$('watch').classList.toggle('overview')
  $('fitFrame').textContent=overview?'铺满':'全景'
 }
 const ids=[1,2,3,4],names={...partNames,axle:'十字轴',m1:'摇杆组件',m2:'单轴正壳',m3:'双轴正壳',m4:'合拢壳体',m5:'长条壳体',m6:'背面组件',m7:'四键主体',m8:'完整手柄'}
 const lamps=ids.map(i=>{
  const label=document.createElement('span'),dot=document.createElement('i')
  label.append(dot,String(i));$('signals').append(label);return dot
 })
 const cards=ids.map(i=>{
  const el=document.createElement('div')
  el.className='bin';el.dataset.bin=i
  el.innerHTML='<div class="binTop"><strong>'+i+'</strong><span>—</span></div><div class="binModels"></div><div class="binName">待识别</div>'
  $('bins').append(el)
  const models=el.querySelector('.binModels')
  models.setAttribute('aria-label',i+' 号格零件模型')
  return {el,models,count:el.querySelector('span'),name:el.querySelector('.binName')}
 })
 const bg=$('ambient').getContext('2d')
 let unsureSince=0,lastFrame=0,lastEvent='',previousStep,previousStatus,previousMode,previousPanel,previousPick=''
 const handRecipes=[[],['base','cap'],['shell','axle'],['m2','axle'],['m3','shell'],['m4','wheel'],['m5','dial'],['m6','keys'],['m7','m1']]
 let recipes=handRecipes
 const choice=$('modelChoice')
 choice.onchange=async()=>{
  const modelId=choice.value
  choice.disabled=true
  try{
   const response=await fetch('/api/model',{method:'POST',headers:{'Content-Type':'application/json','X-Matter':'1'},body:JSON.stringify({modelId,revision:window.currentSnapshot?.state.revision})})
   if(!response.ok)log(await response.text(),'bad')
  }finally{choice.disabled=false;refresh()}
 }
 const endStep=d=>d?.state.modelId==='plane'?16:9
 async function queueCommand(action,params={}){
  try{
   const response=await fetch('/queue?'+new URLSearchParams({do:action,...params}),{method:'POST',headers:{'X-Matter':'1'}})
   if(!response.ok)throw Error(await response.text())
   render(await response.json())
  }catch(e){log(e.message,'bad');refresh()}
 }
 $('queueMode').onclick=()=>queueCommand(window.currentSnapshot.state.queue.Phase==='load'?'assemble':'load')
 $('undoEntry').onclick=()=>queueCommand('undo')
 const restartDialog=$('restartDialog')
 let restartAt
 $('restartBins').onclick=()=>{
  const d=window.currentSnapshot
  restartAt={session:d.state.sessionId,epoch:d.epoch}
  restartDialog.returnValue=''
  restartDialog.showModal()
 }
 restartDialog.onclose=async()=>{
  if(restartDialog.returnValue!=='restart')return
  $('restartBins').disabled=true
  try{await queueCommand('restart',restartAt)}
  finally{$('restartBins').disabled=false}
 }
 function log(message,type='',at=''){
  if(!message)return
  const entry=document.createElement('li'),time=document.createElement('time')
  time.textContent=at||new Date().toTimeString().slice(0,8)
  entry.className=type;entry.append(time,message)
  const list=$('events')
  list.prepend(entry)
  if(list.children.length>50)list.lastChild.remove()
 }
 function describe(parts){
  const tally=new Map()
  for(const k of parts)tally.set(k,(tally.get(k)||0)+1)
  return [...tally].map(([k,n])=>(names[k]||k)+(n>1?' ×'+n:'')).join('、')
 }
 function drawModels(){
  const d=window.currentSnapshot,q=d?.state.queue,models=d?.state.modelId==='plane'?window.planeModels:window.partModels
  const items=q?.Items||[]
  const needed=[]
  if(q?.Phase==='pick'&&d.state.cue)needed.push(items[d.state.cue.index])
  if(q?.Phase==='return')needed.push(items.at(-1))
  const editable=q&&d.step>0&&d.step<endStep(d)&&d.status!=='waiting'&&['','camera'].includes(d.vision.Mode)
  cards.forEach((c,i)=>{
   const row=items.filter(p=>p.Box===i+1)
   const key=JSON.stringify([!!models,q?.Phase,editable,row.map(p=>[items.indexOf(p),p.Kind,p.Taken,needed.includes(p)])])
   if(key===c.key)return
   c.key=key;c.models.replaceChildren()
   c.models.style.setProperty('--cols',row.length<2?1:row.length<=4?2:Math.ceil(Math.sqrt(row.length)))
   for(const item of row){
    const kind=item.Kind,cell=document.createElement('div'),name=names[kind]||kind
    cell.className='piece'+(item.Taken?' taken':'')+(needed.includes(item)?' needed':'')
    cell.dataset.part=kind
    if(models?.[kind]){
     const img=new Image();img.alt=name;img.src=models[kind];cell.append(img)
    }else cell.textContent=name
    if(editable&&!(q.Phase==='return'&&item===items.at(-1))){
     const index=items.indexOf(item),remove=document.createElement('button')
     remove.type='button';remove.className='removePiece';remove.textContent='×'
     remove.title='删除 '+item.Box+' 号框的'+name
     remove.setAttribute('aria-label',remove.title)
     remove.onclick=async event=>{
      if(event.detail>1||remove.disabled)return
      const state=window.currentSnapshot.state
      const current=state.queue?.Items[index]
      if(!current||current.Box!==item.Box||current.Kind!==kind)return
      remove.disabled=true
      await queueCommand('remove',{index,rev:state.revision,box:item.Box,kind})
      remove.disabled=false
     }
     cell.append(remove)
    }
    c.models.append(cell)
   }
   c.count.textContent=row.length+' 件'
   const taken=row.filter(p=>p.Taken).map(p=>p.Kind)
   c.name.textContent=taken.length?describe(taken)+(taken.includes(q.Carry)?' · 继续使用':' · 已取出'):row.length?describe(row.map(p=>p.Kind)):'空框'
  })
 }
 window.renderBinModels=drawModels
 let detectedCount=0
 window.singleCamera=(image,subjects,pen)=>{
  lastFrame=performance.now()
  $('cameraPreview').style.visibility='visible'
  $('ambient').hidden=false
  if($('watch').classList.contains('overview'))bg.drawImage(image,0,0,160,90)
  const k=subjects[0][0]
  detectedCount=subjects.filter(b=>names[b[0]]).length
  const d=window.currentSnapshot,q=d?.state.queue
  const pairing=q?.Phase==='pick'||q?.Phase==='join'
  const confirmed=new Set((q?.Items||[]).filter(p=>p.Taken).map(p=>p.Kind))
  if(k!=='demo'){
   const z=singleSubject.zone
   pen.save();pen.lineJoin='round';pen.lineCap='round'
   pen.lineWidth=2;pen.strokeStyle='#f4fffcdb';pen.shadowColor='#133d36';pen.shadowBlur=3
   pen.setLineDash([10,10]);pen.strokeRect(z.x,z.y,z.w,z.h);pen.setLineDash([])
   pen.lineWidth=4;pen.strokeStyle='#e4fff7'
   for(const a of [-1,1])for(const b of [-1,1]){
    const cx=z.x+(a===1?z.w:0),cy=z.y+(b===1?z.h:0)
    pen.beginPath();pen.moveTo(cx-28*a,cy);pen.lineTo(cx,cy);pen.lineTo(cx,cy-28*b);pen.stroke()
   }
   pen.restore()
  }
  if(k!=='unknown')unsureSince=0
  else if(!unsureSince)unsureSince=performance.now()
  for(const [k,x,y,w,h] of subjects){
   if(!names[k]||!w||!h)continue
   const passed=q?.Phase==='return'&&q.Items.at(-1)?.Kind===k||q?.Phase==='pick'&&q.Carry===k&&subjects.length===1
   const checked=pairing&&confirmed.has(k)
   const checking=q?.Phase==='join'&&subjects.length===1&&k===(q?.Plane?'a':'m')+d.step
   const wrong=subjects.length>(pairing?2:singleSubject.boxCapacity)||!checking&&!checked&&d?.status==='incorrect'
   const label=names[k]+(passed?' · 已完成':checked?' · 已核对':checking?' · 核对中':'')
   pen.save();pen.strokeStyle=passed?'#4bff8d':wrong?'#ff5245':checked?'#56e0e5':'#ffc461';pen.lineWidth=4
   pen.strokeRect(x-6,y-6,w+12,h+12)
   const small=subjects.length>1
   pen.font='bold '+(small?18:25)+'px Microsoft YaHei';pen.fillStyle=passed?'#09633a':wrong?'#a9251c':checked?'#075960':'#81500b'
   const height=small?26:36
   const top=Math.max(0,y-height-7),left=Math.max(0,Math.min(x-6,1260-pen.measureText(label).width))
   pen.fillRect(left,top,pen.measureText(label).width+18,height);pen.fillStyle='white';pen.fillText(label,left+8,top+height*.75);pen.restore()
  }
  syncCamera()
 }
 function syncCamera(){
  const note=$('camNote').textContent
  const seen=lastFrame>0&&performance.now()-lastFrame<3500
  $('watch').classList.toggle('live',seen)
  if(window.currentSnapshot&&!window.currentSnapshot.vision.Mode){
   const start=$('cameraStart'),d=window.currentSnapshot
   start.disabled=d.step===endStep(d)
   start.textContent=!d.state.queue&&d.state.showAssembly===false&&!$('workbench').hidden?'开始':'开启相机'
   start.title=start.textContent==='开始'?'开启相机并开始分框':'开启相机'
  }
  const q=window.currentSnapshot?.state.queue
  $('cameraStatus').textContent=seen?(note.includes('合成')?'样例画面':q?.Phase==='load'?'中央录入':q?.Phase==='pick'?'逐件取料':q?.Phase==='join'?'装配检测':'中央识别'):'实时画面'
  $('queueGuide').hidden=!seen||!q
  const batch=q?.Phase==='load'&&!q.Refill&&!q.Release
  const unclear=unsureSince&&performance.now()-unsureSince>1100&&!q?.Release
  $('queueGuide').textContent=q?.OverLimit?q.Message:
   q?.Phase==='load'&&detectedCount>singleSubject.boxCapacity?'超过上限 · 检测到 '+detectedCount+' 件，请减至 '+singleSubject.boxCapacity+' 件以内':
   q?.Phase==='pick'&&window.currentSnapshot.status==='incorrect'?q.Message:
   q?.Phase==='pick'&&unclear?'请单独展示 '+window.currentSnapshot.state.cue?.label+'，避免遮挡':
   unclear?(batch?'请把零件分开放在 5 号区域内，避免遮挡':q?.Phase==='join'?'手持或放在桌面，完整展示合件':'请将零件完整放入 5 号区域'):
   batch&&detectedCount?'识别到 '+detectedCount+' 件 · 保持不动，一起入 '+q.Next+' 号框':q?.Message||''
  $('hintCam').hidden=seen
  if(!seen){
   const done=window.currentSnapshot?.step===endStep(window.currentSnapshot)
   $('hintTitle').textContent=done?'本轮组装完成':lastFrame?'画面已中断':'等待相机接入'
   $('hintText').textContent=done?'重置后可开始新一轮':lastFrame?'正在等待新画面':note||'点击开始，在 5 号区域分批录入零件'
   $('cameraPreview').style.visibility='hidden'
   $('ambient').hidden=true

  }
 }
 window.onCameraEnd=()=>{lastFrame=0;syncCamera()}
 new MutationObserver(syncCamera).observe($('roiNote'),{childList:true})
 new MutationObserver(syncCamera).observe($('camNote'),{childList:true})
 setInterval(()=>{if(lastFrame&&performance.now()-lastFrame>3500)syncCamera()},800)
 function record(d){
  const {vision:v,status,panel:p}=d
  const n=d.state.showAssembly===false?0:d.step
  if(previousMode!==v.Mode){
   if(v.Mode||previousMode)log(({camera:'相机已启动',replay:'样例回放已启动',live:'视觉日志已接入'})[v.Mode]||'自动输入已停止')
   previousMode=v.Mode;previousPick=''
  }
  const id=[v.At,v.Last,v.Accepted].join('|')
  if(v.Last&&lastEvent!==id)log(v.Last,/解除|通过|完成|两件已核对/.test(v.Last)?'ok':status==='incorrect'||/拿错|错误|暂停/.test(v.Last)?'bad':'',v.At)
  if(n!==previousStep){
   log(n===endStep(d)?'全部动作已完成':n?'第 '+n+' 步 · '+$('title').textContent:d.state.queue?.Phase==='load'?'开始分框':'等待开始',n===endStep(d)?'ok':'')
   previousPick=''
  }else if(previousStatus!==status&&(!v.Last||lastEvent===id)){
   if(status==='incorrect')log(d.state.error?.message||'请放回拿错的部件','bad')
   if(status==='waiting')log('识别已暂停','change')
   if(status==='ready')log(n?'已恢复组装':'已恢复分框','ok')
  }
  const pick=v.Health?.match(/已拿对 .+|正在核对装配/)?.[0]
  if(pick&&pick!==previousPick){log(pick,'ok');previousPick=pick}
  if(status==='incorrect')previousPick=''
  const panelFailure=p.Active&&/无法|超时|失败/.test(p.Message)
  if(panelFailure&&!previousPanel)log(p.Message,'bad')
  if(p.Confirmed||!p.Active)previousPanel=false
  else if(panelFailure)previousPanel=true
  previousStep=n;previousStatus=status;lastEvent=id
 }
 window.onSnapshot=d=>{
  const plane=d.state.modelId==='plane',kit=window.planeKit
  if(!choice.disabled)choice.value=plane?'plane':'19507D'
  if(plane&&kit){
   for(const [k,v] of Object.entries(kit.parts)){names[k]=v[0];partNames[k]=v[0]}
   recipes=[[],...kit.steps.map((s,i)=>{
    names['a'+(i+1)]=['前机身','对齐的机身','左翼机身','双翼机身','加长机身','弧头机身','前舱底板组件','完整舱底组件','前窗机身','双窗机身','带尾翼机身','尾翼居中组件','完整机尾组件','左翼尖组件','黄翼飞机'][i]
    return i?['a'+i,s.kind]:[s.kind]
   })]
  }else recipes=handRecipes
  window.currentSnapshot=d
  const q=d.state.queue,active=!!q&&d.vision.Mode==='camera'
  $('restartBins').hidden=!q||!['','camera'].includes(d.vision.Mode)||q.Phase==='load'&&!q.Items.length&&!q.Refill
  $('queueMode').hidden=!active||!['load','pick'].includes(q.Phase)
  if(q?.Phase==='load'&&d.step===1&&q.Items.length<(q.Plane?15:9)&&!q.Refill)$('queueMode').hidden=true
  $('queueMode').disabled=!!(q?.Release||q?.OverLimit||d.status==='waiting')
  $('queueMode').textContent=q?.Phase==='pick'?'补录零件':'开始组装'
  $('undoEntry').hidden=!active||q.Phase!=='load'||!q.Items.length
  $('undoEntry').textContent=q?.BatchSizes?.at(-1)>1?'撤销本批':'撤销'
  for(const id of ['calibrate','handover','rescan'])$(id).hidden=active
  if(active)$('roiNote').textContent=q.Phase==='load'?'5 号区域识别中，同批零件放入同一料格。':q.Message
  drawModels()
  const n=d.step,status=d.status,v=d.vision,p=d.panel
  const wrong=status==='incorrect',note=$('camNote').textContent
  $('result').dataset.status=status
  $('decision').textContent=wrong?(v.Last?.includes('拿错')&&!v.Last.includes('解除')?v.Last:'拿错部件，请放回后重选'):status==='waiting'?'识别已暂停，保持当前灯光':n===endStep(d)?'组装完成，请检查两面':!n?'等待开始':v.Mode==='camera'&&note.includes('仅预览')?'请先完成五区标定':v.Mode==='camera'&&/已拿对|正在核对/.test(v.Health)?v.Health.split(' · ').at(-1):$('title').textContent
  $('how').textContent=$('visionError').textContent||(!n||n===endStep(d)||status==='waiting'?$('subtitle').textContent:[d.state.hint,window.stepGuidance?.[n-1]].filter(Boolean).join('。'))
  if(d.state.showAssembly===false&&!active){
   $('decision').textContent=q?'分框已暂停':'等待开始'
   $('how').textContent=q?'开启相机后继续分框。':'点击「开始」打开相机。分框后，按照亮灯顺序逐件放入 5 号区。'
  }
  if(active&&status!=='waiting'){
   $('decision').textContent=q.Message
   $('how').textContent=q.OverLimit?'本次超量未入库。移走多余零件，剩余零件停稳约 1 秒后重新识别。':
    q.Phase==='pick'?(d.state.cue?.mode==='single'?'先把亮灯框内高亮的零件单独放入 5 号区，停稳后等提示切换。':
      (q.Carry?'上一步已通过，合件可以留在手里或桌上。':'第一件已记录，无需再次展示。')+'将高亮零件放入 5 号区，核对后按动画拼装。'):
    q.Phase==='load'?(q.Refill?'请单独展示所需的补录件。':n>1?'补录后移出零件，点击「开始组装」继续本步。':'已录入 '+q.Items.length+' 件。每框最多 '+singleSubject.boxCapacity+' 件，整批移出后换格。'+(plane?15:9)+' 件分好并清空 5 号区域后自动开始组装。'):q.Phase==='return'?
    '摇杆留到最后一步用。放回后，按亮灯顺序逐件取料。':
    (window.stepGuidance?.[n-1]||'')+(n===4?' 侧放露出两半壳的接缝。':'')+' 手持或平放在 5 号区域，露出装配特征约 1 秒。绿框表示完成。'
  }
  if(plane&&n===endStep(d))$('decision').textContent='黄翼飞机完成 · 请核对翼尖对称和尾翼朝向'
  if(plane&&active&&status!=='waiting'){
   if(q.Phase==='load'&&!q.OverLimit)$('how').textContent+=' 用深色垫，蓝斜面横放、蓝光面板竖放。'
   if(q.Phase==='join'||q.Phase==='pick'&&n===1)$('how').textContent=(d.state.guide||'')+' 在 5 号区域露出拼装面，机头朝自己，稳定约一秒。'
  }
  $('connections').textContent=({camera:'相机',replay:'样例回放',live:'视觉日志'})[v.Mode]||'手动'
  $('connections').textContent+=' · '+(d.clients.length?d.clients.filter(c=>c.Revision===d.state.revision).length+'/'+d.clients.length+' 端已同步':'显示端未连接')
  const failed=p.Active&&!p.Confirmed&&/无法|超时|失败/.test(p.Message)
  $('panelState').classList.toggle('alert',failed)
  $('panelState').textContent=p.Active?(p.Confirmed?'灯板已确认':failed?'灯板未连接':'等待回读'):d.lamps?'模拟灯板':'灯板未启用'
  $('panelState').title=p.Message||''
  lamps.forEach((e,i)=>{
   const rgb=d.target[i+1];e.style.background='rgb('+rgb.join(',')+')';e.title='灯位 '+(i+1)+' · RGB '+rgb.join(', ')
   cards[i].el.classList.toggle('active',!wrong&&rgb[0]>0&&rgb[1]>0)
   cards[i].el.classList.toggle('wrong',wrong)
  })
  record(d);syncCamera();window.syncAssembly?.(d)
 }
 new MutationObserver(()=>{if($('online').textContent.includes('连接异常')){$('connections').textContent='服务器断开';$('panelState').textContent='回读未知';$('decision').textContent='连接异常，请检查服务窗口'}}).observe($('online'),{childList:true})
 syncCamera()
})()
