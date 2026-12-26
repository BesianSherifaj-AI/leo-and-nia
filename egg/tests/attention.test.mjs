import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,reset} from '../web/engine.js'
import {upgrade} from '../web/activities.js'
import {put} from '../web/grid.js'
import {solids} from '../web/places.js'
import {attention,applyAttention,interrupts} from '../web/attention.js'
import {freshBody,feelIt,senses,setFeelText} from '../web/senses.js'

const view=s=>attention(s,'Leo')
const edit=(s,edits,offered=view(s))=>applyAttention(s,'Leo',edits,offered)
const choose=(s,focus)=>assert.deepEqual(edit(s,[{focus}]),[],focus)
const details=s=>view(s).detail.join(' ')
const has=(a,id)=>a.targets.some(t=>t.id===id)
function find(s,match){
  // Use only the options that the resident actually sees.
  let a=view(s)
  while(a.targets.some(t=>t.label.startsWith('Previous targets'))){
    choose(s,a.targets.find(t=>t.label.startsWith('Previous targets')).id);a=view(s)
  }
  for(;;){
    const t=a.targets.find(match)
    if(t)return t.id
    const more=a.targets.find(t=>t.label.startsWith('More targets'))
    if(!more)return null
    choose(s,more.id);a=view(s)
  }
}
function focus(s,id){
  assert.ok(find(s,t=>t.id===id),id)
  choose(s,id)
}
function room(){
  const s=createWorld(),m=s.minds.Leo,p=s.people.Leo
  s.time=80;p.sense=freshBody();p.joints.rightElbow=57
  s.people.Nia.seated='bench';s.minds.Nia.thought='private diary';s.minds.Nia.working[0]='secret pin'
  m.thought='try a glass flute'
  m.heard.push({at:79,what:'the latch clicked twice',from:{x:0,y:1,z:3}})
  for(const [id,x,what] of [['t81',.5,'blue enamel'],['t82',1.3,'red enamel']]){
    s.things.push({id,name:'cup',what,parts:[],does:[]});s.items[id]={x,y:1,z:-.3}
  }
  return s
}

test('five freely selected sources each reveal their own detail, privately',()=>{
  const s=room(),before=structuredClone(s),a=view(s)
  const cases=[['person:Nia','Seated'],['thing:t81','blue enamel'],[a.interrupts[0].id,'clicked twice'],
    ['body:rightHand','rightElbow 57°'],[a.targets.find(t=>t.id.startsWith('thought:')).id,'glass flute']]
  for(const [id,fact] of cases){
    focus(s,id)
    const a=view(s),wire=JSON.stringify(a)
    assert.equal(a.focus,id);assert.ok(a.detail.join(' ').includes(fact))
    assert.ok(a.detail.length<=4&&a.fringe.length<=3&&a.interrupts.length<=2&&a.targets.length<=15)
    for(const [,other] of cases)if(other!==fact)assert.ok(!wire.includes(other),other)
    assert.doesNotMatch(wire,/private diary|secret pin/)
  }
  choose(s,'')
  assert.deepEqual(s,before)
})

test('round-trip pages, stable identity for duplicate names, deletion during a reply',()=>{
  const s=room()
  focus(s,'thing:t82');assert.match(details(s),/red enamel/)
  const more=view(s).targets.find(t=>t.label.startsWith('More targets'))
  choose(s,more.id)
  assert.equal(view(s).focus,'thing:t82');assert.match(details(s),/red enamel/)
  assert.ok(has(view(s),'thing:t82'))
  const offered=view(s)
  s.things.reverse();s.items.t82.hidden=1
  assert.match(details(s),/Unavailable/);assert.doesNotMatch(details(s),/blue|red/)
  assert.match(edit(s,[{focus:'thing:t82'}],offered).join(),/no longer available/)
  focus(s,'thing:t81');assert.match(details(s),/blue enamel/)
  const first=view(s),id=find(s,t=>t.id==='body:head')
  assert.ok(!has(first,id));assert.match(edit(s,[{focus:id}],first).join(),/not offered/)
})

