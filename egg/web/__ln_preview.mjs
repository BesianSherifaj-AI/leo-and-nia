// Private route module. No renderer, socket or input control is created here.
import * as T from './vendor/three.module.min.js'
import {GLTFLoader} from './vendor/GLTFLoader.js'
import {poseDriver,check} from './__ln_pose.mjs'
import {loadFace,installFace} from './studio-face.mjs'
import {createStudioWear} from './studio-wear.mjs'
import {earlyBody} from './early-files.js'
const labels=['Studio outfit','Face and hands','Features','Hair']
const maxBytes=80*1024**2,maxTriangles=2_200_000,maxVertices=1_500_000
const states=new Map()
const vector=new T.Vector3()
const opaque=m=>m?.isMeshStandardMaterial&&m.visible&&!m.transparent&&m.opacity===1&&m.alphaTest===0&&
  m.colorWrite&&m.depthWrite&&m.vertexColors&&!m.map&&!m.alphaMap&&m.side===T.DoubleSide
function dispose(scene){
  const all=new Set()
  scene.removeFromParent()
  scene.traverse(o=>{if(o.isMesh){all.add(o.geometry);all.add(o.skeleton);all.add(o.material)}})
  for(const item of all)item?.dispose?.()
}
function active(o){
  for(let p=o;p;p=p.parent)if(!p.visible)return false
  return true
}
function validateSkin(w,j,count){
  const bytes=w?.array instanceof Uint8Array&&w.normalized===true
  const floats=w?.array instanceof Float32Array&&w.normalized===false
  check((bytes||floats)&&j?.array instanceof Uint8Array&&j.normalized===false&&
    w.itemSize===4&&j.itemSize===4&&w.count===count&&j.count===count&&
    w.array.length===4*count&&j.array.length===4*count,'skin buffers')
  for(let b=0;b<w.array.length;b+=4){
    let sum=0
    for(let a=b;a<b+4;a++){
      const weight=w.array[a],index=j.array[a]
      check(bytes||(Number.isFinite(weight)&&weight>=0&&weight<=1),'weight range')
      check(index<53&&(index!==0||weight===0),'joint range')
      sum+=weight
    }
    check(bytes?sum===255:Math.abs(sum-1)<=2e-6,'weight sum')
  }
}

// Check all four parts before requesting any geometry accessors from Three.
export function geometryBudget(doc){
  const primitives=doc.meshes?.[0]?.primitives
  check(primitives?.length===4,'four clothed parts required')
  let total=0
  for(const {attributes,indices} of primitives){
    const n=doc.accessors[attributes.POSITION].count,count=doc.accessors[indices].count
    check(Number.isInteger(n)&&n>0&&n<maxVertices&&Number.isInteger(count)&&count>0&&
      count<=3*maxTriangles&&count%3===0&&Object.values(attributes).every(a=>doc.accessors[a].count===n),'geometry size')
    total+=count/3
  }
  check(total<=maxTriangles,'triangle budget')
  return primitives
}

export async function parsePreview(raw){
  check(raw.byteLength>0&&raw.byteLength<=maxBytes,'preview size')
  // Three normalizes skin weights as it builds each SkinnedMesh. Validate the
  // original accessors first so the loader cannot repair a rejected export.
  return new GLTFLoader().register(parser=>({
    name:'StudioSkinCheck',
    async beforeRoot(){
      for(const {attributes:a} of geometryBudget(parser.json)){
        const read=name=>parser.getDependency('accessor',a[name])
        const [w,j]=await Promise.all([read('WEIGHTS_0'),read('JOINTS_0')])
        validateSkin(w,j,parser.json.accessors[a.POSITION].count)
      }
    }
  })).parseAsync(raw,'')
}

