import assert from 'node:assert/strict'
import {createDeepThoughts,request,sentence,modelPicture} from '../web/deepthink.js'

assert.deepEqual(request({question:'  What  matters? ',picture:'eyes'}),{question:'What matters?',picture:'eyes'})
for(const picture of ['none','eyes','board','easel','phone','screen','photo:Window','drawing:Blue Sky','model:House'])
  assert.equal(request({question:'Why?',picture}).picture,picture)
for(const picture of ['camera','photo:','photo:a:b','unknown:thing'])
  assert.throws(()=>request({question:'Why?',picture}))
assert.equal(sentence('<think>hidden</think> Visible. More text.'),'Visible. More text.')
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

let failSend=true
const fail=create({send:async()=>{if(failSend)throw Error('model stopped');return 'ok.'}})
fail.submit('Leo',{question:'Why?',picture:'none'})
await new Promise(resolve=>setTimeout(resolve,0))
assert.deepEqual(refunds.at(-1),['Leo',8])

let release
const slow=create({send:()=>new Promise(resolve=>{release=resolve})})
slow.submit('Nia',{question:'Wait?',picture:'none'})
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(slow.active('Nia'),true)
slow.cancel('Nia','The world reset.')
assert.deepEqual(refunds.at(-1),['Nia',8])
release?.('Too late.')
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(done.length,1)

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
const wait= create({busy:()=>++busyCheck===1?[0]:[]})
wait.submit('Leo',{question:'Wait for the other answer?',picture:'none'})
await new Promise(resolve=>setTimeout(resolve,300))
assert.equal(busyCheck>=2,true)

const cells=[[1,0,1,'#ff0000']]
let drawCount=0
const canvas={width:0,height:0,getContext(){return {fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){drawCount++},stroke(){}}},toDataURL(type){assert.equal(type,'image/jpeg');return 'model-image'}}
assert.equal(modelPicture(canvas,{cells}),'model-image')
assert.equal(drawCount,3)
assert.equal(modelPicture(canvas,{cells:[]}),null)
console.log('deepthink browser: 30 assertions passed')
