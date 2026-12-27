import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {phoneTrial} from './lab/phone-trials.mjs'
import {world} from '../web/phoneworld.js'
import {moveThing,copyThing,editThings,undo,redo} from '../web/place.js'
import {lockArea,lockThing,setRights} from '../web/locks.js'

const who='Leo',goal={x:2,y:0,z:3}
async function room(){
  const s=createWorld()
  await phoneTrial(name=>import('../web/'+name+'.js'),s,who,{hear(){}},3)
  return s
}
const chair=s=>s.things.find(t=>t.id==='t71')
const move=(s,at)=>moveThing(s,who,'t71',at)
function suggestion(result){
  assert.equal(result.ok,false)
  const match=result.text.match(/x (-?[\d.]+), y (-?[\d.]+), z (-?[\d.]+)\.$/)
  assert.ok(match,result.text)
  return {x:+match[1],y:+match[2],z:+match[3]}
}

test('phone-3 moves the trial garden chair through the World app, with undo and redo',async()=>{
  const s=await room(),d={}
  assert.ok(world(s,who,d,'select',['t71']).ok)
  assert.ok(world(s,who,d,'move',['2','0','3']).ok)
  assert.deepEqual([chair(s).x,chair(s).y,chair(s).z],[2,0,3])
  assert.ok(undo(s,who).ok)
  assert.deepEqual([chair(s).x,chair(s).z],[1,2])
  assert.ok(redo(s,who).ok)
})

test('1.6 m boundary and pre-existing large indoor things, never buildings',async()=>{
  const s=await room()
  Object.assign(chair(s),{big:1.61,x:12})
  const rejected=move(s,{x:0,z:-1})
  assert.match(rejected.text,/1\.6/)
  assert.ok(move(s,suggestion(rejected)).ok)
  chair(s).big=1.6
  assert.ok(move(s,{x:0,z:-1}).ok)
  chair(s).big=1.8
  assert.ok(move(s,{x:0,z:-1.25}).ok)
  s.forms.push({id:'f11',shape:'box',x:14,z:8,y:.5,w:1,h:1,d:1})
  const building=moveThing(s,who,'f11',goal)
  assert.match(building.text,/Egg/)
  assert.equal(s.forms.at(-1).x,14)
  assert.ok(moveThing(s,who,'f11',suggestion(building)).ok)
})

test('spatial refusals leave the chair untouched and suggest a tested, usable position',async()=>{
  for(const [at,reason] of [[{x:1.35,z:.15},/Nia/],[{x:3.45,z:1.05},/table/],[{x:-5.45,z:.9},/piano/],[{x:6.5,z:0},/shell/],[{x:-1.2,z:-2.2},/cube/]]){
    const s=await room(),before=structuredClone(chair(s)),result=move(s,at)
    assert.match(result.text,reason)
    assert.deepEqual(chair(s),before)
    assert.ok(move(s,suggestion(result)).ok)
  }
})

test('locks still cover source, destination, ownership and editing rights',async()=>{
  const s=await room()
  assert.ok(lockArea(s,'You','site',{x:1.8,z:2.8},{x:2.2,z:3.2}).ok)
  const r=move(s,goal)
  assert.match(r.text,/site/)
  const alt=suggestion(r)
  assert.equal(Math.hypot(alt.x-goal.x,alt.z-goal.z),.75)
  assert.ok(move(s,alt).ok)
  assert.ok(lockThing(s,'You','t71').ok)
  assert.match(move(s,goal).text,/locked by You/)
  assert.ok(lockThing(s,'You','t71',false).ok)
  assert.ok(setRights(s,'You',who,false).ok)
  assert.match(move(s,goal).text,/rights/)
})

test('copies, batch conflicts, blocks and undo check the occupied destination',async()=>{
  const s=await room()
  const {id}=copyThing(s,who,'t71',goal)
  assert.ok(id)
  assert.match(move(s,goal).text,new RegExp(id))
  const at={x:0,z:-1}
  assert.equal(editThings(s,who,[{id,at},{id:'t71',at}]).ok,false)
  assert.equal(chair(s).x,1)
  s.grid.cells['0,0,-2']=['stone']
  assert.match(move(s,at).text,/blocks/)
  assert.ok(move(s,{x:0,z:1}).ok)
  s.people.Nia.x=1;s.people.Nia.z=2
  assert.equal(undo(s,who).ok,false)
  assert.equal(chair(s).x,0)
})

test('a fully locked search area gives no false suggestion and creates no history',async()=>{
  const s=await room()
  chair(s).x=15
  lockArea(s,'You','whole room',{x:-13,z:-13},{x:13,z:13})
  const result=move(s,{x:0,z:0})
  assert.equal(result.ok,false)
  assert.match(result.text,/No free spot found within 12 m/)
  assert.equal(chair(s).x,15)
  assert.equal(undo(s,who).ok,false)
})

test('shell check covers corners and the roof, and hidden objects consume no space',async()=>{
  const s=await room()
  assert.match(move(s,{x:4.4,z:4.4}).text,/shell/)
  assert.match(move(s,{...goal,y:7}).text,/shell/)
  s.items.cube={...goal,y:.26,hidden:1}
  assert.ok(move(s,goal).ok)
  assert.ok(lockArea(s,'You','source',{x:1.9,z:2.9},{x:2.1,z:3.1}).ok)
  assert.match(move(s,{x:0,z:1}).text,/source/)
})
