// First-person clothing relief for the offline viewer. The mesh identities
// and materials stay intact so surface IDs and normal shading use the same shape.
import * as T from './vendor/three.module.min.js'

// The first two adjustments reproduce Relief Revised (18893 B).
const NEAR_CLOTH=.15, FAR_CLOTH=.36
const DOWN=.074, BACK=.036
// The extra adjustment in revised B is horizontal in torso space. Lowering
// alone has little effect on the silhouette when looking almost straight down.
const FULL_INSET=.23, END_INSET=.49
const MAX_INWARD=.058, MAX_REAR=.066
const smooth=T.MathUtils.smoothstep
// Trial C only. A small translation in torso coordinates, no extra narrowing.
// Ramp between 25 and 55 degrees down relative to the torso's own horizon.
const FROM=Math.sin(25*Math.PI/180),TO=Math.sin(55*Math.PI/180)
const EXTRA_BACK=.016,EXTRA_DOWN=.009

export function clothingPreview(){
  // Separate geometry and GPU attributes for the two clothing variants.
  const caches={B:new Map(),C:new Map()}
  const rootFromWorld=new T.Matrix4(),toRoot=new T.Matrix4(),toMesh=new T.Matrix4()
  const eye=new T.Vector3(),shift=new T.Vector3(),vertex=new T.Vector3()
  const hip=new T.Vector3(),inset=new T.Vector3()
  const torsoAxes=new T.Quaternion(),intoTorso=new T.Quaternion()
  const forward=new T.Vector3(),extraShift=new T.Vector3()

  function shape(mesh,source,part,cache,gain){
    let saved=cache.get(mesh)
    if(!saved){
      const copy=source.clone()
      copy.attributes.position.setUsage(T.DynamicDrawUsage)
      copy.attributes.normal.setUsage(T.DynamicDrawUsage)
      saved={copy,moved:new Uint8Array(source.attributes.position.count),
        relative:new T.Matrix4(),eye:new T.Vector3(),shift:new T.Vector3(),
        hip:new T.Vector3(),axes:new T.Quaternion(),valid:false}
      cache.set(mesh,saved)
    }
    toRoot.multiplyMatrices(rootFromWorld,mesh.matrixWorld)
    if(saved.valid&&saved.gain===gain&&saved.relative.equals(toRoot)&&saved.eye.equals(eye)
      &&saved.shift.equals(shift)&&saved.hip.equals(hip)&&saved.axes.equals(torsoAxes)){
      return saved.copy
    }
    saved.valid=false
    toMesh.copy(toRoot).invert()
    const src=source.attributes.position,dst=saved.copy.attributes.position
    saved.moved.fill(0)
    // Always start from the original rest mesh, never the previous B frame.
    for(let i=0;i<src.count;i++){
      vertex.fromBufferAttribute(src,i)
      // Sleeve local Y is the fraction from shoulder (0) to elbow (1).
      // The lower shirt, distal sleeve and all geometry past the cuff stay put.
      const mask=part==='shirt'?smooth(vertex.y,.22,.38):
        part==='sleeve'?1-smooth(vertex.y,.12,.67):1
      // A separate falloff reaches the front of the shirt below the collar.
      // At the shoulder all three pieces share the same spatial adjustment.
      const taper=part==='shirt'?smooth(vertex.y,.14,.36):
        part==='sleeve'?1-smooth(vertex.y,.05,.67):1
      if(mask>0||taper>0){
        vertex.applyMatrix4(toRoot)
        const distance=vertex.distanceTo(eye)
        const influence=mask*(1-smooth(distance,NEAR_CLOTH,FAR_CLOTH))
        const amount=taper*(1-smooth(distance,FULL_INSET,END_INSET))
        if(influence>0||amount>0){
          saved.moved[i]=1
          if(amount>0){
            // +Z is back. Relief Revised itself stays independent of pitch.
            inset.copy(vertex).sub(hip).applyQuaternion(intoTorso)
            const dx=T.MathUtils.clamp(-.21*inset.x,-MAX_INWARD,MAX_INWARD)
            const dz=T.MathUtils.clamp(.036-.20*inset.z,0,MAX_REAR)
            inset.set(dx,0,dz).applyQuaternion(torsoAxes)
            vertex.addScaledVector(inset,amount)
            // Shift the overlapping cap, proximal sleeve and shirt together
            // using the existing distance and seam tapers. No scale or mask.
            if(gain>0)vertex.addScaledVector(extraShift,amount)
          }
          vertex.addScaledVector(shift,influence).applyMatrix4(toMesh)
          dst.setXYZ(i,vertex.x,vertex.y,vertex.z)
          continue
        }
      }
      dst.setXYZ(i,src.getX(i),src.getY(i),src.getZ(i))
    }
    dst.needsUpdate=true
    saved.copy.computeVertexNormals()
    // Keep the original shading on the untouched portion of the shirt and sleeve.
    const normals=saved.copy.attributes.normal,originals=source.attributes.normal
    for(let i=0;i<src.count;i++)if(!saved.moved[i])normals.copyAt(i,originals,i)
    normals.needsUpdate=true
    saved.copy.computeBoundingBox()
    saved.copy.computeBoundingSphere()
    saved.relative.copy(toRoot)
    saved.eye.copy(eye)
    saved.shift.copy(shift)
    saved.hip.copy(hip)
    saved.axes.copy(torsoAxes)
    saved.gain=gain
    saved.valid=true
    return saved.copy
  }

  function during(avatar,camera,variant,draw){
    if(!avatar||!caches[variant])return draw()
    // The world camera is unchanged. Work in body coordinates so left and
    // right are symmetric and the clothing follows a bending or seated torso.
    avatar.root.updateWorldMatrix(true,true)
    rootFromWorld.copy(avatar.root.matrixWorld).invert()
    eye.copy(camera.position).applyMatrix4(rootFromWorld)
    hip.copy(avatar.torso.position)
    torsoAxes.copy(avatar.torso.quaternion)
    intoTorso.copy(torsoAxes).invert()
    shift.set(0,-DOWN,BACK).applyQuaternion(torsoAxes)
    let gain=0
    if(variant==='C'){
      forward.set(0,0,-1).applyQuaternion(camera.quaternion)
        .transformDirection(rootFromWorld).applyQuaternion(intoTorso)
      gain=smooth(-forward.y,FROM,TO)
      extraShift.set(0,-EXTRA_DOWN,EXTRA_BACK).applyQuaternion(torsoAxes).multiplyScalar(gain)
    }
    const restore=[]
    function use(mesh,part,source=mesh.geometry){
      const preview=shape(mesh,source,part,caches[variant],gain)
      restore.push([mesh,mesh.geometry])
      mesh.geometry=preview
    }
    try{
      avatar.torso.traverse(m=>{if(m.isMesh)use(m,'shirt')})
      for(const arm of avatar.links){
        use(arm.shoulder,'cap')
        arm.upper.traverse(m=>{if(m.isMesh)use(m,'sleeve',avatar.sleeveSource())})
      }
      return draw()
    }finally{
      // Even a failed render or pick must leave the full third-person rig intact.
      for(const [mesh,original] of restore)mesh.geometry=original
    }
  }
  function dispose(){
    for(const cache of Object.values(caches)){
      for(const {copy} of cache.values())copy.dispose()
      cache.clear()
    }
  }
  return {during,dispose}
}
