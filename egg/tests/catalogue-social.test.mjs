// Social steps from the catalogue, compiled and run by the resident engine.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createWorld,tick,enqueue} from '../web/engine.js'
import {compile,openPolicies} from '../web/agent.js'
import {god} from '../web/god.js'
import {vehicleTool} from '../web/vehicle.js'

const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync(new URL('../knowledge.sql',import.meta.url),'utf8'))
const one=(sql,...params)=>db.prepare(sql).get(...params)
function world(){
  const s=createWorld()
  Object.assign(s.people.Leo,{x:12,z:14,yaw:0})
  Object.assign(s.people.Nia,{x:12,z:13.33,yaw:Math.PI})
  return s
}
function run(s,step,name='Leo'){
  const j=compile(s,name,step)
  if(!j.ops?.length)return {ok:!j.bad,result:j.result}
  enqueue(s,name,j.ops)
  const p=s.people[name]
  for(let i=0;i<2400&&(p.action||p.queue.length);i++)tick(s,.05)
  assert.ok(!p.action&&!p.queue.length)
  return s.minds[name].practice.at(-1)
}
function row(id){
  const r=one('select example,step,feedback from topic join procedure on subject=id where id=?',id)
  assert.equal(r.example,r.step)
  assert.ok(one('select id from search where id=?',id))
  assert.ok(one('select word from alias where machine=?',id))
  return {...r,step:JSON.parse(r.step)}
}
function perform(s,id){
  const {step,feedback}=row(id),r=run(s,step)
  assert.equal(r.ok,true,r.result)
  assert.ok(r.result.includes(feedback),r.result)
  return r.result
}
function refused(s,id,reason){
  const r=run(s,row(id).step)
  assert.equal(r.ok,false)
  assert.equal(r.result,reason)
  const fault=one('select says from fault where machine=? and instr(?,says)>0',id,r.result)
  assert.ok(fault,reason)
}
const consent=s=>assert.equal(run(s,{do:'contact stance',who:'Leo',mode:'yield',tension:.2},'Nia').ok,true)

test('ask logs the question and addresses the resident',()=>{
  const {step,feedback}=row('ask'),s=world(),a={kind:'task',jobs:[step]}
  const request=openPolicies({}).task(s,'Leo',a)
  assert.equal(request.who,'Nia')
  assert.equal(request.ask,'Are you ready?')
  assert.deepEqual(a.log,['- '+feedback])
  assert.equal(compile(s,'Leo',{...step,text:'a'.repeat(201)}).ask,'a'.repeat(200))
})
test('guide an available arm after the other resident agrees',()=>{
  const s=world();consent(s)
  perform(s,'guide resident')
  god(s,{}).give('Nia','apple')
  refused(s,'guide resident','Nia is using that arm or hand.')
  assert.ok(run(s,{...row('guide resident').step,part:'left arm'}).ok)
})
test('lift with empty hands and lower the passenger here',()=>{
  const s=world();consent(s)
  god(s,{}).give('Leo','apple')
  refused(s,'lift resident','Both hands must be free to lift.')
  assert.ok(run(s,{do:'drop'}).ok)
  perform(s,'lift resident')
  perform(s,'set down resident')
  refused(s,'set down resident','You are not carrying Nia.')
})
test('get off a mount, or wait for a vehicle to stop',()=>{
  const s=world()
  assert.deepEqual(run(s,row('get off').step),{ok:true,result:'Not on anything'})
  const mount={id:'t1',name:'cart',big:1,x:12,z:15,y:0,yaw:0,does:['drive'],v:0}
  s.things.push(mount)
  assert.ok(run(s,{do:'ride',what:'cart'}).ok)
  perform(s,'get off')
  assert.equal(mount.rider,null)
  assert.equal(s.people.Leo.ride,null)
  const made=vehicleTool(s,'Leo',{kind:'electric',x:12,z:22})
  assert.ok(made.ok,made.text)
  const car=s.things.at(-1)
  assert.ok(run(s,{do:'ride',what:car.name}).ok)
  car.v=2
  refused(s,'get off','Stop before using the door.')
  car.v=0
  assert.equal(run(s,row('get off').step).result,'Stepped out of '+car.name)
})
