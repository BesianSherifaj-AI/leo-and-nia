import test from 'node:test'
import assert from 'node:assert/strict'
import {clockStamp} from '../web/clock.js'
import {connect} from '../web/remote.js'
import {realWorker} from './screen-rig.mjs'

test('typed and spoken owner chat carry a date and a display-only Egg clock',t=>realWorker(t,async r=>{
  r.s.sky.sync=false;r.s.sky.hour=9.25
  const clock=clockStamp(r.s)
  await r.input('attach')
  await r.input('chat','Room','typed hello','Leo','ask')
  await r.input('chat','Nia','spoken hello','Nia',{spoken:true,manner:'ask'})
  await r.tick(1)
  const chat=r.packets.filter(p=>p.startsWith('D')).flatMap(p=>JSON.parse(p.slice(1)).host?.chat||[])
  for(const [text,spoken] of [['typed hello',false],['spoken hello',true]]){
    const row=chat.find(m=>m.from==='You'&&m.text===text)
    assert.ok(row,text)
    assert.equal(!!row.spoken,spoken)
    assert.ok(Number.isFinite(Date.parse(row.date)))
    assert.equal(row.displayClock,clock,text)
    assert.equal(row.clock,undefined,text)
  }
}))

test('one history request returns all kept chat while periodic snapshots stay capped and other feeds stay clean',t=>realWorker(t,async r=>{
  const plant='PRIVATE-EARLIER-CHAT'
  r.s.chat=Array.from({length:300},(_,i)=>({id:'chat-'+i,from:'Leo',channel:i===0?'Nia':'Room',text:i===0?plant:'message '+i}))
  await r.input('attach');await r.tick(1)
  const frames=tag=>r.packets.filter(p=>p[0]===tag).map(p=>JSON.parse(p.slice(1)))
  assert.deepEqual(frames('D').find(p=>p.host?.chat).host.chat,r.s.chat.slice(-260))
  assert.equal(frames('R').length,0)
  const ticket='A'.repeat(24)
  await r.input('chatHistory',ticket)
  await r.tick(30)
  const history=frames('R')
  assert.equal(history.length,1)
  assert.deepEqual(history[0],{ticket,session:r.s.session,rows:r.s.chat})
  assert.equal(frames('D').filter(p=>p.host?.chat).length,1,'unchanged chat is omitted from later host snapshots')
  for(const tag of 'ADHSP')assert.doesNotMatch(JSON.stringify(frames(tag)),new RegExp(plant))
  const another={id:'chat-300',from:'Nia',channel:'Room',text:'another'}
  r.s.chat.push(another)
  await r.tick(30)
  assert.deepEqual(frames('D').filter(p=>p.host?.chat).at(-1).host.chat,r.s.chat.slice(-260))
  assert.equal(frames('R').length,1)
}))

test('Studio and Director resolve only their pending history requests and other feeds ignore them',async t=>{
  const {fetch,WebSocket}=globalThis
  const location=Object.getOwnPropertyDescriptor(globalThis,'location')
  Object.defineProperty(globalThis,'location',{configurable:true,value:{pathname:'/index.html'}})
  const sockets=[]
  globalThis.fetch=async(_url,{headers})=>({ok:true,json:async()=>({url:'ws://fixture',role:headers['X-Room-Key']==='viewer'?'stream':'host'})})
  globalThis.WebSocket=class {
    readyState=1
    constructor(){sockets.push(this)}
    sent=[]
    send(v){this.sent.push(v)}
    receive(packet){this.onmessage({data:JSON.stringify(packet)})}
    close(){}
  }
  const rooms=[['owner','D'],['owner','S'],['owner','P'],['viewer','D']].map(([key,feed])=>connect(key,{feed}))
  const studio=connect('owner',{studio:Promise.resolve()})
  t.after(()=>{
    rooms.forEach(r=>r.dispose());studio.dispose();Object.assign(globalThis,{fetch,WebSocket})
    if(location)Object.defineProperty(globalThis,'location',location);else delete globalThis.location
  })
  await new Promise(setImmediate)
  sockets.forEach(s=>{s.onopen();s.receive({full:true,engineId:'one',snap:{time:1}})})
  const [owner,...others]=rooms
  const [socket]=sockets,result=owner.earlierChat()
  const studioSocket=sockets.at(-1),studioResult=studio.earlierChat()
  assert.equal(studioSocket.sent[0],'D:owner','Studio uses the private feed through its normal entry point')
  assert.equal(owner.earlierChat(),result,'a second click shares the pending request')
  const [kind,request]=JSON.parse(socket.sent.at(-1))
  assert.equal(kind,'chatHistory')
  assert.deepEqual(JSON.parse(studioSocket.sent.at(-1)),[kind,request])
  const rows=[{id:'earlier',text:'private'}]
  sockets.forEach(s=>s.receive({chatHistory:{request:'different',session:'old',rows:[]}}))
  sockets.forEach(s=>s.receive({chatHistory:{request,session:'egg',rows}}))
  assert.deepEqual(await result,{session:'egg',rows})
  assert.deepEqual(await studioResult,{session:'egg',rows})
  for(const [i,room] of others.entries()){
    assert.equal(await room.earlierChat(),null)
    assert.equal(sockets[i+1].sent.length,1,'only the socket key was sent')
    assert.deepEqual(room.h,{})
  }
  const cancelled=owner.earlierChat()
  socket.receive({full:true,engineId:'replacement',snap:{time:1}})
  assert.equal(await cancelled,null)
})
