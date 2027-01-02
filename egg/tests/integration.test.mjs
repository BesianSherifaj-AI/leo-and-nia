import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from '../web/vendor/three.module.min.js'
import {bodyPose,bodyOf,residentSize} from '../web/bodies.js'
import {createWorld,enqueue,tick,snapPose} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {createSpeech} from '../web/speech.js'
import {between} from '../web/remote.js'
import {createMotion} from '../web/motion.js'
import {selfText,start,step} from '../web/express.js'
import {movementRig} from './lab/movement-rig.mjs'

test('voice preparation counts unpaused seconds at high world speed',()=>{
  const s=createWorld()
  const life=createLife(s,{ready:()=>false,demo:()=>false,engaged:()=>false,changed(){},speak:()=>new Promise(()=>{})})
  s.settings.speed=10
  life.tell('Leo','Waiting for sound.')
  s.time+=10;life.step(1)
  assert.ok(!s.caption)
  life.step(0)
  assert.ok(!s.caption)
  s.time+=50;life.step(5)
  assert.equal(s.caption.text,'Waiting for sound.')
})

test('worker shares the clip clock with eyes and viewers across speed changes and stalls',async()=>{
  const s=createWorld(),calls=[],timeline={seconds:2,words:[[0,0,5]],shapes:[[0,21],[.5,1]]}
  const speech=createSpeech(s,async(path,data)=>{calls.push([path,data]);return {ok:true,timeline}})
  const life=createLife(s,{ready:()=>false,demo:()=>false,engaged:()=>false,changed(){},speak:speech.speak})
  s.settings.speed=2
  life.tell('Leo','Hello')
  assert.ok(!s.caption)
  await new Promise(resolve=>setImmediate(resolve))
  life.step()
  assert.equal(calls.length,1)
  assert.equal(s.caption.key,calls[0][1].id)
  assert.equal(speech.mouth('Leo').shapes.viseme_PP,1)
  assert.equal(speech.mouth('Nia'),null)
  const first=speech.caption()
  speech.step(.2);s.time+=.4
  s.settings.speed=.5
  speech.step(.6,.25);s.time+=.125
  assert.ok(Math.abs((s.caption.until-s.time)/.5-1.4)<1e-7)
  assert.equal(speech.mouth('Leo').shapes.viseme_aa,.38)
  Object.assign(s.caption,{timeline,express:['private']})
  const second=speech.caption()
  assert.ok(!('timeline' in second)&&!('express' in second))
  const sample=c=>({time:c.elapsed,caption:c})
  assert.equal(between(sample(first),sample(second),.25).caption.elapsed,.2)
  const next={...second,id:second.id+1,who:'Nia',elapsed:.01}
  assert.deepEqual(between(sample(second),sample(next),.5).caption,next)
  speech.reset()
  assert.equal(speech.mouth('Leo'),null)
})

test('late, failed and disabled voices never publish a stale clip key',async()=>{
  const s=createWorld(),calls=[]
  s.settings={voice:true}
  const speech=createSpeech(s,(path,data)=>new Promise(resolve=>calls.push({data,resolve})))
  for(const late of [true,false]){
    const tone=[{volume:45},{at:2,ms:260}],row={who:'Nia',text:'Two words',id:4}
    s.lines2=[row]
    const ready=speech.speak(row,tone),call=calls.at(-1)
    assert.deepEqual(call.data.tone,tone)
    if(late)s.lines2.shift()
    call.resolve(late?{ok:true,timeline:{seconds:1}}:{ok:false,timeline:null})
    if(late)await ready
    else await assert.rejects(ready,Error)
    assert.equal(row.key,undefined)
  }
  s.settings.voice=false
  assert.equal(speech.speak({who:'Leo'}),undefined)
  assert.equal(calls.length,2)
})

test('a host does not accept by timeout, and the shared clap only sounds once',()=>{
  for(const other of ['You','Nia']){
    const s=createWorld()
    for(const [n,d] of [['Leo',-1],[other,1]]){
      Object.assign(s.people[n],{x:.42*d,yaw:-d*Math.PI/2,z:0})
      snapPose(s,n)
      if(n!=='You')enqueue(s,n,[{op:'greet',kind:'high five',to:d===1?'Leo':other,seconds:3}])
    }
    for(let i=0;i<18;i++)tick(s,.25)
    assert.equal(s.minds.Leo.result.ok,other!=='You')
    assert.equal(s.grid.shots.filter(q=>q.kind==='clap').length,other==='You'?0:1)
  }
})

