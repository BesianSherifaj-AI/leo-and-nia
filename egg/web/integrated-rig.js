// The approved one-file figures of Leo and Nia (models/rig/leo.glb, nia.glb): body, face, hair and
// clothes on one 55-joint skeleton, without morph targets, helper joints or detail levels.
// checkRig proves which rig a file holds and refuses everything else. prepareRig then runs once per
// file read, before human.js clones it, so no wearer can receive a correction twice.
import {fitLimbFibres} from './rig-fibres.js'
import {createArms} from './arms.js'
import {pivot,stance as eyepieceStance} from './eyepiece.js'
import {resumeTargets} from './motion/targets.js'
import {hairSwatch} from './scalp-paint.js'
import {byId as wardrobePieces} from './garmentList.js'
import {hairStyles,savedHairStyle} from './hair-choice.js'
import {Object3D,Vector3,Quaternion,DoubleSide,BufferGeometry,BufferAttribute,MathUtils,Matrix4} from './vendor/three.module.min.js'

const sides=names=>['l','r'].flatMap(k=>names.map(([bone,parent])=>[bone+'_'+k,/^(spine_03|pelvis|head)$/.test(parent)?parent:parent+'_'+k]))
const digits=['thumb','index','middle','ring','pinky'].flatMap(d=>[[d+'_01','hand'],[d+'_02',d+'_01'],[d+'_03',d+'_02']])
// Every joint with its parent. The names motion, face, soft body, gaze and the eye views ask for are all here.
export const joints=Object.freeze(Object.fromEntries([['Root',null],['pelvis','Root'],['spine_01','pelvis'],['spine_02','spine_01'],
  ['spine_03','spine_02'],['neck_01','spine_03'],['head','neck_01'],
  ...sides([['eye','head'],['clavicle','spine_03'],['upperarm','clavicle'],['lowerarm','upperarm'],['hand','lowerarm'],...digits,
    ['thigh','pelvis'],['calf','thigh'],['foot','calf'],['ball','foot']])]))
export const marks=Object.freeze(['l','r'].flatMap(k=>['palm','palmNormal','sole','heel','ball','toe',
  'thumbTip','indexTip','middleTip','ringTip','pinkyTip'].map(m=>m+'_'+k)))
// Triangles per mesh of the two approved files, and the size human.js, bodies.js and the engine expect.
const face=(who,brow,lashL,lashR)=>({[who+'_browL001']:brow,[who+'_browR001']:brow,[who+'_eyeL_1']:14400,[who+'_eyeL_2']:7008,
  [who+'_eyeR_1']:14400,[who+'_eyeR_2']:7008,[who+'_lashL001']:lashL,[who+'_lashR001']:lashR})
const rigs={
  leo:{stature:1.80,measured:1.82,briefs:'Leo_briefs',meshes:{Near_Head:86712,Near_Pants:35047,Near_Shirt:29565,Leo_briefs:7965,
    Leo_hair001:216020,Leo_stubble001:11256,...face('Leo',16320,3408,3408)}},
  nia:{stature:1.68,measured:1.68,briefs:'Nia_briefs',meshes:{Near_Head:86712,Near_Pants:2592,Near_Shirt:27773,Nia_briefs:6744,
    Nia_hair001:205352,Nia_hair_fine001:48384,...face('Nia',19680,6636,6608)}}
}
const clothing=/^(Near_Shirt|Near_Pants|(Leo|Nia)_briefs)$/

function height(scene){
  const p=scene.getObjectByName('Near_Head').geometry.attributes.position
  let lo=Infinity,hi=-Infinity
  for(let i=0;i<p.count;i++){const y=p.getY(i);lo=Math.min(lo,y);hi=Math.max(hi,y)}
  return {lo,hi}
}

// Throws on the first fact that differs. Nothing is renamed, guessed or replaced.
export function checkRig(scene,who){
  const spec=rigs[who],fail=text=>{throw Error('Integrated rig '+who+': '+text)}
  if(!spec)fail('there is no approved rig of that name')
  if(scene.userData.approvedStill!==true)fail('the approval mark is missing')
  const bones=new Map(),meshes=new Map()
  scene.traverse(o=>{
    if(o.isBone){if(!bones.has(o.name))bones.set(o.name,[]);bones.get(o.name).push(o)}
    if(o.isMesh){if(!meshes.has(o.name))meshes.set(o.name,[]);meshes.get(o.name).push(o)}
  })
  for(const [name,parent] of Object.entries(joints)){
    const found=bones.get(name)||[]
    if(!found.length)fail('joint '+name+' is missing')
    if(found.length>1)fail('joint '+name+' exists '+found.length+' times')
    const at=found[0].parent
    if(parent?at?.name!==parent:at?.isBone)fail('joint '+name+' hangs under '+at?.name+' instead of '+parent)
    if(![...found[0].position,...found[0].quaternion,...found[0].scale].every(Number.isFinite))fail('joint '+name+' has no finite rest pose')
  }
  // GLTFLoader renames a second node of the same name, so a doubled joint shows up here.
  for(const name of bones.keys())if(!(name in joints))fail('unexpected joint '+name)
  for(const name of marks){
    const v=scene.userData.marks?.[name]
    if(!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite))fail('contact mark '+name+' is missing')
  }
  for(const [name,triangles] of Object.entries(spec.meshes)){
    const found=meshes.get(name)||[]
    if(found.length!==1)fail('mesh '+name+' exists '+found.length+' times')
    const m=found[0]
    if(!m.isSkinnedMesh||m.geometry.index?.count!==3*triangles)fail('mesh '+name+' is not the approved one')
    if(m.morphTargetInfluences?.length)fail('mesh '+name+' has unexpected morph targets')
    if(m.skeleton.bones.length!==55||m.skeleton.bones.some(b=>bones.get(b.name)?.[0]!==b))fail('mesh '+name+' is bound to another skeleton')
  }
  for(const name of meshes.keys())if(!(name in spec.meshes))fail('unexpected mesh '+name)
  const {lo,hi}=height(scene)
  if(Math.abs(lo)>.002||Math.abs(hi-lo-spec.measured)>.002)fail('stands '+(hi-lo).toFixed(3)+' m from '+lo.toFixed(3)+' m')
  return spec
}

