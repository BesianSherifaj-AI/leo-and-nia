// Three.js, right-handed glTF bind space. No files, renderer or scene swaps.
import {Quaternion,Vector3,Matrix4,PropertyBinding} from './vendor/three.module.min.js'
import {joints} from './integrated-rig.js'

const mapping={Root:'Root',pelvis:'Pelvis',spine_01:'Spine.01',spine_02:'Spine.02',
  spine_03:'Chest',neck_01:'Neck',head:'Head'}
for(const side of ['l','r']){
  const suffix='.'+side.toUpperCase()
  for(const [game,edited] of Object.entries({clavicle:'Clavicle',upperarm:'UpperArm',lowerarm:'Forearm',hand:'Hand',
    thigh:'Thigh',calf:'Shin',foot:'Foot',ball:'Toe'}))mapping[game+'_'+side]=edited+suffix
  for(const [key,label] of Object.entries({thumb:'Thumb',index:'Index',middle:'Middle',ring:'Ring',pinky:'Little'}))
    for(const i of [1,2,3])mapping[key+'_0'+i+'_'+side]=label+'.0'+i+suffix
}
export const correspondence=Object.freeze(mapping)
const keys=Object.keys(mapping)
const eyes=['eye_l','eye_r']
const deg=180/Math.PI
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const close=v=>Number.isFinite(v)&&Math.abs(v-1)<.00003
const sane=q=>q?.isQuaternion&&close(q.lengthSq())
const identityError=m=>Math.max(...m.elements.map((v,i)=>Math.abs(v-(i%5===0?1:0))))
const unitY=new Vector3(0,1,0)
const finite=p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)

export function bind(skeleton,edited){
  const required=edited?keys:Object.keys(joints)
  const names=new Map()
  for(const k of required){
    const label=edited?mapping[k]:k
    for(const id of [label,PropertyBinding.sanitizeNodeName(label)])names.set(id,k)
  }
  const {bones,boneInverses}=skeleton
  check(bones.length===required.length&&boneInverses.length===required.length,'Wrong joint or inverse bind count')
  const rest=Object.create(null)
  for(const [i,b] of bones.entries()){
    const k=names.get(b.name)
    check(b.isBone&&k&&!rest[k],'Unknown or duplicate joint '+b.name)
    if(edited){
      check(b.userData.profileName==null||b.userData.profileName===mapping[k],'Wrong profile label '+b.name)
      check(b.userData.deform==null||b.userData.deform===(k!=='Root'),'Wrong deform flag '+b.name)
    }
    check(sane(b.quaternion)&&finite(b.position)&&b.scale.toArray().every(close),'Invalid bind transform '+b.name)
    rest[k]={b,i,q:b.quaternion.clone().normalize(),p:b.position.clone(),scale:b.scale.clone()}
  }
  const root=rest.Root.b
  root.updateWorldMatrix(true,true)
  check(!root.parent||identityError(root.parent.matrixWorld)<.00003,'Use the raw file frame before game placement')
  let bindError=0
  for(const k of required){
    const r=rest[k],{b,i}=r,parent=joints[k]
    check(parent?b.parent===rest[parent].b:!b.parent?.isBone,'Wrong parent '+b.name)
    check(b.matrixWorld.determinant()>0&&boneInverses[i]?.determinant()>0,'Invalid handedness '+b.name)
    const err=identityError(b.matrixWorld.clone().multiply(boneInverses[i]))
    check(err<.00003,'Pose is not at bind or inverse bind is invalid for '+b.name)
    bindError=Math.max(bindError,err)
    r.at=new Vector3().setFromMatrixPosition(b.matrixWorld)
    r.frame=b.getWorldQuaternion(new Quaternion()).normalize()
    r.axis=unitY.clone().applyQuaternion(r.frame)
  }
  const height=rest.pelvis.at.y-rest.Root.at.y
  check(height>.7&&height<1.25&&rest.head.at.y>rest.pelvis.at.y+.42,'Expected metre-scale +Y-up skeleton')
  for(const side of ['l','r']){
    const sign=side==='l'?1:-1
    for(const k of ['upperarm','lowerarm','hand','thigh','calf','foot','ball','thumb_03','pinky_03'])
      check(rest[k+'_'+side].at.x*sign>.03,'Wrong side '+k+'_'+side)
    check(rest['ball_'+side].at.z>rest['foot_'+side].at.z+.05,'Expected +Z forward')
  }
  return {rest,root,height,bindError}
}

