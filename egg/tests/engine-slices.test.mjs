import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'

test('fast worker steps yield, serialize and respect host interruption',async t=>{
  const tasks=[],intervals=new Map()
  let now=1000,frame,socket
  globalThis.performance={now:()=>now}
  globalThis.window=globalThis
  globalThis.scheduler={postTask(fn){
    const task=Promise.withResolvers()
    tasks.push(()=>task.resolve(fn()))
    return task.promise
  }}
  globalThis.document={createElement:()=>({}),getElementById:()=>new EventTarget()}
  globalThis.fetch=async()=>({ok:true,json:async()=>({revision:1})})
  globalThis.WebSocket=class{
    constructor(){socket=this}
    readyState=1
    bufferedAmount=0
    send(){}
    close(){this.readyState=3;this.onclose()}
  }
  t.mock.method(globalThis,'setTimeout',()=>1)
  t.mock.method(globalThis,'setInterval',(fn,ms)=>{intervals.set(fn,ms);if(ms===15)frame=fn;return fn})
  t.mock.method(globalThis,'clearInterval',fn=>intervals.delete(fn))
  globalThis.fixtureStepCost=()=>{now+=2.1}
  const hooks=registerHooks({load(url,context,next){
    if(url.endsWith('/web/scene.js'))return {format:'module',shortCircuit:true,source:'export async function createSceneAsync(){}'}
    if(url.endsWith('/web/stageroom.js')){
      const source=readFileSync(new URL(url),'utf8').replace('export function createStageRoom(','function makeRoom(')+`
        export function createStageRoom(...args){
          const room=makeRoom(...args),steps=room.substeps
          room.substeps=function*(dt){for(const _ of steps(dt)){fixtureStepCost();yield}}
          return room
        }`
      return {format:'module',shortCircuit:true,source}
    }
    return next(url,context)
  }})
  t.after(()=>hooks.deregister())
  await import('../web/worker.js')
  await window.boot('fixture','engine')
  const {s}=window.egg
  const door=(...command)=>socket.onmessage({data:JSON.stringify(command)})
  await door('setting','speed',10)
  now+=15
  const first=frame(),boundary=s.time
  assert.ok(boundary>0&&boundary<.15)
  assert.equal(tasks.length,1)
  await frame()
  assert.equal(s.time,boundary)
  while(tasks.length){tasks.shift()();await Promise.resolve()}
  await first
  assert.ok(Math.abs(s.time-.15)<1e-9)

  now+=15
  const interrupted=frame(),beforePause=s.time
  assert.equal(tasks.length,1)
  await door('pause',true)
  await door('pause',false)
  tasks.shift()()
  await interrupted
  assert.equal(s.time,beforePause)
  assert.equal(tasks.length,0)

  now+=15
  const pending=frame(),beforeClose=s.time
  socket.close()
  tasks.shift()()
  await pending
  assert.equal(s.time,beforeClose)
  assert.equal(intervals.size,0)
})
