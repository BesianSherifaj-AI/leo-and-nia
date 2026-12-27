import test from 'node:test'
import assert from 'node:assert/strict'
import {body,createWorld} from '../web/engine.js'
import {put} from '../web/grid.js'
import {between} from '../web/remote.js'
import {start,step,selfText,seenText,gazeAngles} from '../web/express.js'

const tick=1/60
const copy=s=>JSON.parse(JSON.stringify(s))
const move=(part,amount)=>({part,amount})
const cue=(moves=[],overrides={})=>({at:'start',seconds:0,moves,right:[],left:[],look:[],...overrides})
const hand=(n=1)=>({at:[.22,.08,.28],palm:'up',fingers:[n,n,n,n,n],spread:n})
function world(){
  const s=createWorld()
  s.people={Leo:body(0,0,0),Nia:body(0,-1.5,Math.PI)}
  s.people.Leo.pitch=s.people.Nia.pitch=0
  s.sky={hour:12,lights:'day'}
  return s
}
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' vs '+y)

test('Legacy partial face tracks survive a long tick with eight residents and cancelled words stay cancelled',()=>{
  const s=world()
  for(let i=0;i<6;i++)s.people['R'+i]=body(i,0,0)
  for(const n of Object.keys(s.people)){
    s.people[n].face={v:{},head:{}}
    s.people[n].gesture={left:null,right:null}
    s.expressions??={};s.expressions[n]={time:0,pending:[],row:null}
  }
  start(s,'Leo',[cue([move('brow up',1)],{at:2})],{id:1,key:'old',text:'one two',until:2,elapsed:0,timeline:{seconds:2,words:[[0,0,3],[1,1,3]]}})
  s.caption={id:2,key:'new',who:'Leo',elapsed:0}
  step(s,10)
  assert.notEqual(s.people.Leo.face.v.browOuterUpLeft,1)
  for(const n of Object.keys(s.people))assert.ok(Object.values(s.people[n].face.v).every(Number.isFinite))
})

test('Nothing, including silence and omitted choices, invents movement',()=>{
  const s=world(), p=s.people.Leo, before=copy(p)
  start(s,'Leo',[],null)
  start(s,'Leo',undefined,{text:'brows up',id:2,at:0,until:1})
  step(s,3)
  assert.deepEqual(p,before)
  assert.equal(selfText(s,'Leo'),'')
  start(s,'Leo',[cue([move('left brow up',.8)])])
  step(s,.3)
  start(s,'Leo',[])
  step(s,2)
  assert.deepEqual(p.face.v,{browOuterUpLeft:.8})
  assert.equal(p.face.blink,true)
  assert.equal(p.face.breath,true)
  assert.equal(p.face.lids,null)
  assert.equal(p.face.gaze,null)
  assert.deepEqual(p.gesture,{left:null,right:null,ease:.16})
})

test('Activated caption drives start and clean words within one 60 Hz tick across retiming and pause',()=>{
  const s=world(), p=s.people.Leo, text='🪶 — I said, don’t-stop. I did.'
  const row={id:8,key:'demo-8',who:'Leo',text,at:2,until:3.4,timeline:{seconds:1.4,shapes:[],words:[
    [.047,text.indexOf('I'),1],[.23,text.indexOf('said'),4],[.413,text.indexOf('don'),3],
    [.5,text.indexOf('stop'),4],[.792,text.lastIndexOf('I'),1],[1.121,text.lastIndexOf('did'),3]]}}
  s.time=91
  s.caption={...row,at:s.time,until:s.time+1.4,elapsed:0}
  const events=[['jaw open','jawOpen','start',0],['left brow up','browOuterUpLeft',1,.047],
    ['cheeks puffed','cheekPuff',3,.413],['tongue out','tongueOut',4,.792],['squint','eyeSquintLeft',5,1.121]]
  start(s,'Leo',events.map(([part,,at])=>cue([move(part,.75)],{at})),s.caption)
  const found={}
  for(let i=1;i<=80;i++){
    s.time+=3*tick  // accelerated world, ordinary real speech
    s.caption.elapsed=i*tick
    step(s,tick)
    for(const [,key] of events)if(p.face.v[key]>0)found[key]??=i*tick
    if(i===20){const paused=copy(s);step(s,0);assert.deepEqual(copy(s),paused)}
  }
  const errors=events.map(([,key,,at])=>found[key]-at)
  assert.ok(errors.every(e=>e>=0&&e<=tick+1e-8),JSON.stringify(errors))
  console.log('5 cue onsets, max delay '+(Math.max(...errors)*1000).toFixed(2)+' ms')
})

