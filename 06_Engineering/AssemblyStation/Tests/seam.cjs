// Feed isolated shell crops through exactly the same classifier as the station.
const fs=require('node:fs')
const {inspectKit}=require('../Source/completion.js')
const {seamFeatures,seamMatch}=require('../Source/seam.js')
const subject=require('../Workbench/subject.js')
const model=fs.existsSync('Source/seam-model.json')?require('../Source/seam-model.json'):null
// Base64 red channel, masked to the pink surface. Black represents non-shell pixels.
const lines=require('node:readline').createInterface({input:process.stdin})
lines.on('line',line=>{
 const input=Buffer.from(line,'base64'),w=320,h=272,ox=480,oy=224
 const pixels=Buffer.alloc(w*h*4),scan=Buffer.alloc(480*270*4)
 for(let i=0;i<w*h;i++){
  const v=input[i];pixels[i*4]=v;pixels[i*4+1]=v*.31;pixels[i*4+2]=v*.54
 }
 for(let y=0;y<102;y++)for(let x=0;x<120;x++){
  const i=((y+84)*480+x+180)*4,v=input[w*h+120*y+x]
  scan[i]=v;scan[i+1]=v*.31;scan[i+2]=v*.54
 }
 let f=null
 const scene=inspectKit(scan,s=>{
  f=seamFeatures(s,{width:w,height:h,x:ox,y:oy,data:pixels})
  return !!model&&seamMatch(f,model)
 })
 console.log(JSON.stringify([f,subject.assembly({},scene,4,'join')[0][0]]))
})
