// The recorded lost and falsely finished orders of the real runs, played again.
// The world and the life loop are real. The model side is a stand-in with the two rules of
// the real one: two answers at a time, and a picture two seconds old is refused.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade,housing} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {addResident} from '../web/cast.js'

const turn={steps:[{do:'turn',degrees:20}],then:'finished'}
const flush=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve))}

// answer(kind,c,call) gives {after:seconds,value} or {after,error}.
function room(answer,{world,places=2,third,auto=true}={}){
  const s=world||createWorld();if(!world){s.rng=3;s.settings.manner='order'}
  s.settings.auto=auto
  if(third)addResident(s,third,{},housing(s))
  let wall=0,refuse=()=>false
  const open=[],line=[],asked=[]
  const model={provider:'local',isolated:true,slots:places,ready:true,sees:true,generation:1,room:48000}
  const leave=(q,list)=>{const i=list.indexOf(q);if(i>=0)list.splice(i,1)}
  // The host's questions stand first in the real gate as well.
  const serve=()=>{
    for(const q of [...line])if(q.eye&&wall-q.at>=2){leave(q,line);q.fail(Error('Eye picture expired before inference.'))}
    line.sort((a,b)=>(b.host-a.host)||a.id-b.id)
    while(open.length<places&&line.length){const q=line.shift();q.started=wall;open.push(q)}
    for(const q of [...open])if(wall-q.started>=q.reply.after){leave(q,open);q.reply.error?q.fail(Error(q.reply.error)):q.done(structuredClone(q.reply.value))}
  }
  const life=createLife(s,{model:()=>model,ready:()=>model.ready,demo:()=>false,engaged:()=>false,monotonic:()=>wall,random:()=>.41,changed(){},eyes:()=>'data:image/jpeg;base64,AA==',
    cancelBrain(n){for(const list of [open,line])for(const q of [...list])if(q.name===n&&q.kind!=='deepthink'){leave(q,list);q.fail(Error('The worker cancelled the question.'))}},
    brain:(kind,c)=>new Promise((done,fail)=>{
      const eye=!!c.image
      const q={id:asked.length,at:wall,name:c.name,kind,text:c.text,c:structuredClone(c),host:kind==='hear'||!!c.must,eye,done,fail}
      asked.push(q)
      q.reply=answer(kind,c,q)||{after:1,value:{mode:'pass'}}
      if(eye&&refuse(q)){q.refused=true;return fail(Error('Eye picture expired before inference.'))}
      line.push(q);serve()
    })})
  const run=async(seconds,until)=>{
    for(let i=0;i<seconds*20;i++){
      wall+=.05;tick(s,.05);life.step(.05);serve();await flush()
      if(until?.())return true
    }
    return false
  }
  return {s,life,run,asked,model,open,line,refuse:f=>{refuse=f},heard:n=>asked.filter(q=>q.kind==='hear'&&(!n||q.name===n)),now:()=>wall}
}
const list=(r,n)=>[...(r.life.orderList?.(n)||[]),...r.s.minds[n].tasks]
const garden='Use a longer thought with picture none to plan a small garden for two seasons. Then tell me your plan.'
const tower='Design a spiral tower with twenty coloured rings in the workshop on the computer.'
const plan=(steps,extra={})=>({after:3,value:{kind:'order',task:'the order',steps,finished:false,...extra}})

test('long1: an order that meets two busy places waits and is served before any free thought',async()=>{
  const r=room((kind,c)=>kind==='choose'?{after:c.name==='Leo'?11:14,value:{do:'nothing',minutes:1}}:kind==='hear'?plan([{do:'turn',degrees:30}],{finished:true}):{after:4,value:c.name==='Nia'?{...turn,say:'Peas in spring, then kale in autumn.'}:turn},{places:2,third:'Mira'})
  for(const m of Object.values(r.s.minds))m.initiative=true
  r.s.minds.Nia.initiative=false
  assert.ok(await r.run(20,()=>r.open.length===2),'both places are busy')
  await r.run(1)
  r.life.hear('Nia','Room',garden)
  const given=r.now()
  await r.run(8)
  assert.equal(r.s.minds.Nia.tasks.length,0,'nothing is put aside while it waits')
  assert.ok(await r.run(12,()=>r.heard('Nia').some(q=>q.started!==undefined)),'the order reaches the mind')
  const at=r.heard('Nia').at(-1)
  assert.equal(at.c.text,garden)
  assert.ok(!r.asked.some(q=>q.kind==='choose'&&q.started>given&&q.started<at.started),'no free thought went first')
  await r.run(10,()=>r.s.minds.Nia.tasks[0]?.status==='done')
  assert.equal(r.s.minds.Nia.tasks[0].status,'done');assert.ok(!r.s.minds.Nia.tasks[0].manual)
})

