// MUTATION: egg/web/worker.js, line 249, old: const ready=()=>model.ready&&!paused&&!quitting&&!conflict&&socket.readyState===1&&(awake||eyesUnavailable(s)||!model.sees), new: const ready=()=>model.ready&&!quitting&&!conflict&&socket.readyState===1&&(awake||eyesUnavailable(s)||!model.sees)
// MUTATION: egg/web/life.js, line 2014, old: preempt(n);waiting[n]=[];s.minds[n].pending=[];cancelVoice(n), new: preempt(n);s.minds[n].pending=[];cancelVoice(n)
// MUTATION: egg/web/worker.js, line 547, old: stop(n){for(const k of n==='everyone'?crew():[n])if(s.minds[k])life.stop(k,30)},, new: stop(n){for(const k of n==='everyone'?crew():[])if(s.minds[k])life.stop(k,30)},
// MUTATION: egg/web/worker.js, line 106, old: for(const [id,q] of asked)if(name===undefined||q.name===name), new: for(const [id,q] of asked)if(name===undefined||false)
// MUTATION: egg/web/worker.js, line 282, old: if(e.conflict){conflict=true;paused=true;life.clearEyes()}, new: if(e.conflict){life.clearEyes()}
import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {createWorld} from '../web/engine.js'

// Send real host commands to worker.js. Only the browser, transport, storage
// and rendering boundaries are fixtures. No model answers are required.
let serial=0
async function worker(t,{legacy=false,saveReply,stageFeed,title}={}){
  const url=new URL('../web/worker.js?astra='+(++serial),import.meta.url).href
  const stubs={
    './scene.js':'export const createSceneAsync=()=>new Promise(()=>{})',
    './physics.js':'export const initPhysics=async()=>{}'
  }
  const hooks=registerHooks({resolve(name,context,next){
    const stub=context.parentURL===url&&stubs[name]
    return stub?{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true}:next(name,context)
  }})
  const packets=[],requests=[],saves=[]
  const record={revision:17}
  if(legacy){
    record.state=JSON.parse(JSON.stringify(createWorld()))
    delete record.state.arenaSite
    if(title)record.state.settings={...record.state.settings,title}
  }
  let socket,frame,now=0
  const globals={
    window:{},document:{getElementById:()=>new EventTarget(),createElement:()=>({})},
    performance:{now:()=>now},
    setInterval(fn,ms){if(ms===15)frame=fn;return 1},clearInterval(){},
    setTimeout(){return 1},clearTimeout(){},
    WebSocket:class{
      readyState=1
      constructor(){socket=this}
      send(packet){packets.push(packet)}
    },
    async fetch(path,options){
      requests.push(path)
      if(path==='/api/save'){
        saves.push(JSON.parse(options.body))
        if(saveReply)return saveReply(saves.at(-1),saves.length)
        return {ok:false,json:async()=>({error:'Revision conflict',conflict:true})}
      }
      if(path==='/api/stagefeed'&&stageFeed)return {ok:true,json:async()=>stageFeed(JSON.parse(options.body))}
      const status={isolated:true,provider:'local',ready:true,sees:false,generation:7,room:16384}
      return {ok:true,json:async()=>path==='/api/load'?record:path==='/api/status'?status:{}}
    }
  }
  const old=new Map()
  t.after(async()=>{
    if(socket){socket.readyState=3;socket.onclose?.()}
    await new Promise(resolve=>setImmediate(resolve))
    hooks.deregister()
    for(const [key,descriptor] of old){
      if(descriptor)Object.defineProperty(globalThis,key,descriptor)
      else delete globalThis[key]
    }
  })
  for(const [key,value] of Object.entries(globals)){
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key))
    Object.defineProperty(globalThis,key,{value,configurable:true,writable:true})
  }
  await import(url)
  async function boot(options){
    await window.boot('','',options)
    const {s}=window.egg
    Object.assign(s.settings,{auto:false,manner:'order',voice:false})
    for(const m of Object.values(s.minds))m.initiative=false
    return s
  }
  async function send(...args){
    await socket.onmessage({data:JSON.stringify(args)})
    await new Promise(setImmediate)
  }
  async function tick(){
    now+=20
    frame()
    await new Promise(setImmediate)
  }
  const questions=()=>packets.filter(p=>p.startsWith('T')).map(p=>JSON.parse(p.slice(1)))
  return {boot,send,tick,questions,packets,requests,saves,connected:()=>!!socket}
}

