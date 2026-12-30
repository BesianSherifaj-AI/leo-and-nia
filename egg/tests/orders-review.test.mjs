// These are the cases an independent review found.
// The world and the life loop are real. The model side is a stand-in with the two rules of
// the real one: two answers at a time, and a picture two seconds old is refused.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade,housing} from '../web/engine.js'
import {god} from '../web/god.js'
import {createLife} from '../web/life.js'
import {addResident,removeResident} from '../web/cast.js'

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


const no={after:2,value:{kind:'cannot',reason:'Not possible here.'}}
const st=(r,n)=>list(r,n).map(q=>[q.text,q.status,q.state||'',q.result||q.why||'',q.word?'word':''].join('|'))

test('B1 one order to both at once is heard once by each',async()=>{
  const r=room(k=>k==='hear'?no:null,{auto:false})
  for(const n of ['Leo','Nia'])r.life.hear(n,'Room','Jump','everyone')
  await r.run(30)
  assert.deepEqual(r.heard().map(q=>q.name).sort(),['Leo','Nia'])
})
test('B2 twenty queued, then Stop: nothing comes back',async()=>{
  const r=room(k=>k==='hear'?{after:3,value:{kind:'order',task:'t',steps:[{do:'turn',degrees:20}],finished:true}}:null,{auto:false})
  for(let i=0;i<20;i++)r.life.hear('Leo','Room','Order '+i)
  await r.run(8);r.life.stop('Leo')
  const c=r.asked.length;await r.run(120)
  assert.equal(r.asked.length,c);assert.ok(list(r,'Leo').every(q=>!['waiting','paused','active'].includes(q.status)),st(r,'Leo').join('\n'))
})
test('B3 the same order twice is heard twice, no more',async()=>{
  const r=room(k=>k==='hear'?no:null,{auto:false})
  r.life.hear('Leo','Room','Jump');r.life.hear('Leo','Room','Jump');await r.run(30)
  assert.equal(r.heard().length,2)
})
test('B4 target vanished while the order runs: no crash, an end',async()=>{
  const r=room(k=>k==='hear'?plan([{do:'wait',seconds:2}],{finished:true}):k==='act'?{after:1,value:{steps:[],then:'finished'}}:null,{auto:false,third:'Mira'})
  r.life.hear('Leo','Room','Go to Mira.')
  await r.run(4);r.life.cancel('Mira');removeResident(r.s,'Mira',housing(r.s));r.life.forget('Mira')
  await r.run(60)
  assert.ok(['done','failed'].includes(r.s.minds.Leo.tasks[0].status),st(r,'Leo').join())
})
test('B5 clear of the list also clears waiting orders',async()=>{
  const r=room(k=>k==='hear'?{...no,after:5}:null,{auto:false})
  for(const t of ['A','B','C'])r.life.hear('Leo','Room',t)
  await r.run(1);r.life.task('Leo','clear');await r.run(40)
  assert.deepEqual(r.heard().map(q=>q.text),['A'])
})
test('B6 the mind says later to one order: a newer order is still heard soon',async()=>{
  const r=room((k,c)=>k==='hear'?c.text==='Old'?{after:2,value:{mode:'later',seconds:600}}:no:null,{auto:false})
  r.life.hear('Leo','Room','Old');await r.run(5)
  r.life.hear('Leo','Room','New');await r.run(60)
  assert.ok(r.heard().some(q=>q.text==='New'),st(r,'Leo').join('\n'))
})
test('B7 real server words for an answer refused twice (No decision was applied.) end after some tries',async t=>{
  const r=room((k,c)=>k==='hear'?c.text==='Old'?{after:3,error:'No decision was applied.'}:no:null,{auto:false})
  r.life.hear('Leo','Room','Old');await r.run(300)
  t.diagnostic(r.heard().length+' tries in 300 s; '+st(r,'Leo'))
  assert.equal((r.s.minds.Leo.orders||[]).length,0,'still circling')
})
test('B8 same words: a newer order gets through',async t=>{
  const r=room((k,c)=>k==='hear'?c.text==='Old'?{after:3,error:'No decision was applied.'}:no:null,{auto:false})
  r.life.hear('Leo','Room','Old');await r.run(5);r.life.hear('Leo','Room','New');await r.run(180)
  t.diagnostic(st(r,'Leo').join(' // '))
  assert.ok(r.heard().some(q=>q.text==='New'))
})
test('B9 act answers refused for ever: the order ends as not done or paused',async t=>{
  const r=room(k=>k==='hear'?plan([{do:'turn',degrees:20}]):{after:3,error:'No decision was applied.'},{auto:false})
  r.life.hear('Leo','Room','Surprise me');await r.run(300)
  t.diagnostic(r.asked.filter(q=>q.kind==='act').length+' act tries; '+st(r,'Leo'))
  assert.notEqual(r.s.minds.Leo.tasks[0].status,'active')
})
test('B10 work on the first order goes on while a second one waits for its next try',async t=>{
  let n=0
  const r=room((k,c)=>k==='hear'?c.text==='First'?plan([{do:'turn',degrees:20}]):{after:1,error:'The model took too long.'}:{after:1,value:{steps:[{do:'turn',degrees:20}],then:'keep going'}},{auto:false})
  r.life.hear('Leo','Room','First');await r.run(12)
  const before=r.asked.filter(q=>q.kind==='act').length
  r.life.hear('Leo','Room','Second');await r.run(60)
  const after=r.asked.filter(q=>q.kind==='act').length
  t.diagnostic('act turns before '+before+', in the 60 s after '+(after-before)+', tries of second '+r.heard().filter(q=>q.text==='Second').length)
  assert.ok(after-before>5)
})
test('B11 reload with one asked, one pending receipt and two waiting: each once',async()=>{
  const r=room((k,c)=>k==='hear'?c.text==='P'?{after:1,value:{kind:'talk',reply:'Well.'}}:{after:6,value:no.value}:null,{auto:false})
  r.life.hear('Leo','Room','P');r.life.hear('Leo','Room','Q');r.life.hear('Leo','Room','R')
  await r.run(1.4)
  const w=upgrade(JSON.parse(JSON.stringify(r.s)))
  const a=room(()=>no,{world:w,auto:false});await a.run(40)
  assert.deepEqual(a.heard().map(q=>q.text),['P','Q','R']);assert.equal(a.s.minds.Leo.orders.length,0)
})
test('B12 order parts are explicit for reviewer wording',async()=>{
  const {orderParts}=await import('../web/orderbook.js'),s=createWorld()
  const cases=[
    ['Come here Leo',[{kind:'come'}]],['Both of you come here',[{kind:'come'}]],['You must come here',[{kind:'come'}]],
    ['Can you come here?',[{kind:'come'}]],['Could you come here please?',[{kind:'come'}]],['Will you please come here?',[{kind:'come'}]],['Would you come here?',[{kind:'come'}]],
    ['I want you to come here',[{kind:'come'}]],['I need you to come here',[{kind:'come'}]],['I would like you to come here',[{kind:'come'}]],["I'd like you to come here",[{kind:'come'}]],
    ['You have to come here',[{kind:'come'}]],['You need to come here',[{kind:'come'}]],['You should come here',[{kind:'come'}]],['You will come here',[{kind:'come'}]],
    ['Come here quickly',[{kind:'come'}]],['Come here quick',[{kind:'come'}]],['Come here fast',[{kind:'come'}]],['Come here at once',[{kind:'come'}]],['Come here immediately',[{kind:'come'}]],['Come here right away',[{kind:'come'}]],['Come here again',[{kind:'come'}]],['Come here slowly',[{kind:'come'}]],['Come here, you two',[{kind:'come'}]],['Come here guys',[{kind:'come'}]],
    ['come right here',[{kind:'come'}]],['come back here',[{kind:'come'}]],['get over here',[{kind:'come'}]],['come here to your host',[{kind:'come'}]],['come closer to me',[{kind:'come'}]],['come close',[{kind:'come'}]],['come close to me',[{kind:'come'}]],['come to your host',[{kind:'come'}]],
    ['Wake up now.',[{kind:'wake'}]],['take a seat',[{kind:'sit'}]],['have a seat',[{kind:'sit'}]],['go sleep',[{kind:'sleep'}]],['go take a nap',[{kind:'sleep'}]],
    ['Can you draw?',[]],['Leo, please can you come here?',[{kind:'come'}]],['I’d like you to come here',[{kind:'come'}]],['Can you come here? I want to show you something.',[{kind:'come'}]],['What are you doing? Come here.',[{kind:'come'}]],['Could you not come here?',[]],['Do you want to come here?',[]],['follow Nia',[{kind:'follow',who:'Nia'}]],['go to Nia',[{kind:'go',place:'nia'}]],
    ['Draw something simple on the tablet at the computer desk.',[{kind:'draw',on:'tablet'}]],['Draw a cat sitting on the table',[{kind:'draw',vague:true}]],['Draw a man standing on the floor on the whiteboard',[{kind:'draw',on:'whiteboard'}]],['Draw something on the floor.',[{kind:'draw',on:'floor'}]],['Draw a cat',[{kind:'draw'}]]
  ]
  for(const [sentence,expected] of cases)assert.deepEqual(orderParts(s,'Leo',sentence).parts,expected,sentence)
  assert.equal(orderParts(s,'Leo','Can you draw?').rest,true)
  assert.equal(orderParts(s,'Leo','Do you want to come here?').rest,true)
})
test('B13 a drawing about a thing on the table, drawn on the whiteboard, is not called missed',async()=>{
  const {judge}=await import('../web/orderbook.js');const s=createWorld()
  const j=judge(s,'Leo',{text:'Draw a cat sitting on the table',saw:{did:[{op:'draw',target:'board',ok:true}]}})
  assert.equal(j.miss,false,j.why)
})
test('B14 both forms of come are checked against what happened',async()=>{
  const {judge}=await import('../web/orderbook.js');const s=createWorld()
  for(const text of ['Come here','Can you come here?']){
    const done=judge(s,'Leo',{text,saw:{near:1.5,did:[{op:'follow',to:'Nia',ok:true}]}})
    assert.equal(done.sure,true,text)
    const miss=judge(s,'Leo',{text,saw:{near:7,did:[{op:'follow',to:'Nia',ok:true}]}})
    assert.equal(miss.miss,true,text);assert.match(miss.why,/followed Nia instead/)
  }
})
test('B15 private order: nothing for the world, for the open window or the other mind',async()=>{
  const r=room((k,c)=>k==='hear'?{after:2,error:'The model took too long.'}:null,{auto:false})
  r.s.settings.speech=true
  r.life.hear('Leo','Leo','Whisper zebra');await r.run(3);r.life.hear('Nia','Room','Hello');await r.run(20)
  assert.ok(!JSON.stringify([r.s.events,r.s.chat.filter(q=>q.channel==='Room'),r.s.minds.Nia,r.asked.filter(q=>q.name==='Nia').map(q=>q.c),r.life.label('Leo'),r.s.minds.Leo.error]).includes('zebra'))
  r.life.stop('Leo');assert.ok(r.s.minds.Leo.tasks.every(q=>q.secret))
})
test('B16 ask manner: a question while an order waits, both answered, order first',async()=>{
  const r=room(k=>k==='hear'?no:null,{auto:false})
  r.life.hear('Leo','Room','O1');r.s.settings.manner='ask';r.life.hear('Leo','Room','Q1');r.s.settings.manner='order';r.life.hear('Leo','Room','O2');await r.run(30)
  assert.deepEqual(r.heard().map(q=>q.text),['O1','O2','Q1'])
})
test('B17 an answer called unclear by the server is not the end of an order',async()=>{
  let k=0
  const r=room(q=>q==='hear'?++k===1?{after:1,value:{mode:'pass',problem:'That answer was unclear. Nothing was done.'}}:no:null,{auto:false})
  r.life.hear('Leo','Room','Do it');await r.run(30)
  assert.ok(r.heard().length>=2,st(r,'Leo').join())
})
test('B18 order to a sleeper is heard',async()=>{
  const r=room(k=>k==='hear'?no:null,{auto:false});r.s.people.Leo.asleep=true
  r.life.hear('Leo','Room','Wake up');await r.run(20);assert.equal(r.heard().length,1)
})
test('B19 a private order missed: what Nia and the world get',async()=>{
  const r=room((k,c)=>k==='hear'?plan([{do:'sit'}],{finished:true}):k==='act'?{after:1,value:{steps:[],then:'finished'}}:null,{auto:false})
  r.life.hear('Leo','Leo','Eat the orange.');await r.run(60)
  assert.equal(r.s.minds.Leo.tasks[0].status,'failed')
  assert.ok(!/orange|did not eat/.test(JSON.stringify([r.s.events,r.s.chat.filter(q=>q.channel==='Room'),r.s.minds.Nia,r.s.minds.Leo.lastFail||'',r.s.minds.Leo.error||''])))
})
test('B20 the retry survives a save: not told a second time',async()=>{
  const ans=k=>k==='hear'?plan(follow2,{finished:false}):{after:2,value:{steps:follow2,then:'finished'}}
  const follow2=[{do:'follow',who:'Nia',seconds:2}]
  const r=room(ans,{auto:false});Object.assign(r.s.people.You,{x:0,z:5.6,away:false})
  r.life.hear('Leo','Room','Come here');assert.ok(await r.run(60,()=>r.s.minds.Leo.tasks[0]?.again))
  const a=room(ans,{world:upgrade(JSON.parse(JSON.stringify(r.s))),auto:false});await a.run(60)
  assert.equal(a.s.minds.Leo.tasks[0].status,'failed');assert.ok(a.asked.length<=2,'asked '+a.asked.length)
})