test('fix1: an order whose picture was too old on arrival is asked again, at last without a picture',async()=>{
  const r=room(kind=>kind==='hear'?plan([{do:'turn',degrees:30}],{finished:true}):{after:2,value:turn})
  r.refuse(q=>q.kind==='hear')
  r.life.hear('Leo','Room',tower)
  assert.ok(await r.run(20,()=>r.s.minds.Leo.tasks[0]?.status==='done'),'the order was carried out')
  const heard=r.heard('Leo')
  assert.deepEqual(heard.map(q=>!!q.refused),[true,true,false])
  assert.match(heard[2].c.eyeLine,/No current eye picture/);assert.equal(heard[2].c.image,undefined)
  assert.equal(r.s.minds.Leo.tasks.length,1)
})

test('long1: a turn for an order that is being worked on is asked again as well',async()=>{
  const r=room((kind,c)=>kind==='hear'?plan([{do:'turn',degrees:30}]):{after:2,value:turn})
  let left=1
  r.refuse(q=>q.kind==='act'&&left-->0)
  r.life.hear('Leo','Room','Play one round of rock paper scissors with Nia.')
  assert.ok(await r.run(30,()=>r.s.minds.Leo.tasks[0]?.status==='done'))
  assert.equal(r.asked.filter(q=>q.kind==='act').length,2)
  assert.ok(!r.s.minds.Leo.tasks[0].manual)
})

test('ten orders in a row all arrive, once each and in the order given',async()=>{
  const r=room(kind=>kind==='hear'?{after:2,value:{kind:'cannot',reason:'Not possible here.'}}:{after:2,value:turn},{auto:false})
  const words=Array.from({length:10},(_,i)=>'Order number '+(i+1))
  for(const text of words){r.life.hear('Leo','Room',text);await r.run(.3)}
  await r.run(60)
  assert.deepEqual(r.heard('Leo').filter(q=>!q.refused).map(q=>q.text),words)
  assert.equal(r.s.minds.Leo.tasks.length,10)
})

test('orders to two residents are served in the order given',async()=>{
  const r=room(kind=>kind==='hear'?{after:3,value:{kind:'cannot',reason:'Not possible here.'}}:{after:2,value:turn},{places:1,auto:false})
  r.life.hear('Leo','Room','A1');r.life.hear('Nia','Room','B1');r.life.hear('Leo','Room','A2');r.life.hear('Nia','Room','B2')
  await r.run(20)
  assert.deepEqual(r.heard().map(q=>q.text),['A1','B1','A2','B2'])
})

test('orders outlast a lost model link and a save with a new start',async()=>{
  const r=room(kind=>kind==='hear'?{after:4,value:{kind:'cannot',reason:'Not possible here.'}}:{after:2,value:turn},{auto:false})
  r.life.hear('Leo','Room','First');r.life.hear('Leo','Room','Second')
  await r.run(1)
  r.model.ready=false;r.life.modelLost()
  r.life.hear('Leo','Room','Third')
  await r.run(60)
  r.model.ready=true;r.model.generation++;r.life.modelLost()
  await r.run(6)
  assert.deepEqual(r.heard('Leo').map(q=>q.text).slice(0,3),['First','First','Second'])
  assert.equal(r.s.minds.Leo.tasks.find(q=>q.text==='First')?.given,1,'a replayed order keeps its original age when the reply is a refusal')
  const saved=upgrade(JSON.parse(JSON.stringify(r.s)))
  assert.equal(saved.orderSeq,3,'new orders get new numbers after a start')
  const again=room(()=>({after:2,value:{kind:'cannot',reason:'Not possible here.'}}),{world:saved,auto:false})
  await again.run(12)
  assert.deepEqual(again.heard('Leo').map(q=>q.text),['Second','Third'])
  assert.deepEqual(again.s.minds.Leo.orders,[])
})

for(const [answer,status] of [[{kind:'no'},'paused'],[{kind:'talk',reply:'Sure.'},'failed']]){
  test('a '+status+' order keeps its place when the mind offers no plan',async()=>{
    const r=room(()=>({after:.2,value:answer}),{auto:false})
    r.life.hear('Leo','Room','Come here to me.')
    r.life.hear('Leo','Room','Second')
    assert.ok(await r.run(5,()=>r.s.minds.Leo.tasks.some(q=>q.text==='Come here to me.')))
    const row=r.s.minds.Leo.tasks.find(q=>q.text==='Come here to me.')
    assert.equal(row.status,status)
    assert.equal(row.given,1)
    assert.equal(r.s.orderSeq,2)
    const saved=upgrade(JSON.parse(JSON.stringify(r.s)))
    assert.equal(saved.minds.Leo.tasks.find(q=>q.text==='Come here to me.')?.given,1)
    assert.equal(saved.orderSeq,2)
  })
}

