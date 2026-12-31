import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import * as step from '../web/step-camera.js'
import * as bodies from '../web/bodies.js'

const eye=new T.Vector3(0,1.6,0),feet=new T.Vector3()
const read=file=>readFileSync(new URL('../web/'+file,import.meta.url),'utf8')
function box(x,y,z,w,h,d){
  const o=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial())
  o.position.set(x,y,z);o.updateMatrixWorld()
  return o
}
function view({pitch=0,fov=70,objects=[],eyes=eye,solid,motion,dt}={}){
  const cam=new T.PerspectiveCamera(fov,1.6,.04,100)
  cam.rotation.set(pitch,0,0,'YXZ')
  const shown=step.stepCamera(cam,eyes,objects,{feet,solid,motion,dt})
  cam.updateProjectionMatrix();cam.updateMatrixWorld()
  const ray=new T.Raycaster();step.stepAim(ray,cam)
  return {cam,ray,shown}
}
test('F1: a short arm still shows the body and an unsafe arm puts the camera at the eyes',()=>{
  for(const eyes of [eye,new T.Vector3(0,1.24,0)]){
    assert.equal(view({eyes,objects:[box(0,1.5,1.04,5,4,.1)]}).shown,true)
    const close=view({eyes,objects:[box(0,1.5,.6,5,4,.1)]})
    assert.equal(close.shown,false);assert.ok(close.cam.position.distanceTo(eyes)<.001)
  }
})
test('F2: the centre ray clears the body and the arm mirrors beside a wall',()=>{
  const torso=box(0,.95,0,.76,1.9,.64),side=box(.32,1.5,1.5,.1,4,4)
  for(const pitch of [-1.4,-.7,0,.35,1.4]){
    const {ray,shown}=view({pitch})
    assert.ok(shown);assert.equal(ray.intersectObject(torso).length,0)
  }
  assert.ok(view().cam.position.x>.38)
  assert.ok(view({objects:[side]}).cam.position.x<-.38)
})
test('F2/F3: pick visibility has no distance cap, rejects the back and respects both lines of sight',()=>{
  const {cam,ray}=view(),target=ray.ray.at(10,new T.Vector3()),wall=box(.22,1.53,target.z/2,.22,.18,.06)
  const visible=objects=>step.stepReach(eye,target,objects,undefined,ray.ray)
  assert.equal(visible([]),true)
  assert.equal(visible([wall]),false)
  assert.equal(visible([box(cam.position.x,cam.position.y,-2,.1,.1,.05)]),false)
  assert.equal(step.stepReach(eye,ray.ray.at(1,new T.Vector3()),[],undefined,ray.ray),false)
})
test('F4: pitch and wheel zoom stay independent of floor and ceiling clearance',()=>{
  for(const eyes of [eye,new T.Vector3(0,1.24,0)])for(const pitch of [.53,1,1.36,-1.36]){
    const {cam}=view({eyes,pitch,fov:42,solid:(x,y)=>y<0})
    assert.ok(Math.abs(cam.rotation.x-pitch)<1e-6)
    assert.ok(cam.position.y>=.12);assert.equal(cam.fov,42)
  }
  const clear=view({pitch:-1}),covered=view({pitch:-1,objects:[box(0,2.6,0,6,.1,6)]})
  assert.ok(covered.shown);assert.ok(covered.cam.position.y<2.5)
  assert.ok(covered.cam.position.z<clear.cam.position.z)
  assert.equal(covered.cam.rotation.x,clear.cam.rotation.x)
})
test('F9: the first standing and seated third-person frames wait for both head and throat',()=>{
  for(const eyes of [eye,new T.Vector3(0,1.24,0)]){
    const {shown}=view({eyes});assert.ok(shown)
    for(const ready of [undefined,false])assert.equal(step.stepBodyVisible(shown,ready),false)
    assert.equal(step.stepBodyVisible(shown,true),true)
    assert.equal(step.stepBodyVisible(false,true),false)
  }
  const scene=read('scene.js')
  assert.match(scene,/picture\.prepare\(avatar\.head\).*picture\.prepare\(avatar\.throat\)/s)
  assert.match(scene,/stepBodyVisible\(showStepBody,.*\)/)
})
test('F11: a clear frame uses fewer terrain samples and unchanged instances keep their bounds',t=>{
  const o=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),1)
  let terrain=0,bounds=0
  o.setMatrixAt(0,new T.Matrix4().makeTranslation(20,1,0))
  const compute=o.computeBoundingBox.bind(o);o.computeBoundingBox=()=>{bounds++;compute()}
  for(let i=0;i<2;i++)view({objects:[o],solid:()=>{terrain++;return false}})
  t.diagnostic(`${terrain/2} terrain calls per level, unobstructed frame`)
  assert.ok(terrain/2<=370,`${terrain/2} solidAt calls per frame`);assert.equal(bounds,1)
  o.instanceMatrix.needsUpdate=true;view({objects:[o]});assert.equal(bounds,2)
})
test('F11: the obstacle list is reused and notices additions and removals',()=>{
  const scene=new T.Scene(),group=new T.Group(),wall=box(0,1,2,3,2,.1)
  let visits=0
  const cache=step.stepObstacleCache(scene,()=>{visits++;return true})
  const start=cache.get();assert.equal(cache.get(),start);assert.equal(visits,0)
  scene.add(group);group.add(wall);assert.deepEqual(cache.get(),[wall]);assert.equal(visits,1)
  assert.equal(cache.get(),cache.get());assert.equal(visits,1)
  group.remove(wall);assert.deepEqual(cache.get(),[]);cache.dispose()
})
test('F13: the player keeps the near body tier as camera distance crosses a detail boundary',()=>{
  assert.equal(bodies.bodyDetail(3.55,2,true),'near')
  assert.equal(bodies.bodyDetail(3.7,2,true),'near')
  assert.equal(bodies.bodyDetail(3.7,2,false),'mid')
  assert.equal(bodies.bodyDetail(8.1,2,false),'far')
  assert.match(read('scene.js'),/bodies\?\.view\(name,people\[name\],cam,\{[^}]*stepBody/)
})
test('L06: the Step in scenery result carries furniture support',()=>{
  const pick=read('scene.js').split('function pick(e)')[1].split("listen('contextmenu'")[0]
  assert.match(pick,/const normal=.*support=supportUnder\(latest,first,normal,furnitureRoots\)/)
  assert.match(pick,/if\(stepWalking&&\(stepActive\|\|support\|\|!under\)\)return reachable\(\{kind:'scenery',point:first.point,next:under\?\.next,.*support/)
  assert.match(pick,/return \{kind:'scenery',point:under.point,next:under.next,\.\.\.\(support\?/)
})
