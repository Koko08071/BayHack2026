const assert = require('node:assert/strict')
const createBins = require('../Workbench/bins.js')
const regions = [[0,0,100,100],[110,0,100,100],[0,120,100,100],[110,120,100,100],[250,0,150,150]]
const a=['axle',20,25,10,20], b=['axle',60,25,10,20], cap=['cap',160,30,30,30]
const bins=createBins()
assert.equal(createBins.focus(640,1280,680),50)
assert.equal(createBins.focus(950,1280,680),100)
assert.equal(createBins.focus(100,1280,680),0)
assert.equal(createBins.focus(950,1280,1300),50)
function read(items,boxes=[],hands=0){return bins({inventory:items,boxes,hands},regions)}
const many=[a,b,cap,['base',270,35,30,30]]
read(many)
assert.deepEqual(read(many).map(r=>r.parts),[['axle','axle'],['cap'],[],[]])
assert.equal(read([cap],[['axle',10,10,20,30]],1)[0].blocked,true)
assert.equal(read([cap],[['axle',10,10,20,30]],1)[0].parts.length,2)
assert.equal(read([b,cap])[0].parts.length,2)
assert.deepEqual(read([b,cap])[0].parts,['axle'])
read([cap])
assert.deepEqual(read([cap])[0].parts,[])
read(many)
assert.deepEqual(read(many)[0].parts,['axle','axle'])
assert.equal(read([a,cap],[],1)[0].parts.length,2)
const partial={inventory:[cap],hands:1,handRegions:[[120,30,30,20]],boxes:[]}
bins(partial,regions)
assert.deepEqual(bins(partial,regions)[0].parts,[])
assert.equal(bins(partial,regions)[1].blocked,true)
assert.equal(bins({inventory:[]},[]).length,0)
assert.equal(read(many)[0].parts,null)
console.log('Bin counts, occlusion, removal, return and recalibration OK')
const stableBins=createBins(4)
function stableSample(items){return stableBins({inventory:items,hands:0},regions)[0]}
for(let i=0;i<4;i++)stableSample([a,b])
for(let i=0;i<3;i++)assert.equal(stableSample([a]).parts.length,2)
assert.equal(stableSample([a]).parts.length,1)
