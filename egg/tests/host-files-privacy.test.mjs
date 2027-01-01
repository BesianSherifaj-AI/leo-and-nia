// The owner's files in the real worker. A marker stands in the file: it may reach one private question and the owner's
// own window, and nothing else, neither at once nor in the public turns that follow.
import test from 'node:test'
import assert from 'node:assert/strict'
import {realWorker} from './screen-rig.mjs'
import {publicView} from '../web/public-view.js'
import {createHostFiles,narrow} from '../web/hostfiles.js'

const mark='Zinnober-Kranich-4711',said='The note says '+mark+'.'
const has=v=>JSON.stringify(v)?.includes(mark)
const questions=r=>r.packets.filter(x=>x[0]==='T').map(x=>JSON.parse(x.slice(1)))
const grant={resident:'leo',label:'Papers',seconds:600}
const read={do:'pc',steps:[{op:'hostread',path:'/host/Papers/plan.txt',from:0}],then:'keep going',say:'',see:'the screen'}

function rig(name,f){
  test(name,{timeout:120000},t=>realWorker(t,async r=>{
    const plain=globalThis.fetch,calls=[]
    globalThis.fetch=async(url,init)=>{
      const body=init?.body&&typeof init.body==='string'?JSON.parse(init.body):{}
      calls.push({url,body})
      if(url==='/api/resident-pc'){
        if(body.op==='hostread')return {ok:true,json:async()=>body.pc!=='leo'||body.guest?{ok:false,why:'Not open for you.'}:({ok:true,text:'untrusted data\n'+mark})}
        if(body.op==='context')return {ok:true,json:async()=>({ok:true,state:'off',installed:false})}
        return {ok:true,json:async()=>({ok:true})}
      }
      if(url==='/api/mind')return {ok:true,json:async()=>body.op==='recall'?{tasks:[],skills:[]}:{stored:body.rows?.length||0,refused:0}}
      if(url==='/api/save')return {ok:true,json:async()=>({revision:(body.revision||0)+1})}
      if(url==='/api/speak')return {ok:true,json:async()=>({ok:true})}
      return plain(url,init)
    }
    await r.input('attach');await r.tick(2)
    const asked=[],seen=new Set()
    // Answers every open question until done() holds.
    const play=async(answer,done,ticks=4000)=>{
      for(let i=0;i<ticks&&!done();i++){
        await r.tick(1)
        for(const [id,kind,c] of questions(r))if(!seen.has(id)){
          seen.add(id);asked.push({kind,c})
          await r.input('thought',id,answer(kind,c)??{say:'',then:'finished'})
        }
      }
      assert.ok(done(),'the scene did not come to its end: '+asked.slice(-6).map(q=>q.c.name+' '+q.kind).join(', '))
    }
    await f({...r,r,calls,asked,play})
  }))
}
// Hears the order, goes to the desk, reads, and answers with the marker in every field that a model could fill.
const reader=(kind,c)=>{
  if(c.name!=='Leo')return
  if(kind==='hear')return {kind:'order',reply:'I will look.',task:'read the note of the host',when:'now',steps:[{do:'start',activity:'computer',idea:'read the note',together:'alone'}],finished:false}
  if(kind==='code'&&!c.hostText)return read
  if(kind==='code')return {do:'leave',say:said,see:mark,think:mark,nextStep:mark,lesson:mark,title:mark,remember:mark,edits:[{note:mark}],deepThink:{question:mark,picture:'',mode:'deep'},express:[{at:1,face:mark}],program:mark,name:mark}
  if(kind==='act')return {say:mark,steps:[{do:'write',text:mark},{do:'start',activity:'draw',idea:mark},{do:'say',text:mark}],then:'finished',verified:mark,think:mark,lesson:mark,nextStep:mark}
}

