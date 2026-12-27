import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {connect} from '../web/remote.js'

// Runtime.engine can change while Runtime.window and its WebSocket survive.
test('an attached studio announces its cover once to each replacement engine',async t=>{
  const calls=[],timers=new Set(),intervals=new Map()
  let worker,viewer,frame
  globalThis.window=globalThis
  globalThis.document={getElementById:()=>new EventTarget(),createElement:()=>({})}
  globalThis.fetch=async url=>({ok:true,json:async()=>url==='/api/connect'?{url:'studio',role:'host'}:{revision:1}})
  globalThis.WebSocket=class{
    readyState=1
    bufferedAmount=0
    constructor(url){if(url==='studio')viewer=this;else worker=this}
    send(value){
      if(this===viewer&&value.startsWith('['))calls.push(JSON.parse(value))
      if(this===worker&&value[0]==='A')viewer.onmessage({data:value.slice(1)})
    }
    close(){this.readyState=3;this.onclose?.()}
  }
  t.mock.method(globalThis,'setTimeout',fn=>{timers.add(fn);return fn})
  t.mock.method(globalThis,'clearTimeout',fn=>timers.delete(fn))
  t.mock.method(globalThis,'setInterval',(fn,ms)=>{intervals.set(fn,ms);if(ms===15)frame=fn;return fn})
  t.mock.method(globalThis,'clearInterval',fn=>intervals.delete(fn))
  const hooks=registerHooks({load(url,context,next){
    if(url.endsWith('/web/scene.js'))return {format:'module',shortCircuit:true,source:'export async function createSceneAsync(){}'}
    return next(url,context)
  }})
  t.after(()=>hooks.deregister())
  await import('../web/worker.js')
  const cover=Promise.withResolvers()
  const room=connect('fixture',{studio:cover.promise})
  await new Promise(setImmediate)
  viewer.onopen()
  for(let i=0;i<3;i++){
    await window.boot('fixture','engine')
    await worker.onmessage({data:'["attach"]'})
    frame()
    assert.equal(room.live,true)
    if(i===1){cover.resolve();await new Promise(setImmediate)}
    worker.close()
  }
  room.dispose()
  assert.deepEqual(calls,[['studio',false],['studio',false],['studio',true],['studio',true]])
  assert.equal(intervals.size,0)
  assert.equal(timers.size,0)
})
