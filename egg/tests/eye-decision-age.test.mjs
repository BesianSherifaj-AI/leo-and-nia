import test from 'node:test'
import assert from 'node:assert/strict'
import {createPrivateEyeMemory} from '../web/eye-memory.js'
import {createWorld} from '../web/engine.js'

const names=['Leo','Nia']
const jpeg=ms=>'data:image/jpeg;base64,'+Buffer.from(String(ms)).toString('base64')
const at=image=>Number(Buffer.from(image.split(',')[1],'base64').toString())
const state=()=>({time:0,session:1,settings:{speed:1},people:{Leo:{x:0,z:0},Nia:{x:20,z:0}},minds:{Leo:{},Nia:{}}})

async function simulate(s,card,step,seconds=60,before){
  let ms=0,peak=0,overlaps=0
  const calls={Leo:[],Nia:[]},due=[]
  const mem=createPrivateEyeMemory(s,n=>{
    if(due.length)overlaps++
    calls[n].push(ms)
    const image=jpeg(ms)
    return new Promise(resolve=>{
      due.push({end:ms+card,finish:()=>resolve(image)})
      peak=Math.max(peak,due.length)
    })
  },{now:()=>ms})
  for(let i=0;ms<seconds*1000;i++){
    while(due.length&&due[0].end<=ms)due.shift().finish()
    s.time=ms/1000
    before?.(ms)
    mem.tick(names)
    await Promise.resolve()
    step?.(ms,i,mem,calls,()=>ms)
    for(let j=0;j<5;j++)await Promise.resolve()
    ms+=1000/60
  }
  return {calls,peak,overlaps}
}

for(const mode of ['still','walk','talk'])test('wide decision age during '+mode,async t=>{
  const s=state(),ages=[],waits=[]
  for(const p of Object.values(s.people)){
    if(mode==='walk')p.walk=1
    if(mode==='talk')p.speaking=true
  }
  const {calls,peak}=await simulate(s,60,(ms,i,mem,calls,now)=>{
    if(ms>3000&&ms<59500&&i%7===0)for(const n of names){
      mem.recent(n).then(({image})=>{
        waits.push(now()-ms)
        ages.push(now()-at(image))
      })
    }
  })
  const mean=a=>Math.round(a.reduce((x,y)=>x+y,0)/a.length)
  const lost=w=>Math.round(100*ages.filter(a=>a+w>=2000).length/ages.length)
  t.diagnostic(mode+' age mean/max '+mean(ages)+'/'+Math.round(Math.max(...ages))+' ms, losses at 1.5/1.7 s '+lost(1500)+'/'+lost(1700)+'%, added wait mean/max '+mean(waits)+'/'+Math.round(Math.max(...waits))+' ms, calls '+calls.Leo.length+'/'+calls.Nia.length+', peak '+peak)
  assert.equal(peak,1)
  assert.ok(calls.Leo.length+calls.Nia.length<=260)
  assert.ok(Math.abs(calls.Leo.length-calls.Nia.length)<=1)
  assert.equal(ages.length,970)
  if(mode==='still')assert.equal(Math.max(...waits),0)
  else{
    assert.equal(lost(1500),0)
    assert.ok(lost(1700)<30)
    assert.ok(mean(waits)<=25&&Math.max(...waits)<=140)
  }
})

for(const card of [200,300])test('slow readbacks leave room for a clap and keep both residents seeing at '+card+' ms',async t=>{
  const s=createWorld(),p=s.people.Leo,q=s.people.Nia
  Object.assign(p,{x:0,z:0,yaw:Math.PI/2})
  Object.assign(q,{x:1.4,z:0,yaw:-Math.PI/2})
  const starts=Array.from({length:30},(_,i)=>2000+i*1873)
  let index=0
  const {calls,overlaps}=await simulate(s,card,null,60,ms=>{
    if(ms>=starts[index]){
      p.action={op:'emote',target:'clap',t:0}
      index++
    }
    if(p.action){
      p.action.t=(ms-starts[index-1])/1000
      if(p.action.t>.6)p.action=null
    }
  })
  const hits=starts.filter(start=>calls.Nia.some(ms=>ms-start>=220&&ms-start<=420)).length
  const gaps=names.map(n=>Math.round(Math.max(...calls[n].slice(1).map((ms,i)=>ms-calls[n][i]))))
  t.diagnostic(card+' ms card, claps '+hits+'/'+starts.length+', calls '+calls.Leo.length+'/'+calls.Nia.length+', max gaps '+gaps.join('/')+' ms, overlapping starts '+overlaps)
  assert.ok(hits>=28)
  // The first ever read can cross the 240 ms stall guard before we know the card speed.
  assert.ok(overlaps<=(card>240?1:0))
  assert.ok(gaps.every(gap=>gap<1300))
  assert.ok(calls.Leo.length+calls.Nia.length<=260+starts.length)
})

test('a pending decision releases on clear, a missed sample or a stalled camera',async()=>{
  for(const cause of ['clear','miss','stall','late','stopped']){
    const s=state(),read=Promise.withResolvers()
    s.people.Leo.walk=1
    let ms=0,count=0
    const mem=createPrivateEyeMemory(s,()=>++count===1?Promise.resolve(jpeg(ms)):read.promise,{now:()=>ms})
    const tick=at=>{ms=at;s.time=ms/1000;mem.tick(['Leo'])}
    tick(0);ms=60;await Promise.resolve()
    tick(465)
    const one=mem.recent('Leo'),two=mem.recent('Leo')
    if(cause==='clear')mem.clear()
    if(cause==='miss')read.resolve(undefined)
    if(cause==='stall')tick(600)
    if(cause==='late'){ms=2000;s.time=2;read.resolve(undefined)}
    const views=await Promise.all([one,two])
    assert.deepEqual(views[0],views[1])
    assert.equal(views[0].image,cause==='clear'||cause==='late'?undefined:jpeg(0))
    assert.equal(count,2)
    if(cause==='miss'){
      tick(524);assert.equal(count,2)
      tick(525);assert.equal(count,3)
    }
  }
})

test('continuous gestures on a slow card do not starve the actor',async()=>{
  const s=createWorld(),p=s.people.Leo,q=s.people.Nia
  Object.assign(p,{x:0,z:0,yaw:Math.PI/2})
  Object.assign(q,{x:1.4,z:0,yaw:-Math.PI/2})
  const {calls,overlaps}=await simulate(s,500,null,10,()=>{
    p.action={op:'emote',target:'clap',t:.3}
  })
  assert.ok(overlaps<=1)
  for(const n of names){
    assert.ok(calls[n].length>=8)
    assert.ok(calls[n].slice(1).every((ms,i)=>ms-calls[n][i]<1700))
  }
})
