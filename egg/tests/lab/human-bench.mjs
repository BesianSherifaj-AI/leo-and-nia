// Headless render path. Reduce observations online so a long run has bounded memory.
import {Vector3,Quaternion} from '../../web/vendor/three.module.min.js'
import {tick,jointLimits,createWorld,enqueue,halt,snapPose,applyImpulse} from '../../web/engine.js'
import {stations} from '../../web/places.js'
import {createFace} from '../../web/face.js'
import {createMotion} from '../../web/motion.js'
import {looseHands} from '../../web/bodies.js'
import {adultJoints,jointRange} from '../../web/joints.js'
import {segmentDistance2} from '../../web/limits.js'
import {movementRig} from './movement-rig.mjs'
import {restingArms} from '../../web/studio-body.js'
import {scenes,scenario} from './movement-scenes.mjs'
import {activity} from './movement-live.mjs'

const deg=180/Math.PI,sides=[['left','_l'],['right','_r']]
const v=()=>new Vector3(),q=()=>new Quaternion()
const byExcess=(a,b)=>b.value/b.limit-a.value/a.limit
export function summary(){
  const worst=new Map(),max={},counts={}
  return {max,counts,frames:0,runs:0,rows(limit=20){return [...worst.values()].sort(byExcess).slice(0,limit)},
    check(job,time,joint,metric,value,limit){
      if(!Number.isFinite(value))throw Error([job,time,joint,metric,'non-finite'].join(' '))
      if(value>(max[metric]||0))max[metric]=value
      if(value<=limit+1e-5)return
      counts[metric]=(counts[metric]||0)+1
      const key=job+' '+joint+' '+metric
      if(value>(worst.get(key)?.value||0))worst.set(key,{job,time,joint,metric,value,limit})
    }}
}
// Hip, trunk, head, arms, thighs, shins and feet. Segment centres approximate
// the adult mass distribution. Project onto the convex support of both soles.
function standingOffset(pos,p){
  const mid=v().lerpVectors(pos.pelvis,pos.spine_03,.63).multiplyScalar(.50).addScaledVector(pos.head,.08)
  const a=v(),b=v(),d=v()
  for(const [,k] of sides){
    for(const [i,j,w] of [['upperarm','lowerarm',.03],['lowerarm','hand',.02],['thigh','calf',.10],['calf','foot',.045],['foot','ball',.015]])
      mid.addScaledVector(d.lerpVectors(pos[i+k],pos[j+k],.45),w)
  }
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const at=(u,f)=>u.set(c*f.x+s*f.z,0,-s*f.x+c*f.z)
  at(a,p.feet.left);at(b,p.feet.right);at(mid,mid)
  d.subVectors(b,a)
  const t=Math.min(1,Math.max(0,mid.sub(a).dot(d)/(d.lengthSq()||1)))
  mid.addScaledVector(d,-t)
  return Math.max(Math.abs(mid.x)-.057,mid.z-.075,-mid.z-.177,0)
}
const binds=new Map()
async function rig(name){
  if(!binds.has(name))binds.set(name,movementRig(name))
  const source=await binds.get(name),root=source.root.clone(),bones={}
  root.traverse(o=>{if(o.isBone)bones[o.name]=o})
  root.updateMatrixWorld(true)
  return {...source,root,model:root.children[0],bones,settle:restingArms(bones,source.rest)}
}
export async function observer(job,name,out,{strip=false,onPose,stanceLimit=3}={}){
  const body=await rig(name)
  body.shapes=[];body.model.userData.fit={studio:true}
  const m=createMotion(body,{defer:true}),face=createFace(body,{name})
  const state=[],pos={},plant={},r=q(),inv=q(),omega=v(),x=v(),y=v(),mark=v()
  for(const [k,bone] of Object.entries(body.bones)){
    const spec=jointRange(k)
    if(!spec&&k!=='pelvis')continue
    pos[k]=v()
    state.push({k,bone,spec,prev:q(),rate:v(),length:body.rest[k].p.length()})
  }
  let frame=0,lastTime,previousStep=0,still=0,rootX,rootZ
  out.runs++
  const check=(key,metric,value,limit)=>out.check(job,lastTime,key,metric,value,limit)
  const flex=(a,b,c)=>x.subVectors(pos[b],pos[a]).angleTo(y.subVectors(pos[c],pos[b]))*deg
  return ({s,p,time=s.time,dt=1/60,display=true})=>{
    if(!display)return
    const step=frame?time-lastTime:0
    if(frame&&Math.hypot(p.x-rootX,p.z-rootZ)>.9){
      delete plant._l;delete plant._r
    }
    rootX=p.x;rootZ=p.z
    lastTime=time
    const info={s,name,dt:frame?dt:0,t:time,alive:true}
    const sample=looseHands(p)
    m.update(sample,info);face.update(sample,info);body.settle(sample)
    m.finish?.(sample,info)
    body.root.updateMatrixWorld(true)
    for(const {k,bone,spec,prev,rate,length} of state){
      const current=bone.quaternion
      pos[k].setFromMatrixPosition(bone.matrixWorld)
      if(!Number.isFinite(pos[k].lengthSq()+current.lengthSq()))throw Error(job+' '+k+' at '+time)
      if(length&&spec)check(k,'lengthRatio',bone.position.length()/length,1.003)
      if(spec&&step>1e-8){
        r.multiplyQuaternions(current,inv.copy(prev).conjugate())
        const h=Math.hypot(r.x,r.y,r.z)
        omega.set(r.x,r.y,r.z).multiplyScalar((r.w<0?-1:1)*deg*2*Math.atan2(h,Math.abs(r.w))/((h||1)*step))
        check(k,'deg/s',omega.length(),spec.speed)
        // Each angular velocity belongs at the midpoint of its interval.
        if(previousStep)check(k,'deg/s2',2*omega.distanceTo(rate)/(previousStep+step),spec.acceleration)
        rate.copy(omega)
      }
      prev.copy(current)
    }
    for(const [key,val] of Object.entries(p.joints||{})){
      const range=jointLimits[key]
      if(range)check(key,'commandExcess',Math.max(0,val-range[1],range[0]-val),1e-4)
    }
    for(const [side,k] of sides){
      const f=p.feet?.[side],h='hand'+k
      const elbow=flex('upperarm'+k,'lowerarm'+k,h),knee=flex('thigh'+k,'calf'+k,'foot'+k)
      check('elbow'+k,'elbowDeg',elbow,adultJoints.elbow.x[1])
      check('knee'+k,'kneeDeg',knee,adultJoints.knee.x[1])
      mark.fromArray(body.marks['palm'+k]).applyMatrix4(body.bones[h].matrixWorld)
      const depth=(a,b,radius)=>radius-Math.sqrt(segmentDistance2(mark,mark,pos[a],pos[b]))
      let cut=Math.max(0,depth('pelvis','spine_03',.153),depth('head','head',.125))
      for(const [,other] of sides)cut=Math.max(cut,depth('thigh'+other,'calf'+other,.093),depth('calf'+other,'foot'+other,.079))
      check(h,'insideCm',cut*100,1.5)
      if(f?.support===1){
        mark.fromArray(body.marks['sole'+k]).applyMatrix4(body.bones['foot'+k].matrixWorld)
        const base=plant[k]
        if(!base||base.id!==f.contact)plant[k]={id:f.contact,x:mark.x,z:mark.z}
        else check('sole'+k,'stanceCm',100*Math.hypot(mark.x-base.x,mark.z-base.z),stanceLimit)
        check('sole'+k,'anchorCm',100*Math.hypot(mark.x-f.x,mark.z-f.z),3)
      }else delete plant[k]
      if(strip&&side===strip&&!(frame%6))console.log(job+'/'+side,time.toFixed(2),...[knee,elbow,flex('pelvis','spine_03','head'),pos.pelvis.y*100,pos[h].y*100].map(Math.round))
    }
    const planted=p.feet?.left?.support===1&&p.feet?.right?.support===1
    still=planted&&!p.action&&!p.air&&!p.ride&&!p.fall&&!p.ground&&!p.crouch&&!p.sitProgress&&!p.seated&&!(p.motor?.drive>.02)?still+step:0
    if(still>.3)check('COM','outsideCm',standingOffset(pos,p)*100,.01)
    onPose?.({s,p,body,pos,frame,time,step})
    if(step>1e-8)previousStep=step
    frame++;out.frames++
  }
}
// Five timings per transfer and resident, including sparse viewer frames.
// Assert the transfer happened, so a rejected command cannot pass as idle.
export async function transitions(out=summary()){
  for(const name of ['Leo','Nia'])for(const mode of ['stand-run','run-stop','carry-turn','type-push'])for(let variant=0;variant<5;variant++){
    const s=createWorld(),p=s.people[name],speed=[1,1,3,3,10][variant]
    const job=mode+'/'+name+'/'+variant
    const see=await observer(job,name,out,{stanceLimit:2.5})
    s.settings={...s.settings,speed}
    for(const n in s.people)if(n!==name)s.people[n].away=true
    Object.assign(p,{x:0,z:2,yaw:0})
    const run={op:'go',how:'run',to:{x:(variant-2)*.16,z:-2},near:.12}
    let actions
    if(mode==='stand-run'){
      Object.assign(p,{x:-3,z:-.835,yaw:Math.PI})
      run.to={x:-2.7+.11*variant,z:2.8}
      actions=[{op:'sit',target:'bench'},{op:'stand'},run]
    }else if(mode==='carry-turn'){
      Object.assign(s.items.cube,{x:0,y:.26,z:1.46})
      actions=[{op:'take',target:'cube'},{op:'turn',amount:[-135,-70,45,95,165][variant]}]
    }else if(mode==='type-push'){
      Object.assign(p,stations.computer[0])
      actions=[{op:'sit',target:'computer'},{op:'type',text:'task '.repeat(12),seconds:4}]
    }else actions=[run]
    snapPose(s,name)
    enqueue(s,name,actions)
    let triggered=false,loaded=false,rocked=false
    const frames=mode==='run-stop'?108:mode==='type-push'?300:235
    for(let i=0;i<=frames;i++){
      if(i)tick(s,1/60)
      if(i%speed===0)see({s,p,dt:1/60})
      if(triggered){
        const sway=p.motor?.seatSway
        if(sway&&Math.hypot(sway.x,sway.z)>.005)rocked=true
        continue
      }
      if(mode==='stand-run'){
        loaded||=!!p.seatContact
        triggered=loaded&&p.action?.op==='go'&&p.z>-.5
      }else if(mode==='run-stop'&&p.z<1.4-.21*variant){
        halt(s,name);triggered=true
      }else if(mode==='carry-turn')triggered=p.held==='cube'&&Math.abs(p.yaw)>.4
      else if(mode==='type-push'&&p.action?.op==='type'&&p.motor.instrument==='desk'&&p.action.t>.55+variant*.12){
        triggered=applyImpulse(s,name,{x:variant%2?-36:36,z:variant*9-18})
      }
    }
    if(mode==='type-push'&&!rocked)throw Error(job+' missed the seated impulse')
    if(!triggered)throw Error(job+' did not reach transfer: '+JSON.stringify(s.minds[name].result))
  }
  return out
}

