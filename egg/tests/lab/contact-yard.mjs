// Yardstick: the figures the game really draws, posed by the real engine and the real arm solver,
// and the reaching hand measured against the other resident's posed skin and clothes. No browser, no graphics card.
import {readFile} from 'node:fs/promises'
import {loadFitted} from '../fitted-scene.mjs'
const E=new URL('../../web/',import.meta.url).href
const {loadHuman}=await import(E+'human.js'),{createWorld,enqueue,snapPose,tick,housing}=await import(E+'engine.js')
const {createMotion}=await import(E+'motion.js'),{createSoft}=await import(E+'soft.js'),{bodyPose,looseHands,residentSize,handReach}=await import(E+'bodies.js')
const {addResident,looks,bodyOf,usesIntegratedRig,residentLook}=await import(E+'cast.js')
const {parsePreview}=await import(E+'__ln_preview.mjs'),{poseDriver}=await import(E+'__ln_pose.mjs'),{correspondence}=await import(E+'__ln_retarget.mjs')
const {Vector3,Triangle,Box3,BufferGeometry,BufferAttribute,SkinnedMesh}=await import(E+'vendor/three.module.min.js')
const request=globalThis.fetch
globalThis.fetch=async path=>{const url=new URL(path.url||path);return url.protocol==='blob:'?request(path):new Response(await readFile(url))}
const names=['Leo','Nia']
// The finished Leo and Nia, as Studio and the Stage draw them: the control rig carries the skin and outfit
// of the detailed file. Vertices within 4 mm are merged, which keeps the surface and makes it measurable.
async function drawnFigure(n,look){
  const who=n.toLowerCase(),body=await loadHuman(who,{},{controlsOnly:true,integrated:true})
  const raw=await readFile(new URL('../../studio05/__ln_'+who+'.glb',import.meta.url))
  const file=await parsePreview(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length)),{scene}=file
  scene.updateMatrixWorld(true)
  const skin=await file.parser.getDependency('skin',0),meshes=[],key=Object.fromEntries(Object.entries(correspondence).map(([k,v])=>[v,k]))
  const source=[];scene.traverse(o=>{if(o.isMesh)source.push(o)})
  for(const m of source)m.geometry.computeBoundingBox()
  const floor=source[0].geometry.boundingBox.min.y,top=source[1].geometry.boundingBox.max.y
  for(const [i,m] of source.slice(0,2).entries()){
    const {position:p,normal,skinIndex,skinWeight}=m.geometry.attributes,cells=new Map(),to=new Int32Array(p.count),keep=[],index=[]
    for(let q=0;q<p.count;q++){
      // Neighbouring fingers stay apart: a cell belongs to one leading bone.
      let lead=0;for(let t=1;t<4;t++)if(skinWeight.getComponent(q,t)>skinWeight.getComponent(q,lead))lead=t
      const cell=[p.getX(q),p.getY(q),p.getZ(q)].map(x=>Math.round(x/.004)).join()+','+skinIndex.getComponent(q,lead)
      if(!cells.has(cell)){cells.set(cell,keep.length);keep.push(q)}
      to[q]=cells.get(cell)
    }
    const ix=m.geometry.index.array
    for(let t=0;t<ix.length;t+=3){const a=to[ix[t]],b=to[ix[t+1]],c=to[ix[t+2]];if(a!==b&&b!==c&&a!==c)index.push(a,b,c)}
    const g=new BufferGeometry()
    for(const [name,a] of Object.entries({position:p,normal,skinIndex,skinWeight})){
      const size=name.startsWith('skin')?4:3,data=new Float32Array(keep.length*size)
      keep.forEach((q,at)=>{for(let t=0;t<size;t++)data[at*size+t]=a.getComponent(q,t)})
      g.setAttribute(name,new BufferAttribute(data,size))
    }
    g.setIndex(index)
    const small=new SkinnedMesh(g,m.material)
    small.name=i?'Near_Skin':'Near_Shirt';small.bind(skin,m.bindMatrix);scene.add(small);m.removeFromParent();meshes.push(small)
  }
  for(const m of source)m.removeFromParent()
  const driver=poseDriver(body,scene,skin,{floor,scale:body.rig.stature/(top-floor)})
  for(const b of skin.bones)b.name=key[b.userData.profileName]
  body.root.add(scene)
  const pick=meshes.map(m=>{const p=m.geometry.attributes.position,ids=[];for(let i=0;i<p.count;i++)if(p.getY(i)>.6)ids.push(i);return ids})
  return {n,look,body,meshes,pick,driver,motion:createMotion(body,{defer:true}),soft:createSoft(body,{firm:true})}
}
export async function figure(n,look,drawn){
  look={...looks[n]||looks.You,...look}
  const who=bodyOf(n,look),integrated=usesIntegratedRig(n,look)
  if(drawn&&integrated)return drawnFigure(n,look)
  const body=integrated?await loadHuman(who,{},{integrated}):await loadFitted(who)
  if(!integrated)body.setLook(residentLook(n,look))
  const meshes=[];body.model.traverse(o=>{if(o.isSkinnedMesh&&/^Near_(Skin|Shirt|Trousers|Head|Arms)/.test(o.name))meshes.push(o)})
  // The fingers hang down to 0.63 m in the rest pose of body-nia.glb.
  const pick=meshes.map(m=>{
    const p=m.geometry.attributes.position,ids=[],floor=m.name==='Near_Arms'?.6:.75
    for(let i=0;i<p.count;i++)if(p.getY(i)>floor)ids.push(i)
    return ids
  })
  return {n,look,body,meshes,pick,motion:createMotion(body,{defer:true}),soft:createSoft(body,{firm:integrated||who==='leo'})}
}
export async function figures(drawn){return [await figure('Leo',null,drawn),await figure('Nia',null,drawn)]}
const v=new Vector3(),w=new Vector3(),nrm=new Vector3()
// Every vertex of the body within reach of the hand, with its posed normal. Which vertices those are is
// looked up afresh every so often, because the bodies move slowly against each other.
function surface(f,hand,fresh){
  const pts=[]
  if(fresh||!f.near){
    f.near=f.meshes.map((m,k)=>f.pick[k].filter(i=>m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld).distanceTo(hand)<.3))
  }
  for(const [k,m] of f.meshes.entries()){
    const pos=m.geometry.attributes.position,nor=m.geometry.attributes.normal
    for(const i of f.near[k]){
      m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld)
      nrm.fromBufferAttribute(nor,i).multiplyScalar(.01).add(w.fromBufferAttribute(pos,i))
      m.applyBoneTransform(i,nrm).applyMatrix4(m.matrixWorld).sub(v).normalize()
      pts.push([v.x,v.y,v.z,nrm.x,nrm.y,nrm.z,m.name])
    }
  }
  return pts
}
function probes(f,side){
  const b=f.body.bones,k=side==='right'?'_r':'_l',at=name=>new Vector3().setFromMatrixPosition(b[name].matrixWorld),out=[]
  const mark=f.body.marks?.['palm'+k]
  if(mark)out.push(['palm',new Vector3(...mark).applyMatrix4(b['hand'+k].matrixWorld)])
  out.push(['wrist',at('hand'+k)],['forearm',at('lowerarm'+k).lerp(at('hand'+k),.5)])
  for(const d of ['index','middle','ring','pinky','thumb'])if(b[d+'_03'+k])out.push([d+' tip',at(d+'_03'+k)])
  return out
}
// Depth of a point below the surface: nearest vertex, and on which side of its skin the point lies.
function depth(point,pts){
  let best=Infinity,hit=null
  for(const q of pts){const d=(point.x-q[0])**2+(point.y-q[1])**2+(point.z-q[2])**2;if(d<best){best=d;hit=q}}
  const d=Math.sqrt(best),side=(point.x-hit[0])*hit[3]+(point.y-hit[1])*hit[4]+(point.z-hit[2])*hit[5]
  return {gap:d,inside:side<0&&d<.12?-side:0,mesh:hit[6],at:new Vector3(hit[0],hit[1],hit[2])}
}
export function run(figs,kind,d,{fps=60,angle=0,side='right',sides=[side,side],heights}={}){
  const s=createWorld(),dt=1/fps,mixed=sides[0]!==sides[1]
  for(const [i,n] of names.entries()){Object.assign(s.people[n],{x:(i-.5)*d,z:0,yaw:(.5-i)*Math.PI+(i?angle:0)});snapPose(s,n)
    enqueue(s,n,[{op:'greet',kind,to:names[1-i],...(mixed||sides[i]==='left'?{hand:sides[i]}:{})}])}
  const sizes=names.map((n,i)=>{if(heights)s.cast[n].look.height=heights[i];return residentSize(n.toLowerCase(),s.cast[n].look,1)})
  let worst=0,where='',joined=false,flag=false,palmGap=Infinity,ms=0,frames=0,hold=0,when=0,measured=-1,after=0
  const held=[NaN,NaN]
  for(let f=0;f<fps*12;f++){
    tick(s,dt)
    const t0=performance.now()
    for(const [i,g] of figs.entries()){
      // The same steps as the game's own drawing loop (bodies.js).
      const p=s.people[g.n],info={s,name:g.n,dt,t:s.time,alive:true}
      // The drawing side of the game gets its own copy of the state from the worker.
      let q=looseHands(bodyPose(structuredClone(p),sizes[i]))
      q=g.body.stand(q,info);g.body.root.scale.setScalar(sizes[i]);g.motion.update(q,info);g.body.settle(q);g.motion.finish(q,info);g.soft.update(dt,q,info);g.body.update(dt,q,info)
      g.body.root.updateMatrixWorld(true)
    }
    ms+=performance.now()-t0;frames++
    const acts=names.map(n=>s.people[n].action)
    if(acts.some(a=>a?.joined!=null))joined=true
    if(acts.some(a=>a?.gripContact||a?.shoulderContact))flag=true
    // The way back to rest counts too: a hand may not drop through the shoulder it lay on.
    if(joined&&acts.every(a=>!a)){if(++after>45)break}
    else if(!acts.every(a=>a?.op==='greet'&&a.joined!=null))continue
    if(f%2)continue
    measured++
    for(const [i,g] of figs.entries()){
      const other=figs[1-i],hand=new Vector3().setFromMatrixPosition(g.body.bones[sides[i]==='right'?'hand_r':'hand_l'].matrixWorld)
      const pts=surface(other,hand,!(measured%5))
      if(!pts.length)continue
      for(const [name,point] of probes(g,sides[i])){
        const r=depth(point,pts)
        // In a handshake the two right hands are meant to meet: the other's hand and forearm are not a fault.
        if(kind==='handshake'&&r.at.distanceTo(new Vector3().setFromMatrixPosition(other.body.bones.hand_r.matrixWorld))<.13)continue
        if((acts[i]?.shoulderContact||acts[i]?.gripContact)&&r.inside>hold)hold=r.inside
        if(r.inside>worst){when=!acts[i]?99:acts[i].joinAt!=null?s.time-acts[i].joinAt:acts[i].t-acts[i].joined;worst=r.inside;const o=s.people[other.n];where=g.n+' '+name+' in '+other.n+' at height '+(r.at.y-o.y).toFixed(2)+' m, '+Math.hypot(r.at.x-o.x,r.at.z-o.z).toFixed(2)+' m from the body axis'}
        if(name==='palm'&&(acts[i]?.shoulderContact||acts[i]?.gripContact)){palmGap=Math.min(palmGap,r.gap);held[i]=r.gap}
      }
    }
  }
  return {kind,d,angle,fps,side:mixed?sides.join('/'):sides[0],heights:heights?heights.join('/'):'',joined,contactFlag:flag,deepestMm:+(worst*1000).toFixed(1),atSecond:+when.toFixed(2),whileTouchingMm:+(hold*1000).toFixed(1),where,palmToSurfaceMm:palmGap<1?+(palmGap*1000).toFixed(1):null,
    palmHeldMm:held.map((g,i)=>names[i]+' '+(g*1000).toFixed(0)).join(', '),poseMsPerFrame:+(ms/frames).toFixed(2)}
}
// The handshake, hand against hand. The joint probes above cannot tell a wrapped finger from one that cuts through,
// so here the drawn skin of each right hand and forearm is measured against the drawn skin of the other. What the
// other's nearest vertices hang on (hand and finger bones, forearm, anything else) says which part was entered.
const digits=['index','middle','ring','pinky','thumb']
function limbs(f,side='right'){
  const suffix=side==='right'?'_r':'_l',cache=side==='right'?'limbs':'leftLimbs'
  if(f[cache])return f[cache]
  const arm={points:[],faces:[]},rest={points:[],faces:[]},tips=Object.fromEntries(digits.map(d=>[d,[]]))
  for(const [k,m] of f.meshes.entries()){
    if(m.name==='Near_Head'&&f.body.rig)continue // the same vertices as Near_Skin
    const at=m.geometry.attributes.skinIndex,weight=m.geometry.attributes.skinWeight,seen=new Map()
    for(const i of f.pick[k]){
      const sum={};let own=0
      for(let j=0;j<4;j++){
        const name=m.skeleton.bones[at.getComponent(i,j)].name,x=weight.getComponent(i,j)
        sum[name]=(sum[name]||0)+x
        if(name.endsWith(suffix)&&/^(hand|index|middle|ring|pinky|thumb|lowerarm|hinge_wrist)/.test(name))own+=x
      }
      const mine=(m.name==='Near_Skin'||m.name==='Near_Arms')&&own>.5,fore=(sum['lowerarm'+suffix]||0)+(sum['lowerarm_twist'+suffix]||0)>.5
      const vertex={m,i,part:mine?fore?'forearm':'hand':'body',p:new Vector3(),faces:[]}
      seen.set(i,vertex);(mine?arm:rest).points.push(vertex)
      if(mine)for(const d of digits)if((sum[d+'_02'+suffix]||0)+(sum[d+'_03'+suffix]||0)>.35)tips[d].push(vertex)
      vertex.palm=mine&&(sum['hand'+suffix]||0)>.5
    }
    const ix=m.geometry.index
    for(let i=0;i<ix.count;i+=3){
      const face=[0,1,2].map(j=>seen.get(ix.getX(i+j)))
      if(!face.every(Boolean))continue
      ;(face.some(q=>q.part!=='body')?arm:rest).faces.push(face)
      for(const q of face)q.faces.push(face)
    }
  }
  return f[cache]={arm,rest,tips}
}
const place=set=>{for(const q of set.points)q.m.getVertexPosition(q.i,q.p).applyMatrix4(q.m.matrixWorld)}
// A closed skin is left exactly once in every direction by a line that starts inside it. Count along both ways of
// the line across the two residents, so the open edge of a sleeve or the cut at the elbow cannot pass for an inside.
const cell=.008
function sheets(set,centre,reach){
  const map=new Map()
  for(const [a,b,c] of set.faces){
    if(a.p.distanceTo(centre)>reach)continue
    const A=a.p,B=b.p,C=c.p,area=(B.x-A.x)*(C.y-A.y)-(B.y-A.y)*(C.x-A.x)
    if(Math.abs(area)<1e-12)continue
    const face=[A,B,C,area]
    for(let i=Math.floor(Math.min(A.x,B.x,C.x)/cell);i<=Math.floor(Math.max(A.x,B.x,C.x)/cell);i++)
      for(let j=Math.floor(Math.min(A.y,B.y,C.y)/cell);j<=Math.floor(Math.max(A.y,B.y,C.y)/cell);j++){
        const key=i*100003+j;if(map.has(key))map.get(key).push(face);else map.set(key,[face])
      }
  }
  return map
}
function within(p,map){
  let ahead=0,behind=0
  for(const [A,B,C,area] of map.get(Math.floor(p.x/cell)*100003+Math.floor(p.y/cell))||[]){
    const u=((B.x-p.x)*(C.y-p.y)-(B.y-p.y)*(C.x-p.x))/area,k=((C.x-p.x)*(A.y-p.y)-(C.y-p.y)*(A.x-p.x))/area,l=1-u-k
    if(u<0||k<0||l<0)continue
    if(u*A.z+k*B.z+l*C.z>p.z)ahead+=Math.sign(area);else behind-=Math.sign(area)
  }
  return ahead>0&&behind>0
}
const triangle=new Triangle()
function nearest(p,points){
  let best=Infinity,hit=null
  for(const q of points){const x=p.x-q.p.x,y=p.y-q.p.y,z=p.z-q.p.z,d=x*x+y*y+z*z;if(d<best){best=d;hit=q}}
  let gap=Math.sqrt(best)
  for(const [a,b,c] of hit?.faces||[])gap=Math.min(gap,triangle.set(a.p,b.p,c.p).closestPointToPoint(p,w).distanceTo(p))
  return {gap,hit}
}
function facing(q){ // outward direction of the skin at a vertex
  const out=new Vector3()
  for(const [a,b,c] of q.faces)out.add(triangle.set(a.p,b.p,c.p).getNormal(w))
  return out.normalize()
}
// The steps of the game's own drawing loop (bodies.js), on the copy of the state the drawing side gets.
function draw(figs,s,sizes,dt){
  for(const [i,g] of figs.entries()){
    const p=s.people[g.n],info={s,name:g.n,dt,t:s.time,alive:true}
    let q=looseHands(bodyPose(structuredClone(p),sizes[i]))
    if(g.body.stand)q=g.body.stand(q,info)
    g.body.handReach=handReach(g.body.handReach,q,dt)
    g.body.root.scale.setScalar(sizes[i]);g.motion.update(q,info);g.body.settle?.(q);g.motion.finish(q,info);g.soft.update(dt,q,info);g.body.update(dt,q,info)
    g.body.root.updateMatrixWorld(true);g.driver?.sync()
  }
}
// Group nearby triangles once and refit the boxes after posing. This lets us check every
// hand and forearm vertex in both directions without scanning every opposing face per vertex.
function skinTree(faces){
  const box=new Box3()
  const fit=()=>{
    box.makeEmpty()
    for(const face of faces)for(const q of face)box.expandByPoint(q.p)
    return box
  }
  if(faces.length<=8)return {box,fit,nearest(p,best){
    for(const [a,b,c] of faces)best=Math.min(best,triangle.set(a.p,b.p,c.p).closestPointToPoint(p,w).distanceTo(p))
    return best
  }}
  const size=fit().getSize(v),axis=size.x>size.y&&size.x>size.z?'x':size.y>size.z?'y':'z'
  faces.sort((a,b)=>a[0].p[axis]-b[0].p[axis])
  const mid=faces.length>>1,left=skinTree(faces.slice(0,mid)),right=skinTree(faces.slice(mid))
  return {box,fit:()=>box.copy(left.fit()).union(right.fit()),nearest(p,best){
    const l=left.box.distanceToPoint(p),r=right.box.distanceToPoint(p)
    if(Math.min(l,r)<best)best=(l<r?left:right).nearest(p,best)
    if(Math.max(l,r)<best)best=(l<r?right:left).nearest(p,best)
    return best
  }}
}

