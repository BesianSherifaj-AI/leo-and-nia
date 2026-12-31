// Free time, creations and audience input. No model, browser or server.
import test from 'node:test'
import assert from 'node:assert/strict'
import {housing} from '../web/engine.js'
import {addResident} from '../web/cast.js'
import {goalFor,honest} from '../web/life.js'
import {god} from '../web/god.js'
import {drawings,builds} from '../web/library.js'
import {rig,mind} from './life-rig.js'

test('viewer weather stays held across the switch until allowed or removed',async()=>{
  const {s,life,run}=rig(),host=god(s,life)
  s.settings.auto=false
  host.set('approve',true)
  const snow=life.request({kind:'weather',idea:'snow',user:'Snow fan'})
  const rain=life.request({kind:'weather',idea:'rain',user:'Rain fan'})
  const ordinary=life.request({kind:'emote',idea:'wave',user:'Wave fan',who:'Nia'})
  assert.equal(s.sky.weather,'clear')
  assert.equal(s.sky.until,0)
  host.set('approve',false)
  await run(5)
  assert.equal(s.sky.weather,'clear')
  assert.equal(s.sky.until,0)
  assert.deepEqual(s.requests.map(r=>[r.id,r.status]),[snow,rain,ordinary].map(r=>[r.id,'held']))
  life.drop(rain.id)
  life.approve(rain.id)
  assert.equal(s.sky.weather,'clear')
  life.approve(snow.id)
  assert.equal(s.sky.weather,'snow')
  assert.equal(s.sky.until,s.time+240)
  assert.deepEqual(s.requests.map(r=>r.id),[ordinary.id])
  assert.equal(s.events.filter(e=>e.kind==='weather').length,1)
  life.request({kind:'weather',idea:'clear',user:'Sun fan'})
  assert.equal(s.sky.weather,'clear')
})

test('arena votes and a stream poll winner wait for approval, even after a rush of new requests',async()=>{
  const {s,life,run}=rig(),host=god(s,life)
  s.settings.auto=false
  host.set('approve',true)
  const ballot=life.request({kind:'arena',idea:'!game basketball',user:'A fan'})
  assert.equal(s.arena?.votes?.basketball,undefined)
  life.openPoll(1);life.vote('A fan',1);await run(1.2)
  const winner=s.requests.find(r=>r.user==='chat')
  assert.equal(winner.status,'held')
  host.set('approve',false)
  for(let i=0;i<40;i++)life.request({kind:'emote',idea:'wave',user:'Fan '+i,weight:100})
  // The held game votes share one row, which is not counted among the 40.
  assert.equal(s.requests.length,41)
  assert.deepEqual(s.requests.filter(r=>r.status==='held').map(r=>r.id),[winner.id,ballot.id])
  host.set('approve',true)
  for(let i=0;i<40;i++)life.request({kind:'emote',idea:'wave',user:'Another fan '+i,weight:100})
  assert.deepEqual(s.requests.slice(0,2).map(r=>[r.id,r.status]),[[winner.id,'held'],[ballot.id,'held']])
  life.approve(ballot.id)
  assert.equal(s.arena.votes.basketball,1)
  life.approve(winner.id)
  assert.equal(winner.status,'waiting')
})

