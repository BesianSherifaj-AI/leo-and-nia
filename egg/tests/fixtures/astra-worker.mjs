import {registerHooks} from 'node:module'
import {createWorld} from '../../web/engine.js'

// Send real host commands to worker.js. Only the browser, transport, storage
// and rendering boundaries are fixtures. No model answers are required.
let serial=0
export async function worker(t,{legacy=false,state,saveReply,probe=false,stepProbe=false}={}){
  const url=new URL('../../web/worker.js?astra='+(++serial),import.meta.url).href
  const stageURL=new URL('../../web/stageroom.js'+(stepProbe?'?step-probe='+serial:''),import.meta.url).href
  const stubs={
    './scene.js':'export const createSceneAsync=()=>new Promise(()=>{})',
    './physics.js':'export const initPhysics=async()=>{}'
  }
  if(probe)stubs['./stageroom.js']=`
    import {createStageRoom as real} from ${JSON.stringify(stageURL)}
    export function createStageRoom(s,...args){
      const stage=real(s,...args)
      const advance=stage.advance
      stage.advance=dt=>{
        const time=s.time
        advance(dt)
        if(s.time!==time)window.fixtureActiveTicks++
      }
      return stage
    }`
  const hooks=registerHooks({resolve(name,context,next){
    if(stepProbe&&!probe&&name==='./stageroom.js'&&context.parentURL===url)
      return {url:stageURL,shortCircuit:true}
    if(stepProbe&&name==='./engine.js'&&context.parentURL===stageURL){
      const engine=next(name,context).url
      const source=`import {tick as real} from ${JSON.stringify(engine)}
export function tick(...args){window.fixtureEngineTicks++;return real(...args)}`
      return {url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true}
    }
    const stub=context.parentURL===url&&stubs[name]
    return stub?{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true}:next(name,context)
  }})
  const packets=[],requests=[],saves=[]
  const record={revision:17}
  if(legacy){
    record.state=JSON.parse(JSON.stringify(createWorld()))
    delete record.state.arenaSite
  }
  // A saved world of the test's own, as the server would return it.
  if(state)record.state=state
  let socket,frame,flushRecorder,now=0
  const blackbox=[]
  const globals={
    window:{fixtureActiveTicks:0,fixtureEngineTicks:0},document:{getElementById:()=>new EventTarget(),createElement:()=>({})},
    performance:{now:()=>now},
    setInterval(fn,ms){if(ms===15)frame=fn;else if(ms===500)flushRecorder=fn;return 1},clearInterval(){},
    setTimeout(){return 1},clearTimeout(){},
    WebSocket:class{
      readyState=1
      constructor(){socket=this}
      send(packet){packets.push(packet)}
    },
    async fetch(path,options){
      requests.push(path)
      if(path==='/api/blackbox')blackbox.push(...JSON.parse(options.body).rows)
      if(path==='/api/save'){
        saves.push(JSON.parse(options.body))
        if(saveReply)return saveReply(saves.at(-1),saves.length)
        return {ok:false,json:async()=>({error:'Revision conflict',conflict:true})}
      }
      const status={isolated:true,provider:'local',ready:true,sees:false,generation:7,room:16384}
      return {ok:true,json:async()=>path==='/api/load'?record:path==='/api/status'?status:path==='/api/quit'?{ok:true}:{}}
    }
  }
  const old=new Map()
  t.after(async()=>{
    if(socket){socket.readyState=3;socket.onclose?.()}
    // A closing recorder still sends its last rows. They go to the stand-in above, never to the real fetch.
    for(let i=0;i<4;i++)await new Promise(setImmediate)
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
  async function restart(){
    socket.readyState=3
    socket.onclose()
    const keys=['fetch','WebSocket','setInterval','setTimeout']
    const before=Object.fromEntries(keys.map(k=>[k,globalThis[k]]))
    Object.assign(globalThis,Object.fromEntries(keys.map(k=>[k,globals[k]])))
    try{return await boot()}
    finally{Object.assign(globalThis,before)}
  }
  async function send(...args){
    await socket.onmessage({data:JSON.stringify(args)})
    await new Promise(setImmediate)
  }
  async function tick(ms=20){
    now+=ms
    frame()
    await new Promise(setImmediate)
  }
  const questions=()=>packets.filter(p=>p.startsWith('T')).map(p=>JSON.parse(p.slice(1)))
  return {boot,restart,send,tick,questions,packets,requests,saves,blackbox,async flushRecorder(){
      const fetch=globalThis.fetch
      try{globalThis.fetch=globals.fetch;await flushRecorder()}
      finally{globalThis.fetch=fetch}
    },connected:()=>!!socket,
    now:()=>now,activeTicks:()=>window.fixtureActiveTicks,engineTicks:()=>window.fixtureEngineTicks,
    beat:()=>window.beat(-1),owner:()=>window.egg}
}

