// Shared by the assembly station and the LAN projector. One set of GLB meshes.
;(()=>{
 const K=window.planeKit, $=id=>document.getElementById(id)
 const pc=!!$('workbench'), host=$('planeStage'), view=$('planeView')
 if(!host)return
 const query=new URLSearchParams(location.search), mirror=query.get('holo')
 const controls=pc||(!mirror&&!query.has('clean'))
 if(!pc){
  host.classList.toggle('clean',!controls)
  if(mirror==='y'||mirror==='x') view.classList.add('mirror-'+mirror)
  view.onclick=async()=>{try{await document.documentElement.requestFullscreen();await screen.orientation.lock('landscape')}catch{}}
 }
 const names=Object.fromEntries(Object.entries(K.parts).map(([k,v])=>[k,v[0]]))
 K.steps.forEach((s,i)=>names['a'+(i+1)]=s.title+' · 合件')
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
 renderer.outputColorSpace=THREE.SRGBColorSpace
 if('outputEncoding' in renderer)renderer.outputEncoding=THREE.sRGBEncoding
 const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-5,5,4,-4,.1,130)
 const light=new THREE.DirectionalLight(0xfffafa,1.45)
 light.position.set(3,10,5);scene.add(light,new THREE.HemisphereLight(0xffffff,0x718eaa,1.35))
 const edge=new THREE.DirectionalLight(0xfff2d1,.56);edge.position.set(-6,3,-5);scene.add(edge)
 const group=new THREE.Group();scene.add(group)
 let yaw=.40,pitch=.75,zoom=1,last=0,u=0,playing=true,freeze=false,active=false,num=0,finished=false,ready=false
 let single=false,current, meshes=[],bases=[],targets=[],load
 const snap=()=>{yaw=.40;pitch=.75;zoom=1}
 const syncModel=()=>{
  if(load)return load
  load=fetch('/models/plane.glb').then(r=>{if(!r.ok)throw Error('飞机模型下载失败');return r.arrayBuffer()}).then(buf=>{
   const raw=new DataView(buf),len=raw.getUint32(12,true)
   const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,len)))
   const read=i=>{
    const a=doc.accessors[i],v=doc.bufferViews[a.bufferView]
    return new Float32Array(buf,len+28+v.byteOffset,a.count*(a.type==='VEC3'?3:1))
   }
   const geo=doc.meshes.map(m=>{
    const p=m.primitives[0],g=new THREE.BufferGeometry()
    for(const k of ['POSITION','NORMAL'])g.setAttribute(k.toLowerCase(),new THREE.BufferAttribute(read(p.attributes[k]),3))
    const color=doc.materials[p.material].name
    return [g,new THREE.MeshStandardMaterial({color:'#'+K.colors[color],roughness:.38,metalness:.025})]
   })
   for(const [i,n] of doc.nodes.entries()){
    const m=new THREE.Mesh(...geo[n.mesh])
    m.scale.setScalar(125);m.quaternion.fromArray(n.rotation)
    m.position.fromArray(n.translation).multiplyScalar(125)
    const track=doc.animations[0].channels.find(c=>c.target.node===i&&c.target.path==='translation')
    const values=read(doc.animations[0].samplers[track.sampler].output)
    targets.push(new THREE.Vector3().fromArray(values).multiplyScalar(125))
    bases.push(m.position.clone());meshes.push(m);group.add(m)
   }
   if(pc)thumbnails()
   view.prepend(renderer.domElement)
   renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.6))
   ready=true;window.renderBinModels?.();update(current)
  }).catch(e=>{load=null;view.textContent='模型载入失败 · '+e.message})
  return load
 }
 function paint(indices,thumb=false){
  const W=thumb?224:view.clientWidth,H=thumb?172:view.clientHeight
  if(W<2||H<2)return
  const bounds=new THREE.Box3(),v=new THREE.Box3()
  meshes.forEach((m,i)=>{
   m.visible=indices.includes(i);if(!m.visible)return
   m.position.copy(bases[i])
   v.setFromObject(m);bounds.union(v)
   if(!thumb&&!finished&&!single&&i===num-1){
    bounds.union(v.translate(targets[i].clone().sub(bases[i])))
    const t=Math.min(1,Math.max(0,(u-.13)/.55))
    m.position.lerp(targets[i],1-t*t*(3-2*t))
   }
  })
  const center=bounds.getCenter(new THREE.Vector3()),aspect=W/H
  const dir=new THREE.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
  camera.position.copy(center).addScaledVector(dir,40);camera.lookAt(center);camera.updateMatrixWorld()
  const projected=new THREE.Box3()
  for(const i of indices){
   const m=meshes[i]
   const geometry=m.geometry
   if(!geometry.boundingBox)geometry.computeBoundingBox()
   const from=geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)
   const delta=bases[i].clone().sub(m.position)
   from.translate(delta)
   projected.union(from.clone().applyMatrix4(camera.matrixWorldInverse))
   if(!thumb&&!finished&&!single&&i===num-1)
    projected.union(from.translate(targets[i].clone().sub(bases[i])).applyMatrix4(camera.matrixWorldInverse))
  }
  const local=projected.getSize(new THREE.Vector3())
  const shift=projected.getCenter(new THREE.Vector3())
  camera.position.add(new THREE.Vector3(shift.x,shift.y,0).applyQuaternion(camera.quaternion))
  camera.updateMatrixWorld()
  const h=Math.max(local.y,local.x/aspect)*(thumb?.55:.57)/zoom
  camera.left=-h*aspect;camera.right=h*aspect;camera.top=h;camera.bottom=-h;camera.updateProjectionMatrix()
  if(renderer.domElement.width!==Math.floor(W*renderer.getPixelRatio())||renderer.domElement.height!==Math.floor(H*renderer.getPixelRatio()))renderer.setSize(W,H,false)
  renderer.render(scene,camera)
 }
 const range=n=>Array.from({length:n},(_,i)=>i)
 function thumbnails(){
  const imgs={}
  for(const [i,row] of K.steps.entries()){
   if(!imgs[row.kind]){paint([i],true);imgs[row.kind]=renderer.domElement.toDataURL()}
   paint(range(i+1),true);imgs['a'+(i+1)]=renderer.domElement.toDataURL()
  }
  window.planeModels=imgs
 }
 function draw(){
  if(!active||!ready)return
  paint(single?[num-1]:range(num))
  $('planeSeek').value=u*1000
 }
 function update(d){
  if(!d)return
  current=d
  const s=d.state
  const selected=s.modelId==='plane'
  if(pc){host.hidden=!selected;$('rightSide').hidden=selected}
  active=selected&&!!s.showAssembly&&d.step>0
  host.classList.toggle('blank',!active)
  if(!selected)return
  if(!ready){syncModel();return}
  freeze=['waiting','incorrect'].includes(d.status)
  const n=Math.min(15,d.step)
  const solo=s.cue?.mode==='single'
  if(num!==n||finished!==(d.step>15)||single!==solo||!active){
   single=solo
   num=active?n:0;finished=d.step>15
   snap();u=finished?1:0;playing=!finished
  }
  if(active){
   const item=K.steps[n-1]
   $('planeTitle').textContent=s.queue?.Phase==='pick'&&s.cue?'取 '+s.cue.box+' 号框 · '+s.cue.label:finished?'黄翼飞机拼搭完成':item.title
   $('planeCount').textContent=n+' / 15'
   $('planeChip').textContent=finished?'翼展 10 格 · 机长 7 格':names[item.kind]+'  #'+K.parts[item.kind][1]
   host.dataset.step=d.step
  }else{delete host.dataset.step;renderer.clear()}
  if(pc){
   for(const key of ['prev','next']){
    const button=$('plane'+key),source=document.querySelector('#original [data-do="'+key+'"]')
    button.disabled=!!d.state.queue||source.disabled
    button.onclick=()=>source.click()
   }
  }
  $('planePlay').disabled=$('planeSeek').disabled=freeze||finished
  label();draw()
  if(!pc&&socket?.readyState===1&&s.revision)socket.send(JSON.stringify({type:'rehearsal_status',revision:s.revision,channel:'relay',board:'plane'}))
 }
 function label(){
  $('planePlay').textContent=finished?'完成':freeze?'已暂停':playing?'暂停':'播放'
 }
 $('planePlay').onclick=()=>{playing=!playing;label()}
 $('planeSeek').oninput=e=>{u=+e.target.value/1000;playing=false;label();draw()}
 $('planeHome').onclick=()=>{snap();draw()}
 $('planeFull').onclick=()=>document.fullscreenElement?document.exitFullscreen():host.requestFullscreen()
 const points=new Map()
 view.onpointerdown=e=>{view.setPointerCapture(e.pointerId);points.set(e.pointerId,e)}
 view.onlostpointercapture=e=>points.delete(e.pointerId)
 view.onpointermove=e=>{
  const old=points.get(e.pointerId)
  if(!old)return
  const other=[...points.values()].find(p=>p.pointerId!==e.pointerId)
  if(other){
   const dist=a=>Math.hypot(a.clientX-other.clientX,a.clientY-other.clientY)
   zoom=Math.min(2.6,Math.max(.45,zoom*dist(e)/Math.max(1,dist(old))))
  }else{yaw-=(e.clientX-old.clientX)*.012;pitch=Math.min(1.55,Math.max(-1.4,pitch+(e.clientY-old.clientY)*.012))}
  points.set(e.pointerId,e);draw()
 }
 $('planeView').onwheel=e=>{e.preventDefault();zoom=Math.min(2.6,Math.max(.45,zoom*Math.exp(-e.deltaY*.001)));draw()}
 new ResizeObserver(draw).observe(view)
 function loop(t){
  if(active&&playing&&ready&&!freeze&&!document.hidden&&t-last>32){
   u=(u+Math.min(t-last,100)/4000)%1;last=t;draw()
  }
  requestAnimationFrame(loop)
 }
 requestAnimationFrame(loop)
 let socket
 if(pc){
  const hand=window.syncAssembly,handGuides=window.stepGuidance
  window.syncAssembly=d=>{
   const plane=d.state.modelId==='plane'
   hand(plane?{...d,state:{...d.state,showAssembly:false}}:d)
   window.stepGuidance=plane?K.steps.map(s=>s.action):handGuides
   update(d)
  }
  if(window.currentSnapshot)window.onSnapshot(window.currentSnapshot)
 }else{
  function connect(){
   const ws=socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws')
   let heartbeat,seen=Date.now()
   ws.onopen=()=>{
    for(const type of ['handshake','sync_request'])ws.send(JSON.stringify({type,protocolVersion:2,modelId:'plane',supportsVisibility:true}))
    heartbeat=setInterval(()=>Date.now()-seen>17000?ws.close():ws.send('{"type":"heartbeat"}'),5000)
   }
   ws.onmessage=e=>{
    const s=JSON.parse(e.data);seen=Date.now()
    if(s.type==='heartbeat')return
    if(s.modelId&&s.modelId!=='plane'){location.replace('/display/19507D'+location.search);return}
    update({state:s,step:s.step||0,status:s.status})
   }
   ws.onclose=()=>{clearInterval(heartbeat);freeze=true;label();setTimeout(connect,1200)}
  }
  connect()
 }
})()
