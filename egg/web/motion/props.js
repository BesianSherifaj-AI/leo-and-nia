import * as T from '../vendor/three.module.min.js'
import {nibProfile} from './nib.js'

const up=new T.Vector3(0,1,0),dir=new T.Vector3(),base=new T.Vector3(),inv=new T.Quaternion()
const fits=new WeakMap()
const identity=x=>x
const material=(color,metalness=0)=>new T.MeshStandardMaterial({color,metalness,roughness:metalness?.31:.62})
function mesh(group,geometry,material,keep=identity){
  const o=new T.Mesh(keep(geometry),keep(material))
  o.castShadow=o.receiveShadow=true;group.add(o);return o
}
// The local origin is the point of contact, including during a pen lift.
// Run after the ordinary carried-item transform, in the room's world frame.
export function fitWritingTool(g,carrier,keep=identity){
  const contact=carrier?.motor?.right?.nib
  const action=carrier?.action?.nib?carrier.action:carrier?.lower
  const nib=contact||(action?.nib&&{...nibProfile(action.medium),tool:action.medium})
  let kit=fits.get(g)
  if(!nib&&!kit)return
  if(!kit){
    const original=[...g.children],group=new T.Group()
    g.add(group)
    const rod=(color,metal=0,taper=1)=>mesh(group,new T.CylinderGeometry(1,taper,1,16),material(color,metal),keep)
    kit={original,group,flat:mesh(group,new T.BoxGeometry(),material(0x423732),keep),shaft:rod(0x344d62),band:rod(0xbab3a6,.68),point:rod(0x24212a,0,.11),cap:rod(0x183452)}
    fits.set(g,kit)
  }
  kit.group.visible=!!nib
  for(const o of kit.original)o.visible=!nib
  if(!nib)return
  const {shaft,band,point,cap,flat}=kit,{radius:r,length:l,tool}=nib
  const brush=['brush','oil','watercolour','acrylic','wash'].includes(tool)
  const pencil=tool==='pencil'||tool==='charcoal'
  const set=(o,r,lo,hi)=>{o.scale.set(r,hi-lo,r);o.position.y=(lo+hi)/2}
  const tip=brush?.025:pencil?.016:.009,collar=brush?.022:.006
  flat.visible=['knife','pastel','eraser','acrylic','chalk','charcoal'].includes(tool)
  point.visible=!flat.visible
  flat.scale.set(tool==='knife'?.037:r*2,tip,tool==='knife'?.002:r*1.4)
  flat.position.y=tip*.5
  set(point,brush?.008:r,0,tip)
  set(band,r*1.07,tip,tip+collar)
  set(shaft,r,tip+collar,l-.014)
  set(cap,r*1.055,l-.014,l)
  shaft.material.color.setHex(brush?0x7c4930:pencil?0xcf8834:tool==='chalk'?0xebe9d7:0x27486b)
  point.material.color.set(action?.pigment||'#172942')
  flat.material.color.copy(point.material.color)
  // Old snapshots carry a grip landmark and an orientation, without motor data.
  kit.group.position.y=contact?0:-.15
  if(contact){
    g.position.copy(nib.tip)
    g.quaternion.setFromUnitVectors(up,dir.copy(nib.axis).normalize())
  }
}
export function musicianSeat(box,z,w){
  box(0x5b3627,0,.429,z,w-.014,.068,.31,'wood')
  box(0x362b26,0,.474,z,w,.052,.325,'satin')
  for(const x of [-1,1])for(const d of [-.108,.108])
    box(0x5b3627,x*(w/2-.055),.207,z+d,.044,.414,.044,'wood')
}
// One stick per working hand. Transform the measured tip into root space
// so both ends stay attached as the player turns and the cast scale changes.
export function createBeaters(body){
  if(!body.meshes?.length)return ()=>{}
  const sticks={}
  function make(){
    const g=new T.Group();body.root.add(g)
    const rod=mesh(g,new T.CylinderGeometry(.005,.007,1.12,10),material(0xd8b480))
    rod.position.y=.43
    const ball=mesh(g,new T.SphereGeometry(1,12,8),material(0xa98061))
    return {g,ball}
  }
  return p=>{
    for(const side of ['left','right']){
      const tip=p.motor?.[side]?.stick
      if(!tip){if(sticks[side])sticks[side].g.visible=false;continue}
      const {g,ball}=sticks[side]??=make(),root=body.root
      inv.copy(root.quaternion).invert()
      const hand=side==='right'?p.hand:p.left
      base.copy(hand).sub(root.position).applyQuaternion(inv).divideScalar(root.scale.x)
      dir.copy(tip).sub(hand).applyQuaternion(inv).divideScalar(root.scale.x)
      const len=dir.length(),r=tip.instrument==='marimba'?.019:.006
      g.visible=len>.01;if(!g.visible)continue
      g.position.copy(base);g.quaternion.setFromUnitVectors(up,dir.normalize())
      g.scale.y=len;ball.position.y=1-r/len;ball.scale.set(r,r/len,r)
    }
  }
}

// The spoon belongs to the kitchen action. It stays in world metres even
// when the resident's root is scaled, and disappears with the action.
export function createSpoon(body){
  if(!body.meshes?.length)return ()=>{}
  let group
  function make(){
    group=new T.Group()
    group.name='Cooking spoon'
    body.root.add(group)
    const wood=material(0xb97841)
    const shaft=mesh(group,new T.CylinderGeometry(.0085,.0055,.259,10),wood)
    shaft.position.y=.1515
    const bowl=mesh(group,new T.SphereGeometry(1,16,10,0,Math.PI),wood)
    bowl.scale.set(.021,.036,.009)
    wood.side=T.DoubleSide
  }
  return p=>{
    const spoon=p.action?.op==='cook'&&p.action.spoon
    if(!spoon){if(group)group.visible=false;return}
    if(!group)make()
    const {root}=body,{tip,grip}=spoon
    group.visible=true
    inv.copy(root.quaternion).invert()
    group.position.copy(tip).sub(root.position).applyQuaternion(inv).divideScalar(root.scale.x)
    group.scale.setScalar(1/root.scale.x)
    dir.copy(grip).sub(tip).normalize()
    group.quaternion.setFromUnitVectors(up,dir).premultiply(inv)
  }
}
