import test from 'node:test'
import assert from 'node:assert/strict'
import {createPrivateEyeMemory} from '../web/eye-memory.js'
const jpeg=k=>'data:image/jpeg;base64,'+Buffer.from(k).toString('base64')
const names=['Leo','Nia']
function setup({capture,stitch=async rows=>({image:rows.map(r=>r.image)})}={}){
  const s={time:0,session:1,settings:{},people:{Leo:{},Nia:{}},minds:{Leo:{},Nia:{}}}
  let clock=0
  const calls=[]
  const mem=createPrivateEyeMemory(s,n=>{
    calls.push([clock,n])
    return capture?capture(n,clock):jpeg(n+clock)
  },{now:()=>clock,stitch})
  const tick=(ms,world=ms/1000)=>{clock=ms;s.time=world;mem.tick(names)}
  return {s,calls,mem,tick,clock:ms=>{clock=ms}}
}
let baseline
for(const [label,props] of [['still',{}],['walking',{walk:1}],['speaking',{speaking:true}]]){
  test(label+' residents share the 465 ms cadence, staggered across a 15 ms worker loop',async()=>{
    const {s,calls,mem,tick}=setup()
    for(const p of Object.values(s.people))Object.assign(p,props)
    for(let ms=0;ms<4000;ms+=15)tick(ms)
    const counts=names.map(n=>calls.filter(row=>row[1]===n).length)
    assert.ok(counts.every(count=>Math.abs(count-Math.ceil(4000/465))<=1))
    assert.ok(Math.abs(counts[0]-counts[1])<=1)
    if(baseline)assert.deepEqual(counts,baseline)
    else baseline=counts
    for(const n of names){
      const own=calls.filter(row=>row[1]===n)
      const {image}=await mem.recent(n)
      assert.ok(image.length>=3&&image.length<=4)
      assert.deepEqual(image,own.filter(([ms])=>3990-ms<1500).slice(-4).map(([ms])=>jpeg(n+ms)))
    }
    assert.ok(calls.some(([ms,n])=>n==='Leo'&&ms===0))
    assert.ok(calls.some(([ms,n])=>n==='Nia'&&ms>0&&ms<300))
    assert.ok(calls.slice(1).every(([ms],i)=>ms-calls[i][0]>=30))
    assert.ok(mem.stats().frames<=40)
    assert.doesNotMatch(JSON.stringify(s),/base64/)
  })
}
test('one stalled readback cannot block a peer or reappear after sleep',async()=>{
  const pending=Promise.withResolvers()
  const {s,mem,tick,calls}=setup({capture:(n,ms)=>n==='Leo'&&ms===0?pending.promise:jpeg(n+ms)})
  tick(0);tick(250);tick(500);tick(750)
  assert.deepEqual(calls,[[0,'Leo'],[250,'Nia'],[750,'Nia']])
  s.people.Leo.asleep=true;tick(800)
  s.people.Leo.asleep=false;tick(850)
  pending.resolve(jpeg('late'));await Promise.resolve()
  assert.notEqual((await mem.recent('Leo')).image,jpeg('late'))
  assert.equal(mem.has('Nia'),true)
})
test('two seconds on either clock, rewinds, identity and eligibility invalidate frames',async()=>{
  for(const cause of ['wall','world','rewind','person','mind','session','vision','away','lids','pause','cancel']){
    const {s,mem,clock,tick}=setup()
    tick(1000)
    assert.ok(mem.has('Leo'))
    const valid=mem.guard('Leo')
    if(cause==='wall')clock(3000)
    if(cause==='world')s.time=3
    if(cause==='rewind')s.time=.9
    if(cause==='person')s.people.Leo={}
    if(cause==='mind')s.minds.Leo={}
    if(cause==='session')s.session++
    if(cause==='vision')s.minds.Leo.vision=false
    if(cause==='away')s.people.Leo.away=true
    if(cause==='lids')s.people.Leo.face={lids:1}
    if(cause==='pause')s.paused=true
    if(cause==='cancel')mem.clear('Leo')
    assert.equal(valid(),false,cause)
    assert.deepEqual(await mem.recent('Leo'),{},cause)
  }
})
test('keep the freshest tiles and reject a sheet whose newest sample expired during decode',async()=>{
  const wait=Promise.withResolvers()
  let selected
  const {s,mem,clock}=setup({stitch:rows=>{selected=rows;return wait.promise}})
  for(const [i,key] of ['A','B','A','C','D'].entries()){
    clock(100*i);s.time=i/10;mem.keep('Leo',jpeg(key))
  }
  const result=mem.recent('Leo')
  assert.deepEqual(selected.map(r=>r.image),['B','A','C','D'].map(jpeg))
  clock(2110);wait.resolve({image:jpeg('stale')})
  assert.deepEqual(await result,{})
})
test('old history eviction leaves a sheet anchored to a fresh sample',async()=>{
  const wait=Promise.withResolvers()
  const {s,mem,clock}=setup({stitch:()=>wait.promise})
  for(const [at,key] of [[100,'old'],[900,'middle'],[1300,'latest']]){
    clock(at);s.time=at/1000;mem.keep('Leo',jpeg(key))
  }
  clock(1400)
  const result=mem.recent('Leo')
  clock(2200);s.time=2.2
  wait.resolve({image:jpeg('contact-sheet')})
  assert.equal((await result).image,jpeg('contact-sheet'))
})
test('slow readback stamped at start, failed capture discards previous image',async()=>{
  const wait=Promise.withResolvers()
  const {mem,tick,clock}=setup({capture:(n,ms)=>ms?null:wait.promise})
  tick(0);clock(1500);wait.resolve(jpeg('delayed'));await Promise.resolve()
  assert.ok(mem.has('Leo'));clock(2000);assert.equal(mem.has('Leo'),false)
  mem.keep('Leo',jpeg('old'));tick(2100);tick(2200)
  assert.equal(mem.has('Leo'),false)
})
test('residents stay independent, a missed interval never creates a catch-up burst',()=>{
  const {s,tick,calls}=setup()
  s.people.Leo.action={op:'handover'}
  for(let ms=0;ms<2000;ms+=15)tick(ms)
  assert.equal(calls.filter(([,n])=>n==='Leo').length,5)
  assert.equal(calls.filter(([,n])=>n==='Nia').length,4)
  const before=calls.length
  for(let ms=5000;ms<5080;ms+=15)tick(ms)
  assert.equal(calls.length-before,2)
})
test('disabling visual history cancels pending reads even after re-enabling',async()=>{
  const wait=Promise.withResolvers()
  const {s,tick,mem}=setup({capture:()=>wait.promise})
  tick(0)
  s.settings.motion='list';tick(15)
  s.settings.motion='both'
  wait.resolve(jpeg('old'));await Promise.resolve()
  assert.equal(mem.stats().frames,0)
})
