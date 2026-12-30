import test from 'node:test'
import assert from 'node:assert/strict'
import {mindDetails,rememberPerception} from '../web/mind-details.js'
import {createWorld} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {controls as vehicleControls} from '../web/vehicleactions.js'
import {rig} from './life-rig.js'

test('latest perception keeps its actual time and never replaces a newer one',()=>{
  const m={}
  rememberPerception(m,'saw','a blue cup',1000)
  rememberPerception(m,'heard','Leo said hello',2000)
  rememberPerception(m,'saw','an older view',1500)
  assert.deepEqual(mindDetails(m).perception,{kind:'heard',text:'Leo said hello',at:2000})
})
test('only defined steps and the scheduler-selected order are shown',()=>{
  assert.deepEqual(mindDetails({}).action,{now:'',next:''})
  assert.deepEqual(mindDetails({doing:{see:'old view'}}).perception,{kind:'noticed',text:'old view',at:null})
  const m={doing:{job:{text:'walk to the desk'},jobs:[{do:'look',to:'desk'}]},orders:[]}
  assert.deepEqual(mindDetails(m).action,{now:'walk to the desk',next:'look desk'})
  assert.deepEqual(mindDetails(m,'Come here').action,{now:'walk to the desk',next:'Come here'})
})

test('a task awaiting a plan has no current concrete action',()=>{
  assert.equal(mindDetails({doing:{kind:'task',pending:true,jobs:[]}},undefined,'A new order').action.now,'')
})

test('Now uses the running activity when there is no concrete step',()=>{
  for(const [kind,activity] of [['draw','Drawing: A sunset'],['music','Making music'],['rest','Resting'],['computer','At the computer'],['task','Look around']]){
    assert.equal(mindDetails({doing:{kind}},undefined,activity).action.now,activity)
  }
  assert.equal(mindDetails({},undefined,'On the way').action.now,'On the way')
})

test('Next shows a due owner order even while paused or engaged',()=>{
  const s=createWorld(),n='Leo',m=s.minds[n]
  let ready=false,engaged=false
  const life=createLife(s,{ready:()=>ready,demo:()=>false,engaged:()=>engaged,changed(){},brain(){assert.fail('preview sent a request')}})
  m.doing={kind:'task',jobs:[{do:'look',to:'desk'}]}
  m.orders=[{id:'w1',must:true,state:'waiting',due:s.time,given:1,text:'Come here'}]
  const paused=life.nextMindOrder(n)
  ready=true;engaged=true
  assert.deepEqual([paused,life.nextMindOrder(n)],['Come here','Come here'])
  assert.equal(m.orders[0].state,'waiting')
})

test('Next shows the due order behind the one already being heard',()=>{
  const s=createWorld(),n='Nia',m=s.minds[n]
  const life=createLife(s,{ready:()=>true,engaged:()=>false,changed(){},brain:()=>new Promise(()=>{})})
  life.hear(n,n,'Look at the desk.',n)
  assert.notEqual(life.modelState(n),'idle')
  life.hear(n,n,'Walk over to the bookshelf.',n)
  assert.equal(life.nextMindOrder(n),'Walk over to the bookshelf.')
  assert.deepEqual(m.orders.map(q=>q.state),['asked','waiting'])
})

test('an identical new model thought refreshes its timestamp',async()=>{
  let choices=0
  const {s,run}=rig({brain:async(kind,c)=>{
    if(kind==='choose'&&c.name==='Leo'){choices++;return {do:'pass',thought:'I will wait here.'}}
    return {do:'nothing',minutes:0}
  }})
  s.minds.Nia.initiative=false
  await run(3)
  const m=s.minds.Leo,first=choices
  assert.equal(m.thought,'I will wait here.')
  assert.ok(m.thoughtAt>1)
  m.thoughtAt=1
  s.time+=50
  await run(3)
  assert.ok(choices>first,'the model produced the same thought again')
  assert.ok(m.thoughtAt>1)
})

test('the Next preview respects order due times, movement holds and owner priority without changing state',()=>{
  const s=createWorld(),n='Nia',m=s.minds[n],p=s.people[n]
  const life=createLife(s,{ready:()=>true,engaged:()=>false,changed(){},brain(){assert.fail('preview sent a request')}})
  s.time=10
  m.doing={kind:'task',job:{text:'walk to the desk'},jobs:[{do:'look',to:'desk'}]}
  const order={id:'w1',must:true,state:'waiting',due:40,given:1,text:'Try driving again'}
  const ask={id:'w2',state:'waiting',due:0,given:2,text:'Would you try drawing?'}
  m.orders=[order,ask]
  const preview=()=>{
    const before=JSON.stringify({orders:m.orders,pending:m.pending,doing:m.doing,body:p.action})
    const next=mindDetails(m,life.nextMindOrder(n)).action.next
    assert.equal(JSON.stringify({orders:m.orders,pending:m.pending,doing:m.doing,body:p.action}),before)
    return next
  }
  assert.equal(preview(),'look desk')
  order.due=10.5
  assert.equal(preview(),'look desk')
  order.due=10
  assert.equal(preview(),order.text)
  m.movementGiven=2;p.action={op:'go'}
  assert.equal(preview(),'look desk')
  p.action=null
  m.orders=[ask]
  assert.equal(preview(),ask.text)
  m.orders=[order,ask]
  order.state='asked';order.due=40
  m.pending=[{item:order.id,kind:'hear',must:true,due:40}]
  assert.equal(preview(),ask.text)
  order.due=10
  m.pending[0].due=10
  assert.equal(preview(),order.text)
  m.pending.unshift({item:ask.id,kind:'hear',must:false,due:10})
  assert.equal(preview(),order.text)
})

test('a nearby horn replaces an older sight only for residents who accept it',()=>{
  const s=createWorld()
  const old={kind:'saw',text:'old sight',at:Date.now()-1000}
  for(const m of Object.values(s.minds))m.perception=old
  const {x,z}=s.people.Nia
  s.people.Leo.x=x+30
  assert.equal(vehicleControls(s,{name:'Test car',x,z},'honk'),'Sounded the horn.')
  const m=s.minds.Nia
  assert.equal(m.heard.at(-1).what,'Test car horn')
  assert.equal(mindDetails(m).perception.text,'Test car horn')
  assert.equal(s.minds.Leo.perception,old)
})
