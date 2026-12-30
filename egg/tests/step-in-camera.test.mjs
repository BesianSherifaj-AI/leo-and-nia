import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {stepCamera,useStepCamera} from '../web/step-camera.js'
import {publicView} from '../web/public-view.js'

test('third person follows the player and shortens for furniture',()=>{
  const eye=new T.Vector3(2,1.6,3),cam=new T.PerspectiveCamera(70,1.6,.04,100)
  cam.rotation.set(0,0,0,'YXZ')
  const wall=new T.Mesh(new T.BoxGeometry(4,4,.2),new T.MeshBasicMaterial({side:T.DoubleSide}))
  wall.position.set(2,1.5,4);wall.updateMatrixWorld(true)
  stepCamera(cam,eye,[])
  assert.ok(cam.position.z>5 && cam.position.y<eye.y)
  stepCamera(cam,eye,[wall])
  assert.ok(cam.position.z<3.9 && cam.position.z>=3)
})
test('an old shared preference cannot set the camera choice in another window',()=>{
  assert.deepEqual(publicView('preferences',{tags:true,thirdPerson:true}),{tags:true})
})

test('resident views and picture captures never use the player camera',()=>{
  for(const chosen of ['Leo','Nia','Orbit','Live'])for(const capture of [false,true,{name:'Leo'}])assert.equal(useStepCamera(chosen,capture,true,{}),false)
  assert.equal(useStepCamera('Walk',true,true,{}),false)
  assert.equal(useStepCamera('Walk',false,false,{}),false)
  assert.equal(useStepCamera('Walk',false,true),false)
  assert.equal(useStepCamera('Walk',false,true,{}),true)
})
test('a back-facing wall also shortens the camera distance',()=>{
  const cam=new T.PerspectiveCamera(),eye=new T.Vector3(0,1.6,0)
  const wall=new T.Mesh(new T.PlaneGeometry(4,4),new T.MeshBasicMaterial())
  wall.position.set(0,1.6,1);wall.updateMatrixWorld(true)
  stepCamera(cam,eye,[wall]);assert.ok(cam.position.z<.95)
})

test('standing head and feet fit the unobstructed level view',()=>{
  const cam=new T.PerspectiveCamera(70,1.6,.04,100)
  stepCamera(cam,new T.Vector3(0,1.6,0),[]);cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
  for(const y of [0,1.9])assert.ok(Math.abs(new T.Vector3(0,y,0).project(cam).y)<1)
})