test('a private Order waits through pause and reaches the selected mind once on resume',async t=>{
  const r=await worker(t),s=await r.boot()
  await r.send('pause',true)
  const text='Please check the garden gate.'
  await r.send('chat','Nia',text,'Nia')
  await r.tick()
  assert.equal(r.questions().length,0)
  assert.equal(s.minds.Nia.tasks.length,0)
  await r.send('pause',false)
  await r.tick()
  await r.tick()
  assert.equal(r.questions().length,1)
  const [[,kind,c,generation]]=r.questions()
  assert.deepEqual([kind,c.name,c.text,c.channel,c.private,c.source,c.must,generation],
    ['hear','Nia',text,'Nia',true,'host',true,7])
})

test('Stop during pause discards the unsent order only for its recipient',async t=>{
  const r=await worker(t)
  await r.boot()
  await r.send('pause',true)
  for(const name of ['Leo','Nia'])await r.send('chat',name,'Check the garden gate.',name)
  await r.send('stop','Leo')
  await r.send('pause',false)
  await r.tick()
  await r.tick()
  assert.deepEqual(r.questions().map(([,kind,c])=>[kind,c.name]),[['hear','Nia']])
})

test('named Stop cancels the right outstanding model request without cancelling the other',async t=>{
  const r=await worker(t),s=await r.boot()
  for(const name of ['Leo','Nia'])await r.send('chat',name,'Check the garden gate.',name)
  const questions=r.questions()
  assert.deepEqual(questions.map(([,kind,c])=>[kind,c.name]),[['hear','Leo'],['hear','Nia']])
  const id=questions[1][0]
  await r.send('stop','Nia')
  assert.deepEqual(r.packets.filter(p=>p.startsWith('C')),['C'+id])
  await r.send('thought',id,{kind:'talk',reply:'Stale response'})
  assert.ok(!s.chat.some(row=>row.text==='Stale response'))
})

test('after a lost save reply the next edit is written before confirming and closing',async t=>{
  const r=await worker(t,{saveReply(row,count){
    if(count===1)throw Error('Reply lost after commit')
    const ack={revision:row.revision+1}
    if(count===2)Object.assign(ack,{duplicate:true,writeId:row.writeId})
    return {ok:true,json:async()=>ack}
  }}),s=await r.boot()
  await r.send('save')
  s.settings.title='after the lost reply'
  await r.send('quit')
  assert.deepEqual(r.saves.map(x=>x.revision),[17,17,18])
  const [lost,duplicate,fresh]=r.saves
  assert.ok(lost.writeId)
  assert.equal(duplicate.writeId,lost.writeId)
  assert.notEqual(fresh.writeId,lost.writeId)
  assert.equal(fresh.state.settings.title,'after the lost reply')
  assert.ok(r.requests.includes('/api/quit'))
})

test('a save conflict prevents further writes, decisions and quit on a stale revision',async t=>{
  const r=await worker(t),s=await r.boot()
  await r.send('save')
  const at=s.time
  await r.send('chat','Nia','Check the garden gate.','Nia')
  await r.tick()
  await r.send('save')
  await r.send('quit')
  assert.deepEqual(r.saves.map(row=>row.revision),[17])
  assert.equal(s.time,at)
  assert.equal(r.questions().length,0)
  assert.ok(!r.requests.includes('/api/quit'))
})

// Normal play upgrades in memory (next test). Strict callers require a
// confirmed write before opening a socket or exposing the migrated state.
test('a rejected strict migration cannot expose an old world for play',async t=>{
  const r=await worker(t,{legacy:true})
  await assert.rejects(r.boot({requireMigrationSave:true}),/Revision conflict/)
  assert.deepEqual(r.saves.map(row=>row.revision),[17])
  assert.equal(r.connected(),false)
})

test('an older world opens without a write, and its first refused save stops it',async t=>{
  const r=await worker(t,{legacy:true}),s=await r.boot()
  assert.ok(s.arenaSite!==undefined)
  assert.deepEqual(r.saves,[])
  await r.send('save')
  const at=s.time
  await r.tick()
  await r.send('save')
  assert.deepEqual(r.saves.map(row=>row.revision),[17])
  assert.equal(s.time,at)
})