test('C2a drawing on the tablet does not satisfy an order for the whiteboard',async()=>{
  const r=room(k=>k==='hear'?plan([{do:'start',activity:'draw'}],{finished:true}):k==='stroke'?{after:1,value:{place:'tablet',strokes:[{d:'rect 15 15 120 70',fill:'#ff0000',color:'#000000'}],then:'finished'}}:k==='act'?{after:1,value:{steps:[],then:'finished'}}:null,{auto:false})
  r.life.hear('Nia','Room','Draw something on the whiteboard.')
  await r.run(160,()=>['failed','done','paused'].includes(r.s.minds.Nia.tasks[0]?.status))
  assert.equal(r.s.minds.Nia.tasks[0].status,'failed')
  assert.match(r.s.minds.Nia.tasks[0].result,/tablet/)
})
test('C2b a late old answer waits behind the newer order',async()=>{
  let old=0,newActs=0
  const r=room((k,c)=>k==='hear'?c.text==='Old'?(++old<3?{after:3,error:'The model took too long.'}:plan([{do:'turn',degrees:20}])):plan([{do:'turn',degrees:20}]):k==='act'?(c.instruction==='New'&&++newActs<8?{after:1,value:{steps:[{do:'turn',degrees:20}],then:'keep going'}}:{after:1,value:{steps:[],then:'finished'}}):null,{auto:false})
  r.life.hear('Leo','Room','Old');await r.run(7);r.life.hear('Leo','Room','New');await r.run(18)
  const queued=r.s.minds.Leo.tasks.find(q=>q.given===1)
  assert.equal(queued?.status,'waiting',JSON.stringify(r.s.minds.Leo.tasks.map(q=>({status:q.status,given:q.given,text:q.text}))))
  assert.ok(r.s.minds.Leo.tasks.some(q=>q.status==='active'&&q.given>1))
  await r.run(75)
  assert.equal(r.s.minds.Leo.tasks.find(q=>q.given===1)?.status,'done')
})
test('C2c unusable decisions stop after six asks, including private orders',async()=>{
  for(const channel of ['Room','Leo']){
    const r=room(k=>k==='hear'?{after:1,error:'No decision was applied.'}:null,{auto:false})
    r.life.hear('Leo',channel,'Unusable request')
    await r.run(240,()=>r.s.minds.Leo.tasks.some(q=>q.status==='paused'))
    const row=r.s.minds.Leo.tasks.find(q=>q.status==='paused')
    assert.equal(r.heard('Leo').length,6)
    assert.match(row.result,/the model gave no usable answer/)
    if(channel==='Leo')assert.ok(!JSON.stringify([r.s.events,r.s.chat.filter(q=>q.channel==='Room'),r.s.minds.Leo.error]).includes('Unusable request'))
  }
})
test('C2d a parked later order leaves free thoughts available',async()=>{
  const r=room((k,c)=>k==='hear'?c.text==='Parked'?{after:1,value:{mode:'later',seconds:600}}:plan([{do:'turn',degrees:20}]):k==='choose'?{after:1,value:{kind:'order',task:'free thought',steps:[{do:'turn',degrees:20}],finished:false}}:{after:1,value:{steps:[{do:'turn',degrees:20}],then:'keep going'}},{auto:true})
  r.s.settings.initiative=true;r.s.minds.Leo.initiative=true
  r.life.hear('Leo','Room','Parked');await r.run(3)
  assert.match(r.life.orderList('Leo').find(q=>q.text==='Parked')?.result||'',/come back to it later/)
  r.life.hear('Leo','Room','Next');await r.run(10)
  assert.ok(r.s.minds.Leo.tasks.some(q=>q.status==='active'&&q.text==='the order'),st(r,'Leo').join('\n'))
  assert.ok(r.asked.some(q=>q.kind==='choose'))
})
test('C2e a thread without an item becomes a must order',async()=>{
  const r=room(k=>k==='hear'?plan([{do:'turn',degrees:20}]):{after:1,value:{steps:[{do:'turn',degrees:20}],then:'finished'}},{auto:false})
  r.life.hear('Leo','Room','Thread order',undefined,{must:true,data:{wish:'Thread order'}})
  await r.run(40)
  assert.equal(r.heard()[0]?.c.must,true)
  assert.ok(r.s.minds.Leo.tasks.some(q=>q.must))
})
test('C2f order work continues while the next order waits, then its retry precedes free thought',async()=>{
  const r=room((k,c)=>k==='hear'?c.text==='First'?plan([{do:'turn',degrees:20}]):{after:1,error:'The model took too long.'}:k==='choose'?{after:1,value:{kind:'order',task:'free thought'}}:{after:1,value:{steps:[{do:'turn',degrees:20}],then:'keep going'}},{auto:true})
  r.life.hear('Leo','Room','First');await r.run(8);r.life.hear('Leo','Room','Second');await r.run(45)
  const second=r.heard().filter(q=>q.text==='Second')
  assert.ok(r.asked.filter(q=>q.kind==='act').length>10)
  assert.ok(second.length>=2)
  assert.ok(!r.asked.some(q=>q.kind==='choose'&&q.at>second.at(-1).at))
})

