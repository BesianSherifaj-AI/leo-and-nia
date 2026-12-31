import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'

const word='zanzibar',flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve()}
const status={isolated:true,generation:1,provider:'local',model:'fixture',ready:true,sees:false,remoteOnly:false}
let serial=0
async function rig(t,run,options={}){
  const kernel=new URL('../web/worker.js?private='+ ++serial,import.meta.url).href
  const stubs={'./recorder.js':'export const createRecorder=()=>globalThis.privateRecorder','./scene.js':'export const createSceneAsync=async()=>globalThis.privateScene','./physics.js':'export const initPhysics=async()=>{}','./picture-tasks.js':'export const nextTask=()=>Promise.resolve()'}
  const hooks=registerHooks({resolve(spec,ctx,next){const source=ctx.parentURL===kernel&&stubs[spec];return source?{url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true}:next(spec,ctx)}})
  let ms=0,loop,socket,seed=7331
  const answered=new Set()
  const random=Math.random
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  t.mock.method(Date,'now',()=>1800000000000+ms)
  const packets=[],old=new Map()
  const globals={window:{},privateRecorder:{questionStart(){},questionEnd(){},host(){},tick(){},async close(){}},privateScene:{prepareEyes(){},setScenery(){},focusEyes(){},built:()=>true,dressed:()=>true,dispose(){}},document:{getElementById:()=>new EventTarget(),createElement:()=>({getContext:()=>({}),toDataURL:()=>''})},performance:{now:()=>ms},setInterval(fn){loop=fn;return 1},clearInterval(){},setTimeout(){return 1},clearTimeout(){},WebSocket:class{readyState=1;constructor(){socket=this}send(p){packets.push(p)}},async fetch(path){return {ok:true,json:async()=>path==='/api/status'?(options.status||status):{revision:0}}}}
  for(const [k,v] of Object.entries(globals)){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v})}
  t.after(()=>{Math.random=random;if(socket){socket.readyState=3;socket.onclose()}hooks.deregister();for(const [k,v]of old)if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]})
  await import(kernel);await window.boot('','');const {s,life}=window.egg;s.people.You.away=true;s.settings.auto=!!options.auto
  const printedRows=[]
  let printed=s.printed||[]
  const watchPrints=rows=>new Proxy(rows,{get(target,key){if(key==='push')return (...items)=>{printedRows.push(...items.map(item=>structuredClone(item)));return Array.prototype.push.apply(target,items)};return Reflect.get(target,key)}})
  printed=watchPrints(printed)
  Object.defineProperty(s,'printed',{configurable:true,get(){return printed},set(rows){printed=watchPrints(rows)}})
  for(const m of Object.values(s.minds))m.initiative=!!options.auto
  const input=async(...a)=>{socket.onmessage({data:JSON.stringify(a)});await flush()}
  const tick=async(n=1,answerer)=>{for(let i=0;i<n;i++){ms+=options.step||200;loop();await flush();const qs=packets.splice(0);for(const p of qs){if(p[0]==='T'&&answerer){const [id,k,c]=JSON.parse(p.slice(1));if(answered.has(id))continue;const reply=await answerer(k,c);if(reply!==undefined){answered.add(id);await input('thought',id,reply)}}else packets.push(p)}}}
  const publicPackets=()=>packets.filter(p=>p[0]==='A').map(p=>JSON.parse(p.slice(1)))
  const directorMind=()=>{
    const mind=packets.findLast(p=>p[0]==='D'&&JSON.parse(p.slice(1)).privateScene?.minds)
    const visible=publicPackets().at(-1)?.snap.minds?.Leo
    assert.ok(visible)
    assert.equal(visible.feeling,undefined)
    assert.equal(visible.feelingHost,undefined)
    assert.equal(visible.doing?.host,undefined)
    return JSON.parse(mind.slice(1)).privateScene.minds.Leo
  }
  const wordPackets=(w=word)=>packets.filter(p=>p[0]==='A'&&p.toLowerCase().includes(w)).map(p=>JSON.parse(p.slice(1)))
  await input('attach')
  return run({s,life,input,tick,packets,publicPackets,wordPackets,printedRows,directorMind,get ms(){return ms}})
}
const stroke={see:'a zanzibar grows',strokes:[{part:'line',d:'line 15 20 70 70',color:'red'}],then:'finished',title:'The Great Zanzibar',series:'Zanzibar series',say:'This zanzibar is nearly done.'}
const wall={part:'wall',color:'red',from:[2,0,2],to:[6,2,2]},top={part:'top',color:'wood',from:[4,3,2],to:[4,5,2]}
const huge='fill("stone", 0, 0, 0, 7, 9, 7)'
let wanted={kind:'draw',idea:'a red zanzibar',program:''},actStarted=false,blockTurn=0,codeTurn=0
function modelAnswer(k,c){
  if(k==='togetherReply')return {accept:false,think:'not now',say:''}
  if(k==='hear'){actStarted=true;return {kind:'order',task:wanted.idea,steps:[{do:'start',activity:wanted.kind==='site'?'outside build':wanted.kind,idea:wanted.idea,together:'alone'}],finished:true,when:'now',reply:''}}
  if(k==='act'){
    if(!actStarted){actStarted=true;return {think:'zanzibar',steps:[{do:'start',activity:wanted.kind==='site'?'outside build':wanted.kind,idea:wanted.idea,together:'alone'}],then:'keep going'}}
    return {think:'zanzibar',steps:[],then:'finished'}
  }
  if(k==='stroke')return {...stroke}
  if(k==='blocks'){const turn=blockTurn++;return {see:'a zanzibar grows',blocks:turn===0?[wall]:turn===1?[top]:[],then:turn<2?'keep going':'finished',title:'The Great Zanzibar',say:'This zanzibar is nearly done.'}}
  if(k==='site'){
    const base={see:'a zanzibar grows',remove:[],press:[],place:wanted.program?[]:[{part:'wall',kind:'stone',from:[0,0,0],to:[0,0,0],facing:'south',data:0,hollow:false}],shapes:[],title:'The Great Zanzibar',say:'This zanzibar is nearly done.',then:'finished',program:wanted.program||''}
    return base
  }
  if(k==='code'){if(!codeTurn++)return {do:'build it',name:'Zanzibar Plan',program:'fill("stone", 0, 0, 0, 1, 1, 1)'};return {do:'leave'}}
  if(k==='cook')return {put:['water','salt'],seconds:5,dish:'Zanzibar soup',think:'zanzibar',then:'finished'}
  if(k==='invent')return {name:'Zanzibar Lamp',what:'a zanzibar lamp',size:'hand',does:['light'],speed:1,tone:3,parts:[{name:'body',shape:'box',at:[5,5,5],size:[2,2,2],tilt:[0,0,0],color:'#d84b3c',moves:'still',axis:'x',glow:false}]}
  return {think:'zanzibar',say:'',then:'finished',title:'The Great Zanzibar'}
}
function hits(value,w=word,path='$',out=[]){
  if(typeof value==='string'){if(value.toLowerCase().includes(w))out.push(path);return out}
  if(Array.isArray(value))value.forEach(v=>hits(v,w,path,out))
  else if(value&&typeof value==='object')for(const [k,v]of Object.entries(value))hits(v,w,path+'.'+k,out)
  return out
}
const matrix=[]
for(const [way,kinds]of [['message private',['draw','build','site','printsite','computer','invent','plan','cook']],['list private',['draw','build','site','printsite','computer','invent','plan','cook']],['activity private',['draw','build','site','printsite','computer','plan','cook']],['invent private',['invent']],['message open',['draw']],['list open',['draw']],['activity open',['draw']],['invent open',['invent']]])for(const kind of kinds)matrix.push([way,kind])
const ideas={draw:'a red zanzibar',build:'a zanzibar tower',site:'a zanzibar hut',printsite:'a zanzibar hut',computer:'a zanzibar plan',invent:'a zanzibar lamp',plan:'a zanzibar hut',cook:'zanzibar soup'}
const done=(s,kind,base,printedRows)=>kind==='draw'?s.gallery.length>base.gallery:kind==='build'?s.world.length>base.world:kind==='computer'||kind==='printsite'||kind==='plan'?printedRows.length>base.printed&&s.prints.length===0:kind==='invent'?s.things.length>base.things:kind==='cook'?(s.kitchen?.length||0)>base.kitchen:s.grid.makes.slice(base.makes).some(m=>m.done)
const maxTicks=700
for(const [way,kind]of matrix)test(`${way}: ${kind}`,t=>rig(t,async({s,input,tick,publicPackets,wordPackets,printedRows})=>{
  wanted={kind:kind==='printsite'||kind==='plan'?'site':kind,idea:ideas[kind],program:kind==='printsite'?huge:kind==='plan'?JSON.stringify({op:'editor',cmd:{op:'build',name:'Zanzibar Plan',source:'box 0 0 1 1 1'}}):''};actStarted=false;blockTurn=0;codeTurn=0
  const privateOrder=way.endsWith('private'),start=wordPackets().length,base={gallery:s.gallery.length,world:s.world.length,printed:printedRows.length,things:s.things.length,kitchen:s.kitchen?.length||0,makes:s.grid.makes.length}
  if(way.startsWith('message'))await input('chat',privateOrder?'Leo':'Room',ideas[kind],'Leo')
  else if(way.startsWith('list'))await input('task','Leo','add',null,ideas[kind],privateOrder?{secret:true}:undefined)
  else if(way.startsWith('invent'))await input('direct','Leo','invent',ideas[kind],privateOrder?{secret:true}:undefined)
  else await input('direct','Leo',wanted.kind,ideas[kind],privateOrder?{secret:true}:undefined)
  const qtexts=[]
  const loud=[],answerer=(k,c)=>{qtexts.push(JSON.stringify(c));if(!c.private)loud.push(k);return modelAnswer(k,c)}
  for(let i=0;i<maxTicks&&!done(s,kind,base,printedRows);i++)await tick(1,answerer)
  const finish=done(s,kind,base,printedRows)
  assert.ok(finish,`work did not finish: ${JSON.stringify({doing:s.minds.Leo.doing,tasks:s.minds.Leo.tasks,prints:s.prints,printed:s.printed,makes:s.grid.makes.slice(base.makes),types:s.grid.types})}`)
  for(let end=0;end<10;){const before=s.time;await tick(1,answerer);end+=Math.max(0,s.time-before)}
  const ps=wordPackets().slice(start),found=[...new Set(ps.flatMap(p=>hits(p)))].sort(),places=found.join(', ')||'(none)'
  assert.ok(qtexts.length&&qtexts.every(q=>q.toLowerCase().includes(word)),`model did not receive planted word in all questions: ${qtexts}`)
  if(privateOrder){
    // resident.py tells the model to keep it to itself only when the question says private.
    assert.deepEqual(loud,[],'questions of a private order without the private mark')
    // The other resident is asked something open right after: nothing of the private words is in what the other knows.
    const other=[]
    await input('chat','Room','What did Leo do today?','Nia')
    for(let i=0;i<20;i++)await tick(1,(k,c)=>{if(c.name==='Nia')other.push(JSON.stringify(c));return undefined})
    assert.ok(other.length,'the other resident was not asked')
    assert.ok(other.every(q=>!q.toLowerCase().includes(word)),`the other resident was given the private word: ${other.map(q=>q.slice(Math.max(0,q.toLowerCase().indexOf(word)-150),q.toLowerCase().indexOf(word)+60))}`)
  }
  if(kind==='build')assert.ok(blockTurn>=3,`only ${blockTurn} block decisions`)
  if(privateOrder)assert.deepEqual(kind==='computer'?found.filter(p=>!/^\$\.snap\.(?:desk|monitor|screen)(?:\.|$)/.test(p)):found,[],`private word found at: ${places}`) // Computer monitors are public because residents type there themselves.
  else assert.ok(ps.length,`open word was not published; found at ${places}`)
  if(kind==='draw'&&privateOrder)assert.equal(s.gallery.at(-1)?.title,'Untitled')
  if(kind==='draw')assert.equal(s.gallery.at(-1)?.series,privateOrder?'':'Zanzibar series')
  if(privateOrder&&['build','site','printsite','plan','computer'].includes(kind)){const title=kind==='build'?s.world.at(-1)?.name:kind==='computer'?printedRows.at(-1)?.name:s.grid.makes[base.makes]?.name;assert.equal(title,'Something new')}
  if(privateOrder&&kind==='invent')assert.equal(s.things.at(-1)?.name,'Something new')
  if(privateOrder&&kind==='cook'){
    const meal=s.things.at(-1)
    assert.ok(meal?.name)
    assert.ok(!JSON.stringify({thing:meal.name,dish:meal.food?.dish}).toLowerCase().includes(word))
  }
  if(!privateOrder&&kind==='draw')assert.ok(s.gallery.at(-1)?.title?.includes('Zanzibar'))
  if(!privateOrder&&kind==='invent')assert.equal(s.things.at(-1)?.name,'Zanzibar Lamp')
},{step:['site','printsite','plan'].includes(kind)?50:200}))

