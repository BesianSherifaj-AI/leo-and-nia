import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {compile} from '../web/agent.js'

test('talk without a name invites the only other resident, who can decline',async()=>{
  const s=createWorld(),invited=[]
  s.time=65
  s.settings={auto:true,manner:'ask'}
  s.minds.Nia.initiative=false
  s.minds.Leo.initiative=true
  const brain=async(kind,c)=>{
    if(kind==='choose')return {do:'talk'}
    if(kind==='asked'&&c.pair)invited.push(c.name)
    return {answer:'no'}
  }
  const life=createLife(s,{brain,ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,
    engaged:()=>false,changed(){},speak(){},random:()=>.2})
  for(let i=0;i<40;i++){tick(s,.05);life.step();await null;await null}
  assert.deepEqual(invited,['Nia'])
  assert.ok(!s.minds.Leo.pair&&!s.minds.Leo.doing&&!s.minds.Nia.doing)
})

test('a start step distinguishes an omitted partner from choosing alone',()=>{
  const s=createWorld(),step={do:'start',activity:'talk'}
  assert.equal(compile(s,'Leo',step).begin.with,undefined)
  assert.equal(compile(s,'Leo',{...step,together:'alone'}).begin.with,null)
})

test('words about an invitation never join, are told back, and it closes after the third remark',async()=>{
  for(const answer of [null,'yes, now']){
    const s=createWorld(),seen=[]
    s.time=65;s.settings={auto:false,manner:'ask'}
    const brain=async(kind,c)=>{
      if(kind!=='asked')return {mode:'pass'}
      seen.push(c.said)
      return answer&&seen.length===2?{answer}:{mode:'later',seconds:0,say:'Yes, now.'}
    }
    const life=createLife(s,{brain,ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,
      engaged:()=>false,changed(){},speak(){},random:()=>.2})
    s.minds.Nia.asks.push({from:'Leo',text:'Draw a tree with me.',at:s.time})
    for(let i=0;i<400;i++){tick(s,.05);life.step();await null;await null}
    if(answer){
      assert.deepEqual(seen,[undefined,'Yes, now.'])
      assert.ok(s.minds.Nia.tasks.some(t=>t.text==='Draw a tree with me.'),'a real answer still joins')
    }else{
      assert.deepEqual(seen,[undefined,'Yes, now.','Yes, now.'])
      assert.equal(s.minds.Nia.tasks.length,0);assert.equal(s.minds.Nia.pending.length,0)
      assert.match(JSON.stringify(s.minds.Nia),/closed without an answer/)
    }
  }
})