export function inspect(body,scene,skin,parts,version='v3'){
  check((version==='v3'||version==='v4')&&(body.who==='leo'||body.who==='nia'),'unknown outfit')
  const v4=version==='v4',leo=body.who==='leo'
  const meshes=[]
  scene.traverse(o=>{if(o.isMesh)meshes.push(o)})
  check(meshes.length===4&&skin.bones.length===53,'four clothed parts required')
  const shirt=body.who==='leo'?'11,56,71':'97,27,19',trim='158,120,64',pants='11,17,29',boot='22,20,18'
  const counts={[shirt]:0,[pants]:0,[trim]:0,[boot]:0}
  for(const [i,m] of meshes.entries()){
    const mat=m.material,g=m.geometry
    check(m.isSkinnedMesh&&m.skeleton===skin&&active(m)&&mat.name===labels[i]&&opaque(mat),'opaque materials')
    const {position:p,normal:n,skinWeight:w,skinIndex:j,color:c}=g.attributes
    const part=parts[labels[i]]
    check(p.count===part.vertices&&g.index?.count===part.triangles*3&&
      n.count===p.count&&c.count===p.count&&c.itemSize===4&&p.itemSize===3&&n.itemSize===3&&
      c.normalized&&p.array.every(Number.isFinite)&&n.array.every(Number.isFinite),'mesh buffers')
    validateSkin(w,j,p.count)
    for(let v=0;v<p.count;v++)check(c.array[v*4+3]===255,'opaque weighted vertices')
    for(const v of g.index.array)check(v<p.count,'index range')
    if(i===0){
      check(p.count===(v4?16112:leo?6112:6064),'outfit vertex count')
      const vertexCounts={[shirt]:0,[pants]:0,[trim]:0,[boot]:0}
      const used=new Uint8Array(p.count)
      for(let f=0;f<g.index.count;f+=3){
        let colour
        for(let a=f;a<f+3;a++){
          const index=g.index.array[a],b=4*index,key=c.array[b]+','+c.array[b+1]+','+c.array[b+2]
          check(Object.hasOwn(counts,key)&&(a===f||key===colour),'textile colour')
          if(!used[index]){vertexCounts[key]++;used[index]=1}
          colour=key
        }
        counts[colour]++
      }
      check(used.every(Boolean),'unused textile vertex')
      const expected=v4?[13360,7968,1472,7936]:[leo?4800:4704,3360,960,1536]
      const vertices=[6922,3986,1104,4100]
      check([shirt,pants,trim,boot].every((key,j)=>counts[key]===expected[j]&&
        (!v4||vertexCounts[key]===vertices[j])),'incomplete outfit')
    }
    g.computeBoundingBox()
    m.castShadow=m.receiveShadow=true
    m.frustumCulled=false
  }
  const floor=meshes[0].geometry.boundingBox.min.y,top=meshes[1].geometry.boundingBox.max.y
  check(floor>-.16&&floor<-.06&&top>1.45&&top<1.95,'sole or head bound')
  const scale=body.rig.stature/(top-floor)
  return {meshes,floor,scale,counts}
}

// Keep render visibility separate from pose ownership. Links are removed on
// teardown, including when game disposal happens during source propagation.
export function mount(body,scene,update,release,hideHead){
  const {model,root}=body
  const oldHead=body.setHead,oldDispose=body.dispose,oldUpdate=model.updateMatrixWorld
  const visible=model.visible
  check(visible&&!scene.parent&&!model.getObjectByProperty('isMesh',true),'expected bare controls')
  let alive=true
  function close(reason,defer=false){
    if(!alive)return
    alive=false
    scene.visible=false
    if(body.dispose===destroy)body.dispose=oldDispose
    if(body.setHead===setHead)body.setHead=oldHead
    if(model.updateMatrixWorld===propagate)model.updateMatrixWorld=oldUpdate
    const cleanup=()=>{
      scene.removeFromParent()
      release(reason)
      if(reason==='pose or mesh invalid')body.invalid?.()
    }
    // Three caches child count during traversal. Hide now and detach afterwards.
    if(defer)queueMicrotask(cleanup);else cleanup()
  }
  function destroy(...args){try{close('disposed')}finally{return oldDispose.apply(this,args)}}
  function setHead(enabled,camera){
    oldHead.call(this,enabled)
    hideHead(enabled?null:camera)
  }
  function propagate(...args){
    oldUpdate.apply(this,args)
    if(!alive)return
    try{
      check(scene.parent===root&&model.parent===root&&scene.visible,'visibility')
      update()
    }catch{close('pose or mesh invalid',true)}
  }
  root.add(scene)
  body.dispose=destroy;body.setHead=setHead;model.updateMatrixWorld=propagate
  scene.visible=true
  return close
}

