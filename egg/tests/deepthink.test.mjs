import assert from 'node:assert/strict'
import {createDeepThoughts,request,sentence,modelPicture} from '../web/deepthink.js'
import {createWorld} from '../web/engine.js'
import {createLife} from '../web/life.js'

assert.deepEqual(request({question:'  What  matters? ',picture:'eyes'}),{question:'What matters?',picture:'eyes'})
assert.throws(()=>request({question:'What matters?'}),/question and a picture/)
for(const picture of ['none','eyes','board','easel','phone','screen','photo:Window','drawing:Blue Sky','model:House'])
  assert.equal(request({question:'Why?',picture}).picture,picture)
for(const picture of ['camera','photo:','photo:a:b','unknown:thing'])
  assert.throws(()=>request({question:'Why?',picture}))
assert.equal(sentence('<think>hidden</think> Visible. More text.'),'Visible. More text.')
assert.equal(sentence('<think>unfinished private reasoning'),'')
assert.equal(sentence('Visible. <think>private unfinished'),'Visible.')
assert.equal(sentence('A'.repeat(1200)).length,1100)
assert.equal(sentence('First. '+'B'.repeat(1200)),'First.')

const state={},calls=[],done=[],errors=[],refunds=[]
let now=1000,seeing=true
const create=(overrides={})=>createDeepThoughts({s:state,model:()=>({ready:true,sees:seeing}),canSee:()=>seeing,
  capture:async(name,picture)=>{calls.push(['capture',name,picture]);return 'jpeg'},
  send:async(name,req,image,timeout)=>{calls.push(['send',name,req,image,timeout]);return 'A complete answer.'},
  busy:()=>[],spend:(s,n,kind,options)=>{calls.push(['spend',n,kind,options]);return {ok:true,cost:options.picture?10:8}},
  refund:(s,n,cost)=>refunds.push([n,cost]),done:(n,row)=>done.push([n,row]),failed:(n,req,error)=>errors.push([n,req,error]),changed(){},now:()=>now,...overrides})

const thought=create()
assert.equal(thought.submit('Nia',{question:'Why?',picture:'eyes'}),true)
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(done.length,1)
assert.equal(done[0][1].answer,'A complete answer.')
assert(calls.some(row=>row[0]==='spend'&&row[2]==='thought'&&row[3].picture===true))
assert.equal(refunds.length,0)

seeing=false
const blind=create()
blind.submit('Leo',{question:'What is in this picture?',picture:'eyes'})
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(errors.at(-1)[2],'The loaded model cannot see pictures. No focus was spent.')
assert.equal(calls.filter(row=>row[0]==='spend').length,1)
seeing=true

for(const [provider,seconds] of [['local',300],['vast',150]]){
  const localCalls=[]
  const job=create({model:()=>({provider,ready:true,sees:true}),spend:()=>({ok:true,cost:8}),done:()=>{},
    send:async(...args)=>{localCalls.push(args);return 'Done.'}})
  job.submit('Leo',{question:'How long?',picture:'none'})
  await new Promise(resolve=>setTimeout(resolve,0))
  assert.equal(localCalls[0][3],seconds*1000)
}

const short=create({spend:()=>({ok:false,cost:10,missing:3,seconds:30})})
short.submit('Leo',{question:'Why?',picture:'eyes'})
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(errors.at(-1)[2],'Longer thought costs 10 focus points; 3 missing, available in 30.0 seconds.')
const disabled=create({spend:()=>({ok:false,reason:'thought is turned off in host settings.'})})
disabled.submit('Leo',{question:'Why?',picture:'none'})
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(errors.at(-1)[2],'thought is turned off in host settings.')

let failSend=true
const fail=create({send:async()=>{if(failSend)throw Error('model stopped');return 'ok.'}})
fail.submit('Leo',{question:'Why?',picture:'none'})
await new Promise(resolve=>setTimeout(resolve,0))
assert.deepEqual(refunds.at(-1),['Leo',8])

let release,leoSignal,niaSignal
const slow=create({send:(n,request,image,timeout,status,signal)=>new Promise(resolve=>{
  if(n==='Leo')leoSignal=signal
  else{niaSignal=signal;release=resolve}
})})
slow.submit('Nia',{question:'Wait?',picture:'none'})
slow.submit('Leo',{question:'My own question?',picture:'none'})
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(slow.active('Nia'),true)
slow.cancel('Nia','The world reset.')
assert.deepEqual(refunds.at(-1),['Nia',8])
assert.equal(niaSignal.aborted,true)
assert.equal(leoSignal.aborted,false)
slow.cancel('Leo')
release?.('Too late.')
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(done.length,1)

