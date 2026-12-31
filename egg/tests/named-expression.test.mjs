import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {compile,pose} from '../web/agent.js'
import {resolve} from '../web/cues.js'
import {createLife} from '../web/life.js'
import {start,step,expressionState} from '../web/express.js'

const dt=1/60
function advance(s,seconds){
  for(let i=0;i<Math.round(seconds/dt);i++){step(s,dt);tick(s,dt)}
}
function express(s,fields){
  const decision=compile(s,'Leo',{do:'express',...fields}).expression
  const r=resolve(s,'Leo',decision.express)
  start(s,'Leo',r.cues)
  return decision.expressionErrors
}

test('six chosen expressions drive real channels, compose with raw pulls, and settle to rest',()=>{
  const s=createWorld(),p=s.people.Leo
  advance(s,.8)
  assert.match(expressionState(p),/^your face: at rest;/)
  express(s,{moves:[{part:'smile',amount:.4},{part:'left mouth corner up',amount:.3}],seconds:.6})
  advance(s,.24)
  assert.equal(p.face.v.mouthSmileLeft,.3)
  assert.equal(p.face.v.mouthSmileRight,.26)
  assert.match(expressionState(p),/^your face: slight smile;/)
  advance(s,1.4)
  assert.match(expressionState(p),/^your face: at rest;/)
  for(const [part,channel] of [['frown','mouthFrownLeft'],['surprise','jawOpen'],
    ['doubt','browOuterUpRight'],['wink','eyeBlinkRight'],['pout','mouthPucker']]){
    express(s,{moves:[{part}]})
    advance(s,.25)
    assert.ok(p.face.pulls[channel]>.21,part)
    if(part==='wink')assert.equal(p.face.pulls.eyeBlinkLeft||0,0)
    advance(s,2.1)
    assert.ok(Math.abs(p.face.pulls[channel]||0)<.01,part+': '+p.face.pulls[channel])
  }
  assert.equal(p.face.blink,true)
  assert.equal(p.face.breath,true)
})

test('held finger shapes follow the posed arm, raw curls remain independent, and release is per hand',()=>{
  const s=createWorld(),p=s.people.Leo
  express(s,{right:'fist',left:'peace',seconds:0})
  advance(s,1)
  assert.match(expressionState(p),/right hand: fist; left hand: peace$/)
  const before={...p.hand}
  enqueue(s,'Leo',[{op:'body',frames:pose({right_arm:'up',tenths:16}),hold:true}])
  advance(s,1)
  assert.ok(Math.hypot(p.hand.x-before.x,p.hand.y-before.y,p.hand.z-before.z)>.18)
  assert.match(expressionState(p),/right hand: fist; left hand: peace$/)
  express(s,{left:{fingers:[.13,.81,.25,.64,.37],spread:.72},seconds:0})
  advance(s,1)
  Object.values(p.motor.left.curl).forEach((v,i)=>assert.ok(Math.abs(v-[.13,.81,.25,.64,.37][i])<.002))
  assert.ok(Math.abs(p.motor.left.spread-.72)<.002)
  express(s,{right:'release'})
  advance(s,2.1)
  assert.doesNotMatch(expressionState(p),/right hand: fist/)
  assert.match(expressionState(p),/left hand: curls /)
})

test('named hand shapes and counts set five measured curls and explicit body fingers take precedence',()=>{
  const s=createWorld(),p=s.people.Leo
  const shapes=[['point',[false,true,false,false,false]],['count 1',[false,true,false,false,false]],
    ['peace',[false,true,true,false,false]],['count 2',[false,true,true,false,false]],
    ['count 3',[false,true,true,true,false]],['count 4',[false,true,true,true,true]],
    ['count 5',[true,true,true,true,true]],['open hand',[true,true,true,true,true]],
    ['thumbs up',[true,false,false,false,false]],['pinch',[false,false,true,true,true]]]
  for(const [shape,want] of shapes){
    express(s,{right:shape,seconds:0});advance(s,.72)
    assert.deepEqual(Object.values(p.motor.right.curl).map(v=>v<.2),want,shape)
  }
  express(s,{right:'fist',seconds:0})
  enqueue(s,'Leo',[{op:'body',frames:pose({right_arm:'forward',fingers:'point',tenths:18}),host:true,hold:true}])
  advance(s,1.15)
  assert.ok(p.motor.right.curl.index<.3)
  advance(s,2.5)
  assert.equal(p.action,null)
  assert.equal(p.armsHeld.right.goal.rightMiddle,90)
  assert.ok(p.motor.right.curl.index<.3)
  express(s,{right:'peace',seconds:0});advance(s,.72)
  assert.ok(p.motor.right.curl.middle>.85)
  createLife(s,{ready:()=>false,demo:()=>false,changed(){}}).act('Leo',[{do:'express',right:'open'}])
  advance(s,.72)
  assert.match(expressionState(p),/right hand: open/)
})

