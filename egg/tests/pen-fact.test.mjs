// The draw text says that a pen is needed, and where this resident last saw one.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {drawSurfaceText} from '../web/agenda.js'

test('every surface needs a pen, and only their own sight says where one is',()=>{
  const s=createWorld(),text=()=>drawSurfaceText(s,'Leo')
  s.minds.Leo.map={}
  assert.match(text(),/Every drawing surface, also the easel, needs a pen from a tray\. You have seen no pen in the last 3 minutes\./)
  s.time=50;s.minds.Leo.map.pen={x:-.4,y:.73,z:-3.95,at:38,carriedBy:null}
  assert.match(text(),/You last saw a pen at the big board, 12 s ago\./)
  s.minds.Leo.map.pen.carriedBy='Nia';assert.match(text(),/You last saw a pen with Nia, 12 s ago\./)
  s.people.Leo.pocket='pen3';assert.match(text(),/You carry a pen\./)
})
test('looking at the board is what puts the pen into the text',()=>{
  const s=createWorld();s.minds.Leo.map={}
  Object.assign(s.people.Leo,{x:-.4,z:-2.4,yaw:0,pitch:-.45})
  for(let i=0;i<20;i++)tick(s,.05)
  assert.match(drawSurfaceText(s,'Leo'),/You last saw a pen at the big board, \d s ago\./)
})
