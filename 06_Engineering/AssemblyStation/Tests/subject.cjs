const classify=require('../Workbench/subject.js'),assert=require('node:assert/strict')
const blank={features:[],visible:[]}
const shell={features:[['shell',2,180,100,80,40]],visible:[3]}
assert.equal(classify({hands:1},blank,1,'load')[0],'unknown')
assert.equal(classify({},blank,1,'load')[0],'empty')
assert.equal(classify({inventory:[['cap',640,300,35,35],['cap',480,200,35,35]]},blank,1,'load')[0],'unknown')
assert.equal(classify({views:[['wheel',561,312,31,42,.91]]},blank,1,'load')[0],'wheel')
// Actual empty worktop: laptop sticker at lower left, another part stored at far right.
const edges={views:[['cap',202,626,32,28,.811],['shell',1146,252,80,132,1]],inventory:[['shell',1186,316,76,130]],boxes:[['axle',197,627,38,17]],hands:1,handRegions:[[1060,0,220,170]]}
for(const phase of ['load','pick','join','return'])assert.equal(classify(edges,blank,1,phase)[0],'empty')
assert.equal(classify({...edges,inventory:[...edges.inventory,['axle',640,360,64,16]]},blank,1,'load')[0],'axle')
assert.equal(classify({views:[['cap',600,360,32,28,.811]]},blank,1,'load')[0],'unknown')
assert.equal(classify({views:[['cap',600,360,32,28,.811]],inventory:[['cap',616,374,32,28]]},blank,1,'load')[0],'cap')
assert.equal(classify({views:[['shell',290,290,160,100,.99]]},blank,1,'load')[0],'unknown')
assert.equal(classify({hands:1,handRegions:[[510,302,204,145]]},blank,1,'pick')[0],'unknown')
assert.equal(classify({},shell,4,'pick')[0],'shell')
assert.equal(classify({},shell,4,'join')[0],'shell')
assert.equal(classify({},shell,5,'pick')[0],'shell')
assert.equal(classify({},shell,1,'load')[0],'shell')
assert.equal(classify({inventory:[['wheel',600,360,30,30]]},{...blank,assembled:true,loose:[{side:true}]},8,'pick')[0],'m1')
console.log('Single subject and assembly context OK')
const oblique={features:[['stick',253,174,53,38,'1.7',1]],visible:[0],assembled:true,loose:[{x:253,y:174,w:53,side:true,r:.38}]}
const realHand={hands:1,views:[['axle',820,558,82,120,.811],['axle',766,668,36,52,.889]],inventory:[['wheel',676,454,142,142]]}
assert.equal(classify(realHand,oblique,1,'pick')[0],'m1')
assert.equal(classify(realHand,oblique,1,'join')[0],'m1')
assert.equal(classify(realHand,oblique,2,'return')[0],'m1')
assert.equal(classify({...realHand,inventory:[...realHand.inventory,['cap',425,270,52,50]]},oblique,1,'pick')[0],'unknown')
assert.equal(classify({inventory:[['wheel',676,454,142,142]]},blank,1,'pick')[0],'wheel')
// Hand-held diagonal shell with an orange pin at the waist. False view boxes
// include fingers and a padded silhouette extending past the guide.
const onePin={features:[['shell','2.08',227,143,124,125,1]],visible:[1],loose:[]}
const pinFrame={views:[['shell',365,132,463,422,.82],['axle',819,260,36,66,.81]],inventory:[['shell',606,381,332,330]]}
for(const [step,phase] of [[2,'pick'],[2,'join'],[3,'return']])
 assert.equal(classify(pinFrame,onePin,step,phase)[0],'m2')
