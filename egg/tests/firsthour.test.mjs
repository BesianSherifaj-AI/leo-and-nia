import test from 'node:test'
import assert from 'node:assert/strict'
import {worker} from './fixtures/astra-worker.mjs'

const saved=row=>({ok:true,json:async()=>({revision:row.revision+1})})
test('startup, save, recorder drain and shutdown have deadlines',async t=>{
  const r=await worker(t,{saveReply:saved}),fetch=globalThis.fetch,signals=new Map()
  globalThis.fetch=(path,opts)=>{signals.set(path,opts.signal);return fetch(path,opts)}
  await r.boot()
  await r.tick(500)
  await r.send('quit')
  for(const name of ['load','status','save','blackbox','quit'])
    assert.ok(signals.get('/api/'+name) instanceof AbortSignal,name)
})

test('a refused quit resumes ticks and can be retried without a false closed packet',async t=>{
  const r=await worker(t,{saveReply:saved}),s=await r.boot(),fetch=globalThis.fetch
  await r.send('attach')
  let attempts=0
  globalThis.fetch=(path,opts)=>path==='/api/quit'&&++attempts===1?
    {ok:false,json:async()=>({error:'refused'})}:fetch(path,opts)
  await r.send('quit')
  assert.ok(!r.packets.includes('A{"closed":true}'))
  const before=s.time
  await r.tick(50)
  assert.ok(s.time>before)
  await r.send('quit')
  assert.equal(attempts,2)
  assert.equal(r.packets.filter(p=>p==='A{"closed":true}').length,1)
})

test('a timed out save keeps its write ID and pause survives a lost quit reply',async t=>{
  const r=await worker(t,{saveReply:(row,n)=>n===2?
    {ok:true,json:async()=>({revision:row.revision+1,duplicate:true,writeId:row.writeId})}:saved(row)})
  const s=await r.boot(),fetch=globalThis.fetch
  let lost=true
  globalThis.fetch=async(path,opts)=>{
    const response=await fetch(path,opts)
    if(path==='/api/save'&&r.saves.length===1)throw new DOMException('timeout','TimeoutError')
    if(path==='/api/quit'&&lost){
      lost=false
      await r.send('pause',true)
      throw new DOMException('timeout','TimeoutError')
    }
    return response
  }
  await r.send('save')
  await r.send('quit')
  assert.deepEqual(r.saves.map(row=>row.revision),[17,17,18])
  assert.equal(r.saves[0].writeId,r.saves[1].writeId)
  assert.notEqual(r.saves[1].writeId,r.saves[2].writeId)
  assert.notEqual(r.beat(),'closing')
  const before=s.time
  await r.tick()
  assert.equal(s.time,before)
  await r.send('quit')
  assert.equal(r.saves.at(-1).state.paused,true)
  assert.ok(r.packets.includes('A{"closed":true}'))
})
