import test from 'node:test'
import assert from 'node:assert/strict'
import {worker} from './fixtures/astra-worker.mjs'
import {socketFixture} from './fixtures/socket-fixture.mjs'
import {connect} from '../web/remote.js'
import {budget,veil} from '../web/mind.js'
import {worldSpeed} from '../web/pace.js'
import {spend} from '../web/powers.js'
import {settings as allowlist} from '../web/god.js'

const sim='world.sim',sky='world.sky',settings='world.settings'
const id=()=>crypto.randomUUID()
const closeTo=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} vs ${expected}`)
const replies=r=>r.packets.filter(p=>p.startsWith('X')).map(p=>JSON.parse(p.slice(1)))
const last=r=>replies(r).at(-1)[1]
const watch=async r=>{
  await r.send('attach');await r.tick()
  return r.packets.filter(p=>p.startsWith('A')).map(p=>JSON.parse(p.slice(1))).filter(p=>p.full).at(-1).engineId
}

async function owner(t,options){
  const r=await worker(t,options),s=await r.boot(),epoch=await watch(r)
  const clientId=id(),route=id()
  async function read(scope=sim,unresolved=[]){
    await r.send('settings.read',{readId:id(),scope,clientId,unresolved},route,'D')
    return last(r)['settings.read']
  }
  function command(base,patch,extra={}){
    return ['settings.apply',{scope:base.scope,opId:id(),clientId,ownerEpoch:epoch,
      expectedRevision:base.revision,deadline:base.deadline,mode:'apply',patch,...extra},route,'D']
  }
  async function apply(base,patch,extra={}){
    const cmd=command(base,patch,extra)
    await r.send(...cmd);await r.tick()
    const ack=last(r)['settings.ack']
    assert.equal(ack.opId,cmd[1].opId)
    return ack
  }
  return {r,s,read,command,apply}
}

// Exercise both real browser adapters and the real worker. Python tests cover
// authentication and routing in the relay between these two wire fixtures.
async function windows(t,run){
  const {r,s}=await owner(t,{probe:true})
  let epoch=r.packets.filter(p=>p.startsWith('A')).map(p=>JSON.parse(p.slice(1))).find(p=>p.full).engineId
  await socketFixture(async f=>{
    const a=connect('synthetic',{feed:'D'}),b=connect('synthetic',{feed:'D'})
    await f.turn()
    const seen=new Map(),routes=new Map()
    function attach(line){
      line.open();f.full(line,s.time,epoch)
      seen.set(line,1);routes.set(line,id())
    }
    f.sockets.forEach(attach)
    const commands=line=>line.sent.slice(1).map(packet=>JSON.parse(packet))
    const wire=async(line,command)=>r.send(...command,routes.get(line),'D')
    async function forward(line){
      const out=line.sent.slice(seen.get(line)).map(packet=>JSON.parse(packet))
      seen.set(line,line.sent.length)
      for(const cmd of out)await wire(line,cmd)
      return out
    }
    let offset=replies(r).length
    function deliver(keep=()=>true){
      const out=replies(r).slice(offset)
      offset+=out.length
      for(const [route,packet] of out){
        const line=[...routes].find(([_,token])=>token===route)?.[0]
        if(line&&keep(packet))line.packet(packet)
      }
      return out.map(([,packet])=>packet)
    }
    async function replace(){
      await r.restart()
      epoch=await watch(r)
    }
    try{await run({r,s,a,b,f,attach,forward,deliver,commands,wire,replace})}
    finally{a.dispose();b.dispose()}
  })
}

test('pause and resume commit after one boundary, and 10 paused boundaries advance neither active ticks nor time',async t=>{
  const {r,s,read,apply}=await owner(t,{probe:true})
  const initial=await read(),before=[r.activeTicks(),s.time]
  const stop=await apply(initial,{paused:true})
  assert.equal(stop.appliedTick-initial.ownerTick,1)
  assert.deepEqual(stop.effective,{paused:true})
  const stopped=await read()
  assert.equal(stopped.active.paused,true)
  const beat=r.beat()
  for(let i=0;i<10;i++)await r.tick(300)
  assert.equal(r.beat()-beat,10)
  assert.deepEqual([r.activeTicks(),s.time],before)
  const admission=await read()
  const go=await apply(admission,{paused:false})
  assert.equal(go.appliedTick-admission.ownerTick,1)
  assert.equal((await read()).active.paused,false)
  assert.deepEqual([r.activeTicks(),s.time],before)
  await r.tick()
  assert.equal(r.activeTicks(),before[0]+1)
  closeTo(s.time-before[1],.02)
  t.diagnostic('Pause and resume each committed after 1 boundary. Across pause: 10 scheduler boundaries, 0 active ticks.')
})

test('twenty slider intents commit twice and pace measures 4× for twenty ticks; old replies cannot change read-back',t=>windows(t,async w=>{
  const {r,s,a,f,forward,deliver,commands}=w,line=f.sockets[0]
  const samples=[]
  const unlisten=a.settings.onChange(sim,data=>samples.push(data))
  const initial=a.settings.read(sim)
  await forward(line);deliver()
  const base=await initial
  const apply=value=>a.settings.apply(sim,{speed:value},{expectedRevision:base.revision})
  const first=apply(2)
  await forward(line)
  assert.equal(s.settings.speed,1)
  await r.tick()
  const [firstPacket]=deliver(()=>false)
  const burst=Array.from({length:19},(_,i)=>apply(2+(i+1)*2/19))
  assert.equal(commands(line).filter(c=>c[0]==='settings.apply').length,1)
  line.packet(firstPacket)
  const firstAck=await first
  assert.equal(firstAck.appliedTick-base.ownerTick,1)
  await forward(line)
  const [oldSnapshot]=deliver()
  assert.equal(oldSnapshot['settings.read'].active.speed,2)
  await forward(line);await r.tick();deliver()
  assert.equal((await burst.at(-1)).revisionAfter,base.revision+2)
  assert.ok((await Promise.all(burst.slice(0,-1))).every(result=>result.code==='superseded'))
  await forward(line);deliver()
  assert.equal(samples.at(-1).active.speed,4)
  const accepted=samples.length
  line.packet(firstPacket);line.packet(oldSnapshot)
  assert.equal(samples.length,accepted)
  assert.equal(samples.at(-1).revision,base.revision+2)
  assert.equal(commands(line).filter(c=>c[0]==='settings.apply').length,2)
  const at=s.time,wall=r.now()
  for(let i=0;i<20;i++)await r.tick()
  const ratio=(s.time-at)/((r.now()-wall)/1000)
  closeTo(ratio,4)
  unlisten()
  t.diagnostic(`Speed probe: ${ratio.toFixed(6)} simulated seconds per real second over 20 ticks.`)
}))

test('a coalesced toggle already reflected in read-back produces no second apply',t=>windows(t,async ({r,a,f,forward,deliver,commands})=>{
  const [line]=f.sockets
  const initial=a.settings.read(sim)
  await forward(line);deliver()
  const {revision}=await initial,options={expectedRevision:revision}
  const first=a.settings.apply(sim,{paused:true},options)
  const off=a.settings.apply(sim,{paused:false},options)
  const last=a.settings.apply(sim,{paused:true},options)
  await forward(line);await r.tick();deliver()
  assert.equal((await first).code,'applied')
  await forward(line);deliver()
  assert.equal((await off).code,'superseded')
  assert.equal((await last).code,'unchanged')
  assert.equal(commands(line).filter(c=>c[0]==='settings.apply').length,1)
}))

test('both private windows see the first writer win, including a legacy setting sent during admission',t=>windows(t,async w=>{
  const {r,s,a,b,f,forward,deliver}=w,[left,right]=f.sockets
  for(const legacy of [false,true]){
    const before=[a.settings.read(sim),b.settings.read(sim)]
    await forward(left);await forward(right);deliver()
    const [one,two]=await Promise.all(before),options={expectedRevision:one.revision}
    assert.equal(one.revision,two.revision)
    const value=legacy?4:2
    const winner=legacy?null:a.settings.apply(sim,{speed:value},options)
    if(winner){await forward(left);await r.tick();deliver()}
    const loser=b.settings.apply(sim,{speed:3},options)
    await forward(right)
    if(legacy)await r.send('setting','speed',String(value))
    await r.tick();deliver()
    if(winner)assert.equal((await winner).code,'applied')
    const stale=await loser
    assert.deepEqual([stale.code,stale.revisionAfter,stale.appliedTick],
      ['stale_revision',one.revision+1,null])
    assert.equal(s.settings.speed,value)
    const after=[a.settings.read(sim),b.settings.read(sim)]
    await forward(left);await forward(right);deliver()
    for(const state of await Promise.all(after))assert.deepEqual([state.revision,state.active.speed],[one.revision+1,value])
  }
}))

test('invalid and stale writes leave the world, revision, pace and clean save flag unchanged',async t=>{
  const {r,s,read,apply}=await owner(t,{saveReply:row=>({ok:true,json:async()=>({revision:row.revision+1})})})
  await r.send('pause',true)
  await r.send('save')
  assert.equal(r.saves.length,1)
  const base=await read(),state=JSON.stringify(s),pace=worldSpeed(s)
  const invalid=await apply(base,{speed:'fast'})
  const stale=await apply(base,{speed:3},{expectedRevision:base.revision-1})
  for(const [ack,code] of [[invalid,'invalid_value'],[stale,'stale_revision']]){
    assert.deepEqual([ack.code,ack.revisionAfter,ack.appliedTick,ack.effective],[code,base.revision,null,{}])
  }
  await r.tick(15100)
  assert.equal(r.saves.length,1,'a dirty paused worker would have autosaved by now')
  assert.equal(JSON.stringify(s),state)
  assert.equal(worldSpeed(s),pace)
  assert.equal((await read()).revision,base.revision)
  const normalized=await apply(await read(),{speed:99})
  assert.deepEqual(normalized.effective,{speed:10})
  assert.equal((await read()).active.speed,10)
  await r.tick(20)
  assert.equal(r.saves.length,2,'the successful persisted edit makes the same paused worker dirty')
})

test('sky changes publish together, refresh sun at admission boundary while paused, and roll back preparation errors',async t=>{
  const {r,s,read,apply}=await owner(t)
  const first=await apply(await read(sky),{hour:5,rate:0,sync:false})
  assert.equal(first.code,'applied')
  await apply(await read(),{paused:true})
  const base=await read(sky),snapshot=JSON.stringify(s.sky),heavy=s.heavy,sun=s.sky.sun.alt
  for(const [patch,code] of [[{hour:12,weather:'moon cheese'},'invalid_value'],
    [{hour:12,sync:true},'dependency_conflict'],[{stay:true},'dependency_conflict']]){
    const ack=await apply(base,patch)
    assert.equal(ack.code,code)
    assert.equal(JSON.stringify(s.sky),snapshot)
    assert.equal(s.heavy,heavy)
  }
  // A throw in the second, otherwise valid field's preparation.
  const host=r.owner().host,prepare=host.prepareSettings
  host.prepareSettings=(scope,patch)=>prepare(scope,new Proxy(patch,{get(target,key){
    if(key==='weather')throw Error('fixture preparation failure')
    return target[key]
  }}))
  const failed=await apply(base,{hour:12,weather:'rain',stay:true})
  host.prepareSettings=prepare
  assert.equal(failed.code,'unavailable')
  assert.equal(JSON.stringify(s.sky),snapshot)
  assert.equal((await read(sky)).revision,base.revision)
  const noon=await apply(base,{hour:12,weather:'rain',stay:true,lights:'cozy'})
  assert.equal(noon.revisionAfter,base.revision+1)
  assert.equal(noon.effective.until,s.time+1e9)
  assert.equal(noon.effective.hour,12)
  assert.equal(noon.effective.lights,'cozy')
  assert.equal(noon.effective.stay,true)
  assert.ok(s.sky.sun.alt>sun+10,`sun changed at the boundary: ${sun}° to ${s.sky.sun.alt}°`)
  assert.equal(s.heavy,heavy+1)
  assert.equal((await read()).active.paused,true)
  await apply(await read(),{paused:false})
  const evening=await apply(await read(sky),{hour:20})
  assert.equal(evening.code,'applied')
  assert.ok(s.sky.sun.alt<sun+10)
})

test('boolean, number and object keys change real owner consumers and wishes remains legacy-only',async t=>{
  const {r,s,read,apply}=await owner(t)
  await apply(await read(),{paused:true})
  const base=await read(settings)
  assert.deepEqual(Object.keys(base.active).sort(),Object.keys(allowlist).filter(k=>k!=='speed').sort())
  const model={room:64000,slots:2},m=s.minds.Leo.mood
  s.place.name='Synthetic Town'
  assert.equal(veil(s,'Synthetic Town'), 'home')
  assert.equal(budget(s,model),61200)
  const energy=m.energy
  assert.equal(spend(s,'Leo','jump').ok,true)
  assert.equal(m.energy,energy-1)
  const ack=await apply(base,{hidePlace:false,memory:2.2,powers:{jump:false},freeEnergy:true})
  assert.equal(ack.code,'applied')
  assert.deepEqual(ack.effective.powers,{...base.active.powers,jump:false})
  assert.equal(veil(s,'Synthetic Town'),'Synthetic Town')
  assert.equal(budget(s,model),6800)
  assert.equal(spend(s,'Leo','jump').disabled,true)
  assert.equal(spend(s,'Leo','highJump').cost,0)
  const focus=m.focus
  assert.equal(spend(s,'Leo','thought').cost,8)
  assert.equal(m.focus,focus-8)
  const current=await read(settings)
  assert.equal((await apply(current,{wishes:'always'})).code,'no_effect')
  assert.equal((await apply(current,{powers:{arbitrary:true}})).code,'invalid_value')
  assert.equal((await read(settings)).revision,current.revision)
  await r.send('setting','wishes','always')
  assert.equal((await read(settings)).active.wishes,'always')
})

test('clock progression keeps the sky revision; external weather, expiry, legacy hour and reset advance it',async t=>{
  const {r,s,read,apply}=await owner(t)
  const base=await read(sky)
  await apply(base,{hour:6,rate:3})
  const morning=await read(sky)
  await r.tick()
  const later=await read(sky)
  closeTo(later.active.hour-morning.active.hour,.02/60*3)
  assert.equal(later.revision,morning.revision)
  r.owner().life.request({kind:'weather',idea:'rain'})
  const rain=await read(sky)
  assert.equal(rain.revision,later.revision+1)
  assert.equal(rain.active.weather,'rain')
  r.owner().life.request({kind:'weather',idea:'rain'})
  assert.equal((await read(sky)).revision,rain.revision,'same weather and same expiry')
  await r.tick()
  r.owner().life.request({kind:'weather',idea:'rain'})
  const renewed=await read(sky)
  assert.equal(renewed.revision,rain.revision+1)
  assert.ok(renewed.active.until>rain.active.until)
  s.time=renewed.active.until+.1
  await r.tick()
  const dry=await read(sky)
  assert.deepEqual([dry.revision,dry.active.weather,dry.active.until],[renewed.revision+1,'clear',0])
  await r.send('sky',{hour:8})
  assert.equal((await read(sky)).revision,dry.revision+1)
  await r.send('reset','Environment')
  assert.equal((await read(sky)).revision,dry.revision+2)
})

test('a dropped receipt reconnects by read and recovers the original commit without resending',t=>windows(t,async w=>{
  const {r,a,f,attach,forward,deliver,commands}=w,[line]=f.sockets
  const start=a.settings.read(sim)
  await forward(line);deliver()
  const base=await start
  const result=a.settings.apply(sim,{speed:3},{expectedRevision:base.revision})
  await forward(line);await r.tick()
  const [original]=deliver(()=>false)
  f.fire(5000) // Timeout starts reconciliation without sending a replacement write.
  const held=a.settings.apply(sim,{speed:3},{expectedRevision:base.revision})
  assert.equal(commands(line).filter(c=>c[0]==='settings.apply').length,1)
  line.close()
  const fresh=await f.retry()
  attach(fresh)
  assert.equal(commands(fresh)[0][0],'settings.read')
  line.packet(original)
  await forward(fresh)
  const [packet]=deliver(),read=packet['settings.read']
  assert.equal(read.ops[0].status,'terminal')
  assert.deepEqual(await result,original['settings.ack'])
  assert.equal((await held).code,'unchanged')
  assert.deepEqual([read.revision,read.active.speed],[base.revision+1,3])
  assert.deepEqual(commands(fresh).map(c=>c[0]),['settings.read'])
}))

test('a never-seen write is sealed before its delayed packet can reach the worker',t=>windows(t,async w=>{
  const {r,s,a,f,attach,forward,deliver,commands,wire}=w,[line]=f.sockets
  const start=a.settings.read(sim)
  await forward(line);deliver()
  const base=await start
  const result=a.settings.apply(sim,{speed:3},{expectedRevision:base.revision})
  const delayed=commands(line).at(-1)
  line.close()
  const fresh=await f.retry()
  attach(fresh);await forward(fresh)
  const [recovered]=deliver()
  assert.equal(recovered['settings.read'].ops[0].status,'not_seen')
  assert.equal((await result).code,'not_seen')
  await wire(line,delayed)
  await r.tick()
  const [late]=deliver()
  assert.equal(late['settings.ack'].code,'expired')
  assert.equal(s.settings.speed,1)
  assert.deepEqual(commands(fresh).map(c=>c[0]),['settings.read'])
}))

test('a new worker makes a missing outcome unknown and requires a fresh user intent',t=>windows(t,async w=>{
  const {r,a,f,attach,forward,deliver,commands,replace}=w,[line]=f.sockets
  const start=a.settings.read(sim)
  await forward(line);deliver()
  const base=await start
  const result=a.settings.apply(sim,{speed:3},{expectedRevision:base.revision})
  const draft=a.settings.apply(sim,{speed:4},{expectedRevision:base.revision})
  await forward(line);await r.tick();deliver(()=>false)
  line.close()
  const fresh=await f.retry()
  await replace()
  attach(fresh);await forward(fresh)
  const [packet]=deliver(),read=packet['settings.read']
  assert.notEqual(read.ownerEpoch,base.ownerEpoch)
  assert.equal(read.active.speed,1)
  assert.equal((await result).code,'outcome_unknown')
  assert.equal((await draft).code,'outcome_unknown')
  assert.deepEqual(commands(fresh).map(c=>c[0]),['settings.read'])
}))

test('a timeout read that finds a queued write waits for the original operation',t=>windows(t,async w=>{
  const {r,a,f,forward,deliver,commands}=w,[line]=f.sockets
  const start=a.settings.read(sim)
  await forward(line);deliver()
  const base=await start
  const result=a.settings.apply(sim,{speed:3},{expectedRevision:base.revision})
  await forward(line)
  f.fire(5000)
  await forward(line)
  const [queued]=deliver()
  assert.equal(queued['settings.read'].ops[0].status,'queued')
  await r.tick()
  const [original]=deliver(()=>false)
  f.fire(1000)
  await forward(line)
  const [terminal]=deliver()
  assert.equal(terminal['settings.read'].ops[0].status,'terminal')
  assert.deepEqual(await result,original['settings.ack'])
  assert.equal(commands(line).filter(c=>c[0]==='settings.apply').length,1)
}))

test('the ledger binds identity and payload, enforces the deadline at commit and forgets expired history',async t=>{
  const {r,s,read,command,apply}=await owner(t)
  await apply(await read(),{paused:true})
  const base=await read(),cmd=command(base,{speed:2})
  await r.send(...cmd);await r.tick()
  const ack=last(r)['settings.ack']
  await r.send(...cmd)
  assert.deepEqual(last(r)['settings.ack'],ack)
  await r.send(cmd[0],{...cmd[1],patch:{speed:3}},...cmd.slice(2))
  assert.equal(last(r)['settings.ack'].code,'id_conflict')
  const lookup={opId:cmd[1].opId,ownerEpoch:cmd[1].ownerEpoch,deadline:cmd[1].deadline}
  await r.send('settings.read',{readId:id(),scope:sim,clientId:id(),unresolved:[lookup]},id(),'D')
  assert.deepEqual(last(r)['settings.read'].ops,[{opId:lookup.opId,status:'outcome_unknown'}])
  const current=await read(),late=command(current,{speed:9})
  await r.send(...late);await r.tick(120001)
  assert.equal(last(r)['settings.ack'].code,'expired')
  assert.equal(s.settings.speed,2)
  assert.equal((await read()).revision,current.revision)
  await r.tick(600000)
  assert.deepEqual((await read(sim,[lookup])).ops,[{opId:lookup.opId,status:'outcome_unknown'}])
})

test('an edit committed during an in-flight save is included before the explicit save confirms',async t=>{
  let complete
  const {r,read,apply}=await owner(t,{saveReply(row,count){
    const reply={ok:true,json:async()=>({revision:row.revision+1})}
    return count===1?new Promise(resolve=>{complete=()=>resolve(reply)}):reply
  }})
  await apply(await read(),{paused:true})
  const saving=r.send('save')
  await new Promise(setImmediate)
  const before=await read(settings)
  assert.equal((await apply(before,{title:'A newer title'})).code,'applied')
  assert.notEqual(r.saves[0].state.settings.title,'A newer title')
  complete()
  await saving
  assert.equal(r.saves.length,2)
  assert.equal(r.saves[1].state.settings.title,'A newer title')
  assert.equal(r.saves[1].revision,r.saves[0].revision+1)
})
