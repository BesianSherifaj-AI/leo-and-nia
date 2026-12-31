import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick,upgrade} from '../web/engine.js'
import {compile} from '../web/agent.js'
import {rig,mind} from './life-rig.js'
import {god} from '../web/god.js'

test('FC-01 stream and resident work borrow a completed owner pose',()=>{
  for(const [sourceKind,step] of [
    ['stream',{do:'body',relax:true,host:true,poses:[{both_arms:'rest'}]}],
    ['stream',{do:'take',what:'apple'}],['resident',{do:'take',what:'apple'}]
  ]){
    const s=createWorld(),p=s.people.Leo,m=s.minds.Leo
    const move=step=>{
      enqueue(s,'Leo',compile(s,'Leo',step).ops)
      for(let i=0;i<1800&&(p.action||p.queue.length);i++)tick(s,1/60)
      assert.ok(!p.action&&!p.queue.length)
    }
    const text='Keep both hands up until I say otherwise.'
    m.tasks.push({id:1,from:'You',sourceKind:'owner',text,status:'active'})
    m.doing={kind:'task',row:1}
    move({do:'body',poses:[{both_arms:'up'}]})
    m.tasks[0].status='done'
    assert.ok(p.armsHeld.right.persist&&p.armsHeld.left.persist)
    m.tasks.push({id:2,from:sourceKind==='stream'?'Viewer Sam':'Nia',sourceKind,status:'active',must:true})
    m.doing={kind:'task',row:2,host:true,must:true}
    move(step)
    if(step.do==='take'){
      assert.equal(p.held,'apple')
      assert.ok(p.armsHeld?.right?.wait,sourceKind+' should borrow the arm')
      move({do:'drop',what:'apple'})
    }
    m.doing=null
    for(let i=0;i<180;i++)tick(s,1/60)
    assert.ok(p.armsHeld?.right?.persist&&p.armsHeld?.left?.persist,sourceKind+' should preserve both holds')
    assert.ok(p.hand.y>p.y+1.75&&p.left.y>p.y+1.75)
    m.doing={kind:'task',sourceKind:'owner'}
    move({do:'body',relax:true,poses:[{both_arms:'rest'}]})
    assert.equal(p.armsHeld,undefined)
  }
})

const sharedPicture='Draw an apple together with Nia on the Big board.'
const drawingReply=c=>({kind:'order',task:'Apple',finished:true,reply:'',steps:[
  {do:'start',activity:'draw',idea:'an apple',together:c.name==='Leo'?'Nia':'Leo'}
]})
function sharedRig(answers){
  const model=mind({quick:{way:'think'},hear:drawingReply,
    stroke:{strokes:[{d:'line 55 50 95 50'}],then:'finished',title:'Apple'},...answers})
  const game=rig({brain:model.brain}),{s,life}=game
  s.settings.auto=false
  for(const m of Object.values(s.minds))m.initiative=false
  Object.assign(s.people.Leo,{x:-.8,z:-3.34,held:'pen'})
  Object.assign(s.people.Nia,{x:.8,z:-3.34,held:'pen2'})
  god(s,life).chat('Room',sharedPicture,'everyone',true,false,'order')
  return {...game,model}
}

for(const interruption of ['model change','owner preemption','stop'])test('FC-02 shared drawing consent survives '+interruption,async()=>{
  const leoPrompts=[],resolves=[]
  const {s,life,run}=sharedRig({hear:c=>c.text.includes('apple')?drawingReply(c):{kind:'talk',reply:'Understood.',finished:true},
    asked:c=>c.name==='Nia'?{answer:'yes',say:''}:new Promise(resolve=>{leoPrompts.push(c.text);resolves.push(resolve)})})
  for(let i=0;i<120&&!resolves.length;i++)await run(.05)
  assert.equal(leoPrompts.length,1)
  const group=Object.values(s.drawingOrders)[0],row=s.minds.Leo.tasks[0]
  assert.equal(group.consent.Leo,'asking')
  if(interruption==='stop'){
    life.stop('Leo',0);resolves[0]({answer:'yes',say:''})
    await run(3)
    assert.equal(group.consent.Leo,'declined')
    assert.equal(row.status,'stopped')
    assert.match(row.result,/Stopped/)
    assert.equal(leoPrompts.length,1)
    return
  }
  if(interruption==='owner preemption')life.hear('Leo','Room','Tell me what time it is.')
  else life.modelLost()
  resolves[0]({answer:'no',say:''})
  for(let i=0;i<180&&resolves.length<2;i++)await run(.05)
  assert.deepEqual(leoPrompts,[leoPrompts[0],leoPrompts[0]])
  resolves[1]({answer:'yes',say:''})
  await run(35)
  assert.equal(leoPrompts.length,2)
  assert.equal(row.status,'done')
})

