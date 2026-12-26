// Free time, creations and audience input. No model, browser or server.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,tick,enqueue,halt,housing} from '../web/engine.js'
import {addResident} from '../web/cast.js'
import {createLife,activityRequest,goalFor,honest} from '../web/life.js'
import {drawings,builds} from '../web/library.js'
import {strokes} from '../web/drawing.js'
import {expand,settle} from '../web/build.js'
import {compose,styleNames} from '../web/music.js'
import {strokeOps,place,views,phrase} from '../web/own.js'
import {danceMoves} from '../web/activities.js'
import {lots,stations,solids} from '../web/places.js'
import {between} from '../web/remote.js'
import {createDirector,hidden} from '../web/director.js'
import {goalOf} from '../web/goals.js'
import {reflex} from '../web/reflex.js'

function rig({brain,seed=3,ready=!!brain}={}){
  let q=seed*7919;const random=()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296)
  const s=createWorld(),spoken=[];s.rng=seed
  for(const m of Object.values(s.minds))m.initiative=true
  const life=createLife(s,{brain:brain||(async()=>{throw Error('no model')}),ready:()=>ready,demo:()=>!ready,picture:()=>'data:image/jpeg;base64,AA==',eyes:()=>null,engaged:()=>false,changed(){},speak:r=>spoken.push(r),random})
  const run=async(seconds,each)=>{for(let t=0;t<seconds;t+=.05){tick(s,.05);life.step();if(brain)await null;each?.();}}
  return {s,life,run,spoken}
}