for(const [place,said] of [['board','whiteboard'],['tablet','tablet'],['floor','floor'],['table','table'],['easel','easel']])
  test('B21 drawing on the '+said+(place==='floor'?' stays paused after three contact failures':' ends as done'),async t=>{
    const r=room(k=>k==='hear'?plan([{do:'start',activity:'draw'}],{finished:true}):k==='stroke'?{after:1,value:{place,strokes:[{d:'rect 15 15 120 70',fill:'#ff0000',color:'#000000'}],then:'finished'}}:k==='act'?{after:1,value:{steps:[],then:'finished'}}:null,{auto:false})
    r.s.people.Leo.away=true
    r.life.hear('Nia','Room','Draw something simple on the '+said+'.')
    const rows=new Set()
    await r.run(240,()=>{for(const l of r.s.lines)if(l[7])rows.add(l[7].place);return ['done','paused','failed','stopped'].includes(r.s.minds.Nia.tasks[0]?.status)})
    const row=r.s.minds.Nia.tasks[0]
    t.diagnostic('ink really lies on: '+[...rows]+' | list: '+st(r,'Nia'))
    assert.ok(rows.has(place),'drawn where asked')
    if(place==='floor'){
      assert.equal(row.status,'paused');assert.equal(row.block.tries,3);assert.match(row.block.reason,/short of this drawing point/)
    }else assert.equal(row.status,'done')
  })