// With a partner chosen, and for each activity that needs two. An activity must never start in the open instead.
for(const [kind,mate]of [['draw','Nia'],['game','Nia'],['game'],['talk'],['highfive']])test(`private duo refusal: ${kind}${mate?' with '+mate:''}`,t=>rig(t,async({s,input,tick,packets,publicPackets,wordPackets})=>{
  const at=wordPackets().length,hAt=packets.filter(p=>p[0]==='D').length
  await input('direct','Leo',kind,'a zanzibar',{secret:true,...(mate?{with:mate}:{})})
  for(let i=0;i<8;i++)await tick(1,(k,c)=>modelAnswer(k,c))
  const host=packets.filter(p=>p[0]==='D').slice(hAt).map(p=>JSON.parse(p.slice(1)))
  const found=wordPackets().slice(at).flatMap(p=>hits(p))
  assert.ok(!s.minds.Leo.doing,'partner refusal mark is missing; activity started')
  const errors=host.filter(p=>p.error).map(p=>p.error)
  assert.deepEqual(errors,['A private order cannot have a partner. Nothing was started.'])
  assert.deepEqual(found,[],`public paths: ${found.join(', ')}`)
  assert.ok(!s.minds.Leo.doing)
  assert.equal(s.minds.Leo.tasks.length,0)
  assert.equal(s.minds.Leo.action,undefined)
}))

