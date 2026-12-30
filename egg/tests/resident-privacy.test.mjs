import test from 'node:test'
import assert from 'node:assert/strict'
import {realWorker,wire} from './screen-rig.mjs'
import {phoneAction} from '../web/phone.js'
import {openApp} from '../web/deskapps.js'
import messages from '../web/apps/messages.js'
import {createGate} from '../web/screen-gate.js'
import {connect} from '../web/remote.js'
const token='Orchid778', photo='data:image/png;base64,b3JjaGlk'
const has=v=>JSON.stringify(v)?.includes(token)
const turns=r=>r.packets.filter(x=>x[0]==='T').map(x=>JSON.parse(x.slice(1)))
const tagged=(r,c)=>r.packets.filter(x=>x[0]===c).map(x=>JSON.parse(x.slice(1)))
function worker(name,f){test(name,t=>realWorker(t,async r=>{await r.input('attach');await r.tick(1);r.packets.length=0;await f(r)}))}
function clean(v){
  for(const marker of [token,photo,'note-private'])assert.equal(JSON.stringify(v).includes(marker),false,marker)
}
for(const action of ['view','play'])worker('private '+action+' never reaches a public connection',async r=>{
 if(action==='view')await r.input('phone',{action:'part',id:'one',index:0,text:photo})
 await r.input('phone',{action:'send',to:['Leo'],text:token,...(action==='play'?{voice:true}:{id:'one',count:1})})
 assert.ok(phoneAction(r.s,'Leo','take').ok)
 const saved=globalThis.fetch
 globalThis.fetch=async (url,init)=>url==='/api/speak'?{ok:true,json:async()=>({ok:true})}:saved(url,init)
 assert.ok(phoneAction(r.s,'Leo',action+' 1').ok)
 await r.tick(8)
 await r.input('attach');await r.tick(10)
 assert.ok(has(tagged(r,'D')))
 for(const k of 'AHSP')clean(tagged(r,k))
 assert.ok(tagged(r,'A').every(p=>!p.snap?.phoneClip))
})
worker('desk Messages and private edits never reach the monitor, notices or storage',async r=>{
 await r.input('resident','edit','Leo',{feeling:token,goal:token,guidance:token,persona:token})
 await r.input('phone',{action:'send',to:['Leo'],text:token})
 openApp(r.s,'Leo','messages')
 await r.tick(35)
 await r.input('program','app','','messages')
 await r.tick(35)
 const w=wire(),stored={}
 globalThis.localStorage={getItem:k=>stored[k],setItem:(k,v)=>stored[k]=v}
 let receive
 const gate=createGate({link:{open:false},connectTo:(key,c)=>{receive=c;return w.connectTo(key,c)},watch:()=>()=>{}})
 for(const p of tagged(r,'H'))p.ran?receive.change('ran',p.ran):w.deliver(p)
 receive.change('ran',{text:token});receive.error(token);receive.note(token)
 clean(stored)
 for(const k of 'AHSP')clean(tagged(r,k))
 for(const p of tagged(r,'A'))if(p.snap?.desk?.app==='messages'){
   const rendered=[]
   messages.draw(null,null,p.snap.desk.doc,{text:v=>rendered.push(v),panel(){},colors:{}})
   clean(rendered)
 }
 gate.dispose()
})
worker('shared mail survives drop, rename immediately refreshes the Director thread',async r=>{
 await r.input('phone',{action:'send',to:['Leo','Nia'],text:token})
 await r.input('chat','Nia',token,'Nia')
 await r.tick(35)
 await r.input('resident','drop','Leo')
 assert.deepEqual(r.s.messages[0]?.to,['Nia'])
 await r.tick(35);r.packets.length=0
 await r.input('resident','rename','Nia','Mar')
 await r.tick(35)
 assert.ok(tagged(r,'D').some(p=>p.host?.chat?.some(m=>m.channel==='Mar'&&m.text===token)))
 assert.equal(r.s.messages[0].text,token)
})
worker('late or replaced recipient refuses delivery and reports failure',async r=>{
 const id=r.s.minds.Leo.residentId
 await r.input('resident','drop','Leo')
 await r.input('chat','Leo',token,'Leo')
 assert.ok(tagged(r,'D').some(p=>p.error||p.note))
 await r.input('resident','rename','Nia','Leo')
 const receipt=crypto.randomUUID()
 await r.input('deliver',receipt,{Leo:id},['chat','Leo',token,'Leo'])
 await r.tick(35)
 clean(r.s.chat);clean(turns(r))
 assert.ok(tagged(r,'H').some(p=>p.receipt===receipt&&p.ok===false))
})
worker('older save discards orphan addresses and keeps unfinished writing private',async r=>{
 const {upgrade}=await import('../web/engine.js')
 await r.input('resident','drop','Leo')
 const s=structuredClone(r.s)
 s.chat.push({channel:'Leo',text:token})
 s.messages.push({from:'You',to:['Leo'],text:token,read:{}})
 s.drafts.Leo=token
 s.minds.Nia.doing={kind:'write',secret:true,text:token,step:0}
 s.people.Nia.queue=[{op:'write',text:token}]
 upgrade(s)
 clean([s.chat,s.messages,s.drafts,s.people.Nia.queue])
 assert.ok(s.minds.Nia.doing?.step||!s.minds.Nia.doing?.text)
 assert.ok(s.minds.Nia.book.some(m=>m.secret&&has(m)))
})
worker('archive after reuse',async r=>{
 const saved=globalThis.fetch,archived=[]
 globalThis.fetch=async (url,opts)=>{
 const req=JSON.parse(opts.body)
 if(url==='/api/archive'){
 if(req.op==="store"){archived.push(...req.rows.map(row=>({...row,owner:req.owner})));return {ok:true,json:async()=>({stored:req.rows.length})}}
 return {ok:true,json:async()=>({rows:archived.filter(row=>row.owner===req.owner&&(!row.private||req.includePrivate)&&row.text.includes(req.word))})}
 }
 return saved(url,opts)
 }
 await r.input("chat","Leo","my flower is "+token,"Leo");await r.tick(10)
 const {live}=await import("../web/mind.js")
 for(let i=0;i<170;i++)live(r.s,"Leo","moment"+i)
 await r.tick(40);assert.ok(has(archived));r.packets.length=0
 await r.input('resident','drop','Leo');await r.input('resident','rename','Nia','Leo')
 await r.input('chat','Leo','what is my flower?','Leo');await r.tick(35)
 await r.input('thought',turns(r)[0][0],{kind:'talk',reply:'checking',remember:'flower',finished:true});await r.tick(40)
 await r.input('chat','Leo','well?','Leo');await r.tick(35)
 assert.ok(turns(r).length)
 clean(turns(r).at(-1))
})
test('same engine role downgrade',async t=>{
 const sockets=[],out=[]
 let role='host',next
 globalThis.WebSocket=class{readyState=1;constructor(){sockets.push(this)}send(m){out.push(m)}close(){}}
 t.mock.method(globalThis,'fetch',async()=>({json:async()=>({role,url:'fixture'})}))
 t.mock.method(globalThis,'setTimeout',fn=>{next=fn})
 const room=connect('key',{feed:'D'})
 t.after(()=>room.dispose())
 const attach=async()=>{
 for(let i=0;i<12;i++)await Promise.resolve()
 const sock=sockets.at(-1)
 sock.onopen()
 sock.onmessage({data:JSON.stringify({full:true,engineId:'same',snap:{minds:{Leo:{}},time:10}})})
 return sock
 }
 const first=await attach()
 first.onmessage({data:JSON.stringify({host:{chat:[{text:'Orchid778'}],phone:{messages:['Orchid778']}}})})
 first.onclose()
 role='stream';await next();await attach()
 assert.equal(room.role,'stream')
 assert.deepEqual(out,['D:key','key'])
 clean([room.h,room.s]);assert.equal(room.send('chat','Leo','x'),false)
 room.dispose()
})

