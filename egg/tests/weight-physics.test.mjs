import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createWorld,enqueue,move,tick} from '../web/engine.js'
import {freshGrid,put} from '../web/grid.js'
import {h} from '../web/item-spec.js'
import {initPhysics,stepPhysics} from '../web/physics.js'
import {gravity,massFor,materialBounce,throwFlight} from '../web/weight.js'

const dt=1/60
const run=(s,n)=>{for(let i=0;i<n;i++)tick(s,dt)}
const near=(value,expected,error)=>assert.ok(Math.abs(value-expected)<=error,`${value} is outside ${expected} ± ${error}`)

test('a live throw conserves mechanical energy until impact and bounces by material',()=>{
  const s=createWorld(),b=s.items.ball,start={x:13,y:2,z:15,vx:3,vy:2.9,vz:0}
  Object.assign(b,start,{material:'rubber'})
  const mass=massFor(s,'ball'),potential=mass*gravity*(start.y-h.ball),energy=potential+.5*mass*start.vy**2
  const flight=throwFlight(start.vx,start.y-h.ball,start.vy)
  const impactSpeed=Math.sqrt(2*energy/mass)
  for(let i=1;i<=Math.ceil(flight.seconds/dt);i++){
    tick(s,dt)
    const time=i*dt
    if(time<flight.seconds){
      near(b.y,start.y+start.vy*time-gravity*time*time/2,1e-10)
      near(mass*(gravity*(b.y-h.ball)+.5*b.vy*b.vy),energy,1e-10)
    }else{
      near(b.x-start.x,flight.rangeM,start.vx*dt+1e-8)
      const atImpact=b.vy+gravity*(time-flight.seconds)
      near(atImpact,impactSpeed*materialBounce('rubber'),1e-10)
      near((.5*mass*atImpact*atImpact)/energy,materialBounce('rubber')**2,1e-10)
    }
  }
  run(s,720)
  near(b.y,h.ball,1e-8)
  near(Math.hypot(b.vx,b.vy,b.vz),0,1e-8)
})

test('the host can jump to the bench and resumes falling after leaving it',()=>{
  const s=createWorld(),p=s.people.You
  Object.assign(p,{x:-3,z:-.8})
  s.settings.powers.jump=false
  enqueue(s,'You',[{op:'jump'}]);run(s,30)
  assert.equal(p.y,0)
  assert.match(p.touch,/turned off/)
  s.settings.powers.jump=true
  enqueue(s,'You',[{op:'jump'}]);run(s,22)
  assert.ok(p.y>.5&&p.vy>0)
  assert.ok(move(s,'You',0,-.6))
  run(s,60)
  assert.equal(p.y,.5)
  assert.ok(move(s,'You',0,.8))
  run(s,60)
  assert.equal(p.y,0)
})

test('narrow props drop beside a block and lose support when it is dug away',()=>{
  const s=createWorld(),pen=s.items.pen
  put(s,40,0,30,['stone',0])
  Object.assign(pen,{x:19.86,y:2,z:15.25,vx:0,vy:0,vz:0})
  run(s,125)
  near(pen.y,h.pen,1e-8)
  Object.assign(pen,{x:20.25,y:1.4,z:15.25,vx:0,vy:0,vz:0})
  run(s,125)
  near(pen.y,.5+h.pen,1e-8)
  put(s,40,0,30,null)
  run(s,30)
  near(pen.y,h.pen,1e-8)
})

test('one hundred three-prop stacks settle and fall when the base is removed',()=>{
  const s=createWorld(),n=100
  for(let i=0;i<n;i++)for(let j=0;j<3;j++){
    s.items['block'+(1000+3*i+j)]={x:-4+i%10*.8,y:.15+j*.34,z:14+Math.floor(i/10)*.8}
  }
  run(s,75)
  for(let i=0;i<n;i++)for(let j=0;j<3;j++){
    const b=s.items['block'+(1000+3*i+j)]
    near(b.y,.15+.3*j,1e-8)
    near(Math.hypot(b.vx,b.vy,b.vz),0,1e-8)
  }
  for(let i=0;i<n;i++)delete s.items['block'+(1000+3*i)]
  run(s,100)
  for(let i=0;i<n;i++){
    const mid=s.items['block'+(1001+3*i)],top=s.items['block'+(1002+3*i)]
    near(mid.y,.15,1e-8)
    near(top.y,.45,1e-8)
    near(Math.hypot(mid.vx,mid.vy,mid.vz,top.vx,top.vy,top.vz),0,1e-8)
  }
})

