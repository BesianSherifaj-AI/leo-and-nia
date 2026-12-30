import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {eyesOpen} from '../web/senses.js'
import {phoneAction} from '../web/phone.js'
import {createLife} from '../web/life.js'
import {createWorld,tick} from '../web/engine.js'

const kernel=new URL('../web/worker.js',import.meta.url).href
const bootImports={
  './scene.js':'export const createSceneAsync=async()=>globalThis.rEyesScene()',
  './picture-tasks.js':'export const nextTask=()=>Promise.resolve()',
  './physics.js':'export const initPhysics=async()=>{}'
}
const drain=async()=>{for(let i=0;i<100;i++)await Promise.resolve()}
const jpeg='data:image/jpeg;base64,AA=='
let version=0

async function rig(t,{make,model={ready:true,sees:true},during,store,packet}={}){
  const timers=new Map(),received=[],stage=[],captures=[],canvas=new EventTarget()
  let at=0,id=0,step,socket,disposed=0,starts=0
  const scene={prepareEyes(){},setScenery(){},dressed:()=>true,built:()=>true,focusEyes(){},
    capture(s,n){captures.push(n);return jpeg},dispose(){disposed++}}
  const globals={
    window:{},document:{getElementById:()=>canvas,createElement:()=>({})},
    performance:{now:()=>at},console:{...console,info(){},warn(){}},
    rEyesScene:()=>{starts++;return make?make(scene):scene},
    setTimeout(fn,delay){timers.set(++id,{fn,at:at+delay});return id},
    clearTimeout(key){timers.delete(key)},
    setInterval(fn){step=fn;return 1},clearInterval(){step=null},
    WebSocket:class {
      readyState=1
      constructor(){socket=this}
      send(value){
        if(value.startsWith('T'))received.push(JSON.parse(value.slice(1)))
        else if(packet&&/^[AHD]/.test(value))packet(value[0],JSON.parse(value.slice(1)))
      }
    },
    async fetch(path,opts){
      const cmd=path.slice(5)
      if(store&&cmd==='save')return store.save(JSON.parse(opts.body))
      if(cmd==='stagefeed')stage.push(JSON.parse(opts.body))
      return {ok:true,json:async()=>cmd==='status'?model:cmd==='load'?store?.load?.()??{revision:0}:{}}
    }
  }
  const saved=Object.fromEntries(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]))
  for(const [key,value] of Object.entries(globals))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
  const hooks=registerHooks({resolve(specifier,context,next){
    const source=context.parentURL?.startsWith(kernel)&&bootImports[specifier]
    if(source)return {url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true}
    return next(specifier,context)
  }})
  t.after(async()=>{
    close();await new Promise(resolve=>setImmediate(resolve));hooks.deregister()
    for(const [key,desc] of Object.entries(saved))if(desc)Object.defineProperty(globalThis,key,desc);else delete globalThis[key]
  })
  await import(kernel+'?'+(++version))
  await window.boot('','')
  const {s,life,host}=window.egg
  for(const m of Object.values(s.minds))m.initiative=false
  if(during)during(s,host)
  const input=(...args)=>socket.onmessage({data:JSON.stringify(args)})
  function close(){
    if(!socket||socket.readyState!==1)return
    socket.readyState=3;socket.onclose()
  }
  return {s,canvas,beat:window.beat,received,stage,captures,timers,input,close,question(n='Leo'){life.hear(n,'Room','How is it?')},
    answer(id){input('thought',id,{mode:'pass'})},
    get disposed(){return disposed},get starts(){return starts},
    async tick(now=at+15){
      at=now
      for(const [key,job] of timers)if(job.at<=at){timers.delete(key);job.fn()}
      await drain();step?.();await drain()
    }}
}

test('vision waits for startup, then a rejected constructor frees real choices with the eye failure fact',async t=>{
  const r=await rig(t,{make(){throw Error('No renderer')}})
  const enabled=r.s.minds.Leo.vision
  r.question()
  await r.tick(5999)
  assert.equal(r.received.length,0)
  await r.tick(6000)
  assert.equal(r.starts,1)
  assert.equal(r.received.length,1)
  assert.equal(r.received[0][2].self.eyesUnavailable,true)
  assert.equal(r.received[0][2].image,undefined)
  assert.equal(eyesOpen(r.s,'Leo'),false)
  assert.equal(r.s.minds.Leo.vision,enabled)
})

