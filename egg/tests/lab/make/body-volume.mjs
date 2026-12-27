// From repository root: node egg/tests/lab/make/body-volume.mjs
// Signed volumes count overlapping folds algebraically. Mirror the muscle
// shader before skinning. Fabric shading and weave do not change this test.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {Mesh,Scene,Vector3,Quaternion} from '../../../web/vendor/three.module.min.js'
import {cases,fixture,pose} from './pose-set.mjs'

const joined=process.argv.includes('--joined')
const request=globalThis.fetch
globalThis.self=globalThis
globalThis.ProgressEvent??=class{}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.fetch=async r=>{
  const url=new URL(r.url||r)
  if(url.protocol==='blob:')return request(r)
  if(url.protocol!=='file:')throw Error('Local assets only')
  const file=url.pathname.split('/').pop()
  if(joined&&/^head-(leo|nia)\.glb$/.test(file))return new Response(await readFile('../share/person2/'+file))
  return new Response(await readFile(url))
}

const v=()=>new Vector3()
const joint={elbow:['upperarm','lowerarm','hand'],knee:['thigh','calf','foot']}
const mm=110
// Slice before posing. Reuse the same barycentric edge points in every pose,
// so a hand crossing the knee or a folded limb cannot enter the sample.
function band(points,faces,[a,b,c],updates){
  const axis=v().subVectors(b,a).normalize().add(v().subVectors(c,b).normalize()).normalize()
  const coord=points.map(p=>axis.dot(v().subVectors(p,b)))
  const cuts=new Map(),out=[]
  function cut(i,j,t){
    const key=Math.min(i,j)+','+Math.max(i,j)+','+t
    if(!cuts.has(key)){
      const f=(t-coord[i])/(coord[j]-coord[i])
      const p=v(),update=()=>p.lerpVectors(points[i],points[j],f)
      updates.push(update);update()
      cuts.set(key,points.length);coord.push(t);points.push(p)
    }
    return cuts.get(key)
  }
  for(let k=0;k<faces.length;k+=3){
    if(points[faces[k]].x*b.x<0||points[faces[k]].distanceToSquared(b)>.24**2)continue
    let poly=faces.slice(k,k+3)
    for(const sign of [-1,1]){
      const next=[],t=sign*mm/1000
      for(let i=0;i<poly.length;i++){
        const x=poly[i],y=poly[(i+1)%poly.length],inside=sign*coord[x]<=mm/1000
        if(inside)next.push(x)
        if(inside!==(sign*coord[y]<=mm/1000))next.push(cut(x,y,t))
      }
      poly=next
    }
    for(let j=2;j<poly.length;j++)out.push(poly[0],poly[j-1],poly[j])
  }
  return out
}

// Every interior edge must have one reverse mate. Validate each open
// contour before closing it with a fan to its moving centroid.
function close(points,faces,body,updates){
  const edges=new Map(),next=new Map(),rings=[]
  for(let k=0;k<faces.length;k++){
    const a=faces[k],b=faces[k%3===2?k-2:k+1],key=a*points.length+b
    if(a===b||edges.has(key))throw Error('Degenerate or repeated edge')
    edges.set(key,[a,b])
  }
  for(const [a,b] of edges.values())if(!edges.has(b*points.length+a)){
    if(next.has(a))throw Error('Branched boundary')
    next.set(a,b)
  }
  while(next.size){
    const [start]=next.keys(),ring=[]
    let i=start
    do{
      if(!next.has(i))throw Error('Broken contour')
      ring.push(i);i=next.get(i);next.delete(ring.at(-1))
    }while(i!==start)
    rings.push(ring)
  }
  if(body?rings.length!==1||rings[0].length!==48||rings[0].some(i=>points[i].y<1.4):rings.length!==2)
    throw Error('Unexpected '+(body?'body':'limb')+' boundaries '+rings.map(r=>r.length))
  for(const ring of rings){
    const center=v(),id=points.length
    points.push(center)
    updates.push(()=>{
      center.set(0,0,0)
      for(const i of ring)center.add(points[i])
      center.divideScalar(ring.length)
    })
    for(let j=0;j<ring.length;j++)faces.push(ring[(j+1)%ring.length],ring[j],id)
  }
}

function probe(b){
  const parts=b.meshes.filter(m=>/^Near_(Arms|Shoulders|Legs|Shirt|Pants)$/.test(m.name))
  if(parts.length!==5)throw Error('Missing near body')
  const ids=new Map(),points=[],vertices=[],updates=[],faces=[],regions={body:faces}
  for(const m of parts){
    const {position}=m.geometry.attributes,local=[]
    for(let i=0;i<position.count;i++){
      const key=v().fromBufferAttribute(position,i).toArray().join(',')
      const duplicate=ids.has(key)
      if(!duplicate){ids.set(key,points.length);points.push(v())}
      const id=ids.get(key)
      vertices.push({m,i,id,duplicate});local.push(id)
    }
    for(const i of m.geometry.index.array)faces.push(local[i])
  }
  const tmp=v(),delta=v()
  function sample(){
    b.root.updateMatrixWorld(true)
    for(const {m,i,id,duplicate} of vertices){
      Mesh.prototype.getVertexPosition.call(m,i,tmp)
      const {_musclea:a,_muscleb:c}=m.geometry.attributes
      for(const attr of [a,c])if(attr)
        tmp.addScaledVector(delta.fromBufferAttribute(attr,i),b.muscles.values[attr.getW(i)])
      m.applyBoneTransform(i,tmp).applyMatrix4(m.matrixWorld)
      if(duplicate){
        if(tmp.distanceToSquared(points[id])>1e-12)throw Error(m.name+' split seam at '+i)
      }else points[id].copy(tmp)
    }
    for(const update of updates)update()
  }
  sample()
  for(const [name,chain] of Object.entries(joint))for(const side of ['_l','_r']){
    const at=chain.map(k=>b.rest[k+side].at)
    regions[name+side]=band(points,faces,at,updates)
  }
  for(const [key,triangles] of Object.entries(regions))close(points,triangles,key==='body',updates)
  return ()=>{
    sample()
    const litres={}
    for(const [key,t] of Object.entries(regions)){
      let sum=0
      for(let i=0;i<t.length;i+=3)
        sum+=points[t[i]].dot(tmp.crossVectors(points[t[i+1]],points[t[i+2]]))
      if(!(sum>0&&Number.isFinite(sum)))throw Error('Invalid signed volume '+key)
      litres[key]=sum*1000/6
    }
    return litres
  }
}