// From work/playable-prep/play/cloth.js, unchanged: average influences along the sewn surface only.
// Weld duplicated shading vertices for this operation so changing normals cannot open a seam.
export function relaxCloth(mesh) {
  const {position:p,skinIndex:j,skinWeight:w}=mesh.geometry.attributes
  const index=mesh.geometry.index.array, count=p.count
  const unique=new Map(), ids=new Uint32Array(count), neighbors=[], source=[]
  for(let i=0;i<count;i++){
    const key=[p.getX(i),p.getY(i),p.getZ(i)].map(x=>Math.round(x*1e6)).join(',')
    if(!unique.has(key)){
      unique.set(key,source.length)
      source.push(i)
      neighbors.push(new Set())
    }
    ids[i]=unique.get(key)
  }
  for(let i=0;i<index.length;i++){
    const a=ids[index[i]],b=ids[index[i%3===2?i-2:i+1]]
    if(a!==b){neighbors[a].add(b);neighbors[b].add(a)}
  }
  const bones=[...new Set(j.array)]
  const k=bones.length
  if(mesh.name==='Near_Shirt'){
    // Soften hard ridges left by decimation. Keep the original silhouette
    // and the normals of the neckline and lower hem.
    const normal=mesh.geometry.attributes.normal
    let src=new Float32Array(source.length*3), dst=new Float32Array(src.length)
    source.forEach((v,i)=>{
      for(let c=0;c<3;c++)src[i*3+c]=normal.getComponent(v,c)
    })
    for(let step=0;step<8;step++){
      for(let i=0;i<source.length;i++){
        const n=neighbors[i]
        for(let c=0;c<3;c++){
          let total=0
          for(const v of n)total+=src[v*3+c]
          dst[i*3+c]=.45*src[i*3+c]+.55*total/Math.max(1,n.size)
        }
      }
      ;[src,dst]=[dst,src]
    }
    for(let i=0;i<count;i++){
      const y=p.getY(i), x=Math.abs(p.getX(i)), q=3*ids[i]
      const f=.84*Math.min(1,Math.max(0,(y-1.01)/.19),Math.max(0,(x-.05)/.09))
      if(!f)continue
      const v=[0,1,2].map(c=>normal.getComponent(i,c)*(1-f)+f*src[q+c])
      const length=Math.hypot(...v)
      if(length>.15)normal.setXYZ(i,v[0]/length,v[1]/length,v[2]/length)
    }
    normal.needsUpdate=true
  }
  let a=new Float32Array(source.length*k),b=new Float32Array(a.length)
  source.forEach((v,i)=>{
    for(let t=0;t<4;t++)a[i*k+bones.indexOf(j.getComponent(v,t))]+=w.getComponent(v,t)
  })
  for(let step=0;step<15;step++){
    for(let i=0;i<source.length;i++){
      const n=neighbors[i], r=.65/Math.max(n.size,1)
      for(let c=0;c<k;c++)b[i*k+c]=a[i*k+c]*(1-r*n.size)
      for(const m of n)for(let c=0;c<k;c++)b[i*k+c]+=a[m*k+c]*r
    }
    ;[a,b]=[b,a]
  }
  const order=bones.map((_,i)=>i)
  for(let i=0;i<count;i++){
    const o=ids[i]*k
    order.sort((u,v)=>a[o+v]-a[o+u])
    const sum=a[o+order[0]]+a[o+order[1]]+a[o+order[2]]+a[o+order[3]]
    for(let t=0;t<4;t++){
      j.setComponent(i,t,bones[order[t]])
      w.setComponent(i,t,a[o+order[t]]/sum)
    }
  }
}

// Ease the flat front and side panels towards rounded sections of cloth.
// The hips need room for the waistband. Fade the fit out sooner at the
// armholes so the upper sleeves can still track a working arm.
function shapeShirt(mesh){
  const {position:p,normal:n}=mesh.geometry.attributes
  const step=MathUtils.smoothstep,normal=new Vector3(),target=new Vector3()
  const width=y=>.178+.04*(1-step(y,.82,1.084))+.042*step(y,1.132,1.31)
  const depth=y=>.148+.022*(1-step(y,.918,1.095))+.009*step(y,1.116,1.30)
  const centre=y=>.011+.015*step(y,.956,1.086)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const arm=step(Math.abs(x),.09,.2)
    const mix=(.53+.25*step(y,.89,1.055))*(1-step(y,1.165-.056*arm,1.315-.107*arm))*
      (1-step(Math.abs(x),.202,.265)*step(y,1.12,1.18))
    const chest=step(y,1.135,1.285)*(1-step(y,1.33,1.449))*step(z,.085,.143)*(1-step(Math.abs(x),.118,.194))
    // Bring the low inside corners towards the arm, leaving room on the outer edge.
    const rim=step(Math.abs(x),.209,.24)*(1-step(Math.abs(x),.24,.279))*
      step(y,1.15,1.19)*(1-step(y,1.196,1.261))*(1-step(Math.abs(z+.005),.024,.08))
    const outer=step(Math.abs(x),.288,.343)*(1-step(y,1.275,1.403))
    if(!mix&&!chest&&!rim&&!outer)continue
    const w=width(y),d=depth(y),c=centre(y)
    const radius=Math.hypot(x/w,(z-c)/d)
    // Preserve the underside of the armhole and the front of the hem.
    // Bound the radial change smoothly to 27 mm even at boxy corners.
    const rise=step(y,.842,1.038)
    const fold=step(Math.abs(x),.091,.159)*step(y,.986,1.16)
    const pull=(1-fold)*mix*(1-1/radius)*(1-step(z,0,.12)*(1-rise))
    const scale=1-pull/Math.hypot(1,pull*Math.hypot(x,z-c)/.027)
    const lift=.007*chest*(1-step(Math.abs(x),.012,.104))
    p.setXYZ(i,x*scale+Math.sign(x)*(.008*rim-.004*outer),
      y+.005*rim-.003*outer,c+(z-c)*scale+lift)
    // Blend in the section normal, including the slope of the drape.
    const h=.001,nx=x/(w*w),nz=(z-c)/(d*d)
    const ny=-(nx*x*(width(y+h)-width(y-h))/w+nz*(z-c)*(depth(y+h)-depth(y-h))/d+
      nz*(centre(y+h)-centre(y-h)))/(2*h)
    target.set(nx,ny,nz).normalize()
    normal.fromBufferAttribute(n,i).lerp(target,mix+(1-mix)*.65*chest).normalize()
    n.setXYZ(i,normal.x,normal.y,normal.z)
  }
}

// Carry the inside of Leo's sleeves with the upper arms, fading into
// the yoke and side seams. Fit after baking the muscle fields so loose
// cloth at the armpit doesn't acquire a second biceps bulge.
function fitSleeves(mesh){
  const skin=mesh.name==='Near_Skin'
  const {position:p,normal:n,skinIndex:j,skinWeight:w}=mesh.geometry.attributes
  const arms=['upperarm_l','upperarm_r'].map(name=>mesh.skeleton.bones.findIndex(b=>b.name===name))
  const step=MathUtils.smoothstep,v=new Vector3()
  const take=(x,y)=>Math.sign(x)*.014*step(Math.abs(x),.14,.214)*
    (1-step(Math.abs(x),.224,.276))*step(y,1.025,1.153)*(1-step(y,1.158,1.23))
  for(let i=0;i<p.count;i++){
    const y=p.getY(i)
    if(skin&&(y<=1.12||y>=1.43))continue
    const x=p.getX(i),z=p.getZ(i)
    // Ease in the excess at the sides, keeping the lower hem, yoke and
    // outer cuff fixed. Transform the normals by the inverse transpose.
    const pull=skin?0:take(x,y)
    if(pull){
      p.setX(i,x-pull)
      const dx=(take(x+.0005,y)-take(x-.0005,y))*1000
      const dy=(take(x,y+.0005)-take(x,y-.0005))*1000
      v.fromBufferAttribute(n,i)
      v.x/=1-dx
      v.y+=dy*v.x
      v.normalize()
      n.setXYZ(i,v.x,v.y,v.z)
    }
    const cuff=skin?0:step(Math.abs(x),.152,.232)*step(y,1.07,1.215)*
      (1-step(y,1.29,1.4))*(1-step(Math.abs(z+.006),.078,.14))
    // During a reach the inside of the sleeve passes the chest. Blend the
    // shoulder and the cloth with it, all the way around the armhole. Use
    // the fitted width and let the back panel keep more of its spine weight.
    const width=Math.abs(x-pull)
    const inner=skin ? .105 : .11+.02*step(-z,.06,.105)
    let shoulder=step(width,inner,.215)*(1-step(width,.295,.34))*
      step(y,1.12,1.25)*(1-step(y,1.33,1.43))
    if(!cuff&&!shoulder)continue
    const arm=arms[x>0?0:1]
    let slot=0
    while(slot<3&&j.getComponent(i,slot)!==arm)slot++
    const present=j.getComponent(i,slot)===arm
    if(skin){
      // Leave the armpit crease free unless the upper arm already leads.
      // Ease off on the front of the chest as it curves away from the sleeve.
      const surface=step(Math.abs(z),.04,.055)*(1-.25*step(z,.106,.15))
      shoulder*=Math.max(surface,present?step(w.getComponent(i,slot),.60,.72):0)
      if(!shoulder)continue
    }
    const share=cuff+(1-cuff)*shoulder
    // Skin slots need not be sorted. Keep the three strongest influences
    // if the arm is absent, renormalizing the remainder before blending.
    if(!present)for(let k=0;k<3;k++)if(w.getComponent(i,k)<w.getComponent(i,slot))slot=k
    const scale=(1-share)/(present?1:1-w.getComponent(i,slot))
    if(!present){j.setComponent(i,slot,arm);w.setComponent(i,slot,0)}
    for(let k=0;k<4;k++)w.setComponent(i,k,w.getComponent(i,k)*scale+(k===slot?share:0))
  }
  if(!skin)shapeShirt(mesh)
}