test('chosen gaze follows a real person, numeric gaze stays available, and release clears a hold',()=>{
  const s=createWorld(),p=s.people.Leo
  express(s,{look:{at:'Nia'},seconds:0})
  assert.equal(p.face.gaze.of,'Nia')
  express(s,{look:'release'})
  advance(s,2.2)
  assert.equal(p.face.gaze,null)
  express(s,{look:{turn:.2,pitch:-.3}})
  assert.ok(Math.abs(p.face.gaze.yaw-p.yaw-.2)<1e-6)
  assert.equal(p.face.gaze.pitch,-.3)
})

test('raw hand position and palm remain usable with a named curl',()=>{
  const s=createWorld(),p=s.people.Leo
  advance(s,.7)
  const before={...p.hand}
  express(s,{right:{shape:'fist',at:[.25,.12,.38],palm:'up'},seconds:0})
  advance(s,1.1)
  assert.ok(p.hand.y-before.y>.2)
  assert.ok(p.motor.right.normal.y>.85)
  assert.match(expressionState(p),/right hand: fist/)
})

test('a timed owner expression starts when due and ends at rest',()=>{
  const s=createWorld(),p=s.people.Leo
  const life=createLife(s,{ready:()=>false,model:()=>({isolated:true,ready:false}),demo:()=>false,changed(){}})
  assert.equal(life.act('Leo',[{do:'express',moves:[{part:'frown'}],right:'fist',seconds:.7,timing:{in:1}}]),true)
  advance(s,.6)
  assert.match(expressionState(p),/^your face: at rest; right hand: relaxed;/)
  advance(s,.7)
  assert.ok(p.face.pulls.mouthFrownLeft>.5)
  assert.ok(p.motor.right.curl.index>.82)
  advance(s,2)
  assert.match(expressionState(p),/^your face: at rest; right hand: relaxed;/)
  assert.equal(life.act('Leo',[{do:'express',right:'open'}]),true)
  advance(s,.7)
  assert.match(expressionState(p),/right hand: open/)
})

test('the chosen beckon curls and opens the index twice and stops on the owner stop command',()=>{
  const s=createWorld(),p=s.people.Leo
  const life=createLife(s,{ready:()=>false,demo:()=>false,changed(){}})
  express(s,{right:'beckon',seconds:1.6})
  const phases=[]
  for(const wait of [.35,.44,.38,.39]){
    advance(s,wait);phases.push(p.motor.right.curl.index)
  }
  assert.ok(phases[0]<.12&&phases[1]>.65&&phases[2]<.18&&phases[3]>.62,phases.join(', '))
  advance(s,.8)
  assert.equal(p.gesture.right,null)
  express(s,{right:'beckon'})
  advance(s,.3)
  life.stop('Leo')
  advance(s,.7)
  assert.equal(p.gesture.right,null)
  assert.ok(!s.expressions?.Leo?.pending.length)
  assert.deepEqual(pose({right_arm:'wave'}).map(p=>p.joints.rightElbow),[78,22,78,22])
})

test('unknown part and target plus an occupied hand report privately through the life turn',async()=>{
  const s=createWorld()
  s.settings={auto:false,manner:'ask',wishes:'always'}
  const life=createLife(s,{brain:async()=>({mode:'pass'}),ready:()=>true,demo:()=>false,
    random:()=>.4,engaged:()=>false,changed(){}})
  const p=s.people.Leo
  p.held='ball'
  life.order('Leo',{text:'Use your face and hands',steps:[{do:'express',moves:[{part:'right_hand'},{part:'wink'}],
    look:{at:'xyzqzqzq'},right:'fist',left:'wave'}],fin:true,secret:true})
  for(let i=0;i<150&&!life.facts('Leo').expressionResult;i++){
    advance(s,dt);life.step();await null;await null
  }
  const f=life.facts('Leo'),result=f.expressionResult
  assert.match(result,/^no such part: right_hand; parts are smile, frown, surprise/)
  assert.match(result,/no such hand shape: wave; shapes are fist, point, open/)
  assert.match(result,/no such look target: xyzqzqzq/)
  assert.match(result,/right hand: holding an item; gesture skipped$/)
  assert.match(f.expressionState,/right hand: holding ball/)
  assert.match(f.expressionChoices,/Wave: body right_arm or left_arm "wave"\./)
  assert.equal(life.facts('Nia').expressionResult,undefined)
  assert.equal(p.gesture.right,null)
  assert.equal(p.gesture.left,null)
  assert.equal(p.face.gaze,null)
  advance(s,.2)
  assert.ok(p.face.pulls.eyeBlinkRight>.5)
  assert.doesNotMatch(JSON.stringify(s),/no such part: right_hand/)
})
