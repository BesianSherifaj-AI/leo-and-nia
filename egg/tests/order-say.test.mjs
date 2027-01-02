import test from 'node:test'
import assert from 'node:assert/strict'
import {rig,mind} from './life-rig.js'
import {deliveredOrder,otherOrderWord,remainingTrip,orderParts} from '../web/orderbook.js'

// The planner can return the exact word, leave the plan open, and repeat it
// on the next act. A second host request is still a separate delivery.
for(const [n,channel,instruction,word] of [
  ['Leo','Room','Say the word copper aloud.','Copper.'],
  ['Nia','Nia','Nia, please say “Étoile” ALOUD!','Étoile!'],
  ['Leo','Room','Say aloud.','Aloud.'],
]){
  test('One receipt per host request even when the planner leaves it open - '+instruction,async()=>{
    const say=()=>[{do:'say',text:word}]
    const model=mind({hear:()=>({kind:'order',steps:say(),finished:false,reply:''}),
      act:()=>({steps:say(),then:'finished'})})
    const {s,life,run,spoken}=rig({brain:model.brain})
    s.settings.auto=false;s.settings.manner='order'
    for(let count=1;count<=2;count++){
      life.hear(n,channel,instruction,n)
      await run(5)
      const rows=s.minds[n].tasks.filter(q=>q.instruction===instruction)
      assert.deepEqual(s.chat.filter(q=>q.from===n).map(q=>[q.channel,q.text]),Array(count).fill([channel,word]))
      assert.deepEqual(spoken.map(q=>[q.who,q.text]),channel==='Room'?Array(count).fill([n,word]):[])
      assert.equal(rows.length,count)
      for(const row of rows){
        assert.equal(row.status,'done')
        assert.equal(row.received,true)
        assert.equal(row.result,'said: “'+word+'”')
      }
      assert.equal(model.asked.filter(([kind])=>kind==='act').length,0)
    }
  })
}

test('An exact word requires the active task and a matching recent receipt on its own channel',()=>{
  const row={id:'j2',must:true,from:'You',status:'active',at:50,instruction:'Say the word walnut aloud.'}
  const task={kind:'task',row:'j2',voiced:true,voicedLast:'Walnut.'}
  const chat={from:'Leo',channel:'Room',text:'Walnut.',at:51}
  const delivered=(r={},a={},q={})=>deliveredOrder({chat:q?[{...chat,...q}]:[]},'Leo',{...row,...r},{...task,...a})
  assert.ok(delivered())
  assert.ok(delivered({secret:true},{},{channel:'Leo'}))
  for(const q of [null,{from:'Nia'},{channel:'Nia'},{channel:'Leo'},{at:45},{text:'Walnut!'}])
    assert.ok(!delivered({},{},q),JSON.stringify(q))
  for(const r of [{secret:true},{must:false},{status:'paused'},{from:'Viewer'},{goal:'more'},{fin:false}])
    assert.ok(!delivered(r),JSON.stringify(r))
  for(const a of [{row:'j1'},{voiced:false},{voicedLast:'Copper.'},{jobs:[{say:'more'}]},{job:{}},{under:{}}])
    assert.ok(!delivered({},a),JSON.stringify(a))
  for(const instruction of ['Say copper aloud.','Say walnut aloud twice.','Say walnut aloud and then sit.',
    'Say walnut pie aloud.','Say “walnut aloud”.','Do not say walnut aloud.','Say walnut aloud softly.'])
    assert.ok(!delivered({instruction}),instruction)
})

const say=text=>({do:'say',text})
const order=(life,n,text,steps,options={})=>life.order(n,{text,instruction:text,steps,fin:true,...options})
function room(answers={}){
  const model=mind(answers),room=rig({brain:model.brain})
  room.s.settings.auto=false;room.s.settings.manner='order'
  const lines=[]
  return {...room,model,lines,advance:seconds=>room.run(seconds,()=>{
    for(const q of room.s.chat.slice(lines.length))
      lines.push([q.from,q.channel,q.text,room.s.minds[q.from].tasks.find(t=>t.status==='active')?.id])
  })}
}

test('Queued words before and after a meal stay on their own orders, including a newer completed word',async()=>{
  const {s,life,advance,lines,model}=room()
  const old=order(life,'Leo','Say the word copper aloud.',[say('Copper.')])
  const meal=order(life,'Leo','Eat an orange.',[say('Copper.'),{do:'start',activity:'snack',target:'orange'},say('Walnut.')],{fin:false})
  const latest=order(life,'Leo','Say the word walnut aloud.',[say('Walnut.')])
  await advance(40)
  assert.deepEqual(lines,[['Leo','Room','Walnut.',latest.id],['Leo','Room','Copper.',old.id]])
  assert.deepEqual([old.status,meal.status,latest.status],['done','done','done'])
  assert.equal(meal.result,'ate the orange')
  assert.deepEqual(s.minds.Leo.practice.filter(q=>q.op==='eat'&&q.ok).map(q=>q.food),['orange'])
  assert.equal(model.asked.filter(([kind])=>kind==='act').length,0)
})