// The engine clamps knees at 135 degrees. Preserve the controller's bend
// plane and axial roll, then set the measured bone angle for the stress test.
function flex(b,name){
  const [,mid,tip]=joint[name].map(k=>b.bones[k+'_l'])
  const a=mid.position.clone().normalize(),d=tip.position.clone().normalize().applyQuaternion(mid.quaternion)
  const axis=v().crossVectors(a,d).normalize(),angle=140*Math.PI/180
  mid.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis,angle-a.angleTo(d)))
  if(Math.abs(a.angleTo(tip.position.clone().applyQuaternion(mid.quaternion))-angle)>1e-6)throw Error(name)
}

function angles({bones,rest}){
  const bendDeg={},rollDeg={},degrees=x=>Number((x*180/Math.PI).toFixed(4))
  const at=k=>v().setFromMatrixPosition(bones[k].matrixWorld)
  for(const side of ['_l','_r']){
    for(const [key,chain] of Object.entries(joint)){
      const [a,b,c]=chain.map(k=>at(k+side))
      bendDeg[key+side]=degrees(b.clone().sub(a).angleTo(c.sub(b)))
    }
    const twist='lowerarm_twist'+side
    rollDeg[twist]=degrees(bones[twist].quaternion.angleTo(rest[twist].q))
  }
  return {bendDeg,rollDeg}
}

// The separate portrait maker publishes its last 48 samples in ring order.
// Test the full skinned positions, including the head fit and pose drivers.
function neckGap(b){
  const neck=b.head.meshes.find(m=>m.name==='Near_Neck'),base=b.meshes.find(m=>m.name==='Near_Shoulders')
  const a=neck.geometry.attributes.position,c=base.geometry.attributes.position
  const key=(p,i)=>[p.getX(i),p.getY(i),p.getZ(i)].join(',')
  const lookup=new Map(Array.from({length:c.count},(_,i)=>[key(c,i),i]))
  const pairs=Array.from({length:48},(_,i)=>{
    const j=a.count-48+i,k=lookup.get(key(a,j))
    if(k==null)throw Error('Neck ring mismatch at '+i)
    return [j,k]
  })
  return ()=>Math.max(...pairs.map(([i,j])=>neck.getVertexPosition(i,v()).applyMatrix4(neck.matrixWorld)
    .distanceTo(base.getVertexPosition(j,v()).applyMatrix4(base.matrixWorld))*1000))
}

const extra=[['Elbow 140',80,'leftElbow',140],['Knee 140',80,'leftKnee',135],
  ['Arm overhead',90,'leftShoulder',175],['Across chest',75,'across'],
  ['Wrist twist',75,'rightWrist',80],['Bent neck',75,'headPitch',-50]]
const pair=await fixture(new Scene(),'casual',{createHair:null,createHead:joined?undefined:null,skinMaterial:null})
const result={bindBandHalfWidthMm:mm,subjects:{}}
for(const [i,person] of pair.entries()){
  const {n,b}=person,measure=probe(b),bindLitres=measure(),bindAngles=angles(b),samples=[],worst={}
  const gap=joined?neckGap(b):null
  let gapMm=0
  const report={contact:{palm:0,sole:0},issues:[],peaks:{}}
  for(const entry of [...cases,...extra]){
    pose(person,entry,i,report,false)
    if(entry===extra[0])flex(b,'elbow')
    if(entry===extra[1])flex(b,'knee')
    const litres=measure(),percent={}
    if(gap)gapMm=Math.max(gapMm,gap())
    for(const key in litres){
      const delta=100*(litres[key]/bindLitres[key]-1)
      percent[key]=Number(delta.toFixed(4))
      if(!worst[key]||Math.abs(delta)>Math.abs(worst[key].percent))worst[key]={pose:entry[0],percent:delta}
    }
    samples.push({pose:entry[0],percent,...angles(b)})
  }
  result.subjects[n]={bindLitres,bindAngles,worst,samples,fixtureIssues:report.issues}
  if(gap){
    result.subjects[n].maxSeamMm=gapMm
    console.log(n,'max neck gap mm',gapMm)
    if(!(gapMm<.001))process.exitCode=1
  }
  console.log(n,samples.length,worst,'fixture issues',report.issues.length)
  if(report.issues.length||Object.values(worst).some(w=>Math.abs(w.percent)>6))process.exitCode=1
  b.dispose()
}
await mkdir('work',{recursive:true})
await writeFile('work/volume.json',JSON.stringify(result,null,2)+'\n')
