import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as T from '../web/vendor/three.module.min.js'
import {curtain} from '../web/curtain.js'
import {frameUploads,viewport} from '../web/picture-tasks.js'
import {createPreparation} from '../web/picture-prepare.js'
import {createLamps,disposeLamps,lamp} from '../web/lamps.js'
import {governor} from '../web/frame-governor.js'

test('overlapping texture jobs use separate frames and pending uploads cancel',async()=>{
  let frame,id=0,cancelled
  const uploads=frameUploads(fn=>{frame=fn;return ++id},key=>{cancelled=key;frame=null})
  const rendered=[]
  const first=uploads.run(()=>rendered.push(1)),second=uploads.run(()=>rendered.push(2))
  await Promise.resolve()
  assert.equal(id,1);assert.deepEqual(rendered,[])
  frame();await first;await Promise.resolve()
  assert.equal(id,2);assert.deepEqual(rendered,[1])
  frame();await second
  const pending=uploads.run(()=>assert.fail('disposed upload ran'))
  await Promise.resolve();await Promise.resolve()
  uploads.dispose();await pending
  assert.equal(cancelled,3);assert.equal(frame,null);assert.deepEqual(rendered,[1,2])
})

test('200 covered openings release all timers and never prime a disposed scene',async()=>{
  const old={document:globalThis.document,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout}
  let timers=new Map(),id=0,removed=0,primed=0,checked=0
  const element=()=>({style:{},append(){},setAttribute(){},remove(){removed++}})
  Object.assign(globalThis,{
    document:{createElement:element},
    setTimeout(fn,ms){timers.set(++id,{fn,ms});return id},
    clearTimeout(key){timers.delete(key)}
  })
  try{
    for(let i=0;i<200;i++){
      let gate
      const scene={
        picture:{cover(value){gate=value},idle(){}},ready:Promise.resolve(),
        bodyReady:()=>true,prepareStage(){primed++;return Promise.resolve()}
      }
      const count=i%4===0?0:12
      const people=Object.fromEntries(Array.from({length:count},(_,j)=>[j,{away:false}]))
      const initial=curtain(scene,()=>({people,practiceRoom:i%4===1}),element())
      await Promise.resolve();await Promise.resolve()
      assert.equal(gate.check({done:2,total:2}),true)
      checked++
      const close=gate.dispose
      close();close()
      await initial
      assert.equal(timers.size,0)
    }
    assert.equal(removed,200)
    assert.equal(checked,200)
    assert.equal(primed,0)
  }finally{Object.assign(globalThis,old)}
})

test('the hard cap clears a 404 or a late build while hidden',async()=>{
  const old={document:globalThis.document,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout}
  const element=()=>({style:{},append(){},setAttribute(){},remove(){removed++}})
  let cap,removed=0,late
  Object.assign(globalThis,{
    document:{createElement:element,hidden:true},
    setTimeout(fn,ms){if(ms===30000)cap=fn;return ms},
    clearTimeout(){}
  })
  try{
    const wait=curtain(new Promise(resolve=>{late=resolve}),()=>undefined,element())
    assert.equal(typeof cap,'function')
    cap();await wait
    const covers=[]
    late({picture:{cover(gate){covers.push(gate)},idle(){}},ready:Promise.resolve()})
    await Promise.resolve()
    assert.equal(removed,1)
    assert.ok(covers.every(gate=>gate===null))
    const fail=curtain({picture:{cover(){}},ready:Promise.reject(Error('404 model'))},()=>undefined,element())
    await Promise.resolve();await Promise.resolve();await Promise.resolve()
    cap();await fail
    assert.equal(removed,2)
  }finally{Object.assign(globalThis,old)}
})