// Thumb-side knuckles lie on opposite sides of the world Z axis in these
// rest poses. Build a proper rotation from each hand's own anatomical axes.
function handFrame(rest,side){
  const point=key=>rest[key+'_'+side].at
  const y=point('middle_01').clone().sub(point('hand')).normalize()
  const x=point('index_01').clone().sub(point('pinky_01')).projectOnPlane(y)
  check(x.length()>.025&&point('thumb_01').clone().sub(point('hand')).dot(x)>0,'Invalid thumb side '+side)
  x.normalize()
  const z=x.clone().cross(y).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z)).normalize()
}

// Create on the two raw skeletons at bind, before loadHuman's height and head edits.
// A posed game body may then supply local rotations via bridge.toEdited(body.bones).
export function createBridge(gameSkeleton,editedSkeleton){
  const game=bind(gameSkeleton,false),edited=bind(editedSkeleton,true)
  check(keys.length===53&&new Set(Object.values(mapping)).size===53&&
    Object.keys(joints).filter(k=>!(k in mapping)).every(k=>eyes.includes(k)),'Unexpected game topology')
  const basis={},rows=[]
  const hands={}
  for(const side of ['l','r'])hands[side]=handFrame(edited.rest,side).multiply(handFrame(game.rest,side).invert())
  for(const k of keys){
    const a=game.rest[k],b=edited.rest[k]
    const wrist=/^(hand|thumb|index|middle|ring|pinky)_/.test(k)
    const q=basis[k]=b.frame.clone().invert()
    if(wrist)q.multiply(hands[k.at(-1)])
    q.multiply(a.frame).normalize()
    rows.push({game:k,edited:mapping[k],parent:joints[k],reference:wrist?'palm':'file',axisDegrees:a.axis.angleTo(b.axis)*deg,
      frameDegrees:a.frame.angleTo(b.frame)*deg,restOffsetMm:a.at.distanceTo(b.at)*1000,gameToEditedBasis:q.toArray()})
  }
  function transfer(src,dst,external){
    const reverse=src===edited,buffer=[]
    for(const k of eyes){
      const eye=external?external[k]:game.rest[k].b
      check(eye?.isBone&&eye.parent===(external?external.head:game.rest.head.b)&&
        sane(eye.quaternion)&&finite(eye.position)&&eye.scale.toArray().every(close),'Unsafe eye '+k)
    }
    for(const root of [dst.root,external?external.Root:src.root]){
      root?.parent?.updateWorldMatrix(true,false)
      if(root?.parent)check(root.parent.matrixWorld.elements.every(Number.isFinite)&&root.parent.matrixWorld.determinant()>0,
        'Reflected or invalid outer frame')
    }
    // Stage a complete pose before changing any target. Each local rotation
    // is a delta from bind, conjugated into the target bone's rest basis.
    for(const k of keys){
      const a=src.rest[k],b=dst.rest[k],joint=external?external[k]:a.b
      check(joint?.isBone&&joint.name===a.b.name&&sane(joint.quaternion)&&finite(joint.position)&&
        joint.scale.toArray().every(v=>Number.isFinite(v)&&v>0),'Unsafe pose '+k)
      check(joints[k]?joint.parent===(external?external[joints[k]]:src.rest[joints[k]].b):!joint.parent?.isBone,'Broken pose chain '+k)
      check(joints[k]?b.b.parent===dst.rest[joints[k]].b:!b.b.parent?.isBone,'Broken target chain '+k)
      check(b.b.scale.equals(b.scale),'Target bind scale changed '+k)
      const c=reverse?basis[k].clone().invert():basis[k].clone()
      const delta=a.q.clone().invert().multiply(joint.quaternion).normalize()
      const q=b.q.clone().multiply(c).multiply(delta).multiply(c.invert()).normalize()
      const p=b.p.clone()
      if(!external){
        check(joint.scale.equals(a.scale),'Scale animation unsupported '+k)
        if(k==='Root'||k==='pelvis'){
          const motion=joint.position.clone().sub(a.p)
          if(k==='pelvis')motion.applyQuaternion(src.rest.Root.frame).applyQuaternion(dst.rest.Root.frame.clone().invert())
          p.addScaledVector(motion,dst.height/src.height)
        }else check(joint.position.distanceTo(a.p)<1e-6,'Joint translation unsupported '+k)
      }
      check(sane(q)&&finite(p),'Unsafe result '+k)
      buffer.push({b:b.b,q,p})
    }
    for(const {b,q,p} of buffer){b.quaternion.copy(q);b.position.copy(p)}
    dst.root.updateWorldMatrix(true,true)
  }
  return {rows,gameBindError:game.bindError,editedBindError:edited.bindError,
    heightRatio:edited.height/game.height,gameOnly:eyes.slice(),
    toEdited:gameBones=>transfer(game,edited,gameBones),toGame:()=>transfer(edited,game)}
}
