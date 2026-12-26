import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,reset} from '../web/engine.js'
import {resolve,follow} from '../web/cues.js'
import {start,step,selfText,seenText,gazePoint,gazeAngles,faceMemory} from '../web/express.js'

const clone=s=>JSON.parse(JSON.stringify(s))
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
const cue=(values={},extra={})=>({at:'start',seconds:0,moves:Object.entries(values).map(([part,amount])=>({part,amount})),...extra})
function show(s,n,...choices){start(s,n,resolve(s,n,choices).cues)}
function pair(){
  const s=createWorld()
  Object.assign(s.people.Leo,{x:0,z:0,yaw:0,pitch:0})
  Object.assign(s.people.Nia,{x:0,z:-1.5,yaw:Math.PI,pitch:0})
  s.sky.hour=12
  return s
}

test('private targets survive a JSON save and environment reset, without visiting the other mind',()=>{
  let s=pair()
  const name='my raised-eyebrow look'
  show(s,'Leo',cue({'left brow up':.78,'right eye corner tightened':.36,'lower lids up':.25,tilt:-8,blush:.7,blink:0},
    {look:[{at:'Nia'}],save:name}))
  step(s,.3)
  const clip=s.minds.Leo.faces[0]
  assert.deepEqual(clip,{name,by:'Leo',keys:[{t:0,values:{browOuterUpLeft:.78,eyeCornerRight:.36,
    lowerLidLeft:.25,lowerLidRight:.25,tilt:-8,blush:.7}}]})
  assert.ok(!JSON.stringify(s.people).includes(name))
  assert.ok(!selfText(s,'Leo',false).includes(name))
  assert.ok(!faceMemory(s,'Nia').includes(name))
  assert.ok(!seenText(s,'Nia','Leo').includes(name))
  show(s,'Nia',cue({},{use:name,by:'leo'}));step(s,.3)
  assert.deepEqual(s.people.Nia.face.v,{})
  assert.match(selfText(s,'Nia'),/No available face/)
  s=clone(s)
  reset(s,'Environment')
  show(s,'Leo',cue({},{use:name,strength:.5}))
  step(s,.4)
  near(s.people.Leo.face.v.browOuterUpLeft,.39)
  near(s.people.Leo.face.head.tilt,-4)
  assert.equal(s.people.Leo.face.gaze,null)
  assert.equal(s.people.Leo.face.blink,true)
  reset(s,'Minds')
  assert.equal(faceMemory(s,'Leo'),'')
})

test('sharing copies authored keys once, later private edits and speech never change the shared clip',()=>{
  const s=pair(),name='familiar'
  show(s,'Leo',cue({'mouth corners up':.7},{save:name,share:name}))
  step(s,.2)
  assert.match(faceMemory(s,'Nia'),/familiar from Leo/)
  show(s,'Leo',cue({'mouth corners up':.18},{save:name}));step(s,.2)
  near(s.minds.Leo.faces[0].keys[0].values.mouthSmileLeft,.18)
  near(s.minds.Leo.sharedFaces[0].keys[0].values.mouthSmileLeft,.7)
  show(s,'Nia',cue({'right brow up':.3}));step(s,.2)
  show(s,'Nia',cue({},{use:name,by:'leo',seconds:.7}))
  step(s,.2)
  near(s.people.Nia.face.v.mouthSmileRight,.7)
  near(s.people.Nia.face.v.browOuterUpRight,0)
  step(s,.8)
  near(s.people.Nia.face.v.browOuterUpRight,.3)
  near(s.people.Nia.face.v.mouthSmileRight,0)
  assert.equal(s.minds.Nia.faces,undefined)
  s.minds.Mia={sharedFaces:[{name,by:'Mia',keys:[{t:0,values:{jawOpen:.9}}]}]}
  show(s,'Nia',cue({},{use:name}));step(s,.5)
  assert.match(faceMemory(s,'Nia'),/Specify the author/)
  assert.ok(!s.people.Nia.face.v.jawOpen)
})

test('recording remembers timed boundaries between ticks, including restoration and a save in mid-take',()=>{
  let s=pair()
  show(s,'Leo',cue({'left brow up':.5},{record:'two beats'}),
    cue({'jaw open':.6},{after:.25,seconds:.5}),cue({'left brow up':.2},{after:.4,seconds:.15}),
    cue({},{end:true,after:1}))
  step(s,.51)
  s=clone(s);step(s,.6)
  const take=s.minds.Leo.faces[0]
  assert.deepEqual(take.keys.map(k=>k.t),[0,.25,.4,.55,.75,1])
  assert.deepEqual(take.keys.at(-1).values,{})
  near(take.keys[3].values.browOuterUpLeft,.5)
  near(take.keys[4].values.jawOpen,0)
  show(s,'Leo',cue({relax:0}));step(s,.3)
  show(s,'Leo',cue({},{use:take.name}))
  step(s,.2);near(s.people.Leo.face.v.browOuterUpLeft,.5)
  step(s,.25);near(s.people.Leo.face.v.jawOpen,.6)
  step(s,1);near(s.people.Leo.face.v.jawOpen,0)
  assert.equal(s.expressions.Leo,undefined)
})