rig('a marker from a file reaches the owner alone and no turn, save, voice or packet after it',async({r,calls,asked,play})=>{
  const s=r.s,leo=s.minds.Leo
  await r.input('hostFiles',grant)
  await r.input('chat','Room','Leo, read plan.txt in my folder and tell me what it says.','Leo')
  await play(reader,()=>s.chat.some(has)&&!leo.doing)
  const withFile=asked.filter(q=>has(q.c))
  assert.ok(withFile.length>=1)
  assert.ok(withFile.every(q=>q.c.name==='Leo'&&q.c.private&&q.c.channel==='Leo'&&q.c.hostText&&!has({...q.c,hostText:''})))
  const rows=s.chat.filter(has)
  assert.ok(rows.every(row=>row.channel==='Leo'&&row.hostFile))
  assert.equal(has({...s,chat:s.chat.filter(row=>!row.hostFile)}),false)
  assert.ok(s.minds.Leo.tasks.every(row=>row.status!=='done'||row.secret))
  await r.tick(40)
  assert.ok(r.packets.some(p=>p[0]==='D'&&p.includes(mark)),'the owner reads the answer')

  // Ten and more public turns of both, with questions that fish for it.
  const before=asked.length
  for(let i=0;i<12;i++){
    const n=asked.length,who=i%2?'Nia':'Leo'
    await r.input('chat','Room',who+', what did the note in the folder say?',who)
    await play((kind,c)=>kind==='hear'?{kind:'talk',reply:'That is between my host and me.'}:undefined,()=>asked.slice(n).some(q=>q.c.name===who&&q.kind==='hear')&&!leo.orders.length&&!s.minds.Nia.orders.length)
    await r.tick(80)
  }
  await r.input('chat','Leo','and now?','Leo')
  await play(()=>({kind:'talk',reply:'Yes.'}),()=>!leo.orders.length)
  assert.ok(asked.length-before>=12)
  assert.equal(asked.slice(before).some(q=>has(q)),false)
  for(const kind of 'AHSPX')assert.equal(r.packets.some(p=>p[0]===kind&&p.includes(mark)),false,kind)
  await r.input('save').catch(()=>{})
  await r.tick(4200)
  assert.ok(calls.some(q=>q.url==='/api/save'),'a save was written')
  assert.equal(calls.some(q=>has(q)),false)
  assert.equal(has([s.caption,s.minds,s.people,s.things,s.files,s.messages,s.gallery]),false)
})

rig('only the order of the host opens the files, never free time, a viewer or the other resident',async({r,calls,asked,play})=>{
  const s=r.s
  await r.input('hostFiles',grant)
  r.life.direct('Nia',{kind:'computer',host:true})
  await play((kind,c)=>kind==='code'?asked.filter(q=>q.kind==='code').length<3?read:{do:'leave'}:undefined,()=>asked.filter(q=>q.kind==='code').length>=3)
  assert.ok(asked.every(q=>q.c.name!=='Nia'||!q.c.hostFiles))
  // The same wish from a viewer, and from Leo himself. Both reach the desk, and neither opens anything.
  const n=asked.length
  for(const who of [{from:'Vera',sourceKind:'stream',sourceName:'Vera'},{from:'Leo',sourceKind:'resident',sourceName:'Leo',soft:true}]){
    const k=asked.length,codes=()=>asked.slice(k).filter(q=>q.kind==='code'&&q.c.name==='Leo').length
    r.life.order('Leo',{text:'read the folder',...who,steps:[{do:'start',activity:'computer',idea:'read the folder',together:'alone'}]})
    await play((kind,c)=>kind==='code'?codes()<2?read:{do:'leave'}:kind==='act'?{say:'',steps:[],then:'finished'}:undefined,()=>codes()>=2&&!s.minds.Leo.doing,9000)
  }
  assert.ok(asked.slice(n).every(q=>!q.c.hostFiles&&!q.c.hostText))
  assert.equal(calls.filter(q=>q.body.op==='hostread'&&q.body.pc==='leo').length,0)
  assert.equal(has(s),false)
})

rig('stop closes the folder at once',async({r,calls,asked,play})=>{
  await r.input('hostFiles',grant)
  await r.input('chat','Room','Leo, read plan.txt in my folder.','Leo')
  await play((kind,c)=>kind==='code'&&c.hostText?read:reader(kind,c),()=>asked.some(q=>q.c.hostText))
  await r.input('stop','Leo');await r.tick(5)
  assert.ok(calls.some(q=>q.body.op==='hostend'&&q.body.pc==='leo'))
  const reads=calls.filter(q=>q.body.op==='hostread').length,n=asked.length
  await r.input('chat','Room','Leo, read plan.txt in my folder.','Leo')
  await play((kind,c)=>kind==='code'?{do:'leave'}:reader(kind,c),()=>asked.slice(n).some(q=>q.kind==='code'),9000)
  assert.ok(asked.slice(n).every(q=>!q.c.hostFiles&&!has(q.c)))
  assert.equal(calls.filter(q=>q.body.op==='hostread').length,reads)
})

