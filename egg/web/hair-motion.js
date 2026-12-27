import {Matrix4,Vector3,MathUtils} from './vendor/three.module.min.js'
import {solids,inside} from './places.js'
import {draped} from './hair-comb.js'

const clamp=MathUtils.clamp
const smooth=MathUtils.smoothstep
const vec=()=>new Vector3()
const mat=()=>new Matrix4()

// State lives in the unscaled head frame. Solve a sparse set of chains and
// upload one displacement field, independent of the number of children.
export function hairMotion(head,group,rest,map,style,chestBind){
  const offset=map.image.data,velocity=new Float32Array(rest.length)
  const segment=new Float32Array(rest.length/3),weight=new Float32Array(segment.length)
  const long=draped(style)
  const movingFrame=style==='long'||style==='short'
  const lastSpeed=movingFrame?new Float32Array(rest.length):null
  const chest=head.bones.spine_03||head.model
  const left=head.bones.hand_l,right=head.bones.hand_r
  const prev=mat(),inHead=mat(),inChest=mat(),frame=mat(),delta=mat()
  const force=vec(),wind=vec(),point=vec(),goal=vec(),contact=vec(),axis=vec()
  const desk=solids.computer
  const hands=[vec(),vec()],last=[vec(),vec()]
  group.updateWorldMatrix(true,false)
  chest.updateWorldMatrix(true,false)
  const bind=chestBind||mat().copy(chest.matrixWorld).invert().multiply(group.matrixWorld)
  const base=mat(),identity=mat()
  let allowance=0
  let valid=false,asleep=false,still=0,hasHands=false
  for(let j=0;j<segment.length;j++){
    const i=3*j
    if(j%8)segment[j]=Math.hypot(rest[i]-rest[i-3],rest[i+1]-rest[i-2],rest[i+2]-rest[i-1])
    weight[j]=smooth(j%8,0,6)*(long?.2+.8*smooth(-rest[i+1],.02,.225):.08)
  }
  function palm(bone,k){
    if(!bone){hands[k].set(5,5,5);return false}
    bone.updateWorldMatrix(true,false)
    const hand=hands[k].setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inHead)
    const mark=head.skeleton?.marks?.[k?'palm_r':'palm_l']
    if(mark?.length===3)hand.fromArray(mark).applyMatrix4(bone.matrixWorld).applyMatrix4(inHead)
    const moved=last[k].distanceToSquared(hand)>1e-10
    last[k].copy(hand)
    return moved
  }
  function push(center,r){
    axis.subVectors(point,center)
    const d=axis.lengthSq()
    if(d<r*r&&d>1e-10)point.addScaledVector(axis,r/Math.sqrt(d)-1)
  }
  function furniture(seated){
    contact.copy(point).applyMatrix4(group.matrixWorld)
    let floor=.016
    if(seated){
      // Desk-local bounds of the keyboard and the curved chair back.
      const x=contact.x-desk.x,z=Math.abs(contact.z-desk.z)
      if(z<desk.rz&&x>=-desk.rx&&x<desk.rx+.018)
        floor=desk.top+(z<.18&&x>.13?.051:.018)
      if(z<.245&&contact.y<.897&&contact.y>.49&&x>.78&&x<1.02){
        const back=.783+.14*(contact.y-.50)+.047*(1-z/.245)
        contact.x=Math.min(contact.x,desk.x+back)
      }
    }
    contact.y=Math.max(contact.y,floor)
    point.copy(contact).applyMatrix4(inHead)
  }
  function collide(side){
    if(hasHands){push(hands[0],.067);push(hands[1],.067)}
    // Head, ear rim and neck. The upper nodes are rooted on the real
    // mesh, so the coarse contacts only constrain the free lengths.
    if(point.y>-.16){
      const x=point.x/.076,y=(point.y+.012)/.109,z=point.z/.099
      const d=x*x+y*y+z*z
      if(d<1&&d>1e-8)point.set(x*.076,y*.109,z*.099).multiplyScalar(1/Math.sqrt(d)).y-=.012
      if(Math.abs(point.x)>.055&&point.y<.01&&point.y>-.078){
        contact.set(point.x>0?.071:-.071,-.032,-.002)
        push(contact,.027)
      }
    }
    // Work in the chest bind frame so that nodding doesn't rotate the
    // shoulder plane through the hanging locks. All bounds are in metres.
    contact.copy(point).applyMatrix4(inChest)
    const x=contact.x,y=contact.y,z=contact.z
    if(y>-.069||y<-.60||Math.abs(x)>.31)return
    const sign=y<-.128?side:z>-.019?1:-1
    // Outside even the widest shoulder or shirt, a trailing section
    // cannot touch any of these surfaces, regardless of its height.
    const clearance=sign*(z+.019)
    if(clearance>=(sign>0?.164:.114)+allowance)return
    const neck=Math.sqrt(Math.max(0,1-(x/.071)**2))
    const cap=Math.sqrt(Math.max(0,1-((Math.abs(x)-.143)/.14)**2-((y+.219)/.081)**2))
    const torso=smooth(-y,.135,.217)*Math.sqrt(Math.max(0,1-(x/.235)**2))
    const front=.073+.091*smooth(-y,.177,.32)-.038*smooth(-y,.372,.50)
    const gap=Math.max(neck*.072*(1-smooth(-y,.16,.235)),(.093+allowance)*cap,((sign>0?front:.114)+allowance)*torso)
    if(gap>0&&clearance<gap){
      contact.z=sign*gap-.019
      point.copy(contact).applyMatrix4(frame)
    }
  }
  function update(dt,p,info={}){
    if(info.alive===false||!(dt>0)||!Number.isFinite(dt))return
    group.updateWorldMatrix(true,false)
    chest.updateWorldMatrix(true,false)
    inHead.copy(group.matrixWorld).invert()
    frame.multiplyMatrices(inHead,chest.matrixWorld).multiply(bind)
    inChest.copy(frame).invert()
    delta.multiplyMatrices(inHead,prev)
    const a=delta.elements,first=!valid||dt>.12||a[12]**2+a[13]**2+a[14]**2>.16
    if(first){delta.copy(identity);velocity.fill(0);lastSpeed?.fill(0);offset.fill(0)}
    let move=0
    for(let j=0;j<16;j++)move=Math.max(move,Math.abs(a[j]-identity.elements[j]),Math.abs(frame.elements[j]-base.elements[j]))
    base.copy(frame);prev.copy(group.matrixWorld);valid=true
    const l=palm(left,0),r=palm(right,1),reach=long?.41:.06
    hasHands=hands[0].lengthSq()<reach||hands[1].lengthSq()<reach
    if(hasHands&&(l||r))move=1
    const thick=info.garmentClearance??0
    const margin=Number.isFinite(thick)?clamp(thick,0,.035):0
    if(margin!==allowance){allowance=margin;move=1}
    const outside=Number.isFinite(p?.x)&&Number.isFinite(p?.z)&&!inside(p)
    const air=info.wind??(outside?(info.s?.wind??info.s?.sky?.wind??.65):0)
    if(typeof air==='number')wind.set(air,0,0)
    else if(Array.isArray(air))wind.fromArray(air)
    else wind.set(air?.x||0,air?.y||0,air?.z||0)
    if(!Number.isFinite(wind.lengthSq()))wind.set(0,0,0)
    const speed=Math.min(4,wind.length())
    const position=group.matrixWorld.elements
    const atDesk=Math.abs(position[12]-desk.x)<1.25&&Math.abs(position[14]-desk.z)<.93
    const seated=p?.seated==='computer'||p?.seatAnchor?.desk||atDesk
    const roomContact=long&&(seated||p?.ground||p?.recline>0)
    if(speed>0)wind.transformDirection(inHead).multiplyScalar(speed)
    if(!first&&move<1e-6&&!speed&&asleep)return
    const h=clamp(dt,1/240,1/30),decay=Math.exp(-h*(long?12:24))
    force.set(0,-1,0).transformDirection(inHead)
    force.y+=1
    force.multiplyScalar(long?.065:.004).addScaledVector(wind,long?.021:.002)
    let largest=0
    for(let j=0;j<segment.length;j++){
      const n=j%8
      if(!n)continue
      const b=j*3,k=j*4,w=weight[j]
      const x=rest[b],y=rest[b+1],z=rest[b+2]
      const ox=x+offset[k],oy=y+offset[k+1],oz=z+offset[k+2]
      point.set(ox,oy,oz)
      goal.set(x,y,z)
      if(long&&y<-.046){
        contact.copy(goal).applyMatrix4(frame)
        goal.lerp(contact,.94*smooth(-y,.046,.242))
      }
      goal.addScaledVector(force,w)
      if(first)point.copy(goal)
      else{
        // The frame transform is affine. Its displacement needs no
        // perspective divide or temporary vector on each moving link.
        const dx=a[0]*ox+a[4]*oy+a[8]*oz+a[12]-ox
        const dy=a[1]*ox+a[5]*oy+a[9]*oz+a[13]-oy
        const dz=a[2]*ox+a[6]*oy+a[10]*oz+a[14]-oz
        if(movingFrame){
          // The spring lives in head space. Subtract the velocity of
          // the previous frame so a steady walk cannot pull it taut.
          const gain=w*.46
          point.x+=(dx-lastSpeed[b]*h)*gain
          point.y+=(dy-lastSpeed[b+1]*h)*gain
          point.z+=(dz-lastSpeed[b+2]*h)*gain
          lastSpeed[b]=dx/h;lastSpeed[b+1]=dy/h;lastSpeed[b+2]=dz/h
        }else point.addScaledVector(contact.set(dx,dy,dz),w*.60)
        const gain=long?155+445*(1-w):585
        const spring=1/(1+h*h*gain)
        point.x+=(velocity[b]*decay*h+(goal.x-point.x)*gain*h*h)*spring
        point.y+=(velocity[b+1]*decay*h+(goal.y-point.y)*gain*h*h)*spring
        point.z+=(velocity[b+2]*decay*h+(goal.z-point.z)*gain*h*h)*spring
      }
      // Retain longitudinal stiffness without ironing out the guide's wave.
      axis.set(point.x-rest[b-3]-offset[k-4],point.y-rest[b-2]-offset[k-3],point.z-rest[b-1]-offset[k-2])
      const d=axis.length(),s=segment[j]
      if(d>1e-7)point.addScaledVector(axis,s/d-1)
      if(n>=2&&(long&&y<-.015||hasHands)){
        const side=rest[b+(7-n)*3+2]>-.019?1:-1
        collide(side)
        // Alternate arc length and surface projection where a shoulder
        // displaced a link. Contacts win on an impossible reach.
        if(long)for(let pass=0;pass<3;pass++){
          axis.set(point.x-rest[b-3]-offset[k-4],point.y-rest[b-2]-offset[k-3],point.z-rest[b-1]-offset[k-2])
          const lengthSq=axis.lengthSq()
          if(lengthSq<(s+.00005)**2)break
          point.addScaledVector(axis,s/Math.sqrt(lengthSq)-1)
          collide(side)
        }
        if(roomContact)furniture(seated)
        if(!long){
          // A hand can flatten a short curl only as far as the scalp.
          axis.set(point.x-x,point.y-y,point.z-z).clampLength(0,.009*w/.08)
          point.set(x,y,z).add(axis)
        }
      }
      const dx=point.x-ox,dy=point.y-oy,dz=point.z-oz
      largest=Math.max(largest,Math.abs(dx),Math.abs(dy),Math.abs(dz))
      if(!first){
        const accel=movingFrame?0:w*.60
        velocity[b]=clamp((dx-accel*(a[0]*ox+a[4]*oy+a[8]*oz+a[12]-ox))/h,-.72,.72)
        velocity[b+1]=clamp((dy-accel*(a[1]*ox+a[5]*oy+a[9]*oz+a[13]-oy))/h,-.72,.72)
        velocity[b+2]=clamp((dz-accel*(a[2]*ox+a[6]*oy+a[10]*oz+a[14]-oz))/h,-.72,.72)
      }
      offset[k]=point.x-x;offset[k+1]=point.y-y;offset[k+2]=point.z-z
    }
    // Stop after five frames below one strand width. Projection at a
    // shoulder can otherwise alternate forever between two contacts.
    still=move<1e-6&&largest<.000060&&!speed?still+1:0
    asleep=still>=5
    if(asleep)velocity.fill(0)
    if(first||largest>1e-8)map.needsUpdate=true
  }
  return {update,inChest,frame}
}