for(const who of ['Leo',undefined])test('FC-03 '+(who?'addressed':'unaddressed')+' viewer question waits for the next owner hearing',async()=>{
  let finishFirst
  const model=mind({quick:{way:'think'},hear:c=>c.text==='Say the first word.'?
    new Promise(resolve=>{finishFirst=resolve}):{kind:'talk',reply:'Second.',finished:true},
    answer:{say:'Viewer answer.'}})
  const {s,life,run}=rig({brain:model.brain})
  s.settings.auto=false;s.people.Nia.away=true
  life.hear('Leo','Room','Say the first word.')
  for(let i=0;i<120&&!finishFirst;i++)await run(.05)
  assert.equal(typeof finishFirst,'function')
  life.hear('Leo','Room','Say the second word.')
  const row=life.request({kind:'ask',idea:'How is the room?',user:'Sam',who})
  finishFirst({kind:'talk',reply:'First.',finished:true})
  await run(10)
  assert.deepEqual(model.asked.filter(([kind])=>['hear','answer'].includes(kind)).map(([kind,c])=>kind==='hear'?c.text:c.question),
    ['Say the first word.','Say the second word.','How is the room?'])
  assert.ok(!s.requests.includes(row))
})

test('FC-04 the owner drawing asks for plain consent and yes starts work',async()=>{
  const {s,run,model}=sharedRig({asked:{answer:'yes',say:''}})
  await run(35)
  const prompts=model.asked.filter(([kind])=>kind==='asked').map(([,c])=>[c.sharedDrawingConsent,c.orderActive])
  assert.deepEqual(prompts,[[true,true],[true,true]])
  assert.equal(s.album[0]?.title,'Apple')
  assert.equal(s.minds.Leo.tasks[0].status,'done')
})

for(const full of [true,false])test('FC-05 a handover checks the receiving hand '+(full?'in the question':'again after the question'),async()=>{
  let reply
  const model=mind({asked:()=>new Promise(resolve=>{reply=resolve})})
  const {s,run}=rig({brain:model.brain})
  s.settings.auto=false
  Object.assign(s.people.Leo,{x:0,z:0,held:'apple'})
  Object.assign(s.people.Nia,{x:0,z:1,held:full?'orange':null})
  enqueue(s,'Leo',compile(s,'Leo',{do:'give',who:'Nia'}).ops)
  for(let i=0;i<160&&!reply;i++)await run(.05)
  assert.equal(typeof reply,'function')
  const [,question]=model.asked.find(([kind])=>kind==='asked')
  assert.equal(question.offer,true)
  assert.equal(question.orderActive,false)
  assert.equal(question.handFull,full)
  s.people.Nia.held='orange'
  reply({answer:'yes, now',say:''})
  await run(1)
  assert.equal(s.people.Nia.held,'orange')
  assert.equal(s.people.Leo.held,'apple')
  assert.ok(s.minds.Nia.story.some(row=>row.includes('right hand occupied.')))
})

