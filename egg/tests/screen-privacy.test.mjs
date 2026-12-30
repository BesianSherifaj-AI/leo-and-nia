import test from 'node:test'
import assert from 'node:assert/strict'
import {createFilter,createGate} from '../web/screen-gate.js'
import {realWorker,wire} from './screen-rig.mjs'

const plant='ZEBRAPLANT'
const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)}
function stringsAndKeys(v,out=[]){if(typeof v==='string')out.push(v);else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){out.push(k);stringsAndKeys(x,out)}return out.join('|')}
const clean=(v)=>assert.equal(stringsAndKeys(v).includes(plant),false,stringsAndKeys(v))

test('Stage filter hides private resident data in real worker snapshots',t=>realWorker(t,async r=>{
  const m=r.s.minds.Leo;m.thought=plant;m.book=[{text:plant}];m.guidance=plant;m.error=plant;m.memory=plant;m.feeling=plant
  m.doing={kind:'task',idea:plant,thought:plant,title:plant,progress:.4};r.s.place=plant;r.s.model=plant
  await r.input('peek','Leo');await r.input('attach');await r.tick(1)
  const pub=r.packetsFor('public'),host=r.packetsFor('host')
  assert.ok(pub.length);clean(pub);assert.ok(r.packets.some(p=>p.startsWith('D')&&p.includes(plant)))
  // Verify both the raw feed and the final Stage projection.
  const f=createFilter(),snap=pub.find(x=>x.snap)?.snap||{}
  clean(f.state(snap));clean(f.host(host.find(x=>x.host)?.host||{}))
}))

test('allow lists recursively drop unnamed fields and preserve named pass through objects',()=>{
  const f=createFilter(),blocks={a:[1]},news={all:true,list:[]},forms=[],sheets={wall:[]},lines=sheets.wall
  const src={blocks,news,forms,formRev:1,shots:[],sheets,lines,time:1,people:{Leo:{x:1}},items:{},gear:{},sky:{x:1},minds:{Leo:{label:plant,doing:{kind:'draw',progress:.5,title:plant,idea:plant,ask:plant,thought:plant,extra:plant},thought:plant,feeling:plant,action:{op:'go'},extra:plant}},events:[{id:1,at:2,who:'Leo',kind:'game',text:plant,extra:plant}],show:{bodies:true,title:plant,goal:plant,production:{screen:1,theme:'blue',extra:plant},extra:plant},stage:{active:true,chat:plant,move:plant,people:{Leo:{on:true,keep:true,frozen:false,extra:plant,chat:plant}},extra:plant},phoneDisplays:{a:{id:'a',color:'#abc',buzz:'word',on:true,chat:plant,app:plant,screen:plant,time:plant,words:plant}},plot:{name:'p',idea:plant,cells:[]},makes:[{id:1,idea:plant,name:'world'}],extra:plant}
  const out=f.state(src);clean(out);for(const k of ['blocks','news','forms','sheets','lines'])assert.equal(out[k],src[k]);assert.deepEqual(out.minds.Leo,{doing:{kind:'draw',progress:.5},thinking:false,thought:1,plain:'Drawing'});assert.equal(out.phoneDisplays.a.buzz,undefined)
  const raw={...src,time:2,caption:{text:'hello'},people:{Leo:{x:9}},items:{i:1},gear:{g:2}}
  const view=f.view(raw);assert.equal(view.people,raw.people);assert.equal(view.items,raw.items);assert.equal(view.gear,raw.gear);assert.equal(view.time,2)
})

