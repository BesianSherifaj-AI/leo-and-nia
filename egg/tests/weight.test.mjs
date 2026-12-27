import {test} from 'node:test'
import assert from 'node:assert/strict'
import {applyImpulse,createWorld,enqueue,halt,tick,upgrade} from '../web/engine.js'
import {h} from '../web/item-spec.js'
import {freshGrid,put} from '../web/grid.js'
import {initPhysics,stepPhysics} from '../web/physics.js'
import {stepTouch,feelText} from '../web/touch.js'
import {stepFeet} from '../web/stride.js'
import {observeMuscles,muscleInfo} from '../web/muscles.js'
import {
  bodyMassKg,carryLimitKg,handLimitKg,carryLoadKg,carriedLoads,carryPace,
  massKg,materialMassKg,teamCarryLimitKg,liftFacts,teamLiftFacts,fallEnergyJ,impactEnergyJ,throwFlight
} from '../web/weight.js'

const dt=1/60

test('material volumes and tool table give finite kilogram masses',()=>{
  assert.equal(massKg('apple'),.18)
  assert.equal(massKg('pen2'),.045)
  assert.equal(massKg('piano'),240)
  assert.equal(massKg('table'),24)
  assert.equal(massKg('t17'),.3)
  assert.ok(Math.abs(materialMassKg('steel',.001)-7.85)<1e-12)
  assert.ok(Math.abs(massKg('frame',{material:'wood',size:[.1,.2,.3]})-3.9)<1e-12)
  assert.equal(massKg('explicit',{massKg:12,material:'steel',volumeM3:1}),12)
  assert.equal(massKg('bad',{material:'unknown',size:[0,1,1]}),.3)
  assert.equal(massKg('nan',{mass:NaN}),.3)
  assert.equal(materialMassKg('steel',Number.MAX_VALUE),1e9)
  assert.equal(massKg('giant',{material:'steel',size:[1e308,1e308,1e308]}),1e9)
})

test('two-hand and one-hand limits scale predictably and team capacity adds',()=>{
  const s=createWorld()
  assert.equal(bodyMassKg(s,'Leo'),70)
  assert.equal(carryLimitKg(s,'Leo'),38)
  assert.equal(handLimitKg(s,'Leo'),19)
  assert.equal(carryLimitKg(s,'Nia'),27)
  assert.equal(handLimitKg(s,'Nia'),13.5)
  s.cast.Pat={look:{size:1.2}}
  assert.ok(Math.abs(carryLimitKg(s,'Pat')-65.664)<1e-9)
  assert.equal(teamCarryLimitKg(s,['Leo','Nia']),65)
  assert.equal(teamCarryLimitKg(s,['Leo','Leo','Unknown']),38)
  s.items.load={mass:65.01}
  assert.equal(teamLiftFacts(s,['Leo','Nia'],'load').canLift,false)
  assert.ok(Math.abs(teamLiftFacts(s,['Leo','Nia'],'load').missingKg-.01)<1e-9)
})

test('measured load, brace sharing, exact half-limit pace and lift gap',()=>{
  const s=createWorld(),p=s.people.Leo
  s.items.crate={x:0,y:1,z:0,mass:19}
  p.held='crate'
  assert.equal(carryLoadKg(s,'Leo'),19)
  assert.deepEqual(carriedLoads(s,'Leo'),{right:19,left:0,total:19})
  assert.equal(carryPace(s,'Leo'),1)
  assert.equal(liftFacts(s,'Leo','crate').canLift,true)
  s.items.crate.mass=19.01
  assert.equal(carryPace(s,'Leo'),.65)
  assert.ok(Math.abs(liftFacts(s,'Leo','crate').missingKg-.01)<1e-9)
  assert.match(liftFacts(s,'Leo','crate').text,/0\.01 kg/)
  assert.equal(liftFacts(s,'Leo','crate',{both:true}).canLift,true)
  p.brace='left';s.items.crate.mass=38
  assert.deepEqual(carriedLoads(s,'Leo'),{right:19,left:19,total:38})
  assert.equal(carryLoadKg(s,'Leo'),38)
  assert.equal(carryPace(s,'Leo'),.65)
})

test('the live walk action applies the exact carry pace at the half-limit boundary',()=>{
  const begin=mass=>{
    const s=createWorld(true),p=s.people.Leo
    s.items.crate={x:0,y:1,z:0,mass};p.held='crate';p.brace='left'
    enqueue(s,'Leo',[{op:'walk',amount:1}]);tick(s,dt)
    return {s,p,pace:p.action?.pace}
  }
  assert.equal(begin(19).pace,1.55)
  assert.ok(Math.abs(begin(19.01).pace-1.55*.65)<1e-12)
})

