// No game or global patches here. Use a private palette to preserve every live joint.
import * as T from './vendor/three.module.min.js'
import {joints} from './integrated-rig.js'
import profiles from './studio-controls.mjs'
import {bind,correspondence} from './__ln_retarget.mjs'
export const check=(ok,reason)=>{if(!ok)throw Error(reason)}
const finite=v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
// Runs for every bone matrix in every matrix pass, so no callback per number.
const allFinite=list=>{for(let i=0;i<list.length;i++)if(!Number.isFinite(list[i]))return false;return true}
const tips=['hand_l','hand_r','foot_l','foot_r']
const v1=new T.Vector3(),v2=new T.Vector3()
const handParts=['hand',...['thumb','index','middle','ring','pinky'].flatMap(d=>[1,2,3].map(i=>d+'_0'+i))]
// Carry a drawn hand onto the solved one. The two figures have slightly different shoulders and
// arm lengths, so a held thing or a shaken hand would otherwise sit centimetres beside the palm.
// The shoulder blade gives up to 45 mm at full stretch, both links keep their length and the
// hand keeps its orientation.
function armReach(target,bones,k){
  const collar=target[correspondence['clavicle'+k]],upper=target[correspondence['upperarm'+k]],fore=target[correspondence['lowerarm'+k]]
  const hand=handParts.map(d=>target[correspondence[d+k]])
  const vec=()=>new T.Vector3(),S=vec(),E=vec(),H=vec(),G=vec(),from=vec(),axis=vec(),pole=vec(),a=vec(),b=vec(),to=vec()
  const q1=new T.Quaternion(),q2=new T.Quaternion(),m=new T.Matrix4(),inv=new T.Matrix4()
  const turn=(slot,q,at)=>{slot.matrixWorld.premultiply(m.makeRotationFromQuaternion(q)).setPosition(at)}
  const gap=vec()
  return weight=>{
    gap.set(0,0,0)
    if(!(weight>0))return gap
    S.setFromMatrixPosition(upper.matrixWorld);E.setFromMatrixPosition(fore.matrixWorld);H.setFromMatrixPosition(hand[0].matrixWorld)
    from.copy(H)
    G.setFromMatrixPosition(bones['hand'+k].matrixWorld).sub(H).multiplyScalar(Math.min(1,weight)).add(H)
    const top=a.subVectors(E,S).length(),low=b.subVectors(H,E).length()
    axis.subVectors(H,S).normalize();to.subVectors(G,S)
    const short=to.length()-(top+low)*.985
    if(short>0){
      b.setFromMatrixPosition(collar.matrixWorld)
      pole.subVectors(S,b);const width=pole.length()
      to.setLength(Math.min(short,.045)).add(pole).setLength(width)
      q1.setFromUnitVectors(pole.normalize(),axis.copy(to).normalize())
      turn(collar,q1,b)
      E.sub(S);H.sub(S)
      S.copy(b).add(to)
      turn(upper,q1,S)
      a.applyQuaternion(q1);b.copy(H).sub(E).applyQuaternion(q1)
      E.copy(S).add(a);fore.matrixWorld.premultiply(m.makeRotationFromQuaternion(q1)).setPosition(E)
      H.copy(E).add(b)
      axis.subVectors(H,S).normalize();to.subVectors(G,S)
    }
    const d=Math.min((top+low)*.9995,Math.max(Math.abs(top-low)+.01,to.length()))
    if(!(to.lengthSq()>1e-8))return gap
    to.normalize()
    pole.copy(a).addScaledVector(axis,-a.dot(axis)).applyQuaternion(q1.setFromUnitVectors(axis,to))
    if(pole.lengthSq()<1e-6)pole.setFromMatrixPosition(bones['lowerarm'+k].matrixWorld).sub(S)
    pole.addScaledVector(to,-pole.dot(to))
    if(pole.lengthSq()<1e-10)return gap
    pole.normalize()
    const along=(top*top-low*low+d*d)/(2*d),out=Math.sqrt(Math.max(0,top*top-along*along))
    G.copy(S).addScaledVector(to,d)
    E.copy(S).addScaledVector(to,along).addScaledVector(pole,out)
    q1.setFromUnitVectors(a.normalize(),axis.subVectors(E,S).normalize())
    b.normalize().applyQuaternion(q1)
    q2.setFromUnitVectors(b,axis.subVectors(G,E).normalize()).multiply(q1)
    turn(upper,q1,S);turn(fore,q2,E)
    // The cloth reads the elbow bend from this local turn.
    m.multiplyMatrices(inv.copy(upper.matrixWorld).invert(),fore.matrixWorld).decompose(a,fore.quaternion,b)
    G.sub(from)
    for(const slot of hand){const e=slot.matrixWorld.elements;e[12]+=G.x;e[13]+=G.y;e[14]+=G.z}
    // What a fully stretched arm still lacks. The held thing moves up to the palm by this much.
    return gap.add(from).add(G).sub(to.setFromMatrixPosition(bones['hand'+k].matrixWorld)).multiplyScalar(Math.min(1,weight))
  }
}
const validQ=q=>Math.abs(q.lengthSq()-1)<.00005
export function poseDriver(body,scene,skin,{floor=0,scale=1}={}){
  const {bones,rest,root,model,who}=body
  check(body.rig?.who===who&&model.parent===root&&Object.keys(bones).length===55,'source rig')
  check(Number.isFinite(floor)&&scale>.8&&scale<1.15&&!scene.parent,'preview fit')
  // The GLB supplies immutable bind data. Discard its bone tree and write
  // directly to flat skin slots. Only game joints have a mutable local pose.
  const {basis,ratio}=profiles[who],edited=bind(skin,true)
  const target={},rows=[],slots=[],local=new T.Matrix4(),delta=new T.Quaternion()
  const translation=new T.Vector3(),position=new T.Vector3(),rotation=new T.Quaternion()
  const rootFrame=rest.Root.q.clone().normalize(),inverse=edited.rest.Root.frame.clone().invert()
  for(const [key,parent] of Object.entries(joints)){
    const label=correspondence[key]
    if(!label)continue // eyes stay on the game rig
    const {i,p,q,scale,b}=edited.rest[key]
    check(b.userData.profileName===label,'target labels')
    const slot=slots[i]=target[label]={userData:{profileName:label},position:p,matrixWorld:b.matrixWorld.clone()}
    // Only the four cloth bends need a local rotation after the matrix pass.
    if(/^(Forearm|Shin)\./.test(label))slot.quaternion=q.clone()
    const c=new T.Quaternion().fromArray(basis[key])
    // Preserve both normalizations (source import and bind capture) for exact Float32 parity.
    const neutral=rest[key].q.clone().normalize().normalize().invert()
    const from=parent?target[correspondence[parent]].matrixWorld:scene.matrixWorld
    rows.push({key,slot,from,p,q,scale,c,back:c.clone().invert(),neutral})
  }
  edited.root.removeFromParent()
  skin.bones=slots
  // Strand hair attaches at the head and queries the chest and hands for contact.
  const anchors=[target.Head,target.Chest,target['Hand.L'],target['Hand.R']]
  for(const slot of anchors){
    const anchor=slot.anchor=new T.Group()
    anchor.matrixAutoUpdate=false
    anchor.matrix.copy(slot.matrixWorld)
    scene.add(anchor)
  }
  scene.rotation.y=Math.PI
  scene.scale.setScalar(scale)
  scene.position.y=-floor*scale
  const reach={left:armReach(target,bones,'_l'),right:armReach(target,bones,'_r')}
  const inv=new T.Matrix4(),relative=new T.Matrix4()
  const yaw=new T.Matrix4().makeRotationY(Math.PI)
  function sync(){
    // Caller has propagated the original model. Keep the world transform on the shared root.
    const w=root.matrixWorld
    check(w.determinant()>0&&allFinite(w.elements),'source world')
    relative.multiplyMatrices(inv.copy(w).invert(),bones.Root.parent.matrixWorld)
    check(relative.elements.every((v,i)=>Math.abs(v-yaw.elements[i])<.00005),'model placement')
    for(const k in joints){
      const live=bones[k],p=joints[k]
      check(live?.isBone&&live.name===k&&(p?live.parent===bones[p]:!live.parent?.isBone)&&
        finite(live.position)&&finite(live.scale)&&live.scale.x>0&&live.scale.y>0&&live.scale.z>0&&
        validQ(live.quaternion),'invalid game pose')
    }
    check(scene.parent===root&&scene.matrixAutoUpdate,'preview parent')
    scene.updateMatrix()
    check(scene.matrix.elements.every((v,i)=>Math.abs(v-(i===13?-floor*scale:
      yaw.elements[i]*(i===15?1:scale)))<.00005),'preview placement')
    scene.matrixWorld.multiplyMatrices(w,scene.matrix)
    for(const {key,slot,from,p,q,scale,c,back,neutral} of rows){
      const live=bones[key]
      delta.copy(live.quaternion).normalize().premultiply(neutral).normalize()
      rotation.copy(q).multiply(c).multiply(delta).multiply(back).normalize()
      position.copy(p)
      if(key==='Root'||key==='pelvis'){
        translation.subVectors(live.position,rest[key].p)
        if(key==='pelvis')translation.applyQuaternion(rootFrame).applyQuaternion(inverse)
        position.addScaledVector(translation,ratio)
      }
      slot.quaternion?.copy(rotation)
      local.compose(position,rotation,scale)
      slot.matrixWorld.multiplyMatrices(from,local)
    }
    for(const side in reach)(body.handGap??={})[side]=reach[side](body.handReach?.[side]||0)
    inv.copy(scene.matrixWorld).invert()
    for(const slot of anchors)slot.anchor.matrix.multiplyMatrices(inv,slot.matrixWorld)
    scene.updateMatrixWorld(true)
    skin.update()
    check(allFinite(skin.boneMatrices),'pose palette')
    const offsets={}
    for(const k of tips){
      v1.setFromMatrixPosition(bones[k].matrixWorld)
      v2.setFromMatrixPosition(target[correspondence[k]].matrixWorld)
      const offset=v1.distanceTo(v2)
      check(offset<.65,'limb offset')
      offsets[k]=Math.round(offset*1000)
    }
    return offsets
  }
  return {sync,target,ratio,dispose(){for(const slot of anchors)slot.anchor.removeFromParent()}}
}
