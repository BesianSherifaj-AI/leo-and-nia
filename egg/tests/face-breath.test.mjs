import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {createMotion} from '../web/motion.js'
import {loadRig} from './rig.mjs'

async function sample(depth,rate){
  const body=await loadRig('leo'),solve=createMotion(body),p=createWorld().people.Leo,values=[]
  p.face={breath:true,breathDepth:depth,breathRate:rate}
  for(let i=0;i<900;i++){
    const info={dt:1/60,alive:true}
    solve.update(p,info)
    values.push(info.breathVolume)
  }
  return values.slice(240)
}

function amplitude(values){return Math.max(...values.map(Math.abs))}
function turns(values){
  let count=0,last=0
  for(const value of values){
    const sign=Math.sign(value)
    if(sign&&last&&sign!==last)count++
    if(sign)last=sign
  }
  return count
}

test('breath depth and speed ease from the neutral half scale and keep old defaults finite',async()=>{
  const shallow=await sample(.1,.5),deep=await sample(.9,.5)
  const slow=await sample(.5,.1),fast=await sample(.5,.9)
  assert.ok(amplitude(deep)>amplitude(shallow)*1.45)
  assert.ok(turns(fast)>turns(slow))
  const body=await loadRig('nia'),solve=createMotion(body),p=createWorld().people.Nia
  p.face={breath:true}
  for(let i=0;i<120;i++){
    const info={dt:1/60,alive:true}
    solve.update(p,info)
    assert.ok(Number.isFinite(info.breathVolume))
  }
  const initial={dt:1/60,alive:true}
  solve.update(p,initial)
  p.face.breath=false
  const held={dt:1/60,alive:true}
  solve.update(p,held)
  assert.equal(held.breathVolume,initial.breathVolume)
})
