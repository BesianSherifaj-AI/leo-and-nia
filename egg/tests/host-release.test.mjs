// "Do whatever you want" is permission. It ends the host's open orders and opens none.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {releases} from '../web/orderbook.js'
import {goalFor} from '../web/life.js'
import {mind,rig} from './life-rig.js'

const s=createWorld()
test('clear releases are recognised',()=>{
  for(const text of ['I go now do whatever you want','do whatever you want','Do what you like.','You are free!','you’re free now','As you wish','It is up to you',
    'You choose','you decide','Leo, do whatever you want.','Leo and Nia, you are free to do what you want','I have to go now. Do what you want, bye!','OK, both of you can do whatever you like',
    'Do as you please until I come back','Stop that, do what you want','Bëj çfarë të duash','Leo, bëni si të doni','Je i lirë','Si të duash','vendos ti'])
    assert.equal(releases(s,'Leo',text),true,text)
})
test('a concrete task beside it stays an order',()=>{
  for(const text of ['Draw whatever you want','Go outside and do what you like','Do whatever you want with the cube','You are free to draw','You decide what to draw',
    'Do whatever you want, but first bring me the pen','Sing, then do what you want','You choose a colour and paint the wall','Don’t do whatever you want','You can’t do what you want',
    'Do you like it?','Are you free?','Do what I want','Do whatever Nia wants','Say "you are free"','Walk to the door','Come here','You are free to go outside','Vizato çfarë të duash',''])
    assert.equal(releases(s,'Leo',text),false,text)
})
test('a short answer to their own question ends nothing',()=>{
  const s=createWorld();s.time=100;s.minds.Leo.lastWords={text:'Red or blue?',at:90}
  assert.equal(releases(s,'Leo','You decide.'),false)
  assert.equal(releases(s,'Leo','Up to you'),false)
  assert.equal(releases(s,'Leo','Do whatever you want'),true)
  s.time=9000;assert.equal(releases(s,'Leo','You decide.'),true)
})
const quiet=s=>{s.settings.auto=false;for(const m of Object.values(s.minds))m.initiative=false}
const open=(s,n)=>s.minds[n].tasks.filter(q=>q.must&&['active','waiting','paused'].includes(q.status))

test('the release closes open orders, opens none and tells the resident',async()=>{
  const m=mind({hear:{kind:'talk',say:'Thanks!'}}),{s,life,run}=rig({brain:m.brain});quiet(s)
  const first=life.order('Leo',{text:'Draw a tree',goal:goalFor('draw','a tree')}),second=life.order('Leo',{text:'Clean the board',when:'later'})
  await run(1);assert.ok(open(s,'Leo').length>=1);assert.equal(s.minds.Leo.doing?.kind,'draw')
  const rows=s.minds.Leo.tasks.length
  m.asked.length=0
  life.hear('Leo','Room','I go now do whatever you want','everyone')
  assert.deepEqual(open(s,'Leo'),[]);assert.equal(s.minds.Leo.doing,null);assert.equal(s.people.Leo.action,null)
  for(const row of [first,second])assert.equal(row.result,'Released by your host')
  await run(5)
  assert.equal(s.minds.Leo.tasks.length,rows,'no new row')
  assert.deepEqual(s.minds.Leo.orders.filter(q=>q.must),[])
  const [,c]=m.asked.find(([kind])=>kind==='hear')
  assert.equal(c.must,false)
  assert.ok(c.story.some(q=>q.includes('Your host released you: you are free.')),c.story.join('\n'))
  assert.ok(!m.asked.some(([,q])=>q.must))
})
test('work of their own goes on after a release',async()=>{
  const m=mind({hear:{kind:'talk',say:''}}),{s,life,run}=rig({brain:m.brain});quiet(s)
  const {begin}=await import('../web/agenda.js')
  const a=begin(s,'Nia',{kind:'draw',idea:'a boat',mine:true,data:{log:[]}})
  life.hear('Nia','Room','do whatever you want')
  assert.equal(s.minds.Nia.doing,a)
  await run(.2);assert.equal(s.minds.Nia.doing,a)
})
test('a sleeper who was sent to bed is released without being woken',async()=>{
  const m=mind({hear:{kind:'talk',say:''}}),{s,life,run}=rig({brain:m.brain});quiet(s)
  life.order('Leo',{text:'Sleep',goal:goalFor('nap','',{data:{pick:'floor',seconds:600}})})
  await run(20);assert.ok(s.people.Leo.asleep,'asleep')
  life.hear('Leo','Room','You are free')
  await run(5);assert.ok(s.people.Leo.asleep,'still asleep');assert.deepEqual(open(s,'Leo'),[])
})
test('a viewer cannot release anybody from the host',async()=>{
  const m=mind({hear:{kind:'talk',say:''}}),{s,life,run}=rig({brain:m.brain});quiet(s)
  life.order('Leo',{text:'Draw a tree',goal:goalFor('draw','a tree')});await run(1)
  life.hear('Leo','Room','do whatever you want','Leo',null,{mode:'order',user:'Ari',text:'do whatever you want'})
  assert.equal(open(s,'Leo').some(q=>q.text==='Draw a tree'),true)
})