// Keep the seat and cuffs clear as before. Ease Nia's waistband in around
// the centre of the waist, with a shallow dip in front above the briefs.
function clearPants(node){
  const p = node.geometry.attributes.position
  for (let i=0;i<p.count;i++) {
    const y=p.getY(i),ease=MathUtils.smoothstep(y,.71,.79)
    const x=p.getX(i)*(1+.025*ease),z=p.getZ(i)*(1+.075*ease)
    const waist=MathUtils.smoothstep(y,.92,.993)
    p.setXYZ(i,x*(1-.058*waist),y-.006*waist*MathUtils.smoothstep(z,.005,.16),
      z-.075*waist*(z-.024))
  }
  p.needsUpdate = true
  node.geometry.computeVertexNormals()
}

// Near_Head holds the skin of the whole person. Move the triangles that follow the head into a mesh of
// their own. Both halves keep the same vertices, so the picture is the same until the head is hidden.
function splitHead(source){
  const g=source.geometry,{skinIndex:j,skinWeight:w}=g.attributes,index=g.index.array
  const own=new Set(source.skeleton.bones.flatMap((b,i)=>['head','eye_l','eye_r'].includes(b.name)?[i]:[]))
  const isHead=new Uint8Array(w.count)
  for(let i=0;i<w.count;i++){
    let sum=0
    for(let t=0;t<4;t++)if(own.has(j.getComponent(i,t)))sum+=w.getComponent(i,t)
    isHead[i]=sum>=.5
  }
  const head=[],rest=[]
  for(let i=0;i<index.length;i+=3)
    (isHead[index[i]]&&isHead[index[i+1]]&&isHead[index[i+2]]?head:rest).push(index[i],index[i+1],index[i+2])
  const half=list=>{
    const part=new BufferGeometry()
    for(const [name,a] of Object.entries(g.attributes))part.setAttribute(name,a)
    return part.setIndex(new BufferAttribute(new index.constructor(list),1))
  }
  const skin=source.clone()
  skin.name='Near_Skin';skin.geometry=half(rest);skin.material=source.material.clone();skin.material.name='skin'
  source.geometry=half(head)
  source.parent.add(skin)
  g.dispose()
}

// The only place where size changes. Joint offsets, bind matrices and contact marks shrink together, so
// joints keep scale one and every solver still measures metres. The factor comes from the measured
// height of this file: a figure that already has the right size gives one.
function fitHeight(scene,spec){
  const {lo,hi}=height(scene),k=spec.stature/(hi-lo)
  if(Math.abs(k-1)<.001)return 1
  const binds=new Set(),grow=new Matrix4().makeScale(k,k,k)
  scene.traverse(o=>{
    if(o.isBone)o.position.multiplyScalar(k)
    if(o.isSkinnedMesh)binds.add(o.skeleton)
  })
  const done=new Set()
  for(const s of binds)for(const m of s.boneInverses)if(!done.has(m)){done.add(m);m.premultiply(grow)}
  const own=scene.userData.marks
  for(const name of marks)if(!name.startsWith('palmNormal'))own[name]=own[name].map(v=>v*k)
  scene.updateMatrixWorld(true)
  return k
}

// Keep the cuffs and seat in place. Ease the inseam towards the midline,
// then take in the extra fabric over the kneecap and its outer corner.
function fitTrouserLegs(mesh){
  const {position:p,normal:n}=mesh.geometry.attributes
  const step=MathUtils.smoothstep,v=new Vector3()
  const knee=y=>step(y,.435,.555)*(1-step(y,.57,.71))
  const front=(x,y,z)=>.018*knee(y)*step(Math.abs(x),.04,.106)*step(z,-.003,.083)
  const side=(x,y,z)=>Math.sign(x)*(
    .011*step(y,.23,.36)*(1-step(y,.45,.59))*step(Math.abs(x),.042,.078)*(1-step(Math.abs(x),.123,.209))
    +.008*knee(y)*step(Math.abs(x),.126,.201)*step(z,.005,.075))
  for(let i=0;i<p.count;i++){
    const y=p.getY(i)
    if(y<=.23||y>=.71)continue
    const x=p.getX(i),z=p.getZ(i),dx=side(x,y,z),dz=front(x,y,z)
    if(!dx&&!dz)continue
    p.setXYZ(i,x-dx,y,z-dz)
    // Inverse transpose of the two displacements, preserving seam shading.
    const h=.0005
    v.fromBufferAttribute(n,i)
    const a=1-(side(x+h,y,z)-side(x-h,y,z))/(2*h),b=(side(x,y,z+h)-side(x,y,z-h))/(2*h)
    const c=(front(x+h,y,z)-front(x-h,y,z))/(2*h),d=1-(front(x,y,z+h)-front(x,y,z-h))/(2*h)
    const det=a*d-b*c
    v.set((d*v.x+c*v.z)/det,v.y,(b*v.x+a*v.z)/det)
    v.y+=(v.x*(side(x,y+h,z)-side(x,y-h,z))+v.z*(front(x,y+h,z)-front(x,y-h,z)))/(2*h)
    v.normalize()
    n.setXYZ(i,v.x,v.y,v.z)
  }
}

// The recolour of work/playable-prep/play/rig.js. Brows, lashes and stubble left the export near white.
function recolour(scene,who){
  const seen=new Set()
  scene.traverse(o=>{for(const material of [].concat(o.isMesh?o.material:[])){
    if(seen.has(material))continue
    seen.add(material)
    if(!/ribbon_PBR/i.test(material.name)||!/hair|brow|lash|stubble/i.test(material.name))continue
    const color=material.color
    if(!material.map&&color&&Math.min(color.r,color.g,color.b)>.65)color.set(who==='nia'?0x352017:0x402a1e)
    material.roughness=Math.max(.82,material.roughness)
    material.metalness=0
    material.side=DoubleSide
  }})
}
// Each eyeball has a front cap, probably meant as a clear cornea, whose material is opaque: a white dome in
// front of the iris disc. Leave out the triangles of the ball that lie wholly in front of that disc.
function openIris(ball,iris){
  const box=o=>{o.geometry.computeBoundingBox();return o.geometry.boundingBox},middle=box(ball).getCenter(new Vector3())
  const disc=box(iris).getCenter(new Vector3()),axis=disc.clone().sub(middle).normalize(),v=new Vector3()
  const across=()=>{v.sub(disc);const along=v.dot(axis);return [along,Math.sqrt(Math.max(0,v.lengthSq()-along*along))]}
  let radius=0;const rim=iris.geometry.attributes.position
  for(let i=0;i<rim.count;i++)radius=Math.max(radius,across(v.fromBufferAttribute(rim,i))[1])
  const at=ball.geometry.attributes.position,covers=i=>{const [along,out]=across(v.fromBufferAttribute(at,i));return along>0&&out<=radius}
  const index=ball.geometry.index.array,keep=[]
  for(let i=0;i<index.length;i+=3)if(!(covers(index[i])&&covers(index[i+1])&&covers(index[i+2])))keep.push(index[i],index[i+1],index[i+2])
  ball.geometry.setIndex(keep)
}
// Settle the high, open back of the crew neck onto the trapezius. Leave the front
// neckline at its existing height and taper to the original shoulder surface.
function fitCollar(mesh){
  const {position:p,normal:n}=mesh.geometry.attributes,step=MathUtils.smoothstep
  const fit=(x,y,z,out)=>{
    const band=step(y,1.531,1.573)*(1-step(Math.abs(x),.096,.176))
    const rear=1-step(z,-.035,.051)
    return out.set(x*(1-.050*band),y-.009*band*rear,z+.002*band*rear)
  }
  const base=new Vector3(),a=new Vector3(),b=new Vector3(),c=new Vector3()
  const v=new Vector3(),cross=new Vector3(),h=.00001
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    if(y<=1.531||Math.abs(x)>=.176)continue
    fit(x,y,z,base)
    // Transport authored normals by the cofactor of the local deformation.
    fit(x+h,y,z,a).sub(base)
    fit(x,y+h,z,b).sub(base)
    fit(x,y,z+h,c).sub(base)
    v.crossVectors(b,c).multiplyScalar(n.getX(i))
      .addScaledVector(cross.crossVectors(c,a),n.getY(i))
      .addScaledVector(cross.crossVectors(a,b),n.getZ(i)).normalize()
    p.setXYZ(i,base.x,base.y,base.z)
    n.setXYZ(i,v.x,v.y,v.z)
  }
  p.needsUpdate=n.needsUpdate=true
}
export function prepareRig(scene,who){
  if(scene.userData.integratedRig)throw Error('Integrated rig '+who+' was already prepared')
  const spec=checkRig(scene,who),get=name=>scene.getObjectByName(name)
  const factor=fitHeight(scene,spec)
  if(who==='leo'){
    relaxCloth(get('Near_Shirt'))
    relaxCloth(get('Near_Pants'))
    fitCollar(get('Near_Shirt'))
  }else clearPants(get('Near_Pants'))
  splitHead(get('Near_Head'))
  fitLimbFibres(get('Near_Skin'),get('Near_Shirt'),get('Near_Pants'))
  if(who==='leo'){fitSleeves(get('Near_Shirt'));fitSleeves(get('Near_Skin'))}
  if(who==='leo')fitTrouserLegs(get('Near_Pants'))
  recolour(scene,who)
  const Name=who==='leo'?'Leo':'Nia'
  for(const k of ['L','R'])openIris(get(Name+'_eye'+k+'_1'),get(Name+'_eye'+k+'_2'))
  scene.traverse(o=>{if(o.isMesh&&!clothing.test(o.name)&&o.name!=='Near_Skin')o.userData.headPart=true})
  scene.userData.integratedRig={who,factor,stature:spec.stature,briefs:spec.briefs}
}

