// Yardstick: the figures the game really draws (models/rig), posed by the real engine and the real arm solver,
// and the reaching hand measured against the other resident's posed skin and clothes. No browser, no graphics card.
import {readFile} from 'node:fs/promises'
const E=new URL('../../web/',import.meta.url).href
const {loadHuman}=await import(E+'human.js'),{createWorld,enqueue,snapPose,tick}=await import(E+'engine.js')
const {createMotion}=await import(E+'motion.js'),{createSoft}=await import(E+'soft.js'),{bodyPose,looseHands,residentSize}=await import(E+'bodies.js')
const {Vector3}=await import(E+'vendor/three.module.min.js')
globalThis.fetch=async path=>{const url=new URL(path);url.search='';return new Response(await readFile(url))}
const names=['Leo','Nia']
export async function figures(){
  const out=[]
  for(const n of names){
    const body=await loadHuman(n.toLowerCase(),{},{integrated:true,quality:'high'})
    const meshes=[];body.model.traverse(o=>{if(o.isSkinnedMesh&&/^Near_(Skin|Shirt|Trousers|Head|Arms)/.test(o.name))meshes.push(o)})
    const pick=meshes.map(m=>{const p=m.geometry.attributes.position,ids=[];for(let i=0;i<p.count;i++)if(p.getY(i)>.75)ids.push(i);return ids})
    out.push({n,body,meshes,pick,motion:createMotion(body,{defer:true}),soft:createSoft(body,{firm:true})})
  }
  return out
}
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
  process.exit(0)
}
