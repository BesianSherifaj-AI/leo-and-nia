import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createPrivateEyeMemory} from '../web/eye-memory.js'
import {createWorld,enqueue,tick,owner} from '../web/engine.js'
import {sightLine} from '../web/senses.js'

const names=['Leo','Nia'],jpeg=k=>'data:image/jpeg;base64,'+Buffer.from(JSON.stringify(k)).toString('base64')
const decode=image=>JSON.parse(Buffer.from(image.slice('data:image/jpeg;base64,'.length),'base64').toString())
function state(){return {time:0,session:1,settings:{},people:{Leo:{},Nia:{}},minds:{Leo:{},Nia:{}}}}

async function rateRun(speed,speaking=false){
  const s=state();s.settings.speed=speed
  for(const p of Object.values(s.people)){p.walk=1;if(speaking)p.speaking=true}
  let now=0,serial=0
  const timers=[],decisions=[]
  const schedule=(delay,run)=>timers.push({at:now+delay,run})
  const mem=createPrivateEyeMemory(s,n=>{const shot={n,at:now,serial:++serial};return new Promise(resolve=>schedule(36+serial%28,()=>resolve(jpeg(shot))))},{
    now:()=>now,stitch:rows=>new Promise(resolve=>schedule(60,()=>resolve({image:rows.map(r=>r.image)})))
  })
  let ms=0,seed=94731
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
  let nextDecision=[3000,3000]
  while(ms<=60000){
    now=ms;s.time=now/1000*speed
    for(let i=timers.length-1;i>=0;i--)if(timers[i].at<=now)timers.splice(i,1)[0].run()
    mem.tick(names)
    await Promise.resolve()
    for(let i=0;i<names.length;i++)if(ms>=nextDecision[i]){
      const calledAt=now,n=names[i]
      const promise=mem.recent(n).then(result=>({n,result,calledAt}))
      decisions.push(promise);nextDecision[i]+=317
    }
    ms+=15+Math.floor(random()*7)
  }
  while(timers.length){
    now=Math.min(...timers.map(t=>t.at));s.time=now/1000*speed
    for(let i=timers.length-1;i>=0;i--)if(timers[i].at<=now)timers.splice(i,1)[0].run()
    await Promise.resolve()
  }
  const results=await Promise.all(decisions),four=results.filter(x=>Array.isArray(x.result.image)&&x.result.image.length===4).length
  const zero=results.filter(x=>!x.result.image).length
  const newestOldest=Math.max(...results.map(x=>x.result.image?x.calledAt-decode(Array.isArray(x.result.image)?x.result.image.at(-1):x.result.image).at:0))
  assert.ok(serial>=250&&serial<=260,'got '+serial+' pictures at '+speed+'x')
  assert.ok(four>=results.length*.98,'four-picture decisions '+four+'/'+results.length)
  assert.equal(zero,0,'empty decisions '+zero+'/'+results.length)
  assert.ok(newestOldest<=600,'newest picture age '+newestOldest+' ms')
  return `at ${speed}x: ${serial} camera calls; four-picture decisions ${four}/${results.length}; empty ${zero}; newest-picture age ${newestOldest} ms`
}
test('accelerated worlds keep four recent views through readback and stitching',async t=>{
  for(const speed of [1,3,10])t.diagnostic(await rateRun(speed))
  t.diagnostic(await rateRun(1,true))
})

test('undefined camera results release only that slot without errors or retry delay',async t=>{
  const s=state();let now=0,mode='empty'
  const mem=createPrivateEyeMemory(s,n=>mode==='empty'?undefined:mode==='promise-empty'?Promise.resolve(undefined):mode==='mixed'&&n==='Leo'?undefined:jpeg({n,at:now}),{now:()=>now})
  for(now=0;now<1000;now+=15){s.time=now/1000;mem.tick(names);await Promise.resolve()}
  assert.equal(mem.stats().captures,0);assert.equal(mem.stats().errors,0);assert.equal(mem.stats().frames,0)
  mode='promise-empty'
  for(now=1000;now<2000;now+=15){s.time=now/1000;mem.tick(names);await Promise.resolve()}
  assert.equal(mem.stats().captures,0);assert.equal(mem.stats().errors,0);assert.equal(mem.stats().frames,0)
  mode='mixed';mem.clear()
  for(now=2000;now<22000;now+=15){s.time=now/1000;mem.tick(names);await Promise.resolve()}
  const stats=mem.stats(),niaRate=stats.captures/(20000/465)
  assert.equal(mem.has('Leo'),false);assert.equal(mem.has('Nia'),true)
  assert.equal(stats.errors,0)
  assert.ok(niaRate>=.9&&niaRate<=1.1,'Nia captures '+stats.captures+' at '+niaRate.toFixed(3)+' per expected capture')
  t.diagnostic(`mixed camera: ${stats.captures} captures, ${stats.errors} errors, Nia rate ${niaRate.toFixed(3)} of expected`)
})