test('sounds of private calls and every unknown field stay outside, on each level',()=>{
  const f=createFilter(),x={[plant]:plant};assert.deepEqual(f.state({phoneClip:{id:1,url:plant},...x,minds:{Leo:{doing:{kind:'talk',...x},...x}},events:[{id:1,...x}],show:{production:{theme:'a',...x},...x},stage:{active:true,people:{Leo:{on:true,...x}},...x},makes:[{id:1,...x}],plot:{id:1,...x},phoneDisplays:{a:{id:'a',...x}}}).phoneClip,undefined);clean(f.state({...x,minds:{Leo:{doing:{kind:'talk',...x},...x}},events:[{id:1,...x}],show:{production:{theme:'a',...x},...x},stage:{active:true,people:{Leo:{on:true,...x}},...x},makes:[{id:1,...x}],plot:{id:1,...x},phoneDisplays:{a:{id:'a',...x}}}))
  const host=f.host({...x,settings:{speed:1,...x},hud:{n:'Leo',clock:'1',hear:plant,hears:plant,heard:plant,wish:plant,energy:plant,food:plant,near:[{name:'a',kind:'thing',...x}],...x}});clean(host);assert.deepEqual(Object.keys(host.hud).sort(),['clock','n','near','smell','touch'].sort());assert.deepEqual(Object.keys(host.hud.near[0]).sort(),['name','d','x','y','z','kind'].sort())
})

test('minds expose fixed activity words and count unseen thought text without retaining it',()=>{
  const f=createFilter(),s={people:{Nia:{action:{op:'follow'}}},minds:{Leo:{doing:{kind:'invent',thought:'one',progress:.3}},Nia:{}}}
  assert.equal(f.state(s).minds.Leo.plain,'Inventing');assert.equal(f.state(s).minds.Leo.thought,1);assert.equal(f.state(s).minds.Nia.plain,'Following')
  s.minds={Leo:{doing:{kind:'invent',thought:'two',progress:.3}}};assert.equal(f.state(s).minds.Leo.thought,2);clean(f.state(s))
  const body=['go','follow','circle','ride','greet','kick','body','face','idle','rest','mystery']
  for(const op of body){const x=f.state({minds:{Leo:{action:{op}}}}).minds.Leo.plain;assert.ok(!['Listening to you','Busy for you','Deciding what to do'].includes(x))}
})

test('incremental blocks preserve renderer identities and view pictures only refresh poses',()=>{
  const f=createFilter(),blocks={},news={all:true,n:1,list:[]},stable={x:1}
  const s={blocks,news,people:{You:{x:0}},items:{},gear:{},sky:stable,forms:[]},out=f.state(s),kept=out
  for(let i=0;i<100;i++){blocks[i]=[i%8];news.all=false;news.n++;news.list=[String(i)];assert.equal(f.state(s),kept);assert.equal(out.blocks,blocks);assert.equal(out.news,news);assert.equal(out.sky,stable)}
  const a=f.view({...s,time:1,caption:{id:1},people:{You:{x:1}},items:s.items,gear:s.gear}),b=f.view({...s,time:2,caption:{id:2},people:{You:{x:2}},items:s.items,gear:s.gear})
  assert.notEqual(a,b);assert.equal(a.sky,b.sky);assert.equal(a.people.x,undefined);assert.equal(b.people.You.x,2)
})

test('gate command allow list, fixed callbacks, dot, addresses and tool permissions',async()=>{
  const w=wire(),callbacks=[];let tool={kind:'send',who:'Leo'}
  const gate=createGate({link:{open:false},tool:()=>tool,connectTo:w.connectTo,watch:()=>()=>{},on:{ready:()=>callbacks.push('ready'),failed:()=>callbacks.push('failed'),quitFailed:()=>callbacks.push('quitFailed'),stopFirst:()=>callbacks.push('stopFirst'),notSaved:()=>callbacks.push('notSaved')}})
  await Promise.resolve();assert.equal(gate.word,'live')
  w.deliver({full:true,snap:{time:1,people:{You:{x:0}},minds:{},blocks:{},news:{all:true,list:[]}}});assert.equal(gate.live,true)
  assert.equal(gate.send('pause',true),true);assert.equal(gate.send('stop','Leo'),false);assert.equal(gate.send('free','Leo'),false)
  assert.equal(gate.send('setting','speed',2),true);assert.equal(gate.send('setting','manner','fast'),false)
  assert.equal(gate.send('walk','Leo',{x:1,z:2},false),true);tool={};assert.equal(gate.send('walk','Leo',{x:1,z:2}),false)
  for(const c of [['chat','Room','secret'],['task','Leo','add'],['direct','Leo','draw',plant],['resident','edit','Leo',{pace:'auto'}],['editor',{op:'x'}],['garage',{}],['road',{}],['stop','Leo'],['block','clear'],['block','make','x'],['resident','say','Leo',plant],['releaseControls'],['pause',plant.repeat(9)]])assert.equal(gate.send(...c),false)
  assert.equal(gate.address('director'),'/control.html#');assert.equal(gate.address('bad'),'');assert.deepEqual(callbacks,['ready'])
  gate.dispose()
})

