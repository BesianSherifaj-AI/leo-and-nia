import {performance} from 'node:perf_hooks'
import {createWorld,snapPose} from '../../web/engine.js'
import {stepFeet} from '../../web/stride.js'
import {solveHands} from '../../web/hands.js'
import {balance,stepTouch,resolvePairs} from '../../web/touch.js'
import {constrainJoints} from '../../web/limits.js'
import {createMotion} from '../../web/motion.js'
import {movementRig} from './movement-rig.mjs'

const s=createWorld(),dt=1/60,people=[]
s.practiceRoom=true
for(const n of ['Leo','Nia']){
  const p=s.people[n],b=await movementRig(n)
  Object.assign(p,{x:n==='Leo'?-.42:.42,yaw:0,z:2})
  snapPose(s,n)
  people.push({p,n,b,m:createMotion(b),info:{s,dt,name:n,alive:true}})
}
s.people.You.away=true
function frame(i){
  s.time+=dt
  for(const {p,n} of people){
    p.z-=dt*1.35
    constrainJoints(p)
    stepFeet(s,n,dt,balance(s,n,dt))
    solveHands(s,n,dt)
  }
  resolvePairs(s,dt)
  stepTouch(s,dt)
  for(const {p,b,m,info} of people){
    info.t=s.time
    m.update(p,info);b.settle(p)
    b.root.updateMatrixWorld(true)
  }
}
for(let i=0;i<600;i++)frame(i)
const times=[]
for(let i=0;i<2000;i++){
  const start=performance.now()
  frame(i)
  times.push(performance.now()-start)
}
times.sort((a,b)=>a-b)
console.log('Two near walkers incl. worker limits, balance, contacts, hands, feet, displayed pose and rig matrices. CPU rig, no GPU, face or world tick.')
console.log('ms mean', (times.reduce((a,b)=>a+b,0)/times.length).toFixed(3),'p50',times[1000].toFixed(3),'p95',times[1900].toFixed(3),'p99',times[1980].toFixed(3),'max',times.at(-1).toFixed(3))
