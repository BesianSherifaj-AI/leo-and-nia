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
async function worker(t,{legacy=false}={}){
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
        return {ok:false,json:async()=>({error:'Revision conflict',conflict:true})}
      }
      const status={isolated:true,provider:'local',ready:true,sees:false,generation:7,room:16384}
      return {ok:true,json:async()=>path==='/api/load'?record:path==='/api/status'?status:{}}
    }
  }
  const old=new Map()
  t.after(()=>{
    if(socket){socket.readyState=3;socket.onclose?.()}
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
  async function boot(){
    await window.boot('','')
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

test('a rejected migration cannot expose an old world for play',{todo:'Production migrates in memory and pauses on the first failed write instead of rejecting boot.'},async t=>{
  const r=await worker(t,{legacy:true})
  await assert.rejects(r.boot(),/Revision conflict/)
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
