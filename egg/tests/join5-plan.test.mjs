import test from 'node:test'
import assert from 'node:assert/strict'
import {settle} from '../web/agent.js'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

test('a failed step cancels a terminal plan and leaves the measured reason',()=>{
  const plan={kind:'task',fin:true,job:{text:'pick up pen'},jobs:[{do:'jump',times:1}],log:[]}
  settle(plan,{ok:false,result:'Both hands are full.'})
  assert.equal(plan.fin,false)
  assert.deepEqual(plan.jobs,[])
  assert.match(plan.log.at(-1),/Both hands are full/)
})

test('a terminal sequence runs once, including both separate jumps',async()=>{
  const s=createWorld(),calls=[],ops=[]
  s.settings={auto:false,manner:'order'}
  const life=createLife(s,{ready:()=>true,model:()=>({ready:true,sees:false,room:48000}),
    demo:()=>false,engaged:()=>false,changed(){},brain:async kind=>{
      calls.push(kind)
      return kind==='hear'?{kind:'order',steps:[{do:'jump',times:1},{do:'turn',degrees:90},{do:'jump',times:1}],finished:true}:{mode:'pass'}
    }})
  life.hear('Leo','Room','Jump once, turn, then jump once.','Leo')
  let last
  for(let i=0;i<320;i++){
    tick(s,.05);life.step(.05);await null;await null
    const a=s.people.Leo.action
    if(a!==last&&a)ops.push(a.op)
    last=a
  }
  assert.deepEqual(calls,['hear'])
  assert.deepEqual(ops,['jump','turn','jump'])
  assert.ok(s.minds.Leo.tasks.some(row=>row.status==='done'))
})
