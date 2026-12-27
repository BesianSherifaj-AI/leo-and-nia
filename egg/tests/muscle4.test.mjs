import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Group,Vector3} from '../web/vendor/three.module.min.js'
import {GLTFLoader} from '../web/vendor/GLTFLoader.js'
import {createMuscles} from '../web/muscles.js'
import {pose} from './lab/make/gate2-poses.mjs'

const V=()=>new Vector3()
const hold=(c,p)=>{for(let i=0;i<60;i++)c.update(1/60,p)}

test('ordinary movement uses a third of the contour, named effort can reach full lift and release',()=>{
  for(const [muscle,p] of [
    ['forearm_flexors',{motor:{left:{curl:{thumb:1,index:1,middle:1,ring:1,pinky:1}}}}],
    ['gastrocnemius',{feet:{left:{support:1,roll:-.22},right:{support:0}}}],
    ['rectus_femoris',{crouch:.5,feet:{left:{support:1},right:{support:0}}}],
    ['neck_front',{joints:{headPitch:45}}]
  ]){
    const c=createMuscles(),i=c.names.indexOf(muscle)
    hold(c,p)
    const natural=c.contraction[i],other=c.contraction[i+c.names.length]
    assert.ok(natural>.30&&natural<.334,muscle+' natural '+natural)
    hold(c,{...p,action:{op:'muscle',muscle,side:'left',level:1}})
    assert.ok(c.contraction[i]>.999,muscle)
    assert.ok(Math.abs(c.contraction[i+c.names.length]-other)<.001)
    hold(c,p)
    assert.ok(Math.abs(c.contraction[i]-natural)<.001,muscle+' release')
    c.tense(muscle,'left',1,.1)
    c.update(1,p)
    assert.ok(Math.abs(c.contraction[i]-natural)<.001,muscle+' short hold')
  }
})

// Pose the dressed mesh with the lab's real IK and residual angle correction.
// Each delta passes through the same four bone weights as its bind vertex.
for(const who of ['leo','nia'])test(who+' solved 90 degree curl lifts and shortens above the elbow crease',async()=>{
  const data=await readFile(new URL('../web/models/body-'+who+'.glb',import.meta.url))
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
  const root=new Group(),bones={},rest={},meshes=[]
  root.add(scene)
  scene.rotation.y=Math.PI
  root.updateMatrixWorld(true)
  scene.traverse(o=>{
    if(o.isSkinnedMesh)meshes.push(o)
    if(!o.isBone)return
    bones[o.name]=o
    rest[o.name]={p:o.position.clone(),q:o.quaternion.clone(),scale:o.scale.clone(),at:o.getWorldPosition(V())}
  })
  const c=createMuscles({who,skeleton:{byName:bones,rest}})
  const b={who,root,bones,rest,meshes,marks:scene.userData.marks,shapes:[],faces:[],update:c.update}
  const p=pose({b,n:who==='leo'?'Leo':'Nia'},['Curl',45,'curl',90],0)
  const mesh=scene.getObjectByName('Near_Arms')
  const {position,_musclea,_muscleb}=mesh.geometry.attributes
  const at=name=>bones[name].getWorldPosition(V())
  for(const [side,suffix] of [['left','_l'],['right','_r']]){
    const i=c.names.indexOf('biceps')+(side==='right'?c.names.length:0)
    const shoulder=at('upperarm'+suffix),elbow=at('lowerarm'+suffix)
    const upper=elbow.clone().sub(shoulder),fore=at('hand'+suffix).sub(elbow).normalize()
    assert.ok(Math.abs(upper.angleTo(fore)-Math.PI/2)<1e-5)
    const length=upper.length(),axis=upper.normalize()
    const natural=c.contraction[i]
    assert.ok(natural>.32&&natural<.334)
    c.tense('biceps',side,1)
    hold(c,p)
    const weight=c.contraction[i]
    assert.ok(weight>.999)
    let peak=0,slide=0,station=0,crease=0,distal=0
    const skin=(j,v)=>mesh.applyBoneTransform(j,v).applyMatrix4(mesh.matrixWorld)
    for(const a of [_musclea,_muscleb])for(let j=0;j<a.count;j++){
      if(a.getW(j)!==i)continue
      const v=V().fromBufferAttribute(position,j),d=V().fromBufferAttribute(a,j)
      const raised=skin(j,d.multiplyScalar(weight).add(v)),base=skin(j,v)
      const offset=raised.sub(base).multiplyScalar(1000)
      const lift=offset.dot(fore),u=base.sub(shoulder).dot(axis)/length
      if(lift>peak){peak=lift;slide=-offset.dot(axis);station=u}
      if(u>.9)crease=Math.max(crease,lift)
      if(u>.76&&u<.85)distal=Math.max(distal,lift)
    }
    const [lo,hi]=who==='leo'?[12,15]:[6,8]
    assert.ok(peak>=lo&&peak<=hi,side+' lift '+peak+' mm')
    assert.ok(slide>2&&station>.42&&station<.62,side+' shortening '+slide+' at '+station)
    assert.ok(crease<1.25&&distal>crease+.35&&distal<peak*.45,side+' tendon '+distal+' crease '+crease)
    c.tense('biceps',side,0)
    hold(c,p)
  }
})
