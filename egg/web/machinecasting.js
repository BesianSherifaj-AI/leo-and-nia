// Geometry in part-local units. A turned profile follows [axis, radius] from
// bottom to top, then back down the bore for a hollow casting.
import * as T from './vendor/three.module.min.js'
import {easedBox} from './masonry.js'

const unit=easedBox(1,1,1,.048),small=easedBox(1,1,1,.018),flat=new T.BoxGeometry()
const circles=new Map()
function circle(n){
  if(!circles.has(n))circles.set(n,Array.from({length:n},(_,i)=>{
    const a=i*2*Math.PI/n
    return [Math.cos(a),Math.sin(a)]
  }))
  return circles.get(n)
}

export function casting(){
  const pos=[],norm=[],rgb=[],indices=[],tint=new T.Color()
  const m=new T.Matrix4(),q=new T.Quaternion(),n=new T.Matrix3(),v=new T.Vector3(),s=new T.Vector3()
  function add(color,at,size,rot=null,g=unit){
    const base=pos.length/3
    tint.set(color)
    if(rot)q.setFromEuler(new T.Euler(...rot))
    else q.identity()
    m.compose(v.fromArray(at),q,s.fromArray(size))
    n.getNormalMatrix(m)
    for(let i=0;i<g.attributes.position.count;i++){
      v.fromBufferAttribute(g.attributes.position,i).applyMatrix4(m);pos.push(v.x,v.y,v.z)
      v.fromBufferAttribute(g.attributes.normal,i).applyNormalMatrix(n);norm.push(v.x,v.y,v.z)
      rgb.push(tint.r,tint.g,tint.b)
    }
    for(const i of g.index.array)indices.push(base+i)
  }
  // Emit hard profile creases, sharing the smooth radial normals. Collapse
  // each zero-radius end to a single vertex so the slicer sees no zero faces.
  function turn(color,axis,at,profile,steps=20,aspect=1){
    const ring=circle(steps),[x,y,z]=at
    tint.set(color)
    for(let i=1;i<profile.length;i++){
      const [a,r]=profile[i-1],[b,t]=profile[i],dr=r-t,dh=b-a
      const start=pos.length/3,end=start+(r?steps:1),inv=1/Math.hypot(dr,dh)
      for(let k=0;k<2;k++){
        const radius=k?t:r,h=k?b:a
        for(let j=0;j<(radius?steps:1);j++){
          const [c,d]=ring[j],u=c*radius,w=d*radius*aspect
          const length=aspect===1?inv:1/Math.hypot(dr,dh*c,dh*d/aspect)
          const na=dr*length,nu=dh*c*length,nw=dh*d*length/aspect
          if(axis===0){pos.push(x+h,y+u,z+w);norm.push(na,nu,nw)}
          else if(axis===1){pos.push(x+w,y+h,z+u);norm.push(nw,na,nu)}
          else{pos.push(x+u,y+w,z+h);norm.push(nu,nw,na)}
          rgb.push(tint.r,tint.g,tint.b)
        }
      }
      for(let j=0;j<steps;j++){
        const next=(j+1)%steps
        if(r)indices.push(start+j,start+next,end+(t?j:0))
        if(t)indices.push(end+j,start+(r?next:0),end+next)
      }
    }
  }
  function disk(color,axis,at,r,h,steps=16,aspect=1){
    turn(color,axis,at,[[-h/2,0],[-h/2,r],[h/2,r],[h/2,0]],steps,aspect)
  }
  function bake(){
    const g=new T.BufferGeometry()
    for(const [name,data] of [['position',pos],['normal',norm],['color',rgb]])g.setAttribute(name,new T.Float32BufferAttribute(data,3))
    g.setIndex(indices)
    return g
  }
  return {turn,disk,bake,box:add,count:()=>indices.length,
    trim:(c,p,s,r)=>add(c,p,s,r,small),bar:(c,p,s,r)=>add(c,p,s,r,flat)}
}
