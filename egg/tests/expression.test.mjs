// Bracket timings delivered by express.py, with the worker's caption and follow clocks.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {resolve,follow,leanBy} from '../web/cues.js'
import {start,step,restHands} from '../web/express.js'

const cue=(part,amount,extra={})=>({at:'start',seconds:0,moves:part?[{part,amount}]:[],
  look:[],right:[],left:[],...extra})
const line=(who,id)=>({who,id,elapsed:0,text:'One two',timeline:{seconds:.8,words:[[.1,0,3],[.5,4,3]]}})
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b)

test('each lean starts with its own spoken word and drops with an interrupted clip',()=>{
  const s=createWorld(),p=s.people.Leo
  const cues=resolve(s,'Leo',[cue('lean',-8,{at:1}),cue('lean',12,{at:2,after:.1})]).cues
  s.caption=line('Leo',4)
  start(s,'Leo',cues,s.caption)
  assert.equal(p.lean,undefined)
  s.caption.elapsed=.2;step(s,.2)
  assert.equal(p.lean.lean,-8)
  s.caption.elapsed=.55;step(s,.35)
  assert.equal(p.lean.lean,-8)
  s.caption.elapsed=.61;step(s,.06)
  assert.equal(p.lean.lean,12)
  s.caption=line('Leo',5);start(s,'Leo',cues,s.caption)
  s.caption=line('Nia',6);step(s,1)
  assert.equal(p.lean.lean,12)
})

test('Silent nod beats use independent real seconds through speech, pauses and a JSON save',()=>{
  const s=createWorld()
  start(s,'Leo',[cue('nod',-12,{seconds:.25}),cue('nod',3,{after:.29,seconds:.25}),
    cue('nod',-10,{after:.58,seconds:.25})],null)
  step(s,.2)
  close(s.people.Leo.face.head.nod,-12)
  s.caption=line('Nia',7)
  start(s,'Nia',[cue('breath',0,{at:2})],s.caption)
  s.caption.elapsed=.25;step(s,.25)
  close(s.people.Leo.face.head.nod,3)
  assert.equal(s.people.Nia.face.breath,true)
  const saved=JSON.stringify(s)
  step(s,0)
  assert.equal(JSON.stringify(s),saved)
  const copy=JSON.parse(saved)
  copy.caption.elapsed=.55;step(copy,.3)
  close(copy.people.Leo.face.head.nod,-10)
  assert.equal(copy.people.Nia.face.breath,false)
  step(copy,.3)
  close(copy.people.Leo.face.head.nod,0)
  assert.equal(copy.expressions.Leo,undefined)
})

test('Voice delays start at the numbered word, stay on the caption clock and expire precisely',()=>{
  const s=createWorld(),p=s.people.Leo
  s.caption=line('Leo',1)
  start(s,'Leo',[cue('lids',.6,{after:.2}),cue('breath',0,{at:2,after:.18,seconds:.4})],s.caption)
  s.caption.elapsed=.19;step(s,.3)
  assert.equal(p.face.lids,null)
  s.caption.elapsed=.2;step(s,.01)
  assert.equal(p.face.lids,.6)
  s.caption.elapsed=.679;step(s,.479)
  assert.equal(p.face.breath,true)
  s.caption.elapsed=.68;step(s,.001)
  assert.equal(p.face.breath,false)
  s.caption=null
  step(s,.399);assert.equal(p.face.breath,false)
  step(s,.002);assert.equal(p.face.breath,true)
})

test('Only delays anchored to words already heard can outlive their caption',()=>{
  const s=createWorld(),p=s.people.Leo
  s.caption=line('Leo',1)
  start(s,'Leo',[cue('blink',0,{at:1,after:.45}),cue('lids',1,{at:2,after:.1})],s.caption)
  s.caption.elapsed=.3;step(s,.3)
  s.caption=line('Nia',2)
  step(s,.24);assert.equal(p.face.blink,true)
  step(s,.01);assert.equal(p.face.blink,false)
  step(s,1);assert.equal(p.face.lids,null)
})