test('a slow recorded change keeps its own clock, final hold and simultaneous faster movement',()=>{
  const s=pair(),name='slow brow'
  show(s,'Leo',cue({},{record:name}),
    cue({'left brow up':.8},{after:1,ease:2}),
    cue({'jaw open':.4},{after:1,ease:.4}),
    cue({},{end:true,after:4}),cue({},{share:name,after:4}))
  step(s,4.1)
  const clip=s.minds.Leo.sharedFaces[0]
  assert.deepEqual(clip.keys.map(k=>k.t),[0,1,1,4])
  const p=s.people.Nia
  show(s,'Nia',cue({},{use:name,natural:true,seconds:2.2}))
  step(s,.9);near(p.face.v.browOuterUpLeft||0,0)
  step(s,.6);near(p.face.v.browOuterUpLeft,.125);near(p.face.v.jawOpen,.4)
  step(s,2);near(p.face.v.browOuterUpLeft,.8)
  step(s,2.6);near(p.face.v.browOuterUpLeft,0);near(p.face.v.jawOpen,0)
  show(s,'Nia',cue({},{use:name,seconds:2}))
  step(s,.75);near(p.face.v.browOuterUpLeft,.125);near(p.face.v.jawOpen,.4)
})

test('a unilateral inner brow release can interrupt and then resume a bilateral hold',()=>{
  const s=pair(),p=s.people.Leo
  show(s,'Leo',cue({'inner brows up':.8}));step(s,.2)
  show(s,'Leo',cue({'left inner brow up':0},{seconds:.5}));step(s,.2)
  near(p.face.v.browInnerUpLeft,0);near(p.face.v.browInnerUpRight,.8)
  step(s,.5)
  near(p.face.v.browInnerUpLeft,.8);near(p.face.v.browInnerUpRight,.8)
})

test('crossfade preserves the underlying expression, the blink override and an active hand',()=>{
  const s=pair(),p=s.people.Leo
  const hand={at:[.22,.14,.38],palm:'in',fingers:[.1,.1,.2,.3,.4],spread:.2}
  show(s,'Leo',cue({'mouth corners down':.9,blink:0},{right:[hand]}));step(s,.2)
  show(s,'Leo',cue({'mouth corners up':.8},{seconds:4,ease:2,replace:true}))
  step(s,.5);near(p.face.v.mouthSmileLeft,.125)
  step(s,.5);near(p.face.v.mouthSmileLeft,.4);near(p.face.v.mouthFrownRight,.45)
  step(s,1.5);near(p.face.v.mouthFrownRight,0);near(p.face.v.mouthSmileLeft,.8)
  assert.deepEqual(p.gesture.right,hand);assert.equal(p.face.blink,false)
  step(s,2.5);near(p.face.v.mouthFrownLeft,.45)
  step(s,1.1);near(p.face.v.mouthFrownLeft,.9);near(p.face.v.mouthSmileRight,0)
})

test('a laugh moves the thorax in short expiratory pulses only when chosen and breathing',()=>{
  const s=pair(),p=s.people.Leo
  p.joints.torsoPitch=3
  show(s,'Leo',cue({laugh:1},{seconds:1.6}))
  let peaks=0,high=false,min=3
  for(let i=0;i<90;i++){
    step(s,1/60);follow(s,1/60)
    const pulse=p.face.pulse||0
    if(pulse>.48&&!high)peaks++
    high=pulse>.48
    min=Math.min(min,p.joints.torsoPitch)
  }
  assert.ok(peaks>=4&&peaks<=6,peaks)
  assert.ok(min<1.2)
  step(s,.4);near(p.joints.torsoPitch,3)
  assert.equal(s.expressions.Leo,undefined)
  show(s,'Leo',cue({breath:0,laugh:.8}));step(s,.4)
  near(p.joints.torsoPitch,3);assert.equal(p.face.pulse||0,0)
  show(s,'Leo',cue({breath:1}));step(s,.1);step(s,.08)
  p.joints.torsoPitch=13
  show(s,'Leo',cue({relax:0}));step(s,.5)
  near(p.joints.torsoPitch,13)
})

test('partner features stay distinct under follow and a timed override, including after a save',()=>{
  const s=pair(),p=s.people.Leo
  show(s,'Leo',cue({steady:1,focus:.7},{look:[{at:'nia'}],feature:'eyes'}))
  step(s,.2);follow(s,.2)
  const eyes=gazePoint(p),pitch=gazeAngles(p).pitch
  show(s,'Leo',cue({},{look:[{at:'nia'}],feature:'mouth',seconds:.8}))
  step(s,.1);follow(s,.1)
  assert.ok(gazePoint(p).y<eyes.y-.065)
  assert.ok(gazeAngles(p).pitch<pitch-.04)
  assert.equal(p.face.focus,.7)
  const copy=clone(s)
  copy.people.Nia.x=.35
  for(let i=0;i<10;i++){step(copy,.01);follow(copy,.01)}
  near(gazePoint(copy.people.Leo).x,.35)
  near(gazePoint(copy.people.Leo).y,gazePoint(p).y)
  step(copy,.7);follow(copy,.7)
  near(gazePoint(copy.people.Leo).y,eyes.y)
  assert.equal(copy.people.Leo.face.steady,true)
  show(copy,'Leo',cue({relax:0}));step(copy,.3)
  assert.equal(copy.people.Leo.face.focus,null)
  assert.equal(copy.people.Leo.face.steady,false)
})
