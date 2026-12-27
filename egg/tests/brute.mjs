import assert from 'node:assert/strict'
import {createWorld,enqueue,jointLimits,tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {floorAt,solidAt} from '../web/grid.js'
import {land} from '../web/places.js'
import {ops} from '../web/engine.js'
import {worldSnapshot,serializeSnapshot} from '../web/snapshot.js'
import {veil} from '../web/mind.js'
import {isMachine} from '../web/things.js'
import {gear} from '../web/workshop.js'
import {vehicleGear} from '../web/vehicle.js'
import {flight} from '../web/printer.js'

const args=process.argv.slice(2)
const option=(name,fallback)=>{
  const i=args.indexOf(name)
  return i<0?fallback:args[i+1]
}
const ranges=value=>{
  const out=[]
  for(const bit of String(value).split(',')){
    const match=/^(\d+)(?:-(\d+))?$/.exec(bit.trim())
    if(!match)throw Error('Bad seed range: '+bit)
    const a=Number(match[1]),b=Number(match[2]||match[1])
    if(b<a||b-a>10000)throw Error('Bad seed range: '+bit)
    for(let n=a;n<=b;n++)out.push(n)
  }
  return [...new Set(out)]
}
const seeds=ranges(option('--seeds','1-15'))
const hours=Number(option('--hours','0.0005'))
const steps=Number(option('--steps',String(Math.max(8,Math.ceil(hours*180)))))
const exactResidents=option('--residents',null)
if(args.includes('--help')){
  console.log('Usage: node egg/tests/brute.mjs [--seeds 1-15] [--hours 2] [--steps 360] [--residents 2-8]')
  process.exit(0)
}
assert.ok(Number.isFinite(hours)&&hours>0&&hours<=720,'hours must be between 0 and 720')
assert.ok(Number.isInteger(steps)&&steps>0&&steps<=100000,'steps must be a positive integer')

function rng(seed){
  let x=seed>>>0
  return ()=>{
    x=(x+0x6d2b79f5)|0
    let t=x
    t=Math.imul(t^(t>>>15),t|1)
    t^=t+Math.imul(t^(t>>>7),t|61)
    return ((t^(t>>>14))>>>0)/4294967296
  }
}
const pick=(r,list)=>list[Math.floor(r()*list.length)]
const now=()=>performance.now()

function numericScan(value,seen=new Set()){
  if(typeof value==='number'){
    assert.ok(!Number.isNaN(value),'world contains NaN')
    return
  }
  if(!value||typeof value!=='object'||seen.has(value))return
  seen.add(value)
  if(value instanceof Map){for(const v of value.values())numericScan(v,seen);return}
  if(value instanceof Set){for(const v of value)numericScan(v,seen);return}
  for(const key in value)numericScan(value[key],seen)
}

function engineDigest(s){
  const round=value=>Number.isFinite(value)?Math.round(value*1e4)/1e4:value
  const people=Object.fromEntries(Object.entries(s.people).map(([n,p])=>[n,{
    x:round(p.x),y:round(p.y),z:round(p.z),yaw:round(p.yaw),pitch:round(p.pitch),crouch:round(p.crouch),
    held:p.held,heldLeft:p.heldLeft,queue:p.queue.map(a=>({op:a.op,target:a.target,amount:round(a.amount)})),
    action:p.action&&{op:p.action.op,target:p.action.target,t:round(p.action.t)}
  }]))
  const items=Object.fromEntries(Object.entries(s.items).map(([id,p])=>[id,{x:round(p.x),y:round(p.y),z:round(p.z),vx:round(p.vx),vy:round(p.vy),vz:round(p.vz)}]))
  const things=(s.things||[]).map(t=>({id:t.id,x:round(t.x),y:round(t.y),z:round(t.z),yaw:round(t.yaw),on:t.on,rider:t.rider}))
  return JSON.stringify({time:round(s.time),people,items,things,blocks:s.grid.cells,lines:s.lines,paint:s.paint})
}

function wireBytes(s){
  const gearFor=t=>isMachine(t)?gear(s,t.id):t.vehicle?vehicleGear(t):t.big?{x:t.x,y:t.y,z:t.z,yaw:t.yaw,v:t.v,on:t.on,done:t.done}:{yaw:t.yaw,on:t.on,done:t.done}
  const snap=worldSnapshot(s,{printer:flight(s),gearFor})
  const wire='A'+veil(s,serializeSnapshot({full:true,snap}))
  return new TextEncoder().encode(wire).byteLength
}

function projection(s){
  return {
    time:s.time,
    people:Object.fromEntries(Object.entries(s.people).map(([n,p])=>[n,{x:p.x,y:p.y,z:p.z,yaw:p.yaw,pitch:p.pitch,crouch:p.crouch,held:p.held,heldLeft:p.heldLeft,action:p.action,queue:p.queue,joints:p.joints}])),
    items:s.items,
    sky:s.sky,
    lines2:s.lines2||[],
    wildlife:s.wildlife?{enabled:s.wildlife.enabled,list:s.wildlife.list.map(({id,kind,name,x,y,z,mode,hunger,sleep})=>({id,kind,name,x,y,z,mode,hunger,sleep})),food:s.wildlife.food.map(({id,kind,x,y,z,available})=>({id,kind,x,y,z,available}))}:null
  }
}

async function settle(){
  await new Promise(resolve=>setImmediate(resolve))
  await Promise.resolve()
}

function check(s,stats){
  numericScan(s)
  for(const n in s.people){
    const p=s.people[n]
    for(const key of ['x','y','z','yaw','pitch','crouch'])assert.ok(Number.isFinite(p[key]),n+' has invalid '+key)
    assert.ok(p.y>=-.025,n+' fell under ground: '+p.y)
    assert.ok(Math.hypot(p.x,p.z)<=land.edge+2,n+' left the valley')
    if(!p.air&&!p.flying&&!p.ride){
      const floor=floorAt(s,p.x,p.z,p.y)
      assert.ok(p.y>=floor-.025,n+' is below ground: '+p.y+' < '+floor)
    }
    assert.equal(solidAt(s,p.x,p.y+.72,p.z),false,n+' is inside a solid')
    assert.ok(p.queue.length<=64,n+' queue exceeded 64')
    if(p.queue.length&&!p.action&&!p.air&&!p.lower&&!p.fall&&!p.away&&!p.asleep)stats.queuedWait[n]=(stats.queuedWait[n]||0)+stats.lastWorldDt
    else stats.queuedWait[n]=0
    assert.ok((stats.queuedWait[n]||0)<60,n+' queue stopped for a minute without an active action')
    if(p.action){
      assert.ok(Number.isFinite(p.action.t)&&p.action.t>=0,n+' action clock is invalid')
      assert.ok(p.action.t<3600,n+' action lasted over an hour: '+p.action.op)
      stats.longestAction=Math.max(stats.longestAction,p.action.t)
    }
    for(const joint in p.joints||{}){
      const value=p.joints[joint]
      const range=jointLimits[joint]
      if(range)assert.ok(Number.isFinite(value)&&value>=range[0]-.01&&value<=range[1]+.01,n+' joint '+joint+' escaped its range')
    }
  }
  for(const n in s.minds){
    const m=s.minds[n]
    for(const key of ['energy','focus'])if(m.mood?.[key]!==undefined){
      const value=m.mood[key]
      assert.ok(Number.isFinite(value)&&value>=0&&value<=100,n+' '+key+' out of range: '+value)
    }
    assert.ok((m.pending||[]).length<=4,n+' pending list exceeded 4')
    assert.ok((m.tasks||[]).length<=200,n+' tasks exceeded 200')
    assert.ok((m.asks||[]).length<=100,n+' asks exceeded 100')
    assert.ok((m.practice||[]).length<=100,n+' practice exceeded 100')
    assert.ok((m.heard||[]).length<=12,n+' heard list exceeded 12')
    assert.ok((m.book||[]).length<=80,n+' book exceeded 80')
    assert.ok((m.story||[]).length<=160,n+' story exceeded 160')
    assert.ok((m.archivePending||[]).length<=160,n+' archive pending exceeded 160')
    assert.ok((m.longThoughts||[]).length<=6,n+' long thoughts exceeded 6')
    assert.ok((m.archiveRecall||[]).length<=5,n+' archive recall exceeded 5')
    assert.ok((m.today||[]).length<=24,n+' today list exceeded 24')
    assert.ok((m.long||[]).length<=40,n+' long list exceeded 40')
    for(const key of ['people','places','skills'])assert.ok((m.pages?.[key]||[]).length<=12,n+' pages.'+key+' exceeded 12')
    assert.equal((m.rowTimes||[]).length,(m.story||[]).length,n+' story time index drifted')
    assert.equal((m.rowFirstTimes||[]).length,(m.story||[]).length,n+' first story time index drifted')
    assert.equal((m.rowPrivate||[]).length,(m.story||[]).length,n+' story privacy index drifted')
  }
  assert.ok((s.chat||[]).length<=900,'chat exceeded 900')
  assert.ok((s.requests||[]).length<=40,'requests exceeded 40')
  assert.ok((s.lines2||[]).length<=Object.keys(s.minds).length*4+8,'speech queue exceeded its bound')
  for(const row of s.lines2||[])assert.ok(typeof row.text==='string'&&row.text.length<=320,'speech row was truncated or oversized')
  if(s.time>=stats.nextSnapshotAt){
    stats.snapshotBytes=Math.max(stats.snapshotBytes,wireBytes(s))
    stats.nextSnapshotAt=s.time+.03*(s.settings.speed||1)
    assert.ok(stats.snapshotBytes<=60*1024,'worker base snapshot exceeded 60 KB: '+stats.snapshotBytes)
  }
}

function fakeBrain(r,stats){
  return async(kind,context,first)=>{
    stats.brainCalls++
    stats.kinds[kind]=(stats.kinds[kind]||0)+1
    if(kind==='choose'){
      if(r()<.12){stats.invalidAnswers++;return null}
      stats.validAnswers++
      return {do:'nothing',posture:'keep',minutes:0}
    }
    if(kind==='hear'){
      const pickAnswer=r()
      if(pickAnswer<.14){stats.invalidAnswers++;return 'not JSON'}
      if(pickAnswer<.3){stats.validAnswers++;return {kind:'no'}}
      if(pickAnswer<.43){stats.validAnswers++;return {kind:'cannot',reason:'The target was outside reach.'}}
      if(pickAnswer<.58){stats.validAnswers++;return {kind:'talk',reply:'I choose to stay quiet.'}}
      stats.validAnswers++
      return {kind:'order',task:'wave once',steps:[{op:'wave'}],finished:true}
    }
    if(kind==='asked'){
      if(r()<.12){stats.invalidAnswers++;return {answer:'maybe-ish'}}
      stats.validAnswers++
      return {answer:r()<.5?'no':'yes, later'}
    }
    if(kind==='answer'){
      if(r()<.12){stats.invalidAnswers++;return {mode:'unknown-answer'}}
      stats.validAnswers++
      return {mode:'pass'}
    }
    if(kind==='togetherReply'){
      stats.validAnswers++
      return {mine:false}
    }
    if(r()<.08){stats.invalidAnswers++;return {mode:'unknown-choice'}}
    stats.validAnswers++
    return {mode:'pass'}
  }
}

function addCrew(host,s,count){
  for(let i=3;i<=count;i++)host.add({name:'R'+i})
  return Object.keys(s.minds)
}

function actionFor(r,names,n){
  const op=pick(r,ops)
  const target=pick(r,[...names,'cube','ball','table','bench','door','center','left','right'])
  const action={op,target,amount:Math.round((r()*4-2)*100)/100,seconds:Math.round((r()*5+1)*10)/10}
  if(op==='pose'){
    action.joint=pick(r,Object.keys(jointLimits))
    const [lo,hi]=jointLimits[action.joint]
    action.amount=lo+r()*(hi-lo)
  }
  if(op==='raise'){action.target=pick(r,['left','right']);action.amount=.6+r()*1.2}
  if(op==='take'){action.target='cube';action.hand=pick(r,['left','right'])}
  if(op==='drop'){action.target='cube';action.hand=pick(r,['left','right'])}
  if(op==='go'){
    action.to={x:(r()-.5)*4,z:(r()-.5)*5}
    action.near=.5+r()
  }
  if(op==='walk')action.amount=(r()-.5)*2
  if(op==='draw')action.points=[[0,0],[.2,.4],[.8,.6],[1,1]]
  if(op==='say')action.text='A complete, short sentence.'
  if(op==='greet'){action.to=pick(r,names.filter(q=>q!==n));action.kind='high five'}
  return action
}

async function runSeed(seed){
  const r=rng(seed),stats={seed,ticks:0,substeps:0,hostClicks:0,accepted:0,rejected:0,brainCalls:0,validAnswers:0,invalidAnswers:0,kinds:{},longestAction:0,snapshotBytes:0,nextSnapshotAt:0,privateChecks:0,roundTrips:0,queueSeen:0,queueMoves:0,queuedWait:{},tickMs:[],slowTicks:[]}
  const residents=exactResidents?(()=>{
    const m=/^(\d+)(?:-(\d+))?$/.exec(exactResidents)
    if(!m)throw Error('Bad --residents value')
    const low=Number(m[1]),high=Number(m[2]||m[1])
    if(low<2||high>8||high<low)throw Error('--residents must be between 2 and 8')
    return low+Math.floor(r()*(high-low+1))
  })():2+seed%7
  const s=createWorld(),model={ready:true,sees:false,room:24000,slots:8}
  const life=createLife(s,{brain:fakeBrain(r,stats),ready:()=>true,model:()=>model,demo:()=>false,engaged:()=>false,random:r,changed(){},monotonic:()=>performance.now()/1000})
  const host=god(s,life),names=addCrew(host,s,residents)
  for(const n of names)s.minds[n].initiative=true
  enqueue(s,'Leo',[{op:'wave'},{op:'salute'}])
  life.request({kind:'ask',user:'Viewer',idea:'Do you want to answer this question?',who:'Leo'})
  host.chat('Room','Please wave once.','Leo',true)
  let sealed=[]
  const startTime=s.time,targetTime=startTime+hours*3600,realStep=.015
  let i=0,frame=0,nextClick=startTime
  const progressEvery=Math.max(.25,hours/8)*3600
  let nextProgress=startTime+progressEvery
  host.set('speed',1)
  while(s.time<targetTime){
    if(frame&&frame%100===0)host.set('speed',pick(r,[10,10,10,5,2,1]))
    let clicked=false
    if(s.time>=nextClick&&i<steps){
      const n=pick(r,names),choice=Math.floor(r()*8)
      stats.hostClicks++;clicked=true
      if(choice<=2){
        const action=actionFor(r,names,n)
        try{enqueue(s,n,[action]);stats.accepted++}catch{stats.rejected++}
      }else if(choice===3){
        host.set('speed',pick(r,[.1,.25,.5,1,2,5,10]))
      }else if(choice===4){
        host.set('manner',pick(r,['ask','order']))
        const text='seed '+seed+' cycle '+i+': please do one small thing'
        host.chat('Room',text,n,true)
      }else if(choice===5){
        const marker='SEALED_'+seed+'_'+i
        host.chat(n,marker,n,true)
        sealed.push({marker,owner:n})
        stats.privateChecks++
      }else if(choice===6){
        host.teleport(n,{x:(r()-.5)*3,z:(r()-.5)*4})
      }else{
        const item=pick(r,['apple','ball','cube','book'])
        try{host.give(n,item)}catch{stats.rejected++}
      }
      i++
      nextClick=startTime+(hours*3600/steps)*i
    }
    const speed=s.settings.speed||1,worldDt=realStep*speed
    const before=Object.fromEntries(Object.entries(s.people).map(([n,p])=>[n,{queued:p.queue.length,t:p.action?.t}]))
    const roundTrip=clicked&&i%Math.max(1,Math.floor(steps/20))===0
    let loaded=null
    if(roundTrip){loaded=JSON.parse(JSON.stringify(s));upgrade(loaded)}
    const began=now()
    tick(s,worldDt)
    const duration=now()-began
    stats.tickMs.push(duration)
    if(duration>4)stats.slowTicks.push({ms:Number(duration.toFixed(3)),time:Number(s.time.toFixed(2)),speed,actions:Object.fromEntries(Object.entries(s.people).map(([name,p])=>[name,p.action?.op||null]))})
    stats.ticks++;stats.substeps+=Math.ceil(worldDt*60);stats.lastWorldDt=worldDt
    if(loaded){
      tick(loaded,worldDt)
      assert.equal(engineDigest(s),engineDigest(loaded),'a live continuation and JSON loaded continuation diverged at seed '+seed+' cycle '+i)
      stats.roundTrips++
    }
    life.step(realStep)
    for(const [name,p] of Object.entries(s.people)){
      const prev=before[name]
      if(prev?.queued||p.queue.length)stats.queueSeen++
      if(prev?.t!==undefined&&(p.action?.t>prev.t||prev.queued>p.queue.length||!p.action))stats.queueMoves++
    }
    if(clicked||frame%60===0)await settle()
    check(s,stats)
    if(stats.privateChecks&&frame%60===0)for(const {marker,owner} of sealed.slice(-10)){
      for(const other of names)if(other!==owner)assert.ok(!JSON.stringify(s.minds[other]).includes(marker),'private plan leaked from '+owner+' to '+other+' ('+marker+') at '+s.time.toFixed(2)+'s, frame '+frame)
      assert.ok(!(s.lines2||[]).some(row=>row.text.includes(marker)),'private text entered public speech')
      assert.ok(!s.caption?.text?.includes(marker),'private text entered the public caption')
    }
    if(s.time>=nextProgress){
      console.log('P15 seed '+seed+' '+((s.time-startTime)/3600).toFixed(2)+' world hours')
      nextProgress+=progressEvery
    }
    frame++
  }
  const sorted=stats.tickMs.sort((a,b)=>a-b),p99=sorted[Math.floor(Math.max(0,sorted.length-1)*.99)]||0
  stats.worldHours=Number(((s.time-startTime)/3600).toFixed(4))
  if(p99>=4){
    const steady=sorted.slice(60),steadyP99=steady.length?steady[Math.floor(Math.max(0,steady.length-1)*.99)]:null
    console.error('Seed performance',JSON.stringify({seed,worldHours:stats.worldHours,frames:sorted.length,p50Ms:Number((sorted[Math.floor((sorted.length-1)*.5)]||0).toFixed(3)),p95Ms:Number((sorted[Math.floor((sorted.length-1)*.95)]||0).toFixed(3)),p99Ms:Number(p99.toFixed(3)),steadyAfter60P99Ms:steadyP99==null?null:Number(steadyP99.toFixed(3)),snapshotBytes:stats.snapshotBytes,over4ms:stats.slowTicks.length,slowest:stats.slowTicks.sort((a,b)=>b.ms-a.ms).slice(0,4)}))
  }
  assert.ok(p99<4,'engine tick p99 '+p99.toFixed(3)+' ms at seed '+seed)
  assert.ok(stats.brainCalls>0,'fake brain was never called at seed '+seed)
  assert.ok((stats.kinds.choose||0)>0,'choose was not exercised at seed '+seed)
  assert.ok((stats.kinds.hear||0)>0,'hear was not exercised at seed '+seed)
  assert.ok((stats.kinds.answer||0)>0,'answer was not exercised at seed '+seed)
  assert.ok(stats.queueSeen>0,'no action queue was exercised at seed '+seed)
  assert.ok(stats.queueMoves>0,'the action queue never moved at seed '+seed)
  stats.p99Ms=Number(p99.toFixed(3))
  delete stats.tickMs;delete stats.slowTicks;delete stats.queuedWait;delete stats.lastWorldDt;delete stats.nextSnapshotAt
  return stats
}

const started=now(),results=[]
for(const seed of seeds)results.push(await runSeed(seed))
const elapsed=(now()-started)/1000
const totals=results.reduce((out,row)=>{
  for(const key of ['ticks','substeps','hostClicks','accepted','rejected','brainCalls','validAnswers','invalidAnswers','privateChecks','roundTrips'])out[key]=(out[key]||0)+row[key]
  out.p99Ms=Math.max(out.p99Ms||0,row.p99Ms)
  out.snapshotBytes=Math.max(out.snapshotBytes||0,row.snapshotBytes)
  out.queueSeen=(out.queueSeen||0)+row.queueSeen
  out.queueMoves=(out.queueMoves||0)+row.queueMoves
  return out
},{})
console.log(JSON.stringify({seeds,requestedHoursPerSeed:hours,stepsPerSeed:steps,totalWorldHours:Number(results.reduce((sum,row)=>sum+row.worldHours,0).toFixed(4)),elapsedSeconds:Number(elapsed.toFixed(2)),totals,perSeed:results.map(({seed,residents,worldHours,p99Ms,brainCalls,validAnswers,invalidAnswers,snapshotBytes,longestAction,queueSeen,queueMoves})=>({seed,residents,worldHours,p99Ms,brainCalls,validAnswers,invalidAnswers,snapshotBytes,longestAction:Number(longestAction.toFixed(2)),queueSeen,queueMoves}))},null,2))
