import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

// Real world and life loop. Only the model's answers and the real clock are supplied.
function room(brain,{world,provider='local',initiative=false,speed=1}={}){
  const s=world||createWorld(),calls=[]
  if(!world){s.rng=3;s.settings.auto=true;for(const m of Object.values(s.minds))m.initiative=initiative}
  let wall=0
  const model={provider,ready:true,sees:false,isolated:true,generation:1,room:48000}
  const life=createLife(s,{model:()=>model,ready:()=>true,engaged:()=>false,monotonic:()=>wall,random:()=>.41,
    changed(){},eyes:()=>null,cancelBrain(){},
    brain:async(kind,c)=>{calls.push({at:s.time,wall,name:c.name,kind});return brain(kind,c,calls)}})
  const run=async(seconds,until)=>{
    for(let i=0;i<seconds*20;i++){
      wall+=.05/speed
      tick(s,.05);life.step(.05/speed)
      await new Promise(resolve=>setImmediate(resolve))
      if(until?.())return true
    }
    return false
  }
  return {s,life,run,calls,count:(name,kind)=>calls.filter(c=>c.name===name&&(!kind||c.kind===kind)).length}
}
const never=()=>new Promise(()=>{}),idle={do:'nothing',minutes:25}
const play=mate=>({text:'Play tic-tac-toe with '+mate,steps:[{do:'start',activity:'tic-tac-toe',with:mate}],fin:true})

// L1
for(const how of ['stop','lost'])test('an ordered game that never began is not done: '+how,async()=>{
  const r=room(kind=>kind==='asked'?never():kind==='act'?{say:'',steps:[],then:'cannot'}:{mode:'pass'})
  r.life.order('Nia',play('Leo'))
  assert.ok(await r.run(20,()=>r.life.thinking('Leo')==='asked'))
  if(how==='stop')r.life.stop('Leo')
  else r.life.order('Leo',{text:'Wait here',steps:[{do:'wait',seconds:1}],fin:true})
  await r.run(80)
  assert.equal(r.count('Nia','act'),1,'Nia is asked again')
  const [row]=r.s.minds.Nia.tasks
  assert.equal(row.status,'paused')
  assert.equal(row.manual,true)
  assert.match(r.life.blockedText(row),/^paused: blocked: /)
  assert.ok(r.s.minds.Nia.tasks.every(q=>q.status!=='done'))
  assert.ok(!r.s.minds.Nia.recent.some(q=>q.kind==='game'&&q.ok))
  assert.equal(r.s.minds.Nia.pair,undefined)
})
// L2
test('a stop is not followed by the same invitation from a free peer',async()=>{
  let stopped=false
  const r=room((kind,c)=>kind==='choose'?c.name==='Nia'?{do:'talk',with:'Leo'}:idle:
    kind==='asked'?stopped?{answer:'yes, now',say:''}:never():kind==='line'?{say:'Hello there.'}:{mode:'pass'},{initiative:true})
  r.s.minds.Leo.initiative=false
  assert.ok(await r.run(20,()=>r.life.thinking('Leo')==='asked'))
  r.life.stop('Leo');stopped=true
  const before=r.calls.length
  assert.equal(await r.run(44,()=>r.s.minds.Leo.doing),false,'Leo stays stopped')
  assert.equal(r.calls.length,before)
  assert.ok(await r.run(5,()=>r.s.minds.Leo.doing?.kind==='talk'),'afterwards Nia is free to ask again')
})
// V1
async function choices(good,{act=()=>({steps:[{do:'turn',degrees:30}],then:'finished'}),seconds=1200,speed=10}={}){
  const waits=[];let k=0,failed
  const r=room((kind,c,calls)=>{
    const now=calls.at(-1).wall
    if(kind==='choose'){
      if(failed!==undefined)waits.push(now-failed)
      failed=undefined
      if(good(k++))return {do:'own steps',idea:'Turn '+k}
      failed=now;throw Error('Incomplete model decision.')
    }
    if(kind!=='act')return {mode:'pass'}
    try{return act()}catch(e){failed=now;throw e}
  },{provider:'vast',initiative:true,speed})
  r.s.minds.Leo.initiative=false
  await r.run(seconds)
  return waits
}
test('separate failures between good choices keep the short pause at ten times speed',async()=>{
  const waits=await choices(k=>k%2===1,{seconds:700})
  assert.ok(waits.length>=5,'pauses: '+waits)
  assert.ok(waits.every(w=>w>=8&&w<9),'pauses: '+waits)
})
test('separate failed acts between good ones keep the short pause',async()=>{
  let k=0
  const waits=await choices(()=>true,{seconds:320,speed:4,act(){if(k++%2===0)throw Error('Eye picture expired before inference.');return {steps:[{do:'turn',degrees:30}],then:'finished'}}})
  assert.ok(waits.length>=5&&waits.every(w=>w>=8&&w<9),'pauses: '+waits)
})
test('failures in a row still back off, also acts that fail after every good choice',async()=>{
  const plain=await choices(()=>false,{seconds:170,speed:1})
  const acts=await choices(()=>true,{seconds:170,speed:1,act(){throw Error('Incomplete model decision.')}})
  for(const waits of [plain,acts])assert.deepEqual(waits.slice(0,5).map(Math.floor),[8,16,32,45,45])
})
// L5
test('Set free ends the failure pause at once',async()=>{
  let bad=true
  const r=room(kind=>{if(kind==='choose'&&bad)throw Error('Incomplete model decision.');return idle},{provider:'vast',initiative:true})
  r.s.minds.Leo.initiative=false
  await r.run(70)
  const before=r.count('Nia','choose')
  assert.equal(before,4)
  bad=false;r.life.resume('Nia')
  await r.run(.5)
  assert.equal(r.count('Nia','choose'),before+1)
})
// L3
const player=(kind,c)=>kind==='asked'?{answer:'yes, after this',say:''}:kind==='move'?{cell:c.free[0]}:
  kind==='line'?{say:'Hello.',then:'finished'}:kind==='choose'?idle:kind==='act'?{steps:[],then:'finished'}:{mode:'pass'}