test('Caption-only timings have a fallback and pending words cannot jump to another speaker',()=>{
  const s=world(), p=s.people.Leo
  s.caption={id:1,who:'Leo',text:'a b c',at:100,until:101,elapsed:0,timeline:null}
  const timing=start(s,'Leo',[cue([move('lids',.5)],{at:2}),cue([move('blink',0)],{at:3})],s.caption)
  assert.deepEqual(timing.estimatedWords,[2,3])
  s.caption.elapsed=.39;step(s,.39);assert.equal(p.face.lids,null)
  s.caption.elapsed=.41;step(s,.02);assert.equal(p.face.lids,.5)
  s.caption={id:2,who:'Nia',elapsed:1}
  step(s,1)
  assert.equal(p.face.blink,true)
})

test('A missing word is interpolated once and removal of the active row cancels its later choices',()=>{
  const s=world(), p=s.people.Leo
  p.face={blink:false}
  s.caption={id:7,who:'Leo',text:'A B C',at:0,until:1,elapsed:0,
    timeline:{seconds:1,words:[[.1,0,1],[.7,4,1]]}}
  const timing=start(s,'Leo',[cue([move('right brow up',.8)],{at:2,seconds:.12}),
    cue([move('blink',1)],{at:3})],s.caption)
  assert.deepEqual(timing.estimatedWords,[2])
  s.caption.elapsed=.39;step(s,.39);assert.equal(p.face.v.browOuterUpRight,undefined)
  s.caption.elapsed=.47;step(s,.08);close(p.face.v.browOuterUpRight,.8)
  s.caption=null;step(s,.6)
  assert.equal(p.face.blink,false)
  assert.equal(p.face.v.browOuterUpRight,0)
})

test('Timed layers restore a hold, skip expired overlays and never revive a superseded choice',()=>{
  const s=world(), p=s.people.Leo
  const set=(part,amount,seconds=0)=>start(s,'Leo',[cue([move(part,amount)],{seconds})])
  set('mouth corners up',.45);step(s,.2)
  set('left mouth corner up',1,.5);step(s,.2)
  close(p.face.v.mouthSmileLeft,1);close(p.face.v.mouthSmileRight,.45)
  set('left mouth corner up',.2,.55);step(s,.4)
  close(p.face.v.mouthSmileLeft,.2)
  step(s,.35)
  close(p.face.v.mouthSmileLeft,.45)
  set('mouth corners up',1,.8);step(s,.2)
  set('left mouth corner up',0);step(s,.08)
  close(p.face.v.mouthSmileLeft,.5)
  step(s,1)
  assert.deepEqual(p.face.v,{mouthSmileLeft:0,mouthSmileRight:.45})
  start(s,'Leo',[cue([move('squint',.8)]),cue([move('squint',.1)])])
  step(s,.2)
  close(p.face.v.eyeSquintLeft,.1)
})

test('Breathing controls are saved to the face and no more than three quick face layers overlap',()=>{
  const s=world(),p=s.people.Leo
  s.minds={Leo:{},Nia:{}}
  start(s,'Leo',[cue([move('breathDepth',.8),move('breathRate',.2)])])
  assert.equal(p.face.breathDepth,.8)
  assert.equal(p.face.breathRate,.2)
  start(s,'Leo',[
    cue([move('brows up',.6)],{seconds:2}),
    cue([move('lips pressed',.5)],{seconds:2}),
    cue([move('cheeks puffed',.4)],{seconds:2}),
    cue([move('jaw open',.8)],{seconds:2})
  ])
  step(s,.1)
  assert.ok(p.face.v.browOuterUpLeft>0)
  assert.ok(p.face.v.mouthPressLeft>0)
  assert.ok(p.face.v.cheekPuff>0)
  assert.equal(p.face.v.jawOpen??0,0)
  assert.match(s.minds.Leo.faceNote,/Three quick face layers/)
})