assert.equal(classify({...pinFrame,inventory:[...pinFrame.inventory,['cap',860,400,40,50]]},onePin,2,'pick')[0],'unknown')
assert.equal(classify(pinFrame,{...onePin,visible:[3]},2,'pick')[0],'unknown')
const {inspectKit}=require('../Source/completion.js')
function sideView(offset){
 const rgba=new Uint8ClampedArray(480*270*4)
 for(let y=103;y<167;y++)for(let x=208;x<272;x++){
  const u=(x-240)*.58-(y-135)*.815,v=(x-240)*.815+(y-135)*.58
  if((u/26)**2+(v/12)**2<=1)rgba.set([125,150,35,255],4*(480*y+x))
  if((u/12)**2+((v+offset)/4)**2<=1)rgba.set([216,89,27,255],4*(480*y+x))
 }
 return inspectKit(rgba)
}
assert.equal(sideView(0).assembled,false)
assert.equal(sideView(17).assembled,true)
console.log('Oblique joystick and fitted central shaft OK')
function housing(withSeam){
 const rgba=new Uint8ClampedArray(480*270*4)
 for(let y=90;y<180;y++)for(let x=195;x<285;x++){
  const u=(x-240)*.82-(y-135)*.57,v=(x-240)*.57+(y-135)*.82
  if(Math.abs(u)<=40&&Math.abs(v)<=16){
   rgba.set([withSeam&&Math.abs(v+1)<.85?115:163,50,82,255],4*(480*y+x))
  }
 }
 return inspectKit(rgba)
}
assert.equal(classify({},housing(false),4,'pick')[0],'shell')
assert.equal(classify({},housing(true),4,'pick')[0],'m4')
assert.equal(classify({},housing(true),5,'return')[0],'m4')
console.log('Closed housing seam vs bare single cover OK')
function rotated(angle,first,second,brightKeys=false){
 const rgba=new Uint8ClampedArray(480*270*4)
 const c=Math.cos(angle),s=Math.sin(angle)
 for(let y=86;y<184;y++)for(let x=191;x<289;x++){
  const u=(x-240)*c+(y-135)*s,v=(y-135)*c-(x-240)*s
  const a=Math.abs(u)-20,r=Math.hypot(a,v)
  if(r>20&&!(Math.abs(u)<20&&Math.abs(v)<11))continue
  const i=4*(480*y+x),k=u<0?first:second
  rgba.set([174,56,103,255],i)
  if(!k||r>15)continue
  rgba.set([107,122,32,255],i)
  if(k==='bar'&&Math.abs(a)<11&&Math.abs(v)<3.6)rgba.set([188,119,87,255],i)
  if(k==='dial'&&r<9.5||k==='stick'&&r<12.3||
     k==='keys'&&Math.hypot(Math.abs(a)-5,Math.abs(v)-5)<3)rgba.set(brightKeys?[249,156,102,255]:[185,88,31,255],i)
 }
 return inspectKit(rgba,null,false,brightKeys?7:0)
}
for(const angle of [0,.41,1.19,1.57,2.35,3.14,4.33,5.58]){
 const back=rotated(angle,'dial','bar')
 for(const [step,phase] of [[6,'pick'],[7,'pick'],[7,'return']]){
  assert.equal(classify({},back,step,phase)[0],'m6',JSON.stringify([angle,back.features]))
 }
 assert.equal(classify({},rotated(angle,'dial',null),7,'pick')[0],'shell')
 assert.equal(classify({},rotated(angle,'keys',null),7,'pick')[0],'m7')
 assert.equal(classify({},rotated(angle,'keys','stick'),8,'pick')[0],'m8')
}
console.log('Back, four buttons and completed controller at eight angles OK')
const group={inventory:[['base',474,254,94,94],['cap',755,270,54,54],['axle',610,415,64,36],['axle',710,415,64,36]],
 views:[['base',426,208,92,92,.93],['cap',727,243,55,54,.91],['axle',578,405,64,18,.93],['axle',678,405,64,18,.93],['cap',202,626,32,28,.81]],
 boxes:[['cap',718,233,73,72]]}
const batchKinds=(d,scene=blank)=>classify.batch(d,scene).map(b=>b[0]).sort()
assert.deepEqual(batchKinds(group),['axle','axle','base','cap'])
assert.deepEqual(batchKinds({views:group.views}),['axle','axle','base','cap'])
assert.deepEqual(batchKinds({inventory:group.inventory}),['axle','axle','base','cap'])
assert.deepEqual(batchKinds({inventory:[['shell',474,355,180,85],['shell',724,355,180,85]]}),['shell','shell'])
assert.deepEqual(batchKinds({...group,inventory:[...group.inventory,['shell',925,306,140,75]]}),['unknown'])
assert.deepEqual(batchKinds({views:[['cap',600,360,32,28,.81]]}),['unknown'])
assert.deepEqual(batchKinds(edges),['empty'])
assert.deepEqual(batchKinds({hands:1}),['unknown'])
assert.deepEqual(batchKinds({inventory:[['shell',600,360,270,136],['axle',583,347,24,22]]},onePin),['unknown'])
assert.deepEqual(batchKinds({inventory:[['cap',520,320,42,42],['base',522,323,107,105]]}),['unknown'])
assert.equal(classify({inventory:group.inventory},blank,1,'pick')[0],'unknown')
console.log('Batch detection, duplicates, edge filtering and assembly isolation OK')

