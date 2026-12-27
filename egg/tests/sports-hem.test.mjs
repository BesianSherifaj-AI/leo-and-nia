import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Scene,Vector3,Quaternion,Mesh} from '../web/vendor/three.module.min.js'
import {createWorld,snapPose,tick} from '../web/engine.js'
import {fixture,cases,pose,controller,targets} from './lab/make/gate2-poses.mjs'
import {sportsHem} from '../web/sports-hem.js'

// Use the live loader, pose corrections and both frozen, dressed body files.
// No external portrait, hair, bitmap or network transport is needed here.
async function local(request){
  const url=new URL(request.url||request)
  assert.equal(url.protocol,'file:')
  return new Response(await readFile(url))
}
const unused=()=>({meshes:[]})
const V=()=>new Vector3()

// Independent of the edge walk, locate every garment sample also present
// on the adjacent skin. UV splits must not create extra strips.
function sewn(shirt,arms){
  const points=new Map(),seen=new Set()
  const sk=arms.geometry.attributes.position,cloth=shirt.geometry.attributes.position
  const key=(p,i)=>V().fromBufferAttribute(p,i).toArray().join()
  for(let i=0;i<sk.count;i++)seen.add(key(sk,i))
  for(let i=0;i<cloth.count;i++){
    const k=key(cloth,i)
    if(seen.has(k))points.set(k,i)
  }
  return Array.from(points.values())
}

function check(shirt,hem,ids){
  const {position:p,normal:n}=hem.geometry.attributes
  const centres=[]
  for(let i=0;i<p.count;i+=4){
    const a=V().fromBufferAttribute(p,i),b=V().fromBufferAttribute(p,i+3)
    assert.ok(Math.abs(a.distanceTo(b)-.008)<1e-6,'8 mm between the two folded returns')
    const c=V().fromBufferAttribute(p,i+1),d=V().fromBufferAttribute(p,i+2)
    assert.ok(c.distanceTo(a)>.003&&d.distanceTo(b)>.003,'both sides have depth')
    centres.push(c.lerp(d,.5))
    for(let j=0;j<4;j++)assert.ok(Math.abs(V().fromBufferAttribute(n,i+j).length()-1)<1e-5)
  }
  // Compare against Three's own CPU skinning, after both skeletal and
  // corrective deformation. Include the turned edge of the shorts.
  for(const i of ids){
    const q=shirt.getVertexPosition(i,V())
    assert.ok(centres.some(c=>c.distanceToSquared(q)<.0041**2),'the trim stays on the sewn boundary')
  }
}

// Include the last, posed-space correction in the measured lift. The
// hook sees the same two channels the material adds before skinning.
function checkLift(b,mesh){
  const {_musclea:a,_muscleb:c}=mesh.geometry.attributes
  const values=b.muscles.values,initial=values.slice(),delta=V()
  const joint=name=>V().setFromMatrixPosition(b.bones[name].matrixWorld)
  for(const [k,index] of [['_l',6],['_r',36]]){
    const fore=joint('hand'+k).sub(joint('lowerarm'+k)).normalize()
    const upper=joint('lowerarm'+k).sub(joint('upperarm'+k)).normalize()
    function sample(strength){
      values.set(initial)
      values[index]=strength
      b.root.updateMatrixWorld(true)
      const points=[]
      for(let j=0;j<a.count;j++)if(a.getW(j)===index||c.getW(j)===index){
        const q=Mesh.prototype.getVertexPosition.call(mesh,j,V())
        for(const m of [a,c])q.addScaledVector(delta.fromBufferAttribute(m,j),values[m.getW(j)])
        points.push(mesh.applyBoneTransform(j,q).applyMatrix4(mesh.matrixWorld))
      }
      return points
    }
    const base=sample(0)
    const peak=w=>sample(w).map((p,i)=>p.sub(base[i]).multiplyScalar(1000))
      .reduce((a,b)=>a.dot(fore)>b.dot(fore)?a:b)
    const full=peak(1),lift=full.dot(fore)
    const [lo,hi]=b.who==='leo'?[12,15]:[6,8]
    assert.ok(lift>=lo&&lift<=hi&&full.dot(upper)<-2,b.who+k+' posed lift '+lift)
    assert.ok(Math.abs(peak(1/3).dot(fore)-lift/3)<.16)
  }
  values.set(initial)
  b.root.updateMatrixWorld(true)
}

