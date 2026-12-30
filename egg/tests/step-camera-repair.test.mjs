import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import * as rules from '../web/step-camera.js'
import {carFrame,carKey} from '../web/vehiclehost.js'
import {solidAt} from '../web/grid.js'

const eye=new T.Vector3(0,1.6,0),feet=new T.Vector3()
function view(pitch=0,objects=[],motion,dt=0,aspect=1.6){
  const cam=new T.PerspectiveCamera(70,aspect,.04,100)
  cam.rotation.set(pitch,0,0,'YXZ')
  rules.stepCamera(cam,eye,objects,{feet,motion,dt})
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld(true)
  return cam
}
function box(x,y,z,w,h,d){
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial())
  mesh.position.set(x,y,z);mesh.updateMatrixWorld(true)
  return mesh
}
test('1: the selected point follows the display ray and is then checked from the eyes',()=>{
  const cam=view(),ray=new T.Raycaster()
  rules.stepAim(ray,cam)
  const y=ray.ray.at(cam.position.z+1,new T.Vector3()).y
  const target=box(cam.position.x,y,-1,.12,.1,.1),decoy=box(0,eye.y,-1,.12,.1,.1)
  const hit=ray.intersectObjects([target,decoy])[0]
  assert.equal(hit.object,target)
  const legacy=new T.Raycaster(eye,ray.ray.direction)
  assert.equal(legacy.intersectObjects([target,decoy])[0].object,decoy)
  assert.equal(rules.stepReach(eye,hit.point,[target,decoy],undefined,ray.ray),true)
  const wall=box(cam.position.x/2,(eye.y+y)/2,-.5,.22,.12,.04)
  assert.equal(ray.intersectObjects([wall]).length,0)
  assert.equal(rules.stepReach(eye,hit.point,[wall,target,decoy],undefined,ray.ray),false)
  assert.equal(rules.stepReach(eye,new T.Vector3(cam.position.x,y,-20),[],undefined,ray.ray),true)
})
test('2: a spring arm frames the head and feet when there is room to extend',()=>{
  for(const aspect of [.64,.78,1.6])for(const pitch of [-.7,0,.35]){
    const cam=view(pitch,[],undefined,0,aspect)
    assert.ok(cam.position.y>=.12)
    for(const y of [0,1.9]){
      const point=new T.Vector3(0,y,0).project(cam)
      assert.ok(Math.abs(point.y)<1,`pitch ${pitch}, height ${y}, projected ${point.y}`)
    }
  }
})
test('2: a wall at 0.6 m falls back to the eyes and clearance recovers gradually',()=>{
  const wall=box(0,1.5,.65,4,4,.1),motion={}
  const full=view(0,[],motion,.016)
  assert.ok(view(0,[wall],motion,.016).position.distanceTo(eye)<.01)
  const next=view(0,[],motion,.016)
  assert.ok(next.position.distanceTo(eye)<full.position.distanceTo(eye)*.5)
  let last=next
  for(let i=0;i<120;i++)last=view(0,[],motion,.016)
  assert.ok(last.position.distanceTo(full.position)<.01)
})
test('3: a hidden furniture corner shortens the arm before crossing the near plane',()=>{
  const full=view(),y=full.position.y
  const half=full.near*Math.tan(T.MathUtils.degToRad(full.fov/2))
  for(const side of [-1,1])for(const vertical of [-1,1]){
    const group=new T.Group();group.visible=false
    for(const shoulder of [-1,1])group.add(box(shoulder*full.position.x+side*half*full.aspect,y+vertical*half,full.position.z-full.near,.012,.012,.045))
    const cam=view(0,rules.stepSolids(group,()=>true))
    assert.ok(cam.position.z<full.position.z-.03)
  }
  const meshes=[-1,1].map(side=>box(side*full.position.x+.03,y,full.position.z-full.near,.012,.012,.045))
  assert.ok(view(0,meshes).position.z<full.position.z-.03)
})
test('3: a viewer snapshot checks built collision without a rendered block batch',()=>{
  const cam=new T.PerspectiveCamera(70,1.6,.04,100)
  const snapshot={blocks:{'0,2,2':['wood',0,0]},world:[]}
  assert.equal(!!solidAt(snapshot,.02,1.34,1.2),true)
  snapshot.blocks['0,2,2']=['door',0,1]
  assert.equal(!!solidAt(snapshot,.02,1.34,1.2),false)
  for(const x of [-2,-1,0,1])for(const y of [2,3])snapshot.blocks[[x,y,2].join()]=['wood',0,0]
  rules.stepCamera(cam,eye,[],{feet,solid:(x,y,z)=>solidAt(snapshot,x,y,z)})
  assert.ok(cam.position.z<1)
})
test('4: the actual driver view can supply Walk without enabling the Step in camera',()=>{
  const person={ride:'car'},s={people:{You:person},things:[{vehicle:true,id:'car',big:2}],gear:{car:{x:0,z:0,yaw:0}}}
  const room={s,h:{inside:true}},scene={setShot(){}}
  const held=new Set(),toast=()=>{}
  const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{}})
  try{
    assert.equal(carFrame(s,room,scene,'Walk',toast,0,held),'Live')
    assert.equal(carKey({code:'KeyC'},room,toast),true)
    const driver=carFrame(s,room,scene,'Walk',toast,1,held)
    assert.equal(driver,'Walk')
    assert.equal(rules.useStepCamera(driver,false,true,person),false)
    assert.equal(rules.useStepCamera('Walk',false,true,{away:true}),false)
    assert.equal(rules.useStepCamera('Walk',false,true,{}),true)
  }finally{
    if(previous)Object.defineProperty(globalThis,'navigator',previous)
    else delete globalThis.navigator
  }
})