test('A complete exact-word plan cannot emit the other resident’s word or a paused order’s word',async()=>{
  const {s,life,advance,lines}=room({hear:()=>({kind:'order',task:'My plan',reply:'',finished:true,
    steps:[say('Velvet.'),say('Walnut.'),say('Lantern.'),say('Velvet!')]})})
  const peer=order(life,'Leo','Say walnut.',[say('Walnut.')])
  const old=order(life,'Nia','Say lantern.',[say('Lantern.')])
  life.hear('Nia','Room','Say the word velvet aloud.','Nia')
  await advance(10)
  const current=s.minds.Nia.tasks.find(t=>t.instruction==='Say the word velvet aloud.')
  assert.deepEqual(lines.filter(q=>q[0]==='Nia'),[['Nia','Room','Velvet.',current.id],['Nia','Room','Lantern.',old.id]])
  assert.deepEqual(lines.filter(q=>q[0]==='Leo'),[['Leo','Room','Walnut.',peer.id]])
  assert.equal(current.result,'said: “Velvet.”')
  assert.equal(current.status,'done')
})

test('A stray word never replaces a drawing or cancels its board trip, album copy and cleanup',async()=>{
  const {s,life,advance,lines,model}=room({
    act:()=>({steps:[{do:'stand'},{do:'go',to:'big board'},
      {do:'start',activity:'draw',target:'whiteboard',idea:'a small star'}],then:'keep going'}),
    stroke:()=>({place:'board',strokes:[{d:'polygon 5,8 22,50 4,10',color:'#000000'}],then:'finished'})
  })
  s.people.Leo.away=true
  const old=order(life,'Nia','Say the word lantern aloud.',[say('Lantern.')])
  const trip=order(life,'Nia','Walk to the big board.',[{do:'go',to:'big board'}])
  const drawing=order(life,'Nia','Draw a small star on the whiteboard.',[say('Lantern.')],{fin:false})
  await advance(100)
  const did=s.minds.Nia.practice.filter(q=>q.ok)
  assert.deepEqual(lines,[['Nia','Room','Lantern.',old.id]])
  assert.deepEqual([old.status,trip.status,drawing.status],['done','done','done'])
  assert.ok(did.some(q=>q.op==='draw'))
  assert.equal(s.album.length,1)
  assert.ok(s.lines.length)
  assert.deepEqual(s.album[0].lines,s.lines)
  assert.ok(did.findIndex(q=>q.op==='go')>=0)
  assert.ok(did.findIndex(q=>q.op==='go')<did.findIndex(q=>q.op==='draw'))
  assert.ok(did.findLastIndex(q=>q.op==='go')>did.findIndex(q=>q.op==='draw'))
  assert.equal(model.asked.filter(([kind])=>kind==='act').length,1)
  assert.equal(drawing.received,true)
})

test('A conflicting word alone cannot complete a different word request, retries stay bounded',async()=>{
  const {life,advance,lines,model}=room({act:()=>({steps:[say('Maple.')],then:'finished'})})
  const old=order(life,'Nia','Say maple.',[say('Maple.')])
  const current=order(life,'Nia','Say birch.',[say('Maple.')])
  await advance(15)
  assert.deepEqual(lines,[['Nia','Room','Maple.',old.id]])
  assert.equal(current.status,'failed')
  assert.equal(model.asked.filter(([kind])=>kind==='act').length,1)
})

test('An explicit compound instruction and an ordinary acknowledgement keep their own speech',async()=>{
  const {life,advance,lines}=room()
  const old=order(life,'Leo','Say ready.',[say('Ready.')])
  const meal=order(life,'Leo','Eat an orange and say ready.',[{do:'start',activity:'snack',target:'orange'},say('Ready.')])
  const trip=order(life,'Leo','Walk to the bench.',[say('Okay!'),{do:'go',to:'bench'}])
  await advance(65)
  assert.deepEqual(lines,[['Leo','Room','Okay!',trip.id],['Leo','Room','Ready.',meal.id],['Leo','Room','Ready.',old.id]])
})