test('aborting a covered opening clears its cap without touching a late scene',async t=>{
  const old=globalThis.document,timers=new Map()
  let finish,removed=0,covered=0
  globalThis.document={createElement:()=>({style:{},append(){},setAttribute(){},remove(){removed++}})}
  t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document})
  t.mock.method(globalThis,'setTimeout',(fn,ms)=>{timers.set(ms,fn);return ms})
  t.mock.method(globalThis,'clearTimeout',id=>timers.delete(id))
  const loading=new AbortController()
  const waiting=curtain(new Promise(resolve=>{finish=resolve}),()=>undefined,{append(){}},60,loading.signal)
  assert.equal(timers.size,1)
  loading.abort();await waiting
  assert.equal(timers.size,0);assert.equal(removed,1)
  finish({picture:{cover(){covered++}},ready:Promise.resolve()})
  await Promise.resolve()
  assert.equal(covered,0)
})

test('a prefetch 404 has a rejection handler before the body requests the same portrait',async()=>{
  const source=readFileSync(new URL('../web/head.js',import.meta.url),'utf8')
  const start=source.indexOf('function acquireHead('),end=source.indexOf('export async function createHead(',start)
  assert.ok(start>=0&&end>start)
  const error=Error('404 portrait'),pending=Promise.reject(error)
  const nativeCatch=pending.catch.bind(pending)
  nativeCatch(()=>{})
  let handlers=0
  pending.catch=fn=>{handlers++;return nativeCatch(fn)}
  const cache=new Map()
  const load=runInNewContext(source.slice(start,end).replace('export function prefetchHead','function prefetchHead')+'\nprefetchHead',{
    cache,read:()=>pending
  })
  const release=load('leo')
  try{
    assert.equal(handlers,1)
    await assert.rejects(cache.get('leo-high').promise,/404 portrait/)
  }finally{release()}
})

test('200 viewport mounts remove precisely one observer and visibility listener each',()=>{
  let obser=0,disconnect=0,adds=0,removes=0,wakes=0
  const old=globalThis.ResizeObserver
  globalThis.ResizeObserver=class {
    observe(){obser++}
    disconnect(){disconnect++}
  }
  const document={hidden:false,addEventListener(){adds++},removeEventListener(){removes++}}
  try{
    for(let i=0;i<200;i++){
      const port=viewport({ownerDocument:document,clientWidth:800,clientHeight:450},()=>wakes++)
      port.sleep(true)
      port.frame({people:{}},'Orbit')
      port.dispose();port.dispose()
      assert.equal(port.frame({people:{}},'Live'),false)
      port.sleep(false)
    }
    assert.deepEqual([obser,disconnect,adds,removes,wakes],[200,200,200,200,0])
  }finally{if(old)globalThis.ResizeObserver=old;else delete globalThis.ResizeObserver}
})

test('200 closed scenes release their logical lamps from the global light registry',()=>{
  const probe=createLamps(),baseline=probe.info().known
  for(let i=0;i<200;i++){
    const world=new T.Scene(),room=new T.Group(),lamps=createLamps()
    world.add(room)
    const lights=[lamp(0xffffff,10,4),lamp(0xffffff,6,3)]
    room.add(...lights)
    lamps.update(world,{x:0,y:0,z:0})
    assert.equal(lamps.info().lit,2)
    lights[0].dispose()
    disposeLamps(world);disposeLamps(world)
    lamps.dispose();world.clear()
  }
  assert.equal(probe.info().known,baseline)
  probe.dispose()
})

test('practice framing uses the room centre when its first snapshot has no people',()=>{
  const source=readFileSync(new URL('../web/scene.js',import.meta.url),'utf8')
  const begin=source.indexOf('    const main=s.people.Leo')
  const end=source.indexOf('    target.add(pan);',begin)
  assert.ok(begin>=0&&end>begin)
  const taken=[]
  runInNewContext(source.slice(begin,end),{
    practice:true,s:{people:{}},follow:null,target:{set(...point){taken.push(point)}}
  })
  assert.deepEqual(taken,[[.42,1.15,.15]])
})

