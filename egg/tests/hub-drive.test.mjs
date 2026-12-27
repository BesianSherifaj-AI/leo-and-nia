import test from 'node:test'
import assert from 'node:assert/strict'
import {car,run} from './lab/hub-car.mjs'
import {dispose,sample} from '../web/mechanics.js'
import {apply,control} from '../web/workshop.js'
import {freshGrid,put} from '../web/grid.js'
import {device,runDevices,parts} from '../web/circuits.js'
const world=()=>({time:0,things:[],items:{},people:{},grid:freshGrid()})
const read=(s,text)=>apply(s,'You',{rev:0,ops:[{op:'sheet',text}]})
test('fit m.shaft w1.shaft; fit w1.shaft w2.shaft',()=>{
  const prefix='new assembly drive; add m motor; add w1 wheel; add w2 wheel; fit m.shaft w1.shaft; '
  const r=read(world(),prefix+'fit w1.shaft w2.shaft; add b battery; power b m; wire b.plus m.in; test; save; build')
  assert.ok(r.ok,r.text)
  const [,a,b]=r.job.thing.parts
  assert.ok(Math.abs(b.at[0]-a.at[0]-.035)<1e-6)
  assert.match(r.text,/w2 sits on the other side of w1/)
  assert.match(read(world(),prefix+'fit w1.shaft w2.shaft; add w3 wheel; fit w1.shaft w3.shaft').text,/w3 sits behind w2 on the shaft of w1 \(w2\.through\)/)
  for(const name of ['wheel','tyre','propeller','windWheel','gear','waterWheel','rotor'])assert.equal(parts[name].ports.through.type,'shaft')
})
test('wire b.plus p.in, individual poles, open circuit, overload and empty',()=>{
  const prefix='new assembly tap; add b battery; add p pump; wire b.plus p.in; '
  assert.match(read(world(),prefix+'test').text,/power b p/)
  const s=world(),r=read(s,prefix+'wire b.minus p.minus; wire b.plus p.plus; test; save; build')
  assert.ok(r.ok,r.text)
  assert.match(r.text,/p.in tied to b.plus/)
  s.things.push({...r.job.thing,id:'tap',done:2})
  const d=device(s,'tap'),tick=()=>runDevices(s,.1).signals.tap
  assert.equal(tick().p.in,1)
  assert.ok(d.signals.p.amps>1)
  d.chargeJ.b=.33
  assert.equal(tick().p.in,1)
  assert.ok(d.faults.some(f=>f.code==='sag'))
  assert.equal(tick().p.in,0)
  assert.equal(d.signals.p.plus,0)
  assert.ok(d.faults.some(f=>f.code==='empty'))
})
test('one motor, one lever, two driven wheels, rear mounts, steer, wall and pickup',async t=>{
  for(const wall of [false,true]){
    const s=world(),{t:body,result}=await car(s)
    t.after(()=>dispose(s))
    assert.match(result.text,/a sits on the other side of w1/)
    if(wall)for(const x of [-33,-32])put(s,x,0,4,['stone'])
    run(s,60)
    const wheels=['w1','w2','w3','w4'],d=s.work.devices.car
    assert.ok(wheels.every(k=>sample(s).car[k].contact))
    assert.ok(control(s,'You','car','gas',-1).ok)
    let min=1,max=-1,peak=0
    run(s,300,(r,i)=>{
      const y=body.y
      if(i>=130){min=Math.min(min,y);max=Math.max(max,y)}
      peak=Math.max(peak,Math.abs(body.speedMps))
      assert.ok(Math.abs(r.w1.radSec-r.w2.radSec)<.001)
      assert.ok(Math.abs(y)<.04&&peak<1.4)
    })
    console.log(wall?'wall':'straight',{travel:4-body.z,drift:body.x+16,peak,verticalRange:max-min,speed:body.speedMps})
    if(wall){
      assert.ok(body.z>2.68&&body.z<2.8&&Math.abs(body.speedMps)<.02)
      s.people.Leo={held:'car'}
      Object.assign(s.items.car,{x:-14,y:1,z:5})
      run(s,120,()=>{
        assert.equal(d.physics,'held')
        assert.ok(Math.abs(d.pose.f.y-1.138)<.002)
      })
      console.log('held for 120 frames, 2 mm tolerance')
      assert.equal(d.physics,'held')
      assert.ok(Math.abs(d.pose.f.y-1.138)<.002)
      s.people.Leo.held=null
      run(s,5)
      assert.ok(Math.abs(body.speedMps)<.05&&body.y>.8)
      console.log('held, after release',{speedMps:body.speedMps,heightM:body.y})
      let bounce=0,landed=false
      run(s,180,()=>{
        if(body.y<.005)landed=true
        if(landed)bounce=Math.max(bounce,body.y)
      })
      console.log('landing',{landed,bounceM:bounce,groundOffsetM:body.y,speedMps:body.speedMps})
      // A drop from a metre can rebound, but less than one tyre diameter.
      assert.ok(landed&&bounce<.12&&Math.abs(body.y)<.01&&wheels.every(k=>sample(s).car[k].contact))
      continue
    }
    assert.ok(4-body.z>=5&&Math.abs(body.x+16)<.06&&max-min<.001)
    assert.ok(wheels.every(k=>sample(s).car[k].contact))
    assert.ok(sample(s).car.w1.radSec< -19)
    const torque=d.signals.w1.torqueNm
    assert.ok(torque>0&&torque===d.signals.w2.torqueNm&&2*torque<=d.signals.m.maxNm)
    for(const v of [.45,0,-.45,0]){
      const heading=body.yaw
      control(s,'You','car','turn',v)
      run(s,110)
      const r=sample(s).car.s
      if(!v){
        const centered=body.yaw
        run(s,30)
        console.log('centered yaw change in 0.5 s',body.yaw-centered)
        assert.ok(Math.abs(body.yaw-centered)<.05)
      }
      console.log('steer',v,'angle',r.angleRad,'yaw change',body.yaw-heading)
      assert.ok(v?(body.yaw-heading)*Math.sign(v)>.05:Math.abs(r.angleRad)<.08)
    }
  }
})

