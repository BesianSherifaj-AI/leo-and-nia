import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'

function manual(){
  const s=createWorld()
  s.people.You.away=true
  s.settings={manner:'order',auto:true,voice:false}
  const life=createLife(s,{model:()=>({ready:false}),ready:()=>false,demo:()=>false,engaged:()=>false,changed(){}})
  const host=god(s,life)
  const run=()=>{for(let i=0;i<60;i++){tick(s,1/30);life.step(1/30);host.step()}}
  return {s,run,order:text=>host.chat('Room',text,undefined,false,true)}
}

test('Both take one signed step or turn once, with no idle replay',()=>{
  const {s,order,run}=manual()
  for(const [words,op,amount] of [
    ['walk forward','walk',.6],['walk back','walk',-.6],
    ['move forward','walk',.6],['move backward','walk',-.6],
    ['step left','sidestep',-.6],['step right','sidestep',.6],
    ['rotate right','turn',90],['rotate left','turn',-90],['step forward','walk',.6]
  ]){
    const before=['Leo','Nia'].map(n=>({n,...s.people[n],count:s.minds[n].results||0}))
    assert.match(order('Both '+words),/Order sent/)
    run()
    run()
    for(const {n,x,z,yaw,count} of before){
      const p=s.people[n],m=s.minds[n]
      assert.deepEqual([m.results,m.result.op,m.result.amount,m.result.ok],[count+1,op,amount,true],n+' '+words)
      const angle=yaw+(op==='sidestep'?Math.PI/2:0),distance=op==='turn'?0:amount
      assert.ok(Math.hypot(p.x-x-Math.sin(angle)*distance,p.z-z+Math.cos(angle)*distance)<.01,n+' '+words)
      assert.ok(Math.cos(p.yaw-yaw-(op==='turn'?amount*Math.PI/180:0))>.99999)
      assert.equal(p.action,null)
      assert.equal(p.queue.length,0)
    }
  }
})

test('addressing, whole-command guards and offline Ask preserve the existing queue',()=>{
  const {s,order,run}=manual()
  order('Leo, rotate left then walk two steps forward')
  order('Nia, step right')
  const queues=()=>['Leo','Nia'].map(n=>s.people[n].queue.map(a=>[a.op,a.amount]))
  const expected=[[['turn',-90],['walk',1.2]],[['sidestep',.6]]]
  assert.deepEqual(queues(),expected)
  for(const text of ["Both don't walk forward",'Leo, never rotate right','Nia, can you step left?',
    'Both step forward if clear','Both rotate left and invent something','Both move forward forever']){
    assert.match(order(text),/Chat only/)
    assert.deepEqual(queues(),expected)
  }
  s.settings.manner='ask'
  assert.match(order('Both walk back'),/Ask recorded/)
  s.settings.manner='order'
  run();run()
  assert.deepEqual(['Leo','Nia'].map(n=>s.minds[n].results),[2,1])
  assert.ok(s.chat.every(row=>row.from==='You'))
})