function scoreFixture(Worker,drawImage=()=>{}){
  const source=readFileSync(new URL('../web/outside.js',import.meta.url),'utf8')
  const start=source.indexOf('  let scoreKey='),end=source.indexOf('  // ---------- Water',start)
  assert.ok(start>=0&&end>start)
  const labels=[],canvas={
    fillRect(){},beginPath(){},roundRect(){},fill(){},stroke(){},clearRect(){},drawImage,
    fillText(value){labels.push(value)}
  }
  const body=source.slice(start,end).replace('import.meta.url',JSON.stringify(new URL('../web/outside.js',import.meta.url).href))
  const {drawScore,pending}=runInNewContext(body+'\n({drawScore,pending:()=>scorePending})',{
    Worker,OffscreenCanvas:class {},URL,score:{image:{getContext:()=>canvas}}
  })
  return {drawScore,pending,labels}
}

test('an unavailable score worker falls back without blocking scene readiness',()=>{
  let attempts=0
  const score=scoreFixture(class {constructor(){attempts++;throw Error('Worker creation denied')}})
  score.drawScore({red:3,blue:2})
  score.drawScore({red:4,blue:2})
  assert.equal(attempts,1)
  assert.deepEqual(score.labels.slice(-3),[4,2,':'])
  assert.equal(score.pending(),false)
})

test('1,000 score updates leave one worker request and one latest result',()=>{
  let worker,closed=0,draws=0
  const score=scoreFixture(class {
    requests=[]
    constructor(){worker=this}
    postMessage(data){this.requests.push(data)}
    terminate(){}
  },()=>draws++)
  for(let red=1;red<=1000;red++)score.drawScore({red,blue:0})
  assert.equal(worker.requests.length,1)
  const finish=id=>worker.onmessage({data:{id,bitmap:{close(){closed++}}}})
  finish(worker.requests[0].id)
  assert.equal(draws,0)
  assert.equal(score.pending(),true)
  assert.deepEqual(worker.requests.map(r=>r.red),[1,1000])
  finish(worker.requests[1].id)
  assert.equal(score.pending(),false)
  assert.deepEqual([draws,closed],[1,2])
})

test('loss while checking a program releases the pending job',async()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),mesh=new T.Mesh()
  scene.add(mesh)
  let lost=false,polled=0,done=false,timer
  const program={program:{},isReady(){polled++;lost=true;return done},getUniforms(){},getAttributes(){}}
  const ctx={isContextLost:()=>lost,createProgram(){},shaderSource(){},fenceSync:()=>null}
  const gl={getContext:()=>ctx,getRenderTarget:()=>null,setRenderTarget(){},info:{programs:[]},
    extensions:{has:()=>true},properties:{get:()=>({currentProgram:program})},
    compile:g=>new Set(g.children.map(o=>o.material)),render(){},renderBufferDirect(){}}
  const prep=createPreparation(gl,{scene,mixer:{mesh,camera},prepareObject(){}},{passes:[]})
  try{
    const job=prep.prepare(mesh)
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('still polling')),120)})
    await assert.rejects(Promise.race([job,timeout]),/graphics context lost/i)
    await prep.settled()
    assert.equal(polled,1)
  }finally{done=true;clearTimeout(timer);prep.dispose()}
})

test('a selected slower stream rate measures lateness against its own frame interval',()=>{
  let now=0
  const quality=governor('high',()=>now),interval=1000/20
  quality.cover(true);quality.cover(false);now=3000
  function frames(n,arrived,gpu){
    for(let i=0;i<n;i++){now+=arrived;quality.pace(arrived,interval);quality.measure(gpu)}
  }
  frames(120,interval,14)
  assert.equal(quality.tier,'high')
  frames(120,2*interval,14)
  assert.equal(quality.tier,'low')
  frames(700,interval,2)
  assert.equal(quality.tier,'high')
})
