// The Phone in its own window: its owner's mail, its own voice notes, and nothing left running after it closes.
import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {connect} from '../web/remote.js'
import {ownerPhone,publicView} from '../web/public-view.js'
import {phoneBridge} from '../web/phonebridge.js'
import {createWorld} from '../web/engine.js'
import {send as mail,call} from '../web/messages.js'
import {realWorker} from './screen-rig.mjs'

const word='OWNERWORD',between='RESIDENTSONLY',reply='12345678-1234-4123-8123-123456789abc'
const photo='data:image/jpeg;base64,AAAA'
const has=(v,w)=>JSON.stringify(v)?.includes(w)??false

async function open(t,feed,role){
  let socket
  const old=[globalThis.WebSocket,globalThis.fetch],events=[]
  globalThis.WebSocket=class{readyState=1;constructor(){socket=this}send(){}close(){}}
  globalThis.fetch=async()=>({json:async()=>({role,url:'fixture'})})
  const room=connect('key',{feed,change:(...a)=>events.push(structuredClone(a))})
  for(let i=0;i<12;i++)await Promise.resolve()
  ;[globalThis.WebSocket,globalThis.fetch]=old
  t.after(()=>room.dispose())
  socket.onopen()
  return {room,events,give:text=>socket.onmessage({data:text})}
}

test('a Phone window shows the owner’s mail and call lines, other windows and residents’ mail stay out',async t=>{
  let packets
  await realWorker(t,async r=>{
    await r.input('attach')
    await r.input('phone',{action:'part',id:'one',index:0,text:photo})
    await r.input('phone',{action:'send',to:['Leo'],text:word,id:'one',count:1})
    mail(r.s,'Nia','Leo',between)
    assert.ok(call(r.s,'Leo','call',['You']).ok)
    assert.ok(call(r.s,'You','accept').ok)
    await r.input('phone',{action:'talk',text:word+' spoken'})
    r.packets.length=0
    await r.input('attach');await r.tick(40)
    packets=r.packets.slice()
  })
  assert.ok(packets.some(p=>p[0]==='M'))
  assert.equal(packets.some(p=>p[0]==='M'&&p.includes(between)),false)
  assert.equal(packets.some(p=>/^[AHSP]/.test(p)&&p.includes(word)),false)
  const {room,events,give}=await open(t,'P','host')
  for(const p of packets)if(/^[AHPM]/.test(p))give(p.slice(1))
  const {phone}=room.h
  assert.equal(phone.messages[0].text,word)
  assert.equal(phone.messages[0].picture,photo)
  assert.deepEqual(phone.messages[0].to,['Leo'])
  assert.ok(Object.hasOwn(phone.messages[0].read,'You'))
  assert.equal(phone.call.lines.at(-1).text,word+' spoken')
  assert.ok(!events.some(([kind,h])=>kind==='host'&&h.phone&&!h.phone.messages.length),'never the empty public shape in between')
  for(const [feed,role] of [['S','host'],['P','stream'],['D','stream']]){
    const other=await open(t,feed,role)
    for(const p of packets)if(p[0]==='A'||p[0]==='M')other.give(p.slice(1))
    assert.equal(has([other.room.h,other.room.s,other.events],word),false,feed+role)
  }
})

test('the owner packet is a closed list and never a public view',()=>{
  const packet={note:word,ownerPhone:{secret:word,reply:word,clip:word,phone:{names:['Leo'],thought:word,
    messages:[{id:1,from:'Leo',to:['You'],text:'hi',read:{Leo:1},picture:'https://'+word,extra:word},{id:2,from:'Leo',to:['Nia'],text:word,read:{}}],
    call:{live:['Leo','Nia'],ringing:['You'],from:'Leo',at:1,next:2,lines:[{from:'Leo',text:word}]}}}}
  const out=ownerPhone(packet)
  assert.equal(has(out,word),false)
  assert.deepEqual(out.ownerPhone.phone.messages,[{id:1,from:'Leo',to:['You'],text:'hi',read:{Leo:1}}])
  assert.equal(publicView('M',packet),null)
  assert.equal(ownerPhone({ownerPhone:{}}),null)
  assert.deepEqual(ownerPhone({ownerPhone:{phone:{messages:[null]}}}),{ownerPhone:{phone:{messages:[]}}})
})