for(const path of ['hear','act']){
  test('A matching word from a different order cannot leak through the '+path+' reply',async()=>{
    const {s,life,advance,lines,model,spoken}=room({
      hear:()=>path==='hear'?{kind:'order',reply:'Birch.',steps:[say('Maple.')],finished:true}:
        {kind:'order',steps:[{do:'turn',degrees:20}],finished:false},
      act:()=>({say:'Birch.',steps:[say('Maple.')],then:'finished'})
    })
    const old=order(life,'Leo','Say birch aloud.',[say('Birch.')])
    life.hear('Leo','Room','Say maple aloud.','Leo')
    await advance(12)
    const current=s.minds.Leo.tasks.find(t=>t.instruction==='Say maple aloud.')
    assert.deepEqual(lines,[['Leo','Room','Maple.',current.id],['Leo','Room','Birch.',old.id]])
    assert.deepEqual(spoken.map(q=>q.text),['Maple.','Birch.'])
    assert.equal(current.status,'done')
    assert.equal(model.asked.filter(([kind])=>kind==='act').length,path==='act'?1:0)
  })
}

test('Only plain commands can conflict with another live single-word order',()=>{
  const {s}=room(),m=s.minds.Leo
  const row={id:'j2',must:true,from:'You',status:'active',at:100}
  const other={id:'j1',must:true,from:'You',status:'paused',instruction:'Say the word blue aloud.'}
  m.tasks.push(other)
  const task={kind:'task',row:'j2'}
  const held=(instruction,extra={})=>otherOrderWord(s,'Leo',{...row,instruction,...extra},task,'Blue!')
  for(const instruction of ['Eat an orange.','Draw a small star on the board.','Walk to the bench.'])
    assert.ok(held(instruction),instruction)
  for(const instruction of ['Eat an orange saying my previous word first.',
    'Draw a star on the board but first name the color you chose.','Draw a blue circle on the board.',
    'Draw “a star” and choose a word.','Mention a color, then walk to the bench.',
    'Mange une pomme et dis ta couleur préférée.','Say the word blue aloud.','Say blue three times.'])
    assert.ok(!held(instruction),instruction)
  for(const extra of [{secret:true},{fin:false},{must:false},{from:'Viewer'},{status:'paused'}])
    assert.ok(!held('Eat an orange.',extra),JSON.stringify(extra))
  other.secret=true
  assert.ok(!held('Eat an orange.'))
  assert.ok(held('Eat an orange.',{secret:true}))
  other.secret=false;other.status='done';other.ended=90
  assert.ok(!held('Eat an orange.'))
})

const draw=()=>({do:'start',activity:'draw',target:'whiteboard',idea:'a small star',posture:'stand'})
const stroke=()=>({place:'board',strokes:[{d:'polygon 5,8 22,50 4,10',color:'#000000'}],then:'finished'})
const go=to=>({do:'go',to})

test('A visit to the bench and an older board visit cannot replay the pending drawing or its claimed result',async()=>{
  const {life,s,lines,advance,model}=room({
    hear:()=>({kind:'order',finished:false,steps:[say('Marble.'),{do:'stand'},{do:'walk',forward:3,right:1},
      say('Lantern.'),draw(),say('Copper.')]}),
    act:()=>({steps:[say('Marble.'),go('bench')],then:'keep going'}),stroke
  })
  const peer=order(life,'Leo','Say copper.',[say('Copper.')])
  await advance(5)
  s.people.Leo.away=true
  const first=order(life,'Nia','Say lantern.',[say('Lantern.')])
  const board=order(life,'Nia','Walk to the big board.',[go('big board'),say('At the board.'),draw(),say('There is a star.'),go('bench')],{fin:false})
  const art=order(life,'Nia','Draw a small star on the whiteboard.',[draw()],{fin:false})
  const paused=order(life,'Nia','Say marble.',[say('Marble.')])
  life.hear('Nia','Room','Walk to the bench.','Nia')
  await advance(130)
  const bench=s.minds.Nia.tasks.find(q=>q.instruction==='Walk to the bench.')
  const did=s.minds.Nia.practice.filter(q=>q.ok)
  assert.deepEqual(lines,[['Leo','Room','Copper.',peer.id],['Nia','Room','Marble.',paused.id],
    ['Nia','Room','At the board.',board.id],['Nia','Room','Lantern.',first.id]])
  for(const row of [bench,paused,art,board,first])assert.equal(row.status,'done',row.result)
  assert.equal(art.received,true)
  assert.equal(board.received,true)
  assert.equal(did.filter(q=>q.op==='draw').length,1)
  assert.equal(s.album.length,1)
  assert.ok(s.lines.length)
  assert.deepEqual(s.album[0].lines,s.lines)
  assert.equal(did.filter(q=>q.op==='go'&&q.to==='bench').length,1)
  assert.deepEqual(did.slice(0,3).map(q=>q.op),['walk','sidestep','go'])
  assert.equal(model.asked.filter(([kind])=>kind==='stroke').length,1)
})

