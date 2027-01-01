import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {createLife} from '../web/life.js'

test('only a named listener who hears the public line produces a teaching event',async()=>{
  const s=createWorld(),events=[]
  const life=createLife(s,{demo:()=>false,changed(){},model:()=>null,ready:()=>false,speak(){},
    mind:async(op,data)=>{
      if(op==='event')events.push(...data.rows.filter(r=>r.type==='teach').map(r=>({...r,owner:data.owner})))
      return {stored:data.rows?.length||0}
    }})
  const line='Nia, to eat the red apple: take red apple, then eat.'
  Object.assign(s.people.Nia,{x:s.people.Leo.x,z:s.people.Leo.z})
  const say=text=>{s.time+=30;life.tell('Leo',text)}
  say('I know how to eat the red apple.')
  say('Leo, to eat the red apple: take red apple, then eat.')
  s.minds.Nia.hearing=false
  say(line)
  s.minds.Nia.hearing=true
  s.people.Nia.asleep=true
  say(line)
  s.people.Nia.asleep=false
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(events.length,0)
  life.tell('Leo',line)
  assert.ok(s.lines2.some(row=>row.text===line))
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(events.length,0)
  say('Finished speaking.')
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(events.length,1)
  const [row]=events
  assert.equal(row.owner,s.minds.Leo.residentId)
  assert.equal(row.to,s.minds.Nia.residentId)
  assert.equal(row.intent,'eat the red apple')
  assert.equal(row.said,'take red apple, then eat')
})

test('a taught body sequence reaches the resident turn marked untried',async()=>{
  const s=createWorld(),turns=[]
  const offer={machine:'body',intent:'eat the red apple',uses:0,told:true,result:'',
    steps:[{do:'take',what:'red apple'},{do:'eat'}]}
  const life=createLife(s,{demo:()=>false,changed(){},ready:()=>true,engaged:()=>false,
    model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),
    eyes:()=>null,picture:()=>null,speak(){},random:()=>.4,
    mind:async(op,data)=>op==='recall'&&data.owner===s.minds.Nia.residentId?{skills:[offer]}:{},
    brain:async(kind,c)=>{if(kind==='hear')turns.push(c);return {kind:'order',steps:[],finished:true}}})
  life.hear('Nia','Room','Nia, eat the red apple','Nia')
  for(let i=0;i<50&&!turns.length;i++){life.step(.05);await new Promise(r=>setImmediate(r))}
  assert.deepEqual(turns[0]?.recall?.skills?.[0],offer)
})
