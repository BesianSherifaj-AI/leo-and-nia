import assert from 'node:assert/strict'
import {createWorkQueue} from '../web/workview.js'

let release,opened=0
const cover=new Promise(resolve=>{release=resolve}),prepared=[],shown=[]
const queue=createWorkQueue({
  open(){opened++;return cover},
  async prepare(value){prepared.push(value)},
  ready(key,error){shown.push([key,!!error])}
})
const old=queue.request('old',{id:'old'})
const next=queue.request('next',{id:'next'})
for(let i=0;i<10000;i++)assert.equal(queue.request('next',{id:'again'}),next)
assert.equal(opened,1)
assert.deepEqual(prepared,[])
release()
assert.equal(await old,false)
assert.equal(await next,true)
assert.deepEqual(prepared,[{id:'next'}])
assert.deepEqual(shown,[['next',false]])
assert.equal(queue.readyKey,'next')
assert.equal(await queue.request('next',{id:'again'}),true)
assert.deepEqual(prepared,[{id:'next'}])

let started,finish
const preparing=new Promise(resolve=>{started=resolve}),held=new Promise(resolve=>{finish=resolve}),order=[]
const serial=createWorkQueue({open:()=>Promise.resolve(),async prepare(value){
  order.push(value.id)
  if(value.id==='one'){started();await held}
}})
const one=serial.request('one',{id:'one'})
await preparing
const two=serial.request('two',{id:'two'}),three=serial.request('three',{id:'three'})
assert.equal(await two,false)
finish()
assert.equal(await one,true)
assert.equal(await three,true)
assert.deepEqual(order,['one','three'])

let fail=true
const retry=createWorkQueue({
  open:()=>Promise.resolve(),
  async prepare(value){if(fail)throw Error('compile failed');prepared.push(value)}
})
assert.equal(await retry.request('broken',{id:'broken'}),false)
assert.match(retry.failure.error.message,/compile failed/)
assert.equal(await retry.request('broken',{id:'broken'}),false)
fail=false
assert.equal(await retry.request('fixed',{id:'fixed'}),true)
assert.equal(retry.readyKey,'fixed')

const {workContext}=await import('../web/workbench.js')
const crop=await workContext({},'Leo',true,{context:()=>({rev:1,image:Promise.resolve('finished crop')}),apply(){}})
assert.equal(crop.image,'finished crop')