test('held cheers and game votes share a row each and never crowd out a request',async()=>{
  const {s,life}=rig(),host=god(s,life)
  s.settings.auto=false
  host.set('approve',true)
  for(let i=0;i<40;i++)life.request({kind:'arena',idea:'!cheer leo',user:'twitch:spammer'})
  assert.equal(s.requests.length,1)
  const cheers=s.requests[0]
  assert.deepEqual([cheers.idea,cheers.user,cheers.status],['!cheer leo 40','twitch:spammer','held'])
  life.request({kind:'arena',idea:'!cheer Nia',user:'twitch:amy'})
  assert.deepEqual([cheers.idea,cheers.user],['!cheer leo 40, nia 1',null])
  for(let i=0;i<60;i++)life.request({kind:'arena',idea:'!game chess',user:'twitch:fan'+i})
  life.request({kind:'arena',idea:'!game basketball',user:'twitch:fan0'})
  for(const idea of ['!cheer nobody','!game nonsense','hello'])assert.equal(life.request({kind:'arena',idea,user:'twitch:amy'}),null)
  assert.equal(s.requests.length,2)
  const votes=s.requests[1]
  assert.equal(votes.idea,'!game chess 59, basketball 1')
  const wishes=Array.from({length:40},(_,i)=>life.request({kind:'draw',idea:'a fox',user:'fan '+i}).id)
  for(const id of wishes)assert.ok(s.requests.some(r=>r.id===id),'a cheer took the place of a request')
  assert.equal(s.arena?.votes,undefined)
  // The tally survives a save, and one Allow counts all of it.
  s.requests=JSON.parse(JSON.stringify(s.requests))
  life.approve(votes.id)
  assert.deepEqual({...s.arena.votes},{chess:59,basketball:1})
  s.arena.match={players:['Leo','Nia'],phase:'play'}
  life.approve(cheers.id)
  assert.deepEqual(s.arena.cheers,[40,1])
  assert.equal(s.requests.length,40)
})
test('the row of the owner stays and comes first when kept viewer rows fill the list',()=>{
  const {s,life}=rig(),host=god(s,life)
  s.settings.auto=false
  host.set('approve',true)
  for(let i=0;i<40;i++)life.request({kind:'draw',idea:'a fox',user:'fan '+i,weight:100})
  host.set('approve',false)
  const own=life.request({kind:'draw',who:'Leo',idea:'a boat',weight:100,host:true,own:true})
  assert.equal(s.requests.length,41)
  life.request({kind:'draw',idea:'a cat',user:'late fan',weight:100})
  assert.equal(s.requests[0].id,own.id)
  assert.equal(s.requests.filter(r=>r.status==='held').length,40)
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
  for(const k of ['nothing','own steps','drawing or painting','outside build (houses, custom blocks and printer)',
    'computer (programs, games and machine workshop)','music','cook','telescope'])assert.ok(menu.includes(k),k)
  assert.ok(!menu.some(p=>drawings.some(d=>d.title===p)||builds.some(b=>b.name===p)))
  assert.ok(!menu.includes('gallery'),'an empty gallery is not offered');assert.ok(!menu.some(p=>/weather/.test(p)),'nobody can order the weather');assert.ok(s.minds.Leo.doing)
})
test('free time offers company and exploration without choosing for anyone',async()=>{
  const m=mind({choose:{do:'nothing',minutes:0}})
  const {s,run}=rig({brain:m.brain})
  s.minds.Nia.initiative=false
  s.minds.Leo.recent.push({kind:'music',at:s.time-600},{kind:'computer',at:s.time,title:'file name'},
    {kind:'draw',at:s.time,secret:true},{kind:'stretch',at:s.time})
  await run(3)
  const choices=m.asked.filter(([kind])=>kind==='choose')
  assert.equal(choices.length,1)
  const c=choices[0][1]
  assert.equal(c.name,'Leo')
  assert.deepEqual(c.recentActivities,['computer (programs, games and machine workshop)','stretch'])
  for(const label of ['look around','stretch','talk','offer a high five','nothing','walk outside',c.activityNames.computer])
    assert.ok(c.options.includes(label),label)
  assert.ok(c.sharedActivities.includes('music'))
  assert.ok(!c.sharedActivities.includes('basketball'))
  assert.ok(c.sharedActivities.every(label=>c.options.includes(label)))
  assert.equal(s.minds.Leo.doing.kind,'rest')
  assert.equal(s.minds.Nia.asks.length,0)
})
test('a voluntary visit moves to the chosen spot and requests a new observation',async()=>{
  let first=true
  const m=mind({choose:()=>{if(!first)return {do:'nothing',minutes:1}
    first=false;return {do:'look around',target:'stage'}},look:{say:'',stay:false}})
  const {s,run}=rig({brain:m.brain})
  s.minds.Nia.initiative=false
  const p=s.people.Leo,z=p.z
  await run(16)
  assert.ok(m.asked[0][1].targetsByActivity.wander.includes('stage'))
  assert.ok(p.z-z>6)
  assert.ok(m.asked.some(([kind,c])=>kind==='look'&&c.name==='Leo'))
  assert.ok(s.minds.Leo.recent.some(a=>a.kind==='wander'&&a.ok))
})
for(const accept of [false,true])test('high five requires a willing partner: '+accept,async()=>{
  const m=mind({choose:{do:'offer a high five',with:'Nia'},asked:{answer:accept?'yes, now':'no',say:''}})
  const {s,run}=rig({brain:m.brain})
  s.minds.Nia.initiative=false
  const seen=new Set()
  await run(8,()=>{for(const n of ['Leo','Nia'])if(s.people[n].action?.op==='highfive')seen.add(n)})
  assert.ok(m.asked.some(([kind,c])=>kind==='asked'&&c.name==='Nia'&&c.pair))
  assert.equal(seen.size,accept?2:0)
})
test('no social invitations are suggested while the only other resident is away',async()=>{
  const m=mind({choose:{do:'stretch'}}),{s,run}=rig({brain:m.brain})
  s.people.Nia.away=true
  s.minds.Nia.initiative=false
  await run(5)
  const c=m.asked.find(([kind])=>kind==='choose')[1]
  assert.ok(!c.options.includes('talk')&&!c.options.includes('offer a high five'))
  assert.ok(s.minds.Leo.recent.some(a=>a.kind==='stretch'&&a.ok))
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