test('Saved expressions keep immutable versions, use the latest name, and stop at eight',()=>{
  const s=world(),p=s.people.Leo
  s.minds={Leo:{faces:[]},Nia:{}}
  start(s,'Leo',[cue([move('left brow up',.7)]),cue([],{save:'my brow'})])
  const first=copy(s.minds.Leo.faces[0])
  start(s,'Leo',[cue([move('left brow up',.1)]),cue([],{save:'my brow'})])
  step(s,.2)
  assert.deepEqual(s.minds.Leo.faces[1],first)
  assert.equal(s.minds.Leo.faces[0].keys[0].values.browOuterUpLeft,.1)
  assert.match(s.minds.Leo.faceNote,/new version/)
  for(let i=1;i<7;i++)start(s,'Leo',[cue([],{save:'face '+i})])
  start(s,'Leo',[cue([],{save:'ninth face'})])
  assert.equal(s.minds.Leo.faces.length,8)
  assert.match(s.minds.Leo.faceNote,/8\/8/)
  close(p.face.v.browOuterUpLeft,.1)
})

test('pending face cues are capped and the exact overflow is reported',()=>{
  const s=world()
  s.minds={Leo:{},Nia:{}}
  const cues=Array.from({length:140},()=>cue([],{after:1}))
  start(s,'Leo',cues)
  assert.equal(s.expressions.Leo.pending.length,128)
  assert.match(s.minds.Leo.faceNote,/12 cue\(s\) skipped/)
  step(s,1.1)
  assert.equal(s.expressions.Leo?.pending.length||0,0)
})

test('Hands ease independently, occupied hands stay put, and self report uses actual engine points',()=>{
  const s=world(), p=s.people.Leo
  p.held='apple'
  p.hand={x:.12,y:1,z:-.34}
  const before=copy(p.hand)
  start(s,'Leo',[cue([],{right:[hand()],left:[hand(.4)]})])
  step(s,.08)
  close(p.gesture.left.fingers[2],.2)
  close(p.gesture.right.fingers[2],.5)
  close(p.gesture.right.spread,.5)
  assert.deepEqual(p.hand,before)
  assert.match(selfText(s,'Leo'),/right hand gesture blocked, holding apple at world \(0.12, 1.00, -0.34\)/)
  p.held=null
  p.action={op:'draw',hand:'left'}
  assert.match(selfText(s,'Leo'),/left hand gesture blocked, working on draw/)
  step(s,.2)
  start(s,'Leo',[cue([],{right:['release']})])
  step(s,.08)
  close(p.gesture.right.fingers[0],.5)
  step(s,.2)
  assert.equal(p.gesture.right,null)
  assert.deepEqual(p.gesture.left,hand(.4))
})

test('Plain-data round trip retains timed layers, release zeros and independent overrides',()=>{
  const s=world()
  start(s,'Leo',[cue([move('lids',0),move('blink',0),move('breath',0),move('turn',-32),move('right eye closed',1)],
    {look:[{x:1,y:1.6,z:-1}]})])
  step(s,.2)
  const p=s.people.Leo
  assert.equal(p.face.lids,0)
  assert.equal(p.face.blink,false)
  assert.equal(p.face.breath,false)
  assert.equal(p.face.head.turn,-32)
  assert.match(selfText(s,'Leo'),/holding breath/)
  start(s,'Leo',[cue([move('lids',1),move('right eye closed',0)],{seconds:.4,look:['release']})])
  step(s,.2)
  const clone=copy(s)
  assert.equal(p.face.gaze,null)
  assert.equal(p.face.v.eyeBlinkRight,0)
  assert.equal(p.face.lids,1)
  step(s,.5);step(clone,.5)
  assert.deepEqual(copy(s.people),clone.people)
  assert.equal(p.face.lids,0)
  assert.deepEqual(p.face.gaze,{x:1,y:1.6,z:-1})
  const from=copy(s)
  start(s,'Leo',[cue([move('release lids',0),move('right eye closed',0)])])
  step(s,.21)
  assert.equal(p.face.lids,null)
  assert.equal(between(from,s,.5).people.Leo.face.v.eyeBlinkRight,.5)
  assert.ok(!('expressions' in p))
})

