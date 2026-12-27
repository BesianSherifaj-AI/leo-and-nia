import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Group,Vector3} from '../web/vendor/three.module.min.js'
import {GLTFLoader} from '../web/vendor/GLTFLoader.js'
import {createMuscles} from '../web/muscles.js'
import {createSoft} from '../web/soft.js'

const hold=(c,p)=>{for(let i=0;i<60;i++)c.update(1/60,p)}
const at=(c,name,side=0)=>c.values[c.names.indexOf(name)+side*c.names.length]

test('a supported curl changes shape without claiming effort, and grip, toe, squat and gaze are local',()=>{
  const c=createMuscles()
  hold(c,{joints:{leftElbow:115},motor:{left:{support:1}}})
  assert.ok(at(c,'biceps')>.5&&at(c,'biceps',1)===0)
  assert.match(c.info('biceps','left'),/left biceps 0% /)
  c.tense('biceps','right',1)
  hold(c,{motor:{left:{curl:{thumb:1,index:1,middle:1,ring:1,pinky:1}}}})
  assert.ok(at(c,'biceps',1)>.99&&at(c,'biceps')<.01)
  assert.ok(at(c,'forearm_flexors')>.75&&at(c,'forearm_flexors',1)===0)
  hold(c,{feet:{left:{support:1,roll:-.22},right:{support:0}}})
  assert.ok(at(c,'gastrocnemius')>.75&&at(c,'gastrocnemius',1)===0)
  hold(c,{crouch:.5,feet:{left:{support:0},right:{support:1}}})
  assert.ok(at(c,'rectus_femoris',1)>.65&&at(c,'vastus_lateralis')<.01)
  hold(c,{face:{head:{turn:58}}})
  assert.ok(at(c,'neck_front')>.65&&at(c,'neck_front',1)===0&&at(c,'neck_back',1)>.5)
})

function checkFields(mesh,neckY){
  const {geometry:g,skeleton}=mesh
  const {position,skinIndex,skinWeight,_musclea,_muscleb,_fibera,_fiberb}=g.attributes
  const hand=skeleton.bones.map(b=>/^(hand|thumb|index|middle|ring|pinky)_/.test(b.name))
  const flexed=position.clone(),v=new Vector3(),offset=new Vector3()
  for(let i=0;i<position.count;i++){
    let palm=0
    for(let j=0;j<4;j++)if(hand[skinIndex.getComponent(i,j)])palm+=skinWeight.getComponent(i,j)
    v.fromBufferAttribute(position,i)
    for(const a of [_musclea,_muscleb]){
      const k=a.getW(i)%30
      offset.fromBufferAttribute(a,i)
      if(palm>.1&&k>=16&&k<=26)assert.equal(offset.lengthSq(),0,'leg muscle moved a finger')
      v.add(offset)
    }
    if(position.getY(i)>neckY+.008){
      for(const a of [_musclea,_muscleb,_fibera,_fiberb])
        assert.equal(offset.fromBufferAttribute(a,i).lengthSq(),0,'portrait seam moved')
    }
    flexed.setXYZ(i,v.x,v.y,v.z)
  }
  // Stress both slots simultaneously, including opposing muscle groups.
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3()
  function cross(p,i){
    a.fromBufferAttribute(p,g.index.getX(i))
    b.fromBufferAttribute(p,g.index.getX(i+1)).sub(a)
    c.fromBufferAttribute(p,g.index.getX(i+2)).sub(a)
    return b.cross(c)
  }
  for(let i=0;i<g.index.count;i+=3){
    normal.copy(cross(position,i))
    assert.ok(normal.dot(cross(flexed,i))>0,'full contraction inverted a triangle')
  }
}

for(const who of ['leo','nia'])test(who+' Studio fields preserve orientation and settle after acceleration',async()=>{
  // The dressed Studio body contains no external textures. No browser or GPU.
  const data=await readFile(new URL('../web/models/body-'+who+'.glb',import.meta.url))
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
  const root=new Group(),bones={},rest={},meshes=[]
  root.add(scene)
  scene.rotation.y=Math.PI
  root.updateMatrixWorld(true)
  scene.traverse(b=>{
    if(b.isBone){
      bones[b.name]=b
      rest[b.name]={p:b.position.clone(),q:b.quaternion.clone(),at:b.getWorldPosition(new Vector3())}
    }
    if(b.isSkinnedMesh)meshes.push(b)
  })
  for(const part of ['Arms','Shirt'])checkFields(scene.getObjectByName('Near_'+part),rest.neck_01.at.y)
  const soft=createSoft({root,bones,rest,meshes},{firm:who==='leo'})
  const thigh=bones.soft_thigh_l,bind=rest.soft_thigh_l.p
  let peak=0
  for(let i=0;i<120;i++){
    root.position.x=i<60?.09*(1-Math.cos(4*Math.PI*i/60)):0
    soft.update(1/60)
    peak=Math.max(peak,thigh.position.distanceTo(bind))
  }
  assert.ok(peak>.0005&&peak<.0051,who+' peak '+peak)
  assert.ok(thigh.position.distanceTo(bind)<1e-7)
  const c=createMuscles({who,skeleton:{byName:bones,rest}})
  const arm=bones.lowerarm_l,axis=arm.position.clone().normalize()
  axis.applyAxisAngle(new Vector3(1,0,0),2)
  arm.quaternion.setFromUnitVectors(bones.hand_l.position.clone().normalize(),axis)
  hold(c,{})
  assert.ok(at(c,'biceps')>.5&&at(c,'biceps',1)<.15)
})