test('blindness, closed lids, turning away, and a solid wall remove visual evidence',()=>{
  const s=room(),p=s.people.Leo,m=s.minds.Leo
  focus(s,'person:Nia');const offered=view(s)
  put(s,0,3,0,['stone'])
  assert.match(details(s),/Unavailable/);assert.ok(!has(view(s),'person:Nia'))
  assert.ok(edit(s,[{focus:'person:Nia'}],offered).length)
  put(s,0,3,0,null);assert.match(details(s),/Seated/)
  p.face={lids:1};assert.match(details(s),/Unavailable/)
  p.face={head:{turn:180}};assert.match(details(s),/Unavailable/)
  p.face.head.turn=0;p.joints.headYaw=-30;p.joints.eyePitch=8
  focus(s,'body:head');assert.match(details(s),/heading 75°, pitch -10°.*headYaw -30°.*eyePitch 8°/)
  focus(s,'person:Nia');m.vision=false
  assert.match(details(s),/Unavailable/);assert.doesNotMatch(JSON.stringify(view(s)),/Seated|enamel/)
  assert.ok(!view(s).targets.some(t=>/^(thing|person):/.test(t.id)))
  assert.equal(view(s).focus,'person:Nia')
})

test('interruptions can be ignored, then followed, without any change in rest, speech or posture',()=>{
  const s=room(),m=s.minds.Leo,p=s.people.Leo
  focus(s,'body:rightHand');p.seated='bench';p.action={op:'rest',seconds:900}
  m.working[0]='my quiet note';s.time++
  const h={at:s.time,what:'a bell ringing'}
  m.heard.push(h,{...h})
  const before=structuredClone(s),a=view(s)
  assert.equal(a.interrupts.length,2);assert.notEqual(a.interrupts[0].id,a.interrupts[1].id)
  assert.deepEqual(interrupts(s,'Leo'),a.interrupts)
  assert.ok(a.interrupts.every(q=>has(a,q.id)))
  assert.equal(a.focus,'body:rightHand');assert.deepEqual(edit(s,[]),[]);assert.deepEqual(s,before)
  const id=a.interrupts[0].id
  choose(s,id);assert.match(details(s),/Heard 0s ago.*bell ringing/)
  assert.deepEqual(s.people,before.people);assert.deepEqual(s.chat,before.chat)
  assert.equal(m.working[0],'my quiet note')
  for(const other of [attention(s,'Nia'),senses(s,'Leo')])assert.doesNotMatch(JSON.stringify(other),/quiet note/)
  const offered=view(s)
  m.hearing=false;s.sky.weather='rain'
  assert.equal(interrupts(s,'Leo').length,0);assert.deepEqual(senses(s,'Leo').hear,[])
  assert.match(details(s),/Unavailable/);assert.ok(!view(s).targets.some(t=>t.id.startsWith('sound:')))
  assert.ok(edit(s,[{focus:id}],offered).length)
  m.hearing=true;s.time+=20
  assert.match(details(s),/Unavailable/);assert.ok(edit(s,[{focus:id}],offered).length)
  focus(s,'sound:rain');assert.match(details(s),/drumming/)
})

test('untruncated sounds are addressable beyond the HUD and stop when the source stops',()=>{
  const s=room()
  for(let i=0;i<45;i++)s.grid.spin[(80+i)+',0,0']={on:true}
  for(let i=0;i<10;i++)s.grid.spin[i+',0,0']={on:true}
  assert.equal(senses(s,'Leo').hear.length,8)
  focus(s,'sound:motor:9,0,0');assert.match(details(s),/motor turning/)
  s.grid.spin['9,0,0'].on=false;assert.match(details(s),/Unavailable/)
})

test('no invented contact, musical performance or reaction to a smell',()=>{
  const s=room(),p=s.people.Leo
  p.air=true;p.y=1;assert.deepEqual(senses(s,'Leo').touch,[])
  p.air=false;p.y=0
  Object.assign(p,{x:solids.piano.x,z:solids.piano.z})
  s.tune={title:'New tune',by:'Nia'}
  focus(s,'sound:piano');assert.match(details(s),/New tune/);assert.doesNotMatch(details(s),/your own hands/)
  Object.assign(p,{x:solids.garden.x,z:solids.garden.z})
  s.garden=[{seed:'lavender',grown:.9}]
  focus(s,'body:nose');assert.match(details(s),/lavender/);assert.doesNotMatch(details(s),/calm/)
  p.sense.taste={at:s.time,text:'sour orange'}
  choose(s,find(s,t=>t.id.startsWith('body:taste:')))
  assert.match(details(s),/sour orange/);s.time+=150;assert.match(details(s),/Unavailable/)
  s.minds.Leo.heard.push({at:s.time,what:'picked up block'})
  choose(s,interrupts(s,'Leo')[0].id);assert.match(details(s),/picked up block/)
})