test('One geometry for engine joints, absolute look, explicit head offset and the eye limits',()=>{
  const p=world().people.Leo
  p.joints={torsoYaw:4,headYaw:28,eyeYaw:8,torsoPitch:4,headPitch:-8,eyePitch:12}
  const rad=Math.PI/180
  close(gazeAngles(p).yaw,40*rad)
  close(gazeAngles(p).pitch,8*rad)
  p.face={gaze:{x:1,y:1.6,z:-1},head:{turn:0,nod:0}}
  close(gazeAngles(p).yaw,45*rad)
  close(gazeAngles(p).pitch,0)
  p.face.gaze={yaw:Math.PI,pitch:0}
  close(gazeAngles(p).yaw,107*rad)
  p.face={head:{turn:-30,nod:11}}
  close(gazeAngles(p).yaw,10*rad)
  close(gazeAngles(p).pitch,19*rad)
})

function pair(){
  const s=world()
  start(s,'Nia',[cue([move('mouth corners up',.85),move('left brow up',.6),move('breath',0)])])
  step(s,.2)
  return s
}
const see=s=>seenText(s,'Leo','Nia')

test('At 1.5 m report observed muscle movement and alignment without private controls or feelings',()=>{
  const s=pair(), report=see(s)
  assert.match(report,/mouth corners up strongly/)
  assert.match(report,/left brow up/)
  assert.match(report,/looking at you/)
  assert.doesNotMatch(report,/happy|smil|breath|blink|choice|feel|seconds|at world/i)
  s.people.Nia.joints.eyeYaw=6  // ray passes 15.7 cm beside Leo at 1.5 m
  assert.doesNotMatch(see(s),/looking at you/)
  s.people.Nia.joints.eyeYaw=4
  assert.match(see(s),/looking at you/)
  s.people.Nia.asleep=true
  assert.match(see(s),/eyes closed/)
  assert.doesNotMatch(see(s),/looking at you/)
})

test('A torso in view cannot leak a hidden face through grid, prop, hand, person or missing world',()=>{
  const s=pair()
  s.minds.Leo.seen={Nia:{at:s.time,x:0,y:1.18,z:-1.5}}
  put(s,0,3,-2,['stone'])
  assert.equal(see(s),'')
  put(s,0,3,-2,null)
  put(s,0,2,-2,['stone'])
  assert.ok(see(s))
  s.items.cube={x:0,y:1.6,z:-.75}
  assert.equal(see(s),'')
  delete s.items.cube
  s.people.You=body(0,-.75,0)
  assert.equal(see(s),'')
  s.people.You.away=true
  s.people.Leo.hand={x:0,y:1.6,z:-.3}
  assert.equal(see(s),'')
  s.people.Leo.hand.y=1
  assert.ok(see(s))
  delete s.grid
  assert.equal(see(s),'')
})

test('Sight depends on chosen gaze, face orientation, range, light, vision, sleep and lids',()=>{
  const s=pair(), p=s.people.Leo, q=s.people.Nia
  p.yaw=Math.PI;assert.equal(see(s),'')
  p.yaw=Math.PI/2;p.face={gaze:{yaw:0,pitch:0}}
  assert.ok(see(s))
  p.yaw=0;p.face={head:{turn:55}};assert.equal(see(s),'')
  p.face=null
  q.yaw=0;assert.equal(see(s),'')
  q.yaw=Math.PI;q.face.head.turn=72;assert.equal(see(s),'')
  q.face.head.turn=0;q.z=-5;assert.equal(see(s),'','the big board blocks the view')
  p.x=q.x=2.75
  q.z=-8.1;assert.equal(see(s),'')
  q.z=-5;assert.ok(see(s))
  s.sky.light=0;assert.equal(see(s),'')
  q.z=-1.5;s.sky.light=12
  p.asleep=true;assert.equal(see(s),'')
  p.asleep=false;p.face={lids:1};assert.equal(see(s),'')
  p.face={v:{eyeBlinkLeft:1,eyeBlinkRight:1}};assert.equal(see(s),'')
  p.face.v.eyeBlinkLeft=0;assert.ok(see(s))
  s.minds.Leo.vision=false;assert.equal(see(s),'')
})