for(const seed of [1,2,3])test('Autopilot stays busy and fills the world, seed '+seed,async()=>{
  const {s,run}=rig({seed}),still={Leo:0,Nia:0},kinds=new Set();let longest=0
  await run(2400,()=>{for(const n of ['Leo','Nia']){
    const p=s.people[n];still[n]=p.action||p.queue.length?0:still[n]+.05;longest=Math.max(longest,still[n])
    if(s.minds[n].doing)kinds.add(s.minds[n].doing.kind)
    assert.ok(Number.isFinite(p.x+p.y+p.z)&&Math.hypot(p.x,p.z)<62)
  }})
  assert.ok(longest<30,'idle for '+longest.toFixed(1)+' s')
  assert.ok(kinds.size>=9,[...kinds].join())
  assert.ok(s.world.length>=1&&s.gallery.length>=1)
  assert.ok(JSON.stringify(s).length<600_000)
})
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
// A small stand-in for a mind. Each test replaces the answers it cares about.
const mind=answers=>{const asked=[];return {asked,brain:async(kind,c)=>{asked.push([kind,c]);const a=answers[kind];if(!a)return {say:'',gesture:'none',stay:false,then:'finished',text:'Quiet.',cell:c.free?.[0],next:c.options?.at(-1),do:'nothing',minutes:0};return typeof a==='function'?a(c):a}}}
test('they draw their own strokes, look again and give the picture their own name',async()=>{
  const one=[{part:'head',color:'#d84b3c',name:'red',brush:9,hand:'round',points:[[20,20],[80,80]]}],two=[{part:'eyes',color:'#24323d',name:'black',brush:2,hand:'dots',points:[[40,45],[60,45]]}]
  const m=mind({stroke:c=>c.turn?{see:'It needs eyes.',strokes:two,then:'finished',title:'Round Friend',say:''}:{see:'Empty.',strokes:one,then:'keep going',title:'',say:''}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false;life.direct('Nia',goalFor('draw','a face',{host:true}));await run(80)
  const p=s.gallery[0],turns=m.asked.filter(a=>a[0]==='stroke').map(a=>a[1])
  assert.equal(p?.title,'Round Friend');assert.equal(s.gallery.length,1);assert.ok(!drawings.some(d=>d.title===p.title))
  assert.deepEqual([...new Set(p.lines.map(l=>l[5].toFixed(4)))],['0.0254','0.0072'],'both brushes reach the board')
  assert.deepEqual([...new Set(p.lines.map(l=>l[4]))],['#d84b3c','#24323d'])
  assert.equal(turns.length,2);assert.equal(turns[0].image,undefined);assert.ok(turns[1].image&&/head: red, brush 9/.test(turns[1].done[0]))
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
test('a promise is kept when both boards are taken, also without free time',async()=>{
  const {s,life,run}=rig();life.welcome(addResident(s,'Mira',{},housing(s)));for(const m of Object.values(s.minds))m.initiative=false
  life.direct('Leo',goalFor('draw','a boat',{host:true}));await run(12)
  life.direct('Nia',goalFor('draw','a dragon',{host:true}))
  assert.equal(s.minds.Leo.doing.kind,'draw');await run(2)
  life.direct('Mira',goalFor('draw','a cat',{host:true}));assert.equal(s.minds.Mira.doing??null,null);assert.equal(s.requests.length,1)
  await run(420)
  assert.deepEqual(s.gallery.map(g=>g.by).sort(),['Leo','Mira','Nia']);assert.equal(s.gallery.find(g=>g.by==='Nia').title,'One Good Dragon');assert.equal(s.requests.length,0)
})
test('a second building waits for the first and then goes up',async()=>{
  const {s,life,run}=rig();for(const m of Object.values(s.minds))m.initiative=false
  life.direct('Leo',goalFor('build','a mushroom house',{host:true}));await run(25);assert.ok(s.plot)
  life.direct('Leo',goalFor('build','a lighthouse',{host:true}));life.cancel('Leo',true)
  await run(700)
  assert.equal(s.world.length,2,s.world.map(w=>w.name).join());assert.notEqual(s.world[0].name,s.world[1].name)
})
test('a viewer request survives an interruption and is credited once',async()=>{
  const {s,life,run}=rig();s.settings.auto=false
  life.request({kind:'draw',idea:'a cat',user:'amy',who:'Nia',weight:9});await run(14)
  assert.equal(s.minds.Nia.doing.ask,'amy')
  life.direct('Nia',goalFor('dance','robot',{host:true}));await run(1);assert.equal(s.minds.Nia.doing.kind,'dance')
  await run(150)
  assert.equal(s.gallery.find(g=>g.ask==='amy')?.title,'Curious Cat');assert.equal(s.credits.amy,1)
  life.request({kind:'draw',idea:'a cat',user:'bo',who:'Nia'});await run(14);life.cancel('Nia');await run(60)
  assert.ok(!s.gallery.some(g=>g.ask==='bo'),'stop means stop')
})
test('impossible work ends with an honest word',async()=>{
  const {s,life,run}=rig();s.settings.auto=false
  s.people.You.held='pen';delete s.people.You.away;s.people.You.heldLeft='pen2';s.people.You.belt='pen3'
  life.direct('Leo',goalFor('draw','a boat',{host:true}));await run(1400)
  assert.equal(s.requests.length,0);assert.equal(s.gallery.length,0)
  assert.ok(s.chat.some(c=>c.from==='Leo'&&/couldn’t make that work/.test(c.text)))
})
test('a private request never shows its wording to the room',async()=>{
  const {s,life,run}=rig();s.settings.auto=false
  life.direct('Leo',goalFor('draw','zanzibar secret',{host:true,secret:true}));await run(100)
  assert.equal(s.gallery.length,1)
  const open=JSON.stringify([s.chat.filter(c=>c.channel==='Room'),s.gallery,s.minds.Leo.recent,s.events,s.caption])
  assert.ok(!open.includes('zanzibar'));assert.ok(s.chat.some(c=>c.channel==='Leo'&&c.text.includes('zanzibar')))
})
test('the menu holds only things that can really happen',async()=>{
  const m=mind({});const {s,run}=rig({brain:m.brain});await run(3)
  const menu=m.asked.find(a=>a[0]==='choose')[1].options
  for(const k of ['nothing','own steps','draw','outside build','computer','cook','telescope'])assert.ok(menu.includes(k),k)
  assert.ok(!menu.some(p=>drawings.some(d=>d.title===p)||builds.some(b=>b.name===p)))
  assert.ok(!menu.includes('gallery'),'an empty gallery is not offered');assert.ok(!menu.some(p=>/weather/.test(p)),'nobody can order the weather');assert.ok(s.minds.Leo.doing)
})
test('a line has to fit the plan',()=>{
  const free=kind=>({kind,free:true}),join={kind:'build',about:'help finish “Stone Keep”'}
  for(const [plan,text,ok,idea] of [
    [free('draw'),'A whale in a teacup, obviously.',true,'a whale in a teacup'],[free('draw'),'I want to try the red marker.',true,'a whale'],[free('draw'),'Time to play the piano!',false,'a whale'],
    [join,'Move over, I’ll stack blocks with you.',true],[join,'Time to play the piano!',false],[{kind:'hoops'},'Five shots, watch me.',true],[{kind:'hoops'},'I will paint the valley.',false],
    [{kind:'garden'},'The tulips look thirsty.',true],[{kind:'rest',pick:'sit on the bench'},'I will not build anything today.',true],[{kind:'weather',pick:'snow'},'Let it snow.',true]
  ])assert.equal(honest(plan,text,idea),ok,plan.kind+': '+text)
})
test('the demo admits when a piece only comes close',async()=>{
  const {s,life,run}=rig();s.settings.auto=false
  life.request({kind:'draw',idea:'a purple dragon',user:'amy',who:'Nia'});life.request({kind:'draw',idea:'a dragon',user:'bo',who:'Nia'});await run(160)
  assert.equal(s.chat.filter(c=>/closest I have|Close enough/.test(c.text)).length,1)
})
test('a wish for a building waits while the other one is still planning theirs',async()=>{
  const {s,life,run}=rig();s.settings.auto=false
  life.direct('Leo',goalFor('build','a mushroom house',{host:true}));await run(.5);assert.equal(s.plot,null)
  life.direct('Nia',goalFor('build','a lighthouse',{host:true}));await run(700)
  assert.deepEqual(s.world.map(w=>w.name),['Mushroom Inn','Harbour Light'])
})
test('a late model answer cannot override a newer host command',async()=>{
  let release;const wait=new Promise(r=>release=r)
  const {s,life,run}=rig({brain:async kind=>{await wait;return kind==='choose'?{do:'nap',idea:'',say:'late'}:{say:'',gesture:'none',moves:[{move:'spin',tenths:9}],then:'keep going'}}})
  await run(1);life.direct('Leo',goalFor('dance','robot'))
  release();await run(3)
  assert.equal(s.minds.Leo.doing.kind,'dance')
  assert.ok(!s.chat.some(c=>c.from==='Leo'&&c.text==='late'))
})
test('private conversation never becomes a caption',async()=>{
  const {s,life,run,spoken}=rig({brain:async(kind,c)=>kind==='reply'?{say:c.private?'private words':'public words'}:{do:'nothing',minutes:9,idea:'',say:''}})
  s.chat.push({id:'1',channel:'Leo',from:'You',text:'hi',at:0})
  life.converse('Leo','Leo','hi');life.converse('Nia','Room','hi');await run(20)
  assert.ok(s.chat.some(c=>c.channel==='Leo'&&c.text==='private words'))
  assert.ok(spoken.some(c=>c.text==='public words')&&!spoken.some(c=>c.text==='private words'))
  assert.ok(!JSON.stringify(life.facts('Nia')).includes('private words'))
})
test('an interrupted recital goes silent',()=>{
  const {s}=rig();Object.assign(s.people.Leo,{x:-4.78,z:.9,yaw:-1.57})
  enqueue(s,'Leo',[{op:'perform',text:'x',notes:compose('calm').notes}]);tick(s,.9);tick(s,.9)
  assert.ok(s.tune&&!s.tune.over);halt(s,'Leo');assert.ok(s.tune.over)
})
test('host sentences reach the right path',()=>{
  assert.deepEqual(activityRequest('Nia, draw a purple dragon!'),{kind:'draw',idea:'a purple dragon'})
  assert.equal(activityRequest('can you build a castle')?.kind,'build')
  assert.equal(activityRequest('did you draw that?'),null)
  assert.equal(activityRequest('do not build anything'),null)
  assert.equal(activityRequest('I love you two'),null)
  assert.deepEqual(reflex(goalOf('Leo, sit down','Leo','Room',{}),'Leo, sit down',{}),[{op:'sit',target:'bench'}])
  assert.equal(reflex(null,'tell me a joke',{}),null)
})
test('every built-in design is valid and every lot is free of its neighbours',()=>{
  for(const d of drawings){const k=strokes(d.parts);assert.ok(k.length>2,d.title);for(const t of k)for(const [x,y] of t.points)assert.ok(x>=0&&x<=1&&y>=0&&y<=1,d.title)}
  for(const b of builds){const c=expand(b);assert.ok(c.length>=60&&c.length<=430,b.name);assert.ok(c.some(v=>v[1]===0),b.name+' floats')}
  for(const a of lots)for(const b of lots)if(a!==b)assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>7.4)
  for(const [name,list] of Object.entries(stations))for(const t of list)for(const o of Object.values(solids))assert.ok(Math.abs(t.x-o.x)>o.rx+.1||Math.abs(t.z-o.z)>o.rz+.1,name)
})
test('designs with hostile numbers are bounded',()=>{
  const c=expand({parts:[{shape:'box',x:-9,y:0,z:0,w:99,h:99,d:99,color:'nope'}]})
  assert.throws(()=>expand({parts:[{shape:'box',x:NaN,y:1,z:1,w:2,h:2,d:2,color:'red'}]}),/number/)
  assert.ok(c.length<=430&&c.every(v=>v.slice(0,3).every(n=>n>=0&&n<10)))
  for(const k of styleNames){const t=compose(k);assert.ok(t.notes.length>20&&t.notes.every(n=>n.every(Number.isFinite)))}
})
test('a full valley keeps growing and remembers what it replaced',()=>{
  const s=createWorld()
  for(let i=0;i<60;i++)settle(s,{id:i,name:'b'+i,by:'Leo',cells:[[0,0,0,'#ffffff']],at:i})
  assert.equal(s.world.length,lots.length);assert.equal(new Set(s.world.map(w=>w.lot)).size,lots.length)
  assert.equal(s.history.length,60-lots.length)
})
test('an older save opens without losing anything',()=>{
  const s=createWorld()
  for(const k of ['plot','world','history','gallery','garden','basket','game','hoops','tune','notes2','events','heavy','sky'])delete s[k]
  for(const m of Object.values(s.minds)){delete m.mood;delete m.recent}
  s.chat.push({id:'x',channel:'Room',from:'You',text:'remember me',at:1})
  upgrade(s);tick(s,.5)
  assert.equal(s.chat[0].text,'remember me');assert.ok(s.sky&&s.minds.Leo.mood)
})
test('nobody sees or serves a host who has left',()=>{
  const s=createWorld();s.people.You.away=true;s.people.Leo.held='apple'
  tick(s,.3);assert.equal(s.minds.Nia.seen.You,undefined);assert.equal(s.minds.Leo.seen.You,undefined)
  enqueue(s,'Leo',[{op:'give',target:'You'}]);tick(s,.2)
  assert.equal(s.people.Leo.offer,null);assert.equal(s.people.Leo.held,'apple')
})
test('windows draw smoothly between two snapshots and never slide a teleport',()=>{
  const a={time:1,people:{Leo:{x:0,y:0,z:0,yaw:3.1,hand:{x:0,y:1,z:0},action:{op:'walk'}}},items:{ball:{x:0,y:0,z:0}}}
  const b={time:2,people:{Leo:{x:.4,y:0,z:0,yaw:-3.1,hand:{x:.4,y:1,z:0},action:{op:'look'}}},items:{ball:{x:5,y:0,z:0}}}
  const m=between(a,b,.5)
  assert.ok(Math.abs(m.people.Leo.x-.2)<1e-9&&Math.abs(Math.abs(m.people.Leo.yaw)-Math.PI)<.01)
  assert.equal(m.people.Leo.action.op,'look');assert.equal(m.items.ball.x,5);assert.equal(m.time,1.5)
})
test('the automatic camera never films the back of the whiteboard',()=>{
  const {s}=rig(),d=createDirector();class V{constructor(x,y,z){Object.assign(this,{x,y,z})}}
  assert.ok(hidden(s,[-.1,1.5,-4.85],[-.2,1.2,-3.4]));assert.ok(!hidden(s,[1,1.6,-1],[-.2,1.2,-3.4]))
  s.plot={at:1,done:10,cells:Array.from({length:10},(_,y)=>[5,y,5])};const post=[-3,1.4,3.2]
  assert.ok(hidden(s,[post[0],1.4,post[2]+2],[post[0],1.2,post[2]-2]));s.plot=null
  let shots=0
  for(let i=0;i<900;i++){
    // Everything people do close to the board, besides drawing itself.
    for(const [n,x] of [['Leo',-1.6+i%33/10],['Nia',1.7-i%29/10]]){Object.assign(s.people[n],{x,z:-3.44+i%5*.15,yaw:i%7-3});s.minds[n].doing={kind:['draw','rest','talk','gallery','watch'][(i+(n==='Leo'))%5]}}
    d.next();const view=d.update(s,.05,({pos,target,kind})=>{shots++;if(kind==='Live')assert.ok(!hidden(s,[pos.x,pos.y,pos.z],[target.x,target.y,Math.max(-3.7,target.z)]),JSON.stringify([pos,target]))},V)
    // With nothing on the board, eyes see one flat colour.
    assert.ok(view==='Live'||s.minds[view].doing.kind!=='draw')
  }
  assert.ok(shots>800)
})
test('the automatic camera never stands in the wall and always has a picture',async()=>{
  const {s,run}=rig({seed:4}),d=createDirector();class V{constructor(x,y,z){Object.assign(this,{x,y,z})}}
  let shots=0
  await run(900,()=>{
    const view=d.update({...s,minds:s.minds},.05,shot=>{
      shots++;const {pos,target,kind}=shot
      assert.ok([pos.x,pos.y,pos.z,target.x,target.y,target.z,shot.fov].every(Number.isFinite))
      const r=Math.hypot(pos.x,pos.z);if(kind==='Live')assert.ok(r<6.3&&pos.y<4||r>7.8,'the camera stands in the wall at '+r)
    },V)
    assert.ok(['Live','Leo','Nia'].includes(view))
  })
  assert.ok(shots>10000)
})
