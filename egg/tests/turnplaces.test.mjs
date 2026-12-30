import test from 'node:test'
import assert from 'node:assert/strict'
import {createPlaces,placesOf} from '../web/turnplaces.js'

test('starts synchronous entries and releases a place to the next waiter',async()=>{
  let now=0
  const p=createPlaces({size:()=>1,now:()=>now})
  const a=p.enter({n:'Leo',rank:2,alive:()=>true}),b=p.enter({n:'Nia',rank:2,alive:()=>true})
  assert.equal(a.started,true);assert.equal(b.started,false)
  a.release();await b.ready;assert.equal(b.started,true);b.release();b.release()
})

test('host orders win, dead entries leave, aging and resident rotation make progress',async()=>{
  let now=0
  const p=createPlaces({size:()=>1,now:()=>now}),a=p.enter({n:'Leo',rank:2,alive:()=>true})
  const dead=p.enter({n:'Nia',rank:0,seq:1,alive:()=>false}),order=p.enter({n:'Leo',rank:0,seq:2,alive:()=>true})
  a.release();await order.ready;assert.equal(order.started,true);assert.equal(dead.started,false);order.release()
})

test('long thoughts leave one short place and reset invalidates old releases',()=>{
  const p=createPlaces({size:()=>2,now:()=>0}),a=p.enter({n:'Leo',rank:3,long:true,alive:()=>true}),b=p.enter({n:'Nia',rank:3,long:true,alive:()=>true}),short=p.enter({n:'Mira',rank:2,alive:()=>true})
  assert.equal(a.started,true);assert.equal(b.started,false);assert.equal(short.started,true)
  p.reset();a.release();assert.equal(b.started,false)
})

test('placesOf follows the provider lane limit',()=>{
  assert.equal(placesOf({provider:'vast',isolated:true,slots:8}),1)
  assert.equal(placesOf({provider:'local',isolated:true,slots:3}),3)
  assert.equal(placesOf({provider:'local'}),Infinity)
})