for(const recover of [false,true])test(recover?'floor drawing completes after Play and a reachable stroke':'floor drawing completes with a reachable stroke',async()=>{
  const draw={do:'start',activity:'draw'}
  let blocked=recover
  const r=room((k,c)=>k==='hear'?plan([draw],{finished:true}):k==='stroke'?{after:1,value:{place:'floor',
    strokes:[{d:blocked?'rect 15 15 120 70':'line 72 87 78 87',...(blocked?{fill:'#ff0000'}:{}),color:'#000000'}],then:'finished'}}:
    k==='step'?{after:1,value:{next:c.options[0]}}:
    k==='act'?{after:1,value:{steps:[draw],then:'finished'}}:null,{auto:false})
  r.s.people.Leo.away=true
  r.life.hear('Nia','Room','Draw something on the floor.')
  const m=r.s.minds.Nia
  let reached=false
  const floor=()=>[...r.s.lines,...r.s.gallery.flatMap(g=>g.lines||[])].some(l=>l[7]?.place==='floor')
  const settled=()=>{reached||=floor();return ['paused','done'].includes(m.tasks[0]?.status)}
  await r.run(240,settled)
  const row=r.s.minds.Nia.tasks[0]
  if(recover){
    assert.equal(row.status,'paused')
    assert.equal(row.block.tries,3)
    const resumed=r.s.time
    reached=false
    blocked=false
    r.life.task('Nia','now',row.id,row.given)
    await r.run(240,settled)
    assert.ok(m.practice.some(q=>q.at>resumed&&q.op==='draw'&&q.ok),'a fresh floor stroke reached the surface after Play')
  }
  assert.ok(reached)
  assert.equal(row.status,'done',st(r,'Nia').join('/'))
})
// The desk, eating and the piano need work turns this stand-in cannot answer, so they are not here.
for(const [text,steps] of [['Walk to the bench.',[{do:'go',to:'bench'}]],['Go to the garden.',[{do:'go',to:'garden'}]],['Go to the piano.',[{do:'go',to:'piano'}]],['Go to Leo.',[{do:'go',to:'Leo'}]],['Go to the table.',[{do:'go',to:'table'}]],['Go to the pond.',[{do:'go',to:'pond'}]],
  ['Come here to me.',[{do:'go',to:'You'}]],['Come here.',[{do:'follow',who:'You',seconds:3}]],['Sit down on the bench.',[{do:'sit'}]],
  ['Follow me.',[{do:'follow',who:'You',seconds:3}]],['Take a nap.',[{do:'start',activity:'nap'}]]])
  test('B22 obeyed for real: '+text+' '+JSON.stringify(steps),async t=>{
    const r=room(k=>k==='hear'?plan(steps,{finished:true}):k==='act'?{after:1,value:{steps:[],then:'finished'}}:k==='phrase'?{after:1,value:{notes:'C4 1 D4 1',bpm:120,then:'finished'}}:null,{auto:false})
    Object.assign(r.s.people.You,{x:0,z:5.6,away:false})
    r.life.hear('Nia','Room',text)
    await r.run(150,()=>['done','failed','stopped','paused'].includes(r.s.minds.Nia.tasks[0]?.status))
    const p=r.s.people.Nia,q=r.s.minds.Nia.tasks[0]
    t.diagnostic('RESULT '+text+' | '+st(r,'Nia')+' | told '+!!q?.again+' | at '+p.x.toFixed(1)+','+p.z.toFixed(1)+' seat '+p.seated+' | did '+r.s.minds.Nia.practice.map(a=>a.op+(a.ok?'':'!')+':'+a.target).join(' ').slice(0,200))
    assert.equal(q.status,'done')
  })