for(const way of ['direct','list','message'])test(`doing.host on host ordered ${way}`,t=>rig(t,async({s,input,tick,directorMind})=>{
  wanted={kind:'draw',idea:'a red zanzibar',program:''};actStarted=way==='message';blockTurn=0
  if(way==='direct')await input('direct','Leo','draw',wanted.idea,{secret:true})
  if(way==='list')await input('task','Leo','add',null,wanted.idea,{secret:true})
  if(way==='message')await input('chat','Leo',wanted.idea,'Leo')
  const answerer=(k,c)=>modelAnswer(k,c)
  for(let i=0;i<120&&!s.minds.Leo.doing;i++)await tick(1,answerer)
  await tick(1,answerer)
  assert.ok(s.minds.Leo.doing,JSON.stringify(s.minds.Leo.tasks))
  const snap={minds:{Leo:directorMind()}}
  assert.equal(typeof snap?.minds?.Leo?.doing?.host,'boolean',JSON.stringify(snap?.minds?.Leo))
  assert.equal(snap.minds.Leo.doing.host,true)
}))

for(const secret of [false,true])test(`${secret?'private':'open'} second builder keeps the subject`,t=>rig(t,async({s,input,tick})=>{
  wanted={kind:'build',idea:'a zanzibar tower',program:''};actStarted=false;blockTurn=0
  await input('direct','Leo','build','a zanzibar tower',secret?{secret:true}:undefined)
  const subjects=[];let collecting=false
  const answerer=async(k,c)=>{
    if(k==='blocks'&&collecting)subjects.push(c.subject)
    if(k==='blocks'&&blockTurn>=1)return undefined
    return modelAnswer(k,c)
  }
  for(let i=0;i<120&&!s.plot;i++)await tick(1,answerer)
  assert.ok(s.plot,JSON.stringify({plot:s.plot,doing:s.minds.Leo.doing,tasks:s.minds.Leo.tasks,error:s.minds.Leo.error}))
  if(!secret)assert.ok(s.plot.idea)
  collecting=true
  await input('direct','Nia','build','')
  for(let i=0;i<120&&s.minds.Nia.doing;i++)await tick(1,answerer)
  collecting=false
  assert.ok(subjects.length,JSON.stringify({subjects,plot:s.plot,nia:s.minds.Nia.doing}))
  if(secret)assert.ok(subjects.every(x=>!String(x).toLowerCase().includes(word)),JSON.stringify(subjects))
  else assert.ok(subjects.every(x=>String(x).toLowerCase().includes(word)),JSON.stringify(subjects))
},{step:200}))

