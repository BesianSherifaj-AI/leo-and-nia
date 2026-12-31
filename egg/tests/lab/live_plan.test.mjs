// Reproduce the follow-up decision after a successful plan without a model.
import assert from 'node:assert/strict'
import {createWorld,tick} from '../../web/engine.js'
import {createLife} from '../../web/life.js'

async function test(must,nested,finished){
  const s=createWorld(), calls=[],m=s.minds.Leo
  s.settings={auto:false,manner:must?'order':'ask',wishes:'always'}
  const life=createLife(s,{
    brain:async(kind,c)=>{
      calls.push([kind,c])
      if(kind==='hear'){
        const row=nested?{do:'start',activity:'lights',together:'alone',target:c.targetsByActivity.lights[0]}:{do:'wait',seconds:1}
        const plan={kind:must?'order':'yes',steps:[row]}
        if(finished!==undefined)plan.finished=finished
        return plan
      }
      if(kind==='act')return {steps:[],then:'finished'}
      return {mode:'pass'}
    },
    ready:()=>true,demo:()=>false,model:()=>({ready:true,room:48000,sees:false}),
    random:()=>.4,engaged:()=>false,changed(){},speak(){},playCues(){}
  })
  life.hear('Leo','Room',nested?'Change the lights.':'Wait a second.','Leo')
  for(let i=0;i<800;i++){
    tick(s,.05);life.step();await null;await null
    if(m.tasks.some(row=>row.status==='done'))break
  }
  const follow=calls.filter(([kind])=>kind==='act')
  // A finished plan needs no second question, also when it was only a wait that asks for no words.
  assert.equal(follow.length,finished?0:1)
  if(follow.length){
    const done=follow[0][1].done
    assert.ok(done.some(t=>t.includes(nested?'finished':'waited 1')),JSON.stringify(done))
  }
  assert.equal(m.error||'','')
  assert.ok(m.tasks.some(row=>row.status==='done'),JSON.stringify(m.tasks))
  return follow.length
}
for(const must of [true,false])for(const nested of [false,true]){
  const counts=[]
  for(const finished of [undefined,false,true])counts.push(await test(must,nested,finished))
  console.log(must?'order':'ask',nested?'nested lights':'wait', 'follow-up act calls [absent,false,true]',counts)
}
console.log("12 plan completion cases, fail 0")