test('a failed stroke never borrows the ink of an earlier drawing',async()=>{
  const {witness,judge}=await import('../web/orderbook.js'),s=createWorld(),m=s.minds.Leo
  s.lines=[[0,0,1,1,'#000000',.01,0,{place:'tablet',shape:'x'}]]
  const row={instruction:'Draw something on the tablet.',parts:[{kind:'draw',on:'tablet'}]}
  m.results=0;m.practice=[];witness(s,'Leo',row)
  m.results=1;m.practice=[{op:'draw',target:'board',ok:false,result:'No route'}];witness(s,'Leo',row)
  assert.equal(judge(s,'Leo',row).miss,true)
})
test('an order parked by the mind comes at once when the host presses now, and a button order is newer than a late one',async()=>{
  let k=0
  const r=room((q,c)=>q==='hear'?++k===1?{after:1,value:{mode:'later',seconds:600}}:plan([{do:'turn',degrees:20}],{finished:true}):null,{auto:false})
  r.life.hear('Leo','Room','Parked');await r.run(5)
  assert.equal(r.heard().length,1)
  r.life.task('Leo','now',r.life.orderList('Leo')[0].id);await r.run(3)
  assert.equal(r.heard().length,2)
  const b=room((q,c)=>q==='hear'?c.text==='Late'&&b.now()<10?{after:2,error:'The model took too long.'}:plan([{do:'turn',degrees:20}]):{after:1,value:{steps:[{do:'wait',seconds:2}],then:'keep going'}},{auto:false})
  b.life.hear('Leo','Room','Late');await b.run(3)
  b.life.order('Leo',{text:'Button',steps:[{do:'wait',seconds:30}]});await b.run(20)
  assert.equal(b.s.minds.Leo.tasks.find(q=>q.text==='Button').status,'active')
  assert.equal(b.s.minds.Leo.tasks.find(q=>q.instruction==='Late').status,'waiting')
})

