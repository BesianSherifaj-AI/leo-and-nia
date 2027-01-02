// The same sentence of the same resident is said once. The model is a stub, the engine and its queue are the real ones.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

const DT=.05,line='Bed two. Strawberry runners.'
function rig(reply,{voice=true}={}){
  const s=createWorld(),calls=[],said=[],gestures=[];let now=0
  s.settings={...s.settings,auto:false,manner:'order'};s.people.You.away=false
  Object.assign(s.people.Leo,{x:0,z:1});Object.assign(s.people.Nia,{x:0,z:-.4})
  const life=createLife(s,{ready:()=>true,demo:()=>false,model:()=>({ready:true,room:16000,sees:false,generation:1}),
    brain:async(kind,c,first)=>{const call={kind,who:c.name,at:now,c:structuredClone({...c,image:undefined})};calls.push(call);return reply(kind,c,first,call)},
    picture:()=>null,eyes:()=>null,engaged:()=>false,monotonic:()=>now,changed(){},
    speak:row=>{said.push({who:row.who,text:row.text,at:now});return voice?{timeline:{seconds:2,words:[]}}:undefined},
    playCues:(s,n,cues,voice)=>gestures.push({who:n,cues,voice})})
  const run=async(seconds,until=()=>false)=>{
    for(const end=now+seconds;now<end&&!until();){now+=DT;tick(s,DT);life.step(DT);await new Promise(r=>setImmediate(r))}
    return until()
  }
  const work=(n,more={})=>life.order(n,{text:'look after the garden',steps:[],fin:false,soft:true,sourceKind:'resident',sourceName:n,...more})
  return {s,calls,said,gestures,life,run,work,texts:n=>said.filter(q=>q.who===n).map(q=>q.text),
    chat:()=>s.chat.filter(q=>q.channel==='Room').map(q=>q.text),
    notes:n=>s.minds[n].story.filter(t=>t.includes('It was not said twice.'))}
}
// One answer for each work question, then the work is finished.
const answers=(who,rows)=>{let i=0;return (kind,c)=>kind==='act'&&c.name===who&&i<rows.length?{steps:[{do:'wait',seconds:1}],...rows[i++]}:kind==='act'?{steps:[],then:'stop'}:{mode:'pass'}}

test('a sentence answered four times is said once and told once, and every action still happens',async()=>{
  const r=rig(answers('Nia',[{say:line},{say:'Bed two.  Strawberry runners. '},{say:line},{say:line}]))
  r.work('Nia');await r.run(60)
  assert.deepEqual(r.texts('Nia'),[line])
  assert.equal(r.chat().filter(t=>/strawberry/i.test(t)).length,1)
  assert.equal(r.notes('Nia').length,1)
  assert.match(r.notes('Nia')[0],/“Bed two\. Strawberry runners\.”/)
  const acts=r.calls.filter(q=>q.kind==='act')
  assert.ok(acts.length>=5,'the work went on: '+acts.length)
  assert.equal(acts.at(-1).c.done.filter(t=>/waited/.test(t)).length,4)
  assert.equal(acts.filter(q=>q.c.speechFacts?.includes('It was not said twice.')).length,1)
})

test('different words are said',async()=>{
  const r=rig(answers('Nia',[{say:line},{say:'Bed three. Strawberry runners.'}]))
  r.work('Nia');await r.run(40)
  assert.deepEqual(r.texts('Nia'),[line,'Bed three. Strawberry runners.'])
  assert.equal(r.notes('Nia').length,0)
  const q=rig(answers('Nia',[{say:line},{say:line.replace(/\.$/,'!')}]))
  q.work('Nia');await q.run(40)
  assert.deepEqual(q.texts('Nia'),[line,'Bed two. Strawberry runners!'],'an added mark is a changed sentence')
})

test('step answers with the same words three times say them once',async()=>{
  let turns=0,chosen=0
  const r=rig((kind,c)=>{
    if(kind==='choose')return chosen++?{do:'nothing',minutes:20}:{do:'tend the garden',idea:'strawberries'}
    if(kind!=='step')return {mode:'pass'}
    turns++
    return {say:line,next:c.options[0]}
  })
  r.s.settings.auto=true;r.s.minds.Leo.initiative=false;r.s.minds.Nia.initiative=true
  await r.run(80,()=>turns>=3);await r.run(5)
  assert.ok(turns>=3,'step questions: '+turns)
  assert.deepEqual(r.texts('Nia'),[line])
})

