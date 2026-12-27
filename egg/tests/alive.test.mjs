// What makes the Egg real: the door, the computer, the flying printer, the senses, the telescope
// that follows the sky, chests, cooking, and a town name that stays private.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {zone} from '../web/nav.js'
import {senses,cook} from '../web/senses.js'
import {refreshSky,skyTargets,clockText,timeStep} from '../web/clock.js'
import {veil,discreet} from '../web/mind.js'
import {runProgram} from '../web/chips.js'
import {solidAt,cell} from '../web/grid.js'
import {formAt} from '../web/forms.js'
import {compile,surroundings} from '../web/agent.js'
import {liesOn,solids,surfaces,tops} from '../web/places.js'
import {h} from '../web/item-spec.js'

function rig(){
  const s=createWorld();s.people.You.away=true;for(const m of Object.values(s.minds))m.initiative=false
  s.place={name:'Testtown, Nowhere',lat:45,lon:15};s.sky.sync=false;s.sky.rate=0
  const life=createLife(s,{brain:async()=>({}),ready:()=>false,demo:()=>false,engaged:()=>false,changed(){},speak(){}}),host=god(s,life)
  const run=async(t,until=()=>false)=>{for(let i=0;i<t*20&&!until();i++){tick(s,.05);life.step();host.step();await null}}
  const act=async(n,op,t=90)=>{const p=s.people[n];p.queue=[];enqueue(s,n,[op]);tick(s,.02);await run(t,()=>!p.action&&!p.queue.length);return s.minds[n].result||p.result||p.last||{}}
  return {s,life,host,run,act}
}
test('a locked door keeps everybody inside, and it opens again',async()=>{
  const {s,host,act}=rig();host.lock(true);assert.equal(s.locked,true)
  await act('Leo',{op:'go',to:'pond'},40);assert.equal(zone(s.people.Leo),'in')
  host.lock(false);await act('Leo',{op:'go',to:'pond'},60);assert.equal(zone(s.people.Leo),'out')
  host.lock(true,true);assert.equal(!!s.locked,false,'it waits until everybody is in')
})
test('the host calls everybody in and the door locks behind the last one',async()=>{
  const {s,host,run}=rig();host.teleport('Leo',{x:0,z:20});host.teleport('Nia',{x:6,z:16});host.lock(true,true)
  await run(70,()=>s.locked);assert.equal(s.locked,true);assert.deepEqual(['Leo','Nia'].map(n=>zone(s.people[n])),['in','in'])
})
test('the computer calculates, reports the line of an error and never hangs',()=>{
  const {s,host}=rig()
  assert.equal(host.program('run','print(17*23)').text.trim(),'391')
  const bad=host.program('run','x=1\nprint(y)');assert.equal(bad.bad,true);assert.match(bad.text,/line 2/);assert.match(bad.text,/y/)
  const loop=runProgram(s,'You','while True:\n  pass',{steps:60000});assert.equal(loop.ok,false);assert.match(loop.error,/line 2: Step budget reached \(60000 steps\)/)
  host.program('save','print("hi")','Greeting');assert.equal(s.files.Greeting.text,'print("hi")');host.program('forget','','Greeting');assert.equal(s.files.Greeting,undefined)
})
test('the flying printer builds a program outside, block by block',async()=>{
  const {s,host,run}=rig();s.settings.printer=2
  const r=host.program('build','for y in range(4):\n  fill("brick",0,y,0,5,y,5,hollow=True)\nshape("ball",3,0,3,2,2,2,color="red")','Tower',{x:30,z:30});assert.ok(r.at,r.text)
  await run(1);const half=Object.keys(s.grid.cells).length;assert.ok(half>0&&half<80,'it grows step by step: '+half)
  await run(60,()=>!s.prints.length);assert.equal(Object.values(s.grid.cells).filter(c=>c[0]==='brick').length,80);assert.equal(s.forms.length,1)
  const m=s.grid.makes.at(-1);assert.equal(m.name,'Tower');assert.ok(!m.open)
  host.block('make',m.id);assert.equal(s.forms.length,0,'taking it down takes the shapes too')
})
test('free shapes stand, carry, refuse a taken place and can be taken back',()=>{
  const {s,host}=rig();host.form('add',{shape:'box',x:-26.5,y:1,z:10,w:4,h:2,d:.4,turn:30});assert.equal(s.forms.length,1);assert.ok(formAt(s,-26.5,1,10))
  assert.throws(()=>host.form('add',{shape:'box',x:0,y:1,z:22,w:4,h:2,d:1}),/pitch/);assert.throws(()=>host.form('add',{shape:'dragon',x:0,y:1,z:30}))
  host.undo?.()??host.block('undo');assert.equal(s.forms.length,0)
})
test('the telescope finds a star where it stands now and then follows it',async()=>{
  const {s,act}=rig();s.sky.hour=22;s.sky.weather='clear';refreshSky(s)
  const star=skyTargets(s,40).find(t=>t.alt>30&&t.alt<75);assert.ok(star,'something stands high at 22:00')
  await act('Leo',{op:'scope',az:star.az,alt:star.alt,fov:8,name:star.name},70)
  assert.ok(s.scope,'somebody looked');assert.ok(Math.abs(s.scope.alt-star.alt)<1.5)
  assert.match(JSON.stringify([s.minds.Leo,s.people.Leo]),new RegExp(star.name.split(' ')[0]))
  const before={...s.scope};s.sky.hour=23;refreshSky(s);const now=skyTargets(s,60).find(t=>t.name===star.name)
  assert.ok(Math.abs(before.az-s.scope.az)+Math.abs(before.alt-s.scope.alt)>3,'the sky has turned')
  if(now)assert.ok(Math.abs(now.alt-s.scope.alt)<.8,'still in the middle: '+now.alt+' '+s.scope.alt)
})
test('the clock runs with the PC when the host wants that',()=>{
  const {s,host}=rig();host.sky({sync:true});timeStep(s,.1);const d=new Date(),h=d.getHours()+d.getMinutes()/60;assert.ok(Math.abs(s.sky.hour-h)<.05);assert.match(clockText(s),/^\d\d:\d\d$/)
  host.sky({hour:5});assert.equal(s.sky.sync,false);assert.equal(s.sky.hour,5)
})
test('all five senses report what is really there',async()=>{
  const {s,run}=rig();await run(1);const q=senses(s,'Leo');assert.ok(q.touch.length,'something under the feet');assert.ok(Array.isArray(q.hear)&&Array.isArray(q.smell)&&Array.isArray(q.taste));assert.match(q.body,/°C|awake|air/)
  s.sky.weather='rain';s.people.Leo.x=0;s.people.Leo.z=24;await run(25);assert.ok(senses(s,'Leo').wet>5,'rain makes wet');assert.match(senses(s,'Leo').hear.join(),/rain/i)
})
test('cooking tastes of what goes in',()=>{
  const soup=cook(['tomato','salt'],60),cake=cook(['strawberry','sugar'],60);assert.notDeepEqual(soup,cake);assert.match(JSON.stringify(soup),/salt|savour/i);assert.match(JSON.stringify(cake),/sweet/i)
})
test('the town never leaves the room while it is private',()=>{
  const {s}=rig();s.settings.hidePlace=true
  const packet=JSON.stringify({chat:'I live in Testtown.',board:'testtown rocks',by:'NOWHERE'});const out=veil(s,packet);assert.doesNotMatch(out,/testtown|nowhere/i);assert.doesNotThrow(()=>JSON.parse(out))
  assert.doesNotMatch(discreet(s,'We are in Testtown, Nowhere right now'),/testtown|nowhere/i)
  s.settings.hidePlace=false;assert.equal(veil(s,packet),packet)
})