test('felt history, reports and measured contact remain distinct and expire honestly',()=>{
  const s=room(),p=s.people.Leo,m=s.minds.Leo
  feelIt(s,'Leo','a square edge');const felt=interrupts(s,'Leo')[0]
  choose(s,felt.id);assert.match(details(s),/Felt 0s ago.*square edge/)
  assert.equal(find(s,t=>t.id.startsWith('body:contact:')),null)
  s.time++;m.news=[{at:s.time,text:'The printer stopped.'}]
  choose(s,interrupts(s,'Leo')[0].id);assert.match(details(s),/World report.*printer stopped/)
  p.sense.body={contacts:[{part:'left hand',other:'cup',heat:'cool',forceN:4.3}],fatigue:{},loadKg:.52,balance:'stable'}
  setFeelText((s,n)=>s.people[n].sense.body?.contacts.length?'My left hand touches a cup.':'')
  try{assert.match(senses(s,'Leo').touch.join(),/touches a cup/)}finally{setFeelText(()=> '')}
  const id=find(s,t=>t.id.startsWith('body:contact:'))
  choose(s,id);assert.match(details(s),/left hand against cool cup.*4.3 N/)
  const offered=view(s);p.sense.body.contacts[0].other='table'
  assert.match(details(s),/Unavailable/);assert.ok(edit(s,[{focus:id}],offered).length)
  p.sense.body.contacts=[];s.time+=30
  assert.deepEqual(interrupts(s,'Leo'),[]);assert.ok(!has(view(s),felt.id))
})

test('four authored slots, no silent eviction, no malformed or stale changes',()=>{
  const s=room(),m=s.minds.Leo
  for(let slot=0;slot<4;slot++)assert.deepEqual(edit(s,[{slot,text:'note '+slot}]),[])
  const thought=find(s,t=>t.id.startsWith('thought:')),offered=view(s)
  assert.deepEqual(edit(s,[{focus:thought},{slot:1,text:'🌱'.repeat(120)}]),[])
  const before=structuredClone(m)
  for(const bad of [null,{},[null],[{slot:-1,text:''}],[{slot:4,text:'extra'}],[{slot:0,text:'x'.repeat(121)}],
    [{slot:1,text:'x',more:1}],[{slot:'0',text:''}],[{slot:0,text:3}],[{focus:1}],[{focus:'page:80'}],
    [{focus:''},{focus:thought}],[{slot:0,text:'a'},{slot:0,text:'b'}],[{focus:''},{slot:0,text:''},{slot:1,text:''}]]){
    assert.ok(edit(s,bad).length);assert.deepEqual(m,before)
  }
  assert.deepEqual(edit(s,undefined),[]);assert.deepEqual(m,before)
  m.thought='another idea';assert.match(details(s),/Unavailable/)
  assert.ok(edit(s,[{slot:0,text:'overwritten'},{focus:thought}],offered).length)
  assert.deepEqual(m.working,before.working)
  assert.deepEqual(edit(s,[{slot:1,text:''},{focus:''}]),[])
  assert.equal(m.focus,null);assert.deepEqual(m.working,['note 0','','note 2','note 3'])
  const a=view(s);a.working[0]='mutated snapshot';assert.equal(m.working[0],'note 0')
})

test('plain JSON, legacy upgrade, resets and HUD compatibility',()=>{
  const s=room(),m=s.minds.Leo
  for(const key of ['focus','working','pending','attentionPage'])delete m[key]
  delete s.people.Leo.sense
  const old=structuredClone(s)
  assert.deepEqual(view(s).working,['','','','']);assert.deepEqual(s,old)
  upgrade(s);assert.equal(m.focus,null);assert.deepEqual(m.pending,[])
  assert.deepEqual(edit(s,[{focus:'person:Nia'},{slot:2,text:'my string'}]),[])
  const copy=upgrade(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(view(copy),view(s));reset(copy,'Environment')
  assert.equal(view(copy).working[2],'my string')
  for(const mode of ['Minds','Everything']){
    const fresh=structuredClone(s);reset(fresh,mode)
    assert.equal(view(fresh).focus,null);assert.deepEqual(view(fresh).working,['','','',''])
  }
  const practice=createWorld({practiceRoom:true})
  assert.equal(view(practice).focus,null)
  assert.deepEqual(Object.keys(senses(practice,'Leo')),['hear','touch','smell','taste','body','warm','food','wet'])
})

test('the one-time legacy correction attributes the report without editing working memory',()=>{
  const s=room(),m=s.minds.Leo
  delete s.mended;m.story=['09:23 It did not work: sat down together. The other one left']
  upgrade(s)
  assert.equal(m.story.length,1);assert.match(m.story[0],/the system reported a fault in the Egg/)
  assert.equal(m.thought,'try a glass flute');assert.deepEqual(m.working,['','','',''])
  const fresh='09:24 It did not work: an actual failed attempt. The other one left'
  m.story.push(fresh);upgrade(s);assert.equal(m.story.at(-1),fresh)
})