import {createMotion} from './motion.js'
// The joints of the original bodies that carry the arms, in their rest pose, measured from their files: parent, local
// place and turn. `frame` holds the pelvis, `marks` are points on hands and shoes. The engine aims a free palm, keeps
// it off the trouser seam and turns the wrist for these proportions. It searches the side of the elbow in steps, so a
// rounded place can choose another step: keep every digit.
const originalArms={
  leo:{frame:[0,0,0,-4.3297802811774664e-17,0.7071067811865476,0.7071067811865475,4.329780281177467e-17,1,0.9999999999999998,0.9999999999999998],joints:{
    pelvis:['',-0.024,-0.002,0.9378000000000001,0.5716759829590848,0,0,0.8204794759820407],
    spine_01:['pelvis',0.003360000000000002,0.0833866860050183,0.011984805926692266,0.24653989469612964,0,0,0.9691326433070043],
    spine_02:['spine_01',0.002999999999999999,0.07231527160155693,-0.013808203836598809,-0.13773206093957574,0,0,0.9904695247150903],
    spine_03:['spine_02',0.005639999999999999,0.1378773703177203,0.01211866041566556,-0.01413660209524645,0,0,0.9999000732479225],
    thigh_l:['pelvis',0.092,-0.002020521582360657,-0.006075976673359962,0.9637651202382554,0.07680469051748619,-0.22468610685980853,-0.12154828633443192],
    calf_l:['thigh_l',-0.016575146695506193,0.43496981715608984,0.024235126851792507,0.05080241115313699,0.24344291775605992,-0.018181030972863086,0.9684131922522574],
    foot_l:['calf_l',-0.016948067066667252,0.4105808307636303,0.045927253827653364,-0.5360378770398485,-0.040425836027386246,0.034991585036719126,0.842499100970866],
    ball_l:['foot_l',0.026745719821827524,0.14350511617977801,-0.00802766118062527,-0.2479005514197062,-0.2699919170409415,0.11433227760184682,0.923351402033233],
    clavicle_l:['spine_03',0.023,0.18173297256640142,0.07898181235056362,-0.012274458055395659,-0.047945741815127875,0.7598444802071673,-0.6482182575490627],
    upperarm_l:['clavicle_l',-0.02253891333282665,0.1837829589435391,-0.01954025045214909,-0.07485478670878426,0.03244684760215782,-0.625714600384252,0.7757739373383462],
    lowerarm_l:['upperarm_l',-2.559959004222456e-7,0.3010571150103203,-6.52170501491689e-8,0.13209102648866491,0.22557426484007276,0.01635308910694526,0.9650910776914746],
    hand_l:['lowerarm_l',8.084119024198699e-8,0.2571662157984699,5.1523011343479475e-8,0.22600214990171205,0.526315986461092,0.10133321313586033,0.8134163082646265],
    index_01_l:['hand_l',-0.006268406635514201,0.10808177531830943,0.003315420345603802,0.02726968477298894,0.3588211074705193,-0.3320305061115523,0.8719286210105265],
    middle_01_l:['hand_l',0.005978483578583993,0.09981827102022034,-0.009091706383241832,0.002899323479863687,0.26305203496975443,-0.32138577052651823,0.9096737917103617],
    pinky_01_l:['hand_l',0.035550575768376835,0.08324372428116744,-0.01649465269230157,-0.06890104917453498,0.1262809020690998,-0.2957102969616901,0.9443840317720815],
    thigh_r:['pelvis',-0.092,0.005484252992515981,-0.003304991545235725,0.9637651202382554,-0.07680469051748619,0.22468610685980853,-0.12154828633443192],
    calf_r:['thigh_r',0.01623092111094801,0.4393641018407977,0.05636521897781124,0.05080241115313699,-0.24344291775605992,0.018181030972863086,0.9684131922522574],
    foot_r:['calf_r',0.04800334666782173,0.406808603540847,0.02913875087433157,-0.5360378770398485,0.040425836027386246,-0.034991585036719126,0.842499100970866],
    ball_r:['foot_r',-0.026950694681492374,0.14357665457889202,-0.00806261861331374,-0.2479005514197062,0.2699919170409415,-0.11433227760184682,0.923351402033233],
    clavicle_r:['spine_03',-0.023000000000000003,0.17383528464322762,0.07770645927468339,0.012274458055395659,-0.047945741815127875,0.7598444802071673,0.6482182575490627],
    upperarm_r:['clavicle_r',0.022538913332826427,0.18378295894353913,-0.019540250452149105,-0.07366916371716246,-0.032279080501340145,0.6162282951496244,0.7834498092004294],
    lowerarm_r:['upperarm_r',2.5633246353296e-7,0.3014529209635892,-6.530279235417158e-8,0.12989220406386282,-0.21179321194892267,-0.027606134385389756,0.9682507691915799],
    hand_r:['lowerarm_r',-8.108875304557728e-8,0.2579537447003538,5.1680792104158435e-8,0.24039469154600643,-0.5261101242701318,-0.08367643207910412,0.8114288534008868],
    index_01_r:['hand_r',0.00626421153685186,0.10709335558531619,0.0034913149365186635,0.029558945013622478,-0.3626696426730475,0.32757529922562245,0.8719469148923743],
    middle_01_r:['hand_r',-0.00593614543298171,0.09911138265351915,-0.009027321161878155,0.005431255881238667,-0.2672679388534995,0.31600534368476974,0.9103180614945664],
    pinky_01_r:['hand_r',-0.035488611433257766,0.08281900921002516,-0.017264643302156032,-0.05998573769026661,-0.12999053750400885,0.2892991069421296,0.9464725025882473],
  },marks:{
    sole_l:[-0.00034695,0.04031374,0.08046541],heel_l:[0.00045676,0.00386111,0.0987319],ball_l:[0.01803241,-0.00274011,0.02750134],toe_l:[0.02329556,0.05288924,0.029593],palm_l:[0.00298924,0.04990914,-0.00454585],palmNormal_l:[0.45343816,0.05387427,0.88965802],
    sole_r:[0.00034695,0.04031374,0.08046541],heel_r:[-0.00045138,0.00410504,0.09860967],ball_r:[-0.01803241,-0.00274011,0.02750134],toe_r:[-0.02327028,0.05262209,0.02958295],palm_r:[-0.00296807,0.04955569,-0.00451366],palmNormal_r:[-0.46872731,0.05224252,0.8817967],
  }},
  nia:{frame:[0,0,0,-4.3297802811774664e-17,0.7071067811865476,0.7071067811865475,4.329780281177467e-17,1,0.9999999999999998,0.9999999999999998],joints:{
    pelvis:['',-0.024,-0.002,0.87528,0.4855897789628985,0,0,0.8741868030156731],
    spine_01:['pelvis',0.003360000000000002,0.06725766309795367,0.02108298662813607,0.4234355718125324,0,0,0.905926220243014],
    spine_02:['spine_01',0.002999999999999999,0.056864546052095566,-0.02212353503147957,-0.09150739796543406,0,0,0.9958043965144942],
    spine_03:['spine_02',0.005639999999999999,0.1126950399972767,-0.021412519762331633,-0.06716750015077695,0,0,0.9977417135328639],
    thigh_l:['pelvis',0.089,-0.000753943745921748,-0.006358582297020743,0.9468804620560346,0.1021301495353941,-0.21124929086942748,-0.21991034591303915],
    calf_l:['thigh_l',-0.03132939833154061,0.40523208198543015,0.019285662622468863,0.06954675802959737,0.22469131731519854,-0.004089744955070572,0.971936383904284],
    foot_l:['calf_l',-0.007600246554544471,0.3840097756339186,0.024076568751891538,-0.5412086729529736,0.0238935200797933,-0.015427450817111691,0.8404072023608338],
    ball_l:['foot_l',0.011821490287583017,0.12778773551725414,-0.008040023028643657,-0.2532996636262328,0.3001151473445676,-0.050156421414982603,0.9182889045022968],
    clavicle_l:['spine_03',0.023,0.1920019741883956,0.04899226375417573,0.018879363837394674,0.00006616056043987953,0.7459785066388848,-0.6657023605761775],
    upperarm_l:['clavicle_l',-0.007949221347684832,0.14370206598020188,-0.022192929346691183,-0.052991451200212855,0.026410625888188145,-0.6350715817076221,0.7701808041280105],
    lowerarm_l:['upperarm_l',-1.9850444332725203e-7,0.2647457223963925,3.0724858351982576e-9,0.14970330183648836,0.12644270562644114,0.030743392079533156,0.980130607346063],
    hand_l:['lowerarm_l',2.575554330919161e-8,0.24084681548499043,-2.4218219207838843e-8,0.27942757410817387,0.5022829568033826,0.01542506448400739,0.8181650991814161],
    index_01_l:['hand_l',-0.006755321846468709,0.11057502709398803,-0.000490591971067017,-0.025784026877345798,0.42802012486954927,-0.35432990189860664,0.8310140054687211],
    middle_01_l:['hand_l',0.0024270647132263456,0.10301285202817956,-0.011607449203638945,-0.05515634880964583,0.3369971472297514,-0.34040730287408955,0.8760785170833639],
    pinky_01_l:['hand_l',0.027838152484527035,0.0876980257654092,-0.021428600257920594,-0.12747900142632465,0.19717811479176142,-0.29558444365798314,0.9260128141175555],
    thigh_r:['pelvis',-0.089,0.006037995077256886,-0.0021313412319525216,0.9468804620560346,-0.1021301495353941,0.21124929086942748,-0.21991034591303915],
    calf_r:['thigh_r',0.03162646569705334,0.40975198755241354,0.05020145087616264,0.06954675802959737,-0.22469131731519854,0.004089744955070572,0.971936383904284],
    foot_r:['calf_r',0.039981878380091984,0.38066950454838566,0.009666653758000934,-0.5412086729529736,-0.0238935200797933,0.015427450817111691,0.8404072023608338],
    ball_r:['foot_r',-0.011236860197122112,0.12725179219834193,-0.007839205794037692,-0.2532996636262328,-0.3001151473445676,0.050156421414982603,0.9182889045022968],
    clavicle_r:['spine_03',-0.023000000000000003,0.1840019741948895,0.04899258609609441,-0.018879363837394674,0.00006616056043987953,0.7459785066388848,0.6657023605761775],
    upperarm_r:['clavicle_r',0.007949221347684832,0.14370206598020185,-0.022192929346691183,-0.051990707286857334,-0.025855370433071793,0.6237892485876156,0.7794327678010969],
    lowerarm_r:['upperarm_r',1.9900158532148993e-7,0.2654087612982956,3.08018069383742e-9,0.14759103609968646,-0.1128516864089469,-0.04166699678236583,0.9817052736523402],
    hand_r:['lowerarm_r',-2.5946194137649314e-8,0.2426296417212095,-2.4397490430705382e-8,0.2918900624083682,-0.5010997098728139,0.016393298950933527,0.8145124504770482],
    index_01_r:['hand_r',0.006917179660892447,0.10883148116568664,-0.0004203231605925395,-0.03282015905217793,-0.43293384939869356,0.34036474717804066,0.8340521315140004],
    middle_01_r:['hand_r',-0.0023922620001555206,0.1015357069350944,-0.011441005053255592,-0.06212456927579427,-0.34059827320257696,0.3286939819809679,0.8786885798695776],
    pinky_01_r:['hand_r',-0.028056268667394413,0.08686409185537491,-0.02141741074550061,-0.13532017352197762,-0.19988693993121026,0.2848323025866721,0.9276875666333428],
  },marks:{
    sole_l:[-0.01060527,0.03913402,0.07356668],heel_l:[-0.01101603,0.00217062,0.09317026],ball_l:[-0.02234407,-0.00074149,0.0242733],toe_l:[-0.02018397,0.05498974,0.02796416],palm_l:[0.00121353,0.05150643,-0.00580372],palmNormal_l:[0.55444563,0.08027379,0.8283394],
    sole_r:[0.01060527,0.03913402,0.07356668],heel_r:[0.01100603,0.0030705,0.09269301],ball_r:[0.02234407,-0.00074149,0.0242733],toe_r:[0.02018802,0.05488539,0.02795725],palm_r:[-0.00119613,0.05076785,-0.0057205],palmNormal_r:[-0.54983231,0.08072343,0.83136524],
  }},
}
// At the eyepiece these legs are folded so far that no sole can stay flat. Stand further back instead, on
// straighter legs, and bring the head to the same eyepiece with the hips and the back. How much depends on the
// elevation of the tube: one row for every ten degrees from -10 to 90, eased in between. Metres back for feet and
// body, share of the knee bend that stays, added lean and curl of the trunk in radians, hips further back in metres, and what a steep
// tube adds to `early` in every step before the last two, because the feet then come closer to the tripod.
// `early`: the first step of the approach lands this much further forward, or its foot trails behind the turning
// body until the heel must lift.
const scopeStance={
  leo:{early:0.2,rows:[
    [0.077,0.305,0.065,0.038,0.021,0],
    [0.149,0.304,0.066,0.259,0.04,0],
    [0.164,0.3,0.07,0.45,0.04,0],
    [0.164,0.3,0.07,0.45,0.04,0],
    [0.164,0.3,0.07,0.45,0.04,0],
    [0.164,0.271,0.085,0.5,0.054,0],
    [0.165,0.26,0.322,0.5,0.069,0],
    [0.165,0.254,0.766,0.5,0.072,0],
    [0.16,0.315,0.822,0.5,0.09,0.04],
    [0.07,0.326,0.862,0.5,0.093,0.1],
    [0.051,0.335,0.9,0.496,0.093,0.1]]},
  nia:{early:0.16,rows:[
    [0.051,0.305,0.101,-0.087,0.021,0],
    [0.05,0.297,0.102,-0.018,0.034,0],
    [0.096,0.293,0.097,0.214,0.039,0],
    [0.1,0.32,0.1,0.26,0.038,0],
    [0.114,0.306,0.127,0.299,0.044,0],
    [0.116,0.279,0.128,0.383,0.058,0],
    [0.115,0.254,0.145,0.42,0.065,0],
    [0.112,0.252,0.246,0.492,0.076,0],
    [0.091,0.317,0.33,0.5,0.093,0.04],
    [0.057,0.32,0.42,0.5,0.094,0.1],
    [0.05,0.303,0.554,0.499,0.086,0.1]]}}