test('a yes to a game and the move after it with the same words say them once',async()=>{
  let chosen=0
  const say='Good game, Leo.',r=rig((kind,c)=>kind==='choose'?(chosen++?{do:'nothing',minutes:20}:{do:'tic-tac-toe'}):kind==='asked'?{say,answer:'yes'}:kind==='move'?{say:c.name==='Nia'?say:'',cell:c.free[0]}:{mode:'pass'})
  r.s.settings.auto=true;r.s.minds.Leo.initiative=true;r.s.minds.Nia.initiative=false
  // Their usual places leave the way to the table free.
  const start=createWorld().people
  for(const n of ['Leo','Nia'])Object.assign(r.s.people[n],{x:start[n].x,z:start[n].z})
  await r.run(90,()=>r.calls.filter(q=>q.kind==='move'&&q.who==='Nia').length>=2);await r.run(5)
  assert.ok(r.calls.some(q=>q.kind==='asked'&&q.who==='Nia'),'Nia was asked')
  assert.ok(r.calls.filter(q=>q.kind==='move'&&q.who==='Nia').length>=2)
  assert.deepEqual(r.texts('Nia'),[say])
})

test('a word of the host makes the same words new, a word to the other one does not',async()=>{
  for(const [to,count] of [['Nia',2],['Leo',1]]){
    let i=0
    const r=rig((kind,c)=>{
      if(kind!=='act'||c.name!=='Nia')return kind==='hear'?{kind:'talk',reply:'',steps:[],finished:true}:{mode:'pass'}
      if(++i===2)r.life.hear(to,'Room','How is it going?',to)
      return i<4?{steps:[{do:'wait',seconds:1}],say:line}:{steps:[],then:'stop'}
    })
    r.work('Nia');await r.run(60)
    assert.equal(r.texts('Nia').filter(t=>t===line).length,count,to)
  }
})

test('another resident may say the same words',async()=>{
  const r=rig((kind,c)=>kind==='act'&&!c.done?.length?{steps:[{do:'wait',seconds:1}],say:line}:kind==='act'?{steps:[],then:'stop'}:{mode:'pass'})
  r.work('Nia');r.work('Leo');await r.run(40)
  assert.deepEqual(r.texts('Nia'),[line]);assert.deepEqual(r.texts('Leo'),[line])
})

test('the same words are said again after the window',async()=>{
  const r=rig((kind,c)=>kind!=='act'?{mode:'pass'}:c.done?.length?{steps:[],then:'stop'}:{steps:[{do:'wait',seconds:1}],say:line})
  r.work('Nia');await r.run(40)
  r.work('Nia');await r.run(20)
  assert.deepEqual(r.texts('Nia'),[line])
  await r.run(35)
  r.work('Nia');await r.run(20)
  assert.deepEqual(r.texts('Nia'),[line,line])
  assert.equal(r.notes('Nia').length,1)
})

test('a repeat that the host ordered or wrote is said',async()=>{
  const r=rig(kind=>kind==='hear'?{kind:'order',reply:'',steps:[{do:'say',text:line}],finished:true,when:'now'}:{mode:'pass'})
  for(let i=1;i<3;i++){
    r.life.hear('Leo','Room','Say: '+line,'Leo')
    assert.ok(await r.run(15,()=>r.texts('Leo').length===i),'order '+i)
    await r.run(4)
  }
  r.life.tell('Leo',line);await r.run(4)
  assert.deepEqual(r.texts('Leo'),[line,line,line])
  const q=rig(kind=>kind==='hear'?{kind:'talk',reply:'I am by the door.',steps:[],finished:true}:{mode:'pass'})
  for(let i=1;i<3;i++){q.life.hear('Leo','Room','Where are you?','Leo');await q.run(8)}
  assert.deepEqual(q.texts('Leo'),['I am by the door.','I am by the door.'])
})

test('the gestures of a repeated line still come, each at the time of its word',async()=>{
  const nod=at=>({at,moves:[{part:'nod',amount:10}],look:[],right:[],left:[]})
  const r=rig(answers('Nia',[{say:line},{say:line,express:[nod('start'),nod(3)]}]))
  r.work('Nia');await r.run(40)
  assert.deepEqual(r.texts('Nia'),[line])
  const last=r.gestures.at(-1)
  assert.equal(last.voice,null)
  assert.deepEqual(last.cues.map(q=>q.at),['start','start'])
  assert.ok(Math.abs(last.cues[1].after-9*.062)<.001)
  assert.ok(!r.s.minds.Nia.story.some(t=>t.includes('Your body could not')))
})