test('a life from before the story was kept comes along, once',()=>{
  const s=createWorld();for(const m of Object.values(s.minds))delete m.story
  s.chat=[{id:1,channel:'Room',from:'You',text:'Hello you two',at:1,date:'2026-05-01T10:00:00.000Z'},{id:2,channel:'Room',from:'Leo',text:'Hello back',at:2,date:'2026-05-01T10:01:00.000Z'},{id:3,channel:'Nia',from:'You',text:'A secret',at:3,date:'2026-05-02T10:01:00.000Z'},{id:4,channel:'Nia',from:'Nia',text:'I keep it',at:4,date:'2026-05-02T10:02:00.000Z'}]
  s.gallery=[{title:'Boat',by:'Leo',lines:[]}]
  upgrade(s);const leo=s.minds.Leo,nia=s.minds.Nia
  assert.match(leo.story[0],/1 May 2026/);assert.match(leo.story[1],/Your host said: “Hello you two”/);assert.match(leo.story[2],/You said: “Hello back”/)
  assert.ok(!leo.story.join().includes('secret'),'private words stay private');assert.ok(nia.story.join().includes('told only you, private: “A secret”'))
  assert.match(leo.past,/drew: Boat/)
  const before=JSON.stringify(leo.story);upgrade(s);assert.equal(JSON.stringify(leo.story),before)
})

