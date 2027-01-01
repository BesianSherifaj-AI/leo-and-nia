// What a resident is told to forget must not come back from the mind store. The real engine hears the order,
// the real store keeps the rows, and the real prompt code shows what the next turn would read.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {queueMind} from '../web/taskcontext.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r))
const evidence=turns=>{
  const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout)
}
function rig(mind){
  const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};s.time=50
  const seen=[]
  const life=createLife(s,{mind,brain:async(kind,c)=>{
    if(kind!=='hear')return kind==='act'?{steps:[],then:'finished'}:{mode:'pass'}
    seen.push({kind,name:c.name,c:structuredClone(c)})
    return {kind:'answer',answer:'Yes.',reply:'Yes.',finished:true,...(/forget/.test(c.text)?{forget:'lighthouse'}:{})}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  const say=async(n,text)=>{
    const before=seen.length
    life.hear(n,'Room',n+', '+text,n)
    for(let i=0;i<1500&&seen.length===before;i++){tick(s,.05);life.step(.05);await pause()}
    assert.ok(seen.length>before,n+' heard it')
    for(let i=0;i<20;i++){tick(s,.05);life.step(.05);await pause()}
    return seen[before]
  }
  return {s,life,say}
}
const rows=(leo,nia)=>[
  {type:'social',id:'c1',kind:'conversation',status:'noted',text:'We paint the old lighthouse together',present:[nia],at:10},
  {type:'social',id:'c2',kind:'conversation',status:'noted',text:'We paint the garden fence together',present:[nia],at:11}]

test('after the order to forget, the store no longer brings it back to that resident',async()=>{
  const b=mindBridge(),{s,say}=rig(b.mind),leo=s.minds.Leo.residentId,nia=s.minds.Nia.residentId
  try{
    await b.mind('event',{owner:leo,rows:rows(leo,nia)})
    const before=await say('Leo','what did we want to paint together?')
    assert.match(evidence([before])[0],/old lighthouse/,'the store brings it up before')
    await say('Leo','forget the paint plan now.')
    const after=await say('Leo','what did we want to paint together?')
    const read=evidence([after])[0]
    assert.doesNotMatch(read,/lighthouse/i)
    assert.match(read,/garden fence/,'the rest is still known')
    // Nia was there too and was told nothing.
    const hers=await say('Nia','what did we want to paint together?')
    assert.match(evidence([hers])[0],/old lighthouse/)
  }finally{await b.close()}
})

test('a word the store does not have yet keeps its rows out of the turn',async()=>{
  const b=mindBridge();let fail=false
  const {s,say}=rig((op,data)=>fail&&op==='event'?Promise.reject(Error('no answer')):b.mind(op,data))
  const m=s.minds.Leo,leo=m.residentId,nia=s.minds.Nia.residentId
  try{
    await b.mind('event',{owner:leo,rows:rows(leo,nia)})
    fail=true
    for(let i=0;i<80;i++)queueMind(m,{type:'metric',kind:'act',calls:1,chars:1,modelMs:1,at:50})
    await say('Leo','forget the paint plan now.')
    const waiting=await say('Leo','what did we want to paint together?')
    assert.doesNotMatch(evidence([waiting])[0],/lighthouse/i)
    // The save carries the word until the store has it.
    assert.ok(JSON.parse(JSON.stringify(m.mindPending)).some(r=>r.type==='forget'&&r.word==='lighthouse'))
  }finally{await b.close()}
})

test('a long queue before the word does not let it through',async()=>{
  const b=mindBridge(),{s,say}=rig(b.mind),m=s.minds.Leo,nia=s.minds.Nia.residentId
  try{
    for(const row of rows(m.residentId,nia))queueMind(m,row)
    for(let i=0;i<150;i++)queueMind(m,{type:'metric',kind:'act',calls:1,chars:1,modelMs:1,at:50})
    await say('Leo','forget the paint plan now.')
    assert.doesNotMatch(evidence([await say('Leo','what did we want to paint together?')])[0],/lighthouse/i)
    for(let i=0;i<400&&m.mindPending.length;i++)await new Promise(r=>setTimeout(r,10))
    const read=evidence([await say('Leo','what did we want to paint together?')])[0]
    assert.doesNotMatch(read,/lighthouse/i);assert.match(read,/garden fence/)
  }finally{await b.close()}
})

test('forgetting works as before when the store is off or missing',async()=>{
  for(const mind of [null,async()=>({off:'Task memory is off (DatabaseError).'})]){
    const {s,say}=rig(mind),m=s.minds.Leo
    m.long.push({text:'The lighthouse needs paint.',at:1})
    await say('Leo','forget the paint plan now.')
    assert.ok(!m.long.some(r=>/lighthouse/.test(r.text)))
    assert.equal((m.mindPending||[]).length,0)
  }
})
