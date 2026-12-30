import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {loadHuman} from '../web/human.js'
import {createWorld,snapPose,tick} from '../web/engine.js'
import {createMotion} from '../web/motion.js'
import {createSoft} from '../web/soft.js'
import {Matrix4,Ray,Vector3} from '../web/vendor/three.module.min.js'

// Test actual posed triangles. A covered vertex alone cannot catch a fold
// cutting across the edge between two otherwise covered vertices.
function sleeve(body,side){
  const skin=body.model.getObjectByName('Near_Skin'),shirt=body.model.getObjectByName('Near_Shirt')
  const upper=body.bones['upperarm_'+side],joint=skin.skeleton.bones.indexOf(upper),sign=side==='l'?1:-1
  const {position:p,skinIndex:j,skinWeight:w}=skin.geometry.attributes
  const points=new Map(),edges=[],cloth=new Map(),triangles=[]
  for(let i=0;i<p.count;i++){
    const x=sign*p.getX(i),y=p.getY(i)
    if(x<.19||x>.294||y<1.24||y>1.337||Math.abs(p.getZ(i))<.023)continue
    if([0,1,2,3].some(k=>j.getComponent(i,k)===joint&&w.getComponent(i,k)>.68))points.set(i,new Vector3())
  }
  assert.ok(points.size>=280)
  const index=skin.geometry.index.array
  for(let i=0;i<index.length;i++){
    const a=index[i],b=index[i%3===2?i-2:i+1]
    if(a<b&&points.has(a)&&points.has(b))edges.push([a,b])
  }
  assert.ok(edges.length>500)
  const positions=shirt.geometry.attributes.position,faces=shirt.geometry.index.array
  for(let i=0;i<faces.length;i+=3){
    const ids=[faces[i],faces[i+1],faces[i+2]]
    if(!ids.some(k=>sign*positions.getX(k)>.09&&positions.getY(k)>1.05))continue
    for(const k of ids)if(!cloth.has(k))cloth.set(k,new Vector3())
    triangles.push(ids.map(k=>cloth.get(k)))
  }
  const frame=new Matrix4(),ray=new Ray(),hit=new Vector3()
  const pose=(mesh,vertices)=>{
    for(const [i,v] of vertices)mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).applyMatrix4(frame)
  }
  // Index the posed cloth in 2 cm columns along the arm's local depth.
  const cell=x=>Math.floor(50*x)
  return name=>{
    frame.multiplyMatrices(upper.matrixWorld,skin.skeleton.boneInverses[joint]).multiply(skin.bindMatrix).invert()
    pose(skin,points);pose(shirt,cloth)
    const bins=new Map()
    for(const tri of triangles){
      const [a,b,c]=tri
      for(let x=cell(Math.min(a.x,b.x,c.x));x<=cell(Math.max(a.x,b.x,c.x));x++)
        for(let y=cell(Math.min(a.y,b.y,c.y));y<=cell(Math.max(a.y,b.y,c.y));y++){
          const key=x*1000+y
          if(!bins.has(key))bins.set(key,[])
          bins.get(key).push(tri)
        }
    }
    for(const [i,v] of points){
      ray.origin.copy(v)
      ray.direction.set(0,0,Math.sign(p.getZ(i)))
      const bin=bins.get(cell(v.x)*1000+cell(v.y))
      assert.ok(bin?.some(([a,b,c])=>ray.intersectTriangle(a,b,c,false,hit)),name+' '+side+' uncovered vertex '+i)
    }
    for(const [i,j] of edges){
      const a=points.get(i),b=points.get(j)
      ray.origin.copy(a);ray.direction.subVectors(b,a)
      const lengthSq=ray.direction.lengthSq()
      ray.direction.normalize()
      for(let x=cell(Math.min(a.x,b.x));x<=cell(Math.max(a.x,b.x));x++)
        for(let y=cell(Math.min(a.y,b.y));y<=cell(Math.max(a.y,b.y));y++)
          for(const [u,v,w] of bins.get(x*1000+y)||[]){
            if(ray.intersectTriangle(u,v,w,false,hit)&&hit.distanceToSquared(a)<lengthSq)
              assert.fail(name+' '+side+' sleeve crosses skin edge '+i+'–'+j)
          }
    }
  }
}

test('Leo’s armholes stay covered through active bilateral reaches and release',async t=>{
  const parts=[1,2].map(i=>new URL('../web/models/rig/leo.glb.'+i+'.bin',import.meta.url).href)
  t.mock.method(globalThis,'fetch',async path=>{
    const url=new URL(path)
    url.search=''
    assert.ok(parts.includes(url.href))
    return new Response(await readFile(url))
  })
  const body=await loadHuman('leo',{},{integrated:true,quality:'high'})
  t.after(()=>body.dispose())
  const {skinIndex,skinWeight}=body.model.getObjectByName('Near_Skin').geometry.attributes
  for(let i=0;i<skinWeight.count;i++){
    let total=0
    for(let k=0;k<4;k++){
      const weight=skinWeight.getComponent(i,k)
      assert.ok(weight>=0&&weight<=1&&skinIndex.getComponent(i,k)<body.skeleton.bones.length)
      total+=weight
    }
    assert.ok(Math.abs(total-1)<1e-5)
  }
  const s=createWorld(),p=s.people.Leo,dt=1/60
  s.people.Nia.away=true
  Object.assign(p,{x:0,z:2,yaw:0})
  snapPose(s,'Leo')
  const motion=createMotion(body,{defer:true}),soft=createSoft(body,{firm:true})
  const checks=['l','r'].map(side=>sleeve(body,side))
  const poses=[['rest'],['carry',.24,1,.35],['bend',.21,1.31,.26],['forward',.22,1.34,.61],
    ['spread',.75,1.32,.09],['raised',.34,1.77,.19],['low',.44,.89,.06],['release']]
  for(const [name,x,y,z] of poses){
    for(let i=0;i<45;i++){
      tick(s,dt)
      let q={...p,motor:{...p.motor}}
      // An idle palm is relaxed by settle. Mark the hands as working so the
      // reach goes through the active solver, then let both hands go again.
      if(x)for(const sign of [1,-1]){
        const side=sign===1?'right':'left'
        q[sign===1?'hand':'left']={x:p.x+sign*x,y,z:p.z-z}
        q.motor[side]={...q.motor[side],busy:true}
      }
      const info={s,name:'Leo',dt,t:s.time,alive:true}
      q=body.stand(q,info)
      motion.update(q,info);body.settle(q);motion.finish(q,info)
      soft.update(dt,q,info);body.update(dt,q,info)
      body.root.updateMatrixWorld(true)
      if(i===8||i===21)for(const check of checks)check(name+' frame '+(i+1))
    }
    for(const bone of [body.bones.hand_l,body.bones.hand_r]){
      const wrist=bone.getWorldPosition(new Vector3())
      if(name==='raised')assert.ok(wrist.y>1.48)
      if(name==='forward')assert.ok(wrist.z<p.z-.4)
      if(name==='release')assert.ok(wrist.y<1)
    }
    for(const check of checks)check(name)
  }
})
