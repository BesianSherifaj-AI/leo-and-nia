import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createBodies} from '../web/bodies.js'
import {loadHuman} from '../web/human.js'
import {Group,Frustum,Plane,Sphere,Vector3} from '../web/vendor/three.module.min.js'
import {createWorld,enqueue,halt,snapPose,tick} from '../web/engine.js'
import {scenario} from './lab/movement-scenes.mjs'

const names={
  Leo:['Leo_browL001','Leo_browR001','Leo_eyeL_1','Leo_eyeL_2','Leo_eyeR_1','Leo_eyeR_2',
    'Leo_lashL001','Leo_lashR001','Leo_stubble001'],
  Nia:['Nia_browL001','Nia_browR001','Nia_eyeL_1','Nia_eyeL_2','Nia_eyeR_1','Nia_eyeR_2',
    'Nia_lashL001','Nia_lashR001','Nia_hair_fine001']
}
const metres={body:1.5,head:.5}
const request=globalThis.fetch

function transport(t){
  globalThis.self=globalThis
  globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args,{type})}}
  globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
  t.mock.method(globalThis,'fetch',async r=>{
    const url=new URL(r.url||r)
    if(url.protocol==='blob:')return request(r)
    return new Response(await readFile(url))
  })
}
async function load(t,name,height=1.8){
  const scene=new Group(),bodies=createBodies(scene,{quality:'low'})
  t.after(()=>bodies.dispose())
  const report=await bodies.wear(name,{height})
  assert.equal(report.error,null)
  assert.equal(report.loaded,true)
  const root=scene.children[0]
  return {scene,bodies,root,avatar:{root:new Group(),size:1}}
}
function draw(bodies,name,p,avatar,s,t){
  bodies.update(name,p,avatar,{on:true,waiting:false,t,dt:1/60,alive:true,s})
}
function headMesh(root){
  let mesh
  root.traverse(o=>{if(!mesh&&o.isSkinnedMesh&&o.userData.headPart===true)mesh=o})
  return mesh
}
function checkBounds(root){
  const sphere=root.userData.testSphere??=new Sphere()
  const v=new Vector3()
  let count=0
  root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    assert.ok(mesh.frustumCulled,mesh.name+' is culled')
    sphere.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld)
    const head=mesh.userData.headPart===true,expected=metres[head?'head':'body']*root.matrixWorld.getMaxScaleOnAxis()
    assert.ok(Math.abs(sphere.radius-expected)<1e-5,mesh.name+' world radius '+sphere.radius+' expected '+expected)
    const used=mesh.geometry.index?.array||
      Array.from({length:mesh.geometry.attributes.position.count},(_,i)=>i)
    for(let n=0;n<used.length;n+=200){
      const i=used[n]
      mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld)
      assert.ok(v.distanceTo(sphere.center)<=sphere.radius+1e-4,mesh.name+' vertex '+i+' distance '+v.distanceTo(sphere.center))
      count++
    }
  })
  assert.ok(count>0)
}
function box(x0,x1){
  const frustum=new Frustum()
  frustum.planes=[
    new Plane(new Vector3(1,0,0),-x0),new Plane(new Vector3(-1,0,0),x1),
    new Plane(new Vector3(0,1,0),5),new Plane(new Vector3(0,-1,0),5),
    new Plane(new Vector3(0,0,1),5),new Plane(new Vector3(0,0,-1),5)
  ]
  return frustum
}

test('approved meshes use moving bounds and fine strand shadows can be disabled',async t=>{
  transport(t)
  for(const name of ['Leo','Nia']){
    const {bodies,root,avatar}=await load(t,name)
    const meshes=[],allMeshes=[]
    root.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o);if(o.isMesh)allMeshes.push(o)})
    assert.ok(allMeshes.every(m=>m.castShadow),name+' default cast shadows')
    assert.ok(allMeshes.every(m=>m.receiveShadow),name+' receive shadows')
    const fineBody=await loadHuman(name.toLowerCase(),{}, {integrated:true,quality:'low',fineShadows:false})
    t.after(()=>fineBody.dispose())
    const disabled=[],fineMeshes=[]
    fineBody.root.traverse(o=>{if(o.isMesh)disabled.push(o);if(o.isSkinnedMesh)fineMeshes.push(o)})
    assert.deepEqual(fineMeshes.filter(m=>!m.castShadow).map(m=>m.name).sort(),names[name].slice().sort(),name+' fine shadow meshes')
    assert.equal(disabled.find(m=>m.name===name+'_hair001')?.castShadow,true,name+' hair casts')
    assert.ok(disabled.every(m=>m.receiveShadow),name+' disabled mode receives shadows')
    fineBody.dispose()
    for(const mesh of meshes){
      assert.equal(mesh.frustumCulled,true,mesh.name)
    }
    const p=createWorld().people[name],s=createWorld()
    draw(bodies,name,p,avatar,s,0)
    root.updateMatrixWorld(true)
    const facing=box(-5,5),away=box(8,12)
    assert.ok(meshes.every(m=>facing.intersectsObject(m)),name+' visible frustum')
    assert.ok(meshes.every(m=>!away.intersectsObject(m)),name+' away frustum')
  }
})

