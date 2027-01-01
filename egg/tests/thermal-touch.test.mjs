import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade} from '../web/engine.js'
import {scene} from '../web/agent.js'
import {touch} from '../web/senses.js'
import {create} from '../web/world/heat.js'

const body=(id,tempC)=>({id,tempC,heatCapacityJK:100})
const hands=(s,n)=>scene(s,n).senses.touch.filter(t=>t.includes(' hand, '))
const hot=side=>'the apple in your '+side+' hand, 180 g, smooth, firm and hot'
const cold=side=>'the basketball in your '+side+' hand, 380 g, pebbled rubber, cold'

test('thermal touch follows held ids across residents, reload, swap and release',()=>{
  let s=createWorld()
  s.people.Leo.held='apple'
  s.people.Nia.heldLeft='ball'
  s.thermal=create({bodies:[body('apple',60),body('ball',3)]})
  for(let i=0;i<2;i++){
    if(i)s=upgrade(JSON.parse(JSON.stringify(s)))
    assert.deepEqual(hands(s,'Leo'),[hot('right')])
    assert.deepEqual(hands(s,'Nia'),[cold('left')])
  }
  s.people.Leo.held='ball'
  s.people.Nia.heldLeft='apple'
  assert.deepEqual(hands(s,'Leo'),[cold('right')])
  assert.deepEqual(hands(s,'Nia'),[hot('left')])
  s.people.Leo.held=s.people.Nia.heldLeft=null
  assert.deepEqual(hands(s,'Leo'),[])
  assert.deepEqual(hands(s,'Nia'),[])
})

test('temperature is read again at every band edge without changing the material',()=>{
  const s=createWorld()
  s.people.Leo.held='spray'
  s.thermal=create({bodies:[body('spray',0)]})
  for(const [temp,label] of [[9.999,'cold'],[10,'cool'],[24.999,'cool'],[25,'warm'],[39.999,'warm'],[40,'hot']]){
    s.thermal.bodies[0].tempC=temp
    assert.ok(touch(s,'Leo').includes('the spray in your right hand, 280 g, '+label+' metal that rattles'))
  }
})

test('unbound objects, malformed heat and legacy saves keep the original wording',()=>{
  const s=createWorld()
  s.people.Leo.held='apple'
  const original=touch(s,'Leo')
  assert.ok(original.includes('the apple in your right hand, 180 g, smooth, firm and cool'))
  for(const thermal of [null,{}, {bodies:[null]}, {bodies:[body('apple',NaN)]},
    {bodies:[body('apple',Infinity)]},{bodies:[body('apple',-300)]},
    {bodies:[body('apple',90)],links:null},{bodies:[body('apple2',90)]}]){
    s.thermal=thermal
    assert.deepEqual(touch(s,'Leo'),original)
  }
})

test('machine name, mass and trembling remain intact, food loses its conflicting default',()=>{
  const s=createWorld()
  s.people.Nia.heldLeft='tool'
  const tool={id:'tool',name:'cool motor',on:true,parts:[{color:'#b9c1c7',size:[5,5,5]}]}
  s.things.push(tool)
  const prefix='the cool motor in your left hand, about ',suffix=', and it trembles because it is running'
  assert.ok(touch(s,'Nia').includes(prefix+'500 g, cool metal'+suffix))
  s.thermal=create({bodies:[body('tool',55)]})
  assert.ok(touch(s,'Nia').includes(prefix+'500 g, hot metal'+suffix))
  tool.food={hot:0}
  assert.ok(touch(s,'Nia').includes(prefix+'300 g, hot'+suffix))
})
