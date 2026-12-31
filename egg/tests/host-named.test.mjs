// The host said “pick up the apple” and the apple lay out of view. The answer form only knew the
// things in view, so the resident took the cube or ate the apple. What the host names can be named.
import test from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

async function asked(text,{answer,prepare,manner='order'}={}){
  const s=createWorld(),calls=[]
  s.settings={auto:false,manner,voice:false}
  prepare?.(s)
  const life=createLife(s,{brain:async(k,c)=>{calls.push([k,structuredClone(c)]);return answer?.(k,c)||{mode:'pass'}},ready:()=>true,
    model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  life.hear('Nia','Room',text,'Nia')
  for(let i=0;i<400&&!s.minds.Nia.tasks.some(q=>q.status==='done');i++){tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
  return {s,calls,hear:calls.find(q=>q[0]==='hear')[1],act:calls.find(q=>q[0]==='act')?.[1]}
}

test('a thing the host names is in the lists of the answer, also out of view',async()=>{
  const plain=(await asked('Nia, come here.')).hear
  assert.ok(!plain.small.includes('apple'),'the apple is out of view from her start spot')
  for(const manner of ['order','ask']){
    const named=(await asked('Nia, pick up the APPLE!',{manner})).hear
    assert.deepEqual(named.small,[...plain.small,'apple'])
    assert.ok(named.foodNames.includes('apple'))
    assert.deepEqual(named.namedUnseen,['apple'],'and it is marked as not seen')
    assert.equal(plain.namedUnseen,undefined)
    assert.deepEqual(named.places,plain.places)
  }
  assert.ok((await asked('Nia, get the ball.')).hear.small.includes('basketball'))
  // Nothing else is opened, and only whole names count.
  for(const text of ['Nia, pick up the unicorn.','Nia, take the pineapple.'])assert.deepEqual((await asked(text)).hear.small,plain.small,text)
  if(process.env.NAMED_CONTEXT)writeFileSync(process.env.NAMED_CONTEXT,JSON.stringify((await asked('Nia, pick up the apple.')).hear))
})

test('what somebody else holds is not offered as free to take',async()=>{
  const {hear}=await asked('Nia, pick up the apple.',{prepare:s=>{s.people.Leo.held='apple'}})
  assert.ok(!hear.small.includes('apple'))
})

test('the next question of the same order still knows the name, and the step works',async()=>{
  let turn=0
  const {s,act}=await asked('Nia, jump and then pick up the apple.',{answer:kind=>kind==='hear'?{kind:'order',task:'fetch it',steps:[{do:'jump',times:1}],finished:false}:
    turn++?{steps:[],then:'finished'}:{steps:[{do:'take',what:'apple'}],then:'finished'}})
  assert.ok(act.small.includes('apple'),'the host’s own words count, not the title of the task')
  assert.equal(s.people.Nia.held,'apple')
})