test('A slow frame crosses silent and spoken changes in order and restores the held choice',()=>{
  const s=createWorld(),p=s.people.Leo
  start(s,'Leo',[cue('jaw open',.2),cue('jaw open',.8,{after:.35,seconds:.6})],null)
  s.caption=line('Leo',4)
  start(s,'Leo',[cue('jaw open',.4,{at:2,after:.03,seconds:.2})],s.caption)
  s.caption.elapsed=.67;step(s,.67)
  close(p.face.v.jawOpen,.4)
  step(s,.23);close(p.face.v.jawOpen,.8)
  step(s,.22);close(p.face.v.jawOpen,.2)
})

test('Delayed gaze follows the named person and returns to them after a timed override',()=>{
  const s=createWorld(),p=s.people.Leo,q=s.people.Nia
  const {cues}=resolve(s,'Leo',[cue(null,null,{after:.3,look:[{at:'Nia'}]}),
    cue(null,null,{after:.6,look:[{turn:.4,pitch:-.1}],seconds:.4})])
  start(s,'Leo',cues,null)
  q.x+=1;step(s,.29);follow(s,.29)
  assert.equal(p.face.gaze,null)
  step(s,.02);follow(s,.02)
  assert.equal(p.face.gaze.x,q.x)
  step(s,.35);follow(s,.35)
  close(p.face.gaze.pitch,-.1)
  q.z-=2;step(s,.4);follow(s,.4)
  assert.equal(p.face.gaze.z,q.z)
})

test('Relax clears controls, held and timed layers, both hands and earlier beats, preserving later choices',()=>{
  const s=createWorld(),p=s.people.Leo
  const hand={at:[.22,.08,.28],palm:'up',fingers:[1,1,1,1,1],spread:.6}
  start(s,'Leo',[cue('mouth corners up',.7,{left:[hand],right:[hand],look:[{yaw:.3,pitch:0}]}),
    cue('lids',.4),cue('blink',0),cue('breath',0),cue('turn',9),cue('nod',-12),cue('tilt',8),
    cue('jaw open',1,{after:.9})])
  leanBy(s,'Leo',{lean:{lean:-12},seconds:0},0)
  step(s,.3);follow(s,.3)
  start(s,'Leo',[cue('left mouth corner up',1,{seconds:2})])
  step(s,.2)
  start(s,'Leo',[cue('relax',0,{after:.15}),cue('right brow up',.6,{after:.7})])
  step(s,.14)
  assert.equal(p.face.blink,false)
  assert.equal(p.face.v.mouthSmileLeft,1)
  step(s,.31);follow(s,.31);follow(s,.1)
  assert.deepEqual(p.face.head,{turn:0,nod:0,tilt:0})
  assert.equal(p.face.blink,true);assert.equal(p.face.breath,true)
  assert.equal(p.face.gaze,null);assert.equal(p.face.lids,null)
  assert.equal(p.gesture.left,null);assert.equal(p.gesture.right,null)
  assert.equal(p.lean,undefined)
  step(s,3)
  assert.deepEqual(p.face.v,{mouthSmileLeft:0,mouthSmileRight:0,browOuterUpRight:.6})
  assert.equal(s.expressions.Leo,undefined)
})

test('an endless hand pose from an older save comes down, a timed one goes on',()=>{
  const s=createWorld(),up={at:[-.26,.4,.24],palm:'forward'}
  s.people.Leo.gesture={right:null,left:{...up},ease:.16}
  s.people.Nia.gesture={right:{...up},left:null,ease:.16}
  s.expressions={Nia:{time:1,channels:{right:{at:.5,duration:2,stack:[{value:null}]}}}}
  restHands(s)
  assert.equal(s.people.Leo.gesture.left,null)
  assert.deepEqual(s.people.Nia.gesture.right,up)
  restHands({people:{Leo:{}}})
})