test('a repeated line in a conversation gives the floor to the other one',async()=>{
  const turns=[],r=rig((kind,c,first)=>{
    if(kind!=='line')return {mode:'pass'}
    turns.push(c.name)
    const say=c.name==='Leo'?'The rain is loud today. Listen.':'Answer number '+turns.length+'.'
    first(say.split(' Listen')[0])
    return {say}
  })
  r.s.minds.Leo.doing={kind:'talk',mine:true,with:'Nia',at:r.s.time,idea:'rain'}
  r.s.minds.Nia.doing={kind:'talk',mine:true,with:'Leo',at:r.s.time,guest:true}
  await r.run(50)
  assert.ok(turns.length>=6,'the talk goes on: '+turns)
  for(let i=1;i<turns.length;i++)assert.notEqual(turns[i],turns[i-1])
  assert.deepEqual(r.texts('Leo').join(' '),'The rain is loud today. Listen.')
  assert.ok(r.texts('Nia').length>=3)
  assert.equal(r.notes('Leo').length,1)
})

test('a copy of a line that still waits is left out, and the first one is said',async()=>{
  const r=rig(answers('Nia',[{say:line},{say:line}]))
  r.life.caption('Leo','I have a long story. '+'It goes on and on. '.repeat(12).trim(),null,{must:true})
  r.s.caption.until=r.s.time+12
  r.work('Nia');await r.run(40)
  assert.deepEqual(r.texts('Nia'),[line])
  assert.equal(r.chat().filter(t=>t===line).length,1)
  assert.match(r.notes('Nia')[0],/are already waiting for their turn/)
})

test('a line that was cut short may be said in full later',async()=>{
  const long='The first bed is dry. The second bed is dry too. The third bed needs water before the evening comes.'
  const r=rig(answers('Nia',[{say:long},{say:long}]),{voice:false})
  r.work('Nia');await r.run(20,()=>r.s.caption?.text===long)
  r.life.hear('Nia','Room','Nia?','Nia');await r.run(40)
  assert.ok(r.s.minds.Nia.story.some(t=>t.includes('You were interrupted')))
  assert.deepEqual(r.texts('Nia'),[long,long])
})

test('words under work for the host and deliberate say steps are said every time',async()=>{
  const say='Good evening.',three=[say,say,say]
  for(const soft of [false,true]){
    const r=rig(answers('Nia',[{say},{say},{say}]))
    r.life.order('Nia',{text:'Look after the garden',steps:[],fin:false,soft});await r.run(60)
    assert.deepEqual(r.texts('Nia'),three,soft?'a wish':'an order')
  }
  const step=()=>({steps:[{do:'say',text:say}],then:'keep going'}),r=rig(answers('Nia',[step(),step(),step()]))
  r.work('Nia');await r.run(60)
  assert.deepEqual(r.texts('Nia'),three)
})

test('a new question in a conversation gets its answer, also with the same words',async()=>{
  let i=0
  const r=rig((kind,c)=>kind!=='line'?{mode:'pass'}:{say:c.name==='Leo'?'Question number '+ ++i+'?':'Yes.'})
  r.s.minds.Leo.doing={kind:'talk',mine:true,with:'Nia',at:r.s.time,idea:'rain'}
  r.s.minds.Nia.doing={kind:'talk',mine:true,with:'Leo',at:r.s.time,guest:true}
  await r.run(40)
  assert.ok(r.texts('Nia').length>=3)
  assert.ok(r.texts('Leo').length-r.texts('Nia').length<=1)
  assert.equal(r.notes('Nia').length,0)
})

test('each viewer gets an answer, also with the same words',async()=>{
  const r=rig(kind=>kind==='answer'?{say:'I am fine, thank you.'}:{mode:'pass'})
  r.life.request({kind:'ask',idea:'How are you?',user:'anna',who:'Leo'});await r.run(15)
  r.life.request({kind:'ask',idea:'How are you today?',user:'ben',who:'Leo'});await r.run(15)
  assert.deepEqual(r.texts('Leo'),['I am fine, thank you.','I am fine, thank you.'])
})

test('the same answer to two requests of the other one is said twice',async()=>{
  const r=rig(kind=>kind==='asked'?{say:'Not now.',answer:'no'}:{mode:'pass'})
  for(let i=1;i<3;i++){r.s.minds.Nia.asks.push({from:'Leo',text:'Help me with bed '+i,at:r.s.time});await r.run(12)}
  assert.deepEqual(r.texts('Nia'),['Not now.','Not now.'])
})

test('an opening that only begins like an older line is said at once',async()=>{
  const r=rig(async(kind,c,first)=>{
    if(kind!=='line')return {mode:'pass'}
    first('Okay.');await new Promise(()=>{})
  })
  r.life.tell('Leo','Okay, I will take the bed.',null,{turn:{free:true}});await r.run(6)
  r.s.minds.Leo.doing={kind:'talk',mine:true,with:'Nia',at:r.s.time,idea:'rain'}
  r.s.minds.Nia.doing={kind:'talk',mine:true,with:'Leo',at:r.s.time,guest:true}
  await r.run(6)
  assert.deepEqual(r.texts('Leo'),['Okay, I will take the bed.','Okay.'])
})