function stanceAt(rows,alt){
  const x=Math.max(0,Math.min(rows.length-1,(alt+10)/10)),i=Math.min(rows.length-2,Math.floor(x)),t=x-i
  // Through every row, with the slope of its neighbours, so a moving tube never kinks the pose.
  const a=rows[i],b=rows[i+1],p=rows[i-1]||a,q=rows[i+2]||b
  return a.map((v,n)=>v+.5*t*(b[n]-p[n]+t*(2*p[n]-5*v+4*b[n]-q[n]+t*(3*(v-b[n])+q[n]-p[n]))))
}
// Returns a changed copy of the pose for the drawing alone. Nothing of the world is written. A foot takes or gives
// back its offset only while it is in the air, so a planted shoe never slides. After the look the body goes back to
// the engine's stance over a few steps, and every foot lands where the body is by then.
export function createScopeStance(who,root){
  const {early,rows}=scopeStance[who],smooth=u=>u*u*(3-2*u)
  const feet={left:{},right:{}},body={}
  const clear=()=>{for(const o of [feet.left,feet.right])Object.assign(o,{x:0,z:0,u:0,back:0,set:false,swing:null});Object.assign(body,{far:0,sag:0,x:0,z:0,u:0,ax:0,az:0,au:0,left:0,w:0,pace:0,home:null,steps:0})}
  let session,px,pz
  // A leg over its foot, shortened by s, leans its shin forward by about sqrt(2 s a/(b(a+b))), a thigh and b shin.
  const at=n=>root.getObjectByName(n)?.getWorldPosition(new Vector3()),[hip,knee,ankle]=['thigh_l','calf_l','foot_l'].map(at)
  const thigh=hip.distanceTo(knee),shin=knee.distanceTo(ankle),sag=(20*Math.PI/180)**2*shin*(thigh+shin)/(2*thigh)
  clear()
  return (p,{dt=0,s}={})=>{
    const f=p.feet,scope=p.action?.op==='scope'&&(!!p.action.came||p.action.on!=null) // The walk across the room is a walk.
    // A new world or a jump to another place starts afresh.
    if(session!==s?.session||!f?.left||!f.right||Math.hypot(p.x-px,p.z-pz)>.5){session=s?.session;clear()}
    px=p.x;pz=p.z
    const arriving=p.action?.op==='scope'&&p.action.on==null&&(!p.action.came||body.far)
    const close=arriving?1-MathUtils.smoothstep(Math.hypot(p.x-pivot.x,p.z-pivot.z),1.2,2.6):0
    body.sag+=(close-body.sag)*(1-Math.exp(-dt*10))
    // On the way in the hips sink. Past the sag that takes a loaded ankle to its limit the shoe would rock onto its
    // ball, so the sag levels off towards it.
    const sink=p.motor?.approach
    if(sink?.drop>0&&body.sag>.001)p={...p,motor:{...p.motor,approach:{...sink,drop:sink.drop+(sag*(1-Math.exp(-sink.drop/sag))-sink.drop)*body.sag}}}
    if(!f?.left||!f.right||!scope&&!body.left){body.far=Number(p.action?.op==='scope');return p}
    const size=root.scale.x||1,sin=Math.sin(p.yaw),cos=Math.cos(p.yaw),away=[f.left,f.right].some(v=>v.support!==1)
    if(!scope&&!body.home)body.home={x:body.x,z:body.z,t:0}
    if(scope&&body.home){body.home=null;body.ax=body.x;body.az=body.z}
    if(!scope){
      // Only steps carry the body back. Somebody who stays where he is keeps his stance.
      body.pace+=(Number(away)-body.pace)*(1-Math.exp(-dt*10))
      const h=body.home;h.t=Math.min(1,h.t+dt*body.pace/1.7)
      const k=1-smooth(h.t);body.x=body.ax=h.x*k;body.z=body.az=h.z*k
    }
    // Whoever comes from across the room arrives already walking: the last steps of the way land in the stance.
    if(p.action?.op==='scope'&&!scope)body.far=1
    else if(!scope)body.far=0
    let u=0,back=0
    for(const side of ['left','right']){
      const o=feet[side]
      if(f[side].support===1){
        if(o.swing)o.set=scope&&!!body.far
        o.swing=null
        // Feet that landed in the stance on the way in need no further step: the body joins them when the look begins.
        if(o.set&&scope&&p.action.on!=null&&!o.u){o.u=1;o.back=stanceAt(rows,p.action.alt||0)[0]*size}
      }
      else{
        // Adjusting at the eyepiece starts from a foot that already stands back.
        if(!o.swing){o.swing={x:o.x,z:o.z,u:o.u,t:0,last:scope&&(p.action.on!=null||o.u===1),first:scope&&!body.steps};if(scope)body.steps++}
        o.swing.t=Math.min(1,o.swing.t+dt/0.15)
        const k=smooth(o.swing.t);if(o.swing.last&&p.action)o.back=stanceAt(rows,p.action.alt||0)[0]*size
        const to=o.swing.last?o.back:body.far&&scope?stanceAt(rows,p.action.alt||0)[0]*size:-size*((o.swing.first?early:0)+stanceAt(rows,p.action?.alt??20)[5])
        // The way in goes around the tripod and turns. A foot that would end across the body then, lands on its own side.
        let ax=0,az=0
        if(scope&&body.far&&!o.swing.last){
          const yaw=(p.action.az||0)*Math.PI/180,r=eyepieceStance(p.action.alt||0,size).distance,cx=Math.cos(yaw),cz=Math.sin(yaw),own=side==='left'?-1:1
          const need=0.1*size-own*((f[side].x-pivot.x+cz*r)*cx+(f[side].z-pivot.z-cx*r)*cz),most=0.12*size
          if(need>0){const v=own*most*(1-Math.exp(-need/most));ax=cx*v;az=cz*v}
        }
        o.x=o.swing.x+((scope?-sin*to+ax:body.x)-o.swing.x)*k
        o.z=o.swing.z+((scope?cos*to+az:body.z)-o.swing.z)*k
        o.u=o.swing.u+(Number(scope&&o.swing.last)-o.swing.u)*k
      }
      // The body goes back with the first foot that does, straightens the legs and leaves the other foot room to follow.
      if(scope&&(o.u||o.swing?.last)){u=1;back=Math.max(back,o.back)}
    }
    if(!scope)body.steps=0
    const {left,right}=feet,tube=stanceAt(rows,p.action?.alt??s?.scope?.alt??20),[,knee,lean,curl,hips]=tube
    // Two equal delays in a row: the weight shifts without a jolt.
    const k=1-Math.exp(-dt*10),lead=u?back:.4*stanceAt(rows,p.action?.alt??20)[0]*size
    if(scope)for(const [a,b,to] of [['ax','x',-sin*lead],['az','z',cos*lead]]){body[a]+=(to-body[a])*k;body[b]+=(body[a]-body[b])*k}
    body.au+=(u-body.au)*k;body.u+=(body.au-body.u)*k
    body.left=scope?.15:Math.max(left.x||left.z||right.x||right.z||body.x||body.z?1e-9:0,body.left-dt)
    // The engine's bow can jump within one tick when the last step ends. The added part follows it softly.
    body.w+=((scope?p.action.bowed||0:0)-body.w)*(1-Math.exp(-dt*20))
    const m=p.motor||{},w=scope?body.w*body.u:0,keep=1+(knee-1)*body.u
    const step=(v,o)=>({...v,x:v.x+o.x,z:v.z+o.z,...(v.plant?{plant:[v.plant[0]+o.x,v.plant[1],v.plant[2]+o.z,...v.plant.slice(3)]}:{})})
    // Between two looks the arms stay in the approach, so that they need no second lead-in to the knobs.
    const arc=m.approach||(body.left>.001?{x:0,z:0,yaw:0,bend:0,shift:m.shift||0,drop:m.drop||0,lean:m.lean||0,turn:m.turn||0,crouch:p.crouch||0}:null)
    const motor={...m,lean:(m.lean||0)+lean*w,advance:(m.advance||0)-hips*w}
    if(arc)motor.approach={...arc,lean:(arc.lean||0)+lean*w,crouch:(arc.crouch||0)*keep}
    return {...p,x:p.x+body.x,z:p.z+body.z,away:Math.hypot(body.x,body.z),crouch:(p.crouch||0)*(scope?keep:1),motor,
      joints:{...p.joints,torsoPitch:(p.joints?.torsoPitch||0)-curl*w*180/Math.PI},feet:{left:step(f.left,left),right:step(f.right,right)}}
  }
}
// Lets the engine's own arm solver pose those joints, without any mesh, on the trunk of this body.
function createOriginalArms({who,root,relax}){
  const data=originalArms[who],V=()=>new Vector3(),Q=()=>new Quaternion(),joint=name=>Object.assign(new Object3D(),{name})
  // Trunk and legs are the original's own as well, and its whole motion runs along, tick by tick. A trunk derived from
  // this body bends otherwise, and the solver then swaps the side of an elbow at another moment than the original.
  const base=new Object3D(),frame=joint('frame'),bones={},rest={},marks=data.marks
  base.add(frame);frame.position.fromArray(data.frame);frame.quaternion.fromArray(data.frame,3);frame.scale.fromArray(data.frame,7)
  for(const [name,[parent,...at]] of Object.entries(data.joints)){
    const o=bones[name]=joint(name);o.position.fromArray(at);o.quaternion.fromArray(at,3);(bones[parent]||frame).add(o)
  }
  base.updateMatrixWorld(true)
  for(const [name,o] of Object.entries(bones))rest[name]={p:o.position.clone(),q:o.quaternion.clone(),scale:o.scale.clone(),at:V().setFromMatrixPosition(o.matrixWorld)}
  const motion=createMotion({who,root:base,bones,rest,marks,meshes:[],model:{userData:{fit:{}}}},{defer:true}),resting=relax(bones,rest,marks),tmp=V()
  const goals={_l:[V(),V(),V()],_r:[V(),V(),V()]},tips={_l:rest.middle_01_l.p,_r:rest.middle_01_r.p}
  return {
    goals,
    // Once per tick, on a copy of the pose. The motion starts from the engine's own targets, also where this body
    // has already moved them.
    solve(p,info){
      const m=p.motor,g=p.gait,q={...p,feet:p.feet&&{...p.feet},motor:m&&{...m,left:m.left&&{...m.left},right:m.right&&{...m.right}},gait:g&&{...g,flat:g.flat&&{...g.flat}}},own={...info}
      base.scale.copy(root.scale);motion.update(q,own);resting(q);base.updateMatrixWorld(true)
      // World directions of upper arm, forearm and hand.
      for(const k in goals){
        const [a,b,c]=['upperarm','lowerarm','hand'].map(n=>bones[n+k]),out=goals[k]
        tmp.setFromMatrixPosition(a.matrixWorld);out[0].setFromMatrixPosition(b.matrixWorld).sub(tmp).normalize()
        tmp.setFromMatrixPosition(b.matrixWorld);out[1].setFromMatrixPosition(c.matrixWorld).sub(tmp).normalize()
        tmp.setFromMatrixPosition(c.matrixWorld);out[2].copy(tips[k]).applyMatrix4(c.matrixWorld).sub(tmp).normalize()
      }
      motion.finish(q,own)
    }
  }
}
// Runs where the original relaxing runs: after the arms are solved, before every joint limit.
export function createRigSettle({who,root,bones,rest,marks,relax}){
  const V=()=>new Vector3(),Q=()=>new Quaternion(),original=createOriginalArms({who,root,relax}),resting=relax(bones,rest,marks)
  const S=V(),E=V(),W=V(),axis=V(),pole=V(),to=V(),fore=V(),now=V(),tip=V(),q=Q(),parent=Q(),handQ=Q(),spin=Q()
  const arms=['_l','_r'].map((k,n)=>({k,side:n?'right':'left',key:n?'hand':'left',
    chain:['clavicle','upperarm','lowerarm','hand'].map(b=>bones[b+k]),
    goal:[V(),V(),V()],tip:rest['middle_01'+k].p.clone(),palm:V().fromArray(marks['palm'+k])}))
  // read() refreshes the whole chain, and each turn updates its descendants.
  // Query those matrices directly rather than walking back to the root for every joint.
  const position=V(),scale=V()
  function rotation(bone,out){bone.matrixWorld.decompose(position,out,scale)}
  // Turn a bone so that the joint below it lies in a world direction.
  function aim(bone,child,direction){
    now.setFromMatrixPosition(bone.matrixWorld);tip.setFromMatrixPosition(child.matrixWorld)
    spin.setFromUnitVectors(tip.sub(now).normalize(),direction)
    rotation(bone.parent,parent)
    rotation(bone,q);q.premultiply(spin)
    bone.quaternion.copy(parent.invert()).multiply(q);bone.updateMatrixWorld(true)
  }
  // Bend the arm so that the wrist lies at `axis` from the shoulder, for links of length a and b.
  // The elbow keeps its side. `share` of the hand's world direction is given back at the wrist.
  function bend({chain:[,upper,lower,hand]},a,b,share){
    const d=Math.min(a+b-1e-4,Math.max(Math.abs(a-b)+1e-4,axis.length()));axis.normalize()
    pole.subVectors(E,S);pole.addScaledVector(axis,-pole.dot(axis))
    if(pole.lengthSq()<1e-8)return
    const along=(a*a-b*b+d*d)/(2*d)
    to.copy(axis).multiplyScalar(along).addScaledVector(pole.normalize(),Math.sqrt(Math.max(0,a*a-along*along)))
    fore.copy(axis).multiplyScalar(d).sub(to).normalize()
    aim(upper,lower,to.normalize());aim(lower,hand,fore)
    rotation(lower,parent);hand.quaternion.slerp(parent.invert().multiply(handQ),share);hand.updateMatrixWorld(true)
  }
  function read({chain:[,upper,lower,hand]}){
    upper.updateWorldMatrix(true,true)
    S.setFromMatrixPosition(upper.matrixWorld);E.setFromMatrixPosition(lower.matrixWorld)
    W.setFromMatrixPosition(hand.matrixWorld);rotation(hand,handQ)
  }
  // Swing with the directions the original arm takes to the same palm, `weight` of the way.
  function swing(arm){
    read(arm);arm.goal.forEach((v,i)=>v.copy(original.goals[arm.k][i]))
    const [,upper,lower,hand]=arm.chain,own=[to.subVectors(E,S).normalize(),fore.subVectors(W,E).normalize(),axis.copy(arm.tip).applyQuaternion(handQ).normalize()]
    arm.goal.forEach((v,i)=>v.sub(own[i]).multiplyScalar(arm.weight).add(own[i]).normalize())
    aim(upper,lower,arm.goal[0]);aim(lower,hand,arm.goal[1])
    // The palm keeps the roll that the solver gave this hand.
    handQ.premultiply(spin.setFromUnitVectors(own[2],arm.goal[2]))
    rotation(lower,parent);hand.quaternion.copy(parent.invert()).multiply(handQ);hand.updateMatrixWorld(true)
  }
  // The engine eases an arm into an approach for .15 s, also when the hand already works again. Keep the
  // lead-in, but never leave a working palm further than this from the point it holds.
  const slack=.010
  let passed=null,frame=null,visit=0,clock,world
  function hold(arm,target){
    if(!target||!Number.isFinite(target.x))return
    read(arm)
    axis.copy(arm.palm).applyMatrix4(arm.chain[3].matrixWorld)
    to.copy(target).sub(axis)
    const miss=to.length()
    if(miss<=slack||miss>.06)return
    axis.copy(W).addScaledVector(to,1-slack/miss).sub(S)
    bend(arm,S.distanceTo(E),E.distanceTo(W),1)
  }
  const engaged=(p,side)=>p.motor?.[side]?.busy||p.elbows?.[side]||p.gesture?.[side]||p.goals?.[side]||p.held||p.heldLeft||
    p.brace||p.ride||p.ground||p.sitProgress||p.motor?.instrument||p.joints?.[side+'Wrist']
  const settle=p=>{
    // A turn on the spot has no drive, yet its free arms swing too. Follow the state of the hand, not the drive.
    if(p)for(const arm of arms){
      const busy=engaged(p,arm.side),loose=!busy&&!p.motor?.approach&&!(p.crouch>0)
      arm.weight=busy?0:arm.weight===undefined||passed===null?Number(loose):Math.max(0,Math.min(1,arm.weight+(loose?1:-1)*passed/.15))
    }
    if(p)original.solve(p,frame||{dt:passed??1/60,s:{session:visit,time:clock+passed}})
    frame=null
    if(p)for(const arm of arms){
      if(!arm.weight&&p.motor?.approach&&p.motor[arm.side]?.busy)hold(arm,p[arm.key])
    }
    if(p)passed=0
    resting(p)
    // The original relaxes its hanging arms by its own proportions, so its directions come after that.
    if(p)for(const arm of arms)if(arm.weight)swing(arm)
    // The body may still stand back from a look, and its hanging arms with it. The hands are free by then: they go
    // where the engine has them, and hang from the body again as it comes back over its feet.
    if(p?.away){
      const far=MathUtils.smoothstep(p.away,0,.08)
      for(const arm of arms){
        const target=p[arm.key];if(!arm.weight||!target||!Number.isFinite(target.x))continue
        read(arm);axis.copy(arm.palm).applyMatrix4(arm.chain[3].matrixWorld)
        to.copy(target).sub(axis).multiplyScalar(far*arm.weight);axis.copy(W).add(to).sub(S)
        bend(arm,S.distanceTo(E),E.distanceTo(W),1)
      }
    }
  }
  // Told before the motion runs: world and clock of this frame, to the last digit. The elbow search of the solver can
  // choose another step for a rounded time. Without this call the frame is taken to last as long as the one before.
  const meet=s=>{if(s&&s.session!==world){if(world!==undefined)visit++;world=s.session}}
  settle.before=({s,dt,alive}={})=>{meet(s);frame={dt,alive,s:{session:visit,time:s?.time}}}
  // The body reports the time after each drawn frame.
  settle.pass=(dt,s)=>{meet(s);clock=s?.time;passed=(passed||0)+(dt>0?dt:0)}
  return settle
}

