// Real isolated worker and life loop. All packets and saves stay in this test.
import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'

const flush=async()=>{for(let i=0;i<50;i++)await Promise.resolve()}
const jpeg=value=>'data:image/jpeg;base64,'+Buffer.from(JSON.stringify(value)).toString('base64')
const read=image=>JSON.parse(Buffer.from(image.split(',')[1],'base64').toString())
const status=(generation,sees=false)=>({isolated:true,generation,provider:generation?'local':'manual',
  model:generation?'example':'',ready:!!generation,sees,room:16384})
let serial=0
async function room(t,{sees=false}={}){
  const kernel=new URL('../web/worker.js?astra='+(++serial),import.meta.url).href
  const stubs={
    './recorder.js':'export const createRecorder=()=>({questionStart(){},questionEnd(){},host(){},tick(){},async close(){}})',
    './scene.js':'export const createSceneAsync=async()=>globalThis.astraScene',
    './physics.js':'export const initPhysics=async()=>{}',
    './picture-tasks.js':'export const nextTask=()=>Promise.resolve()'
  }
  const hooks=registerHooks({resolve(specifier,context,next){
    const source=context.parentURL===kernel&&stubs[specifier]
    return source?{url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true}:next(specifier,context)
  }})
  const canvas=new EventTarget(),timers=new Map(),shots=[],turns=[]
  let ms=0,socket,loop,model=status(1,sees),record={revision:0}
  const scene={
    prepareEyes(){},setScenery(){},focusEyes(){},built:()=>true,dressed:()=>true,dispose(){},
    capture(s,name,scope,tags){
      const shot={name,ms,view:tags.view,held:s.people[name].held||null}
      shots.push(shot)
      return jpeg(shot)
    }
  }
  const globals={
    window:{},performance:{now:()=>ms},astraScene:scene,
    document:{getElementById:()=>canvas,createElement:()=>({})},
    setInterval(fn){loop=fn;return 1},clearInterval(){},
    setTimeout(fn,delay=0){const id={};timers.set(id,{fn,at:ms+delay});return id},
    clearTimeout(id){timers.delete(id)},
    WebSocket:class{
      readyState=1
      constructor(){socket=this}
      send(packet){if(packet.startsWith('T'))turns.push(JSON.parse(packet.slice(1)))}
    },
    async fetch(path,options){
      assert.ok(['/api/load','/api/save','/api/status','/api/stagefeed'].includes(path),path)
      if(path==='/api/save'){
        const {state,revision}=JSON.parse(options.body)
        record={state,revision:revision+1}
      }
      return {ok:true,json:async()=>path==='/api/load'?structuredClone(record):
        path==='/api/status'?model:{revision:record.revision}}
    }
  }
  const old=new Map()
  t.mock.method(Date,'now',()=>1800000000000+ms)
  for(const [key,value] of Object.entries(globals)){
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key))
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
  }
  const close=async()=>{
    if(socket){socket.readyState=3;socket.onclose();socket=null;await flush()}
  }
  t.after(async()=>{
    await close()
    hooks.deregister()
    for(const [k,v] of old)if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]
  })
  await import(kernel)
  async function start(){
    await window.boot('','')
    await flush()
    const {s}=window.egg
    s.settings.auto=false
    for(const m of Object.values(s.minds))m.initiative=false
  }
  await start()
  const input=async(...args)=>{await socket.onmessage({data:JSON.stringify(args)});await flush()}
  async function advance(delta){
    ms+=delta
    for(const [id,timer] of [...timers])if(timer.at<=ms&&timers.delete(id)){
      timer.fn()
      await flush()
    }
  }
  return {input,turns,shots,scene,timers,advance,get s(){return window.egg.s},
    async tick(count=1){for(let i=0;i<count;i++){await advance(15);loop();await flush()}},
    async waitForRetry(){
      // Keep the model connected and the body idle well past the normal 45 s rest.
      for(let i=0;i<180;i++){
        await advance(1000);window.egg.s.time++;window.egg.life.step(1);await flush()
      }
    },
    async reload(){
      await input('save')
      assert.ok(record.state)
      await close()
      turns.length=0
      model=status(0)
      await start()
      assert.equal(turns.length,0)
      await input('model',status(1,sees)) // the host selects the same model again
    }}
}

test('F7: one failed longer thought cannot launch another while the host has paused',async t=>{
  const r=await room(t)
  await r.input('setting','manner','ask')
  for(const question of ['What changed?','Why?']){
    await r.input('chat','Leo',question)
    const [id,kind]=r.turns.at(-1)
    assert.equal(kind,'hear')
    await r.input('thought',id,{mode:'pass',deepThink:{question,picture:'none'}})
  }
  assert.deepEqual(r.turns.map(q=>q[1]),['hear','deepthink','hear'])
  await r.input('pause',true)
  assert.equal(r.s.paused,true)
  await r.input('thought',r.turns[1][0],null,'The model gave an empty answer.')
  assert.deepEqual(r.turns.slice(3).map(([,kind,c])=>[kind,c.question]),[],
    'A new model request starts and spends Leo’s focus while the world is paused.')
})

test('F10: a text-only model needs no per-tick camera scans of the cast',async t=>{
  const r=await room(t)
  let scans=0
  const entries=Object.entries
  t.mock.method(Object,'entries',object=>{
    if(object===r.s.people)scans++
    return entries(object)
  })
  const measure=async motion=>{
    await r.input('setting','motion',motion)
    await r.tick(5)
    scans=0
    await r.tick(60)
    return scans
  }
  const off=await measure('off'),both=await measure('both')
  assert.equal(r.shots.length,0)
  assert.equal(both,off,
    'Text-only play makes '+(both-off)+' extra scans of everyone in 60 ticks for pictures the model cannot use.')
})
