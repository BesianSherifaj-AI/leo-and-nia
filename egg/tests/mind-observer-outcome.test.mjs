// An advice that was not followed is marked in the real store, once, and only for its own resident.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {adviceFor} from '../web/observer.js'
import {mindBridge} from './lab/mind-bridge.mjs'

test('an advice that is not followed is marked as ignored once, before any reflection',async()=>{
  const s=createWorld(),b=mindBridge(),m=s.minds.Leo
  s.settings={...s.settings,auto:false,manner:'order',voice:false}
  try{
    const life=createLife(s,{mind:b.mind,brain:async kind=>kind==='deepthink'?{answer:'I put something down first.'}:{mode:'pass'},
      ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
    for(let i=0;i<12;i++){
      m.practice.push({at:s.time,op:'collect',ok:false,result:'I need a free hand at the printer tray.'})
      for(let k=0;k<100;k++){tick(s,.05);life.step(.05)}
      await new Promise(r=>setImmediate(r))
      if(i===1)assert.ok(adviceFor(m),'a turn carried it')
    }
    for(let i=0;i<300&&m.mindPending?.length;i++)await new Promise(r=>setTimeout(r,10))
    const {events}=await b.peek(m.residentId)
    assert.deepEqual(events.map(e=>[e.cause,e.outcome]).reverse(),[['same refusal',''],['same refusal','ignored'],['same refusal','reflection asked']])
    assert.deepEqual((await b.peek(s.minds.Nia.residentId)).events,[])
  }finally{await b.close()}
})