// What a face without morph targets can still do. Anything else is refused by name in body.shape.
export const faceSupport=Object.freeze({
  works:['head and neck turn','gaze (both eye joints)'],
  missing:['blink and every other lid movement','jaw, lips and visemes','brow, cheek and nose expressions','tongue',
    'blush, pallor, sweat, tears and pupil size','changing hairstyle, hairline or stubble']})
function once(who){
  const said=new Set()
  return text=>{if(!said.has(text)){said.add(text);console.warn('Integrated rig '+who+': '+text)}}
}
// This plain file is drawn only in the small pictures the residents see. Studio and Stream draw the detailed body, whose
// face moves (studio-face.mjs). One line says so; the forty-odd expression names would only bury other messages.
export function rigShape(who){
  const refused=new Set()
  once(who)('the plain figure in the pictures the residents see keeps a still face: no '+faceSupport.missing.join(', no ')+
    '. The detailed body in Studio and Stream moves its face')
  return {refused,shape(name,value){if(value>0)refused.add(name);return false}}
}

const garments=ids=>ids?.length?['wearing '+ids.join(', ')+'. The approved clothes stay on'+
  (ids.some(id=>/shirt|tee|top|hoodie|pullover|dress/.test(id))?', there is no layer under the shirt':'')]:[]
