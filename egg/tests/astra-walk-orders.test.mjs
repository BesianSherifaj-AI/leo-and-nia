import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {createStageRoom} from '../web/stageroom.js'

const dt=1/60
function setup(){
  const s=createWorld(),p=s.people.Leo,calls=[]
  s.people.You.away=true
  Object.assign(p,{x:0,z:16,yaw:Math.PI})
  Object.assign(s.settings,{manner:'order',auto:false,voice:false})
  // Leave every decision pending. No resident has chosen an action yet.
  const life=createLife(s,{model:()=>({isolated:true,ready:true,sees:false,room:48000}),
    ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},
    brain(kind,context){calls.push([kind,context.name]);return new Promise(()=>{})}})
  return {s,p,life,host:god(s,life),calls}
}

test('F3 the resident Stop command also stops a walk started on Stage',()=>{
  const {s,p,life}=setup()
  const stage=createStageRoom(s,life)
  // Check Stop on the ordinary motor with a second walk queued.
  enqueue(s,'Leo',[{op:'walk',amount:2},{op:'walk',amount:2}])
  stage.advance(.4)
  assert.ok(p.z>16&&p.queue.length===1)
  life.stop('Leo',30)
  const stopped=p.z
  stage.advance(.5)
  assert.equal(p.z,stopped)
  assert.ok(!p.action&&!p.queue.length)
  stage.command('bring',{who:'Leo'})
  stage.command('move',{who:'Leo',steps:[{op:'walk',amount:2}]})
  const start=p.z
  stage.advance(.4)
  assert.ok(p.z>start&&stage.public().people.Leo.move)
  // The resident menu and Stop All both reach life.stop in worker.js.
  life.stop('Leo',30)
  stage.advance(dt)
  const z=p.z
  stage.advance(.5)
  assert.equal(p.z,z,'Leo keeps walking on Stage after the host presses Stop')
})