worker('all packet kinds and every state field are closed by default',async r=>{
 const {publicView}=await import('../web/public-view.js')
 await r.input('attach');await r.tick(5)
 const snap=tagged(r,'A').find(p=>p.full).snap
 const host=tagged(r,'D').find(p=>p.host).host
 function poison(v){
   if(Array.isArray(v))return v.map(poison)
   if(!v||typeof v!=='object')return v
   return {...Object.fromEntries(Object.entries(v).map(([k,x])=>[k,poison(x)])),futureField:token}
 }
 const markFields=(obj,except=[])=>Object.fromEntries(Object.keys(obj).filter(k=>!except.includes(k)).map(k=>[k,token]))
 const privateState=markFields(r.s,Object.keys(snap))
 const privateHost=markFields(host,['inside','saved','worldSpeed','speechSlow','settings','hud','phone','phoneWaiting'])
 const all=poison({...r.s,...privateState,...snap,phoneDisplays:{phone1:{id:'phone1',screen:token,rows:[token],chat:token,image:photo}},phoneClip:{id:'note-private'},
   desk:{app:'messages',doc:{messages:[{text:token}]}},pcs:{nia:{desk:{app:'messages',doc:{messages:[{text:token}]}}}},
   cast:{Leo:{persona:token,voice:{name:token}}},messages:[{text:token,picture:photo,voice:true}],calls:[{lines:[token]}],
   minds:{Leo:{...markFields(r.s.minds.Leo,['thinking','residentId']),feeling:token,goal:token,guidance:token,thought:token,doing:{kind:'write',title:token,idea:token,thought:token}}},
   people:{Leo:{x:1,action:{op:'write',text:token}}},drafts:{Leo:token},chat:[token]})
 const packets=[{full:true,engineId:'x',snap:all,blocks:[['1,2,3',['wood']]],forms:[[],[]],sheets:{wall:[]},inks:{},inkTail:{}},
  {host:poison({...host,...privateHost,settings:markFields(host.settings,['speed']),phone:{names:['Leo'],messages:[{text:token,picture:photo,voice:true}],call:{live:['You','Leo'],lines:[token]}},chat:[token],phoneClip:token})},
  {privateScene:all},{host:{draft:token,privateScene:all}},
  {error:token},{ran:{text:token}},{note:token},{conversations:{Leo:token}},{closed:true},{receipt:'test',ok:true},{futureKind:token}]
 for(const kind of ['A','H','S','P','D','T','C','X','preferences','signal'])for(const packet of packets)clean(publicView(kind,{...packet,futureField:token})??{})
 assert.equal(publicView('A',packets[0]).snap.people.Leo.x,1)
 assert.deepEqual(publicView('preferences',{quality:'mid',draft:token,futureField:token}),{quality:'mid'})
 assert.deepEqual(publicView('signal',{kind:'error',at:5,text:token,futureField:token}),{kind:'error',at:5})
 // Exercise receiving windows as well, even if an upstream sender is faulty.
 for(const [feed,role] of [['S','host'],['P','host'],['D','stream']]){
   let socket
   const seen=[]
   globalThis.WebSocket=class{readyState=1;constructor(){socket=this}send(){}close(){}}
   globalThis.fetch=async()=>({json:async()=>({role,url:'fixture'})})
   const accept=(...args)=>seen.push(args)
   const room=connect('key',{feed,change:accept,error:accept,note:accept})
   for(let i=0;i<8;i++)await Promise.resolve()
   socket.onopen()
   for(const p of packets)if(!p.closed)socket.onmessage({data:JSON.stringify(p)})
   clean([seen,room.h,room.s,room.view()])
   assert.equal(room.s.people.Leo.x,1)
   room.dispose()
 }
 assert.equal(publicView('X',packets[0]),null)
 for(const key of ['note-'+token,'preview-'+token,token]){
   clean(publicView('A',{snap:{caption:{who:'Leo',key}}}))
 }
 assert.deepEqual(publicView('P',packets[1]).host.phone.names,['Leo'])
})

