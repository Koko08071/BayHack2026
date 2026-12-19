// One presentation area in the original 1280 x 720 frame, independent of CSS cropping.
const presentationZone={x:352,y:144,w:576,h:432}
function observations(d){
 const z=presentationZone
 // A stored shell can brush a corner with its padded 2-D rectangle.
 // Ignore only tiny incursions, while keeping genuinely clipped parts uncertain.
 const intersects=([x,y,w,h])=>{
  const dx=Math.min(x+w,z.x+z.w)-Math.max(x,z.x)
  const dy=Math.min(y+h,z.y+z.h)-Math.max(y,z.y)
  return dx>0&&dy>0&&(Math.min(dx,dy)>10||dx*dy>=.04*w*h)
 }
 const inside=([,x,y,w,h])=>w>0&&h>0&&x>=z.x&&y>=z.y&&x+w<=z.x+z.w&&y+h<=z.y+z.h
 const inventory=(d.inventory||[]).map(([k,x,y,w,h])=>[k,x-w/2,y-h/2,w,h])
 const views=(d.views||[]).filter(b=>b[5]>=.67)
 const held=(d.boxes||[]).filter(inside)
 const hands=d.handRegions?.length?d.handRegions.some(intersects):d.hands
 return {inventory,views,held,hands,intersects,inside}
}
function singleSubject(d,scene,step,phase){
 const {inventory,views,held,hands,intersects,inside}=observations(d)
 const candidates=[...views,...inventory].filter(b=>intersects(b.slice(1)))
 const shell=scene.features.find(f=>f[0]==='shell')
 const visible=[...new Set(scene.visible)]
 const target=['pick','join'].includes(phase)?step:phase==='return'?step-1:0
 const fromScene=shell?['shell',(shell[2]-shell[4]/2)/.375,(shell[3]-shell[5]/2)/.375,shell[4]/.375,shell[5]/.375]:null
 const center=([,x,y,w,h])=>[x+w/2,y+h/2]
 const close=(a,b)=>{
  const [x,y]=center(a),[u,v]=center(b)
  return Math.hypot(x-u,y-v)<Math.max(a[3],a[4],b[3],b[4])*.57
 }
 // When presented at an angle, the top lip of the joystick can look like a
 // rocker bar. Prefer the fitted cap and cylinder over detached skin patches.
 if(target===1&&!shell&&scene.assembled&&scene.loose?.length===1&&visible.length===1&&visible[0]===0){
  const g=scene.loose[0]
  const body=['m1',(g.x-g.w/2)/.375,(g.y-g.w/2)/.375,g.w/.375,g.w/.375]
  const distinct=[...inventory,...held].some(b=>inside(b)&&!close(b,body))
  if(distinct||!inside(body))return ['unknown']
  if(g.side||g.r>.56)return body
 }
 // The pink outline and the fitted components are measured within the guide.
 // Padded view proposals often include a thumb or extend outside the guide.
 // Use the actual housing for a completed fit, still rejecting a second part.
 const fit=visible[0]+1
 const requiredBody=phase==='pick'&&step>=3&&fit===step-1
 if(shell&&fit>=2&&(fit===target||requiredBody)&&(fit!==4||scene.closedSide)&&visible.length===1&&
    scene.features.filter(f=>f[0]==='shell').length===1&&inside(fromScene)){
  const distinct=[...inventory,...held].some(b=>inside(b)&&!close(b,fromScene))
  if(distinct)return ['unknown']
  return ['m'+fit,...fromScene.slice(1)]
 }
 if(candidates.some(b=>!inside(b)))return ['unknown']
 const separate=[]
 for(const box of candidates)if(!separate.some(b=>close(b,box)))separate.push(box)
 if(visible.length>1||held.length>1)return ['unknown']
 if(shell){
  if(!inside(fromScene))return ['unknown']
  if(separate.some(b=>!close(b,fromScene)))return ['unknown']
  const state=visible[0]
  // A step number cannot distinguish the two exterior faces.
  const closed=scene.closedSide
  const kind=state===undefined||state===3&&!closed?'shell':'m'+(state+1)
  return [kind,...fromScene.slice(1)]
 }
 if(separate.length>1&&!held.length)return ['unknown']
 let subject=held[0]||separate[0]
 const view=views.find(v=>inside(v)&&subject&&close(v,subject))
 if(view&&!held.length&&view[5]<.85){
  // A weak colour patch alone (e.g. a laptop sticker) is not an intake event.
  const shape=inventory.find(b=>inside(b)&&close(b,view))
  if(!shape)return ['unknown']
  subject=shape
 }else if(view&&(!held.length||view[5]>.84))subject=view
 if(!subject&&scene.loose?.length===1){
  const g=scene.loose[0]
  subject=['stick',(g.x-g.w/2)/.375,(g.y-g.w/2)/.375,g.w/.375,g.w/.375]
 }
 if(!subject)return [hands||d.foreground?'unknown':'empty']
 if(!inside(subject))return ['unknown']
 // A side-on stick has its orange cap outside the green rim. A rocker bar sits inside it.
 const sideStick=scene.assembled&&scene.loose?.length===1&&scene.loose[0].side
 if(subject[0]==='stick'||sideStick||scene.assembled&&target===1&&subject[0]!=='base')
  return ['m1',...subject.slice(1,5)]
 return subject.slice(0,5)
}
singleSubject.zone=presentationZone
// One camera observation per frame. Group fitted controls and pins with their
// own housing before looking for the second, physically separate, input.
singleSubject.assembly=function(d,scene,step,phase,carry){
 const {inside}=observations(d)
 const bodies=[]
 const box=(kind,x,y,w,h)=>[kind,(x-w/2)/.375,(y-h/2)/.375,w/.375,h/.375]
 const housings=scene.housings||scene.features.filter(f=>f[0]==='shell').map(f=>({
  x:f[2],y:f[3],w:f[4],h:f[5],stage:scene.visible[0]+1
 }))
 // Measure both sockets in the same frame. Only the carried long-bar body
 // can be verified in-place with a separately located dial during step 6.
 // A generic m6 observation alone is never a pickup pair.
 let sockets=null
 // If the buttons are already in place, verify the carried housing and
 // the button cluster first. A later stable join still requires the fit.
 if(step===7&&phase==='pick'&&carry==='m6'&&housings.length===1){
  const s=housings[0],g=s.buttons
  const body=box('m7',s.x,s.y,s.w,s.h)
  const nested=b=>inside(b)&&b[1]>=body[1]-3&&b[2]>=body[2]-3&&
    b[1]+b[3]<=body[1]+body[3]+3&&b[2]+b[4]<=body[2]+body[4]+3
  const trained=d.fittedViews?.find(b=>b[0]==='m7'&&b[5]>=.84&&inside(b)&&
    Math.hypot(b[1]+b[3]/2-s.x/.375,b[2]+b[4]/2-s.y/.375)<.14*Math.max(b[3],b[4]))
  const keys=g?box('keys',g.x,g.y,g.w,g.h):d.batch?.find(b=>b[0]==='keys'&&b[5]>=.90&&nested(b))?.slice(0,5)
  if(keys&&nested(keys)&&(s.stage===7&&g||trained&&(!s.stage||s.stage===4||s.stage===7))){
   bodies.push(body)
   scene={...scene,visible:[6]}
   sockets=[['m6',...body.slice(1)],keys]
  }
 }
 const view=d.backView
 if(!bodies.length&&(step===6||step===7)&&view&&housings.length<=1&&
    !(scene.visible||[]).some(v=>v>=6)){
  const {body,bar,dial}=view
  const valid=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&inside(['',...b])
  if([body,bar,dial].every(valid)){
   const [x,y,w,h]=body, z=presentationZone
   const nested=([a,b,c,e])=>a>=x&&b>=y&&a+c<=x+w&&b+e<=y+h
   const separate=Math.hypot(bar[0]+bar[2]/2-dial[0]-dial[2]/2,bar[1]+bar[3]/2-dial[1]-dial[3]/2)
   const same=housings.every(s=>Math.abs(s.x/.375-x-w/2)<w*.28&&Math.abs(s.y/.375-y-h/2)<h*.28)
   if(same&&nested(bar)&&nested(dial)&&separate>.33*Math.max(w,h)&&
      x>z.x+1&&y>z.y+1&&x+w<z.x+z.w-1&&y+h<z.y+z.h-1){
    bodies.push(['m6',...body])
    scene={...scene,visible:[5]}
    if(step===6&&phase==='pick'&&carry==='m5')sockets=[['m5',...bar],['dial',...dial]]
   }
  }
 }
 // A verified waist pair is stronger than the downscaled orange mask.
 // At step 4 exposed pins are evidence against a closed housing.
 const pins=d.pinView
 if(step>=2&&step<=4&&pins&&inside(pins)&&['m2','m3'].includes(pins[0])&&housings.length<=1){
  bodies.push(pins.slice(0,5))
  scene={...scene,visible:[pins[0]==='m3'?2:1],closedSide:false}
 }
 // A fitted control needs visible seating on a single matching pink body.
 // Never use the back of a finished controller to confirm the front.
 if(!bodies.length&&housings.length===1&&d.fittedViews?.length===1&&step>=5){
  const view=d.fittedViews[0],stage=Number(view[0].slice(1)),s=housings[0]
  const [,x,y,w,h,p]=view
  const same=Math.hypot(s.x/.375-x-w/2,s.y/.375-y-h/2)<.14*Math.max(w,h)
  const relevant=phase==='join'?stage===step:stage===step-1
  if(same&&relevant&&inside(view)&&p>=.78&&stage>=5&&stage<=8&&
     (!s.stage||s.stage===4||s.stage===stage)){
   bodies.push(view.slice(0,5))
   scene={...scene,visible:[stage-1]}
  }
 }
 // A carried result is inventory, never proof that a new single shell is joined.
 if((step===4&&phase==='join'||step===5)&&d.shellView?.[0]==='joined'&&housings.length<=1&&
    !(scene.visible||[]).some(v=>v!==3)){
  const [,x,y,w,h]=d.shellView
  if(inside(['m4',x,y,w,h])){
   scene={...scene,closedSide:true,visible:[3]}
   bodies.push(['m4',x,y,w,h])
  }
 }
 if(!bodies.length)for(const {x,y,w,h,stage} of housings){
  const bare=!stage||stage===4&&(!scene.closedSide||d.shellView?.[0]==='single')
  bodies.push(box(bare?'shell':'m'+stage,x,y,w,h))
 }
 // In the final pair the four buttons on the housing are also visible, so
 // the single-module assembled flag alone cannot identify the loose stick.
 // The orange rim is often only a few pixels wide when the bottom faces up.
 // Use the full component footprint and never infer a fit from the step alone.
 const zone=d.zoneParts||[]
 const fitted=zone.find(b=>b[0]==='stick'&&b[5]>=.72&&inside(b))
 const verifyStick=step===1&&phase==='join'||step===2&&phase==='return'
 const separateStick=step===8&&phase==='pick'&&fitted&&!bodies.some(([,x,y,w,h])=>
  Math.abs(fitted[1]+fitted[3]/2-x-w/2)<w/2&&Math.abs(fitted[2]+fitted[4]/2-y-h/2)<h/2)
 if(verifyStick&&zone.length>1)return [['unknown']]
 if(fitted&&(verifyStick&&!bodies.length||separateStick)){
  bodies.push(['m1',...fitted.slice(1,5)])
  if(verifyStick)scene={...scene,visible:[0],assembled:true}
 }else if(verifyStick&&zone.some(b=>b[5]>=.8&&b[0]!=='stick')){
  // A confident dial, bar or loose cap must not pass via the older colour rule.
  return [['unknown']]
 }else if((step===1||phase==='return'&&step===2)&&scene.assembled||step===8&&scene.loose?.length===1){
  for(const g of scene.loose||[]){
   if(g.side||g.r>.56)bodies.push(box('m1',g.x,g.y,g.w,g.w))
  }
 }
 if(bodies.some(b=>!inside(b)))return [['unknown']]
 // Once the two inputs have been verified, measure the fitted feature itself.
 // A fingertip can create a padded pose or a stale held-part box. Neither
 // counts as another object unless the current pixels also support it.
 if((phase==='join'||sockets)&&bodies.length===1&&bodies[0][0]==='m'+step&&
    scene.visible.length===1&&scene.visible[0]===step-1){
  const body=bodies[0], [,x,y,w,h]=body
  const z=presentationZone
  if(x<=z.x+1||y<=z.y+1||x+w>=z.x+z.w-1||y+h>=z.y+z.h-1)return [['unknown']]
  const {inventory,held,views,intersects,hands}=observations(d)
  const external=b=>{
   const [,u,v,a,c]=b
   if(!intersects([u,v,a,c]))return false
   const cx=u+a/2,cy=v+c/2
   if(cx>=x-4&&cx<=x+w+4&&cy>=y-4&&cy<=y+h+4)return false
   // The elevated rim of a sideways joystick can overhang its base.
   return !(step===1&&b[0]==='cap'&&scene.loose?.[0]?.side&&
     Math.hypot(cx-x-w/2,cy-y-h/2)<.69*w)
  }
  const separate=[...inventory,...(d.batch||[]).filter(b=>b[5]>=.55)].some(external)
  if(!separate){
   const extra=[...held,...views.filter(b=>b[5]>=.9)].some(b=>inside(b)&&external(b))
   if(!extra||hands&&!(d.batch||[]).some(b=>b[5]>=.4&&external(b)))return sockets||[body]
   return [['unknown']]
  }
  // Do not turn a partial view of an extra component into a successful fit.
  return [['unknown']]
 }
 // The front face cannot reveal the seam. Reuse the already confirmed
 // housing for step 5 only. Never turn this evidence into a new fit.
 if(step===5&&carry==='m4'&&bodies.length===1&&bodies[0][0]==='shell'&&
    !d.pinView)bodies[0][0]='m4'
 const group=singleSubject.batch(d,scene,bodies)
 if(group.length!==1)return group
 if(group[0][0]==='unknown'&&bodies.length)return group
 // For a lone target retain the close-up and hand-held pose checks.
 if(!bodies.length && ['empty','unknown'].includes(group[0][0])){
  const one=singleSubject(d,scene,step,phase)
  if(one[0]==='m'+step&&phase==='join')return [['unknown']]
  if(one[0]!=='empty')return [one]
 }
 return group
}
// During intake fuse detections by position, never by class. Two separated
// axles must survive, while contour, pose and hand boxes for one axle count once.
singleSubject.boxCapacity=5
singleSubject.batch=function(d,scene,bodies=null){
 const observed=observations(d)
 const {hands,intersects,inside}=observed
 const uncertain=[['unknown']]
 const inZone=b=>intersects(b.slice(1))
 const separate=b=>!bodies?.some(([,x,y,w,h])=>{
  const cx=b[1]+b[3]/2,cy=b[2]+b[4]/2
  return cx>=x-4&&cx<=x+w+4&&cy>=y-4&&cy<=y+h+4
 })
 const inventory=observed.inventory.filter(separate),views=observed.views.filter(separate),held=observed.held.filter(separate)
 const trained=(d.batch||[]).filter(b=>b[5]>=.55&&inZone(b)&&separate(b))
 // Supplement missing detections, without duplicating an object or counting
 // a mounted feature on a housing as another loose part.
 const extra=(d.zoneParts||[]).filter(b=>b[5]>=.85&&inside(b)&&separate(b))
 if(!bodies&&extra.some(b=>b[0]==='stick'))return uncertain
 const supported=extra.filter(b=>b[0]!=='stick'&&!trained.some(p=>{
  const dx=Math.min(p[1]+p[3],b[1]+b[3])-Math.max(p[1],b[1])
  const dy=Math.min(p[2]+p[4],b[2]+b[4])-Math.max(p[2],b[2])
  return dx>0&&dy>0&&dx*dy>.25*Math.min(p[3]*p[4],b[3]*b[4])
 }))
 const complete=[...(bodies||[]),...trained.filter(inside).map(b=>b.slice(0,5)),...supported.map(b=>b.slice(0,5))]
 // Count excess objects before the usual overlap rejection. Even crowded
 // scenes must raise the four-light warning instead of admitting a subset.
 if(complete.length>singleSubject.boxCapacity)return complete
 if(!bodies&&(scene.assembled||scene.closedSide||scene.visible.some(v=>v!==3)))return uncertain
 if((bodies||trained.length>=2)&&trained.some(b=>!inside(b)))return uncertain
 const center=b=>[b[1]+b[3]/2,b[2]+b[4]/2]
 const span=b=>Math.max(b[3],b[4])
 const matches=(a,b)=>{
  const [x,y]=center(a),[u,v]=center(b)
  return Math.hypot(x-u,y-v)<.38*Math.min(span(a),span(b))+4
 }
 const items=(complete.length>=2||bodies||extra.length)?complete:[]
 if(items.length){
  // Ignore one large, merged colour proposal covering several classified
  // instances, but retain well separated objects missed by the model.
  const covered=b=>{
   const [x,y]=center(b)
   return items.some(p=>matches(p,b)||x>=p[1]&&x<=p[1]+p[3]&&y>=p[2]&&y<=p[2]+p[4])||
    items.filter(p=>{const [a,c]=center(p);return a>=b[1]&&a<=b[1]+b[3]&&c>=b[2]&&c<=b[2]+b[4]}).length>=2
  }
  for(const b of [...inventory,...views.filter(b=>b[5]>=.9),...(bodies?held:[])]){
   if(!inZone(b)||covered(b))continue
   if(!inside(b)||b[0]==='stick')return uncertain
   items.push(b.slice(0,5))
  }
 }
 const add=b=>{
  if(!inside(b)||b[0]==='stick')return false
  const duplicate=items.find(p=>matches(p,b))
  if(duplicate)return duplicate[0]===b[0]
  items.push(b.slice(0,5))
  return true
 }
 if(!items.length){
 for(const box of inventory.filter(inZone))if(!add(box))return uncertain
 for(const f of scene.features.filter(f=>!bodies&&f[0]==='shell')){
  const b=['shell',(f[2]-f[4]/2)/.375,(f[3]-f[5]/2)/.375,f[4]/.375,f[5]/.375]
  if(!add(b))return uncertain
 }
 for(const b of [...held,...views.filter(inZone).sort((a,b)=>b[5]-a[5])]){
  const existing=items.find(p=>matches(p,b))
  if(existing){
   if(existing[0]!==b[0]&&b[5]>=.85&&existing[0]!=='shell')existing[0]=b[0]
   continue
  }
  if(b[5]<.85||!add(b))return uncertain
 }
 }
 if(!items.length)return [[hands||d.foreground?'unknown':'empty']]
 if(items.length>singleSubject.boxCapacity)return items.slice(0,32)
 if(items.some(p=>p[0]==='stick'))return uncertain
 // A component inside another outline is not a second loose part.
 for(let i=0;i<items.length;i++)for(const b of items.slice(i+1)){
  const a=items[i]
  const dx=Math.min(a[1]+a[3],b[1]+b[3])-Math.max(a[1],b[1])
  const dy=Math.min(a[2]+a[4],b[2]+b[4])-Math.max(a[2],b[2])
  const parallel=complete.length>=2&&a[0]==='axle'&&b[0]==='axle'
  if(!parallel&&dx>0&&dy>0&&dx*dy>.45*Math.min(a[3]*a[4],b[3]*b[4]))return uncertain
 }
 return items.sort((a,b)=>a[1]-b[1]||a[2]-b[2])
}
if(typeof module!=='undefined'&&module.exports)module.exports=singleSubject