export function pressYard(figs,s,sides){
  const sizes=names.map(n=>residentSize(n.toLowerCase(),s.cast[n].look,1))
  const parts=figs.map((g,i)=>limbs(g,sides[i]))
  const bones=figs.map((g,i)=>g.body.bones[sides[i]==='right'?'hand_r':'hand_l'])
  const marks=figs.map((g,i)=>g.body.marks[sides[i]==='right'?'palm_r':'palm_l'])
  return dt=>{
    draw(figs,s,sizes,dt)
    const wrist=bones.map(b=>new Vector3().setFromMatrixPosition(b.matrixWorld))
    const palm=bones.map((b,i)=>new Vector3(...marks[i]).applyMatrix4(b.matrixWorld))
    for(const {arm,rest} of parts){
      place(arm);place(rest)
      arm.tree??=skinTree(arm.faces.slice())
      arm.tree.fit()
    }
    let armMm=0,bodyMm=0,gap=Infinity,where=''
    for(const i of [0,1]){
      const {arm,rest}=parts[1-i],map=sheets(arm,wrist[1-i],.45),trunk=sheets(rest,wrist[i],.5)
      for(const {p,part} of parts[i].arm.points){
        if(within(p,map)){
          const depth=1000*arm.tree.nearest(p,Infinity)
          if(depth>Math.max(armMm,bodyMm))where=names[i]+' '+part+' in '+names[1-i]+' arm'
          armMm=Math.max(armMm,depth)
          gap=0
        }else if(arm.tree.box.distanceToPoint(p)<gap)gap=arm.tree.nearest(p,gap)
        if(within(p,trunk)){
          const depth=1000*nearest(p,rest.points).gap
          if(depth>Math.max(armMm,bodyMm))where=names[i]+' '+part+' in '+names[1-i]+' body'
          bodyMm=Math.max(bodyMm,depth)
        }
      }
    }
    return {penetrationMm:Math.max(armMm,bodyMm),armMm,bodyMm,gapMm:1000*gap,where,wrist,palm}
  }
}

