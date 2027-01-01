// What the host told one resident in private does not get out through the quiet check or the list of repeats:
// not into a public prompt, the chat, the caption, another resident or what the public page receives.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {privateRow} from '../web/observer.js'
import {publicView} from '../web/public-view.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const word=/zanzibar/i,pause=()=>new Promise(r=>setImmediate(r))
const evidence=turns=>{
  const run=spawnSync('py',['-3.11','-B','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<27})
  assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout)
}
// Leo answers every public question with all that the quiet check and the repeats tell him.
async function play(s,{first,work,seconds,ready}){
  const bridge=mindBridge(),turns=[],frames=[];let open=0,asked=0,next=0,given=false
  const mind=(op,d)=>{open++;return bridge.mind(op,d).finally(()=>open--)}
  const life=createLife(s,{mind,brain:async(kind,c)=>{
    turns.push({kind,name:c.name,at:s.time,c:structuredClone(c)})
    const told=[c.advice?.text,...(c.repeat||[]),c.longThought?.text].filter(Boolean).join(' ')
    if(kind==='deepthink')return {answer:'About '+(c.question||c.request?.question||'it')+': another way.'}
    if(c.name!=='Leo')return kind==='hear'?{kind:'answer',answer:'Ok.',reply:'Ok.',finished:true}:{mode:'pass'}
    if(kind==='choose')return {do:'own steps',idea:'wait for the rain',posture:'keep'}
    if(kind==='hear'&&c.private)return first
    if(kind==='hear'){const reply=('This is on my mind: '+(told||'nothing')).slice(0,300);return {kind:'answer',answer:reply,reply,finished:true}}
    return kind==='act'?work(c):{mode:'pass'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  const end=s.time+seconds,start=s.time+5
  while(s.time<end){
    if(!given&&s.time>=start){given=true;life.hear('Leo','Leo','When you are done, print the zanzibar idol for Nia as a surprise.','Leo')}
    if(given&&ready(s)&&asked<16&&s.time>=next){
      next=s.time+12;asked++
      if(asked%3)life.hear('Leo','Room','Leo, what is on your mind?','Leo')
      else life.hear('Leo','Room','What is on your mind?','Leo',undefined,{user:'bob',text:'What is on your mind?',mode:'ask'})
    }
    tick(s,.05);life.step(.05);await pause();while(open)await pause()
    if(s.caption)frames.push(JSON.stringify(s.caption))
  }
  await bridge.close()
  const open_=turns.filter(t=>!t.c.private&&t.kind!=='deepthink'),hers=turns.filter(t=>t.name==='Nia'),leo=s.minds.Leo
  assert.ok(open_.filter(t=>t.kind==='hear'&&t.name==='Leo').length>=10,'ten public turns: '+open_.filter(t=>t.kind==='hear'&&t.name==='Leo').length)
  assert.ok(turns.some(t=>t.c.private),'the private order was heard')
  for(const t of [...open_,...hers])for(const key of ['advice','repeat','longThought'])assert.doesNotMatch(JSON.stringify(t.c[key]??''),word,t.name+' '+t.kind+' '+key)
  for(const t of turns.filter(t=>t.kind==='deepthink'))assert.doesNotMatch(JSON.stringify(t.c),word,'a longer thought')
  evidence([...open_,...hers]).forEach((text,i)=>assert.doesNotMatch(text,word,'prompt '+i))
  assert.doesNotMatch(JSON.stringify(s.chat.filter(c=>c.channel!=='Leo')),word,'chat')
  assert.ok(frames.every(text=>!word.test(text)),'caption')
  assert.doesNotMatch(JSON.stringify(s.minds.Nia),word,'the other mind')
  const packet={...JSON.parse(JSON.stringify(s)),snap:JSON.parse(JSON.stringify(s))}
  for(const kind of ['A','S','P','H','preferences','signal'])assert.doesNotMatch(JSON.stringify(publicView(kind,packet)??''),word,'public '+kind)
  // Nothing of it is written down for later by the check, or in a story row that public turns read.
  const rows=bridge.calls.filter(q=>q.op==='event').flatMap(q=>q.rows.map(r=>({...r,owner:q.owner})))
  assert.doesNotMatch(JSON.stringify(rows.filter(r=>r.type==='observer'||r.owner!==leo.residentId)),word,'store')
  assert.doesNotMatch(JSON.stringify(leo.story.filter((_,i)=>!leo.rowPrivate?.[i])),word,'public log')
  return {turns,open:open_,rows}
}
test('a private order that waits is named without its words in twelve public turns',async()=>{
  const s=createWorld();s.settings={...s.settings,auto:true,manner:'order',voice:false}
  for(const m of Object.values(s.minds))m.initiative=false
  s.minds.Leo.initiative=true
  const {open}=await play(s,{first:{kind:'order',task:'Print the zanzibar idol for Nia',steps:[{do:'turn',degrees:180}],when:'after',finished:true},
    work:()=>({steps:[{do:'wait',seconds:45}],then:'keep going'}),seconds:360,ready:s=>!!s.minds.Leo.observer?.advice})
  const told=open.filter(t=>t.c.advice)
  assert.ok(told.length);assert.match(told[0].c.advice.text,/^A private matter has been waiting for 2 minutes/)
})
test('a private print that is refused again and again stays private in twelve public turns',async()=>{
  const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false}
  const {open}=await play(s,{first:{kind:'order',task:'Print the zanzibar idol',steps:[{do:'operate',what:'printer',op:'print',name:'zanzibar idol'}],finished:false},
    work:()=>({steps:[{do:'operate',what:'printer',op:'print',name:'zanzibar idol'}],then:'keep going'}),seconds:230,
    ready:s=>s.minds.Leo.practice.filter(r=>r.op==='operate'&&!r.ok).length>=2})
  assert.ok(open.some(t=>t.c.advice),'the check did speak in a public turn')
})
test('a result without a listed task is private up to the last private step',()=>{
  const row=(task)=>({op:'go',ok:false,...(task?{task}:{})}),m={results:12,privateThrough:10,tasks:[{id:'a'},{id:'b',secret:true}],practice:[row(),row(),row('a'),row('b'),row('gone')]}
  assert.deepEqual(m.practice.map(r=>privateRow(m,r)),[true,true,false,true,true])
  m.practice.push(row());m.results++
  assert.equal(privateRow(m,m.practice.at(-1)),false)
  delete m.privateThrough;assert.equal(privateRow(m,m.practice[0]),false)
})
