// Free time, creations and audience input. No model, browser or server.
import test from 'node:test'
import assert from 'node:assert/strict'
import {housing} from '../web/engine.js'
import {addResident} from '../web/cast.js'
import {goalFor,honest} from '../web/life.js'
import {drawings,builds} from '../web/library.js'
import {rig,mind} from './life-rig.js'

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
  for(const k of ['nothing','own steps','drawing or painting','outside build (houses, custom blocks and printer)',
    'computer (programs, games and machine workshop)','music','cook','telescope'])assert.ok(menu.includes(k),k)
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