test('steering from matched initial speed and pose',async t=>{
  const locks=[]
  for(const sign of [-1,1]){
    const s=world(),{t:body}=await car(s)
    t.after(()=>dispose(s))
    run(s,60)
    control(s,'You','car','gas',-1)
    run(s,130)
    const heading=body.yaw
    control(s,'You','car','turn',sign*.45)
    run(s,110)
    const yaw=body.yaw-heading
    console.log('matched lock',sign,'yaw',yaw,'angle',sample(s).car.s.angleRad)
    locks.push(sample(s).car.s.angleRad)
    assert.ok(sign*yaw>.1)
  }
  assert.ok(Math.abs(locks[0]+locks[1])<.025)
})

test('release above a built slab stays upright with power still on',async t=>{
  const s=world(),{t:body}=await car(s)
  t.after(()=>dispose(s))
  s.forms=[{id:'slab',shape:'box',x:-16,y:.25,z:1.25,w:1,h:.5,d:8.5,turn:0,tilt:0,roll:0}]
  body.y=.5;s.items.car.y=.5
  run(s,60)
  control(s,'You','car','gas',-1)
  run(s,28)
  s.people.You={held:'car'};s.items.car.y+=.3
  run(s,120)
  s.people.You.held=null
  run(s,75,()=>{
    assert.ok(body.y<.81&&Math.abs(body.yaw)<.2&&Math.abs(body.speedMps)<1.4)
  })
  console.log('released on slab',body.y,body.speedMps,body.yaw)
  assert.ok(Math.abs(body.y-.5)<.01&&body.speedMps>.7)
})
test('a motor turns its wheel in the hand, stops with the lever, and the hold stays still',async t=>{
  const s=world(),{t:body}=await car(s)
  t.after(()=>dispose(s))
  s.people.You={held:'car'};Object.assign(s.items.car,{x:-16,y:1,z:4});run(s,30)
  const d=s.work.devices.car,frame={...d.pose.f},wheel={...d.pose.w1}
  assert.equal(d.physics,'held');assert.equal(sample(s).car.w1.radSec,0)
  assert.ok(control(s,'You','car','gas',-1).ok)
  run(s,60)
  const r=sample(s).car
  assert.ok(Math.abs(r.w1.radSec+20)<.1&&Math.abs(r.m.radSec+20)<.1&&Math.abs(r.w2.radSec-r.w1.radSec)<.001)
  assert.ok(d.signals.m.amps<.2,'a free wheel needs little current')
  assert.equal(r.w3.radSec,0)
  for(const k of ['x','y','z']){
    assert.ok(Math.abs(d.pose.f[k]-frame[k])<1e-5,'frame '+k);assert.ok(Math.abs(d.pose.w1[k]-wheel[k])<1e-4,'wheel '+k)
  }
  assert.ok(Math.abs(d.pose.w1.qx-wheel.qx)+Math.abs(d.pose.w1.qw-wheel.qw)>.01)
  control(s,'You','car','gas',0);run(s,90)
  assert.ok(Math.abs(sample(s).car.w1.radSec)<.01)
  assert.ok(body.y>.8)
})
