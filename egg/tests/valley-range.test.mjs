import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {compile,scene} from '../web/agent.js'
import {land,landmarks,tarn} from '../web/places.js'
import {homeTrip,zone} from '../web/nav.js'
import {freshGrid,put,cell,count,reserved} from '../web/grid.js'
import {initPhysics,stepPhysics} from '../web/physics.js'
import {god} from '../web/god.js'
import {checkForm} from '../web/forms.js'
import {phoneAction} from '../web/phone.js'
import {sightLine,ambient} from '../web/senses.js'
import {between} from '../web/remote.js'
import map,{mapDoc} from '../web/apps/map.js'

test('Walking home from 120 m behind the Egg goes around its shell and through the door',()=>{
  const s=createWorld(),p=s.people.Leo
  s.people.You.away=true
  Object.assign(p,{x:0,z:-120})
  const {metres,seconds}=homeTrip(p),info=scene(s,'Leo')
  assert.ok(info.places.includes('home'))
  assert.ok(info.where.includes(metres+' m')&&info.where.includes(seconds+' s'))
  assert.ok(metres>130&&seconds>80)
  enqueue(s,'Leo',compile(s,'Leo',{do:'go',to:'home'}).ops)
  let door=false
  while(s.time<130&&(p.queue.length||p.action)){
    tick(s,.1)
    if(Math.abs(p.z-landmarks.door.z)<.2&&Math.abs(p.x)<1)door=true
  }
  assert.ok(s.minds.Leo.result?.ok,s.minds.Leo.result?.result)
  assert.ok(door&&zone(p)==='in')
  assert.ok(Math.abs(s.time-seconds)<15)
})

test('Far map and walking instructions respect privacy and a locked door',()=>{
  const s=createWorld(),p=s.people.Leo
  assert.ok(phoneAction(s,'Leo','take').ok)
  Object.assign(p,{x:120,z:0})
  const map=phoneAction(s,'Leo','map')
  assert.match(map.text,/120\.0/)
  assert.match(map.text,/Home via door.*s on foot/)
  assert.doesNotMatch(map.text,/Nia/)
  assert.ok(s.phones.Leo.map.some(t=>t.id==='Door'&&t.z===landmarks.door.z))
  s.locked=true
  assert.match(phoneAction(s,'Leo','map').text,/locked/)
  enqueue(s,'Leo',[{op:'go',to:'home'}])
  tick(s,.1)
  assert.match(s.minds.Leo.result.result,/locked/)
  assert.equal(p.x,120)
})

test('An interaction can finish after a long walk to the new pond',()=>{
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,{x:-120,z:0})
  enqueue(s,'Leo',[{op:'examine',to:'tarn'}])
  while(s.time<165&&(p.queue.length||p.action))tick(s,.1)
  assert.ok(s.minds.Leo.result?.ok,s.minds.Leo.result?.result)
  assert.ok(s.time>110&&Math.hypot(p.x-tarn.x,p.z-tarn.z)<tarn.r+1)
})

test('Opposite half-metre cells stay distinct across rows, floors and a JSON round trip',()=>{
  const s={grid:freshGrid(),world:[]}
  const cells=[[256,0,0],[-256,0,1],[0,0,256],[0,1,-256]]
  cells.forEach((at,i)=>put(s,...at,['stone',0,0,i]))
  for(const world of [s,JSON.parse(JSON.stringify(s))]){
    assert.equal(count(world),cells.length)
    cells.forEach((at,i)=>assert.equal(cell(world,...at)[3],i))
    assert.equal(cell(world,768,0,0),undefined)
    put(world,...cells[0],null)
    assert.equal(cell(world,...cells[1])[3],1)
  }
  assert.equal(reserved(s,2*land.edge,0),'the end of the land')
})

test('World controls, custom shapes and wire interpolation retain far coordinates',()=>{
  const s=createWorld(),host=god(s,{}),x=120.125,z=-10.75
  host.flag({x,z})
  assert.deepEqual(s.flag,{x,z})
  assert.throws(()=>host.flag({x:120,z:120}),/within/)
  for(const shape of ['custom','box']){
    const f=checkForm({shape,ref:'part',x,z})
    assert.deepEqual([f.x,f.z],[x,z])
  }
  const frame=x=>JSON.parse(JSON.stringify({time:x,people:{Leo:{x,y:0,z}}}))
  assert.equal(between(frame(x),frame(x+.25),.5).people.Leo.x,x+.125)
})

test('The desktop overview fits both sides of the land and can focus on the tarn',()=>{
  const s={people:{Leo:{x:0,z:129},Nia:{x:0,z:-129}}}
  const dots=[],noop=()=>{}
  const g={beginPath:noop,fill:noop,moveTo:noop,lineTo:noop,stroke:noop,arc:(x,y,r)=>{if(r===10)dots.push([x,y])}}
  map.draw(g,null,mapDoc(s),{text:noop,panel:noop,colors:{},view3d:(x,y,w,h,draw)=>draw()})
  assert.equal(dots.length,2)
  assert.ok(dots.every(([x,y])=>x>10&&x<1397&&y>10&&y<928))
  assert.equal(mapDoc(s,'tarn').target.x,tarn.x)
})

test('The tarn reserves land while sight and water sounds stay local',()=>{
  const s=createWorld(),p=s.people.Leo
  assert.equal(reserved(s,2*tarn.x,2*tarn.z),'the pond')
  Object.assign(p,{x:tarn.x,z:tarn.z+tarn.r+1,yaw:0})
  assert.ok(ambient(s,'Leo').some(q=>q.id==='sound:tarn'))
  p.z=100
  assert.ok(!ambient(s,'Leo').some(q=>q.id==='sound:tarn'))
  assert.equal(sightLine(s,'Leo').sees({...tarn,y:1.6}),false)
})

test('Rapier floor and perimeter meet at the seam between wall panels',async()=>{
  const s={grid:freshGrid(),world:[],people:{}},ph=await initPhysics(s)
  try{
    const a=Math.PI/96,x=Math.sin(a),z=Math.cos(a)
    const ball=ph.body('seam',{shape:'ball',radius:.14,x:x*(land.edge-.7),y:.15,z:z*(land.edge-.7),friction:0})
    ball.setLinvel({x:x*3,y:0,z:z*3},true)
    for(let i=0;i<60;i++)stepPhysics(s,1/60)
    const q=ball.translation()
    assert.ok(Math.hypot(q.x,q.z)<land.edge)
    assert.ok(Math.abs(q.y-.14)<.01)
  }finally{ph.dispose()}
})
