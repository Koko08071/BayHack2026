// Local, fixed-scale observations of this kit in the 16:9 overhead view.
function inspectKit(rgba,verifySeam=null,brightCap=false,step=0,splitFaces=false){
 const W=480,H=270,N=W*H
 // Synchronous scan. Clear labels between frames, reuse the pixel work arrays.
 const mask=inspectKit.mask??=new Uint8Array(N),queue=inspectKit.queue??=new Int32Array(N)
 mask.fill(0)
 for(let y=1;y<H-1;y++)for(let i=y*W+1;i<(y+1)*W-1;i++){
  const j=i*4,r=rgba[j],g=rgba[j+1],b=rgba[j+2]
  if(r>(splitFaces?204:65)&&r-g>42&&b-g>13&&r>b-15)mask[i]=1
  else if(g>52&&g-b>42&&g>r*.93&&b<g*.62)mask[i]=2
  // A brightly lit cap can reach RGB (254,155,95). Keep this narrow
  // fallback out of intake and still require the green rim and fitted geometry.
  else if(r>110&&r-g>68&&g<r*.68&&(b<r*.27||step===7&&r>=170&&g-b>30&&b<r*.61||brightCap&&r>206&&r-g>78&&b<r*.42&&g-b>40))mask[i]=3
 }
 const groups=[[],[],[],[]],dirs=[-W-1,-W,-W+1,-1,1,W-1,W,W+1]
 if(splitFaces){
  // Close 1–2 pixel gaps in the high-brightness mask without joining
  // both halves through their darker edges. Reuse the flood-fill scratch.
  queue.fill(0)
  for(let i=W+1;i<N-W-1;i++)if(mask[i]===1){
   queue[i]=1
   for(const delta of dirs)queue[i+delta]=1
  }
  for(let i=W+1;i<N-W-1;i++)if(!mask[i]&&queue[i]&&dirs.every(delta=>queue[i+delta]))mask[i]=1
 }
 for(let i=W;i<N-W;i++){
  const k=mask[i]
  if(!k)continue
  let n=1,u=W,l=0,v=H,b=0,sx=0,sy=0,xx=0,xy=0,yy=0
  queue[0]=i;mask[i]=0
  for(let h=0;h<n;h++){
   const p=queue[h],x=p%W,y=(p/W)|0
   sx+=x;sy+=y;xx+=x*x;xy+=x*y;yy+=y*y
   u=Math.min(u,x);l=Math.max(l,x);v=Math.min(v,y);b=Math.max(b,y)
   for(let d=0;d<8;d++){const q=p+dirs[d];if(mask[q]===k){queue[n++]=q;mask[q]=0}}
  }
  if(n<[0,470,42,9][k])continue
  const x=sx/n,y=sy/n,a=xx/n-x*x,c=yy/n-y*y,f=xy/n-x*y
  const delta=Math.hypot(a-c,2*f),ratio=Math.sqrt((a+c+delta)/Math.max(.1,a+c-delta))
  groups[k].push({x,y,n,w:l-u+1,h:b-v+1,u,v,ratio,angle:.5*Math.atan2(2*f,a-c)})
 }
 const [,pink,green,orange]=groups,visible=[],features=[],housings=[]
 const shells=pink.filter(p=>p.n>=580&&Math.max(p.w,p.h)>48&&p.ratio>1.38&&p.ratio<4)
 // On light wood the shadows between adjacent halves can connect their
 // pink contours. Retry using bright faces only, never to prove closure.
 if(step===4&&orange.length>=2&&shells.length<2&&pink.length){
  const pair=inspectKit(rgba,null,false,0,true)
  if(pair.housings.length===2&&pair.housings.some(s=>s.stage===3)&&pair.housings.some(s=>!s.stage))return pair
 }
 // A side-on closed shell has a dark join running through both lobes.
 // Sample in the housing's principal axes so rotation does not hide the join.
 function hasSeam(s){
  if(s.ratio<2.18||s.ratio>3.35)return false
  const c=Math.cos(s.angle),t=Math.sin(s.angle)
  const length=Math.sqrt(s.n*s.ratio),width=length/s.ratio
  const red=(a,b)=>{
   const x=Math.round(s.x+c*a-t*b),y=Math.round(s.y+t*a+c*b)
   if(x<0||x>=W||y<0||y>=H)return 0
   const i=4*(x+W*y),r=rgba[i],g=rgba[i+1]
   return r>65&&r-g>42&&rgba[i+2]-g>13?r:0
  }
  const flank=Math.max(2,Math.round(width*.105))
  for(let off=-Math.ceil(width*.14);off<=width*.14;off++){
   let left=0,right=0
   for(let i=0;i<20;i++){
    const a=length*(.07+.017*i)
    for(const dir of [-1,1]){
     const u=a*dir
     const ridge=Math.min(red(u,off-flank),red(u,off+flank))
     const mid=Math.min(red(u,off-1)||255,red(u,off)||255,red(u,off+1)||255)
     if(ridge-mid>=10){if(dir<0)left++;else right++}
    }
   }
   if(left>=7&&right>=7&&left+right>=20)return true
  }
  return false
 }
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
 // Glare on the raised rocker can split the saturated orange into fragments.
 // Measure the full stripe only inside a green disc on the housing.
 function fittedBar(g,w){
  if(!shells.some(s=>distance(g,s)<.58*Math.max(s.w,s.h)))return false
  let n=0,xx=0,yy=0,xy=0,xsum=0,ysum=0
  const radius=.46*w
  for(let y=Math.max(0,Math.ceil(g.y-radius));y<=Math.min(H-1,g.y+radius);y++)
   for(let x=Math.max(0,Math.ceil(g.x-radius));x<=Math.min(W-1,g.x+radius);x++){
    const a=x-g.x,b=y-g.y
    if(a*a+b*b>radius*radius)continue
    const j=(y*W+x)*4,r=rgba[j],v=rgba[j+1],blue=rgba[j+2]
    if(r<104||r-v<48||v-blue<12||v>r*.75||blue>r*.55)continue
    n++;xx+=a*a;yy+=b*b;xy+=a*b;xsum+=a;ysum+=b
   }
  if(n<.075*w*w||n>.35*w*w||Math.hypot(xsum,ysum)>.15*n*w)return false
  const delta=Math.hypot(xx-yy,2*xy),major=xx+yy+delta
  return major>4.4*(xx+yy-delta)&&major>.052*n*w*w
 }
 const modules=[]
 for(const g of green){
  const w=Math.max(g.w,g.h)
  if(w<16||w>110)continue
  const near=orange.filter(o=>distance(o,g)<w*.65&&o.n>.012*w*w).sort((a,b)=>b.n-a.n)
  // Measure four distinct round tips around the centre. A loose dial,
  // joystick cap, or a stripe with highlights cannot pass this check.
  if(step===7){
   const tips=near.filter(o=>o.ratio<2.1&&o.n>.016*w*w&&o.n<.105*w*w&&distance(o,g)<.38*w&&distance(o,g)>.12*w)
   if(tips.length===4&&tips.every(o=>tips.filter(p=>distance(o,p)>.2*w).length===3&&tips.some(p=>
     Math.hypot(o.x+p.x-2*g.x,o.y+p.y-2*g.y)<.17*w))){
    modules.push({...g,kind:'keys',w,tips:true})
    features.push(['keys',Math.round(g.x),Math.round(g.y),w,'four'])
    continue
   }
  }
  if(fittedBar(g,w)){
   modules.push({...g,kind:'bar',w})
   features.push(['bar',Math.round(g.x),Math.round(g.y),w,'rim'])
   continue
  }
  if(!near.length)continue
  const o=near[0],r=o.n/(g.n+o.n)
  const buttons=near.length>=3||(near.length===2&&near[1].n>.26*o.n&&distance(o,near[1])>w*.21)
  // Side view: the cap sits outside the green cylinder, parallel to its rim.
  // A real rocker bar is surrounded by green and crosses the centre instead.
  const dx=o.x-g.x,dy=o.y-g.y,cs=Math.cos(g.angle),sn=Math.sin(g.angle)
  const offset=Math.abs(dy*cs-dx*sn)/w
  const side=!buttons&&g.ratio>1.46&&o.ratio>1.65&&r>.08&&r<.40&&
   Math.abs(Math.cos(o.angle-g.angle))>.84&&Math.abs(dx*cs+dy*sn)<w*.24&&
   offset>.265&&offset<.56&&Math.max(o.w,o.h)>(offset>.33&&g.ratio>1.7?.38:.48)*w&&Math.max(o.w,o.h)<1.08*w
  const kind=buttons?'keys':side?'stick':o.ratio>1.95?'bar':r>.55?'stick':r>.22?'dial':'base'
  modules.push({...g,kind,w,r,side})
  features.push([kind,Math.round(g.x),Math.round(g.y),w,Math.round(r*100),o.ratio.toFixed(1),near.length])
 }
 for(const s of shells){
  const before=visible.length
  const span=Math.max(s.w,s.h),x=s.u+s.w/2,y=s.v+s.h/2
  const pins=orange.filter(o=>Math.hypot(x-o.x,y-o.y)<span*.19&&o.n<span*span*.024&&(o.ratio<3.3||splitFaces&&o.ratio<5&&o.n>.001*span*span))
  const fitted=modules.filter(g=>g.w>span*.19&&g.w<span*.63&&Math.abs(g.x-x)<s.w*.48&&Math.abs(g.y-y)<s.h*.48)
   .sort((a,b)=>b.w-a.w).filter((g,i,list)=>!list.slice(0,i).some(h=>distance(g,h)<h.w*.47))
  features.push(['shell',s.ratio.toFixed(2),Math.round(x),Math.round(y),s.w,s.h,pins.length,...fitted.map(g=>g.kind)])
  // The principal axis has no fixed sign. Rotating the controller by 180°
  // exchanges the screen positions, but the discs are still in opposite seats.
  const along=g=>(g.x-x)*Math.cos(s.angle)+(g.y-y)*Math.sin(s.angle)
  const seated=g=>Math.abs(along(g))>span*.08
  const pair=(a,b)=>fitted.some(g=>g.kind===a&&seated(g)&&fitted.some(h=>h.kind===b&&seated(h)&&along(g)*along(h)<0&&distance(g,h)>span*.29&&distance(g,h)<span*.77))
  if(pair('keys','stick'))visible.push(7)
  else if(pair('bar','dial'))visible.push(5)
  else if(fitted.length===1&&seated(fitted[0])&&fitted[0].kind==='keys')visible.push(6)
  else if(fitted.length===1&&seated(fitted[0])&&fitted[0].kind==='bar')visible.push(4)
  else if(!fitted.length){
   if(pins.length===2&&distance(...pins)>.06*span)visible.push(2)
   else if(pins.length===1)visible.push(1)
   else if(!pins.length&&shells.length===1&&s.ratio>1.72)visible.push(3)
  }
  // Keep the fitted state with its own shell, even if another cover is in view.
  const body={x,y,w:s.w,h:s.h,stage:visible.length>before?visible.at(-1)+1:0}
  if(step===7&&body.stage===7&&fitted[0]?.tips){
   const g=fitted[0],a=(g.x-x)*Math.sin(s.angle)-(g.y-y)*Math.cos(s.angle)
   if(Math.abs(a)<.13*span&&Math.abs(along(g))<.39*span&&g.w>=.26*span&&
      Math.abs(g.x-x)+.42*g.w<=s.w/2&&Math.abs(g.y-y)+.42*g.w<=s.h/2)
    body.buttons={x:g.x,y:g.y,w:g.w,h:g.h}
  }
  housings.push(body)
 }
 // A joystick beside the long edge may be closer to the centre than either
 // end socket. Use the housing bounds to distinguish it from a seated stick.
 const loose=modules.filter(g=>g.kind==='stick'&&!housings.some(s=>
  Math.abs(g.x-s.x)<=s.w/2&&Math.abs(g.y-s.y)<=s.h/2))
 if(loose.length)visible.push(0)
 const capApart=orange.some(o=>o.n>145&&o.ratio<1.8&&!green.some(g=>distance(g,o)<Math.max(g.w,g.h)*.7))
 const assembled=loose.length===1&&!capApart&&!modules.some(g=>g.kind==='base')&&
   (loose[0].side||modules.length===1||modules.some(g=>g.kind==='dial')&&loose[0].r>.58)
 const closedSide=shells.length===1&&visible.includes(3)&&(verifySeam?
  shells[0].ratio>=2.12&&shells[0].ratio<=3.45&&verifySeam(shells[0]):hasSeam(shells[0]))
 return {visible,features,assembled,loose,closedSide,housings}
}
function heldReport(step,scene,d){
 const match=scene.visible.includes(step)
 let previous=false
 const held=(d.held||[]).filter(k=>{
  if(step<=1&&['stick','dial','wheel','base','cap'].includes(k)){
   const box=d.boxes?.find(b=>b[0]===k)
   if(box&&scene.loose.some(g=>{
    const [,x,y,w,h]=box
    return Math.hypot((x+w/2)*.375-g.x,(y+h/2)*.375-g.y)<g.w*.72
   })){
    previous=step===1
    return false
   }
  }
  if(step===5&&match&&k==='wheel'||step===7&&match&&k==='keys')return false
  return true
 })
 return {...d,held,previous}
}
class ProgressGate{
 constructor(){this.reset()}
 reset(previous=-1){this.last=null;this.contact=-Infinity;this.start=null;this.frames=0;this.before=false;this.pins=previous===2}
 observe(step,scene,hands,wrong,now,resume=false){
  if(this.last!==null&&now-this.last>1100){
   // Drop consecutive evidence on a slow frame. Forget the prior pose after a real timeout.
   if(now-this.last>4000)this.reset()
   else {this.frames=0;this.start=null}
  }
  this.last=now
  const matched=scene.visible.includes(step)
  if(scene.visible.includes(2))this.pins=true
  if(hands&&!wrong)this.contact=now
  if(!matched&&!wrong&&(step!==3||this.pins))this.before=true
  const lone=step===0&&resume&&scene.assembled
  if(!matched||wrong||(!lone&&(!this.before||now-this.contact>6500))){
   this.frames=0;this.start=null;return false
  }
  if(this.start===null)this.start=now
  this.frames++
  return this.frames>=5&&now-this.start>=(lone?1600:950)
 }
}
if(typeof module!=='undefined')module.exports={inspectKit,ProgressGate,heldReport}