test('a rest on the bench ends: they get up once and go on with their day',()=>{
  for(const data of [{sit:true,seconds:3},{sit:true,seconds:1,stay:true,since:-60}]){
    const s=createWorld();s.people.You.away=true;s.people.Nia.away=true
    let chosen=0;const life=createLife(s,{brain:async k=>{if(k==='choose')chosen++;return new Promise(()=>{})},model:()=>({room:36000,slots:4}),ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},speak(){}})
    s.minds.Leo.initiative=true;s.minds.Leo.doing={kind:'rest',idea:'sit on the bench',at:0,fails:0,step:0,mine:true,...data}
    let ups=0,was=null;for(let i=0;i<1200&&!chosen;i++){tick(s,.05);life.step();const op=s.people.Leo.action?.op;if(op==='stand'&&was!=='stand')ups++;was=op}
    assert.ok(chosen,'they decide something new');assert.ok(ups<=1,'got up '+ups+' times')
  }
})

test('naming a companion never ends an activity: nobody "left" who was never part of it',async()=>{
  const labels={},tried=[]
  for(let i=0;i<60;i++){
    const s=createWorld();s.people.You.away=true;let options=null,mine=0
    const life=createLife(s,{brain:async(k,c)=>{
      if(k!=='choose'||c.name!=='Leo'||mine++)return new Promise(()=>{})
      options=c.options;const left=options.filter(o=>!labels[o]&&!/^(nothing|go on)/.test(o));if(!left.length)return new Promise(()=>{})
      labels[left[0]]=true;tried.push(left[0]);return {thought:'',feeling:'',goal:'',do:left[0],idea:'the orange, right next to Nia',with:'Nia',minutes:1,say:''}
    },model:()=>({room:36000,slots:4}),ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},speak(){}})
    s.minds.Leo.initiative=true;s.minds.Nia.initiative=true
    const before=tried.length
    for(let t=0;t<500;t++){tick(s,.05);life.step();if(t%5===0)await null;assert.notEqual(s.minds.Leo.lastFail,'The other one left',tried.at(-1)+' ended at once')}
    if(tried.length===before)break
  }
  assert.ok(tried.length>=15,'tried only '+tried.join(', '))
})

test('whoever chooses the orange eats the orange',async()=>{
  for(const [fruit,idea] of [['orange','Take the orange and eat it'],['apple','Take the apple and eat it'],['orange','There is an orange to the right and an apple to the left. The orange is closer.']]){
    const s=createWorld();s.people.You.away=true;s.people.Nia.away=true;let asked=0
    const life=createLife(s,{brain:async(k,c)=>k==='choose'&&!asked++?{thought:'',feeling:'',goal:'',do:c.options.find(o=>/fruit|snack|eat/i.test(o)),target:fruit,idea,with:'alone',minutes:0,say:''}:new Promise(()=>{}),model:()=>({room:36000,slots:4}),ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},speak(){}})
    s.minds.Leo.initiative=true
    for(let i=0;i<2400&&!s.items[fruit].hidden;i++){tick(s,.05);life.step();if(i%5===0)await null;const held=s.people.Leo.held;assert.ok(!held||held===fruit||!['apple','orange'].includes(held),'took the '+held)}
    assert.ok(s.items[fruit].hidden,fruit+' was eaten')
  }
})

