import assert from 'node:assert/strict'
import {test} from 'node:test'
import {message,accept,simulate,steps,showAssembly} from '../src/protocol'
import {lightCommand,lightsFor} from '../src/lights'

test('eight actions, two separate pin instructions, then completion',()=>{
 assert.equal(steps.length,8)
 assert.deepEqual(steps.map(s=>s.label),['1','2a','2b','3','4','5','6','7'])
 for(let i=1;i<=8;i++){
  const s=simulate(i,i)
  assert.ok(message.safeParse(s).success)
  assert.equal(message.safeParse({...s,animationId:'bad'}).success,false)
  assert.equal(lightsFor(s),null)
  assert.deepEqual(lightsFor(simulate(i,i,'incorrect')),{'1':[255,0,0],'2':[255,0,0],'3':[255,0,0],'4':[255,0,0]})
 }
 assert.equal(simulate(9,9).type,'completed')
})
test('stale updates cannot reverse progress, invalid colors are rejected',()=>{
 const next=simulate(3,7)
 assert.equal(accept(next,simulate(2,6)),next)
 assert.equal(accept(next,simulate(4,7)),next)
 const off=lightsFor(simulate(9,9))
 assert.ok(lightCommand.safeParse(off).success)
 assert.equal(lightCommand.safeParse({...off,'1':[0,0,256]}).success,false)
 assert.equal(lightCommand.safeParse({'1':[255,0,0]}).success,false)
})

test('intake keeps lights and step while the mobile stage stays black',()=>{
 const s=simulate(1,10)
 const lights=lightsFor(simulate(1,10,'incorrect'))!
 const load=message.parse({...s,showAssembly:false,lights})
 assert.ok(load.type==='assembly_state')
 assert.equal(showAssembly(load),false)
 assert.deepEqual(lightsFor(load),lights)
 assert.equal(showAssembly(accept(load,{...load,revision:11,showAssembly:true})),true)
 assert.equal(showAssembly(null),false)
 assert.equal(showAssembly({type:'reset',sessionId:'test',revision:12}),false)
 assert.equal(showAssembly(simulate(9,15)),true)
})

test('first pickup and second animation are distinct revisions of one step',()=>{
 const first={mode:'single',index:1,side:1,box:1,kind:'cap',label:'摇杆帽'}
 const second={mode:'assembly',index:0,side:0,box:2,kind:'base',label:'摇杆座'}
 const a=message.parse({...simulate(1,2),cue:first})
 const b=message.parse({...simulate(1,3),cue:second})
 assert.ok(a.type==='assembly_state'&&b.type==='assembly_state')
 assert.deepEqual(a.cue,first)
 assert.deepEqual(b.cue,second)
 assert.equal(accept(b,a),b)
 assert.equal(message.safeParse({...simulate(1,4),cue:{...second,box:5}}).success,false)
})
