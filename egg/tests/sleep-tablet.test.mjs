import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,housing,snapPose,tick} from '../web/engine.js'
import {compile} from '../web/strokes.js'
import * as lifeModule from '../web/life.js'
import {targetsByActivity} from '../web/agenda.js'
import {addResident} from '../web/cast.js'
import {rig,mind} from './life-rig.js'
import {whereIs} from '../web/open.js'

// Said by Nia in the first long run with the real model, while she stayed awake.
const recorded="Rock. That's three ties now, Leo — you and I must be on the same wavelength. Shh, I'm going to sleep. Wake me if you throw scissors."
const {sleepWords=()=>false,activityRequest}=lifeModule
// A mind that takes the sleep by the name it is offered under, and never one that is not offered.
const sleepOrder=c=>{assert.ok(c.available.includes('nap'),'sleep is not offered');return {kind:'order',steps:[{do:'start',activity:c.activityNames.nap,minutes:1}],finished:true}}
const napMind=mind({hear:sleepOrder,act:{steps:[],then:'finished'}})
const kindOf=text=>activityRequest(text)?.kind

test('host sleep orders offer and run real sleep while Leo is seated',async()=>{
  for(const text of ['Go to sleep.','Go to bed.','Take a nap.','Lie down and sleep.','Sit down and go to sleep for a minute.']){
    let saw=false
    const m=mind({hear:c=>{assert.ok(c.available.includes('nap'));assert.equal(c.activityNames.nap,'sleep');return sleepOrder(c)},act:{steps:[],then:'finished'}})
    const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
    enqueue(s,'Leo',[{op:'station',target:'computer'},{op:'sit',target:'computer'}]);await run(3)
    life.hear('Nia','Room',text,'Nia');await run(75,()=>{if(s.people.Nia.asleep)saw=true})
    assert.ok(saw,text);assert.ok(s.minds.Nia.slept?.seconds>40);assert.equal(s.minds.Nia.tasks.at(-1)?.status,'done')
  }
})

test('sleep language matcher knows a real claim from other talk about sleep',()=>{
  for(const text of [recorded,"I'm going to sleep.","Goodnight, I'm off to bed.","Time for a nap.","I'm asleep.","Okay, I'll take a nap now.","No, I’m going to lie down and sleep.","I'll go to sleep right here.","I'm going to sleep now, thank you.","As you wish, I'm going to sleep.","Okay, going to sleep.","I'm sleeping.","Off to bed.","I'm going to sleep, wake me when dinner is ready.","I can't talk any more, I'm going to sleep.","I'm going to sleep next to you."])
    assert.equal(sleepWords(text),true,text)
  for(const text of ["I'll let you sleep.","I'm not going to sleep.","I can't sleep, I'm going to bed soon.","Are you going to bed?","I'm going to sleep tomorrow.","Tell a story about sleep.","Go to sleep, Leo.","I'm going to build a bed.","I'm singing Leo to sleep.","Please sleep, Nia.","I'm ready to sleep on that idea.","In the story the bear says: I'm going to sleep.","When Leo is done, I'm going to sleep.","I'll go to sleep when the song ends.","I'll let you go to sleep.","I'm watching Leo go to sleep.","First I play, then I'm going to sleep.","I'm sleeping better these days.","I'm glad you are going to sleep."])
    assert.equal(sleepWords(text),false,text)
})

test('the host words for sleep mean sleep, other talk about sleep does not',()=>{
  for(const text of ['Go to sleep.','go to bed','Take a nap.','Have a short nap.','Lie down and sleep.','Get some sleep','Sleep for 2 minutes','Nia, sleep please.'])assert.equal(kindOf(text),'nap',text)
  for(const text of ['Tell a story about sleep.','Did Leo sleep well?'])assert.notEqual(kindOf(text),'nap',text)
})

test('named drawing targets include the tablet and whiteboard',()=>{
  const {s}=rig();assert.ok(targetsByActivity(s,'Nia').draw.includes('tablet'));assert.ok(targetsByActivity(s,'Nia').draw.includes('whiteboard'))
})