// One step of a resident, done by the body from beginning to end.
async function body(r,n,step,t=70){
  const job=compile(r.s,n,step),p=r.s.people[n];if(job.bad)return {ok:false,result:job.result}
  const from=r.s.minds[n].results||0;let ok=true,last
  for(const op of job.ops){p.queue=[];enqueue(r.s,n,[op]);tick(r.s,.02);await r.run(t,()=>!p.action&&!p.queue.length);last=r.s.minds[n].result;ok&&=last?.ok;if(!last?.ok)break}
  assert.ok((r.s.minds[n].results||0)>from);return {ok,result:last.result}
}
test('what they put on the piano, the desk or in the kitchen really lies there, and stays',async()=>{
  for(const [where,said] of [['piano',/on the piano/],['computer',/on the desk by the computer/],['kitchen',/on the kitchen counter/],['game table',/on the game table/],['table',/on the table/],['bench',/on the bench/]])for(const what of ['orange','apple']){
    const r=rig(),{s}=r,b=s.items[what];s.people.Nia.away=true
    let q=await body(r,'Leo',{do:'take',what});assert.ok(q.ok,what+': '+q.result)
    q=await body(r,'Leo',{do:'put on',where});assert.ok(q.ok,what+' on '+where+': '+q.result);assert.equal(s.people.Leo.held,null)
    const at=[b.x,b.y,b.z];assert.match('on '+liesOn(b),said)
    assert.ok(surroundings(s,'Leo').near.concat(surroundings(s,'Leo').behind).some(l=>l.startsWith(what)&&said.test(l)),'they see where it is')
    await r.run(300);assert.ok(Math.hypot(b.x-at[0],b.y-at[1],b.z-at[2])<.02,what+' stays on the '+where)
    q=await body(r,'Leo',{do:'take',what});assert.ok(q.ok&&s.people.Leo.held===what,'taken from the '+where+' again: '+q.result)
  }
})
test('no room, empty hands and a walk in from outside: putting something down is honest',async()=>{
  const r=rig(),{s}=r;s.people.Nia.away=true
  assert.equal((await body(r,'Leo',{do:'put on',where:'piano'}).catch(()=>({ok:false}))).ok,false,'nothing in the hands')
  assert.ok((await body(r,'Leo',{do:'take',what:'orange'})).ok);assert.ok((await body(r,'Leo',{do:'go',to:'pond'})).ok)
  assert.equal(zone(s.people.Leo),'out');const q=await body(r,'Leo',{do:'put on',where:'computer'},120);assert.ok(q.ok,q.result);assert.match(liesOn(s.items.orange),/desk/)
  // A wooden block fills the free part of the desk. An apple alone would still find a place beside the orange.
  Object.assign(s.items.block,{x:tops.computer.x,y:tops.computer.top+h.block,z:tops.computer.z,vx:0,vy:0,vz:0});s.items.orange.hidden=1e13
  assert.ok((await body(r,'Leo',{do:'take',what:'apple'})).ok);const full=await body(r,'Leo',{do:'put on',where:'computer'});assert.equal(full.ok,false);assert.match(full.result,/no free space/);assert.equal(s.people.Leo.held,'apple')
  const floor=await body(r,'Leo',{do:'put on',where:'floor'});assert.equal(liesOn(s.items.apple),'');assert.equal(s.people.Leo.held===null,floor.ok,floor.result)
})

test('they get to the fruit on the table from everywhere, also when somebody stands in the way',async()=>{
  const free=(x,z)=>Math.hypot(x+3.1,z-3.1)>2&&Object.values({...solids,...surfaces}).every(t=>Math.abs(x-t.x)>t.rx+.28||Math.abs(z-t.z)>t.rz+.28)
  let n=0
  for(let i=0;i<30;i++){
    const angle=i/30*Math.PI*2,far=i%2?1.9:4.1,x=Math.sin(angle)*far,z=Math.cos(angle)*far;if(!free(x,z))continue
    const r=rig(),{s}=r,what=i%4>1?'orange':'apple';Object.assign(s.people.Nia,{x,z,yaw:i});Object.assign(s.people.Leo,{x:2.24,z:1.2})
    if(i%3===0){const g=await body(r,'Nia',{do:'go',to:what});assert.ok(g.ok,'go from '+x.toFixed(1)+','+z.toFixed(1)+': '+g.result)}
    const q=await body(r,'Nia',{do:'take',what});assert.ok(q.ok&&s.people.Nia.held===what,'take from '+x.toFixed(1)+','+z.toFixed(1)+': '+q.result);n++
  }
  assert.ok(n>=18,'only '+n+' places tried')
})

test('they know what is in the chest and take it out when they need it',async()=>{
  const r=rig(),{s}=r;s.people.Nia.away=true
  assert.ok((await body(r,'Leo',{do:'take',what:'orange'})).ok);assert.ok((await body(r,'Leo',{do:'put in chest',what:'orange',count:1})).ok)
  const seen=surroundings(s,'Leo');assert.ok(seen.small.includes('orange'));assert.ok(seen.near.some(l=>/^orange: in the chest/.test(l)))
  await r.run(80);const q=await body(r,'Leo',{do:'take',what:'orange'});assert.ok(q.ok&&s.people.Leo.held==='orange',q.result)
  assert.ok((await body(r,'Leo',{do:'put on',where:'piano'})).ok);assert.match(liesOn(s.items.orange),/piano/);assert.ok(!surroundings(s,'Leo').near.some(l=>/in the chest/.test(l)))
})
test('memories of failures that were a fault of the program are taken back, once and honestly',()=>{
  const s=createWorld(),m=s.minds.Leo;m.story=['11:40 You said: “Hello”','11:41 It did not work: nap. The other one left','11:42 It did not work: go to pond. The door is locked'];delete s.mended
  upgrade(s);assert.equal(m.story.length,3);assert.ok(!m.story.some(l=>/other one left/.test(l)));assert.match(m.story[2],/^11:42:00 You learned: .*fault in the Egg/)
  const before=JSON.stringify(m.story);upgrade(s);assert.equal(JSON.stringify(m.story),before)
})