for(const who of ['Leo',undefined])test('FC-06 a declined '+(who?'addressed':'open')+' viewer wish has the right lifetime',async()=>{
  const model=mind({choose:{wish:1,accept:false}})
  const {s,life,run}=rig({brain:model.brain})
  s.minds.Nia.initiative=false
  const wish=life.request({kind:'draw',idea:'a fox',user:'Sam',who})
  await run(2)
  assert.deepEqual(wish.no,['Leo'])
  assert.equal(s.requests.includes(wish),!who)
  if(!who){
    s.minds.Nia.initiative=true
    await run(2)
    assert.deepEqual(wish.no,['Leo','Nia'])
    assert.ok(!s.requests.includes(wish))
  }
})

test('FC-07 a viewer clap has a description and accepting it performs the clap',async()=>{
  const model=mind({choose:{wish:1,accept:true}})
  const {s,life,run}=rig({brain:model.brain})
  s.minds.Nia.initiative=false
  const wish=life.request({kind:'emote',idea:'clap',user:'Sam',who:'Leo'})
  const invalid=life.request({kind:'emote',idea:'make up a gesture',user:'Pat',who:'Leo'})
  const movements=[]
  await run(8,()=>{
    const a=s.people.Leo.action
    if(a?.op==='emote')movements.push(a.target)
  })
  const [,choice]=model.asked.find(([kind])=>kind==='choose')
  assert.match(choice.wishes[0],/Sam wishes: (?!undefined)[^,]+, clap/)
  assert.ok(movements.length>0)
  assert.deepEqual([...new Set(movements)],['clap'])
  assert.equal(choice.wishes.length,1)
  assert.ok(s.requests.includes(invalid)&&!s.requests.includes(wish))
  assert.equal(s.credits.Sam,1)
})

test('FC-08 held cheers cap each target at 999',()=>{
  const {s,life}=rig()
  s.settings.approve=true
  const cheer=who=>life.request({kind:'arena',idea:'!cheer '+who,user:'Sam'})
  const row=cheer('Leo')
  for(let i=0;i<1020;i++)cheer('Leo')
  cheer('Nia')
  assert.deepEqual(row.lines,[['leo','leo',999],['nia','nia',1]])
  assert.equal(row.idea,'!cheer leo 999, nia 1')
})

test('FC-08 approval applies even a legacy cheer tally once and within bounds',()=>{
  const {s,life}=rig()
  s.settings.approve=true
  const row=life.request({kind:'arena',idea:'!cheer Leo',user:'Sam'})
  row.lines[0][2]=2000
  let value=7,writes=0
  const cheers=[value,0]
  Object.defineProperty(cheers,0,{get:()=>value,set:count=>{value=count;writes++}})
  s.arena={match:{players:['Leo','Nia'],phase:'play'},cheers}
  life.approve(row.id)
  assert.equal(writes,1)
  assert.equal(value,1006)
  assert.ok(!s.requests.includes(row))
})