export function clasp(figs,d,{fps=60,angle=0,both=0,heights,only,until}={}){
  const s=createWorld(),dt=1/fps,mm=x=>Number.isFinite(x)?+(x*1000).toFixed(1):null
  const names=figs.map(g=>g.n)
  for(const {n,look} of figs)if(!s.people[n]){
    addResident(s,n,{look},housing(s))
    Object.assign(s.cast[n].look,look)
  }
  for(const [i,n] of names.entries()){Object.assign(s.people[n],{x:(i-.5)*d,z:0,yaw:(.5-i)*Math.PI+(i?angle+both:-both)});snapPose(s,n)
    enqueue(s,n,[{op:'greet',kind:'handshake',to:names[1-i]}])}
  const sizes=figs.map(({n,body,look},i)=>{
    const appearance=s.cast[n]?.look||{...look}
    if(heights)appearance.height=heights[i]
    return residentSize(body.who,appearance,appearance.size)
  })
  const deep={in:0,hold:0,out:0},part={hand:0,forearm:0,body:0},palm=[Infinity,0],web=[Infinity,-Infinity],faces=[Infinity,0],patch=[Infinity,Infinity]
  const gaps=names.map(()=>Object.fromEntries(digits.map(x=>[x,{near:Infinity,far:-Infinity,back:0,all:0}])))
  let joined=false,held=0,after=0,worst=0,where='',t=0
  for(let f=0;f<fps*12;f++){
    tick(s,dt);draw(figs,s,sizes,dt)
    const acts=names.map(n=>s.people[n].action),hold=acts.every(a=>a?.gripContact)
    if(acts.some(a=>a?.joined!=null))joined=true
    if(joined&&acts.every(a=>!a)){if(++after>.75*fps)break}
    else if(!acts.every(a=>a?.op==='greet'&&a.joined!=null))continue
    t+=dt
    if(hold)held++
    if(only&&t>only+dt||until&&t>until)break
    if(only?t<only:f%Math.round(fps/30))continue
    const at=figs.map(g=>new Vector3().setFromMatrixPosition(g.body.bones.hand_r.matrixWorld))
    for(const g of figs){place(limbs(g).arm);place(limbs(g).rest)}
    const hands=figs.map((g,i)=>limbs(g).arm.points.filter(q=>q.p.distanceTo(at[i])<.3))
    const marks=figs.map(g=>new Vector3(...g.body.marks.palm_r).applyMatrix4(g.body.bones.hand_r.matrixWorld))
    const normals=figs.map(g=>new Vector3(...g.body.marks.palmNormal_r).transformDirection(g.body.bones.hand_r.matrixWorld))
    if(hold){
      const gap=marks[0].distanceTo(marks[1]),turn=180-normals[0].angleTo(normals[1])*180/Math.PI
      palm[0]=Math.min(palm[0],gap);palm[1]=Math.max(palm[1],gap);faces[0]=Math.min(faces[0],turn);faces[1]=Math.max(faces[1],turn)
    }
    let closest=Infinity
    for(const i of [0,1]){
      const other=hands[1-i],{arm,rest,tips}=limbs(figs[1-i]),map=sheets(arm,at[1-i],.33),trunk=sheets(rest,at[i],.45)
      const body=rest.points.filter(q=>q.p.distanceTo(at[i])<.35),near=new Map()
      const note=(q,r)=>{
        part[r.hit.part]=Math.max(part[r.hit.part],r.gap)
        const phase=hold?'hold':held?'out':'in';deep[phase]=Math.max(deep[phase],r.gap)
        if(r.gap>worst){worst=r.gap;where=names[i]+' '+q.part+' in '+names[1-i]+' '+r.hit.part+' at '+t.toFixed(2)+' s'}
      }
      for(const q of hands[i]){
        const inside=q.p.distanceTo(at[1-i])<.3&&within(q.p,map)
        if(inside||hold&&q.p.distanceTo(at[1-i])<.2){
          const r=nearest(q.p,other);r.gap*=inside?-1:1;near.set(q,r);closest=Math.min(closest,r.gap)
          if(inside)note(q,{...r,gap:-r.gap})
        }
        if(within(q.p,trunk))note(q,nearest(q.p,body))
      }
      if(hold){
        // The part of the palm's own skin that lies within 5 mm of the other hand.
        let all=0,on=0
        for(const q of hands[i])if(q.palm&&facing(q).dot(normals[i])>.5){all++;if(Math.abs(near.get(q)?.gap??1)<.005)on++}
        patch[i]=Math.min(patch[i],on/all)
      }
      if(hold)for(const x of digits){
        const g=gaps[i][x];let best=null
        for(const q of limbs(figs[i]).tips[x]){const r=near.get(q);if(r&&(!best||r.gap<best.gap))best=r}
        if(!best)continue
        g.near=Math.min(g.near,best.gap);g.far=Math.max(g.far,best.gap);g.all++
        // The back of the other hand looks away from its palm.
        if(best.gap<.012&&facing(best.hit).dot(normals[1-i])<-.2)g.back++
      }
    }
    if(hold){web[0]=Math.min(web[0],closest);web[1]=Math.max(web[1],closest)}
  }
  const fingers=names.map((n,i)=>digits.map(x=>x+' '+mm(gaps[i][x].near)+'..'+mm(gaps[i][x].far)+(gaps[i][x].all&&gaps[i][x].back>=.5*gaps[i][x].all?' back':'')).join(', '))
  return {d,angle:both||angle,fps,heights:heights?heights.join('/'):'',joined,holdFrames:held,intoHandMm:mm(part.hand),intoForearmMm:mm(part.forearm),intoBodyMm:mm(part.body),
    wayInMm:mm(deep.in),holdMm:mm(deep.hold),wayOutMm:mm(deep.out),palmMarksMm:palm.map(mm),skinGapMm:web.map(mm),palmTouchPercent:patch.map(x=>x<=1?Math.round(x*100):null),palmsTurnedDeg:faces.map(x=>+x.toFixed(0)),where,
    fingers:{[names[0]]:fingers[0],[names[1]]:fingers[1]},gaps,backs:names.map((n,i)=>digits.filter(x=>gaps[i][x].all&&gaps[i][x].back>=.5*gaps[i][x].all))}
}
export const skin={limbs,place,sheets,within,nearest,facing,draw,digits}
export const claspCases=[[.7],[.86],[1.0],[.86,{angle:.15}],[.86,{fps:30}],[.86,{heights:[1.55,1.95]}],[.86,{heights:[1.95,1.55]}],[.58],[.94,{both:.42}]]
if(process.argv[1].endsWith('contact-yard.mjs')){
  const figs=await figures(),rows=[]
  console.log(figs.map(f=>f.n+': '+f.meshes.map(m=>m.name+' '+f.pick[f.meshes.indexOf(m)].length).join(', ')).join('\n'))
  const only=process.argv[2]
  const cases=[['shoulder touch',.5],['shoulder touch',.6],['shoulder touch',.5,{angle:.15}],['shoulder touch',.5,{fps:30}],['shoulder touch',.5,{fps:120}],
    ['shoulder touch',.5,{side:'left'}],['shoulder touch',.5,{heights:[1.55,1.95]}],['shoulder touch',.5,{heights:[1.95,1.55]}],['shoulder touch',.5,{heights:[1.85,1.70]}],
    ['shoulder touch',.5,{heights:[1.70,1.85],side:'left'}],['shoulder touch',.6,{side:'left'}],['shoulder touch',.5,{side:'left',angle:.15}],['shoulder touch',.5,{side:'left',fps:30}],
    ['shoulder touch',.5,{side:'left',heights:[1.55,1.95]}],['shoulder touch',.5,{side:'left',heights:[1.95,1.55]}],
    ['shoulder touch',.5,{sides:['left','right']}],['shoulder touch',.5,{sides:['right','left']}],['shoulder touch',.6,{sides:['left','right']}],
    ['handshake',.7],['handshake',.86],['handshake',1.0],['handshake',.86,{angle:.15}],['handshake',.86,{fps:30}]]
  for(const [kind,d,o] of cases)if(!only||kind===only)rows.push(run(figs,kind,d,o))
  console.table(rows)
  if(!only||only==='handshake'){
    const grips=claspCases.map(([d,o])=>clasp(figs,d,o))
    console.log('Hand against hand, drawn skin in drawn skin, millimetres. A finger with "back" lies within 12 mm of the back of the other hand for half of the hold.')
    for(const {fingers,backs,gaps,...r} of grips){console.log(JSON.stringify(r));console.log('   Leo: '+fingers.Leo+'\n   Nia: '+fingers.Nia)}
  }
  process.exit(0)
}
