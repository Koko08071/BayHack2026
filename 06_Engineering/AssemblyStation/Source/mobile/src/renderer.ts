import './three.min.js'
import {steps,type State} from './protocol'
declare const THREE:any
export type Camera={yaw:number; pitch:number;scale:number}
export async function loadModel(){
 const files=import.meta.glob<string>('./models/*.bin.gz',{query:'?url',import:'default',eager:true})
 const r=await fetch(files['./models/controller.bin.gz'])
 const bytes=new Uint8Array(await r.arrayBuffer())
 const buf=bytes[0]===31?await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():bytes.buffer
 return new Uint8Array(buf)
}
export function renderer(canvas:HTMLCanvasElement,raw:Uint8Array<ArrayBuffer>,onResize:()=>void){
const T=THREE, scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,1,700)
const render=new T.WebGLRenderer({canvas,alpha:false,antialias:true,preserveDrawingBuffer:false})
render.setPixelRatio(Math.min(devicePixelRatio,2))
render.shadowMap.enabled=true;render.shadowMap.type=T.PCFSoftShadowMap
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const dv=new DataView(raw.buffer),len=dv.getUint32(12,true),doc=JSON.parse(new TextDecoder().decode(raw.subarray(20,20+len)))
function attr(a:number){let acc=doc.accessors[a],bv=doc.bufferViews[acc.bufferView],size=acc.type=='SCALAR'?1:3;return new T.BufferAttribute(new (size==1?Uint32Array:Float32Array)(raw.buffer,28+len+bv.byteOffset,size*acc.count),size)}
const mats=doc.materials.map((m:any)=>{let p=m.pbrMetallicRoughness;return new T.MeshStandardMaterial({color:new T.Color().fromArray(p.baseColorFactor),roughness:p.roughnessFactor,metalness:0})})
const nodes=doc.nodes.map((nd:any,i:number)=>{
 const group=new T.Group();scene.add(group);group.userData.base=vec().fromArray(nd.translation).multiplyScalar(1000)
 for(let p of doc.meshes[i].primitives){const g=new T.BufferGeometry();g.setAttribute('position',attr(p.attributes.POSITION));g.setAttribute('normal',attr(p.attributes.NORMAL));g.setIndex(attr(p.indices));g.scale(1000,1000,1000);let m=new T.Mesh(g,mats[p.material]);m.castShadow=m.receiveShadow=true;group.add(m)}
 return group
})
const sky=new T.HemisphereLight(0xfffdfb,0xe4e1ed,1.00);scene.add(sky)
function light(col:number,str:number,x:number,y:number,z:number){let l=new T.DirectionalLight(col,str);l.position.set(x,y,z);scene.add(l);return l}
const key=light(0xfff9ed,1.67,-55,100,65)
key.castShadow=true;Object.assign(key.shadow.camera,{left:-85,right:85,top:85,bottom:-85,near:1,far:280})
key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.065;key.shadow.bias=-.000075
const edge=light(0xe4f5ff,1.65,35,40,-80),fill=light(0xfff4f0,1.21,40,-70,45)
const studio=document.createElement('canvas');studio.width=1024;studio.height=512
const ctx=studio.getContext('2d')!;ctx.fillStyle='#13181e';ctx.fillRect(0,0,1024,512)
for(const box of [[100,65,310,77],[530,152,190,18],[45,310,230,20],[805,80,62,225],[480,390,260,38]]){ctx.fillStyle='white';ctx.fillRect(box[0],box[1],box[2],box[3])}
const env=new T.CanvasTexture(studio);env.mapping=T.EquirectangularReflectionMapping;scene.environment=env
mats.forEach((m:any)=>m.envMapIntensity=1.12)
const cfg=doc.extras,motion=doc.animations[0]
const tracks=motion.channels.map((ch:any)=>{let s=motion.samplers[ch.sampler],a=doc.accessors[s.output],v=doc.bufferViews[a.bufferView];return new Float32Array(raw.buffer,28+len+v.byteOffset,v.byteLength/4)})
function setPose(ids:number[],t:number){
 nodes.forEach((g:any,i:number)=>{g.visible=ids.includes(i);if(g.visible){g.position.fromArray(tracks[i*2],t*90).multiplyScalar(1000);g.quaternion.fromArray(tracks[i*2+1],t*120)}})
}
function renderAt(focus:any,span:number,ang:number,e:number,ar:number){
 cam.left=-span*ar/2;cam.right=-cam.left;cam.top=span/2;cam.bottom=-cam.top;cam.updateProjectionMatrix()
 cam.position.set(235*Math.cos(e)*Math.sin(ang),235*Math.sin(e),235*Math.cos(e)*Math.cos(ang)).add(focus);cam.up.set(-Math.sin(e)*Math.sin(ang),Math.cos(e),-Math.sin(e)*Math.cos(ang));cam.lookAt(focus);render.render(scene,cam)
}
const ease=(x:number)=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}

