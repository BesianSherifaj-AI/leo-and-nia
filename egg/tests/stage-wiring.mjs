import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,createStage,enqueue,moveInfo,reviewMove} from '../web/engine.js'
import {createStageRoom} from '../web/stageroom.js'
import {compile,scene} from '../web/agent.js'
import {stageRing} from '../web/places.js'
import {god} from '../web/god.js'
import {createEyeMemory,motionSettings} from '../web/eye-memory.js'

test('host motion settings survive reload and respect the vision switch',async()=>{
  const s=createWorld(),opts={mode:'list',tiles:9,width:320,cadence:'change',marks:'arrows'}
  s.settings={}
  god(s,{}).set('motion',opts)
  const saved=upgrade(JSON.parse(JSON.stringify(s))),host=god(saved,{})
  assert.deepEqual(motionSettings(saved),opts)
  const image='data:image/jpeg;base64,AQ==',name='Nia'
  const eyes=createEyeMemory(saved,()=>image,{stitch:async rows=>({image,frames:rows.length})})
  assert.deepEqual(await eyes.view(name),{})
  host.set('motion',{...opts,mode:'both'})
  eyes.keep(name,image)
  saved.time+=1
  assert.deepEqual(await eyes.view(name),{image,frames:2})
  saved.minds[name].vision=false
  assert.deepEqual(await eyes.view(name),{})
  assert.equal(eyes.stats().frames,0)
})

test('a stage drag uses the shared solver and releases just that goal on disconnect',()=>{
  const s=createWorld(),room=createStageRoom(s,{}),limbs=createStage(s)
  room.command('bring',{who:'Nia'})
  limbs.hold('Nia','left',s.people.Nia.left)
  room.command('pull',{who:'Nia',part:'rightHand',x:0,y:.25,z:.1})
  room.advance(.3)
  assert.ok(limbs.inspect('Nia','right').active)
  assert.ok(limbs.inspect('Nia','right').error<.015)
  assert.ok(!JSON.stringify(s.people.Nia).includes('"goals"'))
  room.disconnect()
  assert.equal(limbs.inspect('Nia','right').active,false)
  assert.equal(limbs.inspect('Nia','left').active,true)
  limbs.release('Nia')
  assert.equal(limbs.inspect('Nia','left').active,false)
})

test('sync follows the stage pulse until a tune takes over, without guessing its tempo',()=>{
  const s=createWorld(),room=createStageRoom(s,{}),name='Leo'
  room.command('set',{active:true,beat:true,bpm:120})
  assert.deepEqual(moveInfo(s,name).beat,{at:0,bpm:120})
  enqueue(s,name,[{op:'move',name:'Reach',keys:[{t:1,values:{leftElbow:20}}],sync:true}])
  room.advance(1.3)
  const {report}=reviewMove(s,name)
  assert.equal(report.bpm,120)
  assert.ok(Math.abs(report.start*2-Math.round(report.start*2))<.001)
  s.tune={at:s.time,over:false}
  assert.deepEqual(moveInfo(s,name).beat,{at:s.time,bpm:null})
  enqueue(s,name,[{op:'move',cmd:'play',sync:true}])
  room.advance(.1)
  assert.match(s.minds[name].result.result,/No measured tempo/)
  s.tune.over=true
  room.command('set',{active:false})
  assert.equal(moveInfo(s,name).beat,null)
})

test('a resident can walk to the same performance circle that the host controls',()=>{
  const s=createWorld(),name='Leo',room=createStageRoom(s,{})
  assert.ok(scene(s,name,{targets:[]}).places.includes('stage'))
  const job=compile(s,name,{do:'go',to:'stage'})
  enqueue(s,name,job.ops)
  for(let i=0;i<300;i++)room.advance(.05)
  const p=s.people[name]
  assert.ok(Math.hypot(p.x-stageRing.x,p.z-stageRing.z)<stageRing.radius)
  assert.ok(s.minds[name].result.ok)
  assert.equal(s.minds[name].result.op,'go')
})
