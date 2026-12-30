// Optional, private Studio pass. Call after receipt verification and inspect(),
// before prepare(), studioFlex() or guard(). No imports or material changes.
const leoHash='d12c658ad8a9df0e1c6814cc903bf00feb9043aef62a61a3fbc666fee6d2741c'
const fitted=new WeakSet()
function step(x,a,b){
  const t=Math.min(1,Math.max(0,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
// The cuff edge stays sewn to its source at row 10. The saddle ends at
// row 39, where the cloth starts sharing the chest. Values are mm of
// lateral shaping along the pattern's curved centreline, rows 10 to 39.
const leo=[
  0,.5,1.9,3.7,5.5,6.8,7.5,7.7,7.6,7.1,
  6.5,6.1,6.1,6.55,7.4,8.35,9.45,10.1,10.45,11.2,
  12.6,13.9,14.8,15.4,16,16,18.5,12,4.5,0]
const nia=[
  0,.3,1.2,2.5,3.9,5.2,6.4,7.3,7.9,8.2,
  8.7,9.15,9.5,9.6,9.6,9.3,9,8.7,8.4,8.1,
  7.8,7.6,7.5,7.3,7.1,6.9,6.4,4.6,1.9,0]
const niaHash='99d834f62b39f504de8aa42904c3f8b83ca6f69e57c5094932efa9ca8df7af65'

export function fitLeoSleeves(outfit,{enabled=false,who,version,verifiedHash}={}){
  if(!enabled||who!=='leo'&&who!=='nia')return false
  const male=who==='leo',ease=male?leo:nia
  if(enabled!==true||version!=='v4'||verifiedHash!==(male?leoHash:niaHash))throw Error('V4 sleeve receipt')
  const g=outfit?.geometry,skin=outfit?.skeleton
  if(!outfit?.isSkinnedMesh||skin?.bones.length!==53||g?.index?.count!==92208||fitted.has(g))
    throw Error('V4 sleeve source')
  const {position:p,normal:n,skinIndex:j,skinWeight:w}=g.attributes
  if(p?.count!==16112||p.version||n?.version||[p,n,j,w].some(a=>a?.count!==p.count))throw Error('V4 sleeve attributes')
  // Follow actual mesh edges rather than shrinking about a straight arm.
  // The forearm centres sit up to 23 mm off the bone line in this pattern.
  const index=g.index.array,first=new Int32Array(p.count).fill(-1),link=new Int32Array(index.length)
  for(let i=0;i<index.length;i++){
    link[i]=first[index[i]]
    first[index[i]]=i
  }
  const copy=g.clone(),dst=copy.attributes.position,claimed=new Uint8Array(p.count)
  try{
    for(const side of ['.L','.R']){
      const id=skin.bones.findIndex(b=>b.userData.profileName==='Hand'+side)
      if(id<=0)throw Error('V4 sleeve hand')
      const seen=new Uint8Array(p.count),centre=skin.bones[id].position.clone(),v=centre.clone()
      const previous=centre.clone(),across=centre.clone()
      // Use a single linear map across the blended elbow joint. A slide
      // along the hinge commutes with flexion about the same axis.
      const joint=name=>{
        const at=skin.bones.findIndex(b=>b.userData.profileName===name+side)
        if(at<0||!skin.boneInverses?.[at])throw Error('V4 sleeve hinge')
        return centre.clone().setFromMatrixPosition(skin.boneInverses[at].clone().invert())
      }
      const elbow=joint('Forearm'),hinge=joint('Hand').sub(elbow).cross(v.set(0,0,1)).normalize()
      const bend=v.clone()
      let row=[]
      for(let i=0;i<p.count;i++)for(let k=0;k<4;k++){
        if(j.getComponent(i,k)!==id)continue
        const weight=w.getComponent(i,k)
        if(weight>.15){
          seen[i]=1
          if(weight<.18)row.push(i)
        }
      }
      // Trace from the first unsplit ring above the trim to the shoulder join.
      for(let r=10;r<=39;r++){
        const mm=ease[r-10]
        // The upper forearm and biceps are oval. Retain a little more
        // depth in the bend plane to avoid a pinched elbow in flexion.
        const depth=1-.36*step(r,15,27)*(1-step(r,male?28:30,male?32:36))
        if(row.length!==56)throw Error('V4 sleeve ring')
        const next=[]
        centre.set(0,0,0)
        for(const i of row)centre.add(v.fromBufferAttribute(p,i))
        centre.divideScalar(row.length)
        if(r>10)across.set(centre.y-previous.y,previous.x-centre.x,0).normalize()
        previous.copy(centre)
        let sum=0
        for(const i of row){
          if(claimed[i])throw Error('V4 sleeve overlap')
          claimed[i]=mm?3:2
          v.fromBufferAttribute(p,i).sub(centre)
          const radius=v.length()
          sum+=radius
          if(!(radius>.038&&radius<.122))throw Error('V4 sleeve radius')
          if(mm){
            // The inner saddle turns sharply into the armpit. Leave that crease
            // at the source position and blend out toward the deltoid.
            const saddle=male?step(Math.abs(p.getX(i)),.223,.275):step(Math.abs(p.getX(i)),.186,.225)
            const take=mm*.001*saddle/radius
            const lateral=v.dot(across)
            v.multiplyScalar(1-take*depth).addScaledVector(across,-take*(1-depth)*lateral).add(centre)
            if(male&&r>24&&r<35){
              bend.fromBufferAttribute(p,i).sub(elbow)
              bend.addScaledVector(hinge,-.102*(1-step(r,24,27)*(1-step(r,31,32)))*bend.dot(hinge)).add(elbow)
              v.lerp(bend,step(r,24,27)*(1-step(r,30,34)))
            }
            // Maintain authored clearance on the compressed side of the hinge.
            if(!male&&r>24&&r<35){
              bend.fromBufferAttribute(p,i)
              v.lerp(bend,step(r,24,27)*(1-step(r,31,35)))
            }
            // Soften the cloth on the inside of the bend above the hinge.
            if(male)v.z-=0.0045*step(r,30,34)*(1-step(r,35,39))*saddle*step(v.z-centre.z,0,.048)
            dst.setXYZ(i,v.x,v.y,v.z)
          }
          // One oriented neighbour per incident face covers each closed ring.
          for(let h=first[i];h!==-1;h=link[h]){
            const k=index[h%3===2?h-2:h+1]
            if(!seen[k]){seen[k]=1;next.push(k)}
          }
        }
        // Cloning already fitted geometry resets Three's version numbers.
        // Confirm the source section at the upper arm before committing.
        if(r===35&&Math.abs(sum/row.length-(male ? .07817 : .0604))>.0001)throw Error('V4 sleeve section')
        row=next
      }
    }
    // Area-weighted normals as in studioFlex. Include one fixed row on
    // each end in the normal update. Retain all other authored normals.
    copy.computeVertexNormals()
    const normal=copy.attributes.normal
    for(let i=0;i<p.count;i++)if(claimed[i]>=2){
      if(claimed[i]===3)p.setXYZ(i,dst.getX(i),dst.getY(i),dst.getZ(i))
      n.setXYZ(i,normal.getX(i),normal.getY(i),normal.getZ(i))
    }
    p.needsUpdate=n.needsUpdate=true
    fitted.add(g)
    return true
  }finally{copy.dispose()}
}
