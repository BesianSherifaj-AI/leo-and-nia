import test from 'node:test'
import assert from 'node:assert/strict'
import {rig,mind} from './life-rig.js'
import * as lifeModule from '../web/life.js'

const {sleepWords,goalFor,sleepAsked=()=>null}=lifeModule

test('sleepAsked follows the addressed host command clause by clause',()=>{
  for(const text of ['Go to sleep.','Nia, go to bed now','Sit down and go to sleep for a minute.','Lie down and sleep.','Lie down to sleep.','Take a nap.','Can you go to sleep please?','Leo and Nia, go to sleep.'])assert.equal(sleepAsked(text,'Nia',['Leo','Nia']),true,text)
  for(const text of ['Tell Leo to go to sleep.',"Don't go to sleep.",'Rest awake for two minutes, then go to sleep.','Rest awake for two minutes. Then go to sleep.','When Leo is done, go to sleep.','Tell a story about sleep.','Leo, go to sleep.'])assert.equal(sleepAsked(text,'Nia',['Leo','Nia']),false,text)
})

test('sleepWords accepts claims clause by clause and rejects talk about someone else',()=>{
  for(const text of ["I'm going to sleep now, thank you.","As you wish, I'm going to sleep.",'Okay, going to sleep.',"I'm sleeping.",'Off to bed.',"I'm going to sleep, wake me when dinner is ready.","I can't talk any more, I'm going to sleep.","I'm going to sleep next to you."])assert.equal(sleepWords(text),true,text)
  for(const text of ["I'm ready to sleep on that idea.","In the story the bear says: I'm going to sleep.",'When Leo is done, I\'m going to sleep.',"I'll go to sleep when the song ends.","I'll let you go to sleep.","I'm watching Leo go to sleep.",'First I play, then I\'m going to sleep.',"I'm sleeping better these days.","I'm sleeping badly.","I'm sleeping on the idea.","I'm sleeping at Leo's house tomorrow.","I'm not going to sleep.",'Going to sleep?',"I'm glad you are going to sleep.","I'm going to sleep on it.","I'm going to sleep on this.","I'm going to sleep on that.","I'm going to sleep on the idea.","I'm going to sleep on the question."])assert.equal(sleepWords(text),false,text)
  for(const text of ["I'm going to sleep - right now.","I can't go to sleep, I'll take a nap.","I'm sleeping already.","I'm going to sleep on the bench.","I'm going to sleep on the floor."])assert.equal(sleepWords(text),true,text)
})

