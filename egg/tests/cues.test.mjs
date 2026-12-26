// Names in brackets become places, eyes stay on what moves, and a lean comes and goes.
import test from 'node:test';import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {resolve,follow,whereIs,leanBy} from '../web/cues.js'
const cue=q=>({at:'start',seconds:2,moves:[],look:[],right:[],left:[],...q})
test('a gaze release stays a release rather than a place name',()=>{
  const {cues,missed}=resolve(createWorld(),'Leo',[cue({look:['release']})])
  assert.deepEqual(missed,[])
  assert.deepEqual(cues[0].look,['release'])
})
test('a look at somebody follows them',()=>{
  const s=createWorld(),p=s.people.Leo,{cues,missed}=resolve(s,'Leo',[cue({look:[{at:'nia'}]})])
  assert.deepEqual(missed,[]);assert.equal(cues[0].look[0].x,s.people.Nia.x)
  p.face={gaze:cues[0].look[0]};s.people.Nia.x+=2;follow(s,.05);assert.equal(p.face.gaze.x,s.people.Nia.x)
})
test('what does not exist is told and never invented',()=>{
  const s=createWorld(),{cues,missed}=resolve(s,'Leo',[cue({look:[{at:'dragon'}],right:[{point:'castle in the sky'}]})])
  assert.deepEqual(missed,['dragon','castle in the sky']);assert.deepEqual([cues[0].look,cues[0].right],[[],[]])
})
test('pointing goes towards the thing, seen from the own chest',()=>{
  const s=createWorld(),p=s.people.Leo;Object.assign(p,{x:0,z:0,yaw:0});Object.assign(s.people.Nia,{x:3,z:-3})
  const hand=resolve(s,'Leo',[cue({right:[{point:'Nia'}]})]).cues[0].right[0]
  assert.ok(hand.at[0]>.3&&hand.at[2]>.3);p.yaw=Math.PI/2
  const turned=resolve(s,'Leo',[cue({right:[{point:'Nia'}]})]).cues[0].right[0];assert.ok(turned.at[0]<0&&turned.at[2]>.3)
})
test('places of the Egg have names',()=>{const s=createWorld();for(const name of ['piano','the big board','bench','floor','host','him'])if(name!=='host'||!s.people.You.away)assert.ok(whereIs(s,'Leo',name)?.(),name)})
test('a lean moves the upper body and goes back',()=>{
  const s=createWorld(),p=s.people.Leo;leanBy(s,'Leo',{lean:{lean:-16},seconds:1},0)
  for(let i=0;i<20;i++)follow(s,.03);assert.ok(Math.abs(p.joints.torsoPitch+16)<.1)
  for(let i=0;i<60;i++)follow(s,.03);assert.equal(p.lean,undefined);assert.equal(p.joints.torsoPitch,undefined)
})
