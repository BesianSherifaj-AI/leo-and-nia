import * as T from './vendor/three.module.min.js'

const colors={power:0xba3020,return:0x202021,signal:0xd59738,usb:0x406370}
const up=new T.Vector3(0,1,0),forward=new T.Vector3(0,0,1)

// One indexed hose bundle per device. Transport the cross section along
// the curve so that the highlight follows the wire around tight bends.
export function cableBundle(root,links,own){
  if(!links.length)return
  const spans=20,sides=7,vertices=(spans+1)*sides*links.length
  const geo=own(new T.BufferGeometry())
  const attr=name=>{
    const a=new T.BufferAttribute(new Float32Array(3*vertices),3)
    geo.setAttribute(name,a)
    return a
  }
  const p=attr('position'),n=attr('normal'),color=attr('color'),index=[]
  for(let j=0;j<links.length;j++)for(let i=0;i<spans;i++)for(let k=0;k<sides;k++){
    const start=(j*(spans+1)+i)*sides,a=start+k,b=start+(k+1)%sides
    index.push(a,b,a+sides,b,b+sides,a+sides)
  }
  geo.setIndex(index)
  const wire=new T.Mesh(geo,own(new T.MeshStandardMaterial({vertexColors:true,roughness:.51})))
  wire.castShadow=wire.receiveShadow=true;wire.frustumCulled=false;root.add(wire)
  const a=new T.Vector3(),b=new T.Vector3(),d=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3(),normal=new T.Vector3()
  const samples=Array.from({length:spans+1},()=>new T.Vector3())
  const clock=Array.from({length:sides},(_,k)=>[Math.cos(k*2*Math.PI/sides),Math.sin(k*2*Math.PI/sides)])
  const cache=links.map(([start,end])=>({tint:new T.Color(colors[start.port.type]||0x4f9d89),
    from:new T.Vector3(),to:new T.Vector3(),a:new T.Quaternion(),b:new T.Quaternion(),
    r:T.MathUtils.clamp(Math.min(...start.r.spec.size,...end.r.spec.size)*.049,.00068,.005)}))
  const local=new T.Vector3(),inverse=new T.Quaternion()
  // A lead that drops below the lid before clearing the battery would
  // appear to pass through its wall. Guide it around the lid in part space.
  function clearLid(port,r){
    if(port.r.part.kind!=='battery')return
    const {node,spec}=port.r,[w,h,depth]=spec.size
    inverse.copy(node.quaternion).invert()
    for(let j=1;j<spans;j++){
      const point=samples[j]
      local.subVectors(point,node.position).applyQuaternion(inverse)
      const outside=Math.max(Math.abs(local.x)-w/2,Math.abs(local.z)-depth/2,0)
      const level=h*.5+1.5*r-outside*outside/(r*9)
      if(local.y<level){
        local.y=level
        point.copy(local).applyQuaternion(node.quaternion).add(node.position)
      }
    }
  }
  let fresh=true
  return ()=>{
    let dirty=fresh
    for(const [i,[start,end]] of links.entries()){
      const c=cache[i],live=start.r.node.visible&&end.r.node.visible
      if(c.live!==live){c.live=live;dirty=true}
      if(!live)continue
      if(!c.from.equals(start.point)||!c.to.equals(end.point)||!c.a.equals(start.r.node.quaternion)||!c.b.equals(end.r.node.quaternion)){
        c.from.copy(start.point);c.to.copy(end.point);c.a.copy(start.r.node.quaternion);c.b.copy(end.r.node.quaternion);dirty=true
      }
    }
    if(!dirty)return
    fresh=false
    let count=0
    for(const [i,[start,end]] of links.entries()){
      const {live,from,to,r,tint}=cache[i]
      if(!live)continue
      const length=from.distanceTo(to),exit=Math.max(r*6,Math.min(.037,length*.207))
      a.set(...start.port.axis).applyQuaternion(start.r.node.quaternion).multiplyScalar(exit)
      b.set(...end.port.axis).applyQuaternion(end.r.node.quaternion).multiplyScalar(exit)
      // Leave both terminals along their real axes. Gravity lowers the
      // unsupported span, with a little clearance over the mounting surface.
      const floor=Math.min(start.r.node.position.y-start.r.spec.size[1]/2,end.r.node.position.y-end.r.spec.size[1]/2)+r
      for(let j=0;j<=spans;j++){
        const t=j/spans,f=1-t,h=t*t*(3-2*t),q=samples[j]
        q.lerpVectors(from,to,h).addScaledVector(a,4*t*f*f).addScaledVector(b,4*f*t*t)
        q.y-=Math.min(.18,length*.28)*16*t*t*f*f
        if(j&&j<spans)q.y=Math.max(Math.min(floor,from.y,to.y),q.y)
      }
      clearLid(start,r);clearLid(end,r)
      for(let j=0;j<=spans;j++){
        d.subVectors(samples[Math.min(spans,j+1)],samples[Math.max(0,j-1)]).normalize()
        if(!d.lengthSq())d.copy(up)
        if(!j||Math.abs(u.dot(d))>.99)u.copy(Math.abs(d.y)<.92?up:forward)
        v.crossVectors(d,u).normalize();u.crossVectors(v,d)
        const radius=(j<2||j>spans-2)?1.4*r:r
        for(const [x,y] of clock){
          normal.copy(u).multiplyScalar(x).addScaledVector(v,y)
          n.setXYZ(count,normal.x,normal.y,normal.z)
          normal.multiplyScalar(radius).add(samples[j])
          p.setXYZ(count,normal.x,normal.y,normal.z);color.setXYZ(count++,tint.r,tint.g,tint.b)
        }
      }
    }
    geo.setDrawRange(0,count/(spans+1)*spans*6)
    p.needsUpdate=n.needsUpdate=color.needsUpdate=true
    geo.boundingSphere=null;geo.boundingBox=null
  }
}