for(const [kind,w,idea,title]of [['draw','dragon','a dragon','Untitled'],['build','lighthouse','a lighthouse','Something new']])test(`legacy private ${kind} hides its idea`,t=>rig(t,async({s,input,tick,wordPackets})=>{
  const at=wordPackets(w).length
  await input('direct','Leo',kind,idea,{secret:true})
  for(let i=0;i<900&&(kind==='draw'?!s.gallery.length:!s.world.length);i++)await tick(1)
  assert.equal(kind==='draw'?s.gallery.at(-1)?.title:s.world.at(-1)?.name,title)
  assert.deepEqual(wordPackets(w).slice(at).flatMap(p=>hits(p,w)),[])
},{status:{ready:false,demo:true,isolated:false}}))

test('doing.host is false for a self chosen activity',t=>rig(t,async({s,tick,directorMind})=>{
  const answerer=(k,c)=>k==='choose'?{do:c.options?.find(o=>/drawing or painting/i.test(o))||'drawing or painting',idea:'a red zanzibar'}:modelAnswer(k,c)
  for(let i=0;i<160&&!s.minds.Leo.doing;i++)await tick(1,answerer)
  await tick(1,answerer)
  assert.ok(s.minds.Leo.doing,JSON.stringify(s.minds.Leo))
  const snap={minds:{Leo:directorMind()}}
  assert.equal(typeof snap?.minds?.Leo?.doing?.host,'boolean')
  assert.equal(snap.minds.Leo.doing.host,false)
},{auto:true}))