test('errors and notes never reach callbacks, are kept only without Director, and fail clicks in window',async()=>{
  const w=wire(),got=[];const gate=createGate({link:{open:false},connectTo:w.connectTo,watch:()=>()=>{},on:{failed:()=>got.push('failed'),quitFailed:()=>got.push('quitFailed'),stopFirst:()=>got.push('stopFirst')}})
  await Promise.resolve()
  w.deliver({full:true,snap:{people:{You:{}},minds:{}}});gate.send('car','honk');w.deliver({error:plant+' C:\\Users\\x'});assert.deepEqual(got,['failed'])
  w.deliver({note:plant});assert.deepEqual(got,['failed']);assert.equal(JSON.parse(localStorage.getItem('egg-kept')).at(-1).kind,'note')
  gate.send('quit');w.deliver({error:plant});assert.deepEqual(got,['failed']);clean(localStorage.getItem('egg-kept'))
  const {closeFailure}=await import('../web/save-status.js')
  assert.equal(closeFailure,'The save failed, so the room stays open.')
  w.deliver({error:closeFailure});assert.deepEqual(got,['failed','quitFailed'])
  gate.send('quit');w.deliver({state:'waiting'});gate.send('car','honk');w.deliver({error:plant});assert.deepEqual(got,['failed','quitFailed','failed']);gate.dispose()
})

test('a real refused quit keeps the room open and sends only fixed errors outside the Director',t=>realWorker(t,async r=>{
  const original=globalThis.fetch
  globalThis.fetch=(path,o)=>path==='/api/save'?{ok:false,json:async()=>({error:plant})}:original(path,o)
  await r.input('attach')
  await r.input('quit')
  const feed=tag=>r.packets.filter(p=>p[0]===tag).map(p=>JSON.parse(p.slice(1)))
  assert.ok(!feed('A').some(p=>p.closed))
  assert.ok(feed('D').some(p=>p.host?.saveError?.includes(plant)))
  assert.equal(feed('H').at(-1).error,'The save failed, so the room stays open.')
  for(const tag of 'AHSP')clean(feed(tag))
}))

test('host HUD and failure signals expose only fixed fields',async()=>{
  const w=wire(),got=[];const gate=createGate({link:{open:true},connectTo:w.connectTo,watch:()=>()=>{},on:{notSaved:()=>got.push('notSaved'),change:()=>got.push('change'),stopFirst:()=>got.push('stopFirst')}})
  await Promise.resolve();w.deliver({full:true,snap:{people:{You:{}},minds:{}}})
  w.deliver({host:{inside:true,settings:{speed:2,extra:plant},saved:'Save failed',private:plant,hud:{n:'Leo',clock:'10:00',hear:plant,hears:plant,heard:plant,wish:plant,energy:plant,food:plant,smell:{extra:plant},touch:{extra:plant},near:[{name:'chair',kind:'thing',x:1,y:2,z:3,extra:plant},{name:'bad',kind:plant,extra:plant}],extra:plant}}})
  clean(gate.h);assert.equal(gate.h.saved,false);assert.deepEqual(Object.keys(gate.h.settings),['speed']);assert.deepEqual(Object.keys(gate.h.hud).sort(),['n','clock','smell','touch','near'].sort());assert.deepEqual(Object.keys(gate.h.hud.near[0]).sort(),['name','d','x','y','z','kind'].sort());assert.equal(gate.h.hud.near[1].kind,undefined);assert.deepEqual(got,['change','notSaved','change'])
  gate.send('car','honk');w.deliver({note:'Stop first.'});assert.deepEqual(got,['change','notSaved','change','stopFirst']);gate.dispose()
})