test('a spoken private order keeps the recorded manner, acknowledges privately and leaves only a numeric audio cutoff on Stage',async t=>{
  const r=await worker(t),s=await r.boot()
  await r.send('attach')
  s.settings.manner='ask'
  const words='Inspect the private gate.',id=crypto.randomUUID()
  const packet=['chat','Nia',words,'Nia',{spoken:true,manner:'order',ref:72,recordedAt:0}]
  for(let i=0;i<2;i++)await r.send('deliver',id,{Nia:s.minds.Nia.residentId},packet)
  assert.deepEqual(r.questions().map(([,kind,c])=>[kind,c.name,c.quick.heard.map(q=>q.text),c.private,c.must]),[['quick','Nia',[words],true,true]])
  const feed=k=>r.packets.filter(p=>p.startsWith(k)).map(p=>JSON.parse(p.slice(1)))
  assert.deepEqual(feed('D').flatMap(p=>p.host?.heard?[p.host.heard]:[]),[{ref:72,did:'sent',who:['Nia'],unsure:false}])
  assert.deepEqual(feed('H').filter(p=>p.receipt===id).map(p=>p.ok),[true,true])
  await r.send('stop','Nia')
  await r.tick()
  const cut=feed('A').at(-1)?.snap.voiceCut
  assert.equal(typeof cut?.Nia,'number')
  for(const kind of ['A','S','P','H'])assert.doesNotMatch(JSON.stringify(feed(kind)),/Inspect the private gate|"heard":/)
  const stale=crypto.randomUUID()
  await r.send('deliver',stale,{Nia:s.minds.Nia.residentId},packet)
  assert.equal(feed('H').find(p=>p.receipt===stale)?.ok,false)
  assert.equal(r.questions().length,1)
  await r.send('save')
  assert.equal(Object.hasOwn(r.saves.at(-1).state,'voiceCut'),false)
  assert.equal(s.voiceCut.Nia,cut.Nia)
})

test('Stop after inference and before the continuation prevents a stale reply without clearing a newer command',async t=>{
  const r=await worker(t),s=await r.boot()
  await r.send('chat','Nia','Check the first gate.','Nia',{spoken:true,manner:'order',ref:1,recordedAt:0})
  const [[old]]=r.questions()
  // thought resolves the worker promise synchronously. Send Stop and a fresh order before its microtask runs.
  await Promise.all([
    r.send('thought',old,{way:'talk',wants:'words',kind:'talk',reply:'STALE_REPLY',remember:'STALE_MEMORY'}),
    r.send('stop','Nia'),
    r.send('chat','Nia','Check the second gate.','Nia','order')
  ])
  assert.ok(!r.packets.includes('C'+old),'The first inference had already returned.')
  assert.deepEqual(r.questions().map(([,kind,c])=>[kind,c.name,kind==='quick'?c.quick.heard[0].text:c.text]),[
    ['quick','Nia','Check the first gate.'],['hear','Nia','Check the second gate.']
  ])
  const next=r.questions()[1][0]
  assert.notEqual(old,next)
  await r.send('thought',old,{kind:'talk',reply:'STALE_DUPLICATE'})
  await r.send('thought',next,{kind:'talk',reply:'FRESH_REPLY'})
  await r.tick()
  assert.doesNotMatch(JSON.stringify([s.chat,s.caption,s.minds.Nia]),/STALE_/)
  assert.ok(s.chat.some(row=>row.text==='FRESH_REPLY'))
})

test('reconnecting restores private speech and diagnostics only to the host',async t=>{
  const r=await worker(t),s=await r.boot()
  await r.send('attach');await r.tick()
  await r.send('chat','Nia','PRIVATE_TRANSCRIPT','Nia',{spoken:true,manner:'order',ref:5})
  await r.send('detach')
  s.minds.Nia.error='PRIVATE_DIAGNOSTIC'
  const start=r.packets.length
  await r.send('attach');await r.tick()
  const after=r.packets.slice(start)
  const host=after.filter(p=>p[0]==='D').join('')
  assert.match(host,/PRIVATE_TRANSCRIPT/)
  assert.match(host,/PRIVATE_DIAGNOSTIC/)
  for(const channel of ['A','S','P'])assert.ok(after.some(p=>p[0]===channel),channel)
  assert.doesNotMatch(after.filter(p=>/^[ASPH]/.test(p)).join(''),/PRIVATE_TRANSCRIPT|PRIVATE_DIAGNOSTIC|"heard":/)
})