test('bounds contain posed vertices at both stature limits through movement scenes',async t=>{
  transport(t)
  for(const name of ['Leo','Nia'])for(const height of [1.55,1.95]){
    const {bodies,root,avatar}=await load(t,name,height)
    let checkedStature=false
    for(const key of ['idle','jump','bench','floor','lie','overhead','fall','walk']){
      const {s,p,frames}=scenario(key,name)
      const moments=new Set([0,Math.floor(frames/3),Math.floor(2*frames/3),frames-1])
      let walkStart
      for(let i=0;i<frames;i++){
        tick(s,1/60)
        draw(bodies,name,p,avatar,s,i/60)
        if(moments.has(i)){
          if(!checkedStature){
            assert.ok(Math.abs(root.scale.x-height/(name==='Leo'?1.80:1.68))<1e-6,name+' stature scale '+root.scale.x)
            checkedStature=true
          }
          root.updateMatrixWorld(true)
          if(key==='walk'&&i===0){
            const body=root.getObjectByName(name+'_briefs')||root.children[0].getObjectByName(name+'_briefs')
            const head=headMesh(root)
            const pelvis=root.getObjectByName('pelvis'),headBone=root.getObjectByName('head')
            walkStart=[body,head].map((mesh,i)=>{
              const center=new Sphere().copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld).center
              const bone=(i?headBone:pelvis).getWorldPosition(new Vector3())
              assert.ok(center.distanceTo(bone)<=.001,name+' walk ball follows '+(i?'head':'pelvis'))
              return center.clone()
            })
          }
          checkBounds(root)
        }
      }
      if(key==='walk'){
        const body=root.getObjectByName(name+'_briefs')||root.children[0].getObjectByName(name+'_briefs')
        const head=headMesh(root)
        const pelvis=root.getObjectByName('pelvis'),headBone=root.getObjectByName('head')
        root.updateMatrixWorld(true)
        const end=[body,head].map((mesh,i)=>{
          const center=new Sphere().copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld).center
          const bone=(i?headBone:pelvis).getWorldPosition(new Vector3())
          assert.ok(center.distanceTo(bone)<=.001,name+' walk ball follows '+(i?'head':'pelvis'))
          return center
        })
        assert.ok(end[0].distanceTo(walkStart[0])>.5,name+' pelvis ball follows walk')
        assert.ok(end[1].distanceTo(walkStart[1])>.5,name+' head ball follows walk')
      }
    }
  }
})

test('halting a telescope approach keeps drawing both approved people',async t=>{
  transport(t)
  for(const name of ['Leo','Nia']){
    const {bodies,root,avatar}=await load(t,name)
    root.visible=true
    for(let stop=84;stop<=110;stop++){
      const s=createWorld(),p=s.people[name]
      for(const other in s.people)if(other!==name)s.people[other].away=true
      s.open=true
      Object.assign(p,{x:4.2,z:.3,yaw:1.4})
      snapPose(s,name)
      enqueue(s,name,[{op:'scope',alt:5,az:60,fov:8}])
      for(let i=0;i<=stop+6;i++){
        if(i===stop)halt(s,name)
        tick(s,1/60)
        if(i>=60)draw(bodies,name,p,avatar,s,i/60)
        root.updateMatrixWorld(true)
        assert.ok([p.x,p.y,p.z,p.yaw].every(Number.isFinite),name+' finite pose at halt '+stop)
        for(const boneName of ['pelvis','head','foot_l','foot_r']){
          const pos=root.getObjectByName(boneName).getWorldPosition(new Vector3())
          assert.ok(pos.toArray().every(Number.isFinite),name+' finite '+boneName+' at halt '+stop)
        }
        assert.equal(root.visible,true,name+' visible at halt '+stop)
      }
    }
  }
})