test('a voice note answers the Phone window that asked, and the Director when he asked',async()=>{
  const s=createWorld(),posts=[];let works=true
  const {input}=phoneBridge(s,{post:(...a)=>posts.push(a),api:async()=>({ok:works})})
  const note=mail(s,'Leo','You','Hello',undefined,true)
  const play=async extra=>{posts.length=0;assert.ok(input({action:'play',id:note.id,...extra}));await new Promise(r=>setImmediate(r));return posts[0]}
  const [to,data]=await play({reply})
  assert.equal(to,'M');assert.match(data.ownerPhone.clip,/^note-/)
  assert.deepEqual(ownerPhone(data),data)
  assert.equal((await play())[0],'D')
  assert.equal((await play({reply:'x'}))[0],'D')
  works=false
  assert.deepEqual(await play({reply}),['M',{ownerPhone:{failed:true,reply}}])
  assert.equal((await play())[0],'H')
})

test('the Phone page plays only its own notes and leaves nothing running when the studio closes',async t=>{
  const url=new URL('../web/phonepage.js?window',import.meta.url).href
  const stubs={
    './phonepanel.js':'export const mountPhone=(_,o)=>{const f=globalThis.phoneFixture;f.options=o;return f.panel},sendPhone=(_,r)=>{globalThis.phoneFixture.sent.push(r);return true}',
    './remote.js':'export const connect=(_,c)=>{globalThis.phoneFixture.on=c;return globalThis.phoneFixture.room}',
    './voiceplay.js':'export const createVoice=()=>({speech(){globalThis.phoneFixture.spoken++}})',
    './lang.js':'export const msg=x=>x,localize=()=>{},startLanguage=async()=>{}',
    './voicefloor.js':'export const createFloor=()=>({mine:()=>true,dispose(){globalThis.phoneFixture.floors++}})'
  }
  const f=globalThis.phoneFixture={sent:[],updates:[],notices:[],spoken:0,floors:0,stops:0,closes:0,contexts:0,
    room:{live:true,role:'host',s:{},h:{}},
    panel:{notice:x=>f.notices.push(String(x)),update:x=>f.updates.push(x),stop:()=>f.stops++}}
  const timers=new Map(),old=new Map()
  const globals={location:{hash:'#key',pathname:'/phone.html',search:''},history:{replaceState(){}},
    sessionStorage:{getItem:()=>null,setItem(){}},document:{getElementById:()=>({}),documentElement:{},querySelectorAll:()=>[]},
    window:{close(){}},AudioContext:class{constructor(){f.contexts++}createGain(){return {connect(){}}}async resume(){}async close(){f.closes++}},
    setInterval(fn){const id={};timers.set(id,fn);return id},clearInterval:id=>timers.delete(id),setTimeout(){}}
  for(const [k,value] of Object.entries(globals)){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value})}
  const hooks=registerHooks({resolve(name,ctx,next){const stub=ctx.parentURL===url&&stubs[name];return stub?{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true}:next(name,ctx)}})
  t.after(()=>{hooks.deregister();for(const [k,v] of old)if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];delete globalThis.phoneFixture})
  await import(url)
  f.options.send({action:'play',id:4})
  const mine=f.sent[0].reply
  assert.match(mine,/^[0-9a-f-]{36}$/)
  f.on.change('phoneNote',{clip:'note-other',reply})
  assert.deepEqual(f.updates,[])
  f.on.change('phoneNote',{clip:'note-mine',reply:mine})
  assert.deepEqual(f.updates,[{phoneClip:'note-mine'}])
  f.on.change('phoneNote',{failed:true,reply:mine})
  assert.equal(f.notices.length,1)
  f.options.enable()
  assert.equal(timers.size,1)
  for(const fn of timers.values())fn()
  assert.equal(f.spoken,1)
  f.on.closed();f.on.closed()
  assert.equal(timers.size,0)
  assert.deepEqual([f.floors,f.stops,f.closes],[1,1,1])
  f.options.enable()
  assert.equal(f.contexts,1,'no new audio after closing')
})