test('the blocked order, its source and Now agree in the host packet and never enter public packets',async t=>{
  const r=await worker(t),s=await r.boot()
  const text='PRIVATE_ORDER_TARGET',reason='PRIVATE_BLOCK_REASON'
  s.minds.Nia.tasks.push({id:68,from:'You',sourceKind:'owner',sourceName:'You',must:true,secret:true,status:'paused',manual:true,text,block:{reason}})
  s.minds.Nia.blockedOrder={id:68,results:s.minds.Nia.results||0}
  s.minds.Nia.orders.push({id:'w69',seq:69,given:69,text:'Quoted request',wish:'Wave from the stage',channel:'Room',
    must:true,viewer:'Mika',sourceKind:'stream',sourceName:'Mika',state:'waiting',due:s.time+90})
  await r.send('attach');await r.tick()
  const host=r.packets.filter(p=>p[0]==='D').map(p=>JSON.parse(p.slice(1)).host).findLast(h=>h?.minds)
  const q=host.minds.Nia
  const row=q.tasks.find(row=>row.id===68)
  assert.equal(row.text,text)
  assert.deepEqual(q.tasks.map(row=>[row.id,row.sourceKind,row.sourceName]),[['w69','stream','Mika'],[68,'owner','You']])
  assert.equal(row.status,'paused')
  assert.equal(row.blocked,'paused: blocked: '+reason)
  assert.deepEqual(row.block,{reason,paused:true,retry:false})
  assert.deepEqual(q.blocked,row.block)
  assert.equal(q.label,'Free')
  s.minds.Nia.result={ok:false,result:reason}
  await r.send('chat','Nia','Turn 20 degrees','Nia')
  await r.send('attach');await r.tick();await r.tick()
  const latest=r.packets.filter(p=>p[0]==='D').map(p=>JSON.parse(p.slice(1)).host).findLast(h=>h?.minds).minds.Nia
  assert.equal(latest.label,'Listening to you')
  assert.equal(latest.blocked,null)
  assert.deepEqual(latest.last,{ok:false,text:reason})
  assert.equal(latest.tasks.find(row=>row.id===68).blocked,row.blocked)
  for(const channel of ['A','S','P'])assert.ok(r.packets.some(p=>p[0]===channel),channel)
  assert.doesNotMatch(r.packets.filter(p=>/^[ASPH]/.test(p)).join(''),/PRIVATE_ORDER_TARGET|PRIVATE_BLOCK_REASON|"sourceKind"|"sourceName"/)
})

test('Stage delivery enters Orders once as stream and private owner orders stay out of Stage and stream data',async t=>{
  const row={id:'stage-1',who:'Leo',mode:'order',user:'River',kind:'wave',text:'wave'}
  const privateText='PRIVATE_OWNER_ORDER_NEXT_TO_STAGE'
  const r=await worker(t,{stageFeed:data=>{
    assert.deepEqual(Object.keys(data).sort(),['ack','model','ready'].filter(k=>k!=='ack'||data.ack!==undefined))
    assert.doesNotMatch(JSON.stringify(data),new RegExp(privateText))
    return {enabled:true,delivery:row,current:data.ack===row.id?row:null}
  }})
  const s=await r.boot()
  await r.send('attach')
  await r.send('chat','Nia',privateText,'Nia')
  await r.send('stage','bring',{who:'Leo'})
  await r.tick();await r.tick()
  assert.equal(s.stageReceipt,row.id)
  assert.deepEqual(s.minds.Leo.orders.map(q=>[q.wish,q.sourceKind,q.sourceName,q.secret]),
    [['wave','stream','River',false]])
  await r.send('attach');await r.tick()
  const snapshots=kind=>r.packets.filter(p=>p[0]===kind).map(p=>JSON.parse(p.slice(1)))
  const orders=snapshots('D').map(p=>p.host?.minds).findLast(Boolean)
  assert.deepEqual(orders.Leo.tasks.map(q=>[q.text,q.sourceKind,q.sourceName,q.from]),[['wave','stream','River','Viewer River']])
  assert.ok(orders.Nia.tasks.some(q=>q.text===privateText&&q.sourceKind==='owner'))
  const minds=snapshots('D').map(p=>p.privateScene?.minds).findLast(Boolean)
  assert.equal(minds.Leo.host,false)
  assert.equal(minds.Leo.label,'Listening to the stream')
  assert.equal(minds.Nia.host,true)
  const stage=snapshots('D').map(p=>p.privateScene?.stage?.chat).findLast(Boolean)
  assert.deepEqual(stage.current,row)
  assert.doesNotMatch(JSON.stringify(stage),new RegExp(privateText))
  assert.ok(snapshots('A').some(p=>p.snap?.stage?.active))
  assert.doesNotMatch(r.packets.filter(p=>/^[ASPH]/.test(p)).join(''),new RegExp(privateText))
})

test('an untouched old stream title takes the new name and a title the host wrote stays',async t=>{
  const old=await (await worker(t,{legacy:true,title:'Leo & Nia · Live from the Egg'})).boot()
  assert.equal(old.settings.title,'AI World · Live with Leo & Nia')
  const own=await (await worker(t,{legacy:true,title:'Leo & Nia at home'})).boot()
  assert.equal(own.settings.title,'Leo & Nia at home')
})