const follow=(who,seconds)=>[{do:'follow',who,seconds}]
function comeRig({learns}={}){
  let acts=0
  const r=room((kind,c)=>kind==='hear'?plan(follow('Nia',3)):kind==='act'?{after:2,value:++acts===1||!learns?{steps:follow('Nia',3),then:'finished'}:{steps:[{do:'go',to:'You'}],then:'finished'}}:null,{auto:false})
  Object.assign(r.s.people.You,{x:0,z:5.6,away:false})
  Object.assign(r.s.people.Leo,{x:-1,z:-.2});Object.assign(r.s.people.Nia,{x:1.2,z:-.6})
  return r
}
test('long1: "Come here to me." that ended beside Nia is told to the mind once and is never called done',async()=>{
  const r=comeRig()
  r.life.hear('Leo','Room','Come here to me.')
  await r.run(60,()=>['done','failed'].includes(r.s.minds.Leo.tasks[0]?.status))
  const row=r.s.minds.Leo.tasks[0]
  assert.equal(row.status,'failed',JSON.stringify(row));assert.match(row.result,/followed Nia/);assert.match(row.result,/\d\.\d m/)
  const acts=r.asked.filter(q=>q.kind==='act'&&q.name==='Leo')
  const told=JSON.stringify(acts.at(-1).c)
  assert.match(told,/not done yet/);assert.match(told,/Come here to me/);assert.match(told,/followed Nia/)
  const count=acts.length;await r.run(20);assert.equal(r.asked.filter(q=>q.kind==='act'&&q.name==='Leo').length,count,'not asked for ever')
})
test('the same order is done when the second try reaches the host',async()=>{
  const r=comeRig({learns:true})
  r.life.hear('Leo','Room','Come here to me.')
  await r.run(60,()=>['done','failed'].includes(r.s.minds.Leo.tasks[0]?.status))
  const row=r.s.minds.Leo.tasks[0]
  assert.equal(row.status,'done',JSON.stringify(row));assert.ok(!row.word)
  assert.ok(Math.hypot(r.s.people.Leo.x-r.s.people.You.x,r.s.people.Leo.z-r.s.people.You.z)<=2)
})
test('long1: a drawing order that ended on the bench is not done',async()=>{
  const r=room(kind=>kind==='hear'?plan([{do:'sit'}],{finished:true}):kind==='act'?{after:2,value:{steps:[{do:'wait',seconds:1}],then:'finished'}}:null,{auto:false})
  r.life.hear('Nia','Room','Draw something simple on the tablet at the computer desk.')
  await r.run(60,()=>['done','failed'].includes(r.s.minds.Nia.tasks[0]?.status))
  assert.equal(r.s.minds.Nia.tasks[0].status,'failed');assert.match(r.s.minds.Nia.tasks[0].result,/bench/)
})
test('an order the game cannot check is done by their own word; sitting down is simply done',async()=>{
  const r=room((kind,c)=>kind==='hear'?plan([{do:/Sit/.test(c.text)?'sit':'turn',degrees:20}],{finished:true}):null,{auto:false})
  r.life.hear('Leo','Room','Sit down on the bench.')
  await r.run(40,()=>r.s.minds.Leo.tasks[0]?.status==='done')
  assert.equal(r.s.minds.Leo.tasks[0].status,'done');assert.ok(!r.s.minds.Leo.tasks[0].word)
  r.life.hear('Nia','Room','Surprise me with something nice.')
  await r.run(40,()=>r.s.minds.Nia.tasks[0]?.status==='done')
  assert.equal(r.s.minds.Nia.tasks[0].status,'done');assert.equal(r.s.minds.Nia.tasks[0].word,true)
})

test('three residents who all want to think share two places fairly',async t=>{
  const r=room((kind,c)=>kind==='choose'?{after:8,value:{do:'own steps',idea:'Turn around'}}:{after:8,value:turn},{third:'Mira'})
  for(const m of Object.values(r.s.minds))m.initiative=true
  await r.run(360)
  const count={},wait={}
  for(const q of r.asked)if(q.started!==undefined){count[q.name]=(count[q.name]||0)+1;(wait[q.name]??=[]).push(q.started)}
  const total=Object.values(count).reduce((a,b)=>a+b)
  const gap=Object.fromEntries(Object.entries(wait).map(([n,v])=>[n,Math.max(...v.slice(1).map((x,i)=>x-v[i]))]))
  t.diagnostic(JSON.stringify({count,gap,refused:r.asked.filter(q=>q.started===undefined).length}))
  for(const n of ['Leo','Nia','Mira']){assert.ok(count[n]/total>=.25,n+' got '+count[n]+' of '+total);assert.ok(gap[n]<30,n+' waited '+gap[n])}
})