test('stride leans against load in proportion to resident capacity',()=>{
  const s=createWorld(true),p=s.people.Leo
  stepFeet(s,'Leo',dt)
  const neutral=p.motor.lean
  p.motor.left.load=19
  stepFeet(s,'Leo',dt)
  assert.ok(p.motor.lean<neutral-.045)
})

test('falls and throws follow measured mass and 9.81 m/s2',()=>{
  assert.equal(fallEnergyJ(2,1),19.62)
  assert.equal(impactEnergyJ(2,3),9)
  const flight=throwFlight(4,1.2,2.9)
  const t=(2.9+Math.sqrt(2.9**2+2*9.81*1.2))/9.81
  assert.ok(Math.abs(flight.seconds-t)<1e-12)
  assert.ok(Math.abs(flight.rangeM-4*t)<1e-12)
})

test('touch senses publish actual carrying load and recruit muscles from it',()=>{
  const s=createWorld(true),p=s.people.Leo
  s.items.t901={x:0,y:1,z:0,material:'steel',volumeM3:.01}
  p.motor={left:{},right:{}}
  p.held='t901'
  stepTouch(s,dt)
  assert.equal(p.sense.body.loadKg,78.5)
  assert.equal(p.sense.body.limitKg,38)
  assert.equal(p.motor.right.load,78.5)
  assert.ok(p.motor.right.effort>.4)
  assert.match(feelText(s,'Leo'),/78\.5 kg/)
  assert.match(feelText(s,'Leo'),/exceeded by 40\.5 kg/)
  assert.match(feelText(s,'Leo'),/770\.1 N/)
  observeMuscles(p,dt)
  assert.match(muscleInfo(p),/right/)
  const old=structuredClone(s)
  delete old.people.Leo.sense.body.limitKg
  delete old.people.Leo.sense.body.oneHandLimitKg
  delete old.people.Leo.sense.body.overLimitKg
  assert.match(feelText(old,'Leo'),/two-hand limit 38 kg/)
  stepTouch(old,dt)
  assert.equal(old.people.Leo.sense.body.loadKg,78.5)
  assert.equal(old.people.Leo.sense.body.limitKg,38)
  p.held=null
  stepTouch(s,dt);observeMuscles(p,dt)
  assert.equal(p.sense.body.loadKg,0)
  assert.equal(p.motor.right.load,0)
})

test('over-limit grabs fail with the exact one-hand gap and falls report potential energy',()=>{
  const s=createWorld(),p=s.people.Leo
  s.items.heavy={x:p.x,y:.12,z:p.z,mass:20}
  enqueue(s,'Leo',[{op:'take',target:'heavy'}]);tick(s,dt)
  assert.equal(p.held,null)
  assert.equal(s.minds.Leo.result.ok,false)
  assert.match(s.minds.Leo.result.result,/exceeds the 19 kg one-hand limit by 1 kg/)
  applyImpulse(s,'Leo',{x:200,y:0,z:0});tick(s,dt)
  assert.ok(p.fall?.energyJ>400&&p.fall.energyJ<500)
  assert.match(feelText(s,'Leo'),/Fall energy \d+ J/)
})

test('old save at speed ten with eight residents keeps carry limits and cancels a lift cleanly',()=>{
  const s=createWorld(true),p=s.people.Leo
  s.settings.speed=10
  for(let i=0;i<5;i++){const n='Guest'+i;s.people[n]=structuredClone(p);s.minds[n]=structuredClone(s.minds.Leo)}
  delete s.minds.Leo.mood.focus;delete s.people.Leo.sense
  upgrade(s)
  assert.equal(s.minds.Leo.mood.focus,80)
  s.items.light={x:p.x,y:.12,z:p.z,mass:8}
  p.crouch=.15;enqueue(s,'Leo',[{op:'take',target:'light'}]);tick(s,dt)
  assert.equal(p.held,null);halt(s,'Leo')
  assert.equal(p.held,null);assert.equal(p.crouch,.15)
  assert.equal(carryLimitKg(s,'Leo'),38);assert.equal(carryPace(s,'Leo'),1)
})

test('coincident take shares one-hand capacity and cancellation releases both supports',()=>{
  const s=createWorld(),a=s.people.Leo,b=s.people.Nia
  Object.assign(a,{x:-.28,z:2,yaw:0});Object.assign(b,{x:.28,z:2,yaw:0})
  s.items.apple={x:0,y:h.apple,z:2,mass:30}
  enqueue(s,'Leo',[{op:'take',target:'apple'}]);enqueue(s,'Nia',[{op:'take',target:'apple'}])
  for(let i=0;i<120;i++)tick(s,dt)
  assert.equal(a.held,'apple',JSON.stringify({a:a.touch,b:b.touch,shared:s.sharedLifts,actions:[a.action,b.action],results:[s.minds.Leo.result,s.minds.Nia.result]}));assert.equal(b.held,'apple')
  // An equal split puts Nia 1.5 kg above her one-hand limit.
  for(const n of ['Leo','Nia']){
    assert.equal(carryLoadKg(s,n),30*handLimitKg(s,n)/32.5)
    assert.ok(carryLoadKg(s,n)<=handLimitKg(s,n))
  }
  assert.equal(carryLoadKg(s,'Leo')+carryLoadKg(s,'Nia'),30)
  for(let i=0;i<60;i++)tick(s,dt)
  assert.equal(s.items.apple.vx,0);assert.equal(s.items.apple.vz,0)
  halt(s,'Nia')
  assert.equal(a.held,null);assert.equal(b.held,null)
  assert.equal(carryLoadKg(s,'Leo'),0);assert.equal(carryLoadKg(s,'Nia'),0)
  assert.equal(s.sharedLifts.apple,undefined)
})