test('feelingHost follows host feeling changes and is cleared',t=>rig(t,async({s,input,tick,directorMind})=>{
  const hostFeeling=()=>directorMind().feelingHost
  await tick(1)
  const seen=[{host:hostFeeling(),feeling:s.minds.Leo.feeling}]
  await input('resident','edit','Leo',{feeling:'proud'});await tick(1);seen.push({host:hostFeeling(),feeling:s.minds.Leo.feeling})
  await tick(1,(k,c)=>k==='choose'?{do:'nothing',feeling:'calm'}:undefined)
  await tick(1)
  seen.push({host:hostFeeling(),feeling:s.minds.Leo.feeling})
  await input('resident','edit','Leo',{feeling:''});await tick(1);seen.push({host:hostFeeling(),feeling:s.minds.Leo.feeling})
  assert.deepEqual(seen.map(r=>r.feeling),['','proud','calm',''])
  assert.deepEqual(seen.map(r=>r.host),[false,true,false,false])
},{auto:true}))

test('private list work keeps its mark through pause and take up again',t=>rig(t,async({s,input,tick})=>{
  wanted={kind:'draw',idea:'a red zanzibar',program:''};actStarted=false
  await input('task','Leo','add',null,wanted.idea,{secret:true})
  const startOnly=(k,c)=>k==='act'?modelAnswer(k,c):undefined
  await tick(1,startOnly)
  const row=s.minds.Leo.tasks.find(r=>r.status==='active')||s.minds.Leo.tasks.at(-1)
  assert.ok(row,JSON.stringify(s.minds.Leo.tasks))
  await input('task','Leo','add',null,'wait a moment')
  const next=s.minds.Leo.tasks.at(-1)
  await input('task','Leo','now',next.id)
  for(let i=0;i<12&&next.status!=='done';i++)await tick(1,(k,c)=>modelAnswer(k,c))
  assert.equal(row.status,'paused',JSON.stringify(s.minds.Leo.tasks))
  await input('task','Leo','now',row.id)
  for(let i=0;i<240&&!s.gallery.length;i++)await tick(1,(k,c)=>modelAnswer(k,c))
  assert.ok(s.gallery.length,JSON.stringify({tasks:s.minds.Leo.tasks,gallery:s.gallery.map(g=>g.title)}))
  assert.equal(s.gallery.at(-1)?.title,'Untitled')
}))