test('a mind-only stop cannot discard the host queue, and a repeated non-answer stays visible',async()=>{
  const r=room(k=>k==='hear'?{after:1,value:{kind:'stop'}}:null,{auto:false})
  const active=r.life.order('Leo',{text:'Say lantern',steps:[{do:'wait',seconds:30}]})
  const queued=r.life.order('Leo',{text:'Say copper',when:'after',steps:[{do:'wait',seconds:30}]})
  r.life.hear('Leo','Leo','Draw a small star.')
  await r.run(4)
  const retry=list(r,'Leo').find(q=>q.text==='Draw a small star.')
  assert.ok(['active','paused','waiting'].includes(active.status),st(r,'Leo').join('/'))
  assert.ok(['active','paused','waiting'].includes(queued.status))
  assert.equal(r.heard().length,2)
  assert.equal(retry?.status,'paused')
  assert.ok(retry.secret&&retry.manual&&retry.result)
  r.life.stop('Leo')
  assert.ok(list(r,'Leo').every(q=>q.status==='stopped'))
})

test('host stop takes effect before the answer and cannot reach a newer order',async()=>{
  const r=room(k=>k==='hear'?{after:2,value:{kind:'stop'}}:null,{auto:false})
  const old=r.life.order('Leo',{text:'Say lantern',steps:[{do:'wait',seconds:30}]})
  r.life.hear('Leo','Room','Leo, please stop!')
  assert.equal(old.status,'stopped')
  const after=r.life.order('Leo',{text:'Say copper',steps:[{do:'wait',seconds:30}]})
  await r.run(6)
  assert.equal(after.status,'active')
})