test('a prop with its centre of mass past the supporting edge falls',()=>{
  const s=createWorld()
  s.items.block1000={x:22,y:.15,z:22}
  s.items.block1001={x:22.225,y:.45,z:22}
  run(s,140)
  near(s.items.block1000.y,.15,1e-8)
  near(s.items.block1001.y,.15,1e-8)
  assert.ok(s.items.block1001.x>=22.3)
})

test('two supports hold a bridge only when their contact hull contains its centre',()=>{
  const s=createWorld()
  s.items.block1000={x:22,y:.15,z:22}
  s.items.block1001={x:22.4,y:.15,z:22}
  s.items.block1002={x:22.2,y:.45,z:22}
  s.items.block1003={x:24.72,y:.15,z:22.14}
  s.items.block1004={x:25.28,y:.15,z:22.28}
  s.items.block1005={x:25,y:.45,z:22}
  run(s,180)
  near(s.items.block1002.y,.45,1e-8)
  near(s.items.block1005.y,.15,1e-8)
})

test('a fast prop cannot cross a grid wall or a cabinet between frame samples',()=>{
  const s=createWorld(),b=s.items.ball
  put(s,40,0,30,['stone',0])
  Object.assign(b,{x:17,y:h.ball,z:15.25,vx:500,vy:0,vz:0})
  tick(s,dt)
  assert.ok(b.x<20-h.ball&&b.vx<0,JSON.stringify(b))
  const room=createWorld(),shot=room.items.ball
  Object.assign(shot,{x:-3.5,y:h.ball,z:-3.68,vx:-3000,vy:0,vz:0})
  tick(room,.002)
  assert.ok(shot.x>-4.4,'the cabinet must keep the shot on the near side')
})

test('Rapier restores unsupported sleepers, derives curved volumes and catches thin walls',async()=>{
  const p={x:12,y:4,z:17},q={x:0,y:0,z:0,w:1},v={x:0,y:0,z:0}
  const s={grid:freshGrid(),world:[],people:{},physics:{bodies:{old:{p,q,v,w:v,mass:2,sleep:true}}}}
  const ph=await initPhysics(s)
  try{
    const old=ph.body('old',{shape:'ball',radius:.1})
    const ball=ph.body('ball:steel',{shape:'ball',radius:.08,material:'steel',x:13,y:2,z:17})
    near(ball.mass(),7850*4/3*Math.PI*.08**3,1e-5)
    ph.body('wall',{type:'fixed',size:[.02,.7,1],x:22,y:.35,z:25})
    const fast=ph.body('fast',{shape:'ball',radius:.02,x:20,y:.3,z:25,save:false})
    fast.setLinvel({x:280,y:0,z:0},true)
    stepPhysics(s,dt)
    assert.ok(fast.translation().x<22,'a ball crossed the 2 cm wall')
    assert.ok(old.translation().y<4&&!old.isSleeping())
    for(let i=0;i<240;i++)stepPhysics(s,dt)
    assert.ok(old.isSleeping())
    near(old.translation().y,.1,.003)
    near(s.physics.bodies.old.mass,2,1e-6)

    ph.body('support',{type:'fixed',size:[1,1,1],x:16,y:.5,z:17})
    const top=ph.body('box',{size:[.3,.3,.3],x:16,y:1.15,z:17})
    for(let i=0;i<240;i++)stepPhysics(s,dt)
    assert.ok(top.isSleeping())
    ph.remove('support')
    for(let i=0;i<120;i++)stepPhysics(s,dt)
    near(top.translation().y,.15,.005)
  }finally{ph.dispose()}
})
