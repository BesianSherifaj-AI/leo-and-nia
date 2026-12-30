import test from 'node:test'
import assert from 'node:assert/strict'
import {createFloor,playOnce} from '../web/voicefloor.js'

const tick=()=>new Promise(resolve=>setImmediate(resolve))
const poll=()=>new Promise(resolve=>setTimeout(resolve,260))
function mockLocks(){
  let held=[],queue=[]
  const pump=()=>{
    while(queue.length&&!held.length){
      const q=queue.shift()
      if(q.signal?.aborted){q.reject(Object.assign(Error('aborted'),{name:'AbortError'}));continue}
      const lock={name:q.name};held.push(lock)
      Promise.resolve(q.callback(lock)).then(q.resolve,q.reject).finally(()=>{held=held.filter(x=>x!==lock);pump()})
    }
  }
  return {request(name,options,callback){return new Promise((resolve,reject)=>{
    const q={name,signal:options?.signal,callback,resolve,reject};queue.push(q)
    q.signal?.addEventListener('abort',()=>{const i=queue.indexOf(q);if(i>=0){queue.splice(i,1);reject(Object.assign(Error('aborted'),{name:'AbortError'}))}}, {once:true})
    pump()
  })},async query(){return {held:[...held]}},pump}
}
function doc(){const listeners=new Set();return {hidden:false,addEventListener(_,fn){listeners.add(fn)},removeEventListener(_,fn){listeners.delete(fn)},hide(v){this.hidden=v;for(const fn of listeners)fn()}}}

test('studio holds the floor; guest follows visibility and withdrawal',async()=>{
  const locks=mockLocks(),d=doc(),studio=createFloor('studio',{locks,doc:d})
  studio.want(true);await tick();await tick();assert.equal(studio.mine(),true)
  const guest=createFloor('guest',{locks,doc:d});await poll();assert.equal(guest.mine(),false)
  d.hide(true);await tick();await tick();assert.equal(studio.mine(),false);await poll();assert.equal(guest.mine(),true)
  d.hide(false);await tick();await tick();assert.equal(studio.mine(),true);await poll();assert.equal(guest.mine(),false)
  studio.want(false);await tick();await tick();await poll();assert.equal(guest.mine(),true)
  studio.dispose();guest.dispose()
})
test('two studios transfer the floor and a withdrawn waiter releases it',async()=>{
  const locks=mockLocks(),a=createFloor('studio',{locks,doc:doc()}),b=createFloor('studio',{locks,doc:doc()})
  a.want(true);b.want(true);await tick();await tick();assert.equal(Number(a.mine())+Number(b.mine()),1)
  const owner=a.mine()?a:b,waiter=a.mine()?b:a
  owner.dispose();await tick();await tick();assert.equal(waiter.mine(),true)
  waiter.want(false);assert.equal(waiter.mine(),false);waiter.dispose()
})
test('missing locks leave every page audible',()=>assert.equal(createFloor('guest',{locks:null}).mine(),true))
test('a SecurityError disables floor requests and makes this studio the floor',async()=>{
  let calls=0
  const locks={request(){
    calls++
    return Promise.reject(Object.assign(Error('blocked'),{name:'SecurityError'}))
  }}
  const studio=createFloor('studio',{locks,doc:doc()})
  studio.want(true)
  await tick()
  await tick()
  assert.equal(studio.mine(),true)
  assert.equal(calls,1)
  studio.dispose()
})
test('playOnce serializes simultaneous windows and allows retry after failure',async()=>{
  const locks=mockLocks(),data=new Map(),store={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)}
  let count=0
  const a=playOnce('clip',async()=>{count++},{locks,store}),b=playOnce('clip',async()=>{count++},{locks,store})
  await Promise.all([a,b]);assert.equal(count,1)
  data.clear();let first=true
  const bad=playOnce('retry',async()=>{if(first){first=false;throw Error('no audio')}},{locks,store})
  await assert.rejects(bad)
  let played=0;assert.equal(await playOnce('retry',async()=>{played++},{locks,store}),true);assert.equal(played,1)
})