export const statureRange=Object.freeze([1.55,1.95])
export const statureOf=name=>rigs[name.toLowerCase()].stature
// Every piece of a requested look that neither the detailed Studio body nor its wardrobe can show. Clothes, dyes,
// hairstyles and beards are fitted to that body in studio-wear.mjs. Pure: stores, loads and warns nothing.
export function unsupportedLook(look={},base={},stature){
  const free={...look,outfit:null,shirt:null,pants:null,style:null,beard:null,wear:null}
  const list=(look.wear?.ids||[]).filter(id=>!wardrobePieces.has(id)).map(id=>'wearing '+id)
  if(look.style!=null&&!hairStyles.includes(savedHairStyle(look.style)))list.push('style '+look.style)
  const cut=savedHairStyle(look.style??base.style)
  if(cut!==base.style&&cut!=='bald')free.roots=null
  return [...list,...rigLook(free,base,stature)]
}
// The same for the plain approved file, which is shown while the detailed body loads and wherever it is not used.
export function rigLook(look={},base={},stature){
  const list=garments(look.wear?.ids)
  if(look.outfit&&look.outfit!=='casual')list.push('outfit '+look.outfit)
  for(const k of ['shirt','pants','skin','style'])if(look[k]!=null&&look[k]!==base[k])list.push(k+' '+look[k])
  if(look.hair!=null&&!hairSwatch(look.hair))list.push('hair '+look.hair)
  for(const k of ['build','face','roots','headwear'])if(look[k])list.push(k)
  // One stubble, one stature and one name colour. An absent or neutral value asks for nothing else.
  if(look.beard!=null&&look.beard!==false&&Number(look.beard)!==0)list.push('beard '+look.beard)
  // bodies.js scales the whole figure. Metres win over a size, and both stop at the ends of the range.
  const metres=Number(look.height)||0,size=look.size==null?1:Number(look.size),fits=m=>m>=statureRange[0]&&m<=statureRange[1]
  if(look.size!=null&&size!==(base.size??1)&&(metres||!fits(stature*size)))list.push('size '+look.size)
  if(look.height!=null&&Number(look.height)!==0&&!fits(metres))list.push('height '+look.height)
  if(look.tag!=null&&look.tag!==base.tag)list.push('tag '+look.tag)
  return list
}

