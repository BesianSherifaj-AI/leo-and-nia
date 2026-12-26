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