// The real line: worker packets through remote.js, so that a copy of the block table or of its news would show.
async function realRoom(t){
  const {connect}=await import('../web/remote.js')
  let socket;const sent=[],old=[globalThis.fetch,globalThis.WebSocket]
  globalThis.fetch=async()=>({ok:true,status:200,json:async()=>({url:'ws://fixture',role:'host'})})
  globalThis.WebSocket=class{readyState=1;constructor(){socket=this}send(v){sent.push(v)}close(){}}
  t.after(()=>{[globalThis.fetch,globalThis.WebSocket]=old})
  const got=[],gate=createGate({link:{open:false},connectTo:connect,watch:()=>()=>{},on:{failed:()=>got.push('failed'),stopFirst:()=>got.push('stopFirst'),notSaved:()=>got.push('notSaved'),quitFailed:()=>got.push('quitFailed'),closed:()=>got.push('closed')}})
  t.after(()=>gate.dispose())
  for(let i=0;i<20&&!socket;i++)await Promise.resolve()
  const give=p=>socket.onmessage({data:JSON.stringify(p)})
  give({full:true,engineId:'e1',snap:{time:1,people:{Leo:{x:0,z:0,action:{op:'go'}},You:{x:0,z:0}},items:{},gear:{},minds:{Leo:{doing:null,thought:'',label:plant}},blocks:{'0,0,0':['wood',0,0]},forms:[],sky:{hour:9}}})
  return {gate,give,sent,got}
}

test('one hundred single block changes cause one full rebuild through the gate',async t=>{
  const {gate,give}=await realRoom(t);let full=0,cells=0
  // As the block renderer reads it (blocks.js): it marks the news as done in place.
  const draw=()=>{const s=gate.view(),n=s.news;if(n.done)return;if(n.all)full++;else cells+=n.list.length;n.done=true}
  draw();assert.equal(full,1)
  const table=gate.s.blocks
  for(let i=1;i<=100;i++){give({snap:{time:1+i/20,people:{Leo:{x:0,z:0},You:{x:0,z:0}},items:{},gear:{}},blocks:[[i+',0,0',['wood',0,0]]]});draw();assert.equal(gate.view().blocks,table)}
  assert.equal(full,1);assert.equal(cells,100);assert.equal(Object.keys(table).length,101)
})

test('the plain word follows the body between two slow packets, and the server words stay outside',async t=>{
  const {gate,give,got,sent}=await realRoom(t)
  assert.equal(gate.s.minds.Leo.plain,'On the way')
  give({snap:{time:2,people:{Leo:{x:0,z:0,action:{op:'follow'}},You:{x:0,z:0}},items:{},gear:{}}})
  assert.equal(gate.s.minds.Leo.plain,'Following')
  give({error:plant});assert.deepEqual(got,[],'an error the Stage did not cause is not its failure')
  gate.send('block','undo');assert.equal(JSON.parse(sent.at(-1))[1],'undo');give({error:plant});assert.deepEqual(got,['failed'])
  give({note:'Stop first.'});assert.deepEqual(got,['failed']);gate.send('car','lights');give({note:'Stop first.'});assert.deepEqual(got,['failed','stopFirst'])
  give({host:{saved:'Save failed'}});give({host:{saved:'Save failed'}});assert.deepEqual(got,['failed','stopFirst','notSaved'])
  clean(gate.s);clean(gate.h);clean(gate.view())
})

test('the activity words are the same as in the world',async()=>{
  const {catalog}=await import('../web/agenda.js'),f=createFilter()
  for(const [kind,row] of Object.entries(catalog))assert.equal(f.state({minds:{Leo:{doing:{kind,idea:plant}}}}).minds.Leo.plain,row.label)
  assert.equal(f.state({minds:{Leo:{doing:{kind:plant}}}}).minds.Leo.plain,'Busy')
})