test('two-handed loads block both gestures, release does not drop the object',()=>{
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,{held:'cube',brace:'left'})
  snapPose(s,'Leo')
  const grip={at:[.2,.1,.3],fingers:[0,0,0,0,0]}
  start(s,'Leo',[{at:'start',moves:[],left:[grip],right:[grip]}])
  step(s,.3);tick(s,.05)
  for(const side of ['left','right'])assert.ok(selfText(s,'Leo').includes(side+' hand gesture blocked, holding cube'))
  start(s,'Leo',['release']);step(s,.3)
  assert.equal(p.gesture.left,null);assert.equal(p.gesture.right,null)
  assert.equal(p.held,'cube');assert.equal(p.brace,'left')
})

test('cast overrides and automatic body selection agree',()=>{
  assert.equal(bodyOf('Leo',{style:'long'}),'leo')
  assert.equal(bodyOf('Nia',{body:'man'}),'leo')
  assert.equal(bodyOf('New',{style:'bob'}),'nia')
})

test('host transfers and teleports rebase both hands without a phantom grip',()=>{
  const s=createWorld(),host=god(s,{}),p=s.people.Leo
  host.give('Leo','cube')
  assert.equal(p.brace,'left')
  assert.ok(p.motor.left.busy&&p.motor.right.busy)
  host.teleport('Leo',{x:-2,z:2})
  assert.ok(Math.hypot(p.feet.left.x-p.x,p.feet.left.z-p.z)<.2)
  host.item('cube','home')
  assert.ok(!p.held&&!p.brace&&!p.motor.left.busy)
  host.give('Leo','cube');host.give('Nia','cube')
  assert.ok(!p.held&&!p.brace&&!p.motor.left.busy)
  host.give('Nia','apple')
  assert.ok(!s.people.Nia.brace&&!s.people.Nia.motor.left.busy)
})

for(const n of ['Leo','Nia'])test(n+' at the size limits keeps the bench, feet and cube in contact',async()=>{
  for(const slider of [.7,1.2])for(const sit of [false,true]){
    const s=createWorld(),p=s.people[n],body=await movementRig(n)
    body.model.userData.fit={studio:true}
    const motion=createMotion(body)
    for(const name in s.people)if(n!==name)s.people[name].away=true
    s.cast[n].look.size=slider
    const size=residentSize(body.who,s.cast[n].look,slider)
    assert.ok(Math.abs(size*(n==='Leo'?1.8:1.68)-(slider<1?1.55:1.95))<1e-12)
    body.root.scale.setScalar(size)
    Object.assign(p,sit?{x:-3,z:-.835,yaw:Math.PI}:{x:0,z:0,yaw:0})
    snapPose(s,n)
    if(!sit)Object.assign(s.items.cube,{x:0,y:.26,z:-.54})
    enqueue(s,n,sit?[{op:'sit',target:'bench'}]:[{op:'take',target:'cube'},{op:'walk',amount:1.5}])
    const dt=1/60
    for(let i=0;i<160;i++){
      tick(s,dt)
      const q=bodyPose(p,size)
      motion.update(q,{dt,alive:true});body.root.updateMatrixWorld(true)
      for(const [side,suffix,key] of [['left','_l','left'],['right','_r','hand']]){
        const at=(name,bone)=>new Vector3().fromArray(body.marks[name+suffix]).applyMatrix4(body.bones[bone+suffix].matrixWorld)
        const sole=at('sole','foot').distanceTo(p.feet[side]),palm=at('palm','hand').distanceTo(q[key])
        const frame=n+' at '+size.toFixed(4)+' '+(sit?'bench':'cube')+', frame '+i+', '+side
        assert.ok(sole<.01,frame+' sole drift '+(sole*100).toFixed(2)+' cm')
        assert.ok(palm<.015,frame+' palm miss '+(palm*100).toFixed(2)+' cm')
        if(p.held)assert.deepEqual(q[key],p[key])
      }
    }
    if(sit){
      const hip=body.bones.pelvis.getWorldPosition(new Vector3())
      assert.ok(Math.abs(hip.y-.1*size-p.seatContact.y)<.01)
      assert.equal(p.feet.left.support,size<1?0:1)
    }else assert.equal(p.held,'cube')
  }
})