// A paired observation returns two separate boxes. Fitted parts stay in the body.
const pairKinds=(d,scene,step)=>classify.assembly(d,scene,step,'pick').map(b=>b[0]).sort()
const pinsAndAxle={batch:[['shell',440,230,331,332,.9],['axle',591,360,24,23,.92],['axle',814,225,72,21,.93]]}
assert.deepEqual(pairKinds(pinsAndAxle,onePin,3),['axle','m2'])
assert.deepEqual(pairKinds({...pinsAndAxle,batch:pinsAndAxle.batch.slice(0,2)},onePin,3),['m2'])
assert.deepEqual(pairKinds({batch:[['cap',462,208,70,70,.98],['base',619,360,112,112,.92]]},blank,1),['base','cap'])
assert.deepEqual(pairKinds({batch:[['cap',462,208,70,70,.98],['base',870,360,112,112,.92]]},blank,1),['unknown'])
assert.deepEqual(pairKinds({inventory:group.inventory},blank,1),['axle','axle','base','cap'])
assert.deepEqual(pairKinds({},rotated(.41,'dial','bar'),7),['m6'])
assert.deepEqual(pairKinds({batch:[['keys',364,160,90,80,.97]]},rotated(.41,'dial','bar'),7),['keys','m6'])
assert.deepEqual(pairKinds({},rotated(.41,'keys','stick'),8),['m8'])
console.log('Two-part pickup and fitted-module isolation OK')

const bodyWithJoystick=rotated(0,'keys',null)
bodyWithJoystick.loose=[{x:240,y:80,w:40,r:.64,side:false}]
bodyWithJoystick.visible.push(0)
assert.deepEqual(pairKinds({batch:[['dial',587,160,106,106,.98]]},bodyWithJoystick,8),['m1','m7'])
assert.deepEqual(pairKinds({},housing(false),4),['shell'])
assert.deepEqual(pairKinds({},housing(true),4),['m4'])

const fits=(d,scene,n)=>classify.assembly(d,scene,n,'join').map(b=>b[0])
for (const [n,scene] of [[1,oblique],[2,onePin],[4,housing(true)],[5,rotated(0,'bar',null)],[6,rotated(.4,'dial','bar')],[7,rotated(1.3,'keys',null)],[8,rotated(1.5,'keys','stick')]]) {
 assert.deepEqual(fits({},scene,n),['m'+n])
 const hand={hands:1,boxes:[['axle',419,222,28,17]],views:[['wheel',363,132,112,93,.93]]}
 assert.deepEqual(fits(hand,scene,n),['m'+n])
 assert.deepEqual(fits({...hand,batch:[['keys',368,459,67,64,.93]]},scene,n),['unknown'])
}
assert.deepEqual(fits(realHand,oblique,1),['m1'])
assert.deepEqual(fits(pinFrame,onePin,2),['m2'])
assert.notDeepEqual(fits({hands:1},housing(false),4),['m4'])
assert.notDeepEqual(fits({shellView:['single',430,225,370,180]},housing(true),4),['m4'])
assert.deepEqual(fits({shellView:['joined',430,225,370,180]},housing(false),4),['m4'])
assert.notDeepEqual(pairKinds({shellView:['single',430,225,370,180]},housing(false),5),['m4'])
assert.notDeepEqual(fits({hands:1,boxes:[['stick',571,300,100,114]]},blank,1),['m1'])
console.log('Fitted geometry held and on the table, including stale hand boxes OK')

const angled={zoneParts:[['stick',602,348,94,88,1]],views:[['wheel',602,350,94,88,.878]],inventory:[['wheel',649,393,94,88]]}
assert.deepEqual(fits(angled,blank,1),['m1'])
assert.deepEqual(classify.assembly(angled,blank,2,'return').map(b=>b[0]),['m1'])
assert.deepEqual(classify.assembly(angled,blank,8,'pick').map(b=>b[0]),['m1'])
assert.deepEqual(classify.batch(angled,blank),[['unknown']])
assert.deepEqual(fits({...angled,zoneParts:[...angled.zoneParts,['cap',420,220,61,60,.9]]},blank,1),['unknown'])
assert.deepEqual(fits({...angled,batch:[['base',395,225,89,90,.95]]},blank,1),['unknown'])
assert.deepEqual(fits({zoneParts:[['dial',602,348,94,88,.97]]},oblique,1),['unknown'])
assert.deepEqual(classify.batch({zoneParts:[['axle',450,211,45,14,.95]],batch:[['axle',448,209,48,16,.93]]},blank).map(b=>b[0]),['axle'])
assert.deepEqual(classify.batch({zoneParts:[['cap',450,211,63,62,.95]]},blank).map(b=>b[0]),['cap'])
console.log('Warm wood, joystick and single component guards OK')