test('FC-08 loading caps an old held tally before it can be shown',()=>{
  const {s,life}=rig()
  s.settings.approve=true
  const row=life.request({kind:'arena',idea:'!cheer Leo',user:'Sam'})
  row.lines[0][2]=2000;row.idea='!cheer leo 2000'
  const old=upgrade(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(old.requests[0].lines,[['leo','leo',999]])
  assert.equal(old.requests[0].idea,'!cheer leo 999')
})

test('FC-09 a completed group stays for a late partner, then goes away',async()=>{
  const {s,run}=sharedRig({asked:{answer:'yes',say:''},hear:c=>{
    const reply=drawingReply(c)
    if(c.name==='Nia')reply.steps.unshift({do:'wait',seconds:45})
    return reply
  }})
  const [id]=Object.keys(s.drawingOrders)
  await run(36)
  assert.equal(s.minds.Leo.tasks[0]?.status,'done')
  assert.equal(s.minds.Nia.tasks[0]?.status,'active')
  assert.ok(s.drawingOrders[id])
  await run(60)
  assert.equal(s.minds.Nia.tasks[0]?.status,'done')
  assert.deepEqual(s.album.map(p=>[p.title,p.by,p.lines.length]),[['Apple','Leo & Nia',2]])
  assert.equal(s.drawingOrders[id],undefined)
})

test('FC-09 stopping both participants releases the group',async()=>{
  const {s,life,run}=sharedRig({asked:()=>new Promise(()=>{})})
  const [id]=Object.keys(s.drawingOrders)
  for(let i=0;i<120&&s.drawingOrders[id].consent.Nia!=='asking';i++)await run(.05)
  assert.equal(s.drawingOrders[id].consent.Nia,'asking')
  life.stop('Leo',0)
  assert.ok(s.drawingOrders[id])
  life.stop('Nia',0)
  assert.equal(s.drawingOrders[id],undefined)
})

test('FC-09 clearing paused participants also clears their unanswered consent',async()=>{
  const {s,life,run}=sharedRig({asked:()=>new Promise(()=>{})})
  const [id]=Object.keys(s.drawingOrders)
  for(let i=0;i<120&&s.drawingOrders[id].consent.Nia!=='asking';i++)await run(.05)
  for(const n of ['Leo','Nia']){
    assert.equal(s.drawingOrders[id].consent[n],'asking')
    life.order(n,{text:'Wait a moment.',steps:[{do:'wait',seconds:20}],fin:true})
    assert.equal(s.minds[n].tasks.find(row=>String(row.sharedOrder)===id)?.status,'paused')
    life.task(n,'clear')
  }
  assert.ok(Object.values(s.minds).every(m=>!m.asks.length))
  assert.equal(s.drawingOrders[id],undefined)
})

test('FC-09 loading a save keeps a queued group and prunes historical groups',()=>{
  const {s}=sharedRig({})
  const [id]=Object.keys(s.drawingOrders)
  const old=JSON.parse(JSON.stringify(s)),stale=old.serial+1
  old.drawingOrders[stale]={members:['Leo','Nia'],consent:{Leo:'accepted',Nia:'declined'},finished:['Leo']}
  old.minds.Leo.tasks.push({id:stale+1,status:'done',sharedOrder:stale})
  upgrade(old)
  assert.ok(old.minds.Leo.orders.some(item=>String(item.sharedOrder)===id))
  assert.deepEqual(Object.keys(old.drawingOrders),[id])
})

test('FC-10 a tablet finish archives the drawing without hanging it',async()=>{
  const model=mind({stroke:{strokes:[{d:'line 55 50 95 50'}],then:'finished',title:'Apple'}})
  const {s,life,run}=rig({brain:model.brain})
  s.settings.auto=false;s.people.Nia.away=true
  Object.assign(s.people.Leo,{x:-.8,z:-3.34,held:'pen'})
  const row=life.order('Leo',{text:'Draw an apple on the tablet.',steps:[
    {do:'start',activity:'draw',target:'tablet',idea:'an apple'}
  ],fin:true})
  await run(45)
  assert.equal(row.status,'done',row.result)
  assert.ok(s.album.some(p=>p.title==='Apple'&&p.lines[0]?.[7]?.place==='tablet'))
  assert.equal(s.gallery.length,0)
  assert.equal(s.showOnReplace,true)
})

test('FC-03 a question for a resident busy with owner work does not hold up the next question',async()=>{
  let finishFirst
  const model=mind({quick:{way:'think'},hear:()=>new Promise(resolve=>{finishFirst=resolve}),answer:{say:'Viewer answer.'}})
  const {s,life,run}=rig({brain:model.brain})
  s.settings.auto=false
  life.hear('Leo','Room','Say the first word.')
  for(let i=0;i<120&&!finishFirst;i++)await run(.05)
  assert.equal(typeof finishFirst,'function')
  const forLeo=life.request({kind:'ask',idea:'Leo, how is the room?',user:'Sam',who:'Leo'})
  const forNia=life.request({kind:'ask',idea:'Nia, how is the room?',user:'Kim',who:'Nia'})
  await run(10)
  assert.ok(s.requests.includes(forLeo),'the question for Leo still waits behind his owner order')
  assert.ok(!s.requests.includes(forNia),'the question for Nia was taken')
  assert.deepEqual(model.asked.filter(([kind])=>kind==='answer').map(([,c])=>c.question),['Nia, how is the room?'])
  finishFirst({kind:'talk',reply:'First.',finished:true})
})
