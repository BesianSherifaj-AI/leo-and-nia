// “Bring me the apple” in one plan: take, then give. The body really walks, takes and offers in the engine,
// and the offer goes to the host with the thing in the hand. No second question to the resident is needed.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

test('a take and a give in one plan end with the thing offered to the host',async()=>{
  for(const who of ['Leo','Nia']){
    const s=createWorld(),calls=[]
    s.settings={auto:false,manner:'order',voice:false}
    const life=createLife(s,{brain:async(kind,c)=>{calls.push(kind);return kind==='hear'?
      {kind:'order',steps:[{do:'take',what:'apple'},{do:'give',who:'You'}],finished:true}:{steps:[],then:'keep going'}},
    ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
    life.hear(who,'Room',who+', bring me the apple.',who)
    const did=op=>s.minds[who].practice.find(q=>q.op===op&&q.ok)
    for(let i=0;i<1200&&!did('give');i++){tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
    assert.ok(did('take'),who);assert.ok(did('give'),who)
    assert.equal(did('give').target,'You')
    assert.deepEqual(calls,['hear'],who)
  }
})
