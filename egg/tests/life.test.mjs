// Free time, creations and audience input. No model, browser or server.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,tick,enqueue,halt} from '../web/engine.js'
import {createLife,activityRequest,goalFor,honest} from '../web/life.js'
import {drawings,builds} from '../web/library.js'
import {strokes} from '../web/drawing.js'
import {expand,settle} from '../web/build.js'
import {compose,arrange,styleNames} from '../web/music.js'
import {lots,stations,solids} from '../web/places.js'
import {between} from '../web/remote.js'
import {createDirector} from '../web/director.js'
import {goalOf} from '../web/goals.js'
import {reflex} from '../web/reflex.js'

function rig({brain,seed=3,ready=!!brain}={}){
  let q=seed*7919;const random=()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296)
  const s=createWorld(),spoken=[];s.rng=seed
  for(const m of Object.values(s.minds))m.initiative=true
  const life=createLife(s,{brain:brain||(async()=>{throw Error('no model')}),ready:()=>ready,engaged:()=>false,changed(){},speak:r=>spoken.push(r),random})
  const run=async(seconds,each)=>{for(let t=0;t<seconds;t+=.05){tick(s,.05);life.step();if(brain)await null;each?.();}}
  return {s,life,run,spoken}
}

for(const seed of [1,2,3])test('Autopilot stays busy and fills the world, seed '+seed,async()=>{
  const {s,run}=rig({seed}),still={Leo:0,Nia:0},kinds=new Set();let longest=0
  await run(2400,()=>{for(const n of ['Leo','Nia']){
    const p=s.people[n];still[n]=p.action||p.queue.length?0:still[n]+.05;longest=Math.max(longest,still[n])
    if(s.minds[n].doing)kinds.add(s.minds[n].doing.kind)
    assert.ok(Number.isFinite(p.x+p.y+p.z)&&Math.hypot(p.x,p.z)<9.2)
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
test('a model design is used, and a broken one falls back without stopping',async()=>{
  let bad=false
  const brain=async kind=>kind==='choose'?{activity:'build',idea:'a cube',say:'Building!'}:kind==='blueprint'?(bad?{title:'Bad',parts:[]}:{title:'Model Cube',parts:[{shape:'box',x:3,y:0,z:3,w:4,h:4,d:4,color:'red'}],say:'Here.'}):{say:'Hello there'}
  const one=rig({brain});await one.run(260)
  assert.ok(one.s.world.some(w=>w.name==='Model Cube'))
  bad=true
  const two=rig({brain,seed:5});await two.run(300)
  assert.ok(two.s.world.some(w=>builds.some(b=>b.name===w.name)))
})
test('a promise is kept when the board is taken, also without free time',async()=>{
  const {s,life,run}=rig();for(const m of Object.values(s.minds))m.initiative=false
  life.direct('Leo',goalFor('draw','a boat',{host:true}));await run(12)
  life.direct('Nia',goalFor('draw','a dragon',{host:true}))
  assert.equal(s.minds.Leo.doing.kind,'draw')
  await run(150)
  assert.deepEqual(s.gallery.map(g=>g.by),['Leo','Nia']);assert.equal(s.gallery[1].title,'One Good Dragon');assert.equal(s.requests.length,0)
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
  s.people.You.held='pen';delete s.people.You.away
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
test('the small model only picks things that exist, and speaks about the one it picked',async()=>{
  const menus=[];let words=''
  const brain=async(kind,c)=>{
    if(kind!=='choose')return {say:'Sure.',text:'A quiet day.',cell:c.free?.[0]}
    menus.push(c.plans);const p=c.plans.find(p=>p.kind==='draw'&&p.pick)||c.plans[0]
    return {activity:p.kind,pick:p.pick||'',idea:'a rainbow',say:words||'I will draw a '+p.about+'!'}
  }
  const s=createWorld();for(const m of Object.values(s.minds))m.initiative=true
  const life=createLife(s,{brain,ready:()=>true,designs:()=>false,engaged:()=>false,changed(){},speak(){}})
  const run=async t=>{for(let i=0;i<t*20;i++){tick(s,.05);life.step();await null}}
  await run(3)
  const a=s.minds.Leo.doing
  assert.equal(a.kind,'draw');await run(25);assert.ok(drawings.some(d=>d.title===a.title));assert.equal(a.idea,a.title)
  assert.ok(s.chat.some(c=>c.from==='Leo'&&/I will draw a/.test(c.text)),'a true line is spoken')
  for(const menu of menus)for(const p of menu){
    assert.ok(!p.free||p.kind==='talk'||p.kind==='write')
    if(p.kind==='draw')assert.ok(drawings.some(d=>d.title===p.pick))
    if(p.kind==='build'&&p.pick)assert.ok(builds.some(b=>b.name===p.pick))
  }
  words='Let us draw a rainbow on the sky!';life.cancel('Leo');life.cancel('Nia');await run(60)
  assert.ok(!s.chat.some(c=>/rainbow/.test(c.text)),'a false line is not')
})
test('a line has to fit the plan',()=>{
  const cat={kind:'draw',pick:'Curious Cat'},bridge={kind:'build',pick:'The Long Way Over'},join={kind:'build',about:'help finish “Stone Keep”'}
  for(const [plan,text,ok,idea] of [
    [cat,'I am drawing a cat that wants to know everything.',true],[cat,'Let’s draw a rainbow on the sky!',false],[cat,'A dog next to a rocket and a cat dreaming of fish.',true],[cat,'My turn at the board.',false],
    [bridge,'A bridge for the river, please.',true],[bridge,'I will build a giant water wheel!',false],[join,'Move over, I’ll stack blocks with you.',true],[join,'Time to play the piano!',false],
    [{kind:'dance',pick:'robot'},'Robot mode, activated.',true],[{kind:'dance',pick:'robot'},'Let’s dance the wave!',false],[{kind:'weather',pick:'snow'},'Let it snow.',true],[{kind:'weather',pick:'snow'},'Rain, please!',false],
    [{kind:'hoops'},'Five shots, watch me.',true],[{kind:'hoops'},'I will paint the valley.',false],[{kind:'garden',pick:'tulip'},'Tulips go in this bed.',true],
    [{kind:'draw',free:true},'A whale in a teacup, obviously.',true,'a whale in a teacup'],[{kind:'draw',free:true},'I will draw a castle.',false,'a whale in a teacup']
  ])assert.equal(honest(plan,text,idea),ok,plan.kind+': '+text)
})
test('they admit when a piece only comes close, or when a design fails',async()=>{
  const {s,life,run}=rig();s.settings.auto=false
  life.request({kind:'draw',idea:'a purple dragon',user:'amy',who:'Nia'});life.request({kind:'draw',idea:'a dragon',user:'bo',who:'Nia'});await run(160)
  assert.equal(s.chat.filter(c=>/closest I have|Close enough/.test(c.text)).length,1)
  const brain=async kind=>{if(kind==='choose')return {activity:'draw',pick:'',idea:'a whale in a teacup',say:'I am drawing a whale in a teacup.'};throw Error('bad design')}
  const two=rig({brain,seed:8});await two.run(8)
  assert.ok(two.s.chat.some(c=>/whale/.test(c.text)&&/didn’t work out|came out wrong/.test(c.text)))
})
test('a wish for a building waits while the other one is still planning theirs',async()=>{
  const {s,life,run}=rig();s.settings.auto=false
  life.direct('Leo',goalFor('build','a mushroom house',{host:true}));await run(.5);assert.equal(s.plot,null)
  life.direct('Nia',goalFor('build','a lighthouse',{host:true}));await run(700)
  assert.deepEqual(s.world.map(w=>w.name),['Mushroom Inn','Harbour Light'])
})
test('a late model answer cannot override a newer host command',async()=>{
  let release;const wait=new Promise(r=>release=r)
  const {s,life,run}=rig({brain:async()=>{await wait;return {activity:'nap',idea:'',say:'late'}}})
  await run(1);life.direct('Leo',goalFor('dance','robot'))
  release();await run(3)
  assert.equal(s.minds.Leo.doing.kind,'dance')
  assert.ok(!s.chat.some(c=>c.from==='Leo'&&c.text==='late'))
})
test('private conversation never becomes a caption',async()=>{
  const {s,life,run,spoken}=rig({brain:async(kind,c)=>kind==='reply'?{say:c.private?'private words':'public words'}:{activity:'dance',idea:'',say:''}})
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
  assert.throws(()=>arrange({bpm:100,melody:Array(30).fill('C5 1'),chords:['C']}))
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
test('the automatic camera stays inside the room and always has a picture',async()=>{
  const {s,run}=rig({seed:4}),d=createDirector();class V{constructor(x,y,z){Object.assign(this,{x,y,z})}}
  let shots=0
  await run(900,()=>{
    const view=d.update({...s,minds:s.minds},.05,shot=>{
      shots++;const {pos,target,kind}=shot
      assert.ok([pos.x,pos.y,pos.z,target.x,target.y,target.z,shot.fov].every(Number.isFinite))
      if(kind==='Live')assert.ok(Math.hypot(pos.x,pos.z)<6.3&&pos.y<4)
    },V)
    assert.ok(['Live','Leo','Nia'].includes(view))
  })
  assert.ok(shots>10000)
})