// Install once at bind. This function touches only the opaque Studio outfit.
export function studioFlex(outfit,target){
  const {geometry:g,skeleton:skin}=outfit
  const {position:p,normal:n,skinWeight:w,skinIndex:j}=g.attributes
  if(outfit.material?.name!=='Studio outfit'||!outfit.isSkinnedMesh||skin.bones.length!==53||
     p.count>20000||!g.index||!p.isBufferAttribute||!n.isBufferAttribute||
     !(p.array instanceof Float32Array)||!(n.array instanceof Float32Array))throw Error('studio flex geometry')
  const bind=b=>b.position.clone().setFromMatrixPosition(skin.boneInverses[skin.bones.indexOf(b)].clone().invert())
  const parts=[],owner=new Uint8Array(p.count),shape=g.clone()
  const end=shape.attributes.position,base=p.array.slice(),norm=n.array.slice()
  const v=target.Pelvis.position.clone(),front=v.clone()
  for(const side of ['.L','.R'])for(const arm of [true,false]){
    const upper=target[(arm?'UpperArm':'Thigh')+side],joint=target[(arm?'Forearm':'Shin')+side]
    const tip=target[(arm?'Hand':'Foot')+side],id=skin.bones.indexOf(upper)
    // The complete parent chain was checked at bind, before flattening.
    if(!joint?.quaternion||!tip||id<=0)throw Error('studio flex chain')
    const root=bind(upper),axis=bind(joint).sub(root),length=axis.length()
    if(!(length>.2&&length<.65))throw Error('studio flex span')
    axis.normalize()
    front.set(0,0,1).projectOnPlane(axis).normalize()
    const part={joint,upper:joint.position.clone().normalize(),lower:tip.position.clone().normalize(),rows:[],value:0}
    const label=parts.push(part)
    for(let i=0;i<p.count;i++){
      // Require the matching proximal influence. V4 blends both thighs
      // at the inseam, so keep a separate clearance from that join.
      let member=false
      for(let k=0;k<4;k++)if(j.getComponent(i,k)===id&&w.getComponent(i,k)>0)member=true
      if(!member)continue
      v.fromBufferAttribute(p,i).sub(root)
      const along=v.dot(axis),t=along/length
      const falloff=1-((t-.54)/(arm ? .33 : .27))**2
      if(falloff<=0)continue
      v.addScaledVector(axis,-along)
      const radius=v.length(),facing=v.dot(front)/radius
      if(!(facing>0&&radius>.025&&radius<.18))continue
      // Taper to zero slope at the ends and at the sides. Never pull inward.
      // Leave the overlap at the chest and between the thighs fixed.
      const room=(side==='.L'?1:-1)*p.getX(i)-(arm?Math.abs(root.x):.06)
      if(room<=0)continue
      const u=Math.min(1,room/.05)
      const scale=Math.min(arm ? .043 : .032,.004/radius)*falloff**2*facing**2*u*u*(3-2*u)
      if(owner[i])throw Error('studio flex overlap')
      owner[i]=label
      v.multiplyScalar(1+scale).add(root).addScaledVector(axis,along)
      end.setXYZ(i,v.x,v.y,v.z)
    }
  }
  // The exporter uses area-weighted normals. Compute one full bend, including
  // the one-ring normal neighbours, once. No morph pass or shader at rest.
  shape.computeVertexNormals()
  const bent=end.array,tilt=shape.attributes.normal.array,affected=owner.slice(),idx=g.index.array
  for(let f=0;f<idx.length;f+=3){
    const label=owner[idx[f]]||owner[idx[f+1]]||owner[idx[f+2]]
    if(label)for(let k=f;k<f+3;k++){
      const i=idx[k]
      if(affected[i]&&affected[i]!==label)throw Error('studio flex panels')
      affected[i]=label
    }
  }
  for(let i=0;i<affected.length;i++)if(affected[i])parts[affected[i]-1].rows.push(3*i)
  shape.dispose()
  for(const part of parts)if(part.rows.length<48)throw Error('studio flex coverage')
  let writes=0
  const pv=p.version,nv=n.version,positions=p.array,normals=n.array
  // Three uploads the whole attribute on a change. Keep the authoritative pose
  // private so an unnoticed write to an unchanged row never rides that upload.
  const posed=base.slice(),lit=norm.slice()
  return {
    writes:a=>a===p||a===n?writes:0,
    sync(active=true){
      if(p.version!==pv+writes||n.version!==nv+writes||p.array!==positions||n.array!==normals)
        throw Error('studio flex buffer')
      let dirty=false
      for(let i=0;i<parts.length;i++){
        const part=parts[i]
        // Both directions live in the proximal joint frame. Whole-body
        // motion and axial roll cannot masquerade as a curl.
        const dot=active?part.upper.dot(v.copy(part.lower).applyQuaternion(part.joint.quaternion)):1
        if(!Number.isFinite(dot))throw Error('studio flex angle')
        const u=Math.min(1,Math.max(0,(.86-dot)/1.15))
        const value=Math.round(512*u*u*(3-2*u))/512
        if(value===part.value)continue
        part.value=value
        dirty=true
        const rows=part.rows
        for(let r=0;r<rows.length;r++)for(let a=rows[r];a<rows[r]+3;a++){
          posed[a]=value?base[a]+value*(bent[a]-base[a]):base[a]
          lit[a]=value?norm[a]+value*(tilt[a]-norm[a]):norm[a]
        }
      }
      if(dirty){
        positions.set(posed)
        normals.set(lit)
        p.needsUpdate=n.needsUpdate=true
        writes++
      }
      return dirty
    }
  }
}