// Same interface as createWear. These clothes are part of the approved file. The garments of the wardrobe
// were cut for the original bodies and their helper joints, so a change is refused aloud and everything
// stays on. Shirt and pants are therefore never taken off, and the underwear below the pants never shows alone.
export function createRigWear({who,body}){
  const warn=once(who),worn=body.parts.filter(p=>clothing.test(p.o.name)).map(p=>p.o)
  let ready=Promise.resolve(true),unsupported=[],studio=null,prepare
  const dressed=()=>{for(const o of worn)o.visible=true}
  function refuse(list){
    unsupported=list
    for(const text of list)warn('unsupported: '+text)
    dressed()
    return ready=Promise.resolve(!list.length)
  }
  return {meshes:[],get unsupported(){return studio?[...unsupported,...studio.unsupported]:[...unsupported]},get ready(){return studio?studio.ready:ready},
    // The detailed body brings its own wardrobe and takes every later change.
    join(next){studio=next},get prepare(){return prepare},
    set:(ids=[])=>refuse(garments(ids)),
    setLook(look){
      if(!studio)return refuse(rigLook(look,body.defaults,rigs[who].stature))
      unsupported=unsupportedLook(look,body.defaults,rigs[who].stature)
      return studio.setLook(look)
    },
    applyMasks:dressed,setHead:dressed,setDetail(level){studio?.setDetail(level)},update(dt,p,info){studio?.update(dt,p,info)},
    setPreparation(fn){prepare=fn},dispose(){}}
}
