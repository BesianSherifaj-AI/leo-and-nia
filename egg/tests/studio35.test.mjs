import assert from 'node:assert/strict'
import {test} from 'node:test'
import {production,importParts,receiveParts} from '../web/studiowire.js'
import {replayBuffer} from '../web/replay.js'
import {matches,focusOf} from '../web/studiopanel.js'
import {testPose} from '../web/residentpanel.js'

test('only the selected output options reach the stream',()=>{
  const p=production({}, {screen:'break',theme:'amber',key:'hidden',replay:true})
  assert.deepEqual(p,{screen:'break',theme:'amber',replay:1})
  assert.deepEqual(production(p,{screen:'unsupported',theme:'constructor',replay:'yes'}),p)
  assert.deepEqual(production(p,{screen:'live',replay:true}),{...p,screen:'live',replay:2})
})

test('a local model draft fits the relay without weakening the packet limit',()=>{
  const out=[],input=[{p:'"'.repeat(18000),name:'Arch'}],packets=[]
  importParts((...a)=>packets.push(a),'Arch',input)
  const take=receiveParts(cmd=>out.push(cmd))
  assert(packets.length>2)
  for(const [kind,...args] of packets){
    assert.equal(kind,'modelPart')
    assert(JSON.stringify([kind,...args]).length<12000)
    take(...args)
  }
  assert.deepEqual(out,[{op:'import',name:'Arch',parts:input}])
  assert.throws(()=>take(...packets.at(-1).slice(1)),/interrupted/)
  assert.throws(()=>importParts(()=>assert.fail(),'Too large',['x'.repeat(290001)]),/limit/)
  assert.equal(out.length,1)
})

test('replay is bounded, moves smoothly, and clears across breaks',()=>{
  const b=replayBuffer(),live=production(),s=i=>({time:i/10,people:{Leo:{x:i/10,y:0,z:0}},items:{},minds:{Leo:{}},forms:[i]})
  for(let i=0;i<=170;i++)b.update(s(i),i*100,live)
  assert(b.size<=101)
  const repeat=production(live,{replay:true})
  b.update(s(171),17100,repeat)
  assert(b.active)
  const at=b.update(s(172),17150,repeat)
  assert(Math.abs(at.people.Leo.x-9.05)<.00001)
  assert.deepEqual(at.forms,[172])
  b.update(s(173),17300,production(repeat,{screen:'break'}))
  assert(!b.active)
  assert.equal(b.size,0)
  assert.equal(b.update(s(174),17400,repeat).time,17.4)
})

test('person test sliders are local, with the original snapshot untouched',()=>{
  const state={people:{Nia:{joints:{leftElbow:7},face:{pulls:{jawOpen:.12}}},Leo:{}}}
  const s=testPose(state,'Nia',{joints:{leftElbow:90},face:{mouthSmileLeft:.6}})
  assert.equal(state.people.Nia.joints.leftElbow,7)
  assert.equal(s.people.Nia.joints.leftElbow,90)
  assert.equal(s.people.Nia.face.pulls.jawOpen,.12)
  assert.equal(state.people.Nia.face.pulls.mouthSmileLeft,undefined)
  assert.equal(s.people.Leo,state.people.Leo)
  assert.equal(testPose(state,'Absent',{}),state)
  assert.equal(focusOf({face:{gaze:{peer:'Leo'}}},{}),'Leo')
  assert.equal(String(focusOf({yaw:Math.PI/2},{})),'Facing east')
})

test('search accepts multiple words in any order and ranks prefixes first',()=>{
  const a=[{name:'Nia',index:'nia resident focus'},{name:'Focus',index:'focus resident nia'}]
  assert.deepEqual(matches(a,'FOCUS nia'),[a[1],a[0]])
  assert.deepEqual(matches(a,'level'),[])
})

test('the studio can open solid models without dynamic JavaScript',async()=>{
  const {default:Module}=await import('../web/vendor/manifold/manifold.js')
  const m=await Module()
  m.setup()
  const cube=m.Manifold.cube([2,3,4])
  assert.equal(cube.volume(),24)
  assert.equal(cube.numTri(),12)
  cube.delete()
})
