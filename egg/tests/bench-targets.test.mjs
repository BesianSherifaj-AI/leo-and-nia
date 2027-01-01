import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {god} from '../web/god.js'
import {whereIs} from '../web/open.js'

function bench(){
  const s=createWorld(),host=god(s,{})
  host.thing('spawn','bench tool set',{x:3.45,y:.78,z:1.05,support:true})
  const target=name=>whereIs(s,'Leo',name)?.id
  const piece=kind=>s.things.find(t=>t.benchKind===kind)
  const beside=t=>Object.assign(s.people.Leo,{x:s.items[t.id].x,z:s.items[t.id].z})
  return {s,host,target,piece,beside}
}

test('block identifies the toy while the full bench name and thing ID identify the wood',()=>{
  const {target,piece,beside}=bench(),wood=piece('wood')
  beside(wood)
  assert.equal(target('block'),'block')
  assert.equal(target('the wooden block'),wood.id)
  assert.equal(target(wood.id),wood.id)
})

test('screw identifies the nearest numbered screw even when the screwdriver is closer',()=>{
  const {host,target,piece,beside}=bench(),driver=piece('driver'),first=piece('screw')
  beside(driver)
  assert.equal(target('the screw'),first.id)
  assert.equal(target('screwdriver'),driver.id)
  const second=host.thing('spawn','screw',{x:-14,z:9})
  beside(second)
  assert.equal(target('screw'),second.id)
  assert.equal(target('screw 1'),first.id)
})

test('an unrelated partial name still locates the closest matching thing',()=>{
  const {host,target,beside}=bench()
  const gadget=(name,x)=>host.thing('spawn',{name,size:'hand',parts:[{shape:'box',size:[1,1,1]}]},{x,z:9})
  const one=gadget('Copper spinner',-14),two=gadget('Garden spinner',-18)
  beside(two)
  assert.equal(target('pinn'),two.id)
  assert.equal(target('Copper spinner'),one.id)
})
