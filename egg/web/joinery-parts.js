// Rigid parts are merged in their own local space, once per finish and hinge.
// The surface shader then has metre coordinates including the bevels.
import * as T from './vendor/three.module.min.js'
import {mergeGeometries} from './vendor/BufferGeometryUtils.js'
import {material,markTimber} from './materials.js'

export const wood=()=>material('oak',{color:0xb68756,wear:.18})
export const dark=()=>material('iron',{color:0x453e34,wear:.16})
export const brass=()=>material('brass',{color:0xc39a60,wear:.12})
export const group=(parent,x=0,y=0,z=0)=>{
  const g=new T.Group()
  g.position.set(x,y,z)
  parent.add(g)
  return g
}

function panel(w,h,d,r){
  if(!r)return new T.BoxGeometry(w,h,d)
  // Project two rows around each corner onto the same radius. Shared normals
  // on adjacent faces give a continuous highlight around the eased edge.
  r=Math.min(r,w*.48,h*.48,d*.48)
  const geom=new T.BoxGeometry(w,h,d,3,3,3),{position:p,normal:n}=geom.attributes
  const inner=new T.Vector3(w*.5-r,h*.5-r,d*.5-r)
  const v=new T.Vector3(),origin=new T.Vector3()
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i)
    origin.set(Math.sign(v.x)*inner.x,Math.sign(v.y)*inner.y,Math.sign(v.z)*inner.z)
    v.set(Math.abs(v.x)>w*.4?Math.sign(v.x):0,Math.abs(v.y)>h*.4?Math.sign(v.y):0,Math.abs(v.z)>d*.4?Math.sign(v.z):0).normalize()
    n.setXYZ(i,v.x,v.y,v.z)
    origin.addScaledVector(v,r)
    p.setXYZ(i,origin.x,origin.y,origin.z)
  }
  return geom
}

export function workshop(root,keep){
  const batches=new Map()
  function add(finish,geom,x=0,y=0,z=0,axis){
    if(!batches.has(finish))batches.set(finish,[])
    batches.get(finish).push(geom)
    geom.translate(x,y,z)
    markTimber(geom,finish,axis)
    return geom
  }
  const box=(finish,x,y,z,w,h,d,r)=>add(finish,panel(w,h,d,r),x,y,z)
  const lathe=(finish,x,y,z,profile,n=32)=>add(finish,new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),n),x,y,z)
  function rod(finish,a,b,r,end=r,n=12){
    const start=new T.Vector3(...a),axis=new T.Vector3(...b).sub(start),mid=start.addScaledVector(axis,.5)
    const shape=new T.CylinderGeometry(end,r,axis.length(),n)
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()))
    return add(finish,shape,mid.x,mid.y,mid.z,shape.parameters.height>2*Math.max(r,end)?axis:null)
  }
  const pipe=(finish,points,r,n=16)=>add(finish,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),n,r,8,false))
  function finish(){
    for(const [mat,batch] of batches){
      const geo=batch.length===1?batch[0]:mergeGeometries(batch)
      const m=new T.Mesh(keep(geo),mat)
      m.name=mat.name
      m.castShadow=m.receiveShadow=!mat.transparent
      root.add(m)
    }
    batches.clear()
  }
  return {add,box,rod,lathe,pipe,finish}
}
