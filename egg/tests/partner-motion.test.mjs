import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,tick} from '../web/engine.js'
import {movementRig} from './lab/movement-rig.mjs'
import {createMotion} from '../web/motion.js'
import {readFileSync} from 'node:fs'
import {bodyPose} from '../web/bodies.js'
import {Matrix4,Vector3} from '../web/vendor/three.module.min.js'
import {segmentDistance2} from '../web/limits.js'
import {hugContact,resolvePartners} from '../web/motion/partner.js'

const names=['Leo','Nia'],dt=1/60
function pair(kind,d,pats){
  const s=createWorld()
  for(const [i,n] of names.entries()){
    Object.assign(s.people[n],{x:(i-.5)*d,z:0,yaw:(.5-i)*Math.PI})
    snapPose(s,n)
    const to=names[1-i]
    enqueue(s,n,[kind==='legacy'?{op:'highfive',target:to}:{op:'greet',kind,to,pats:i?undefined:pats}])
  }
  return s
}
const at=(r,k)=>new Vector3().setFromMatrixPosition(r.bones[k].matrixWorld)
function limbs(r){
  const arms=[]
  for(const side of ['_r','_l']){
    const e=at(r,'lowerarm'+side),w=at(r,'hand'+side)
    // Forearms taper towards the wrist crease.
    const lower=e.clone().lerp(w,.76)
    arms.push([at(r,'upperarm'+side),e,.047],[e,lower,.039],[lower,w,.023])
  }
  return arms
}
// Independently skin the upper body at the hold. A solver can hit its own
// goal perfectly while missing the other person's actual shirt or shoulder.
function surface(r){
  const bytes=readFileSync(new URL('../web/models/body-'+r.who+'.glb',import.meta.url))
  const length=bytes.readUInt32LE(12),g=JSON.parse(bytes.toString('utf8',20,20+length))
  function data(id){
    const a=g.accessors[id],v=g.bufferViews[a.bufferView]
    const Type=({5121:Uint8Array,5123:Uint16Array,5126:Float32Array})[a.componentType]
    const start=bytes.byteOffset+28+length+(v.byteOffset||0)+(a.byteOffset||0)
    return new Type(bytes.buffer,start,a.count*({VEC3:3,VEC4:4,MAT4:16})[a.type])
  }
  const skin=g.skins[0],bind=data(skin.inverseBindMatrices)
  const posed=skin.joints.map((id,i)=>new Matrix4().multiplyMatrices(
    r.bones[g.nodes[id].name].matrixWorld,new Matrix4().fromArray(bind,16*i)))
  const back=[],chest=[],shoulder=[],v=new Vector3(),temp=new Vector3()
  for(const name of ['Near_Shirt','Near_Arms']){
    const a=g.meshes.find(m=>m.name===name).primitives[0].attributes
    const pos=data(a.POSITION),joints=data(a.JOINTS_0),weights=data(a.WEIGHTS_0)
    for(let i=0;i<pos.length/3;i++){
      v.fromArray(pos,3*i)
      const h=v.y-(r.who==='leo'?1.415:1.302)
      if(h<-.20||h>.105||Math.abs(v.x)>.235)continue
      const point=new Vector3()
      for(let j=4*i;j<4*i+4;j++)if(weights[j]){
        point.addScaledVector(temp.copy(v).applyMatrix4(posed[joints[j]]),weights[j])
      }
      if(h>-.02&&v.x>.065)shoulder.push(point)
      if(name==='Near_Shirt'&&v.z<-.025)back.push(point)
      if(name==='Near_Shirt'&&v.z>.066&&Math.abs(v.x)<.14)chest.push(point)
    }
  }
  return {back,chest,shoulder}
}
const near=(points,p)=>points.reduce((d,v)=>Math.min(d,p.distanceTo(v)),Infinity)
function checkSurfaces(rigs,kind,t){
  const hug=kind==='hug',surfaces=rigs.map(surface),pads=[],wrists=[]
  for(const [i,r] of rigs.entries()){
    const points=surfaces[1-i][hug?'back':'shoulder']
    for(const k of hug?['_r','_l']:['_r']){
      const wrist=at(r,'hand'+k),elbow=at(r,'lowerarm'+k),m=r.bones['hand'+k].matrixWorld
      const palm=new Vector3(...r.marks['palm'+k]).applyMatrix4(m)
      const normal=new Vector3(...r.marks['palmNormal'+k]).transformDirection(m)
      const gap=near(points,palm),clear=near(points,wrist)
      pads.push(Math.round(1000*gap));wrists.push(Math.round(1000*clear))
      assert.ok(Math.abs(gap-.016)<.008,r.who+k+' palm to skin '+gap)
      assert.ok(clear>.018&&clear<.060,r.who+k+' wrist to skin '+clear)
      assert.ok(wrist.clone().sub(elbow).angleTo(palm.clone().sub(wrist))<1.17)
      if(hug){
        assert.ok((i?1:-1)*normal.x>.85)
        assert.ok(elbow.y<at(r,'upperarm'+k).y+.01)
      }else{
        assert.ok(normal.y<-.96&&elbow.y<wrist.y-.045)
        assert.ok(at(r,'middle_03_r').y<palm.y-.015)
      }
    }
    if(hug)assert.ok(at(r,'lowerarm_r').y>at(r,'lowerarm_l').y+.06)
  }
  t.diagnostic('palm centres to skin '+pads.join('/')+' mm, wrists '+wrists.join('/')+' mm')
  if(hug){
    // Roots face along X. Compare front surfaces at matching height and width.
    let chestGap=Infinity
    for(const a of surfaces[0].chest)for(const b of surfaces[1].chest){
      if(Math.abs(a.y-b.y)<.009&&Math.abs(a.z-b.z)<.009)chestGap=Math.min(chestGap,b.x-a.x)
    }
    t.diagnostic('chest gap '+(1000*chestGap).toFixed(1)+' mm')
    assert.ok(chestGap>-.005&&chestGap<.016)
    const [a,b]=rigs.map(r=>at(r,'head'))
    assert.ok(Math.abs(a.x-b.x)<.08&&Math.abs(a.z-b.z)>.22)
  }
}
for(const [kind,d,sizes=[1,1]] of [['handshake',.86],['high five',.86],['hug',.53],['hug',.594],
  ['hug',.58,[.98,1.02]],['hug',.55,[1.02,.98]],['shoulder touch',.58],['shoulder touch',.56,[.98,1.01]],['legacy',1.05]]){
  test(kind+' at '+d+' m meets on both production binds and releases',async t=>{
    const s=pair(kind,d),rigs=await Promise.all(names.map(movementRig)),motions=rigs.map(r=>createMotion(r))
    for(const [i,n] of names.entries()){
      s.cast[n].look.size=sizes[i]
      rigs[i].root.scale.setScalar(sizes[i])
    }
    let frames=0,error=0,armGap=Infinity,headGap=Infinity,torsoGap=Infinity
    for(let j=0;j<225;j++){
      tick(s,dt)
      const people=names.map(n=>s.people[n])
      for(const [i,p] of people.entries()){
        motions[i].update(bodyPose(p,sizes[i]),{dt,alive:false,s,name:names[i]})
        rigs[i].root.updateMatrixWorld(true)
      }
      if(j===60&&(kind==='hug'||kind==='shoulder touch'))checkSurfaces(rigs,kind,t)
      if(people.every(p=>!p.action))break
      if(!people.every(p=>p.action))continue
      const [a,b]=rigs.map(limbs)
      for(const u of a)for(const v of b)armGap=Math.min(armGap,Math.sqrt(segmentDistance2(u[0],u[1],v[0],v[1]))-u[2]-v[2])
      headGap=Math.min(headGap,at(rigs[0],'head').distanceTo(at(rigs[1],'head'))-.222)
      const [lo,hi]=['pelvis','spine_03'].map(k=>rigs.map(r=>at(r,k)))
      torsoGap=Math.min(torsoGap,Math.sqrt(segmentDistance2(lo[0],hi[0],lo[1],hi[1]))-.274)
      for(const [i,arm] of [[0,b],[1,a]]){
        const head=at(rigs[i],'head')
        for(const [from,to,r] of arm){
          torsoGap=Math.min(torsoGap,Math.sqrt(segmentDistance2(from,to,lo[i],hi[i]))-.137-r)
          headGap=Math.min(headGap,Math.sqrt(segmentDistance2(from,to,head,head))-.111-r)
        }
      }
      if(!people.every(p=>p.action.contact))continue
      const hands=[]
      for(const [i,p] of people.entries()){
        const r=rigs[i]
        for(const k of kind==='hug'?['_r','_l']:['_r']){
          const palm=new Vector3(...r.marks['palm'+k]).applyMatrix4(r.bones['hand'+k].matrixWorld)
          error=Math.max(error,palm.distanceTo(bodyPose(p,sizes[i])[k==='_r'?'hand':'left']))
          if(k==='_r')hands.push(palm)
        }
      }
      if(kind==='hug'){
        if(people.every((p,i)=>hugContact(people[1-i],p.hand)&&hugContact(people[1-i],p.left)))frames++
      }else if(kind==='shoulder touch'){
        if(people.every(p=>p.action.shoulderContact))frames++
      }else if(Math.abs(hands[0].distanceTo(hands[1])-.032)<.008)frames++
    }
    t.diagnostic('contact frames '+frames+', max palm error '+(error*1000).toFixed(2)+' mm, min arm clearance '+(armGap*1000).toFixed(2)+' mm, head '+(headGap*1000).toFixed(2)+' mm, torso '+(torsoGap*1000).toFixed(2)+' mm')
    assert.ok(frames>2&&error<.008)
    if(kind==='hug')assert.ok(frames>=90&&frames<99)
    if(kind==='shoulder touch')assert.ok(frames>=24)
    assert.ok(names.every(n=>!s.people[n].action))
    assert.ok(armGap>=0&&headGap>=0&&torsoGap>=0,JSON.stringify({armGap,headGap,torsoGap}))
    for(const n of names)assert.ok(s.minds[n].result.ok)
  })
}
test('withdrawing or occupying either hand cancels the shared constraint immediately',()=>{
  for(const kind of ['hug','shoulder touch','handshake','high five','legacy']){
    const s=pair(kind,.58),{Leo:p,Nia:q}=s.people
    const hold=kind==='hug'||kind==='shoulder touch'
    for(let i=0;i<(hold?61:22);i++)tick(s,dt)
    if(hold)assert.ok(p.action.contact&&q.action.contact)
    if(kind==='hug')q.heldLeft='pen'
    else q.action=null
    const was=structuredClone([p.hand,q.hand,p.left,q.left])
    resolvePartners(s,dt)
    assert.deepEqual([p.hand,q.hand,p.left,q.left],was)
    if(kind==='hug')assert.ok(!hugContact(q,p.hand)&&!hugContact(p,q.left))
    if(kind==='shoulder touch')assert.equal(p.action.shoulderContact,false)
  }
})

test('only the requesting partner lifts a palm to pat during a chosen hug',()=>{
  for(const count of [0,1,2]){
    const s=pair('hug',.53,count)
    let lifted=false,pats=0
    for(let i=0;i<143;i++){
      tick(s,dt)
      const {Leo:p,Nia:q}=s.people
      if(i<60)continue
      assert.ok(hugContact(p,q.hand)&&hugContact(p,q.left)&&hugContact(q,p.left))
      const up=!hugContact(q,p.hand)
      if(!lifted&&up)pats++
      lifted=up
    }
    assert.equal(pats,count)
  }
})