test('a focus promise that never resolves times out and the renderer is disposed',async t=>{
  const r=await rig(t,{make:scene=>({...scene,focusEyes:()=>new Promise(()=>{})})})
  r.input('studio',true)
  r.question()
  await r.tick(89999)
  assert.equal(r.received.length,0)
  await r.tick(90000)
  assert.equal(r.received[0]?.[2].self.eyesUnavailable,true)
  assert.equal(r.disposed,1)
  assert.equal(r.starts,1)
})

test('failed focus after allocation reports failure and does not attempt a capture',async t=>{
  const r=await rig(t,{make:scene=>({...scene,focusEyes:()=>Promise.reject(Error('Lost device'))})})
  r.input('studio',true)
  r.question()
  await r.tick()
  assert.equal(r.received[0]?.[2].self.eyesUnavailable,true)
  assert.equal(r.captures.length,0)
  assert.equal(r.disposed,1)
})

test('disconnect disposes eye setup and a late renderer exactly once',async t=>{
  let complete
  const r=await rig(t,{make:scene=>new Promise(resolve=>{complete=()=>resolve(scene)})})
  r.input('studio',true)
  r.close()
  complete()
  await r.tick(90001)
  assert.equal(r.received.length,0)
  assert.equal(r.disposed,1)
  assert.equal(r.timers.size,0)
})

test('stage feed refuses deliveries while a vision model waits for eyes',async t=>{
  const r=await rig(t,{make:()=>new Promise(()=>{})})
  r.input('stage','bring',{who:'Leo'})
  await r.tick()
  assert.deepEqual(r.stage[0]?.ready,[])
})

test('lost eye context returns to text, then a restored context sees again',async t=>{
  const r=await rig(t)
  r.input('studio',true)
  await drain()
  const loss=new Event('webglcontextlost',{cancelable:true})
  r.canvas.dispatchEvent(loss)
  assert.equal(loss.defaultPrevented,true)
  r.question();await drain()
  assert.equal(r.received[0]?.[2].self.eyesUnavailable,true)
  assert.equal(r.received[0]?.[2].image,undefined)
  r.answer(r.received[0][0]);await drain()
  r.canvas.dispatchEvent(new Event('webglcontextrestored'))
  await drain()
  r.question();await drain()
  assert.equal(r.starts,2)
  assert.equal(r.received[1]?.[2].self.eyesUnavailable,undefined)
  assert.equal(r.received[1]?.[2].image,jpeg)
  assert.equal(r.disposed,1)
})

test('a text model can answer during warmup and switching back waits for real sight',async t=>{
  let complete
  const r=await rig(t,{make:scene=>new Promise(resolve=>{complete=()=>resolve(scene)})})
  r.input('studio',true)
  r.input('model',{ready:true,sees:false})
  r.question();await drain()
  assert.equal(r.received.length,1)
  assert.equal(r.received[0][2].image,undefined)
  r.answer(r.received[0][0]);await drain()
  r.input('model',{ready:true,sees:true})
  r.question();await drain()
  assert.equal(r.received.length,1)
  complete();await r.tick()
  assert.equal(r.received[1]?.[2].image,jpeg)
})

test('100 eye closure and reopening cycles preserve the camera and exclude closed-eye pictures',async t=>{
  const r=await rig(t)
  r.input('studio',true)
  await drain()
  for(let i=0;i<200;i++){
    const awake=i%2===1
    r.s.people.Leo.asleep=!awake
    r.question();await drain()
    assert.equal(r.received[i]?.[2].image,awake?jpeg:undefined)
    r.answer(r.received[i][0]);await drain()
  }
  assert.equal(r.starts,1)
  assert.equal(r.captures.length,100)
})

test('startup prepares every resident in a 12-person room',async t=>{
  const ready=new Set()
  const r=await rig(t,{
    make:scene=>({...scene,focusEyes:(s,n)=>{ready.add(n)}}),
    during(s,host){
      for(const name of ['Alba','Bora','Drita','Era','Genti','Ilir','Jona','Lira','Mia','Nora'])host.add({name})
    }
  })
  r.input('studio',true)
  await drain()
  assert.deepEqual([...ready].sort(),Object.keys(r.s.minds).sort())
  assert.equal(ready.size,12)
})

