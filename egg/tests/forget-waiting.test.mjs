// Lines that wait for the archive when a resident is told to forget. The real engine hears the order;
// the archive here keeps the rule of archive.py: a mark hides only the rows written before it.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {forgetMemory,queueArchive} from '../web/keep.js'

const pause=()=>new Promise(r=>setImmediate(r))
function rig(archive){
  const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};s.time=50
  let heard=0
  const life=createLife(s,{archive,archiveNow:()=>s.time*1000,brain:async kind=>{
    if(kind!=='hear')return kind==='act'?{steps:[],then:'finished'}:{mode:'pass'}
    heard++
    return {kind:'answer',answer:'Yes.',reply:'Yes.',finished:true,forget:'pond'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  const step=async count=>{for(let i=0;i<count;i++){tick(s,.05);life.step(.05);await pause()}}
  const order=async()=>{life.hear('Leo','Room','Leo, forget the pond now.','Leo');for(let i=0;i<1500&&!heard;i++)await step(1);assert.equal(heard,1);await step(5)}
  return {s,m:s.minds.Leo,step,order}
}
function store(){
  const log=[]
  return {log,put(op,data){log.push(...(op==='forget'?[{forget:data.word}]:data.rows.map(row=>row.text)))},
    found:word=>{const last=log.findLastIndex(row=>row.forget===word);return log.filter((row,i)=>i>last&&typeof row==='string'&&row.includes(word))}}
}

test('a line that still waits for the archive is forgotten with the rest',()=>{
  const m={story:[]}
  queueArchive(m,[{text:'09:00 I promised to visit the pond.',at:1,private:true},{text:'09:01 I watered the herbs.',at:2}])
  assert.equal(forgetMemory(m,'pond'),1)
  assert.deepEqual(m.archivePending.map(row=>row.text),['09:01 I watered the herbs.'])
})

test('the order to forget reaches a line whose first store failed',async()=>{
  const a=store();let offline=true
  const {m,step,order}=rig(async(op,data)=>{
    if(op==='store'&&offline)throw Error('archive offline')
    a.put(op,data);return {stored:data.rows?.length}
  })
  queueArchive(m,[{text:'09:00 I promised to visit the pond.',at:1},{text:'09:01 I watered the herbs.',at:2}])
  await step(2);await order()
  offline=false;await step(220)
  assert.ok(a.log.includes('09:01 I watered the herbs.'),'the rest is stored')
  assert.deepEqual(a.found('pond'),[])
})

test('an order to forget during a store loses no other line and comes after it',async()=>{
  const a=store();let answer
  const {m,step,order}=rig((op,data)=>{
    if(op==='store'&&!answer)return new Promise(resolve=>{answer=()=>{a.put(op,data);resolve({stored:data.rows.length})}})
    a.put(op,data);return Promise.resolve({stored:data.rows?.length})
  })
  queueArchive(m,[{text:'09:00 I promised to visit the pond.',at:1},{text:'09:01 I watered the herbs.',at:2}])
  await step(2);assert.ok(answer,'the first store is on its way')
  queueArchive(m,[{text:'09:02 I drew a bridge.',at:3}])
  await order()
  answer();await step(20)
  assert.deepEqual(a.log.filter(row=>/herbs|bridge/.test(row)),['09:01 I watered the herbs.','09:02 I drew a bridge.'])
  assert.deepEqual(a.found('pond'),[])
})
