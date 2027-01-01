// An order is not done because somebody happened to stand near the goal. Played in the real engine:
// Leo begins 2.3 m from the bench, a distance that the loose look at places already counts as reached.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

function runWorld(hear,act=()=>[],setup){
  const s=createWorld(),acts=[]
  s.settings={auto:false,manner:'order',voice:false}
  setup?.(s)
  const life=createLife(s,{brain:async(k,c)=>{
    if(c.name!=='Leo')return {mode:'pass'}
    if(k==='act')acts.push(c)
    return structuredClone(k==='hear'?{kind:'order',steps:hear,finished:true}:{steps:act(acts.length),then:'finished'})
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  const row=()=>s.minds.Leo.tasks.find(q=>q.must),closed=()=>['done','failed','paused'].includes(row()?.status)
  async function until(check=closed,limit=1500){
    for(let i=0;i<limit&&!check();i++){tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
    assert.ok(check(),JSON.stringify(s.minds.Leo.tasks))
  }
  return {s,life,acts,row,until}
}

test('a walk order with no step at all is not done, although the bench is near',async()=>{
  for(const text of ['Walk to the bench.','Leo, go to the bench, please.']){
    const r=runWorld([]),{x,z}=r.s.people.Leo
    r.life.hear('Leo','Room',text,'Leo')
    await r.until()
    assert.ok(Math.hypot(r.s.people.Leo.x-x,r.s.people.Leo.z-z)<.3,'he never left the spot')
    assert.equal(r.acts.length,2,'he hears the fact once and decides again')
    assert.match(r.acts[1].done.at(-1),/did not reach bench/)
    assert.equal(r.row().status,'failed')
  }
})

test('the walk that he chooses after the fact finishes the order',async()=>{
  const r=runWorld([],i=>i<2?[]:[{do:'go',to:'bench'}])
  r.life.hear('Leo','Room','Walk to the bench.','Leo')
  await r.until()
  assert.equal(r.row().status,'done')
  assert.ok(r.s.minds.Leo.practice.some(q=>q.op==='go'&&q.ok&&q.to==='bench'))
})

test('standing right at the bench, or sitting down on it, still counts',async()=>{
  const there=runWorld([],undefined,s=>Object.assign(s.people.Leo,{x:-2.1,z:-.95}))
  there.life.hear('Leo','Room','Walk to the bench.','Leo')
  await there.until()
  assert.equal(there.row().status,'done');assert.equal(there.acts.length,1)
  const sits=runWorld([{do:'sit',on:'bench'}])
  sits.life.hear('Leo','Room','Go to the bench.','Leo')
  await sits.until()
  assert.equal(sits.row().status,'done');assert.equal(sits.acts.length,0)
})
