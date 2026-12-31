// Free time, creations and audience input. No model, browser or server.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife,goalFor,keptPicture} from '../web/life.js'
import {drawings} from '../web/library.js'
import {strokes} from '../web/drawing.js'
import {strokeOps,place,views,phrase} from '../web/own.js'
import {danceMoves} from '../web/activities.js'
import {storyRow,queueArchive,ARCHIVE_PENDING} from '../web/keep.js'
import {rig,mind} from './life-rig.js'

test('a viewer request is credited, answered and finished before free time',async()=>{
  const {s,life,run}=rig()
  life.request({kind:'draw',idea:'a cat',user:'amy',weight:5})
  await run(200)
  const piece=s.gallery.find(g=>g.ask==='amy')
  assert.equal(piece?.title,'Curious Cat')
  assert.equal(s.credits.amy,1)
  assert.ok(s.chat.some(c=>c.text.includes('amy')))
})
test('Autopilot says when it cannot make the requested subject',async()=>{
  const {s,life,run}=rig()
  life.request({kind:'draw',idea:'a purple xylophone',user:'zed'})
  await run(60)
  assert.ok(s.chat.some(c=>c.text.includes('purple xylophone')&&/repertoire|language model/.test(c.text)))
})
test('held requests wait for the host and the queue has a limit',async()=>{
  const {s,life,run}=rig()
  s.settings.approve=true
  const r=life.request({kind:'dance',user:'bob'})
  await run(20)
  assert.equal(s.requests[0].status,'held')
  life.approve(r.id);await run(60)
  assert.equal(s.requests.length,0)
  for(let i=0;i<90;i++)life.request({kind:'draw',idea:'x'+i,user:'u'+i,weight:i})
  assert.equal(s.requests.length,40)
  assert.ok(Math.min(...s.requests.map(q=>q.weight))>=50)
  assert.throws(()=>life.request({kind:'format disk',user:'x'}))
})
test('one vote per person, and the winner is queued',async()=>{
  const {s,life,run}=rig();s.settings.auto=false
  life.openPoll(5)
  life.vote('a',1);life.vote('a',2);life.vote('b',2);assert.equal(life.vote('c',9),false)
  assert.deepEqual(s.poll.options.map(o=>o.votes),[0,2,0])
  const label=s.poll.options[1].label;await run(5.2)
  assert.equal(s.poll.winner,label)
  await run(9);assert.equal(s.poll,null)
})
test('archive failure applies bounded backpressure and retry resumes without dropping rows',async()=>{
  const s=createWorld(),m=s.minds.Leo,written=[]
  let now=0,attempts=0
  const life=createLife(s,{brain:async()=>({}),ready:()=>true,demo:()=>false,engaged:()=>true,archiveNow:()=>now,archive:async(op,data)=>{
    attempts++
    if(attempts===1)throw Error('archive offline')
    written.push(...data.rows)
    return {stored:data.rows.length}
  },changed(){},speak(){}})
  m.day='Monday';m.turned=100000
  for(let i=0;i<160;i++)storyRow(m,`Measured station${i} event number ${i} completed.`,i,'Monday','09:00')
  assert.equal(m.story.length,160)
  assert.equal(queueArchive(m,Array.from({length:ARCHIVE_PENDING},(_,i)=>({text:`old pending row ${i}`}))),true)
  const pending=m.archivePending.length,story=m.story.slice()
  assert.equal(storyRow(m,'A new row waits for archive storage.',1000,'Monday','09:20'),false)
  assert.equal(m.memoryBackpressure,true)
  assert.equal(m.archivePending.length,pending)
  assert.deepEqual(m.story,story)
  await life.step();await new Promise(resolve=>setTimeout(resolve,0))
  assert.equal(attempts,1)
  assert.equal(m.archiveError,'archive offline')
  now=5000;await life.step();await new Promise(resolve=>setTimeout(resolve,0))
  assert.equal(attempts,2)
  assert.equal(written.length,80)
  assert.equal(m.archivePending.length,80)
  assert.equal(m.memoryBackpressure,false)
  assert.equal(storyRow(m,'A new row waits for archive storage.',1000,'Monday','09:20'),true)
  assert.ok(m.story.includes('09:20 A new row waits for archive storage.'))
  assert.ok(m.archivePending.some(row=>row.text.includes('station0 event number 0')))
})
test('they draw their own strokes, look again and give the picture their own name',async()=>{
  const one=[{part:'head',color:'#d84b3c',name:'red',brush:9,hand:'round',points:[[20,20],[80,80]]}],two=[{part:'eyes',color:'#24323d',name:'black',brush:2,hand:'dots',points:[[40,45],[60,45]]}]
  const m=mind({stroke:c=>c.turn?{see:'It needs eyes.',strokes:two,then:'finished',title:'Round Friend',say:''}:{see:'Empty.',strokes:one,then:'keep going',title:'',say:''}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;life.direct('Nia',goalFor('draw','a face',{host:true}));await run(80)
  const p=s.gallery[0],turns=m.asked.filter(a=>a[0]==='stroke').map(a=>a[1])
  assert.equal(p?.title,'Round Friend');assert.equal(s.gallery.length,1);assert.ok(!drawings.some(d=>d.title===p.title))
  assert.deepEqual([...new Set(p.lines.map(l=>l[5].toFixed(4)))],['0.0254','0.0072'],'both brushes reach the board')
  assert.deepEqual([...new Set(p.lines.map(l=>l[4]))],['#d84b3c','#24323d'])
  assert.equal(turns.length,2);assert.equal(turns[0].image,undefined);assert.ok(turns[1].image&&/head: red, brush 9/.test(turns[1].done[0]))
  assert.match(s.minds.Nia.story.join('\n'),/finished picture is in the album and the gallery\. It stays on the board until a new separate picture starts there/)
})
test('only the drawing that was just finished counts as kept, and only for the one who drew it',async()=>{
  const old={id:7,title:'Round Friend',by:'Nia',lines:[]},fresh={id:13,title:'Round Friend',by:'Nia',lines:[]}
  const none={album:false,gallery:false},world={album:[old,fresh],gallery:[old]}
  assert.deepEqual(keptPicture(world,'Nia',{title:'Round Friend'}),none,'a drawing that was never finished is not kept')
  assert.deepEqual(keptPicture(world,'Nia',{title:'Round Friend',picture:13}),{album:true,gallery:false},'an older picture with the same title is another picture')
  world.gallery.push(fresh)
  assert.deepEqual(keptPicture(world,'Nia',{picture:13}),{album:true,gallery:true})
  // Names are compared whole: Leo did not draw what Leonie drew.
  const by=(who,n)=>keptPicture({album:[{id:15,by:who}],gallery:[]},n,{picture:15}).album
  assert.equal(by('Leonie','Leo'),false);assert.equal(by('Leonie','Leonie'),true)
  assert.equal(by('Leo & Nia','Leo'),true);assert.equal(by('Leo & Nia','Nia'),true);assert.equal(by('Leo & Nia','Ni'),false)
  // A shared order knows its one picture, whoever finished it.
  assert.equal(keptPicture({album:[{id:15,by:'Leo & Nia'}],gallery:[],drawingOrders:{4:{piece:15}}},'Leo',{sharedOrder:4}).album,true)
})
test('a drawing on the tablet is not told as hung because an older one of that name hangs',async()=>{
  const strokes=[{part:'head',color:'#d84b3c',name:'red',brush:9,hand:'round',points:[[20,20],[80,80]]}]
  for(const [data,secret] of [[{pick:'tablet'},false],[{},false],[{},true]]){
    const m=mind({stroke:()=>({see:'Done.',strokes,then:'finished',title:'Round Friend',say:''})})
    const {s,life,run}=rig({brain:m.brain});s.settings.auto=false
    const title=secret?'Untitled':'Round Friend',old={id:++s.serial,slot:0,title,by:'Nia',ask:null,at:0,series:'',lines:[]}
    s.gallery.push(old);s.album.push({...old})
    life.direct('Nia',goalFor('draw','a face',{host:true,secret,data}));await run(80)
    const told=s.minds.Nia.story.join('\n')
    if(data.pick){
      assert.equal(s.gallery.length,1);assert.match(told,/finished picture is in the album\. /);assert.doesNotMatch(told,/album and the gallery/)
    }else{
      assert.equal(s.gallery.length,2);assert.equal(s.gallery[1].title,title);assert.match(told,/album and the gallery/)
    }
  }
})
test('every hand movement stays on the part of the board an arm can reach',()=>{
  for(const hand of ['line','curve','round','box','fill round','fill box','dots'])for(const points of [[[0,0],[100,100]],[[50,50]],[[10,50],[90,50]],[[0,0],[0,100],[100,0],[100,100],[0,0]],[[-20,900],[50,-4]]])for(const brush of [1,10]){
    const ops=strokeOps({color:'#24323d',brush,hand,points});assert.ok(ops.length)
    for(const o of ops)assert.ok(o.points.length<=192&&o.points.every(([u,v])=>u>=.26&&u<=.74&&v>=.3&&v<=.92),hand)
  }
})
test('they place their own blocks, nothing floats, and two of them share one building',async()=>{
  const wall={part:'wall',color:'red',from:[2,0,2],to:[6,2,2]},high={part:'cloud',color:'white',from:[0,8,0],to:[1,8,1]},top={part:'top',color:'wood',from:[4,3,2],to:[4,5,2]}
  let r=place([],[high,wall,top,wall]);assert.equal(r.added.length,18);assert.match(r.log[0],/float/);assert.match(r.log[3],/already/)
  assert.match(views(r.added),/y5 \.\.\.\.D/)
  const m=mind({blocks:c=>c.turn?{see:'Higher.',blocks:[top],then:'finished',title:'Red Thing',say:''}:{see:'Empty.',blocks:[wall],then:'keep going',title:'',say:''}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;life.direct('Leo',goalFor('build','a thing',{host:true}));await run(1);life.direct('Nia',goalFor('build','',{host:true}));await run(120)
  assert.equal(s.world[0]?.name,'Red Thing');assert.equal(s.world[0].cells.length,18);assert.equal(s.world[0].by,'Leo & Nia');assert.equal(s.plot,null)
  assert.ok(m.asked.filter(a=>a[0]==='blocks').length<=3)
})
test('they play their own notes, dance their own moves and learn from their own throws',async()=>{
  const tune=phrase({bpm:60,notes:['C4 1','C4+E4 2','rest 1','A3# 1','H9 1','G4 .5']});assert.deepEqual(tune.map(t=>[t[0],t[1]]),[[0,60],[1,60],[1,64],[4,67]]);assert.throws(()=>phrase({bpm:90,notes:['zz 1']}))
  const throws=[{power:0,arc:30,aim:0},{power:90,arc:50,aim:0},{power:46,arc:55,aim:-2}];let i=0
  const m=mind({phrase:{bpm:120,notes:['C4 1','D4 1','E4 1','F4 1'],then:'finished',title:'Four Steps',say:''},moves:{moves:danceMoves.slice(0,8).map(move=>({move,tenths:6})),then:'finished',say:''},shot:()=>({...throws[i++],then:i>2?'finished':'keep going',say:''})})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false
  life.direct('Nia',goalFor('music','',{host:true}));life.direct('Leo',goalFor('hoops','',{host:true}));await run(90)
  assert.equal(s.tune.title,'Four Steps');assert.equal(s.tune.notes.length,4);assert.equal(s.minds.Nia.recent[0].title,'Four Steps')
  const log=s.hoops.Leo.log;assert.equal(log.length,3);assert.match(log[0],/never got as high/);assert.match(log[1],/power 90, arc 50, aim 0: Missed.*too far/)
  const shots=m.asked.filter(a=>a[0]==='shot').map(a=>a[1].done.length);assert.deepEqual(shots,[0,1,2])
  life.direct('Nia',goalFor('dance','',{host:true}));await run(30);assert.match(s.minds.Nia.recent.at(-1).kind,/dance/);assert.ok(Math.hypot(s.people.Nia.x,s.people.Nia.z)<6.4&&!s.people.Nia.asleep)
})
test('doing nothing and silence are real choices, and nobody speaks prepared lines',async()=>{
  const m=mind({look:{say:'',gesture:'none',stay:true},line:{say:'',gesture:'none',then:'keep talking'},choose:c=>({do:c.name==='Leo'?'nothing':'watch somebody',idea:c.name==='Leo'?'sit on the bench for a while':'',posture:c.name==='Leo'?'sit':'keep',with:c.name==='Leo'?null:'Leo',minutes:9,say:''})})
  const {s,run,spoken}=rig({brain:m.brain});await run(60)
  assert.equal(s.minds.Leo.doing.kind,'rest');assert.equal(s.people.Leo.seated,'bench');assert.equal(spoken.length,0)
  assert.ok(m.asked.some(a=>a[0]==='choose'&&a[1].options.includes('talk')))
  assert.ok(!m.asked.some(a=>['drawing','blueprint','tune'].includes(a[0])))
})
test('a late decision does not break up a conversation',async()=>{
  let free;const wait=new Promise(r=>free=r)
  const m=mind({choose:async c=>{if(c.name==='Nia'){await wait;return {do:'nothing',idea:'',say:'',minutes:1}}return {do:'talk',with:'Nia',idea:'the weather',say:''}},asked:{answer:'yes, now',say:''},line:{say:'',gesture:'none',then:'keep talking'}})
  const {s,run}=rig({brain:m.brain});await run(4);assert.equal(s.minds.Nia.doing?.kind,'talk',s.minds.Leo.error);free();await run(2)
  assert.equal(s.minds.Nia.doing?.kind,'talk');s.minds.Nia.doing=null;await run(1);assert.notEqual(s.minds.Leo.doing?.with,'Nia')
})
test('without a mind and without the demo they simply wait, and an answer comes later',async()=>{
  const s=createWorld();for(const m of Object.values(s.minds))m.initiative=true
  let on=false;const life=createLife(s,{brain:async kind=>kind==='reply'?{say:'Now I am awake.'}:{do:'nothing',idea:'',say:'',minutes:5},ready:()=>on,demo:()=>false,engaged:()=>false,changed(){},speak(){}})
  const run=async t=>{for(let i=0;i<t*20;i++){tick(s,.05);life.step();await null}}
  life.converse('Leo','Room','hello?');life.request({kind:'draw',idea:'a cat',user:'amy'});await run(20)
  assert.equal(s.chat.length,0);assert.equal(s.minds.Leo.doing??null,null);assert.equal(s.requests.length,1)
  on=true;await run(3);assert.ok(s.chat.some(c=>c.text==='Now I am awake.'))
})