test('an occupied eye waiting for a late material gets text on graphics loss',async t=>{
  let stalled=false
  const r=await rig(t,{make:scene=>({...scene,focusEyes(){if(stalled)return new Promise(()=>{})}})})
  r.input('studio',true)
  await drain()
  stalled=true
  r.question();await drain()
  assert.equal(r.received.length,0)
  r.canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}))
  await drain()
  assert.equal(r.received[0]?.[2].self.eyesUnavailable,true)
  assert.equal(r.received[0]?.[2].image,undefined)
  assert.equal(r.captures.length,0)
})

test('a later focus that never resolves still has a deadline',async t=>{
  let stalled=false
  const r=await rig(t,{make:scene=>({...scene,focusEyes(){if(stalled)return new Promise(()=>{})}})})
  r.input('studio',true)
  await drain()
  stalled=true
  r.question();await drain()
  await r.tick(90000)
  assert.equal(r.received[0]?.[2].self.eyesUnavailable,true)
  assert.equal(r.disposed,1)
})

test('with the lids closed, a held phone supplies neither screen text nor a picture',async t=>{
  const r=await rig(t)
  r.input('studio',true)
  await drain()
  assert.equal(phoneAction(r.s,'Leo','take').ok,true)
  Object.assign(r.s.phones.Leo,{app:'Camera',screen:'Camera preview',image:jpeg})
  r.s.people.Leo.face={lids:.95}
  r.question();await drain()
  const c=r.received[0]?.[2]
  assert.ok(c)
  assert.equal(c.phone,undefined)
  assert.equal(c.image,undefined)
})

test('phone screen facts are removed if the eyes close during an ongoing look',async t=>{
  let finish
  const r=await rig(t,{make:scene=>({...scene,focusEyes(){if(finish)return new Promise(resolve=>{finish=resolve})}})})
  r.input('studio',true)
  await drain()
  assert.equal(phoneAction(r.s,'Leo','take').ok,true)
  Object.assign(r.s.phones.Leo,{app:'Camera',screen:'Camera preview',image:jpeg})
  finish=()=>{}
  r.question();await drain()
  r.s.people.Leo.face={lids:.95}
  finish();await drain()
  assert.equal(r.received[0]?.[2].phone,undefined)
  assert.equal(r.received[0]?.[2].image,undefined)
  assert.equal(r.received.length,1)
})

test('switching to a vision model mid-desk question waits, preserves the turn and retries',async()=>{
  const s=createWorld(),received=[]
  const first=Promise.withResolvers()
  let seen=false,open=true,sees=false
  const desktop={cancel(){},context(){if(!seen){seen=true;return first.promise}return Promise.resolve({})}}
  const life=createLife(s,{desktop,ready:()=>open,model:()=>({ready:true,sees}),engaged:()=>false,changed(){},
    async brain(kind){if(kind==='code')received.push(kind);return {mode:'pass'}}})
  s.settings.auto=false
  life.direct('Leo',{kind:'computer',host:true})
  for(let i=0;i<600&&!seen;i++){tick(s,.05);life.step();await drain()}
  assert.equal(seen,true)
  open=false;sees=true
  first.resolve({})
  await drain()
  assert.deepEqual(received,[])
  open=true
  for(let i=0;i<100&&!received.length;i++){tick(s,.05);life.step();await drain()}
  assert.deepEqual(received,['code'])
})

test('one failed picture does not blind them, and the next look sees again',async t=>{
  let broken=true
  const r=await rig(t,{make:scene=>({...scene,capture(...args){if(broken)throw Error('offset is out of bounds');return scene.capture(...args)}})})
  r.input('studio',true)
  await drain()
  r.question();await drain()
  assert.equal(r.received[0]?.[2].self.eyesUnavailable,undefined)
  assert.equal(r.received[0]?.[2].image,undefined)
  broken=false
  r.answer(r.received[0][0]);await drain()
  r.question();await drain()
  assert.equal(r.received[1]?.[2].image,jpeg)
  assert.equal(r.starts,1)
  assert.equal(r.disposed,0)
})

