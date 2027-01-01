// The first rebase of the task memory fails. Later work than the save must stay out until one gets through.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {queueMind} from '../web/taskcontext.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))

test('a failed rebase is tried again, and nothing is recalled or written before it',async()=>{
  const b=mindBridge(),order=[]
  try{
    const s=createWorld(),m=s.minds.Leo,owner=m.residentId
    s.settings={...s.settings,auto:false,manner:'order',voice:false}
    await b.mind('event',{owner,rows:[{type:'task',id:'j1',status:'suspended',machine:'printer',title:'Print planks',summary:'Queued #1',at:130}]})
    s.time=100
    let rebases=0,now=0
    const seen=[]
    const life=createLife(s,{archiveNow:()=>now,mind:(op,data)=>{
      if(op==='rebase'&&rebases++<1){order.push('failed rebase');return Promise.reject(Error('no answer'))}
      order.push(op);return b.mind(op,data)
    },brain:async(kind,c)=>{if(kind==='hear')seen.push(structuredClone(c));return kind==='hear'?{kind:'answer',answer:'Yes.',finished:true}:kind==='act'?{steps:[],then:'finished'}:{mode:'pass'}},
    ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
    const ask=async()=>{const n=seen.length;life.hear('Leo','Room','Leo, what about the planks at the printer?','Leo')
      for(let i=0;i<1500&&seen.length===n;i++){tick(s,.05);life.step(.05);await pause()}
      assert.ok(seen.length>n);return JSON.stringify(seen[n].recall||{})}
    assert.doesNotMatch(await ask(),/Print planks/)
    assert.equal(order[0],'failed rebase')
    s.time=140;now=60000
    queueMind(m,{type:'metric',kind:'act',calls:1,chars:1,modelMs:1,at:140})
    assert.doesNotMatch(await ask(),/Print planks/,'the later work is not part of this save')
    for(let i=0;i<300&&m.mindPending?.length;i++){life.step(.05);await sleep(10)}
    assert.equal(m.mindPending.length,0)
    assert.equal(rebases,2)
    assert.equal(order[1],'rebase','nothing reached the store before the rebase')
    assert.ok(b.calls.find(c=>c.op==='rebase').time<130,'the time of the save, not of the second try')
  }finally{await b.close()}
})