let open
const limited=create({send:()=>new Promise(resolve=>{open=resolve})})
limited.submit('Leo',{question:'one',picture:'none'})
await new Promise(resolve=>setTimeout(resolve,0))
for(let i=1;i<6;i++)assert.equal(limited.submit('Leo',{question:'queued '+i,picture:'none'}),true)
assert.equal(limited.queued('Leo'),5)
assert.equal(limited.submit('Leo',{question:'too many',picture:'none'}),false)
limited.cancel('Leo','The world reset.')
open?.('Too late.')
await new Promise(resolve=>setTimeout(resolve,0))

let clock=1000,spent=0
const {promise:expired,resolve:finish}=Promise.withResolvers()
const deadline=create({now:()=>clock,busy:()=>{
  clock+=60000
  assert.ok(clock<=181000,'The fake clock passed the deadline without returning')
  return [0]
},spend:()=>{spent++;return {ok:true,cost:8}},failed:(n,req,error)=>finish(error)})
deadline.submit('Leo',{question:'Wait?',picture:'none'})
assert.match(await expired,/150 second limit/)
assert.equal(spent,0)

const serial=[],releaseFirst=[]
const oneAtATime=create({send:async(name,req)=>{
  serial.push(req.question)
  if(req.question==='first')await new Promise(resolve=>releaseFirst.push(resolve))
  return req.question+'.'
}})
oneAtATime.submit('Nia',{question:'first',picture:'none'})
oneAtATime.submit('Nia',{question:'second',picture:'none'})
await new Promise(resolve=>setTimeout(resolve,0))
assert.deepEqual(serial,['first'])
releaseFirst[0]()
await new Promise(resolve=>setTimeout(resolve,0))
assert.deepEqual(serial,['first','second'])
assert.equal(oneAtATime.queued('Nia'),0)

let busyCheck=0
const wait= create({busy:()=>++busyCheck===1?[0]:[],now:()=>20000})
wait.submit('Leo',{question:'Wait for the other answer?',picture:'none'})
await new Promise(resolve=>setTimeout(resolve,300))
assert.equal(busyCheck>=2,true)

const cells=[[1,0,1,'#ff0000']]
let drawCount=0
const canvas={width:0,height:0,getContext(){return {fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){drawCount++},stroke(){}}},toDataURL(type){assert.equal(type,'image/jpeg');return 'model-image'}}
assert.equal(modelPicture(canvas,{cells}),'model-image')
assert.equal(drawCount,3)
assert.equal(modelPicture(canvas,{cells:[]}),null)

const world=createWorld(),turns=[]
let finishThought
const life=createLife(world,{model:()=>({ready:true,sees:false,room:48000}),ready:()=>true,demo:()=>false,engaged:()=>false,
  brain:(kind,c)=>{turns.push(kind+':'+c.name)
    if(kind==='reply'&&c.name==='Leo')return Promise.resolve({say:'',deepThink:{question:'Why?',picture:'none'}})
    if(kind==='deepthink')return new Promise(resolve=>{finishThought=()=>resolve({answer:'Because.'})})
    return Promise.resolve({say:'I am here.'})
  },changed(){},speak(){}})
life.converse('Leo','Room','What matters?')
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(typeof finishThought,'function')
life.converse('Nia','Room','Are you there?')
await new Promise(resolve=>setTimeout(resolve,0))
assert.ok(turns.includes('reply:Nia'),'a normal conversation continues during the second pass')
finishThought()
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(world.minds.Leo.longThoughts[0].answer,'Because.')
assert.equal(world.minds.Leo.thought||'','')

const resetWorld=createWorld()
let finishCancelled,wireSignal
const resetLife=createLife(resetWorld,{model:()=>({ready:true,sees:false,room:48000}),ready:()=>true,demo:()=>false,engaged:()=>false,
  brain:(kind,c,first,timeout,generation,stamp,request,signal)=>kind==='reply'?Promise.resolve({say:'',deepThink:{question:'Why?',picture:'none'}}):
    new Promise(resolve=>{wireSignal=signal;finishCancelled=()=>resolve({answer:'Must be discarded.'})}),changed(){},speak(){}})
const focusBefore=resetWorld.minds.Leo.mood.focus
resetLife.converse('Leo','Room','What matters?')
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(resetWorld.minds.Leo.mood.focus,focusBefore-8)
resetLife.reset()
assert.equal(wireSignal.aborted,true)
assert.equal(resetWorld.minds.Leo.mood.focus,focusBefore)
finishCancelled()
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(resetWorld.minds.Leo.longThoughts.length,0)
console.log('deepthink browser: manager, limits and life wiring passed')