const resize=()=>{render.setSize(Math.max(canvas.clientWidth,1),Math.max(canvas.clientHeight,1),false);onResize()}
const observer=new ResizeObserver(resize);observer.observe(canvas);resize()
return {dispose(){observer.disconnect();scene.traverse((o:any)=>o.geometry?.dispose());mats.forEach((m:any)=>m.dispose());env.dispose();render.dispose()},
draw(state:State|null,time:number,camera:Camera){
 if(!state||state.type==='reset'){render.clear();return}
 const finished=state.type==='completed',step=state.type==='assembly_state'?state.step-1:7
 const {nodes:ids,t}=steps[step], progress=finished?4:time%4
 const add=ids.slice(step===7?-2:-1),body=ids.slice(0,-add.length)
 const w=canvas.clientWidth,h=canvas.clientHeight
 const yaw=.22+camera.yaw,el=(step===3?.52:.71)+camera.pitch,zoom=camera.scale
 if(!w||!h)return
 const cue=state.type==='assembly_state'?state.cue:undefined
 if(cue?.mode==='single'||cue?.mode==='store'){
  const solo=cue.mode==='store'?[4,6]:cue.side===0?body:add
  setPose(solo,cue.mode==='store'?28:t)
  const bounds=new T.Box3()
  for(const j of solo)bounds.expandByObject(nodes[j])
  const span=bounds.getSize(vec()).length()*1.16*Math.max(1,h/w)/zoom
  renderAt(bounds.getCenter(vec()),span,yaw+.55*Math.sin(progress*Math.PI/2),el,w/h)
  return
 }
 setPose([...body,...add],t)
 const u=progress/4, lift=1-ease((u-.37)/.4),dx=1-ease((u-.14)/.34)
 const center=step===0?vec(16.5,11,0):vec(0,0,0)
 if(step===6&&u<.34){
  const turn=new T.Quaternion().setFromAxisAngle(vec(1,0,0),Math.PI*(1-ease(u/.34)))
  body.forEach(i=>{nodes[i].position.applyQuaternion(turn);nodes[i].quaternion.premultiply(turn)})
 }
 const dir=step===4||step===6?-1:1
 const height=[18,22,22,29,24,24,27,24][step]
 // The second pickup moves into the first, even when the bin order
 // reverses the GLB recipe. Both poses end at the original fitted transform.
 const reversed=cue?.mode==='assembly'&&cue.side===0
 const offset=vec(dir*[14,10,10,0,12,12,12,12][step]*dx,height*lift,0)
 if(reversed)offset.negate()
 for(const i of reversed?body:add)nodes[i].position.add(offset)
 const mid=step===0?vec(6*dx,10*lift,0):vec(0,step===3?13*lift:9*lift,0)
 if(reversed)mid.negate()
 center.add(mid);center.y+=step===0?2:4
 const span=1.04*Math.max((step===0?58:110)*h/w,step===0?55:step===3?98:92)/zoom
 renderAt(center,span,yaw,el,w/h)

}}}