test('remote waits for a matching receipt and fails outstanding sends on replacement',async t=>{
 let socket
 const sent=[]
 globalThis.WebSocket=class{readyState=1;constructor(){socket=this}send(x){sent.push(JSON.parse(x))}close(){}}
 t.mock.method(globalThis,'fetch',async()=>({json:async()=>({role:'host',url:'fixture'})}))
 const room=connect('key',{feed:'D'})
 t.after(()=>room.dispose())
 for(let i=0;i<10;i++)await Promise.resolve()
 const give=p=>socket.onmessage({data:JSON.stringify(p)})
 give({full:true,engineId:'a',snap:{time:1,minds:{Leo:{residentId:'first'}}}})
 const answer=room.deliver('chat','Leo','hello','Leo')
 const [kind,id,owners]=sent[0]
 assert.equal(kind,'deliver');assert.deepEqual(owners,{Leo:'first'})
 give({receipt:id,ok:true})
 assert.equal(await answer,true)
 const pending=room.deliver('chat','Leo','bye','Leo')
 give({full:true,engineId:'b',snap:{time:1,minds:{}}})
 assert.equal(await pending,false)
})

worker('a failed name-only send cannot be retried against a replacement',async r=>{
 await r.input('resident','drop','Leo')
 await r.input('chat','Leo',token,'Leo')
 await r.input('resident','rename','Nia','Leo')
 await r.input('chat','Leo',token,'Leo')
 await r.tick(35)
 clean(turns(r));clean(r.s.chat)
 assert.ok(tagged(r,'H').some(p=>p.error))
})
worker('delivery receipt survives retry and Stop without a duplicate',async r=>{
 const id=crypto.randomUUID(),owners={Leo:r.s.minds.Leo.residentId}
 const send=()=>r.input('deliver',id,owners,['chat','Leo',token,'Leo'])
 await send()
 await r.input('stop','everyone')
 await send()
 assert.equal(r.s.chat.filter(has).length,1)
 assert.equal(tagged(r,'H').filter(p=>p.receipt===id&&p.ok).length,2)
})