test('Rapier dynamic bodies receive material mass unless an explicit mass wins',async()=>{
  const s={grid:freshGrid(),world:[],people:{}}
  const ph=await initPhysics(s)
  try{
    const wood=ph.body('wood:sample',{shape:'box',size:[.1,.2,.3],material:'wood',x:0,y:2,z:17})
    const explicit=ph.body('explicit:sample',{shape:'box',size:[.1,.1,.1],material:'steel',mass:4})
    assert.ok(Math.abs(wood.mass()-3.9)<1e-5)
    assert.ok(Math.abs(wood.collider(0).restitution()-.22)<1e-5)
    assert.ok(Math.abs(explicit.mass()-4)<1e-5)
    for(let i=0;i<30;i++)stepPhysics(s,dt)
    assert.ok(wood.translation().y>.2&&!wood.isSleeping(),'a moving body cannot sleep in the air')
    for(let i=30;i<240;i++)stepPhysics(s,dt)
    assert.ok(wood.isSleeping(),'a settled body should sleep on support')
    stepTouch(s,dt)
  }finally{ph.dispose()}
})

test('one hundred two-item stacks settle without tunnelling or NaN',()=>{
  const s=createWorld()
  for(let row=0;row<10;row++)for(let col=0;col<10;col++){
    const i=row*10+col,x=-4+col*.8,z=14+row*.8
    s.items['block'+(1000+i)]={x,y:.15,z,vx:0,vy:0,vz:0}
    s.items['block'+(2000+i)]={x,y:.45,z,vx:0,vy:0,vz:0}
  }
  for(let i=0;i<45;i++)tick(s,dt)
  for(let row=0;row<10;row++)for(let col=0;col<10;col++){
    const i=row*10+col,b=s.items['block'+(1000+i)],top=s.items['block'+(2000+i)]
    assert.ok(Number.isFinite(b.y+top.y+b.vy+top.vy))
    assert.ok(Math.abs(b.y-h.block)<.005,'base block '+i+' sank or floated')
    assert.ok(Math.abs(top.y-3*h.block)<.005,'upper block '+i+' lost its support')
  }
})

test('a thrown ball lands at the discrete 9.81 m/s2 range and a grid wall stops a fast one',()=>{
  const s=createWorld(),ball=s.items.ball,x=13,z=15
  Object.assign(ball,{x,y:2,z,vx:3,vy:2.9,vz:0})
  const expected=throwFlight(3,2-h.ball,2.9).rangeM
  let landed=false,range=0
  for(let i=0;i<100;i++){
    const falling=ball.vy<0
    tick(s,dt)
    if(!landed&&falling&&ball.vy>0){landed=true;range=ball.x-x}
  }
  assert.ok(landed)
  assert.ok(Math.abs(range-expected)<.13,'expected '+expected+' m, got '+range+' m')

  const wall=createWorld()
  put(wall,40,0,30,['stone',0])
  const fast=wall.items.ball
  Object.assign(fast,{x:19.5,y:h.ball,z:15.25,vx:50,vy:0,vz:0})
  for(let i=0;i<5;i++)tick(wall,dt)
  assert.ok(fast.x<20.5,'ball tunneled through a half-metre stone wall')
})

test('material restitution gives rubber a larger rebound than wood',()=>{
  const s=createWorld(),rubber=s.items.ball,wood=s.items.cube
  Object.assign(rubber,{x:13,y:1,z:15,vx:0,vy:0,vz:0,material:'rubber'})
  Object.assign(wood,{x:15,y:1,z:15,vx:0,vy:0,vz:0,material:'wood'})
  let rubberUp=0,woodUp=0
  for(let i=0;i<55;i++){
    const r= rubber.vy<0,w=wood.vy<0
    tick(s,dt)
    if(r&&rubber.vy>0)rubberUp=rubber.vy
    if(w&&wood.vy>0)woodUp=wood.vy
  }
  assert.ok(rubberUp>woodUp&&woodUp>0,JSON.stringify({rubberUp,woodUp}))
})
