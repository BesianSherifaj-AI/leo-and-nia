import test from 'node:test'
import assert from 'node:assert/strict'
import {createFaceMuscles,faceMuscles,balance} from '../web/facemuscle.js'
import {createFace} from '../web/face.js'
import {createWorld,body} from '../web/engine.js'
import {start,step,seenText} from '../web/express.js'

const drive=(bank,n)=>{for(let i=0;i<n;i++)bank.update(1/100);return bank.shapes}
test('every muscle has an isolated left/right drive, bounded load and full release',()=>{
  for(const [name,m] of Object.entries(faceMuscles)){
    const a=createFaceMuscles()
    assert.ok(a.set(m.plain,'left',.8))
    assert.ok(a.set(name,'right',0))
    const w=drive(a,65)
    assert.ok(Object.values(w).some(x=>x>.1),name)
    assert.ok(Object.keys(w).every(k=>!k.endsWith('Right')),name)
    assert.ok(Object.values(w).every(x=>x>=0&&x<=1),name)
    a.relax()
    assert.ok(Object.values(drive(a,150)).every(x=>x<.001),name)
    assert.equal(a.set(name,'left',NaN),false)
    assert.equal(a.set(name,'not a side',1),false)
  }
})
test('brow leads cheek, sides stagger, load overshoots then fatigues, pause and release are continuous',()=>{
  const a=createFaceMuscles('Nia')
  a.set('frontalis outer','both',.76);a.set('zygomaticus major','both',.76)
  const w=drive(a,3)
  assert.ok(w.browOuterUpLeft>0&&!w.mouthSmileLeft)
  assert.notEqual(w.browOuterUpLeft,w.browOuterUpRight)
  let peak=0
  for(let i=0;i<50;i++)peak=Math.max(peak,drive(a,1).mouthSmileLeft||0)
  assert.ok(peak>.765&&peak<.84)
  const frozen={...w}
  a.update(0)
  assert.deepEqual(w,frozen)
  assert.ok(drive(a,1600).mouthSmileLeft<.74)
  a.relax()
  assert.ok(drive(a,1).mouthSmileLeft>.65)
  assert.ok((drive(a,100).mouthSmileLeft||0)<.001)
})
test('opposition and seals constrain simultaneous drives without delaying speech',()=>{
  const a=createFaceMuscles()
  for(const k in faceMuscles)a.set(k,'both',1)
  const v=drive(a,70)
  assert.ok(v.mouthSmileLeft<.02&&v.mouthFrownLeft<.02)
  assert.ok(v.eyeWideLeft<.2&&v.tongueOut<.03)
  const weights={},face=createFace({bones:{},shape:(k,x)=>weights[k]=x})
  const p={face:{pulls:{...v,jawOpen:1,mouthSmileLeft:.5,tongueOut:.5}}}
  for(const sample of [{viseme_aa:.53},{viseme_PP:1},{viseme_E:.43}]){
    face.update(p,{dt:.04,alive:true,mouth:{shapes:sample}})
    const k=Object.keys(sample)[0]
    assert.equal(weights[k],sample[k])
    if(sample.viseme_PP)assert.ok(!weights.jawOpen&&!weights.tongueOut&&!weights.mouthUpperUpLeft)
    assert.equal(weights.mouthSmileLeft,.5)
  }
  const clamped=balance({jawOpen:1,jawClenchLeft:1,tongueOut:1})
  assert.equal(clamped.jawOpen,0);assert.equal(clamped.tongueOut,0)
  const slide=balance({jawForward:1,jawLeft:1})
  assert.ok(slide.jawOpen>.05&&slide.jawForward+slide.jawLeft<=1)
  assert.equal(balance({jawClenchLeft:1,jawRight:1}).jawRight,0)
})
test('worker and observers share the solved movement, never infer intent or disclose names',()=>{
  const s=createWorld()
  s.people={Leo:body(0,0,0),Nia:body(0,-1.5,Math.PI)}
  s.people.Leo.pitch=s.people.Nia.pitch=0
  s.sky={hour:12}
  const cue=(part,amount=1)=>({at:'start',seconds:0,moves:[{part,amount}]})
  const see=()=>seenText(s,'Leo','Nia')
  const run=()=>{for(let i=0;i<42;i++)step(s,1/60)}
  start(s,'Nia',[cue('zygomaticus major',.62)])
  run()
  assert.match(see(),/mouth corners up/)
  assert.doesNotMatch(see(),/eye corners tightened/)
  start(s,'Nia',[cue('orbicularis oculi ring',.74),{...cue('left masseter',.7),save:'private'}])
  run()
  assert.match(see(),/eye corners tightened/)
  assert.match(see(),/left jaw clenched/)
  assert.doesNotMatch(see(),/genuine|polite|forced|private|happy/)
  assert.equal(s.minds.Nia.faces[0].keys[0].values.m_masseterLeft,.7)
  const copy=JSON.parse(JSON.stringify(s))
  step(copy,1/60)
  assert.ok(copy.people.Nia.face.pulls.jawClenchLeft>.65)
  start(copy,'Nia',[cue('relax')]);step(copy,1)
  start(copy,'Nia',[{at:'start',seconds:0,moves:[],use:'private'}]);step(copy,.5)
  assert.ok(copy.people.Nia.face.pulls.jawClenchLeft>.65)
  assert.ok(!copy.people.Nia.face.pulls.jawClenchRight)
})