test('speed changes preserve both sides of the sampling window and clock jumps expire it',async()=>{
  const s=state();s.settings.speed=10;let now=0,serial=0
  const mem=createPrivateEyeMemory(s,()=>jpeg(++serial),{now:()=>now,stitch:rows=>({image:rows.map(r=>r.image)})})
  while(now<5000){s.time=now/1000*10;mem.tick(names);await Promise.resolve();now+=15}
  s.settings.speed=1
  for(const delay of [100,300]){
    now=5000+delay;s.time=50+delay/1000
    const result=await mem.recent('Nia')
    assert.equal(result.image.length,4,'four views '+delay+' ms after speed change; stats '+JSON.stringify(mem.stats()))
  }
  s.time+=30;assert.equal(mem.has('Leo'),false)
})

test('sampleEyes gates on sight before awake and scene state',async()=>{
  const source=await readFile(new URL('../web/worker.js',import.meta.url),'utf8')
  const start=source.indexOf('  function sampleEyes(n,urgent){'),open=source.indexOf('{',start)
  let depth=0,end=-1
  for(let i=open;i<source.length;i++){if(source[i]==='{')depth++;if(source[i]==='}'&&!--depth){end=i+1;break}}
  assert.ok(start>=0&&end>start)
  const sample=new Function('awake','scene','model','capture',`return (${source.slice(start,end).trim()})`)
  for(const model of [{sees:false},{}]){
    let calls=0;assert.equal(sample(true,{},model,()=>calls++)('Leo'),undefined);assert.equal(calls,0)
  }
  let args,calls=0
  assert.equal(sample(true,{}, {sees:true},(...a)=>{calls++;args=a;return 'jpeg'})('Leo'),'jpeg')
  assert.equal(calls,1);assert.equal(args[3].view,'moment');assert.equal(args[3].urgent,false)
  sample(true,{}, {sees:true},(...a)=>{args=a})('Leo',true);assert.equal(args[3].urgent,true)
  assert.equal(sample(false,{}, {sees:true},()=>{throw Error('called')})('Leo'),null)
})

async function runAction(kind,offset,speaking){
  const s=createWorld(),watch='Nia',actor='Leo',p=s.people[actor],q=s.people[watch]
  Object.assign(p,{x:0,z:0,yaw:Math.PI/2,held:'apple',hand:{x:0,y:1.1,z:0},speaking})
  Object.assign(q,{x:1.4,z:0,yaw:-Math.PI/2})
  Object.assign(s.items.apple,{x:0,y:1.1,z:0})
  assert.ok(sightLine(s,watch).sees({x:p.x,y:1.3,z:p.z},'Leo'),'Nia sees Leo chest')
  let now=0,releaseAt=null
  const timers=[]
  const snapshot=()=>({at:now,state:{action:p.action?{...p.action}:null,hand:{...p.hand},offer:p.offer,
    releaseAgo:releaseAt===null?null:now-releaseAt}})
  const mem=createPrivateEyeMemory(s,n=>{const shot=snapshot();return new Promise(resolve=>timers.push({at:now+45,resolve:()=>resolve(jpeg(shot))}))},
    {now:()=>now,stitch:async rows=>({image:rows.map(r=>r.image)})})
  const step=async()=>{
    for(let i=timers.length-1;i>=0;i--)if(timers[i].at<=now)timers.splice(i,1)[0].resolve()
    s.time=now/1000;tick(s,1/60)
    if(kind==='handover'&&p.offer===watch&&!q.action)enqueue(s,watch,[{op:'accept',target:actor}])
    if(kind==='throw'&&releaseAt===null&&owner(s,'apple')===null)releaseAt=now
    mem.tick(names)
    await Promise.resolve()
  }
  mem.tick(names)
  for(;now<offset;now+=1000/60)await step()
  if(kind==='throw')enqueue(s,actor,[{op:'throw',amount:5}])
  if(kind==='clap'){p.held=null;enqueue(s,actor,[{op:'emote',target:'clap',amount:1}])}
  if(kind==='handover')enqueue(s,actor,[{op:'give',target:watch}])
  let began=false,ended=false,steps=0
  while(steps++<240){
    now+=1000/60;await step()
    const action=p.action?.op
    began||=kind==='throw'?!!action:kind==='clap'?action==='emote':action==='give'
    if(kind==='throw'&&releaseAt!==null)break
    if(kind==='handover'&&owner(s,'apple')==='Nia'&&!q.action){ended=true;break}
    if(kind!=='throw'&&began&&(!action||kind==='handover'&&p.offer===watch)){ended=true;break}
  }
  assert.ok(began,kind+' started')
  if(kind==='throw')assert.ok(releaseAt!==null,kind+' released')
  else assert.ok(ended,kind+' ended in '+steps+' steps')
  const end=now,answers=[]
  for(const delay of [0,500,1000]){
    const until=end+delay
    while(now<until){now+=1000/60;await step()}
    const result=await mem.recent(watch)
    const snapshots=typeof result.image==='string'?[decode(result.image)]:(result.image||[]).map(decode)
    const shown=snapshots.some(f=>kind==='clap'?f.state.action?.op==='emote'&&f.state.hand.y>1.1:
      kind==='throw'?f.state.action?.op==='throw'&&f.state.action.t>.35||Number.isFinite(f.state.releaseAgo)&&f.state.releaseAgo>=0&&f.state.releaseAgo<250:
        f.state.action?.op==='give'&&f.state.action.extending&&f.state.action.t-(f.state.action.extendAt||0)>=.35||f.state.offer)
    answers.push({delay,shown,snapshots,stats:mem.stats()})
  }
  return answers
}