export function guard(scene,meshes,flex,dress){
  const skin=meshes[0].skeleton
  const refs=meshes.map(m=>{
    const {geometry:g,material:mat}=m,index=g.index,count=index.count
    const attrs=Object.entries(g.attributes).map(([key,a])=>[key,a,a.version,a.array])
    const version=index.version-(dress?.writes(index)??0),indices=index.array,chain=[]
    for(let o=m;o&&o!==scene;o=o.parent)chain.push([o,o.parent])
    check(chain.at(-1)?.[1]===scene,'missing preview parent')
    return ()=>chain.every(([o,p])=>o.visible&&o.parent===p)&&m.material===mat&&opaque(mat)&&
      m.skeleton===skin&&m.geometry===g&&g.index===index&&index.array===indices&&index.version===version+(dress?.writes(index)??0)&&index.count===count&&
      g.drawRange.start===0&&g.drawRange.count>=count&&attrs.every(([k,a,v,buffer])=>g.attributes[k]===a&&a.array===buffer&&a.version===v+(flex?.writes(a)??0))
  })
  return ()=>refs.every(test=>test())
}

// Put the hands and neck first in the shared skin index. Only the eye camera
// draws this shorter range, so shadows and other cameras keep the full mesh.
function bodyIndex({geometry:g,skeleton},head){
  const {skinIndex:j,skinWeight:w}=g.attributes,index=g.index.array
  const bone=skeleton.bones.indexOf(head),own=new Uint8Array(w.count)
  for(let v=0;v<w.count;v++){
    let weight=0
    for(let k=0;k<4;k++)if(j.getComponent(v,k)===bone)weight+=w.getComponent(v,k)
    own[v]=weight>=.5
  }
  const sorted=new index.constructor(index.length)
  let body=0,face=index.length
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2]
    if(own[a]&&own[b]&&own[c]){
      face-=3;sorted[face]=a;sorted[face+1]=b;sorted[face+2]=c
    }else{sorted[body++]=a;sorted[body++]=b;sorted[body++]=c}
  }
  check(body===face&&body>0&&face<index.length,'head and hand coverage')
  // Preserve the original face triangle order as well as the order of the hands.
  for(let a=body,b=index.length-3;a<b;a+=3,b-=3)for(let k=0;k<3;k++){
    const save=sorted[a+k];sorted[a+k]=sorted[b+k];sorted[b+k]=save
  }
  index.set(sorted);g.index.needsUpdate=true
  return body
}

function counter(body,state,scene,meshes,driver,flex,hands,dress){
  let seen=0,frame=-1,cam,ownEye,masked,count
  const ready=guard(scene,meshes,flex,dress)
  const restore=()=>{if(masked){masked.count=count;masked=null}}
  for(const [i,m] of meshes.entries()){
    let calls
    m.onBeforeRender=(renderer,world,camera)=>{
      restore()
      calls=renderer.info.render.calls
      if(i&&camera===ownEye&&body.root.parent===world){
        masked=m.geometry.drawRange;count=masked.count
        masked.count=Math.min(count,i===1?hands:0)
      }
    }
    m.onAfterRender=(renderer,world,camera)=>{
      if(masked){restore();return}
      const r=renderer.info.render
      if(!Number.isSafeInteger(calls)||!(r.calls>calls)||!Number.isSafeInteger(r.frame)||
         !active(m)||body.root.parent!==world||
         renderer.getContext().isContextLost())return
      if(frame!==r.frame||cam!==camera){seen=0;frame=r.frame;cam=camera}
      seen|=1<<i
      if(seen!==15)return
      seen=0
      if(!ready())return
      // Reject mere warm-up submissions and wholly off-camera characters.
      vector.setFromMatrixPosition(driver.target.Chest.matrixWorld).project(camera)
      if(![vector.x,vector.y,vector.z].every(x=>Math.abs(x)<=1))return
      state.draws++
    }
  }
  return {ready,hideHead:camera=>{restore();ownEye=camera;dress?.hideHead(camera)}}
}

