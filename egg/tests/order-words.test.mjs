// What an order has delivered to the host is a result of that order: words that were
// spoken and work other than looking. The first live hours showed two faults here. Nia was
// asked what she saw, looked at six things and closed without a word. Leo answered a
// question at his computer, was never shown that answer again, and started over.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {missingOrderThing,orderNeedsWords,orderConflict} from '../web/orderbook.js'

const cue={at:'start',after:0,seconds:1,moves:[{part:'nod',amount:.5}],look:[],right:[],left:[]}
function fresh(){
  const s=createWorld()
  s.settings={auto:false,manner:'order',voice:false}
  s.people.You.away=true
  return s
}
function runWorld(s,answer){
  const calls=[]
  const life=createLife(s,{brain:async(k,c)=>{calls.push([k,c]);return answer(k,c,calls.filter(q=>q[0]===k).length)},ready:()=>true,
    model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  async function until(check,limit=900){
    for(let i=0;i<limit&&!check();i++){tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
    assert.ok(check(),String(s.minds.Leo.error||'world deadline')+' '+JSON.stringify({
      turns:calls.map(([kind,c])=>[kind,c.done]),tasks:s.minds.Leo.tasks.map(q=>[q.status,q.result])
    }))
  }
  const acts=()=>calls.filter(q=>q[0]==='act').map(q=>q[1])
  return {life,calls,until,acts}
}
const closed=s=>s.minds.Leo.tasks.find(q=>q.must&&q.status==='done')

test('rejects an empty answer and keeps a question open through movement and a silent finish',async()=>{
  const s=fresh()
  const r=runWorld(s,(kind,c,i)=>kind==='hear'?(i===1?{kind:'talk',reply:'',finished:true}:
    {kind:'order',steps:[{do:'turn',degrees:30},{do:'look',at:'piano'}],finished:true}):
    i===1?{steps:[],then:'finished'}:{steps:[],then:'finished',say:'I see the piano.'})
  r.life.hear('Leo','Leo','What do you see right now?','Leo')
  await r.until(()=>closed(s))
  assert.equal(r.calls.filter(([kind])=>kind==='hear').length,2)
  const [first,second]=r.acts()
  assert.equal(first.wordsRequired,true)
  assert.equal(first.onlyLooked,false)
  assert.equal(first.noWords,true)
  assert.ok(second.done.includes('- Your host has heard no words from you in this task.'))
  assert.equal(closed(s).result,'said: “I see the piano.”')
})

test('a contradictory posture order stays open for the resident’s own explanation',async()=>{
  const s=fresh(),words='I can sit on the bench or stay standing. Which would you like?'
  const r=runWorld(s,(kind,c)=>kind==='hear'?{kind:'order',steps:[{do:'sit',at:'bench'}],finished:true}:
    {steps:[],then:'cannot',think:'Both postures cannot happen together.',say:words})
  r.life.hear('Leo','Room','Sit down on the bench and stay standing.','Leo')
  await r.until(()=>s.minds.Leo.tasks.some(q=>q.status==='failed'))
  assert.equal(closed(s),undefined)
  assert.match(r.acts()[0].done.join('\n'),/sit/)
  assert.doesNotMatch(JSON.stringify(r.calls),/asks for both sitting and staying standing/)
  // The resident hears the fact, still owes the host words, and chooses alone what to do about it.
  assert.equal(r.calls[0][1].orderConflict,'One body cannot sit and stay standing at the same time.')
  assert.equal(r.acts()[0].orderConflict,r.calls[0][1].orderConflict);assert.equal(r.acts()[0].wordsRequired,true)
  assert.ok(s.chat.some(q=>q.from==='Leo'&&q.channel==='Room'&&q.text===words))
  const immediate=fresh(),q=runWorld(immediate,()=>({kind:'cannot',reply:words}))
  q.life.hear('Leo','Leo','Sit down on the bench and stay standing.','Leo')
  await q.until(()=>immediate.minds.Leo.tasks.some(row=>row.status==='failed'&&row.result===words))
  assert.equal(q.calls.length,1)
  assert.equal(q.calls[0][1].orderObstacle,undefined)
  assert.ok(immediate.chat.some(row=>row.from==='Leo'&&row.channel==='Leo'&&row.text===words))
})

test('an absent requested object permits only a spoken cannot in the original channel',async()=>{
  for(const [channel,thing,text] of [['Leo','unicorn','Bring me a unicorn.'],['Room','dragon','Pick up the dragon.'],
    ['Room','unicorn','Go get a unicorn, then give it to me.'],['Leo','dragon','Pick up the pen, then bring me a dragon.']]){
    const s=fresh(),words='I cannot find a '+thing+' here.'
    const diversion=text.startsWith('Go')?{timed:{in:1,words:'I found it.'}}:{kind:'order',steps:[{do:'take',what:'apple'}],finished:true}
    const r=runWorld(s,(kind,c,i)=>i===1?diversion:
      i===2?{kind:'cannot',reply:'',steps:[]}:{kind:'cannot',reply:words,steps:[]})
    r.life.hear('Leo',channel,text,'Leo')
    await r.until(()=>s.minds.Leo.tasks.some(q=>q.status==='failed'&&q.result===words))
    assert.equal(closed(s),undefined)
    assert.equal(r.calls.length,3)
    assert.ok(r.calls.every(([kind,c])=>kind==='hear'&&c.orderObstacle==='No object named “'+thing+'” exists in the room.'))
    assert.equal(s.minds.Leo.practice.some(q=>q.op==='take'),false)
    assert.equal(s.chat.some(q=>q.text==='I found it.'),false)
    assert.equal(s.chat.find(q=>q.from==='Leo'&&q.text===words)?.channel,channel)
  }
})

test('a colour, a size or a plain place does not hide that a thing is absent',()=>{
  const s=fresh()
  for(const text of ['Bring me the red umbrella from the table.','Leo, pick up the big umbrella on the floor.','Fetch the little black umbrella.'])
    assert.equal(missingOrderThing(s,'Leo',text).name,'umbrella',text)
  for(const text of ['Bring me the red apple from the table.','Pick up the big one.','Bring me the red.','Pick up the small ball on the floor.','Bring me a spoon from the kitchen.'])
    assert.equal(missingOrderThing(s,'Leo',text),'',text)
  s.things.push({id:'t9',name:'Red umbrella',parts:[],x:0,y:0,z:0})
  assert.equal(missingOrderThing(s,'Leo','Bring me the red umbrella.'),'')
})

test('only two things at the same time are a contradiction',()=>{
  for(const text of ['Leo, sit down on the bench and stay standing the whole time.','Stay standing while you sit on the bench.','Go to the garden without moving.','Sit and stay standing, do not move.','Walk to the table without moving at all.'])
    assert.ok(orderConflict('Leo',text),text)
  for(const text of ['Sit down, then stand up.','Sit on the bench and then stay standing.','Do not sit down and stay standing.','Sit down or stay standing.','Sit down and do not move.',
    'Pick up the ball and do nothing else.','Turn around without moving.','Jump without moving.','Run without moving.','If you like, sit and stay standing.','Stay standing.','Go to the garden.'])
    assert.equal(orderConflict('Leo',text),'',text)
})

test('idioms and alternatives do not trigger an absent-object refusal',()=>{
  const s=fresh()
  for(const text of ['Take a seat.', 'Take a break.', 'Take a nap.', 'Take a look.',
    'Take a bow.', 'Take the stairs.', 'Give me a hug.', 'Get a grip.', 'Get the phone.', 'Bring me the tablet.', 'Pick up the marker.', 'Bring me a cake.',
    'Bring me a unicorn, or bring me an apple.', 'Draw a dragon.', 'Say unicorn.']){
    assert.equal(missingOrderThing(s,'Leo',text),'',text)
  }
})

test('a question that was only looked at stays marked as unanswered until words reach the host',async()=>{
  for(const channel of ['Room','Leo']){
    const s=fresh(),m=s.minds.Leo
    const r=runWorld(s,(kind,c,i)=>kind==='hear'?{kind:'order',task:'tell what you see',steps:[{do:'look',at:'piano'}],finished:false}:
      i===1?{steps:[{do:'look',at:'table'}],then:'keep going',say:'',express:[cue]}:
      i===2?{steps:[],then:'keep going',say:'I see the piano and the table.'}:{steps:[],then:'finished'})
    r.life.hear('Leo',channel,'What do you see right now?','Leo')
    await r.until(()=>closed(s))
    const [first,second,third]=r.acts()
    assert.equal(r.acts().length,3,channel)
    // After the first look nothing was said and nothing but looking was done.
    assert.equal(first.noWords,true);assert.equal(first.onlyLooked,true);assert.equal(first.must,true)
    assert.match(first.done.join('\n'),/look at piano: Looked at/)
    // A face is not an answer. The order says so and still counts no words.
    assert.equal(second.noWords,true);assert.equal(second.onlyLooked,true)
    assert.ok(second.done.includes('- answered with face or hands, without words'))
    // Real words are listed among the results and end the silence.
    assert.equal(third.noWords,false)
    assert.ok(third.done.includes('- said: “I see the piano and the table.”'))
    assert.equal(closed(s).result,'said: “I see the piano and the table.”')
    assert.equal(m.doing,null)
  }
})

test('a look that was the whole order closes without a second question',async()=>{
  for(const [text,steps,finished,acts] of [
    ['Look at the piano.',[{do:'look',at:'piano'}],true,0],
    ['Leo, can you look at the piano, please?',[{do:'look',at:'piano'}],true,0],
    ['Wait a moment.',[{do:'wait',seconds:1}],true,0],
    // Asked to look first and decide then, or asked for words: the next question comes.
    ['Look at the piano.',[{do:'look',at:'piano'}],false,1],
    ['What do you see?',[{do:'look',at:'piano'}],true,1],
    ['Look at the piano and tell me its colour.',[{do:'look',at:'piano'}],true,1],
    ['Shiko pianon dhe më trego ngjyrën.',[{do:'look',at:'piano'}],true,1],
    // A look that fails is never a finished order.
    ['Look at the unicorn.',[{do:'look',at:'unicorn'}],true,1]
  ]){
    const s=fresh()
    const r=runWorld(s,kind=>kind==='hear'?{kind:'order',steps:steps.map(q=>({...q})),finished}:{steps:[],then:'finished'})
    r.life.hear('Leo','Room',text,'Leo')
    await r.until(()=>acts?r.acts().length:closed(s))
    assert.equal(r.acts().length,acts,text+' '+finished)
    if(/unicorn/.test(text))assert.match(r.acts()[0].done.join('\n'),/look at unicorn: did not work/)
  }
})

test('words that came with the plan, as a reply or as a say step, count for the order',async()=>{
  const s=fresh()
  const r=runWorld(s,(kind,c,i)=>kind==='hear'?{kind:'order',task:'look and report',reply:'Let me look.',steps:[{do:'look',at:'piano'}],finished:false}:
    i===1?{steps:[{do:'say',text:'It is a black piano.'}],then:'keep going'}:{steps:[],then:'finished'})
  r.life.hear('Leo','Room','Look at the piano and tell me its colour.','Leo')
  await r.until(()=>closed(s))
  const [first,second]=r.acts()
  assert.equal(first.noWords,false,'the reply was heard before the first step')
  assert.equal(first.done[0],'- said: “Let me look.”')
  assert.ok(second.done.includes('- said: “It is a black piano.”'))
  assert.equal(second.noWords,false)
})

test('work other than looking is counted, so an order done by the body needs no words',async()=>{
  const s=fresh()
  const r=runWorld(s,(kind,c,i)=>kind==='hear'?{kind:'order',task:'jump',steps:[{do:'jump',times:1}],finished:false}:{steps:[],then:'finished'})
  r.life.hear('Leo','Room','Jump once.','Leo')
  await r.until(()=>closed(s))
  const [first]=r.acts()
  assert.equal(r.acts().length,1)
  assert.equal(first.noWords,true);assert.equal(first.onlyLooked,false)
  assert.match(closed(s).result,/jump 1 times/)
})

test('words in free time are counted the same way, and nobody is owed an answer',async()=>{
  const s=fresh()
  s.settings.auto=true;s.minds.Leo.initiative=true;s.minds.Nia.initiative=false
  const r=runWorld(s,(kind,c,i)=>kind==='choose'?(i===1?{do:'own steps',idea:'look around'}:{mode:'pass'}):
    i===1?{steps:[{do:'look',at:'piano'}],then:'keep going',say:'A fine piano.'}:{steps:[],then:'finished'})
  await r.until(()=>r.acts().length===2&&!s.minds.Leo.doing)
  const [first,second]=r.acts()
  assert.equal(first.must,false)
  assert.ok(second.done.includes('- said: “A fine piano.”'))
  assert.equal(second.noWords,false);assert.equal(second.must,false)
})

// A real run: Nia was drawing, the host asked “what do you see right now?”, her reply was a bare
// stop. The drawing ended and the question was gone, without an answer and without a task.
test('a bare stop ends the work and the host message is asked once more, not lost',async()=>{
  const s=fresh(),m=s.minds.Leo
  const r=runWorld(s,(kind,c,i)=>kind==='hear'?(i===1?{kind:'stop'}:{kind:'order',task:'tell what you see',reply:'I see the piano.',steps:[],finished:true}):{steps:[],then:'finished'})
  r.life.hear('Leo','Leo','What do you see right now?','Leo')
  await r.until(()=>closed(s))
  const hears=r.calls.filter(q=>q[0]==='hear').map(q=>q[1])
  assert.equal(hears.length,2)
  assert.ok(!hears[0].stopped);assert.equal(hears[1].stopped,true)
  assert.equal(hears[1].text,'What do you see right now?')
  // A second bare stop is taken as the answer: nobody is asked for ever.
  const s2=fresh(),r2=runWorld(s2,()=>({kind:'stop'}))
  r2.life.hear('Leo','Leo','Draw a star.','Leo')
  await r2.until(()=>r2.calls.length===2)
  for(let i=0;i<200;i++){tick(s2,.05);r2.life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
  assert.equal(r2.calls.length,2)
})

test('only a question or a clause that orders speech needs spoken words',()=>{
  const s=fresh()
  for(const text of ['What do you see right now?','Leo, what do you see','Tell me your plan.','Go to the piano and tell me what you see.','Can you see Nia?','Say hello.','Trego si je.'])
    assert.equal(orderNeedsWords(s,'Leo',text),true,text)
  for(const text of ['Keep both hands up until I say to lower them.','Stand where Nia is.','When you are done, sit down.','Can you jump?','Walk to the pond, ok?','Do whatever I say.','Look at Nia.'])
    assert.equal(orderNeedsWords(s,'Leo',text),false,text)
})