test('shared Stage storage drops unknown keys and old unsafe notices',async()=>{
 const w=wire(),stored={'egg-kept':JSON.stringify([{kind:'ran',text:token,futureField:token}])}
 globalThis.localStorage={getItem:k=>stored[k],setItem:(k,v)=>stored[k]=v}
 const gate=createGate({link:{open:false},connectTo:w.connectTo,watch:()=>()=>{}})
 await Promise.resolve()
 w.deliver({error:token})
 clean(stored);gate.dispose()
})

worker('a remaining resident keeps mail from a former sender without granting a namesake access',async r=>{
 const {mailbox}=await import('../web/messages.js')
 r.s.messages.push({from:'Leo',to:['Nia'],text:token,read:{Leo:1}})
 await r.input('resident','drop','Leo')
 assert.ok(has(mailbox(r.s,'Nia')))
 clean(mailbox(r.s,'Leo'))
})

worker('a delayed phone roster cannot redirect mail after a name changes hands',async r=>{
 const owners={Leo:r.s.minds.Leo.residentId}
 await r.input('resident','drop','Leo')
 await r.input('resident','rename','Nia','Leo')
 const id=crypto.randomUUID()
 await r.input('deliver',id,{Leo:r.s.minds.Leo.residentId},['phone',{action:'send',to:['Leo'],text:token,owners}])
 clean(r.s.messages)
 assert.ok(tagged(r,'H').some(p=>p.receipt===id&&!p.ok))
})