test('An unrelated final destination cannot substitute another trip for a counted lap',async()=>{
  const {life,s,advance,model}=room({act:()=>({steps:[{do:'circle',around:'table',times:1}],then:'finished'})})
  s.people.Nia.away=true
  const bench=order(life,'Leo','Walk to the bench.',[go('bench')])
  const circle=order(life,'Leo','Walk around the table once.',[go('bench')])
  await advance(55)
  const did=s.minds.Leo.practice.filter(q=>q.ok)
  assert.deepEqual(did.filter(q=>q.op==='go'||q.op==='circle').map(q=>q.op),['circle','go'])
  assert.equal(model.asked.filter(([kind])=>kind==='act').length,1)
  assert.equal(circle.status,'done')
  assert.equal(bench.status,'done')
})

test('A repeated unrelated activity pauses an open trip then exhausts retries without making up an arrival',async()=>{
  const {s,life,advance,model}=room({act:()=>({steps:[draw()],then:'keep going'}),stroke})
  s.people.Leo.away=true
  const art=order(life,'Nia','Draw a star.',[draw()])
  const trip=order(life,'Nia','Walk to the bench.',[draw()],{fin:false})
  await advance(5)
  assert.equal(trip.status,'paused')
  assert.equal(trip.manual,true)
  assert.equal(life.blockedText(trip),'paused: blocked: Steps for another request were skipped.')
  assert.ok(s.minds.Nia.tasks.includes(trip))
  assert.equal(model.asked.filter(([kind])=>kind==='act').length,1)
  assert.ok(trip.planRetryAt>s.time)
  await advance(50)
  assert.equal(trip.status,'failed')
  assert.equal(trip.result,'Steps for another request were skipped.')
  assert.equal(trip.planRetries,2)
  assert.equal(trip.planRetryAt,undefined)
  assert.equal(model.asked.filter(([kind])=>kind==='act').length,3)
  assert.equal(art.status,'done')
  assert.equal(s.minds.Nia.practice.filter(q=>q.ok&&q.op==='draw').length,1)
  assert.ok(!s.minds.Nia.practice.some(q=>q.op==='go'&&q.to==='bench'))
})

test('A trip keeps an independently chosen destination and respects request boundaries',()=>{
  const {s}=room(),m=s.minds.Nia,visit='Walk to the big board.',endpoint=go('board')
  const other={id:'j1',from:'You',must:true,status:'paused',manual:true,text:'Draw a sun on the floor.'}
  m.tasks.push(other)
  const jobs=[draw(),say('Done.'),endpoint]
  const keep=(text=visit,extra={},task={})=>remainingTrip(s,'Nia',{
    id:'j2',from:'You',must:true,status:'active',at:50,instruction:text,parts:orderParts(s,'Nia',text).parts,...extra
  },{kind:'task',row:'j2',jobs,fin:true,...task})
  assert.deepEqual(keep(),[endpoint])
  assert.equal(keep()[0],endpoint)
  assert.equal(jobs.length,3)
  for(const text of ['Walk to the big board then draw a star.','Walk to the big board if you want.',
    'Walk to the big board and then to the bench.','Draw a star on the big board.'])
    assert.equal(keep(text),undefined,text)
  for(const extra of [{from:'Viewer'},{secret:true},{must:false},{goal:{}},{fin:false},{status:'paused'},{check:visit}])
    assert.equal(keep(visit,extra),undefined)
  for(const task of [{row:'j1'},{under:{}},{kind:'draw'}])assert.equal(keep(visit,{},task),undefined)
  other.status='done';other.ended=40
  assert.equal(keep(),undefined)
  other.ended=60
  assert.deepEqual(keep(),[endpoint])
  other.text='Go to the bench.'
  const via=jobs=>keep(visit,{},{jobs})
  assert.deepEqual(via([go('bench')]),[])
  assert.equal(via([go('bench'),endpoint]),undefined)
  assert.equal(via([endpoint]),undefined)
  assert.equal(keep(visit,{},{jobs:[go('bench')],fin:false}),undefined)
  assert.equal(keep('Walk around the bench once.',{},{jobs:[go('bench')]}),undefined)
})

test('Standing near the destination does not deliver a trip whose only step was rejected',async()=>{
  const {life,s,advance,model}=room({act:()=>({steps:[go('bench')],then:'finished'})})
  s.people.Leo.away=true
  Object.assign(s.people.Nia,{x:-1.4,z:-1.5})
  const table=order(life,'Nia','Go to the table.',[go('table')])
  const bench=order(life,'Nia','Walk to the bench.',[go('table')])
  await advance(20)
  assert.equal(bench.status,'done')
  assert.equal(table.status,'done')
  assert.deepEqual(s.minds.Nia.practice.filter(q=>q.ok&&q.op==='go').map(q=>q.to),['bench','table'])
  assert.equal(model.asked.filter(([kind])=>kind==='act').length,1)
})