test('orders of all kinds, open and private, given to the real worker leave no word behind the gate',t=>realWorker(t,async r=>{
  const f=createFilter();let seen=0,raw=0,h={}
  await r.input('peek','Leo');await r.input('attach')
  const look=where=>{for(const p of r.packets.splice(0)){const q=JSON.parse(p.slice(1));if(p[0]==='A'&&q.snap){if(p.includes(plant))raw++;seen++;const out=f.state(q.snap);assert.ok(!stringsAndKeys(out).includes(plant),where+': '+Object.keys(out).filter(k=>stringsAndKeys(out[k]).includes(plant)))}if(p[0]==='S'&&q.host){Object.assign(h,q.host);clean(f.host(h))}}}
  const orders=[['task','Leo','add',null,plant],['task','Nia','add',null,plant,{secret:true}],['chat','Leo',plant,'Leo'],['chat','Room',plant,'Nia'],['direct','Leo','draw',plant],['direct','Nia','draw',plant,{secret:true}],['direct','Leo','site',plant,{secret:true}],['direct','Nia','invent',plant],['resident','guidance','Leo',plant]]
  for(const o of orders){await r.input(...o);await r.tick(40);look(o.slice(0,3).join(' '));for(const n of ['Leo','Nia'])assert.ok(!JSON.stringify(f.state({minds:r.s.minds,people:r.s.people,makes:r.s.grid.makes}).minds[n]).includes(plant),o.join(' '))}
  await r.tick(400);look('later');assert.ok(seen>5,'packets '+seen);assert.ok(JSON.stringify([r.s.minds,h]).includes(plant),'the orders arrived');t.diagnostic('raw public packets with the word: '+raw+' of '+seen)
}))

test('Stage receives no private chat in full or incremental worker packets',t=>realWorker(t,async r=>{
  await r.input('attach')
  await r.tick(1)
  await r.input('chat','Leo',plant,'Leo')
  for(const full of [false,true]){
    r.packets.length=0
    if(full)await r.input('attach')
    await r.tick(35)
    const packets=tag=>r.packets.filter(p=>p[0]===tag).map(p=>JSON.parse(p.slice(1)))
    for(const tag of ['A','H','S','P'])assert.equal(stringsAndKeys(packets(tag)).includes(plant),false,tag)
    assert.ok(packets('D').some(p=>stringsAndKeys(p.host?.chat).includes(plant)))
    assert.ok(packets('S').some(p=>p.host.settings.speed))
  }
}))

test('a private writing request cannot publish its subject as a public note',t=>realWorker(t,async r=>{
  await r.input('attach')
  await r.input('direct','Leo','write',plant,{secret:true})
  const answered=new Set()
  for(let i=0;i<100;i++){
    await r.tick(10)
    for(const p of r.packets)if(p[0]==='T'){
      const [id,kind,c]=JSON.parse(p.slice(1))
      if(answered.has(id))continue
      answered.add(id)
      await r.input('thought',id,kind==='note'?{text:c.subject}:{steps:[],then:'finished'})
    }
  }
  assert.ok(answered.size)
  assert.equal(r.packets.some(p=>/^[AHSP]/.test(p)&&p.includes(plant)),false)
  assert.equal(stringsAndKeys(r.s.notes2).includes(plant),false)
  assert.ok(stringsAndKeys(r.s.minds.Leo.book).includes(plant))
}))

test('a reused name inherits neither private chat history nor phone messages',t=>realWorker(t,async r=>{
  await r.input('attach')
  await r.input('chat','Leo',plant,'Leo')
  await r.input('phone',{action:'send',to:['Leo'],text:plant})
  await r.tick(35)
  assert.ok(stringsAndKeys(r.s.chat).includes(plant))
  assert.ok(stringsAndKeys(r.s.messages).includes(plant))
  await r.input('resident','drop','Leo')
  await r.input('resident','rename','Nia','Leo')
  r.packets.length=0
  await r.input('chat','Leo','hello there','Leo')
  await r.tick(70)
  const turns=r.packets.filter(p=>p[0]==='T').map(p=>JSON.parse(p.slice(1)))
  assert.ok(turns.some(([,kind,c])=>kind==='hear'&&c.name==='Leo'))
  clean(turns)
  clean(r.s.messages)
}))

test('Stage packets omit phone text even while the resident reads it',t=>realWorker(t,async r=>{
  const {phoneAction}=await import('../web/phone.js')
  await r.input('attach')
  await r.input('phone',{action:'send',to:['Leo'],text:plant})
  assert.ok(phoneAction(r.s,'Leo','take').ok)
  assert.ok(phoneAction(r.s,'Leo','read You').ok)
  await r.tick(2)
  assert.ok(r.packets.some(p=>p[0]==='D'&&p.includes(plant)))
  assert.equal(r.packets.some(p=>/^[AHS]/.test(p)&&p.includes(plant)),false)
}))

