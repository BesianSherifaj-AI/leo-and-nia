import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,housing,sense,owner} from '../web/engine.js'
import {addResident} from '../web/cast.js'
import {eyePoint} from '../web/senses.js'
import {gazeAngles} from '../web/express.js'
import {h} from '../web/item-spec.js'

const pos=(x,y,z)=>({x,y,z}),round=x=>Math.round(x*100)/100,coords=p=>pos(round(p.x),round(p.y),round(p.z))
function rayDistance(a,b,p){
  let t=0,d=0
  for(const k of ['x','y','z']){t+=(p[k]-a[k])*(b[k]-a[k]);d+=(b[k]-a[k])**2}
  if(t<=0||t>=d)return Infinity
  const u=t/d
  return Math.hypot(a.x+(b.x-a.x)*u-p.x,a.y+(b.y-a.y)*u-p.y,a.z+(b.z-a.z)*u-p.z)
}
function visible(s,n,id,b){
  const a=s.people[n],eye=eyePoint(s,n),dx=b.x-eye.x,dy=b.y-eye.y,dz=b.z-eye.z,{yaw,pitch}=gazeAngles(a)
  const ahead=dx*Math.sin(yaw)-dz*Math.cos(yaw),right=dx*Math.cos(yaw)+dz*Math.sin(yaw)
  const depth=ahead*Math.cos(pitch)+dy*Math.sin(pitch),up=dy*Math.cos(pitch)-ahead*Math.sin(pitch)
  if(depth<.08||Math.abs(right)>depth*.98||Math.abs(up)>depth*.7)return false
  if(rayDistance(eye,b,a.hand)<.075||rayDistance(eye,b,a.left)<.075)return false
  for(const [who,p] of Object.entries(s.people))if(who!==n&&who!==id&&!p.away){
    for(const y of [.45,.9,1.24,1.57])if(rayDistance(eye,b,pos(p.x,p.y+y-p.crouch,p.z))<.2)return false
  }
  for(const [other,q] of Object.entries(s.items))if(other!==id&&rayDistance(eye,b,q)<h[other]*.87)return false
  if(eye.z>-3.72&&b.z<-3.73&&b.y<.68&&Math.abs(b.x)<2.2)return false
  return true
}
function referenceSense(s){
  const slots=['held','heldLeft','belt','pocket']
  for(const n of Object.keys(s.minds)){
    const m=s.minds[n],p=s.people[n];m.seen={}
    for(const [id,t] of Object.entries({...s.items,...s.people})){
      if(id===n||s.people[id]?.away||s.items[id]&&Object.values(s.people).some(q=>q.pocket===id))continue
      const b=s.people[id]?pos(t.x,t.y+1.18-t.crouch,t.z):t
      if(visible(s,n,id,b)||(s.people[id]&&visible(s,n,id,pos(t.x,t.y+1.55-t.crouch,t.z)))){
        const obs={...coords(b),at:round(s.time)}
        if(s.items[id])obs.carriedBy=owner(s,id)
        m.seen[id]=obs;m.map[id]=obs
      }
    }
    for(const [id,t] of Object.entries(m.map))if(s.time-t.at>180)delete m.map[id]
    for(const k of slots)if(p[k])m.map[p[k]]={...coords(s.items[p[k]]),at:round(s.time),carriedBy:n}
  }
}

test('cached sensor visibility matches the previous ray and occlusion rules',()=>{
  const s=createWorld();s.practiceRoom=true
  const home=housing(s)
  for(let i=3;i<=6;i++)addResident(s,'R'+i,{},home)
  let seed=713
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  for(let frame=0;frame<24;frame++){
    s.time=frame*9.5
    for(const p of Object.values(s.people)){
      p.x=(random()-.5)*7;p.z=(random()-.5)*8;p.yaw=(random()-.5)*Math.PI*2
      p.pitch=(random()-.5)*.6;p.crouch=random()*.4
    }
    for(const q of Object.values(s.items)){q.x=(random()-.5)*7;q.y=.1+random()*1.4;q.z=(random()-.5)*8}
    const expected=structuredClone(s)
    referenceSense(expected);sense(s)
    for(const n of Object.keys(s.minds))assert.deepEqual({seen:s.minds[n].seen,map:s.minds[n].map},{seen:expected.minds[n].seen,map:expected.minds[n].map},n+' frame '+frame)
  }
})
