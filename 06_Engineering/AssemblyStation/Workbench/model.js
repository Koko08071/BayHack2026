function bindModels(thumbnail){
 const types={base:[0,0],cap:[0,1],shell:[1,0],axle:[1,1],wheel:[4,1],dial:[5,1],keys:[6,1],stick:[7,1]}
 window.partModels=Object.fromEntries(Object.entries(types).map(([kind,[action,side]])=>{
  const plan=plans[action]
  return [kind,thumbnail(plan[side],plan[2])]
 }))
 plans.forEach(([body,add,t],i)=>{
  window.partModels['m'+(i+1)]=thumbnail([...body,...add],t)
 })
 render.shadowMap.enabled=true
}
let hold=true,rendered=-1,shownCue=''
const plus=$('a').nextSibling
const nav=action=>document.querySelector('#original [data-do="'+action+'"]')
const full=document.createElement('button');full.textContent='投影'; full.title='全屏显示当前动作'
$('counter').after(full)
full.onclick=()=>document.fullscreenElement?document.exitFullscreen():stage.requestFullscreen()
document.addEventListener('fullscreenchange',()=>{full.textContent=document.fullscreenElement?'退出投影':'投影';fit()})
$('prev').onclick=()=>nav('prev').click()
$('next').onclick=()=>nav(finished?'reset':'next').click()
function playLabel(){$('play').textContent=playing?'暂停':'播放'}
$('play').onclick=()=>{playing=!playing;playLabel()}
$('seek').oninput=e=>{playing=false;progress=+e.target.value/1000;playLabel();draw()}
window.syncAssembly=d=>{
 const n=d.step
 const blank=!n||d.state.showAssembly===false||d.state.queue?.Phase==='load'
 root.host.toggleAttribute('data-blank',blank)
 if(blank){
  if(rendered!==0){
   rendered=0;cue=null;shownCue=''
   for(const key of ['cue','part','side'])delete stage.dataset[key]
   hold=true;playing=false;progress=0;finished=false
   stage.removeAttribute('data-step')
   for(const id of ['title','counter','a','b'])$(id).textContent=''
   for(const id of ['play','seek','prev','next'])$(id).disabled=true
   $('seek').value=0
   render.clear()
  }
  return
 }
 const next=d.state.cue||null
 const key=JSON.stringify(next)
 const solo=next?.mode==='single'||next?.mode==='store'
 if(n!==rendered||key!==shownCue){
  cue=next;shownCue=key
  if((!rendered||d.state.queue)&&n!==9)playing=true
  rendered=n;step=Math.min(7,Math.max(n-1,0));finished=n===9
  progress=finished?4:0;yaw=.22;el=step===3?.52:.71;zoom=1
  stage.dataset.step=String(n)
  stage.dataset.cue=cue?.mode||''
  stage.dataset.part=cue?.kind||''
  stage.dataset.side=cue?.side??''
  draw()
 }
 const plan=plans[step],order=next?.side===0?[4,3]:[3,4]
 const pick=d.state.queue?.Phase==='pick'
 const store=next?.mode==='store'
 $('a').textContent=solo?next.box+' 号框':plan[order[0]]
 plus.textContent=solo?(store?' ← ':' → '):' ＋ '
 $('b').textContent=solo?next.label:plan[order[1]]
 $('chips').style.visibility=finished?'hidden':'visible'
 $('title').textContent=store?'收好摇杆组件':pick&&cue?'取 '+cue.box+' 号框 · '+cue.label:document.getElementById('title').textContent
 $('counter').textContent=finished?'8 / 8':'动作 '+(store?n-1:n)+' / 8'
 hold=d.status==='waiting'||d.status==='incorrect'
 $('play').disabled=$('seek').disabled=hold||finished
 $('play').textContent=hold?'已暂停':finished?'已完成':playing?'暂停':'播放'
  const guided=d.vision.Mode==='camera'&&!!d.state.queue
 $('prev').disabled=guided||nav('prev').disabled
 $('next').textContent=finished?'重置':nav('next').textContent
 $('next').disabled=guided||nav(finished?'reset':'next').disabled
}
icons();window.renderBinModels?.();render.setPixelRatio(Math.min(devicePixelRatio,1.5));fit();new ResizeObserver(fit).observe(view);requestAnimationFrame(tick)
if(window.currentSnapshot)window.syncAssembly(window.currentSnapshot)
window.stepGuidance=plans.map(row=>row[6])