test('Stage identifies as an ordinary host even when the studio is showing',async t=>{
  const {connect}=await import('../web/remote.js')
  const sockets=[],keys=[]
  t.mock.method(globalThis,'fetch',async()=>({json:async()=>({url:'fixture',role:'host'})}))
  const previous=globalThis.WebSocket
  globalThis.WebSocket=class{constructor(){sockets.push(this)}send(key){keys.push(key)}close(){}}
  t.after(()=>{globalThis.WebSocket=previous})
  const gate=createGate({shown:Promise.resolve(),watch:()=>()=>{},connectTo:(_,on)=>connect('owner',on)})
  const director=connect('owner',{feed:'D'}),phone=connect('owner',{feed:'P'})
  t.after(()=>{gate.dispose();director.dispose();phone.dispose()})
  for(let i=0;i<10;i++)await Promise.resolve()
  for(const socket of sockets)socket.onopen()
  assert.deepEqual(keys,['owner','D:owner','P:owner'])
})

test('renaming keeps the same resident’s messages and leaves their words intact',t=>realWorker(t,async r=>{
  await r.input('attach')
  await r.input('phone',{action:'send',to:['Nia'],text:'Nia'})
  await r.input('chat','Nia','Nia','Nia')
  await r.input('resident','rename','Nia','Mira')
  assert.equal(r.s.messages.at(-1).to[0],'Mira')
  assert.equal(r.s.messages.at(-1).text,'Nia')
  assert.equal(r.s.chat.at(-1).channel,'Mira')
  assert.equal(r.s.chat.at(-1).text,'Nia')
}))

test('the phone receives the roster without the private inbox',t=>realWorker(t,async r=>{
  await r.input('attach')
  await r.input('phone',{action:'send',to:['Leo'],text:plant})
  await r.tick(35)
  const phone=r.packets.filter(p=>p.startsWith('P')).map(p=>JSON.parse(p.slice(1))).at(-1)?.host.phone
  assert.deepEqual(phone?.names,['Leo','Nia'])
  clean(phone)
}))
test('legacy studio requests Director privileges only on its two original paths',async t=>{
  const {connect}=await import('../web/remote.js')
  const keys=[]
  t.mock.method(globalThis,'fetch',async()=>({json:async()=>({url:'fixture',role:'host'})}))
  const old=[globalThis.WebSocket,globalThis.location]
  t.after(()=>{[globalThis.WebSocket,globalThis.location]=old})
  let socket
  globalThis.WebSocket=class{constructor(){socket=this}send(k){keys.push(k)}close(){}}
  for(const pathname of ['/','/index.html','/screen.html']){
    globalThis.location={pathname}
    const c=connect('owner',{studio:Promise.resolve()})
    for(let i=0;i<10;i++)await Promise.resolve()
    socket.onopen();c.dispose()
  }
  assert.deepEqual(keys,['D:owner','D:owner','owner'])
})

test('Stage hears only numeric Stop cutoffs for visible people and distinguishes a restarted engine from a repeated frame',async t=>{
  const {gate,give}=await realRoom(t)
  const frame=engineId=>({full:true,engineId,snap:{time:2,people:{Leo:{x:0,z:0},You:{x:0,z:0}},items:{},gear:{},
    session:plant,voiceCut:{Leo:3,You:plant,[plant]:5},heard:{ref:2,words:plant}}})
  give(frame('e1'))
  const first=gate.view()
  assert.deepEqual(first.voiceCut,{Leo:3})
  assert.ok(Number.isSafeInteger(first.session))
  clean(first)
  give(frame('e1'))
  assert.equal(gate.view().session,first.session)
  give(frame('e2'))
  assert.notEqual(gate.view().session,first.session)
  clean(gate.view())
  give({snap:{time:3,people:{Leo:{x:0,z:0}},gear:{},items:{},voiceCut:{}}})
  assert.deepEqual(gate.view().voiceCut,{})
})