test('one complete drawing closes a single drawing request even without a final parent decision',async()=>{
  const draw={do:'start',activity:'draw'}
  const r=room(k=>k==='hear'?plan([draw]):k==='stroke'?{after:1,value:{place:'board',strokes:[{d:'polygon 5,8 22,50 4,10',color:'#000000'}],then:'finished'}}:k==='act'?{after:1,value:{steps:[draw],then:'keep going'}}:null,{auto:false})
  r.s.people.Leo.away=true
  r.life.hear('Nia','Room','Draw a small star.')
  await r.run(220,()=>r.s.minds.Nia.tasks[0]?.status==='done'||r.asked.some(q=>q.kind==='act'))
  assert.equal(r.s.gallery.length,1)
  assert.equal(r.s.minds.Nia.tasks[0].status,'done',st(r,'Nia').join('/'))
  assert.equal(r.asked.filter(q=>q.kind==='act').length,0)
})

test('an assembled workshop lamp is evidence only for a single fabrication order',async()=>{
  const sheet='new assembly Glow hand; add f frame; add b battery on f top -.04 0; add k button on f top .04 -.04; add l lamp on f top .04 .04; wire k.out l.in; power b k l; test; save; build'
  for(const [text,done] of [['Build a lamp.',true],['Make Glow.',true],['Build a lamp and test it.',false],['Build a motor.',false]]){
    const r=room(k=>k==='code'?{after:1,value:{do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text:sheet}]}}}:null,{auto:false})
    const row=r.life.order('Leo',{text,steps:[{do:'start',activity:'computer'}]})
    await r.run(240,()=>row.status==='done'||r.asked.filter(q=>q.kind==='code').length>1)
    assert.equal(r.s.things.length,1,JSON.stringify(r.s.minds.Leo.doing?.log?.slice(-2)))
    assert.ok(r.s.minds.Leo.practice.some(q=>q.op==='make'&&q.ok))
    assert.equal(row.status,done?'done':'active',text)
    assert.equal(r.asked.filter(q=>q.kind==='code').length,done?1:2)
  }
})