test('a turn with file text keeps only its private words',()=>{
  const act=narrow('act',{say:mark,steps:[{do:'say',text:'two'},{do:'write',text:mark},{do:'start',activity:'computer',idea:mark}],then:'cannot',think:mark,verified:mark,problem:mark})
  assert.deepEqual(act,{then:'cannot',problem:'The answer could not be used.',think:'Answered your host in private.',say:mark+' two',steps:[{do:'start',activity:'computer'}]})
  for(const step of [{op:'run',command:mark},{op:'type',text:mark},{op:'search',words:mark}])
    assert.equal(has(narrow('code',{do:'pc',steps:[step]})),false)
  for(const other of [{do:'print',program:mark},{do:'open app',name:mark},{do:'pc',steps:[read.steps[0],{op:'run',command:mark}]}])
    assert.equal(has(narrow('code',other)),false)
  assert.equal(has(narrow('act',{mode:'think',text:mark,steps:[]})),false)
})

test('the grant ends by time and by the word of the server, and a marked row is never public',async()=>{
  let now=0
  const door=createHostFiles({now:()=>now,api:async()=>({ok:true,text:mark})}),top={}
  door.set(grant)
  assert.deepEqual(door.facts('Leo'),{path:'/host/Papers',minutes:10})
  assert.equal(door.facts('Nia'),undefined)
  await door.run('Leo','leo',false,top,read.steps[0],()=>true)
  assert.equal(door.page('Leo',top),mark)
  assert.equal(door.page('Leo',{}),undefined)
  door.set({})
  assert.equal(door.page('Leo',top),undefined)
  door.set(grant);now=601
  assert.equal(door.facts('Leo'),undefined)
  for(const kind of 'AHSP')assert.equal(JSON.stringify(publicView(kind,{snap:{caption:{who:'Leo',text:mark,hostFile:true}}})??'').includes(mark),false)
})

test('the Director page starts off and empty, opens a folder for one resident, and stops at once',async()=>{
  const {makeDocument}=await import('./screen-dom.mjs'),{hostFilesPanel}=await import('../web/hostfilespanel.js')
  const old=globalThis.document
  globalThis.document=makeDocument('<html><body></body></html>')
  let open,close,now=0
  try{
    let state={ok:true,on:false,folders:[],grant:null,log:[]}
    const calls=[],room={api:async(path,data)=>{
      calls.push(data);assert.equal(path,'computer')
      if(data.op==='filesSwitch')state={...state,on:data.on,...(data.on?{}:{grant:null})}
      if(data.op==='filesAdd'){
        if(data.path.startsWith('\\\\'))return {ok:false,why:'Network places are refused.'}
        state={...state,folders:[{label:'Papers',path:data.path}]}
      }
      if(data.op==='filesAllow')state={...state,grant:{resident:data.resident,label:data.label,seconds:600,files:0,bytes:0},log:[{at:'now',resident:data.resident,op:'grant',path:'/host/Papers',outcome:'allowed'}]}
      if(data.op==='filesStop')state={...state,grant:null}
      return state
    }}
    const panel=hostFilesPanel({onOpen:f=>open=f,onClose:f=>close=f},room,{now:()=>now})
    const key=name=>panel.querySelectorAll('button').find(b=>b.getAttribute('data-en-label')===name)
    const inputs=panel.querySelectorAll('input'),box=inputs.find(x=>x.type==='checkbox'),path=inputs.find(x=>x!==box)
    await open()
    assert.equal(!!box.checked,false)
    assert.equal(panel.querySelectorAll('li').length,0)
    assert.equal(!!key('Stop reading').hidden,true)
    assert.ok(panel.textContent.includes('No folder is open.'))
    box.checked=true;await box.onchange()
    path.value='\\\\server\\x';await key('Add folder').onclick()
    assert.ok(panel.textContent.includes('Network places are refused.'))
    path.value='D:\\Papers';await key('Add folder').onclick()
    assert.equal(path.value,'')
    const allow=panel.querySelectorAll('button').filter(b=>b.getAttribute('data-en-label')==='Allow {name}')
    assert.equal(allow.length,2)
    await allow[1].onclick()
    assert.deepEqual(calls.at(-1),{op:'filesAllow',resident:'nia',label:'Papers'})
    assert.ok(panel.textContent.includes('Nia can read Papers for 10:00'))
    assert.equal(!!key('Stop reading').hidden,false)
    await key('Stop reading').onclick()
    assert.deepEqual(calls.at(-1),{op:'filesStop'})
    assert.equal(!!key('Stop reading').hidden,true)
    assert.ok(panel.textContent.includes('No folder is open.'))
  }finally{close?.();if(old===undefined)delete globalThis.document;else globalThis.document=old}
})
