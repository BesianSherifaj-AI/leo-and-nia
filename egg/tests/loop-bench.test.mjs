// A long, deterministic brain-loop probe. It measures repetition facts; it never
// chooses or blocks a resident's action.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {storyRow} from '../web/keep.js'

export async function loopBench({seconds=30}={}){
  const s=createWorld(),m=s.minds.Leo
  const life=createLife(s,{brain:async()=>({do:'nothing',idea:'',minutes:1,say:''}),ready:()=>true,demo:()=>false,
    engaged:()=>true,changed(){},speak(){}})
  for(let i=0;i<3;i++)storyRow(m,'I will draw the same cat again.',i*5,'Monday','00:00')
  for(let i=0;i<3;i++)m.practice.push({op:'go',target:'pond',result:'Blocked by a wall',ok:false,at:i*5})
  for(let i=0;i<3;i++)m.recent.push({kind:'draw',title:'same cat',ok:true,at:i*5})
  s.time=15
  for(let i=0;i<seconds*20;i++){tick(s,.05);life.step(.05);await Promise.resolve()}
  return {repeat:life.facts('Leo').repeat,modelCalls:m.practice.length+m.recent.length}
}

test('loop bench reports repeated failures and repeated activity ideas as facts',async()=>{
  const result=await loopBench()
  assert.ok(result.repeat.some(row=>/same step go on pond failed 3 times/.test(row)),result.repeat)
  assert.ok(result.repeat.some(row=>/same activity drawing or painting “same cat” was completed 3 times/.test(row)),result.repeat)
  assert.ok(result.repeat.some(row=>/said almost the same thing.*3 times/.test(row)),result.repeat)
})
