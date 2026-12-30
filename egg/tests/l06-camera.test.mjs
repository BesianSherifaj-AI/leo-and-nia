import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,Group,Mesh,MeshBasicMaterial,Raycaster,Vector3} from '../web/vendor/three.module.min.js'
import {clearShot,landmarkShotPoints,shotOcclusion} from '../web/scene.js'
import {landmarks,solids,stations} from '../web/places.js'
import {createOrchard} from '../web/orchard.js'
import {quarryGeometry} from '../web/quarry.js'

const v=(x,y,z)=>new Vector3(x,y,z),material=new MeshBasicMaterial()
const box=(x,y,z,w,h,d)=>{
  const m=new Mesh(new BoxGeometry(w,h,d),material)
  m.position.set(x,y,z);m.updateMatrixWorld()
  return m
}
const ray=new Raycaster()
function hit(from,to,meshes){
  const direction=to.clone().sub(from)
  ray.far=direction.length();ray.set(from,direction.normalize())
  return ray.intersectObjects(meshes,false)[0]?.object
}
function oldShot({target,distance,azimuth,elevation}){
  const r=distance*Math.cos(elevation)
  return {pos:v(r*Math.sin(azimuth),distance*Math.sin(elevation),r*Math.cos(azimuth)).add(target)}
}
test('a free shot retains its angle and a uniquely clear second height can win',()=>{
  const target=v(0,1,0),shot={target,points:[target],distance:4,fov:36,aspect:1,azimuth:.4,elevation:0}
  assert.deepEqual(clearShot(shot,()=>false).pos,oldShot(shot).pos)
  let rays=0
  const high=clearShot(shot,cam=>{rays++;return cam.position.y<2})
  assert.ok(high.pos.y>=2)
  assert.ok(rays<=16)
})

test('a partial view is scored by points in frame and a completely blocked search falls back',()=>{
  const target=v(0,1,0),points=[target,v(.5,1,0),v(-.5,1,0),v(0,6,0)]
  const shot={target,points,distance:4,fov:36,aspect:1,azimuth:0,elevation:0}
  const best=clearShot(shot,(cam,p)=>cam.position.x<2&&p!==target||p===points[2])
  assert.ok(best.pos.x>=2,'two clear points beat the single clear point at the default angle')
  let rays=0
  assert.equal(clearShot(shot,()=>{rays++;return true}),null)
  assert.equal(rays,16*3,'the out-of-frame point is never ray-tested')
})

test('the body shot sees the seated head, chest, hips and both hands past the piano',t=>{
  const p=stations.piano[0],{x,z,rx,rz}=solids.piano
  const piano=box(x,.6365,z,2*rx,1.273,2*rz),target=v(p.x,1.02,p.z)
  const points=[v(p.x,1.36,p.z),v(p.x,1.02,p.z),v(p.x,.58,p.z),v(p.x-.27,.79,p.z-.29),v(p.x-.27,.79,p.z+.29)]
  const shot={target,points,distance:4,fov:36,aspect:1,azimuth:Math.PI-p.yaw,elevation:0}
  const blocked=shotOcclusion([piano])
  const seen=from=>points.filter(point=>!hit(from,point,[piano])).length
  const original=seen(oldShot(shot).pos),chosen=clearShot(shot,blocked),clear=seen(chosen.pos)
  assert.equal(original,1,'the old body shot loses four landmarks behind the piano')
  assert.equal(clear,points.length)
  t.diagnostic(`body rays ${original}/5 → ${clear}/5; azimuth change ${Math.round((chosen.azimuth-shot.azimuth)*180/Math.PI)}°`)
})

test('the real Quarry rock rays avoid the real orchard wood',t=>{
  const {x,z}=landmarks.quarry,root=new Group(),grove=createOrchard({parent:root,quality:'medium'})
  t.after(()=>grove.dispose())
  const rock=new Mesh(quarryGeometry(),material)
  rock.position.set(x,0,z);rock.updateMatrixWorld()
  t.after(()=>rock.geometry.dispose())
  const target=v(x,1.15,z),points=landmarkShotPoints(target,true)
  const trees=grove.shotTrees([],target,15),wood=trees.filter(m=>!m.material.alphaTest)
  const shot={target,points,distance:12,fov:36,aspect:1.6,azimuth:0,elevation:.12}
  const seen=from=>points.filter(point=>hit(from,point,[...wood,rock])===rock).length
  const original=oldShot(shot).pos
  assert.equal(points.filter(point=>hit(original,point,[rock])===rock).length,5)
  assert.equal(seen(original),2,'the original orbit loses three of its rock rays to the wood')
  const chosen=clearShot(shot,shotOcclusion([...trees,rock],new Set([rock])))
  assert.equal(seen(chosen.pos),5)
  t.diagnostic(`rock rays 2/5 → 5/5; azimuth ${shot.azimuth} → ${chosen.azimuth} rad; elevation ${shot.elevation} → ${chosen.elevation} rad`)
})