test('one near-only hem follows the five openings through the Studio poses',async t=>{
  t.mock.method(globalThis,'fetch',local)
  for(const [key,value] of [['self',globalThis],['ProgressEvent',class{}]]){
    if(key in globalThis)continue
    globalThis[key]=value
    t.after(()=>{delete globalThis[key]})
  }
  const pair=await fixture(new Scene(),'casual',{createHead:unused,createHair:unused,skinMaterial:null})
  for(const [index,person] of pair.entries()){
    const {b}=person,shirt=b.model.getObjectByName('Near_Shirt'),arms=b.model.getObjectByName('Near_Arms')
    const ids=sewn(shirt,arms),hem=shirt.getObjectByName('Near_Hem')
    assert.ok(hem)
    assert.equal(hem.parent,shirt)
    assert.equal(sportsHem(b.model.getObjectByName('Mid_Shirt'),arms),null)
    assert.equal(sportsHem(undefined,undefined),null)
    const g=hem.geometry
    assert.equal(g.attributes.position.count,ids.length*4)
    assert.equal(g.index.count,ids.length*18)
    assert.ok(!g.morphAttributes.position)
    let rings=0,cuffs=0
    for(let i=0;i<ids.length;i++){
      const next=g.index.getX(18*i+1)
      if(next<4*i){
        rings++
        cuffs+=g.attributes._shorts.getX(next)
      }
    }
    assert.equal(rings,5)
    assert.equal(cuffs,2)
    const source=shirt.geometry.attributes.position.array.slice(),indexOrder=shirt.geometry.index.array.slice()
    for(const entry of cases){
      pose(person,entry,index)
      check(shirt,hem,ids)
      if(entry[2]==='down')assert.equal(arms.userData.armFold.active.value,false)
      if(entry[3]===90)checkLift(b,arms)
    }
    assert.deepEqual(shirt.geometry.attributes.position.array,source)
    assert.deepEqual(shirt.geometry.index.array,indexOrder)
    for(const detail of ['mid','far','near']){
      b.setDetail(detail)
      let drawn=false
      b.root.traverseVisible(o=>{if(o===hem)drawn=true})
      assert.equal(drawn,detail==='near')
    }
    // A nearly half-turn at a single link used to flatten the raised wrist.
    const update=controller(person),s=createWorld(),name=person.n,p=s.people[name]
    Object.assign(p,{x:0,z:2,yaw:0})
    snapPose(s,name)
    const rig=arms.skeleton
    for(const op of ['down','overhead']){
      for(let i=0;i<60;i++){
        if(i<18&&op==='down')tick(s,1/60)
        update(targets(p,op,null,b),{t:i/60,dt:1/60,alive:true,s,name})
      }
      for(const side of ['_l','_r']){
        const at=k=>b.bones[k+side].getWorldPosition(V())
        if(op==='down'){
          const angle=at('hand').sub(at('lowerarm')).angleTo(at('middle_01').sub(at('hand')))*180/Math.PI
          assert.ok(angle>=10&&angle<=15,`${name} ${side} loose wrist ${angle}`)
        }
        const links=['lowerarm','lowerarm_twist','hinge_wrist','hand'].map(k=>{
          const bone=b.bones[k+side]
          return new Quaternion().setFromRotationMatrix(bone.matrixWorld.clone()
            .multiply(rig.boneInverses[rig.bones.indexOf(bone)]))
        })
        for(let j=1;j<links.length;j++){
          const angle=links[j-1].angleTo(links[j])*180/Math.PI
          assert.ok(angle<105,`${name} ${op} ${side} local roll ${angle}`)
        }
      }
    }
    let disposed=0
    g.addEventListener('dispose',()=>disposed++)
    b.dispose()
    assert.equal(disposed,1)
  }
})
