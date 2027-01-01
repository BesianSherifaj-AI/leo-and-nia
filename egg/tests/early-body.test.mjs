// The detailed bodies are asked for early. What arrives meets the same checks, and a failure falls back.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createBodies} from '../web/bodies.js'
import {startStudioBodies} from '../web/early-body.js'
import {earlyBody} from '../web/early-files.js'
import {frameUploads} from '../web/picture-tasks.js'
import {Group} from '../web/vendor/three.module.min.js'

globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args,{type})}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
const headers={'X-Room-Key':'test-host-only'}
function workers(answer){
  const made=[]
  return {made,make(){
    const w={ended:0,terminate(){this.ended++},postMessage(data){this.asked=data;answer?.(w,data)}}
    made.push(w);return w
  }}
}

test('each file is asked for once with the room key and handed out once',async()=>{
  const {made,make}=workers((w,{id})=>queueMicrotask(()=>w.onmessage({data:{raw:id}})))
  startStudioBodies(headers,make);startStudioBodies(headers,make)
  assert.deepEqual(made.map(w=>w.asked),[{id:'leo',headers},{id:'nia',headers}])
  assert.equal(await earlyBody('leo'),'leo');assert.equal(await earlyBody('leo'),null)
  assert.equal(await earlyBody('nia'),'nia')
  assert.deepEqual(made.map(w=>w.ended),[1,1])
})

test('a refused or broken early request means the ordinary way, and leaving ends it',async()=>{
  const {made,make}=workers()
  startStudioBodies(headers,make)
  made[0].onerror();assert.equal(await earlyBody('leo'),null)
  const leave=new AbortController(),waiting=earlyBody('nia',leave.signal)
  leave.abort();await assert.rejects(waiting,/cancelled/);assert.equal(made[1].ended,1)
  startStudioBodies(headers,null);assert.equal(await earlyBody('leo'),null)
  startStudioBodies(headers,()=>{throw Error('no workers')});assert.equal(await earlyBody('leo'),null)
})

test('an early file with one changed byte is refused like any other',async t=>{
  const raw=new Uint8Array(await readFile(new URL('../studio05/__ln_leo.glb',import.meta.url)))
  raw[raw.length-1]^=1
  const asked=[],{make}=workers((w,{id})=>queueMicrotask(()=>w.onmessage({data:{raw:id==='leo'?raw.buffer:null}})))
  startStudioBodies(headers,make)
  t.mock.method(globalThis,'fetch',async r=>{asked.push(String(r.url||r));return new Response(await readFile(new URL(r.url||r)))})
  t.mock.method(console,'error',()=>{})
  const scene=new Group(),bodies=createBodies(scene,{prepare:async()=>{},studioHeaders:()=>headers})
  try{
    const result=await bodies.wear('Leo',{})
    assert.match(result.error.message,/receipt mismatch/);assert.equal(result.loaded,false)
    assert.ok(!asked.some(url=>url.includes('__ln_leo')));assert.equal(scene.children.length,0)
  }finally{bodies.dispose();await earlyBody('nia')}
})

test('textures wait for display frames only while the picture can be seen',async()=>{
  let hidden=true,frame,asked=0
  const uploads=frameUploads(fn=>{frame=fn;return ++asked},()=>{},()=>hidden),done=[]
  await uploads.run(()=>done.push(1));await uploads.run(()=>done.push(2))
  assert.equal(asked,0);assert.deepEqual(done,[1,2])
  hidden=false
  const seen=uploads.run(()=>done.push(3))
  for(let i=0;i<5;i++)await Promise.resolve()
  assert.equal(asked,1);assert.deepEqual(done,[1,2]);frame();await seen;assert.deepEqual(done,[1,2,3])
  uploads.dispose()
})