test('a host order wakes a sleeper, records woke, then runs the new order',async()=>{
  let hears=0
  const m=mind({hear:c=>++hears===1?sleepOrder(c):{kind:'order',steps:[{do:'go',to:'piano'}],finished:true},act:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Room','Go to sleep.','Nia');await run(30);assert.ok(s.people.Nia.asleep)
  life.hear('Nia','Room','Walk to the piano.','Nia');assert.equal(s.people.Nia.asleep,false);await run(8)
  assert.equal(hears,2);assert.ok(s.minds.Nia.tasks.some(t=>t.woke&&t.text==='Walk to the piano.'))
})

test('a full bench makes Nia sleep on the floor and get up after waking',async()=>{
  const {s,life,run}=rig({brain:napMind.brain});s.settings.auto=false;s.settings.manner='order'
  for(const [n,x] of [['Leo',-3],['You',-3.64]]){s.people[n].x=x;s.people[n].z=-1.32;s.people[n].seatAnchor={x,z:-1.32}}
  life.welcome(addResident(s,'Mira',{},housing(s)));s.people.Mira.x=-2.36;s.people.Mira.z=-1.32;s.people.Mira.seatAnchor={x:-2.36,z:-1.32}
  life.hear('Nia','Room','Go to sleep.','Nia');let floorSleep=false
  await run(75,()=>{floorSleep ||= s.people.Nia.asleep&&s.people.Nia.ground})
  assert.ok(floorSleep);assert.equal(s.people.Nia.asleep,false);assert.equal(s.people.Nia.ground,false)
})

test('Leo and Nia can both be asleep at once',async()=>{
  const {s,life,run}=rig({brain:napMind.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Leo','Room','Go to sleep for two minutes.','Leo');let leo=false
  await run(45,()=>{leo ||= s.people.Leo.asleep});assert.ok(leo)
  life.hear('Nia','Room','Go to sleep for two minutes.','Nia')
  let both=false;await run(45,()=>{both ||= s.people.Leo.asleep&&s.people.Nia.asleep})
  assert.ok(both,JSON.stringify(Object.fromEntries(['Leo','Nia'].map(n=>[n,{p:s.people[n],doing:s.minds[n].doing,tasks:s.minds[n].tasks}]))))
})

test('sleep ends by its time without another order',async()=>{
  const {s,life,run}=rig({brain:napMind.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Room','Go to sleep.','Nia');await run(85)
  assert.equal(!!s.people.Nia.asleep,false);assert.ok(Math.abs(s.minds.Nia.slept?.seconds-60)<8,JSON.stringify({p:s.people.Nia,doing:s.minds.Nia.doing,tasks:s.minds.Nia.tasks}))
})

test('a sleep promise during awake rest is reported once before the next order',async()=>{
  let acts=0,sleptBefore=false,actSeen=false
  const m=mind({hear:()=>({kind:'order',steps:[{do:'start',activity:'rest',minutes:1}],finished:true}),look:()=>({say:recorded,stay:true}),act:c=>{acts++;return c.done?.some(row=>row.includes('Your host asked you to sleep'))?{steps:[{do:'start',activity:'sleep',minutes:2}],then:'finished'}:{steps:[],then:'finished'}}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Room','Sit down and go to sleep for a minute.','Nia');await run(25,()=>{
    actSeen ||= m.asked.some(([kind,c])=>kind==='act'&&c.done?.some(row=>row.includes('Your host asked you to sleep')))
    if(s.people.Nia.asleep&&!actSeen)sleptBefore=true
  })
  const rest=s.minds.Nia.tasks.find(t=>t.text==='Sit down and go to sleep for a minute.')
  assert.ok(rest)
  assert.ok(s.minds.Nia.doing?.kind==='rest'||rest.status==='active')
  life.happen('The piano made a soft note.');await run(45,()=>{if(!actSeen)sleptBefore ||= !!s.people.Nia.asleep;actSeen ||= m.asked.some(([kind,c])=>kind==='act'&&c.done?.some(row=>row.includes('Your host asked you to sleep')))})
  assert.ok(acts>0)
  assert.ok(m.asked.some(([kind,c])=>kind==='act'&&c.done?.some(row=>row.includes('Your host asked you to sleep'))))
  assert.equal(m.asked.flatMap(([kind,c])=>kind==='act'?c.done||[]:[]).filter(row=>row.includes('Your host asked you to sleep')).length,1)
  assert.equal(sleptBefore,false)
  assert.ok(s.people.Nia.asleep)
})

async function drawRun(target,leoSeated,late=false){
  const m=mind({hear:()=>({kind:'order',steps:[{do:'start',activity:'draw',target}],finished:true}),stroke:()=>({strokes:[{d:'rect 15 15 120 70',fill:'#ff0000'},{d:'circle 60 50 20',fill:'#0000ff'},{d:'line 10 10 140 90'}],then:'finished'}),act:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  if(leoSeated){enqueue(s,'Leo',[{op:'station',target:'computer'},{op:'sit',target:'computer'}]);if(!late){await run(12);assert.ok(s.people.Leo.seated)}}else s.people.Leo.away=true
  const rows=[];life.hear('Nia','Room','Draw something simple on the '+target+'.','Nia');await run(180,()=>{for(const row of s.lines)if(row[7]&&!rows.includes(row))rows.push(row)})
  assert.ok(rows.length>=3,JSON.stringify({tasks:s.minds.Nia.tasks,doing:s.minds.Nia.doing,lines:s.lines,asked:m.asked}))
  assert.ok(rows.every(row=>row[7].place===(target==='tablet'?'tablet':'board')))
  if(target==='tablet')assert.ok(!s.gallery.some(g=>g.by?.includes('Nia')))
  assert.equal(s.minds.Nia.tasks.at(-1)?.status,'done',JSON.stringify({doing:s.minds.Nia.doing,lines:s.lines,asked:m.asked}))
  if(leoSeated)assert.notEqual(s.desk?.app,'paint')
  return {s,rows}
}

test('tablet marks stay on the tablet with Leo seated and away',async()=>{
  const seated=await drawRun('tablet',true),away=await drawRun('tablet',false)
  assert.ok(seated.rows.every(row=>row[7].place!=='board'));assert.ok(away.rows.every(row=>row[7].place!=='board'))
})

test('the tablet is reached although Leo sits down there meanwhile',async()=>{
  const {s}=await drawRun('tablet',true,true);assert.ok(s.people.Leo.seated)
})

test('both reach the whole tablet beside a seated person and from the empty chair',()=>{
  const marks=[5,50,95].flatMap(y=>[6,75,144].map(x=>`M${x-3} ${y} L${x+3} ${y+2}`))
  for(const [who,peer] of [['Nia','Leo'],['Leo','Nia']])for(const seated of [true,false])for(const d of marks){
    const s=createWorld(),p=s.people[who],q=s.people[peer],go=n=>{for(let i=0;i<n;i++)tick(s,.05)};s.people.You.away=true
    if(seated){Object.assign(q,{x:-4.6,z:-1.15});snapPose(s,peer);enqueue(s,peer,[{op:'station',target:'computer'},{op:'sit',target:'computer'}]);go(160);assert.ok(q.seated)}else q.away=true
    Object.assign(p,{x:-4.2,z:-2.6,held:'pen'});snapPose(s,who);enqueue(s,who,compile([{d}],{by:who,place:'tablet'}))
    for(let t=0;(p.action||p.queue.length)&&t<60;t++)go(20)
    assert.match(p.touch,/^Drew/,[who,seated?'beside '+peer:'alone',d,p.touch].join(', '));assert.equal(s.lines.length,1)
  }
})

test('whiteboard target keeps marks on the board',async()=>{await drawRun('whiteboard',false)})

test('sleep works with an apple in the hand and the apple stays there',async()=>{
  const {s,life,run}=rig({brain:napMind.brain});s.settings.auto=false;s.settings.manner='order';s.people.Nia.held='apple'
  life.hear('Nia','Room','Go to sleep.','Nia');await run(55)
  assert.equal(s.people.Nia.error,undefined)
  assert.ok(s.people.Nia.asleep,JSON.stringify([s.people.Nia.held,s.people.Nia.seated,s.minds.Nia.tasks]))
  assert.equal(s.people.Nia.held,'apple')
})

test('a wake order while lying down carries out its new movement',async()=>{
  let hears=0
  const m=mind({hear:()=>++hears===1?{kind:'order',steps:[{do:'start',activity:'sleep',target:'floor',minutes:1}],finished:true}:{kind:'order',steps:[{do:'go',to:'piano'}],finished:true},act:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Room','Go to sleep.','Nia');let asleep=false;await run(30,()=>{asleep ||= s.people.Nia.asleep&&s.people.Nia.ground})
  assert.ok(asleep)
  life.hear('Nia','Room','Walk to the piano.','Nia');await run(20)
  const piano=whereIs(s,'Nia','piano')
  assert.ok(Math.hypot(s.people.Nia.x-piano.x,s.people.Nia.z-piano.z)<3)
  assert.ok(s.minds.Nia.result?.op==='go'&&s.minds.Nia.result.ok)
  assert.equal(hears,2);assert.ok(s.minds.Nia.tasks.some(t=>t.woke&&t.text==='Walk to the piano.'))
})

test('Stop wakes a sleeper and ends the sleep row',async()=>{
  const m=mind({hear:sleepOrder,act:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Room','Go to sleep.','Nia');await run(30);assert.ok(s.people.Nia.asleep)
  life.stop('Nia');assert.equal(s.people.Nia.asleep,false);await run(2)
  assert.equal(s.minds.Nia.tasks.at(-1)?.status,'stopped')
})

test('an Ask is remembered and heard after the sleep ends',async()=>{
  const m=mind({hear:c=>c.free?{kind:'yes',steps:[{do:'go',to:'piano'}],finished:true}:sleepOrder(c),act:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Room','Go to sleep.','Nia');await run(30);assert.ok(s.people.Nia.asleep)
  s.settings.manner='ask';life.hear('Nia','Room','Could you walk to the piano?','Nia');assert.equal(s.people.Nia.asleep,true)
  assert.ok([...s.minds.Nia.pending.map(q=>q.data?.text),...(s.minds.Nia.orders||[]).map(q=>q.text)].includes('Could you walk to the piano?'));await run(65)
  assert.equal(m.asked.filter(([kind,c])=>kind==='hear'&&c.free).length,1)
})

test('a sleep of 28 minutes is one sleep and not cut by the session limit',async()=>{
  const m=mind({hear:{kind:'order',steps:[{do:'start',activity:'sleep',minutes:28}],finished:true},act:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Room','Sleep for 28 minutes.','Nia');await run(60);assert.ok(s.people.Nia.asleep)
  await run(1600);assert.ok(s.people.Nia.asleep);await run(80)
  const row=s.minds.Nia.tasks.at(-1);assert.equal(s.people.Nia.asleep,false);assert.equal(row.status,'done',row.result)
  assert.ok(s.minds.Nia.slept.seconds>1600)
})

test('waking for an order closes the sleep order with the true reason',async()=>{
  let hears=0
  const m=mind({hear:c=>++hears===1?sleepOrder(c):{kind:'order',steps:[{do:'jump',times:1}],finished:true},act:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Room','Go to sleep.','Nia');await run(30);assert.ok(s.people.Nia.asleep)
  life.hear('Nia','Room','Jump once.','Nia');await run(30)
  const rows=s.minds.Nia.tasks;const first=rows.find(q=>q.text==='Go to sleep.')
  assert.match(first?.result||JSON.stringify(rows),/ended early: your host gave you an order/)
  assert.ok(rows.every(q=>q.status!=='active'));assert.equal(s.people.Nia.asleep,false)
})