test('saying the requested word once needs no repeat, a different word does',async()=>{
  for(const [word,done] of [['Velvet.',true],['Maybe.',false]]){
    const r=room(k=>k==='hear'?plan([{do:'say',text:word}]):null,{auto:false})
    r.life.hear('Leo','Room','Say velvet.')
    await r.run(15,()=>r.s.minds.Leo.tasks[0]?.status==='done'||r.asked.some(q=>q.kind==='act'))
    assert.ok(r.s.chat.some(q=>q.from==='Leo'&&q.text===word))
    assert.equal(r.s.minds.Leo.tasks[0].status,done?'done':'active')
  }
})

for(const text of ['Please stop.', 'Please quit walking.', 'Nia, please stop!'])test('private '+text,async()=>{
  const r=room(k=>k==='hear'?{after:.1,value:{kind:'stop'}}:null,{auto:false})
  const old=r.life.order('Nia',{text:'Walk to the garden',steps:[{do:'wait',seconds:30}]})
  const other=r.life.order('Leo',{text:'Keep walking',steps:[{do:'wait',seconds:30}]})
  god(r.s,r.life).chat('Nia',text,'Nia',true)
  await r.run(2)
  assert.equal(old.status,'stopped',st(r,'Nia').join(' '))
  assert.equal(other.status,'active')
  assert(!r.s.chat.some(x=>x.channel==='Room'&&x.text===text))
})
test('bare private Stop should never become a new model action',async()=>{
  const r=room(k=>k==='hear'?plan([{do:'turn',degrees:55}],{finished:true}):null,{auto:false})
  const old=r.life.order('Nia',{text:'Go to garden',steps:[{do:'wait',seconds:30}]})
  r.life.hear('Nia','Nia','Please stop.')
  await r.run(5)
  assert.equal(old.status,'stopped')
  assert.equal(r.heard('Nia').length,0)
  assert.equal(list(r,'Nia').filter(x=>x.instruction==='Please stop.').length,0,st(r,'Nia').join(' '))
})
for(const text of ['Draw a small star three times.','Draw a lamp and say yellow.','Draw a small star 3 times.','Draw a small star on the tablet.'])test('false drawing finish '+text,async()=>{
  const draw={do:'start',activity:'draw'}
  const r=room(k=>k==='hear'?plan([draw]):k==='stroke'?{after:1,value:{place:'board',strokes:[{d:'polygon 5,8 22,50 4,10',color:'#000000'}],then:'finished'}}:k==='act'?{after:1,value:{steps:[draw],then:'keep going'}}:null,{auto:false})
  r.s.people.Leo.away=true
  r.life.hear('Nia','Nia',text)
  await r.run(220,()=>r.s.minds.Nia.tasks[0]?.status==='done'||r.asked.some(q=>q.kind==='act'))
  assert.notEqual(r.s.minds.Nia.tasks[0].status,'done',st(r,'Nia').join('/'))
})