test('three failed pictures in a row are told as lost sight, and the eyes are prepared again',async t=>{
  let broken=true
  const r=await rig(t,{make:scene=>({...scene,capture(...args){if(broken)throw Error('Eye frame unavailable');return scene.capture(...args)}})})
  r.input('studio',true)
  await drain()
  for(let i=0;i<3;i++){
    r.question();await drain()
    if(r.received[i])r.answer(r.received[i][0])
    await drain()
  }
  assert.equal(r.disposed,1)
  r.question();await drain()
  assert.equal(r.received.at(-1)[2].self.eyesUnavailable,true)
  r.answer(r.received.at(-1)[0]);await drain()
  broken=false
  await r.tick(60001)
  await drain()
  assert.equal(r.starts,2)
  r.question();await drain()
  assert.equal(r.received.at(-1)[2].self.eyesUnavailable,undefined)
  assert.equal(r.received.at(-1)[2].image,jpeg)
})

for(const paused of [false,true])test('save during edit then close, paused='+paused,async t=>{
  const saves=[],release=Promise.withResolvers()
  const r=await rig(t,{store:{
    load:()=>saves.length?{state:structuredClone(saves.at(-1).state),revision:saves.length}:null,
    async save(data){
      saves.push(data)
      if(saves.length===1)await release.promise
      return {ok:true,json:async()=>({revision:data.revision+1})}
    }
  }})
  await r.input('pause',paused)
  await r.tick()
  const writing=r.input('save')
  await r.input('inside',true)
  await r.input('face',1.25,0)
  const closing=r.input('quit')
  assert.equal(r.beat(),'closing')
  release.resolve()
  await Promise.all([writing,closing])
  assert.deepEqual(saves.map(s=>s.revision),[0,1])
  assert.equal(saves[0].state.people.You.away,true)
  assert.equal(saves[1].state.paused,paused)
  assert.equal(saves[1].state.people.You.yaw,1.25)
  assert.equal(saves[1].state.time,r.s.time)
  await window.boot('','')
  const {s}=window.egg
  assert.equal(s.time,r.s.time)
  assert.equal(s.people.You.yaw,1.25)
  await r.tick()
  assert.equal(s.time===r.s.time,paused)
})

test('paused heartbeat, same-time edits, host-only HUD, reattach and resume',async t=>{
  const world=[],host=[]
  const r=await rig(t,{packet:(audience,p)=>(audience==='A'?world:host).push(p)})
  await r.input('pause',true)
  for(const m of Object.values(r.s.minds))m.asks=['pending']
  await r.input('stop','everyone')
  assert.ok(Object.values(r.s.minds).every(m=>!m.asks.length))
  r.s.chat.push({channel:'Leo',text:'private-fixture'})
  await r.input('attach')
  await r.tick()
  const beat=r.beat(),time=r.s.time
  for(let i=0;i<800;i++)await r.tick()
  assert.equal(r.beat(),beat+800)
  assert.equal(r.s.time,time)
  assert.equal(world.length,9)
  assert.equal(host.length,9)
  assert.ok(JSON.stringify(host).includes('private-fixture'))
  assert.ok(!JSON.stringify(world).includes('private-fixture'))
  await r.input('peek','Leo')
  await r.tick()
  assert.equal(host.at(-1).host.hud.n,'Leo')
  await r.input('inside',true)
  await r.input('face',1.25,0)
  await r.tick()
  assert.equal(world.at(-1).snap.people.You.yaw,1.25)
  assert.equal(world.at(-1).snap.time,time)
  assert.ok(world.every(p=>!p.host&&!p.snap.hud))
  await r.input('face',2,0)
  await r.tick()
  assert.equal(world.at(-1).snap.people.You.yaw,2)
  await r.input('detach')
  await r.input('attach')
  await r.tick()
  assert.equal(world.at(-1).full,true)
  await r.input('pause',false)
  await r.tick()
  assert.equal(world.at(-1).snap.paused,false)
  assert.ok(r.s.time>time)
})

test('failed close keeps the room open without stepping through the save delay',async t=>{
  const reply=Promise.withResolvers(),messages=[]
  const r=await rig(t,{packet:(_,p)=>messages.push(p),store:{save:()=>reply.promise}})
  await r.input('attach')
  await r.tick()
  const time=r.s.time,closing=r.input('quit')
  await r.tick(2000)
  reply.resolve({ok:false,json:async()=>({error:'write failed'})})
  await closing
  assert.match(messages.at(-1).error,/stays open/)
  await r.tick()
  assert.ok(r.s.time>time&&r.s.time-time<.02)
})
