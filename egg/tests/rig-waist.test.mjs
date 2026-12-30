import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Ray,Vector3} from '../web/vendor/three.module.min.js'
import {loadHuman} from '../web/human.js'

test('Nia’s shorts follow the waist while keeping the rim clear of her skin',async t=>{
  const parts=[1,2].map(i=>new URL('../web/models/rig/nia.glb.'+i+'.bin',import.meta.url).href)
  t.mock.method(globalThis,'fetch',async path=>{
    const u=new URL(path)
    u.search=''
    assert.ok(parts.includes(u.href))
    return new Response(await readFile(u))
  })
  const b=await loadHuman('nia',{},{integrated:true,quality:'high'})
  t.after(()=>b.dispose())
  const shorts=b.model.getObjectByName('Near_Pants'),skin=b.model.getObjectByName('Near_Skin')
  const p=shorts.geometry.attributes.position,rim=[]
  for(let i=0;i<p.count;i++)if(p.getY(i)>.982)rim.push(i)
  assert.equal(rim.length,48)
  const front=rim.filter(i=>p.getZ(i)>.14),back=rim.filter(i=>p.getZ(i)<-.05)
  assert.ok(front.length&&back.length)
  assert.ok(Math.min(...back.map(i=>p.getY(i)))-Math.max(...front.map(i=>p.getY(i)))>.004)
  const index=skin.geometry.index.array,body=skin.geometry.attributes.position
  const faces=[],points=new Map()
  for(let i=0;i<index.length;i+=3){
    const ids=[index[i],index[i+1],index[i+2]]
    if(!ids.some(k=>Math.abs(body.getY(k)-.988)<.06&&Math.abs(body.getX(k))<.19))continue
    for(const k of ids)if(!points.has(k))points.set(k,new Vector3())
    faces.push(ids.map(k=>points.get(k)))
  }
  // Inward rays catch both floating and sunken edges. A ray from inside
  // the body would only meet the opposite side, outside the gap limit.
  const ray=new Ray(),hit=new Vector3()
  for(const bend of [0,.17,-.34]){
    b.bones.spine_01.rotateX(bend)
    b.root.updateMatrixWorld(true)
    for(const [i,v] of points)skin.getVertexPosition(i,v).applyMatrix4(skin.matrixWorld)
    const ring=rim.map(i=>shorts.getVertexPosition(i,new Vector3()).applyMatrix4(shorts.matrixWorld))
    const centre=ring.reduce((a,v)=>a.add(v),new Vector3()).divideScalar(ring.length)
    for(const v of ring){
      ray.origin.copy(v)
      ray.direction.subVectors(centre,v).normalize()
      let gap=Infinity
      for(const [a,b,c] of faces)if(ray.intersectTriangle(a,b,c,false,hit))gap=Math.min(gap,hit.distanceTo(v))
      assert.ok(gap>.002&&gap<.017,'rim clearance '+gap+' m')
    }
  }
})
