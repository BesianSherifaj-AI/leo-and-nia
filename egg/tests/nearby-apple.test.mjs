import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld,enqueue,obstacleAt,owner,snapPose,tick,upgrade} from '../web/engine.js'
import {placeImported} from '../web/imports.js'

const asset={
  name:'food_apple_01',kind:'mesh',format:'mesh',bounds:[1,.8752450874538342,.9829904524363012],
  volume:.4522262793001544,surface:2.9786877311756994,sourceSize:.09756118059158325,
  triangles:7012,hash:'1a7235ab172811bf17bfa5ad298bb1f1a08c83b3fd824a5fca42d031cfcf0628',bytes:574973
}
const who='Leo',dt=.05
const deskStance={x:-5.159890553959498,z:-1.1298081964205033,yaw:-Math.PI/2}
// The settled position of the apple from the historical default nearby import.
const oldPlacement=[-5.561219409704209,0,deskStance.z]
const position=p=>[p.x,p.y,p.z]
const distance=(p,q)=>Math.hypot(...p.map((v,i)=>v-q[i]))

function deskApple(place){
  const s=createWorld()
  Object.assign(s.people[who],deskStance)
  snapPose(s,who)
  const placed=placeImported(s,who,asset,{place})
  assert.ok(placed.ok,placed.text)
  return {s:upgrade(JSON.parse(JSON.stringify(s))),id:placed.id}
}

function take(s,id){
  const p=s.people[who],item=s.items[id],start=position(p)
  let contact,travel=0
  enqueue(s,who,[{op:'take',target:id}])
  for(let i=0;i<180&&(p.action||p.queue.length);i++){
    const from=position(p),gap=distance(position(p.hand),position(item)),holder=owner(s,id)
    tick(s,dt)
    travel+=distance(from,position(p))
    assert.ok(distance(from,position(p))<=1.1*dt+1e-7,'the pickup step uses walking pace')
    assert.equal(obstacleAt(s,who,p.x,p.z,p.y,false,false,true),'','the body stays clear of obstacles')
    if(holder===null&&owner(s,id)===who)contact=gap
  }
  return {start,contact,travel,result:s.minds[who].result}
}

test('Leo takes a saved apple from the settled nearby placement at his computer',()=>{
  const {s,id}=deskApple(oldPlacement)
  const {contact,result,travel}=take(s,id)
  assert.equal(result?.ok,true,result?.result)
  assert.equal(owner(s,id),who)
  assert.ok(travel>.1,'Leo steps back to a stance that can reach the apple')
  assert.ok(contact<=.015,'ownership starts only after the solved hand touches the apple')
})

test('Leo takes an apple placed nearby at his computer',()=>{
  const {s,id}=deskApple('nearby')
  const item=s.items[id]
  assert.ok(Math.abs(item.z-deskStance.z)>.2,'nearby places the apple clear of the desk')
  const {contact,result}=take(s,id)
  assert.equal(result?.ok,true,result?.result)
  assert.equal(owner(s,id),who)
  assert.ok(contact<=.015,'ownership starts only after the solved hand touches the apple')
})

test('a blocked stance does not move Leo or let him take the saved apple',()=>{
  const {s,id}=deskApple(oldPlacement)
  const before=position(s.items[id])
  // Block the space behind Leo and to either side without intersecting him or the apple.
  s.forms.push(
    {id:'wall1',shape:'box',x:-4.86,y:1,z:deskStance.z,w:.1,h:2,d:1.6},
    {id:'wall2',shape:'box',x:-5.16,y:1,z:deskStance.z-.32,w:.4,h:2,d:.1},
    {id:'wall3',shape:'box',x:-5.16,y:1,z:deskStance.z+.32,w:.4,h:2,d:.1}
  )
  const {start,result,travel}=take(s,id)
  assert.equal(result?.ok,false,result?.result)
  assert.match(result?.result,/no room/i)
  assert.equal(travel,0)
  assert.deepEqual(position(s.people[who]),start)
  assert.deepEqual(position(s.items[id]),before)
  assert.equal(owner(s,id),null)
})

test('Leo stays where his floor pickup was interrupted when the remaining stances are blocked',()=>{
  const {s,id}=deskApple(oldPlacement)
  const p=s.people[who],start=position(p),apple=position(s.items[id])
  s.forms.push(
    {id:'wall1',shape:'box',x:-5.16,y:1,z:deskStance.z-.32,w:.4,h:2,d:.1},
    {id:'wall2',shape:'box',x:-5.16,y:1,z:deskStance.z+.32,w:.4,h:2,d:.1}
  )
  enqueue(s,who,[{op:'take',target:id}])
  for(let i=0;i<60&&distance(position(p),start)<.08;i++)tick(s,dt)
  const interrupted=position(p)
  assert.ok(distance(interrupted,start)>=.08,'Leo walked part of the way before the obstruction')
  assert.equal(owner(s,id),null)
  s.forms.push({id:'wall3',shape:'box',x:p.x+.245,y:1,z:p.z,w:.1,h:2,d:1.6})
  assert.equal(obstacleAt(s,who,p.x,p.z,p.y,false,false,true),'','the wall leaves his current stance clear')
  for(let i=0;i<180&&(p.action||p.queue.length);i++)tick(s,dt)
  assert.equal(s.minds[who].result?.ok,false)
  assert.match(s.minds[who].result?.result,/no room/i)
  assert.deepEqual(position(p),interrupted)
  assert.deepEqual(position(s.items[id]),apple)
  assert.equal(owner(s,id),null)
})