test('Stop ends every waiting order, and a newer order goes before the older one',async()=>{
  const r=room((kind,c)=>kind==='hear'?plan([{do:'wait',seconds:c.text==='Old'?60:1}],{finished:true}):{after:2,value:turn},{auto:false})
  r.life.hear('Leo','Room','One');r.life.hear('Leo','Room','Two')
  await r.run(1);r.life.stop('Leo')
  const count=r.heard().length
  await r.run(60)
  assert.equal(r.heard().length,count,'nothing comes back after Stop')
  assert.ok(list(r,'Leo').length>=2);assert.ok(list(r,'Leo').every(q=>q.status==='stopped'))
  r.life.hear('Nia','Room','Old');await r.run(8)
  assert.equal(r.s.minds.Nia.tasks.find(q=>q.instruction==='Old').status,'active')
  r.life.hear('Nia','Room','New')
  await r.run(4)
  assert.equal(r.s.minds.Nia.tasks.find(q=>q.instruction==='New').status,'active')
  assert.equal(r.s.minds.Nia.tasks.find(q=>q.instruction==='Old').status,'paused')
})

test('a private order that waits, misses and fails shows nothing in the world',async()=>{
  const r=comeRig()
  r.s.settings.speech=true
  r.refuse(q=>q.kind==='hear'&&r.heard().length<3)
  r.life.hear('Leo','Leo','Come here to me.')
  const words=/Come here|come here|not done yet|Nearest to you|fresh picture/
  const open=()=>JSON.stringify([r.life.label('Leo'),r.life.label('Nia'),r.s.events,r.s.caption,r.s.chat.filter(q=>q.channel==='Room'),r.s.minds.Nia])
  await r.run(60,()=>{assert.ok(!words.test(open()),open().match(new RegExp('.{80}('+words.source+').{40}'))?.[0]);return r.s.minds.Leo.tasks[0]?.status==='failed'})
  assert.equal(r.s.minds.Leo.tasks[0].status,'failed');assert.equal(r.s.minds.Leo.tasks[0].secret,true)
  assert.ok(!words.test(open()))
})

test('the list of the host names the true state and its buttons work on waiting orders',async()=>{
  const r=room(kind=>kind==='hear'?{after:5,value:{kind:'cannot',reason:'Not possible here.'}}:null,{places:1,auto:false})
  for(const text of ['A','B','C','D'])r.life.hear('Leo','Room',text)
  r.life.hear('Nia','Nia','Secret')
  await r.run(1)
  const rows=r.life.orderList('Leo')
  assert.deepEqual(rows.map(q=>[q.text,q.status,q.state,q.from,q.must]),[['A','waiting','thinking','You',true],...['B','C','D'].map(t=>[t,'waiting','waiting','You',true])])
  assert.deepEqual(r.life.orderList('Nia').map(q=>[q.state,q.secret]),[['waiting',true]])
  assert.equal(r.life.thinking('Nia'),null,'waiting is not shown as thinking')
  const id=t=>r.life.orderList('Leo').find(q=>q.text===t).id
  r.life.task('Leo','drop',id('B'));r.life.task('Leo','up',id('D'));r.life.task('Leo','edit',id('C'),'C2')
  await r.run(40)
  assert.deepEqual(r.heard('Leo').map(q=>q.text),['A','D','C2'])
  assert.deepEqual(r.life.orderList('Leo'),[])
})

test('an open question of a save from before the list is still asked and protected',async()=>{
  const world=createWorld();world.rng=3;world.settings.manner='order'
  world.minds.Leo.pending=[{kind:'hear',id:1,at:0,due:0,source:'host',channel:'Leo',must:true,considered:true,data:{text:'Old words',stopped:true}}]
  const r=room(()=>({after:2,value:{kind:'cannot',reason:'Not possible here.'}}),{world,auto:false})
  let left=1;r.refuse(()=>left-->0)
  await r.run(10)
  assert.deepEqual(r.heard('Leo').map(q=>[q.text,!!q.refused]),[['Old words',true],['Old words',false]])
  assert.equal(r.s.minds.Leo.tasks[0].secret,true)
})
