import test from 'node:test'
import assert from 'node:assert/strict'
import {worker} from './fixtures/astra-worker.mjs'
import {socketFixture} from './fixtures/socket-fixture.mjs'
import {connect} from '../web/remote.js'
import {budget,veil} from '../web/mind.js'
import {worldSpeed} from '../web/pace.js'
import {spend} from '../web/powers.js'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {createSettingsTransactions} from '../web/settings-transaction.js'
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
  const clientId=id(),route=id(),stamp=id()
  async function read(scope=sim,unresolved=[]){
    await r.send('settings.read',{readId:id(),scope,clientId,unresolved},route,'D',stamp)
    return last(r)['settings.read']
  }
  function command(base,patch,extra={}){
    return ['settings.apply',{scope:base.scope,opId:id(),clientId,ownerEpoch:epoch,
      expectedRevision:base.revision,deadline:base.deadline,mode:'apply',patch,...extra},route,'D',stamp]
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
    const seen=new Map(),routes=new Map(),stamps=new Map(),sessions=new Map()
    function attach(line){
      line.open();f.full(line,s.time,epoch)
      seen.set(line,1);routes.set(line,id())
    }
    f.sockets.forEach(attach)
    const commands=line=>line.sent.slice(1).map(packet=>JSON.parse(packet))
    async function wire(line,[kind,{resumeToken,...request}]){
      if(!stamps.has(line)){
        const token=sessions.has(resumeToken)?resumeToken:id()
        if(!sessions.has(token))sessions.set(token,id())
        stamps.set(line,sessions.get(token))
        line.packet({'settings.session':{resumeToken:token}})
      }
      await r.send(kind,request,routes.get(line),'D',stamps.get(line))
    }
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
    if(winner)await forward(left)
    const loser=b.settings.apply(sim,{speed:3},options)
    await forward(right)
    assert.equal(deliver().length,0,'both requests are admitted before the first boundary')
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
  const beforeRetry=replies(r).length
  await r.send(...cmd)
  assert.equal(replies(r).length,beforeRetry+1)
  assert.deepEqual(last(r)['settings.ack'],ack)
  await r.send(cmd[0],{...cmd[1],patch:{speed:3}},...cmd.slice(2))
  assert.equal(last(r)['settings.ack'].code,'id_conflict')
  const lookup={opId:cmd[1].opId,ownerEpoch:cmd[1].ownerEpoch,deadline:cmd[1].deadline}
  await r.send('settings.read',{readId:id(),scope:sim,clientId:id(),unresolved:[lookup]},id(),'D',id())
  assert.deepEqual(last(r)['settings.read'].ops,[{opId:lookup.opId,status:'outcome_unknown'}])
  const current=await read(),late=command(current,{speed:9})
  await r.send(...late);await r.tick(120001)
  assert.equal(last(r)['settings.ack'].code,'expired')
  assert.equal(s.settings.speed,2)
  assert.equal((await read()).revision,current.revision)
  await r.tick(600000)
  assert.deepEqual((await read(sim,[lookup])).ops,[{opId:lookup.opId,status:'outcome_unknown',leaseExpired:true}])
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

test('copied client and operation IDs cannot divert a queued receipt or recover its result',async t=>{
  const {r,read,command}=await owner(t)
  const base=await read(),cmd=command(base,{speed:3})
  const impostorRoute=id(),impostorStamp=id(),forward=(kind,body)=>r.send(kind,body,impostorRoute,'D',impostorStamp)
  const offset=replies(r).length
  await r.send(...cmd)
  await forward(cmd[0],cmd[1])
  assert.equal(replies(r).length,offset+1)
  assert.equal(last(r)['settings.ack'].code,'id_conflict')
  await r.tick()
  const packets=replies(r).slice(offset)
  assert.equal(packets.length,2)
  assert.equal(packets[1][0],cmd[2])
  assert.equal(packets[1][1]['settings.ack'].code,'applied')
  const op=cmd[1]
  for(const deadline of [op.deadline,op.deadline+1]){
    await forward('settings.read',{...op,readId:id(),unresolved:[{...op,deadline}]})
    assert.deepEqual(last(r)['settings.read'].ops,[{opId:op.opId,status:'outcome_unknown'}])
  }
  assert.equal((await read(sim,[op])).ops[0].status,'terminal')
})

test('a duplicate in the queue produces one commit and one receipt, then a terminal retry replies immediately',async t=>{
  const {r,read,command}=await owner(t)
  const base=await read(),cmd=command(base,{speed:3}),offset=replies(r).length
  await r.send(...cmd);await r.send(...cmd)
  assert.equal(replies(r).length,offset)
  await r.tick()
  assert.equal(replies(r).length,offset+1)
  const ack=last(r)['settings.ack']
  assert.deepEqual([ack.code,ack.revisionAfter],['applied',base.revision+1])
  await r.send(...cmd)
  assert.equal(replies(r).length,offset+2)
  assert.deepEqual(last(r)['settings.ack'],ack)
  await r.tick()
  assert.equal(replies(r).length,offset+2)
})

test('pending structured settings merge independent members and retain both callers',t=>windows(t,async ({r,a,f,forward,deliver,commands})=>{
  const [line]=f.sockets
  const initial=a.settings.read(settings)
  await forward(line);deliver()
  const {revision}=await initial,options={expectedRevision:revision}
  const first=a.settings.apply(settings,{voice:true},options)
  const jump=a.settings.apply(settings,{powers:{jump:false}},options)
  const fly=a.settings.apply(settings,{powers:{fly:false}},options)
  await forward(line);await r.tick();deliver()
  assert.equal((await first).code,'applied')
  await forward(line);deliver()
  const writes=commands(line).filter(([kind])=>kind==='settings.apply')
  assert.equal(writes.length,2)
  assert.deepEqual(writes[1][1].patch,{powers:{jump:false,fly:false}})
  await forward(line);await r.tick();deliver()
  for(const ack of await Promise.all([jump,fly])){
    assert.equal(ack.code,'applied')
    assert.deepEqual([ack.effective.powers.jump,ack.effective.powers.fly],[false,false])
  }
}))

test('the owner evaluates an equal sky rate and rejects an equal mixed pause batch',t=>windows(t,async ({r,a,f,forward,deliver,commands})=>{
  const [line]=f.sockets
  for(const [scope,lead,patch,code] of [[sky,{lights:'party'},{rate:1},'applied'],
    [sim,{paused:true},{paused:true,speed:1},'unsafe_batch']]){
    const initial=a.settings.read(scope)
    await forward(line);deliver()
    const {revision}=await initial,options={expectedRevision:revision}
    const first=a.settings.apply(scope,lead,options),second=a.settings.apply(scope,patch,options)
    await forward(line);await r.tick();deliver()
    assert.equal((await first).code,'applied')
    await forward(line);deliver()
    assert.deepEqual(commands(line).at(-1)[1].patch,patch)
    await forward(line);await r.tick();deliver()
    const ack=await second
    assert.equal(ack.code,code)
    if(scope===sky)assert.equal(ack.effective.sync,false)
    await forward(line);deliver()
  }
}))

test('an intent awaiting its first read is returned unsent when the worker changes',t=>windows(t,async ({a,f,attach,replace,forward,deliver,commands})=>{
  const [line]=f.sockets
  const draft=a.settings.apply(sim,{speed:6},{expectedRevision:0})
  assert.deepEqual(commands(line).map(([kind])=>kind),['settings.read'])
  line.close()
  const fresh=await f.retry()
  await replace();attach(fresh)
  await forward(fresh)
  assert.equal(deliver()[0]['settings.read'].active.speed,1)
  assert.deepEqual(commands(fresh).map(([kind])=>kind),['settings.read'])
  const result=await draft
  assert.equal(result.ok,false)
  assert.equal(result.message,'not sent: the world changed')
}))

test('a socket send failure leaves the intent unsent and bound to its original epoch',t=>windows(t,async ({a,f,forward,deliver,commands,attach,replace})=>{
  const [line]=f.sockets
  const initial=a.settings.read(sim)
  await forward(line);deliver()
  const base=await initial
  line.send=()=>{throw Error('fixture send failure')}
  const draft=a.settings.apply(sim,{speed:6},{expectedRevision:base.revision})
  line.close()
  const fresh=await f.retry()
  await replace();attach(fresh)
  const out=await forward(fresh)
  assert.deepEqual(out.map(([kind])=>kind),['settings.read'])
  assert.deepEqual(out[0][1].unresolved,[])
  deliver()
  assert.deepEqual(commands(fresh).map(([kind])=>kind),['settings.read'])
  assert.equal((await draft).message,'not sent: the world changed')
}))

test('an exception during motion commit rolls back state, seals the failure and leaves a paused save clean',async t=>{
  const {r,s,read,command}=await owner(t,{saveReply:row=>({ok:true,json:async()=>({revision:row.revision+1})})})
  await r.send('pause',true);await r.send('save')
  const base=await read(settings),state=JSON.stringify(s),host=r.owner().life,clear=host.clearEyes
  const op=command(base,{motion:{mode:'off'},memory:8}),offset=replies(r).length
  host.clearEyes=()=>{throw Error('fixture cache failure')}
  try{await r.send(...op);await r.tick()}
  finally{host.clearEyes=clear}
  assert.equal(replies(r).length,offset+1)
  const failed=last(r)['settings.ack']
  assert.deepEqual([failed.code,failed.effective,failed.appliedTick,failed.revisionAfter],
    ['unavailable',{},null,base.revision])
  assert.equal(JSON.stringify(s),state)
  const back=await read(settings,[op[1]])
  assert.deepEqual(back.ops,[{opId:op[1].opId,status:'terminal',ack:failed}])
  await r.send(...op)
  assert.deepEqual(last(r)['settings.ack'],failed)
  await r.tick(15100)
  assert.equal(r.saves.length,1)
})

test('a busy rejection seals the ID and returns the original failure after the queue drains',async t=>{
  const {r,s,read,command}=await owner(t)
  const base=await read(),first=command(base,{speed:1}),late=command(base,{speed:8})
  await r.send(...first);await r.send(...late)
  const failed=last(r)['settings.ack']
  assert.equal(failed.code,'busy')
  await r.tick()
  const offset=replies(r).length
  await r.send(...late)
  assert.equal(replies(r).length,offset+1)
  assert.deepEqual(last(r)['settings.ack'],failed)
  assert.deepEqual((await read(sim,[late[1]])).ops,[{opId:late[1].opId,status:'terminal',ack:failed}])
  await r.tick()
  assert.equal(s.settings.speed,1)
})

test('an ID rejected for the wrong epoch cannot be used with a corrected epoch',async t=>{
  const {r,s,read,command}=await owner(t)
  const base=await read(),[kind,body,...route]=command(base,{speed:8})
  const stale={...body,ownerEpoch:id()}
  await r.send(kind,stale,...route)
  const failure=last(r)['settings.ack'],offset=replies(r).length
  assert.equal(failure.code,'wrong_epoch')
  await r.send(kind,stale,...route)
  await r.send(kind,body,...route)
  await r.tick()
  assert.deepEqual(replies(r).slice(offset).map(([,packet])=>packet['settings.ack'].code),['wrong_epoch','id_conflict'])
  assert.equal(s.settings.speed,1)
})

test('invalid members and oversized encoded envelopes are rejected before any packet is sent',t=>windows(t,async ({a,f,forward,deliver,commands})=>{
  const [line]=f.sockets
  const initial=a.settings.read(settings)
  await forward(line);deliver()
  const {revision}=await initial,options={expectedRevision:revision}
  const count=commands(line).length
  for(const patch of [{memory:7,voice:undefined},{goal:{mode:'manual',now:undefined}},
    {memory:7,[Symbol('hidden')]:true},{memory:7,goal:{now:Infinity}},
    {language:'"'.repeat(2750),title:'"'.repeat(2750),goal:{label:'"'.repeat(2750)}}]){
    const result=a.settings.apply(settings,patch,options)
    assert.equal(commands(line).length,count)
    assert.equal((await result).code,'invalid_value')
  }
}))

test('a matching paused hour repairs legacy stale sun observations before saying unchanged',async t=>{
  const {r,s,read,apply}=await owner(t)
  await r.send('pause',true)
  await apply(await read(sky),{hour:4,rate:0})
  const dawn=s.sky.sun.alt
  await r.send('sky',{hour:12})
  const before=await read(sky)
  assert.equal(s.sky.seenHour,4)
  const noon=await apply(before,{hour:12})
  assert.deepEqual([noon.code,noon.revisionAfter,noon.effective.hour,noon.effective.seenHour],
    ['applied',before.revision+1,12,12])
  assert.ok(s.sky.sun.alt>dawn+10)
  assert.deepEqual(noon.effective.sun,s.sky.sun)
  const derived=await read(sky)
  const again=await apply(derived,{hour:12})
  assert.deepEqual([again.code,again.revisionAfter,again.effective.sun],['unchanged',derived.revision,derived.active.sun])
})

test('effective receipt values are sampled after the owner publishes them',async t=>{
  const {r,s,read,apply}=await owner(t)
  await r.send('pause',true)
  const host=r.owner().host,prepare=host.prepareSettings
  host.prepareSettings=(...args)=>{
    const candidate=prepare(...args)
    return {...candidate,commit(){candidate.commit();s.settings.speed=6}}
  }
  const receipt=await apply(await read(),{speed:4})
  assert.equal(receipt.effective.speed,6)
  assert.equal(receipt.effective.speed,(await read()).active.speed)
})

test('a current read ID cannot make a stale revision or sample overwrite the newest snapshot',t=>windows(t,async ({a,f,forward,deliver,commands})=>{
  const [line]=f.sockets,samples=[]
  const unlisten=a.settings.onChange(sim,row=>samples.push(row))
  try{
    const initial=a.settings.read(sim)
    await forward(line);deliver()
    const base=await initial
    for(const stale of [{revision:base.revision-1,sampleSeq:base.sampleSeq+1},{revision:base.revision,sampleSeq:base.sampleSeq}]){
      const waiting=a.settings.read(sim),readId=commands(line).at(-1)[1].readId
      const count=samples.length
      line.packet({'settings.read':{...base,...stale,readId,active:{speed:99,paused:false}}})
      assert.equal(samples.length,count)
      await forward(line);deliver()
      assert.equal((await waiting).active.speed,1)
      assert.equal(samples.length,count+1)
    }
  }finally{unlisten()}
}))

test('idle running and paused boundaries do no settings signature or sky serialization work',async t=>{
  const counters={boundary:0,signature:0,sky:0}
  globalThis.settingsFixtureCounters=counters
  const hooks=registerHooks({load(url,context,next){
    if(!url.includes('/worker.js?astra='))return next(url,context)
    const loaded=next(url,context)
    const source=loaded.source??readFileSync(new URL(url))
    const instrumented=(typeof source==='string'?source:Buffer.from(source).toString('utf8'))
      .replace('signature(scope){','signature(scope){globalThis.settingsFixtureCounters.signature++;')
      .replace('return JSON.stringify([rate,sync,weather,until,lights])','globalThis.settingsFixtureCounters.sky++;return JSON.stringify([rate,sync,weather,until,lights])')
      .replace('transactions?.boundary()','if(transactions){globalThis.settingsFixtureCounters.boundary++;transactions.boundary()}')
    return {...loaded,source:instrumented}
  }})
  t.after(()=>{hooks.deregister();delete globalThis.settingsFixtureCounters})
  const {r,s,read}=await owner(t)
  assert.deepEqual(counters,{boundary:0,signature:0,sky:0})
  await read(sky)
  assert.ok(counters.signature>0&&counters.sky>0,'instrumentation sees actual signing')
  for(const paused of [false,true]){
    if(paused)await r.send('pause',true)
    Object.assign(counters,{boundary:0,signature:0,sky:0})
    const offset=replies(r).length
    for(let i=0;i<100;i++)await r.tick(15)
    assert.deepEqual(counters,{boundary:100,signature:0,sky:0})
    assert.equal(replies(r).length,offset)
  }
  const before=await read(sky)
  const signing=counters.signature
  s.sky.lights='party'
  await r.tick(15)
  assert.equal(counters.signature,signing+1)
  assert.equal((await read(sky)).revision,before.revision+1)
})

test('the client renews an expired grant and still checks the revision before sending',t=>windows(t,async ({r,a,f,forward,deliver,commands})=>{
  const [line]=f.sockets
  const initial=a.settings.read(sim)
  await forward(line);deliver()
  const base=await initial
  await r.tick(120001)
  const pending=a.settings.apply(sim,{speed:7},{expectedRevision:base.revision})
  assert.equal(commands(line).at(-1)[0],'settings.read')
  await forward(line);deliver()
  const [kind,request]=commands(line).at(-1)
  assert.equal(kind,'settings.apply')
  assert.ok(request.deadline>base.deadline)
  assert.equal(request.expectedRevision,base.revision)
  await forward(line);await r.tick();deliver()
  assert.equal((await pending).code,'applied')
  await forward(line);deliver()
  await r.send('setting','speed',8);await r.tick(120001)
  const stale=a.settings.apply(sim,{speed:3},{expectedRevision:base.revision+1})
  assert.equal(commands(line).at(-1)[0],'settings.read')
  await forward(line);deliver()
  assert.equal((await stale).code,'stale_revision')
  assert.equal(commands(line).filter(([kind])=>kind==='settings.apply').length,1)
}))

function ledgerFixture(){
  let now=0,value=1
  const epoch=id(),replies=[]
  const tx=createSettingsTransactions({epoch,now:()=>now,available:()=>true,
    signature:()=>value,sample:()=>({speed:value}),
    prepare:(_,{speed})=>({keys:['speed'],commit:speed===value?null:()=>{value=speed}}),
    reply:(_,packet)=>replies.push(packet)})
  function client(){
    const stamp=id(),route=id()
    function read(unresolved=[]){
      tx.read({readId:id(),scope:sim,unresolved},route,'D',stamp)
      return replies.at(-1)['settings.read']
    }
    const {deadline,revision}=read()
    const op={scope:sim,ownerEpoch:epoch,deadline,expectedRevision:revision,opId:id(),mode:'apply',patch:{speed:2}}
    return {op,read,send:()=>tx.apply(op,route,'D',stamp)}
  }
  return {tx,client,replies,step:ms=>{now+=ms}}
}

test('the queue admits 64 operations, rejects the next and drains eight operations per boundary',()=>{
  const {tx,client,replies}=ledgerFixture()
  const clients=Array.from({length:65},client)
  clients.forEach(c=>c.send())
  const receipts=()=>replies.flatMap(p=>p['settings.ack']?[p['settings.ack']]:[])
  assert.deepEqual(receipts().map(row=>row.code),['busy'])
  for(let i=1;i<=8;i++){
    tx.boundary()
    assert.equal(receipts().length,1+8*i)
    assert.equal(receipts().at(-1).ownerTick,i)
  }
  clients.at(-1).send()
  assert.deepEqual(receipts().at(-1),receipts()[0])
})

test('ledger and grant bounds retain seals and fail closed through an overflowed grant',()=>{
  const {tx,client,replies,step}=ledgerFixture(),a=client()
  const seal=(owner,count)=>{
    for(let i=0;i<count;i+=8){
      const ops=owner.read(Array.from({length:Math.min(8,count-i)},()=>({...owner.op,opId:id()}))).ops
      assert.ok(ops.every(op=>op.status==='not_seen'))
    }
  }
  seal(a,4095)
  step(710000)
  const b=client()
  seal(b,1)
  b.send()
  assert.equal(replies.at(-1)['settings.ack'].code,'busy')
  step(10001)
  b.send();tx.boundary()
  assert.equal(replies.at(-1)['settings.ack'].code,'busy','available space cannot admit that delayed retry')
  assert.equal(client().op.deadline,null)
  step(120000)
  const fresh=client()
  fresh.send();tx.boundary()
  assert.equal(replies.at(-1)['settings.ack'].code,'applied')
  for(let i=0;i<4095;i++)assert.ok(client().op.deadline)
  assert.equal(client().op.deadline,null)
})