for(const reload of [false,true])test('two accepted invitations between two tasks both take place'+(reload?' after a reload':''),async()=>{
  let r=room(player)
  r.life.order('Nia',play('Leo'));r.life.order('Leo',play('Nia'))
  if(reload){
    await r.run(20,()=>Object.values(r.s.minds).every(m=>m.pair?.accepted))
    r=room(player,{world:JSON.parse(JSON.stringify(r.s))})
  }
  assert.ok(await r.run(60,()=>r.count('Leo','move')&&r.count('Nia','move')),'both are asked for a move')
  assert.ok(await r.run(600,()=>Object.values(r.s.minds).every(m=>m.tasks[0].status==='done')))
  for(const m of Object.values(r.s.minds)){
    assert.equal(m.recent.filter(q=>q.kind==='game'&&q.ok).length,2,'each invitation became a game')
    assert.equal(m.pair,undefined);assert.equal(m.doing,null)
  }
})
test('a stop inside the shared game ends the waiting invitation and asks the other again',async()=>{
  const r=room(player)
  r.life.order('Nia',play('Leo'));r.life.order('Leo',play('Nia'))
  await r.run(60,()=>r.count('Leo','move')&&r.count('Nia','move'))
  const guest=Object.keys(r.s.minds).find(n=>r.s.minds[n].pair),host=guest==='Leo'?'Nia':'Leo'
  const before=r.count(guest,'act')
  r.life.stop(host)
  await r.run(20)
  assert.equal(r.s.minds[guest].pair,undefined)
  assert.equal(r.s.minds[host].doing,null)
  assert.equal(r.count(guest,'act'),before+1)
})
test('a failed answer inside the shared game leaves no invitation behind',async()=>{
  let fail
  const r=room((kind,c)=>{if(kind==='move'&&c.name===fail)throw Error('No answer.');return player(kind,c)})
  r.life.order('Nia',play('Leo'));r.life.order('Leo',play('Nia'))
  await r.run(60,()=>Object.values(r.s.minds).every(m=>m.doing?.kind==='game'))
  fail=Object.keys(r.s.minds).find(n=>r.s.minds[n].pair)
  await r.run(120)
  assert.equal(r.s.minds[fail].pair,undefined)
  assert.equal(r.s.minds[fail].tasks[0].status,'failed')
  assert.equal(r.s.minds[fail].doing,null)
  assert.equal(r.s.minds[fail==='Leo'?'Nia':'Leo'].tasks[0].status,'done')
})
test('two different accepted invitations also both take place, by free choice',async()=>{
  const started={}
  const r=room((kind,c)=>{
    if(kind==='choose'&&!started[c.name]){started[c.name]=1;return {do:'own steps',idea:'Something together'}}
    if(kind==='act'&&started[c.name]===1){
      started[c.name]=2
      return {steps:[c.name==='Leo'?{do:'start',activity:'tic-tac-toe',with:'Nia'}:{do:'start',activity:'talk',with:'Leo'}],then:'finished'}
    }
    return player(kind,c)
  },{initiative:true})
  assert.ok(await r.run(20,()=>Object.values(r.s.minds).every(m=>m.pair?.accepted)))
  await r.run(300)
  for(const m of Object.values(r.s.minds)){
    assert.deepEqual(m.recent.filter(q=>q.ok&&['game','talk'].includes(q.kind)).map(q=>q.kind).sort(),['game','talk'])
    assert.equal(m.pair,undefined)
  }
  for(const n of ['Leo','Nia'])assert.ok(r.count(n,'choose')>1,n+' is asked what to do next')
})
import {god} from '../web/god.js'
for(const [channel,words] of [['Leo','Leo, stop!'],['Room','Leo, stop!'],['Leo','stop']])test('Stop immediately in '+channel+' for '+words,()=>{
  const s={session:'a',serial:0,time:0,sky:{hour:10},chat:[],minds:{Leo:{},Nia:{}},drafts:{},settings:{manner:'order'}}
  const calls=[]
  god(s,{stop:n=>calls.push('stop '+n),hear:n=>calls.push('hear '+n),express(){}}).chat(channel,words,'Leo',true)
  assert.deepEqual(calls,['stop Leo'])
})