export async function exportHash(raw,expected){
  const sha=await globalThis.crypto.subtle.digest('SHA-256',raw)
  const digest=Array.from(new Uint8Array(sha),v=>v.toString(16).padStart(2,'0')).join('')
  check(digest===expected,'digest')
  return digest
}

export async function attach(body,prepare,spec,signal,headers){
  const id=body.who
  const state={id,status:'loading',prepared:false,draws:0,hash:null}
  const record={state,body}
  states.get(id)?.close?.('replaced')
  states.set(id,record)
  let driver,scene,flex,face,dress
  function release(reason){
    record.close=null;record.body=null
    state.status=reason
    if(body.studioFace===face)body.studioFace=null
    face?.dispose()
    if(dress){body.wear?.join?.(null);dress.dispose()}
    try{flex?.sync(false)}catch{state.status="pose or mesh invalid"}
    if(scene)dispose(scene)
    driver?.dispose()
  }
  let stage='asset unavailable'
  try{
    check(headers?.['X-Room-Key']&&prepare&&spec.body.toLowerCase()===id&&body.rig?.who===id,'body')
    check(Number.isInteger(spec.bytes)&&spec.bytes>0&&spec.bytes<=maxBytes,'preview size')
    const moving=loadFace(id,signal).catch(error=>({error}))
    let raw=await earlyBody(id,signal)
    if(!raw){
      const r=await fetch(new URL('./__ln_'+id+'.glb',import.meta.url),{headers,mode:'same-origin',cache:'no-store',credentials:'omit',redirect:'error',signal})
      check(r.ok,'asset')
      raw=await r.arrayBuffer()
    }
    check(raw.byteLength===spec.bytes&&!signal.aborted,'length')
    stage='receipt mismatch'
    state.hash=await exportHash(raw,spec.sha256)
    check(!signal.aborted,'expired')
    stage='GLB parse'
    const file=await parsePreview(raw)
    scene=file.scene
    scene.updateMatrixWorld(true)
    const skin=await file.parser.getDependency('skin',0)
    stage='coverage or bind'
    const fit=inspect(body,scene,skin,spec.parts,spec.version)
    driver=poseDriver(body,scene,skin,fit)
    const hands=bodyIndex(fit.meshes[1],driver.target.Head)
    stage='GPU preparation'
    check(!signal.aborted,'expired')
    const movements=await moving
    if(movements?.error)throw movements.error
    if(movements){
      check(movements.body===spec.sha256,'face of another body')
      face=installFace(scene,movements)
    }
    await prepare(scene)
    check(!signal.aborted&&states.get(id)===record,'cancelled')
    state.prepared=true
    state.fit={scale:fit.scale,floor:fit.floor,triangles:fit.counts}
    flex=studioFlex(fit.meshes[0],driver.target)
    if(body.wear?.join)try{
      // The approved clothes and hair stay when a change of clothes cannot be read.
      dress=await createStudioWear({who:id,scene,meshes:fit.meshes,target:driver.target,body,prepare:body.wear.prepare})
      await dress.start(body.look||{})
    }catch(e){dress?.dispose();dress=null;console.warn('Fixed clothes for '+id+': '+e.message)}
    check(!signal.aborted&&states.get(id)===record,'cancelled')
    const draw=counter(body,state,scene,fit.meshes,driver,flex,hands,dress)
    stage='initial pose'
    body.root.updateMatrixWorld(true)
    // First probe must have the same world frame as later parented samples.
    scene.visible=false
    scene.traverse(node=>{node.userData.name=spec.body})
    body.root.add(scene)
    try{state.mm=driver.sync();flex.sync()}finally{scene.removeFromParent()}
    check(draw.ready(),'mesh')
    record.close=mount(body,scene,()=>{
      check(draw.ready(),'outfit unavailable')
      state.mm=driver.sync();flex.sync();face?.sync()
    },release,draw.hideHead)
    state.status='attached'
    if(face)body.studioFace=face
    if(dress){body.wear.join(dress);body.wear.setLook(body.look||{})}
  }catch(error){release(stage);throw Error(stage+': '+error.message,{cause:error})}
}

export const status=()=>Object.fromEntries([...states].map(([id,r])=>[id,structuredClone(r.state)]))
export function close(){for(const entry of states.values())entry.close?.('removed')}
