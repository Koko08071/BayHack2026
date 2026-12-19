import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { readFileSync,writeFileSync } from 'node:fs'
const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
try{
const page=await browser.newPage()
const script=await build({stdin:{contents:`import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
function racer(){
 const car=new T.Group()
 const red=0xe63425, dark=0x232733, gold=0xffb611, white=0xfff5df
 function part(geo,c,x,y,z){
  const m=new T.Mesh(geo,new T.MeshStandardMaterial({color:c,roughness:.48}))
  m.position.set(x,y,z);car.add(m);return m
 }
 function block(c,x,y,z,w,h,d,r=.028){
  return part(new RoundedBoxGeometry(w,h,d,3,r),c,x,y,z)
 }
 function disc(c,x,y,z,r,h){
  return part(new T.CylinderGeometry(r,r,h,36),c,x,y,z)
 }
 block(dark,0,.21,0,1.74,.15,.56)
 block(red,0,.37,0,1.46,.27,.5,.08)
 block(red,.15,.36,0,.78,.29,.77,.07)
 block(red,-.63,.34,0,.65,.24,.36,.06).rotation.z=.21
 block(white,-.63,.463,0,.62,.015,.085,.005).rotation.z=.21
 block(red,-.9,.19,0,.22,.11,1.05)
 block(white,-.94,.243,0,.12,.015,.9,.004)
 for (const side of [-1,1]){
  block(red,-.89,.23,side*.51,.23,.18,.058)
  block(dark,.76,.5,side*.14,.075,.49,.055)
  block(white,.1,.41,side*.387,.43,.102,.018)
  block(red,.81,.75,side*.44,.24,.18,.052)
  for (const x of [-.61,.61]){
   const r=x<0?.245:.27
   disc(dark,x,r,side*.43,r,.23).rotation.x=Math.PI/2
   disc(0x444750,x,r,side*.552,r*.85,.025).rotation.x=Math.PI/2
   disc(white,x,r,side*.57,r*.56,.038).rotation.x=Math.PI/2
   disc(gold,x,r,side*.598,r*.29,.044).rotation.x=Math.PI/2
  }
  for(const x of [-.14,.09,.32]) disc(red,x,.51,side*.3,.061,.054)
 }
 block(red,.82,.756,0,.22,.067,.88)
 block(white,.82,.795,0,.1,.01,.6)
 disc(dark,.075,.55,0,.197,.123)
 part(new T.SphereGeometry(.174,32,24),gold,.075,.665,0)
 block(0x1e3043,-.037,.695,0,.165,.094,.33,.044)
 car.scale.setScalar(.17)
 return car
}
window.cover=async function(data,kit){
 const input=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
 const gltf=kit==='racer'?{scene:racer()}:await new GLTFLoader().parseAsync(input.buffer,'')
 const handle=kit==='handle'
 const scene=new T.Scene(), model=gltf.scene
 scene.add(model)
 if(handle){
   const m=new T.AnimationMixer(model)
   const a=m.clipAction(gltf.animations[0])
   a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true;a.play();m.setTime(28)
 }
 model.updateMatrixWorld(true)
 const box=new T.Box3().setFromObject(model,true)
 const center=box.getCenter(new T.Vector3())
 const camera=new T.OrthographicCamera(-1,1,1,-1,.01,8)
 camera.position.copy(center).add(new T.Vector3(...(handle?[-.43,.77,1]:kit==='racer'?[-.75,.66,1]:[-.73,.95,1])))
 camera.lookAt(center)
 camera.updateMatrixWorld()
 const bounds=new T.Box3(),p=new T.Vector3()
 model.traverse(o=>{
  if(!o.isMesh)return
  o.material.roughness=.42
  const pos=o.geometry.getAttribute('position')
  const world=new T.Matrix4().multiplyMatrices(camera.matrixWorldInverse,o.matrixWorld)
  for(let i=0;i<pos.count;i++)bounds.expandByPoint(p.fromBufferAttribute(pos,i).applyMatrix4(world))
 })
 const {min,max}=bounds
 const dx=(max.x-min.x)*.02,dy=(max.y-min.y)*.02
 camera.left=min.x-dx;camera.right=max.x+dx;camera.top=max.y+dy;camera.bottom=min.y-dy;camera.updateProjectionMatrix()
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
 renderer.setSize(740,Math.round(740*dy/dx))
 scene.add(new T.HemisphereLight(0xfffaff,0xa1b1e2,1.46))
 for(const [x,y,z,c,intensity] of [[-2,5,4,0xfff6eb,1.65],[2,2,-4,0xddf1ff,1.35],[2,1,3,0xfff8fa,.48]]){
  const light=new T.DirectionalLight(c,intensity);light.position.set(x,y,z);scene.add(light)
 }
 renderer.render(scene,camera)
 const result=renderer.domElement.toDataURL('image/png')
 renderer.dispose()
 return result
}`,resolveDir:process.cwd()},bundle:true,write:false})
await page.addScriptTag({content:script.outputFiles[0].text})
for(const [kit,path] of [['handle','../AssemblyStation/Workbench/Assembly.glb'],['plane','../AssemblyStation/Source/Plane.glb'],['racer',null]]){
 const data=path?readFileSync(path).toString('base64'):''
 const png=await page.evaluate(([data,kit])=>window.cover(data,kit),[data,kit])
 writeFileSync('public/covers/live-'+kit+'.png',Buffer.from(png.split(',')[1],'base64'))
 console.log(kit,png.length)
}
}finally{await browser.close()}