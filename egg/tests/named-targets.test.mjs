import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {compile,scene} from '../web/agent.js'

test('the edible list contains only food available to take in the same view',()=>{
  const s=createWorld(),p=s.people.Nia
  const target=s.items.apple
  p.yaw=Math.atan2(target.x-p.x,p.z-target.z)
  p.pitch=Math.atan2(target.y-p.y-1.6,Math.hypot(target.x-p.x,target.z-p.z))
  const view=()=>scene(s,'Nia',{targets:[]})
  assert.ok(view().foodNames.includes('apple'))
  assert.ok(view().foodNames.every(name=>view().small.includes(name)))
  target.hidden=45
  assert.ok(!view().foodNames.includes('apple'))
  s.minds.Nia.vision=false
  assert.deepEqual(view().foodNames,[])
})

for(const side of ['held','heldLeft'])test('eat from '+side+' without losing the other grip',()=>{
  const s=createWorld(),p=s.people.Nia,other=side==='held'?'heldLeft':'held'
  p[side]='apple'
  p[other]='pen'
  assert.ok(scene(s,'Nia',{targets:[]}).food)
  enqueue(s,'Nia',compile(s,'Nia',{do:'eat'}).ops)
  for(let i=0;i<80;i++){
    tick(s,.05)
    assert.equal(p[other],'pen')
  }
  assert.equal(p[side],null)
  assert.ok(s.items.apple.hidden>s.time)
  assert.match(p.sense.taste.text,/apple/)
})