export async function runBench({keys=Object.keys(scenes),speeds=[1,3,10],strip=false,all=false}={}){
  const out=summary()
  for(const key of keys)for(const name of ['Leo','Nia'])for(const speed of speeds){
    const {s,p,frames}=scenario(key,name),see=await observer(key+'/'+name+'/'+speed,name,out,{strip})
    for(let i=0;i<=frames;i+=speed){
      if(i)tick(s,speed/60)
      see({s,p,dt:1/60})
    }
  }
  if(all){
    await transitions(out)
    const {humanCases,runHumanCase}=await import('./human-actions.mjs')
    for(const key of Object.keys(humanCases))for(const name of ['Leo','Nia'])for(const speed of speeds){
      const see=await observer('op-'+key+'/'+name+'/'+speed,name,out)
      runHumanCase(key,{name,speed,onFrame:see})
    }
  }
  return out
}
export function table(out,n=20){
  return out.rows(n).map(({job,time,joint,metric,value,limit})=>[job,time.toFixed(3),joint,metric,value.toFixed(4),limit].join('\t')).join('\n')
}
// Time seated frames on the same fitted scene path used by the contact tests.
export function seatedFrameTiming(render){
  const wall=[]
  return {frame(active){
    if(!active)return render()
    const start=performance.now()
    const pose=render()
    wall.push(performance.now()-start)
    return pose
  },report(){
    const sorted=[...wall].sort((a,b)=>a-b),n=sorted.length
    const mean=sorted.reduce((sum,ms)=>sum+ms,0)/n
    const percent=p=>sorted[Math.ceil(p*n)-1]
    return n+' seated fitted frames, ms mean/p50/p95/p99 '+[mean,percent(.5),percent(.95),percent(.99)].map(ms=>(ms??0).toFixed(3)).join('/')
  }}
}
// Report worker pose time, fitted skeleton time and the default world separately.
// Do not combine the sampled stages into a single tail percentile.
export async function timing(){
  const {createWorld,snapPose,enqueue}=await import('../../web/engine.js')
  const {stepFeet}=await import('../../web/stride.js')
  const {solveHands}=await import('../../web/hands.js')
  const {balance,stepTouch,resolvePairs}=await import('../../web/touch.js')
  const {constrainJoints}=await import('../../web/joints.js')
  const {PerformanceObserver}=await import('node:perf_hooks')
  const s=createWorld(),world=createWorld(),dt=.015,people=[],names=['Leo','Nia']
  world.people.You.away=true
  for(const [i,n] of names.entries()){
    Object.assign(world.people[n],{x:i?.49:-.52,z:2.21,yaw:0})
    snapPose(world,n)
    const walks=Array.from({length:24},(_,j)=>({op:'walk',amount:j%2?-1.6:1.6}))
    enqueue(world,n,walks);enqueue(world,n,walks)
  }
  s.practiceRoom=true
  s.people.You.away=true
  for(const n of names){
    const p=s.people[n],body=await movementRig(n)
    Object.assign(p,{x:n==='Leo'?-.42:.42,yaw:0,z:2})
    snapPose(s,n);body.shapes=[];body.model.userData.fit={studio:true}
    people.push({p,n,body,m:createMotion(body,{defer:true}),face:createFace(body,{name:n}),info:{s,dt,name:n,alive:true}})
  }
  function pose(){
    s.time+=dt
    for(const {p,n} of people){
      p.z-=dt*1.35
      constrainJoints(p)
      stepFeet(s,n,dt,balance(s,n,dt));solveHands(s,n,dt)
    }
    resolvePairs(s,dt);stepTouch(s,dt)
  }
  function view(){
    for(const {p,body,m,info,face} of people){
      info.t=s.time
      const x=looseHands(p)
      m.update(x,info);face.update(x,info);body.settle(x);m.finish?.(x,info)
      body.root.updateMatrixWorld(true)
    }
  }
  const profiles=['two walking workers','two walking fitted rigs + face','whole world with two active walkers']
  const samples=profiles.map(()=>({wall:[],start:[]}))
  const gc=[]
  const events=new PerformanceObserver(list=>gc.push(...list.getEntries()))
  events.observe({entryTypes:['gc']})
  const run=(fn,slot)=>{
    const a=performance.now()
    fn()
    const wall=performance.now()-a
    slot.wall.push(wall)
    slot.start.push(a)
  }
  const worldTick=()=>tick(world,dt)
  let busy=0
  for(let i=0;i<2800;i++){
    if(i<800){pose();view();worldTick();continue}
    run(pose,samples[0]);run(view,samples[1]);run(worldTick,samples[2])
    if(names.every(n=>world.people[n].action?.op==='walk'))busy++
  }
  await new Promise(resolve=>setImmediate(()=>setImmediate(resolve)))
  events.disconnect()
  console.log('busy ticks',busy,'of 2000')
  for(const [i,{wall,start}] of samples.entries()){
    const sorted=[...wall].sort((a,b)=>a-b)
    const avg=sorted.reduce((a,b)=>a+b,0)/sorted.length
    const tail=sorted[1980]
    const overlap=wall.reduce((count,ms,j)=>count+(ms>=tail&&gc.some(e=>
      e.startTime<start[j]+ms&&e.startTime+e.duration>start[j])?1:0),0)
    console.log(profiles[i],'ms mean p50 p95 p99 max',
      ...[avg,sorted[1000],sorted[1900],tail,sorted[1999]].map(x=>x.toFixed(4)),
      'GC overlap in p99 tail '+overlap+'/20')
  }
}
if(import.meta.main){
  const args=process.argv.slice(2)
  if(args.includes('--timing'))await timing()
  else if(args.includes('--strip')){
    console.log('action/body/side second knee-deg elbow-deg spine-head-deg hip-cm hand-cm')
    for(const key of ['walk','turn','bench','floor','overhead','carry','handshake','draw','fall']){
      const sim=['handshake','draw'].includes(key)?activity(key):scenario(key,'Leo')
      const see=await observer(key+'/'+(sim.n||'Leo'),sim.n||'Leo',summary(),{strip:key==='overhead'?'left':'right'})
      for(let i=0;i<(sim.frames||180);i++){
        if(i)sim.step?sim.step(1):tick(sim.s,1/60)
        see(sim)
      }
    }
  }else{
    const keys=args.filter(k=>k in scenes)
    const out=args.includes('--transitions')?await transitions():await runBench({all:args.includes('--all'),keys:keys.length?keys:undefined})
    console.error(JSON.stringify({runs:out.runs,frames:out.frames,max:out.max,violations:out.counts}))
    console.log(table(out,args.includes('--baseline')?60:20))
  }
}