test('gesture clear moments reach pictures for every phase, delay, and speech state',async t=>{
  for(const kind of ['throw','clap','handover']){
    for(const speaking of [false,true]){
      const shown=[0,0,0]
      for(let i=0;i<50;i++){
        const answers=await runAction(kind,i*465/50,speaking)
        answers.forEach((answer,j)=>{if(answer.shown)shown[j]++;if(i===0&&j===0&&!answer.shown)t.diagnostic(JSON.stringify({snapshots:answer.snapshots,stats:answer.stats}))})
      }
      for(let j=0;j<3;j++){
        const delay=[0,500,1000][j]
        t.diagnostic(`${kind}, speaking ${speaking}, ${delay} ms: ${shown[j]}/50`)
        assert.equal(shown[j],50,`${kind} speaking ${speaking} at ${delay} ms`)
      }
    }
  }
})

test('hidden gestures cost no pictures and clear gestures stay under one extra per second',async t=>{
  async function count(clap,back=false,duration=10000){
    const s=createWorld(),p=s.people.Leo,q=s.people.Nia;Object.assign(p,{x:0,z:0,yaw:Math.PI/2});Object.assign(q,{x:1.4,z:0,yaw:back?Math.PI/2:-Math.PI/2})
    assert.equal(sightLine(s,'Nia').sees({x:p.x,y:1.3,z:p.z},'Leo'),!back)
    let now=0,calls=0
    const mem=createPrivateEyeMemory(s,()=>{calls++;return jpeg(calls)},{now:()=>now})
    for(;now<duration;now+=15){s.time=now/1000;if(clap&&now%500<15){p.action={op:'emote',target:'clap',t:.3}}else if(clap)p.action=null;mem.tick(names);await Promise.resolve()}
    return calls
  }
  assert.equal(await count(false),await count(true,true))
  const visibleClaps=await count(true,false),noClaps=await count(false,false)
  assert.ok(visibleClaps>noClaps,`visible claps ${visibleClaps} should exceed no claps ${noClaps}`)
  const calls=await count(true,false,60000)
  t.diagnostic(`60 s of repeated claps: ${calls} total pictures`)
  assert.ok(calls<=2*60000/465+60,'extra pictures exceed 60')
})

test('exposure adaptation uses elapsed time and the first moment gets a long catch-up',async()=>{
  const source=await readFile(new URL('../web/light.js',import.meta.url),'utf8')
  const scene=await readFile(new URL('../web/scene.js',import.meta.url),'utf8')
  const light=await import('../web/light.js')
  const step=light.adaptExposure(0.2,1.4,.465)
  let many=.2
  for(let i=0;i<31;i++)many=light.adaptExposure(many,1.4,.015)
  assert.ok(Math.abs(many-step)<1e-9)
  assert.ok(Math.abs(light.adaptExposure(.2,1.4,60)-1.4)<1e-6)
  assert.equal(light.adaptExposure(undefined,1.4,.4),1.4)
  assert.match(source,/exposure=adaptExposure\(exposure,desired,fullDt\)/)
  assert.match(source,/const fullDt=clamp\(dt\|\|1\/60,\.001,30\)/)
  assert.match(scene,/momentAt===undefined\?30:/)
})
