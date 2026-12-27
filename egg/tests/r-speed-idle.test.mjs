import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,tick} from '../web/engine.js'
import {playHands} from '../web/motion/keys.js'
import {gesture} from '../web/deskgesture.js'
import {typingKey} from '../web/deskkeys.js'
import {deskSpot} from '../web/deskstations.js'

test('a resident away from both desks does not read either desktop input or gesture',()=>{
  const s=createWorld()
  const p=s.people.Leo
  Object.assign(p,{x:0,z:0})
  s.pcs.leo.input='linux'
  const reads=[]
  for(const pc of ['leo','nia'])s.pcs[pc]=new Proxy(s.pcs[pc],{
    get(row,key){
      if(key==='input'||key==='gesture')reads.push(key)
      return row[key]
    }
  })

  for(let i=0;i<100;i++){
    p.yaw=i%2===0?0:-Math.PI/2
    playHands(s,'Leo',.015)
  }
  assert.equal(reads.length,0,'idle hand steps read '+reads.length+' input or gesture fields')
})

test('seated Linux input and Egg typing still animate at the selected desk',()=>{
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,deskSpot('nia',s))
  snapPose(s,'Leo')
  enqueue(s,'Leo',[{op:'sit',target:'nia computer'}])
  for(let i=0;i<65;i++)tick(s,.015)
  assert.equal(p.seated,'computer')

  s.pcs.nia.input='linux'
  const key=gesture(s,'nia','Leo',{op:'key',keys:'a'})
  tick(s,.015)
  assert.equal(typingKey(s,'nia')?.key,'a')
  assert.equal(p.motor.instrument,'desk')
  assert.equal(p.gait.input.until,key.until)

  const g=gesture(s,'nia','Leo',{op:'type',text:'sample sentence'})
  for(let i=0;i<10;i++)tick(s,.015)
  assert.equal(p.motor.instrument,'desk')
  assert.equal(p.gait.input.until,g.until)
  assert.equal(p.gait.keysPose.id,'nia')

  enqueue(s,'Leo',[{op:'type',pc:'nia',text:'sample words'}])
  for(let i=0;i<12;i++)tick(s,.015)
  assert.equal(s.pcs.nia.input,'egg')
  assert.equal(p.action?.op,'type')
  assert.equal(p.motor.instrument,'desk')
  assert.equal(p.gait.keysPose.id,'nia')
})