const corner=['shell',272,104,174,108]
assert.deepEqual(fits({...angled,inventory:[corner,...angled.inventory]},blank,1),['m1'])
assert.deepEqual(fits({...angled,inventory:[['shell',341,154,174,108],...angled.inventory]},blank,1),['unknown'])
assert.deepEqual(batchKinds({inventory:[corner]}),['empty'])

const twoPins={pinView:['m3',498,254,234,178],shellView:['single',498,254,234,178]}
assert.deepEqual(fits(twoPins,onePin,3),['m3'])
assert.deepEqual(fits({...twoPins,batch:[['axle',756,160,40,16,.97]]},onePin,3),['unknown'])
assert.notDeepEqual(fits({...twoPins,shellView:['joined',498,254,234,178]},housing(true),4),['m4'])
assert.deepEqual(fits({pinView:['m2',498,254,234,178]},onePin,3),['m2'])

const partial={features:[],loose:[],visible:[],housings:[{x:240,y:135,w:90,h:60,stage:0}]}
for(const n of [5,6,7,8]){
 const fittedViews=[['m'+n,520,280,240,160,.94]]
 assert.deepEqual(fits({fittedViews},partial,n),['m'+n])
 assert.notDeepEqual(fits({fittedViews},partial,n===8?7:n+1),['m'+n])
 assert.notDeepEqual(fits({fittedViews,batch:[['axle',385,350,47,17,.91]]},partial,n),['m'+n])
}
console.log('Visible fitted components only advance their own join')

// A confirmed housing may be viewed from the face with an empty socket.
// Context can label an old input but must never prove a new fit.
const carried=(s,d,n,phase='pick',carry='m'+(n-1))=>classify.assembly(d,s,n,phase,carry).map(b=>b[0]).sort()
const openFace={features:[],visible:[3],housings:[{x:219,y:123,w:85,h:70,stage:4}]}
const separateWheel={batch:[['wheel',781,291,78,78,.99]]}
assert.deepEqual(carried(openFace,separateWheel,5,'join'),['m4','wheel'])
assert.deepEqual(carried(openFace,{shellView:['single']},5),['m4'])
assert.deepEqual(carried(openFace,{shellView:['single']},5,'pick',''),['shell'])
assert.deepEqual(carried(openFace,{},4,'join'),['shell'])
for(const a of [0,Math.PI/2,Math.PI,1.2]){
 const scene=rotated(a,'keys',null,true)
 assert.deepEqual(carried(scene,{},7),['keys','m6'])
 assert.deepEqual(carried(scene,{},7,'join'),['m7'])
 assert.notDeepEqual(carried(scene,{},7,'pick',''),['keys','m6'])
 assert.notDeepEqual(carried(scene,{batch:[['dial',373,179,60,50,.98]]},7),['keys','m6'])
}
const verified={fittedViews:[['m7',476,270,254,158,.895]],batch:[['keys',500,320,96,96,.99],['shell',468,270,262,158,1]]}
const glare={features:[],visible:[],housings:[{x:225,y:131,w:98,h:60,stage:0}]}
assert.deepEqual(carried(glare,verified,7),['keys','m6'])
assert.deepEqual(carried(glare,verified,7,'join'),['m7'])
assert.notDeepEqual(carried(glare,{fittedViews:verified.fittedViews},7),['keys','m6'])
assert.notDeepEqual(carried(glare,{batch:verified.batch},7),['keys','m6'])
assert.notDeepEqual(carried(glare,{...verified,batch:[['keys',366,180,70,70,.99]]},7,'join'),['m7'])
console.log('Carried cover and fitted four-button verification OK')

// Touching shadows can form one connected contour; the two faces and
// their pin locations must survive as separate objects, in either phase.
const touching=new Uint8ClampedArray(480*270*4)
for(let y=70;y<=200;y++)for(let x=180;x<=300;x++){
 const dy=Math.min(Math.abs(y-112),Math.abs(y-158))
 const da=Math.abs(x-240)
 if(Math.hypot(da-21,dy)>21 && (da>21||dy>14)){
  if(da<38&&y>105&&y<165)touching.set([145,41,103,255],4*(480*y+x))
  continue
 }
 const pin=Math.hypot(da,Math.abs(y-158)-6)<3
 touching.set(pin?[222,88,20,255]:[235,90,144,255],4*(480*y+x))
}
const covers=inspectKit(touching,null,false,4)
assert.deepEqual(carried(covers,{},4,'join'),['m3','shell'])
assert.deepEqual(carried(covers,{},4),['m3','shell'])
console.log('Adjacent covers with a shared shadow OK')
