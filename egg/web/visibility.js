// The landscape batches cover the entire map. Test each bounding sphere
// against the camera planes, including the ray swept out by its shadow.
import * as T from './vendor/three.module.min.js'

export function inFrame(planes,x,y,z,r,ray,reach){
  let a=0,b=reach
  for(let j=0;j<6;j++){
    const p=planes[j],n=p.normal,d=n.x*x+n.y*y+n.z*z+p.constant+r
    if(!reach){if(d<0)return false;continue}
    const rate=ray[j]
    if(rate>0)a=Math.max(a,-d/rate)
    else if(rate<0)b=Math.min(b,-d/rate)
    else if(d<0)return false
    if(b<a)return false
  }
  return true
}

export function createVisibility(){
  const records=new WeakMap(),active=[],pv=new T.Matrix4(),matrix=new T.Matrix4()
  const frustum=new T.Frustum(),sphere=new T.Sphere(),ray=new Float32Array(6)
  const projection=new T.Matrix4(),origin=new T.Vector3(),rotation=new T.Quaternion(),lastSun=new T.Vector3()
  let view=0
  let outside,skipped=0
  function record(m){
    const source=m.instanceMatrix,colors=m.instanceColor
    let entry=records.get(m)
    if(!entry||entry.source!==source||entry.colors!==colors){
      entry={source,colors,mesh:m,transforms:new Float32Array(source.array.length),
        tints:colors?new Float32Array(colors.array.length):null,bounds:new Float32Array(source.count*4),
        world:new T.Matrix4(),version:-1}
      records.set(m,entry)
    }
    if(entry.version!==source.version||entry.count!==m.count||!entry.world.equals(m.matrixWorld)){
      const geo=m.geometry
      if(!geo.boundingSphere)geo.computeBoundingSphere()
      for(let i=0;i<m.count;i++){
        m.getMatrixAt(i,matrix)
        matrix.premultiply(m.matrixWorld)
        sphere.copy(geo.boundingSphere).applyMatrix4(matrix)
        sphere.center.toArray(entry.bounds,4*i)
        entry.bounds[4*i+3]=sphere.radius
      }
      entry.version=source.version;entry.count=m.count;entry.world.copy(m.matrixWorld);entry.view=-1
    }
    return entry
  }
  // Keep one padded frustum until a 5 cm translation, 0.012 rad turn or
  // a zoom. Compare with the last rebuild so small moves accumulate.
  function reframe(camera,sun){
    if(view&&projection.equals(camera.projectionMatrix)&&lastSun.distanceToSquared(sun)<1e-8&&
      origin.distanceToSquared(camera.position)<.0025&&Math.abs(rotation.dot(camera.quaternion))>.999982)return false
    projection.copy(camera.projectionMatrix);lastSun.copy(sun)
    origin.copy(camera.position);rotation.copy(camera.quaternion)
    pv.multiplyMatrices(projection,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(pv)
    for(let j=0;j<6;j++)ray[j]=-frustum.planes[j].normal.dot(sun)
    view++
    return true
  }
  function cull(camera,sun){
    skipped=0
    if(!outside?.visible)return
    reframe(camera,sun)
    outside.updateWorldMatrix(true,false)
    for(const m of outside.children){
      // Leave dynamic blocks, animated grass, per-instance morphs and custom
      // instance attributes alone. Their indexing may have other meanings.
      if(!m.visible||!m.isInstancedMesh||m.frustumCulled||m.count<8||m.userData.list||m.morphTexture)continue
      const g=m.geometry,tris=(g.index||g.attributes.position).count/3
      if(tris<32||tris*m.count<3800||Object.values(g.attributes).some(a=>a.isInstancedBufferAttribute))continue
      m.updateWorldMatrix(false,false)
      const e=record(m),bounds=e.bounds
      let n=0
      const matrices=e.source.array,colors=e.colors?.array
      if(e.view===view&&e.colorVersion===e.colors?.version)n=e.visible
      else for(let i=0,k=0;i<m.count;i++,k+=4){
        const x=bounds[k],y=bounds[k+1],z=bounds[k+2],r=bounds[k+3]
        const reach=m.castShadow?Math.max(0,y+r+2)/Math.max(.02,lastSun.y):0
        // Bound the displacement at either end of the swept shadow.
        const d=Math.sqrt((x-origin.x)**2+(y-origin.y)**2+(z-origin.z)**2)
        const guard=Math.max(.2,.055+.0122*(d+reach))
        if(!inFrame(frustum.planes,x,y,z,r+guard,ray,reach))continue
        for(let j=0;j<16;j++)e.transforms[16*n+j]=matrices[16*i+j]
        if(colors)for(let j=0;j<3;j++)e.tints[3*n+j]=colors[3*i+j]
        n++
      }
      e.view=view;e.visible=n;e.colorVersion=e.colors?.version
      if(n===m.count)continue
      skipped+=(m.count-n)*tris
      active.push(e);e.matrices=matrices;e.originalColors=colors
      m.count=n;e.source.array=e.transforms;e.source.needsUpdate=true
      if(colors){e.colors.array=e.tints;e.colors.needsUpdate=true}
    }
  }
  function restore(){
    for(const e of active){
      e.mesh.count=e.count;e.source.array=e.matrices;e.source.needsUpdate=true
      if(e.colors){e.colors.array=e.originalColors;e.colors.needsUpdate=true}
      e.version=e.source.version;e.colorVersion=e.colors?.version
    }
    active.length=0
  }
  return {reframe,set(root){outside=root},get skipped(){return skipped},draw(camera,sun,render){
    try{cull(camera,sun);return render()}finally{restore()}
  }}
}