test('a host click on rest receives the fact and keeps resting',async()=>{
  const m=mind({act:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  life.direct('Nia',goalFor('rest','',{host:true,data:{seconds:60}}));await run(1)
  life.tell('Nia',"Goodnight, I'm off to bed.");await run(2)
  assert.equal(s.minds.Nia.doing?.kind,'rest')
  assert.ok(s.minds.Nia.story.some(x=>x.includes('You said you would sleep. You are resting awake, not sleeping.')))
})

test('the host sleep fact waits for rest to begin, then appears once before the next choice',async()=>{
  const fact='Your host asked you to sleep. You are resting awake, not sleeping. Real sleep is the activity sleep.'
  const m=mind({hear:()=>({kind:'order',steps:[{do:'start',activity:'rest awake',minutes:1}],finished:true}),act:c=>c.done?.some(x=>x.includes(fact))?{steps:[{do:'start',activity:'sleep',minutes:2}],then:'finished'}:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Room','Go to sleep.','Nia');await run(20)
  const rows=()=>m.asked.filter(([kind,c])=>kind==='act'&&(c.done||[]).some(x=>x.includes(fact)))
  assert.equal(rows().length,1)
  assert.ok(s.people.Nia.asleep)
})

test('a host order to rest awake logs a sleep claim without ending the rest',async()=>{
  const m=mind({hear:()=>({kind:'order',steps:[{do:'start',activity:'rest awake',minutes:5}],finished:true}),act:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Room','Sit still and stay awake for five minutes.','Nia');await run(20)
  life.tell('Nia',"I'm going to sleep.");await run(60)
  const row=s.minds.Nia.tasks.find(r=>r.text==='Sit still and stay awake for five minutes.')
  assert.equal(row.status,'active')
  assert.equal(s.minds.Nia.doing?.kind,'rest')
  assert.ok(s.minds.Nia.doing.under.log.some(x=>x.includes('You said you would sleep.')))
})

test('eight answer combinations hear the sleep fact before choosing real sleep',async()=>{
  for(const minutes of [0,1])for(const reply of [false,true])for(const finished of [false,true]){
    const fact=/You said you would sleep\.|Your host asked you to sleep\./
    const m=mind({hear:()=>({kind:'order',...(reply?{reply:"Okay, I'm going to sleep."}:{}),steps:[{do:'start',activity:'rest awake',minutes}],finished}),act:c=>c.done?.some(x=>fact.test(x))?{steps:[{do:'start',activity:'sleep',minutes:2}],then:'finished'}:{steps:[],then:'finished'}})
    const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
    life.hear('Nia','Room','Go to sleep.','Nia')
    let seen=false,asleepBefore=false
    await run(25,()=>{
      seen ||= m.asked.some(([kind,c])=>kind==='act'&&(c.done||[]).some(x=>fact.test(x)))
      if(s.people.Nia.asleep&&!seen)asleepBefore=true
    })
    const facts=m.asked.filter(([kind,c])=>kind==='act'&&(c.done||[]).some(x=>fact.test(x)))
    assert.equal(facts.length,1,`${minutes}/${reply}/${finished}`)
    assert.equal(asleepBefore,false,`${minutes}/${reply}/${finished}`)
    assert.ok(s.people.Nia.asleep,`${minutes}/${reply}/${finished}`)
  }
})

test('sleep claims before rest and during a timed rest reach one act question',async()=>{
  for(const steps of [
    [{do:'say',text:"I'm going to sleep."},{do:'start',activity:'rest awake',minutes:3}],
    [{do:'start',activity:'rest awake',minutes:3},{do:'say',text:"I'm going to sleep.",timing:{in:8}}]
  ]){
    const m=mind({hear:()=>({kind:'order',steps,finished:true}),act:c=>c.done?.some(x=>/You said you would sleep\.|Your host asked you to sleep\./.test(x))?{steps:[{do:'start',activity:'sleep',minutes:2}],then:'finished'}:{steps:[],then:'finished'}})
    const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
    life.hear('Nia','Room','Go to sleep.','Nia');await run(30)
    const facts=m.asked.filter(([kind,c])=>kind==='act'&&(c.done||[]).some(x=>/You said you would sleep\.|Your host asked you to sleep\./.test(x)))
    assert.equal(facts.length,1,JSON.stringify({steps,tasks:s.minds.Nia.tasks,asked:m.asked}))
    assert.ok(s.people.Nia.asleep,JSON.stringify({steps,doing:s.minds.Nia.doing,tasks:s.minds.Nia.tasks}))
  }
})

test('a repeated rest answer gets the sleep fact once and never sleeps',async()=>{
  const fact='Your host asked you to sleep.'
  const m=mind({hear:()=>({kind:'order',steps:[{do:'start',activity:'rest awake',minutes:1}],finished:true}),act:c=>c.done?.some(x=>x.includes(fact))?{steps:[{do:'start',activity:'rest awake',minutes:1}],then:'finished'}:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;s.settings.manner='order'
  life.hear('Nia','Room','Go to sleep.','Nia');await run(155)
  const inStory=s.minds.Nia.story.filter(x=>x.includes(fact)&&!x.includes('You closed:'))
  const questions=m.asked.filter(([kind,c])=>kind==='act'&&(c.done||[]).some(x=>x.includes(fact)))
  assert.equal(inStory.length,1,JSON.stringify(inStory))
  // The list may ask again whether the order is done. The fact itself stands there once.
  assert.ok(questions.length&&questions.every(([,c])=>c.done.filter(x=>x.includes(fact)).length===1))
  assert.equal(!!s.people.Nia.asleep,false)
})

test('a sleep claim during free work does not end that work',async()=>{
  const m=mind({choose:()=>({do:'walk outside',target:'pond'}),act:{steps:[],then:'finished'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false
  life.welcome('Nia');Object.assign(s.minds.Nia,{doing:{kind:'task',idea:'own work',mine:true,at:s.time,fails:0,step:0,jobs:[{do:'wait',seconds:20},{do:'jump',times:1}],log:[]}})
  await run(2);life.tell('Nia',"I'm going to sleep.");await run(8)
  assert.equal(s.minds.Nia.doing?.idea,'own work');await run(25)
  const heard=m.asked.filter(([kind,c])=>kind==='act'&&c.done?.some(x=>x.includes('You said you would sleep. You are not sleeping.')))
  assert.equal(heard.length,1);assert.ok(heard[0][1].done.some(x=>/jump/i.test(x)))
})

// Leo draws lines on the whiteboard and is sent away in between. Nia draws a box in one or more turns.
function twoDrawings(other,boxes=1){
  let q=0,k=0
  const pick=c=>/draw/i.test(c.text)
    ?{kind:'order',steps:[{do:'start',activity:'draw',target:/Nia/.test(c.text)?other:'whiteboard'}],finished:true}
    :{kind:'order',steps:[{do:'go',to:'piano'},{do:'wait',seconds:boxes>1?5:60}],finished:true}
  const m=mind({hear:pick,act:{steps:[],then:'finished'},stroke:c=>c.name==='Leo'
    ?{strokes:[{d:'line 10 '+(10+ ++q)+' 140 '+(10+q),color:'#1111ff'}],then:q<8?'keep going':'finished',title:'Leo lines'}
    :{strokes:[{d:'rect 40 '+(30+ ++k)+' 30 30',color:'#ff1111'}],then:k<boxes?'keep going':'finished',title:'Nia box'}})
  const r=rig({brain:m.brain});r.s.settings.auto=false;r.s.settings.manner='order'
  const row=(n,text)=>r.s.minds[n].tasks.find(t=>t.text===text)
  const until=async(seconds,ok,each)=>{for(let i=0;i<seconds&&!ok();i++)await r.run(1,each);assert.ok(ok(),JSON.stringify([r.s.minds.Leo.tasks.map(t=>[t.text,t.status,t.result]),r.s.minds.Nia.tasks.map(t=>[t.text,t.status,t.result]),r.s.gallery.map(g=>[g.title,g.by,g.lines.length])]))}
  const begin=async()=>{
    r.life.hear('Leo','Room','Draw lines.','Leo');await until(100,()=>r.s.lines.length>=2)
    r.life.hear('Leo','Room','Go to the piano and wait.','Leo');await r.run(4)
    assert.equal(row('Leo','Draw lines.').status,'paused')
    r.life.hear('Nia','Room','Nia, draw a box.','Nia')
  }
  return {...r,row,until,begin}
}
const only=(g,n)=>g.lines.length&&g.lines.every(l=>l[7]?.by===n)

for(const other of ['tablet','whiteboard'])test('a paused drawing gets its own sheet back after another drawing on the '+other,async()=>{
  const {s,row,until,begin}=twoDrawings(other);let away
  await begin()
  await until(500,()=>row('Leo','Draw lines.').status==='done'&&row('Nia','Nia, draw a box.')?.status==='done',()=>{away||=s.gallery.find(g=>g.title==='Unfinished')})
  assert.equal(away?.by,'Leo')
  const lines=s.gallery.filter(g=>g.title==='Leo lines'),box=s.gallery.filter(g=>g.title==='Nia box')
  assert.equal(lines.length,1);assert.equal(lines[0].by,'Leo');assert.ok(only(lines[0],'Leo'));assert.ok(lines[0].lines.length>=8)
  assert.equal(box.length,1);assert.equal(box[0].by,'Nia');assert.ok(only(box[0],'Nia'))
  assert.ok(![...s.gallery,...s.album].some(g=>g.title==='Unfinished'));assert.match(row('Leo','Draw lines.').result,/finished/)
})

test('a drawing that goes on waits while somebody draws on its sheet',async()=>{
  const {s,row,until,begin}=twoDrawings('tablet',9);let waited=0
  await begin()
  await until(600,()=>row('Leo','Draw lines.').status==='done',()=>{if(s.minds.Leo.doing?.kind==='draw'&&s.minds.Nia.doing?.kind==='draw'&&!s.minds.Leo.doing.owned)waited+=.05})
  assert.ok(waited>3,'waited '+waited);assert.equal(row('Nia','Nia, draw a box.').status,'done')
  assert.ok(only(s.gallery.find(g=>g.title==='Leo lines'),'Leo'));assert.ok(only(s.gallery.find(g=>g.title==='Nia box'),'Nia'))
})

test('a stopped drawing stays in the gallery under its maker',async()=>{
  const {s,life,until,begin}=twoDrawings('tablet')
  await begin();await until(60,()=>s.gallery.length);life.stop('Leo')
  const id=s.gallery[0].id;await until(120,()=>s.lines.length)
  assert.ok(s.gallery.some(g=>g.id===id&&g.by==='Leo'&&g.title==='Unfinished'&&only(g,'Leo')))
})

test('ink of the host stays on the sheet and out of the album when a resident draws there',async()=>{
  const {s,life,until}=twoDrawings('whiteboard')
  s.lines=[[.1,.1,.2,.2,'#2b2f36',.01],[.2,.2,.3,.3,'#2b2f36',.01]]
  const ink=JSON.stringify(s.lines)
  life.hear('Nia','Room','Nia, draw a box.','Nia');await until(120,()=>s.gallery.length)
  assert.equal(JSON.stringify(s.lines.slice(0,2)),ink)
  assert.ok(![...s.gallery,...s.album].some(g=>g.by==='You'))
  assert.deepEqual(s.album.map(g=>[g.title,g.by]),[['Nia box','Nia']]);assert.ok(only(s.album[0],'Nia'))
})
