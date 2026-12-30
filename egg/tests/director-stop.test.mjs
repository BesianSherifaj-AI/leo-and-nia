// Exercise Director's real composer and wire boundary with no microphone or network.
import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'

const stubs={
  './ui.js':`export const $=id=>globalThis.director.nodes[id],h=()=>({}),text=()=>{},button=(t,fn,c,attr)=>({...attr,setAttribute(){},removeAttribute(){}}),icon=()=>{}`,
  './lang.js':'export const msg=t=>t,localize=()=>{}',
  './agenda.js':'export const catalog={}',
  './mic.js':`export function createMic(o){globalThis.director.mic=o}
    export function bindLiveMic(o){globalThis.director.live=o;return {pushToTalk(){},destination(){},sent(){}}}`
}
const hooks=registerHooks({resolve(name,context,next){
  return Object.hasOwn(stubs,name)?{url:'data:text/javascript,'+encodeURIComponent(stubs[name]),shortCircuit:true}:next(name,context)
}})
const {createTalk,guardSend}=await import('../web/control-talk.js')
hooks.deregister()

function open(t,{target='Leo',secret=true,manner='order'}={}){
  const nodes={},sent=[],receipts=[]
  for(const id of ['command','to','say','private','manner','mic','ask-guide','ask-note','toast','send','panel','route-mark','route-text','kept','live-mic','mic-partial','mic-countdown','connect-mind']){
    nodes[id]={value:'',dataset:{},children:[],append(el){this.children.push(el)},get lastChild(){return this.children.at(-1)},
      setAttribute(){},removeAttribute(){},replaceChildren(){},querySelectorAll:()=>[],focus(){},addEventListener(){}}
  }
  const page=globalThis.director={nodes}
  globalThis.document={body:{dataset:{}}}
  t.after(()=>{delete globalThis.document;delete globalThis.director})
  const room={live:true,role:'host',h:{settings:{manner},stops:{Leo:7,Nia:12}},
    s:{minds:{Leo:{residentId:'a'},Nia:{residentId:'b'}}},
    send(...a){sent.push(a);return true},
    async deliverWithId(id,...a){receipts.push(id);sent.push(a);return true}}
  const mind={mode:'providers',status:()=>({ready:true,generation:4}),cancelPoll(){},poll:async()=>true}
  guardSend(room,{isPrivate:()=>nodes.private.checked,cancelDraft:n=>talk.cancelDraft(n)})
  const talk=createTalk({room:()=>room,mind:()=>mind,prefs:{private:secret,sayNow:true},
    keep(){},toast(){},chosen:()=>'Leo',saveDraft(d){page.draft=d}})
  nodes.to.value=target;nodes.to.onchange()
  const submit=()=>nodes.command.onsubmit({preventDefault(){}})
  nodes.command.requestSubmit=submit
  return {...page,room,sent,receipts,talk,submit,mind}
}

test('Director freezes Ask on the wire for typed, quick and panel chat only',async t=>{
  const p=open(t,{manner:'ask',secret:false})
  p.nodes.say.value='Are you free?'
  await p.submit()
  p.talk.order('Look here.')
  p.room.send('chat','Leo','Play.')
  p.talk.order('Stop')
  p.room.send('task','Leo','drop',3)
  assert.deepEqual(p.sent,[['chat','Room','Are you free?','Leo','ask'],['chat','Room','Look here.','Leo','ask'],
    ['chat','Leo','Play.',undefined,'ask'],['stop','Leo'],['task','Leo','drop',3]])
})

for(const [secret,target,expected] of [
  [true,'Leo',[['chat','Leo','Go','Leo','order',7]]],
  [false,'Leo',[['chat','Room','Go','Leo','order',12]]],
  [true,'everyone',[['chat','Leo','Go','Leo','order',7],['chat','Nia','Go','Nia','order',12]]]
])test('recorded '+(secret?'private ':'public ')+target+' carries the right Stop revision per copy',async t=>{
  const p=open(t,{secret,target})
  p.mic.state('opening')
  if(secret&&target==='Leo')p.room.h.stops.Nia++
  p.mic.done('Go',{},true)
  await new Promise(setImmediate)
  assert.deepEqual(p.sent,expected)
  assert.equal(new Set(p.receipts).size,expected.length)
})

for(const [secret,target] of [[true,'Leo'],[false,'Leo'],[true,'everyone']])
test('Stop elsewhere holds earlier '+(secret?'private ':'public ')+target+' speech for review',async t=>{
  const p=open(t,{secret,target})
  p.mic.state('opening')
  p.room.h.stops.Leo=13
  p.mic.done('Walk',{},true)
  assert.deepEqual(p.sent,[])
  assert.equal(p.nodes.say.value,'Walk')
  assert.equal(p.nodes.private.checked,secret)
})

test('a Stop while confirming recorded Ask never releases the transcript',async t=>{
  const p=open(t,{manner:'ask'})
  p.mind.poll=async()=>{p.room.h.stops.Leo=14;return true}
  p.mic.state('opening')
  p.mic.done('Come',{},true)
  await new Promise(setImmediate)
  assert.deepEqual(p.sent,[])
  assert.equal(p.nodes.say.value,'Come')
})

for(const cmd of [['stop','everyone'],['task','Leo','now','j1',4],['task','Leo','drop','j1',4],['direct','Leo','draw','a star']])
test('a newer '+cmd.join(' ')+' preempts pending Ask before the worker answers',async t=>{
  const p=open(t,{manner:'ask'})
  const gate=Promise.withResolvers()
  p.mind.poll=()=>gate.promise
  p.nodes.say.value='Please come.'
  const pending=p.submit()
  p.room.send(...cmd)
  gate.resolve(true)
  await pending
  const expected=cmd[0]==='direct'?[...cmd,{secret:true}]:cmd
  assert.deepEqual(p.sent,[expected])
  assert.equal(p.nodes.say.value,'Please come.')
})

test('quick Stop holds speech locally before acknowledgement, but another resident’s Stop does not',async t=>{
  const p=open(t)
  p.mic.state('opening')
  p.room.send('stop','Nia')
  p.mic.done('First',{},true)
  await new Promise(setImmediate)
  p.mic.state('opening')
  p.talk.order('Stop')
  p.mic.done('Second',{},true)
  await new Promise(setImmediate)
  assert.deepEqual(p.sent,[['stop','Nia'],['chat','Leo','First','Leo','order',7],['stop','Leo']])
  assert.equal(p.nodes.say.value,'Second')
})
