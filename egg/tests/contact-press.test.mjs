import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,halt,snapPose,tick} from '../web/engine.js'
import {carryLimitKg,bodyMassKg} from '../web/weight.js'
import {initPhysics} from '../web/physics.js'
import {compile} from '../web/agent.js'
import {answerContact,liveContactAsk,contactFacts} from '../web/resident-contact.js'
import {pressProxies} from '../web/arm-press.js'
import {jointTarget} from '../web/joints.js'
import {segmentDistance2} from '../web/limits.js'
import {figures,pressYard} from './lab/contact-yard.mjs'

const command=(s,n,row)=>enqueue(s,n,compile(s,n,row).ops)
const stance=(s,mode,tension)=>command(s,'Nia',{do:'contact stance',who:'Leo',mode,tension})
const arm=(u,side)=>({elbow:u.elbows?.[side],hand:side==='right'?u.hand:u.left})
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const advance=(s,frames)=>{for(let i=0;i<frames;i++)tick(s,1/60)}
const gapMm=(u,v)=>1000*(Math.sqrt(segmentDistance2(u.a,u.b,v.a,v.b))-u.r-v.r)
const round=x=>+x.toFixed(3)
const straight={direction:'away',shoulder:90,out:0,elbow:0,tension:0,energy:100}
const forearm={part:'right forearm',shoulder:36,out:65,elbow:10,distance:.72}

// Keep the initial angles identical across efforts. The measured run
// uses only ordinary intentions after the initial pose, including assent.
async function run({fps=60,heights=[1.8,1.68],mode='yield',tension=.45,part='right hand',direction='down',strength=.04,
  hand='left',distance=.94,shoulder=58,out=28,elbow=18,energy=82,named,skin=false,withdraw,block,before,refuse}={}){
  const s=createWorld(),{Leo:p,Nia:q}=s.people,side=part.split(' ')[0],dt=1/fps
  s.people.You.away=true;s.minds.Leo.mood.energy=energy
  s.cast.Leo.look.height=heights[0];s.cast.Nia.look.height=heights[1]
  Object.assign(p,{x:0,z:2,yaw:Math.PI})
  Object.assign(q,{x:0,z:2+distance,yaw:0})
  if(!named)for(const arm of ['left','right'])Object.assign(q.joints,
    {[arm+'Shoulder']:shoulder,[arm+'ShoulderOut']:out,[arm+'Elbow']:elbow})
  for(const name of ['Leo','Nia'])snapPose(s,name)
  const ph=await initPhysics(s)
  let fixed=0
  try{
    if(named){
      command(s,'Nia',{do:'body',host:true,poses:[{both_arms:named}]})
      advance(s,150)
      assert.equal(q.armsHeld[side].name,named)
    }
    stance(s,mode,tension);advance(s,6)
    const start={...arm(q,side).hand},root={x:q.x,z:q.z}
    before?.(s,p,q)
    if(block)s.items.stop={x:.3,y:1.10,z:2.44,half:[.065,.024,.065],fixed:100}
    const measure=skin?pressYard(await figures(),s,[hand,side]):null
    command(s,'Leo',{do:'push resident',who:'Nia',hand,part,direction,strength})
    let worst=0,where='',closest=Infinity,far=0,proxy=0,touch=0,after=0,asked=false,peak=0
    let caught=false,landed=false,released=false,last,releaseGap=0,withdrew=false,loadedDrop=0,initialPalm
    const trace=[]
    let previousNs=0
    const incoming={x:0,z:0}
    // Capture every physics sample even if release falls between two drawings.
    ph.after(()=>{
      fixed++
      // Reply on the first physics tick with a live invitation. Waiting
      // for the drawing would change the input time at 30 fps.
      const ask=s.minds.Nia.asks?.find(r=>liveContactAsk(s,'Nia',r))
      if(ask){
        assert.equal(asked,false);asked=true
        assert.equal(dist(start,arm(q,side).hand),0)
        answerContact(s,'Nia',ask,!refuse)
      }
      const a=p.action,c=a?.press,b=arm(q,side)
      if(!c)return
      // Compare applied momentum with the balance velocity after its
      // existing exponential decay. A second impulse would show up here.
      const v=q.gait.balance,added=bodyMassKg(s,'Nia')*Math.hypot(v.x-incoming.x,v.z-incoming.z)
      assert.ok(Math.abs(added-(c.bodyNs-previousNs))<1e-6,'root impulse '+added)
      previousNs=c.bodyNs
      const fatigue=q.sense.body.fatigue
      const decay=Math.exp(-(6-2*Math.max(fatigue['left thigh']||0,fatigue['right thigh']||0))/60)
      incoming.x=v.x*decay;incoming.z=v.z*decay
      trace.push([c.forceN,b.hand.x,b.hand.y,b.hand.z,q.x,q.z,q.feet.left.support+q.feet.right.support])
      if(a.inContact){
        peak=Math.max(peak,c.forceN)
        loadedDrop=1000*(start.y-b.hand.y)
        // Energy regenerates after each physics tick in stepPowers.
        const limit=carryLimitKg(s,'Leo')*9*s.minds.Leo.mood.energy/100*strength
        assert.ok(c.forceN>0&&c.forceN<=limit+1e-6,'force '+c.forceN+' limit '+limit)
      }
    })
    for(let i=0;i<fps*6;i++){
      tick(s,dt)
      const a=p.action,c=a?.press,b=arm(q,side),view=measure?.(dt)
      if(view?.penetrationMm>worst){worst=view.penetrationMm;where=view.where+' frame '+i}
      for(const key of Object.keys(q.joints))assert.equal(q.joints[key],jointTarget(q.joints,key,q.joints[key]),key)
      const feet=q.feet.left.support+q.feet.right.support
      if(q.gait?.swing?.catch&&feet<2)caught=true
      if(caught&&!q.gait?.swing&&feet===2)landed=true
      if(strength<=.04)assert.ok(!q.fall&&!caught)
      if(c){
        const h=arm(p,a.side)
        if(last)assert.ok(dist(last,h.hand)<.045*60/fps,'discontinuous pressing palm')
        last=h.hand
        if(h.elbow&&b.elbow){
          const [x,y]=pressProxies(c,h,b)
          for(const u of x)for(const v of y)proxy=Math.max(proxy,-gapMm(u,v))
          const gap=gapMm(x[0],y[part.endsWith('forearm')?1:0])
          if(a.inContact)assert.ok(Math.abs(gap)<1,'contact requires a closed gap, got '+gap+' mm')
          if(released)releaseGap=Math.max(releaseGap,gap)
        }
        if(withdrew||released)assert.ok(!a.inContact&&c.forceN===0)
        if(a.inContact){
          touch++
          const read=q.sense.body.contacts.find(x=>x.other==='Leo '+a.side+' hand')
          assert.equal(read?.forceN,Math.round(c.forceN*10)/10)
          if(view){
            initialPalm??=view.palm[1].y
            closest=Math.min(closest,view.gapMm);far=Math.max(far,view.gapMm)
            if(direction==='down')assert.ok(Math.abs(1000*(initialPalm-view.palm[1].y)-loadedDrop)<12,'drawn drop follows solved arm')
          }
          if(withdraw&&!withdrew&&c.time>=.25){
            if(withdraw==='halt')halt(s,'Nia')
            else if(withdraw==='apart')q.z+=.45 // carried or pushed out of range, stance unchanged
            else if(withdraw==='seated')q.seated=true // no longer standing, stance unchanged
            else stance(s,'withdraw',0)
            withdrew=true
          }
        }else if(touch)released=true
      }
      if(!a&&!p.queue.length&&++after>.65*fps)break
    }
    assert.ok(fixed>0&&after>.65*fps,'fixed world ran and press ended')
    const result=s.minds.Leo.result,r=result?.press
    assert.ok(proxy<1e-6,'proxy penetration '+proxy+' mm')
    if(r){
      assert.ok(contactFacts(s,'Leo').includes(result.result))
      assert.ok(contactFacts(s,'Nia').includes(result.result))
      assert.match(result.result,new RegExp(r.forceN.toFixed(1)+' N, arm '+r.displacementMm.toFixed(1)+' mm'))
      assert.ok(result.result.includes(r.outcome)&&result.result.toLowerCase().includes(r.yielded.toLowerCase())&&result.result.includes(r.contact))
      assert.ok(Math.abs(r.bodyMm-1000*Math.hypot(q.x-root.x,q.z-root.z))<1e-6)
      if(direction==='down')assert.ok(Math.abs(r.displacementMm-loadedDrop)<.01)
      assert.equal(peak,r.peakN)
      assert.ok(Math.abs(r.seconds*60-trace.filter(row=>row[0]>0).length)<1e-6)
      if(skin){
        console.log(JSON.stringify({fps,heights,mode,tension,part,named,reason:r.reason,force:round(r.forceN),
          peak:round(r.peakN),mm:round(r.displacementMm),body:round(r.bodyMm),bodyNs:round(r.bodyNs),contact:r.contact,
          frames:touch,feet:[r.minSupport,r.feet],outcome:r.outcome,proxyMm:round(proxy),skinMm:round(worst),
          gapMm:[round(closest),round(far)]}))
        assert.ok(worst<.001,'skin penetration '+worst+' mm '+where)
        assert.ok(closest<8.5&&far<16,'skin gap '+closest+'..'+far+' mm')
      }
    }
    return {p,q,result,r,asked,caught,landed,trace,releaseGap}
  }finally{ph.dispose()}
}

test('one gentle effort, three opposing motors, continuous load and three different palm displacements',async()=>{
  let last=0
  for(const [mode,tension] of [['brace',1],['yield',.45],['yield',0]]){
    const {asked,r,trace}=await run({mode,tension,skin:true})
    assert.equal(asked,mode==='brace')
    assert.equal(r.contact,'kept')
    assert.ok(r.seconds>=.99&&r.forceN>3&&r.displacementMm>last+(last?25:5))
    assert.equal(r.yielded,tension===1?'neither':'Nia')
    assert.equal(r.minSupport,2);assert.equal(r.bodyNs,0);assert.equal(r.bodyMm,0)
    assert.equal(r.outcome,'stable')
    assert.ok(new Set(trace.map(row=>row[0])).size>20)
    last=r.displacementMm
  }
})

test('bracing at the same tension recruits more resistance, and a low-energy push transfers less load',async()=>{
  const braced=await run({mode:'brace'}),soft=await run({energy:15}),normal=await run()
  assert.ok(braced.r.displacementMm<normal.r.displacementMm-10)
  assert.ok(soft.r.forceN<normal.r.forceN/2&&soft.r.displacementMm<normal.r.displacementMm/2)
})

test('the ordinary open-arms hold survives consent, loading and release',async()=>{
  const {p,q,r}=await run({named:'side',distance:.85,skin:true})
  assert.ok(Math.abs(p.x)>.2&&r.displacementMm>40)
  assert.equal(r.contact,'kept')
  assert.equal(q.armsHeld.right.name,'side')
  assert.ok(Math.abs(q.joints.rightShoulderOut-q.armsHeld.right.goal.rightShoulderOut)<1)
})

test('the palm can load the forearm capsule, with the other hand and elbow clear',async()=>{
  const {r}=await run({...forearm,skin:true})
  assert.equal(r.contact,'kept');assert.ok(r.displacementMm>15)
})

test('withdrawal drops force in the next tick and the palms separate',async()=>{
  const {r,releaseGap,result}=await run({withdraw:true,skin:true})
  assert.equal(r.reason,'withdrawn');assert.equal(r.contact,'lost')
  assert.match(result.result,/Contact lost \(withdrawn\).*Leo.*accept the refusal.*report/i)
  assert.ok(r.seconds>=.25&&r.seconds<.28&&releaseGap>60)
  assert.equal((await run({withdraw:'halt'})).r.reason,'withdrawn')
})

test('a physical break releases at once and is reported as an interruption, never as a refusal',async()=>{
  for(const [how,reason] of [['apart','moved apart'],['seated','lost footing']]){
    const {r,result}=await run({withdraw:how,skin:true})
    assert.equal(r.reason,reason);assert.equal(r.contact,'lost')
    // The helper has already held force at zero from the tick after the break.
    assert.ok(r.seconds>=.25&&r.seconds<.28,how+' released after '+r.seconds)
    assert.match(result.result,new RegExp('Contact lost \\('+reason+'\\)\\. The press was interrupted, not refused\\. Leo may try once more with consent when both stand still\\.'))
    assert.doesNotMatch(result.result,/refusal|withdr/i)
    assert.equal(result.ok,false)
  }
})

test('a fixed obstacle under the arm limits motion, stops pressure and permits separation',async()=>{
  const {r,q,releaseGap}=await run({block:true,skin:true})
  assert.equal(r.reason,'blocked by stop');assert.equal(r.contact,'lost')
  assert.ok(q.hand.y>=1.10+.024+.042&&r.displacementMm>20&&r.seconds<1&&releaseGap>60)
})

test('refusal, occupied hands, no effort and invalid controls cannot force a pose',async()=>{
  const refused=await run({mode:'brace',refuse:true})
  assert.ok(refused.asked&&!refused.result.ok);assert.match(refused.result.result,/declined/)
  for(const before of [(_,p)=>p.heldLeft='apple',(_,p,q)=>q.held='apple']){
    const {result,q}=await run({before})
    assert.ok(!result.ok&&!result.press);assert.match(result.result,/hand/)
    assert.equal(q.joints.rightShoulder,58)
  }
  const automatic=await run({hand:null,part:'left hand',before:(_,p)=>p.heldLeft='apple'})
  assert.equal(automatic.r.hand,'right');assert.equal(automatic.r.contact,'kept')
  const zero=await run({strength:0})
  assert.equal(zero.r.impulseNs,0);assert.equal(zero.r.contact,'missed')
  const s=createWorld()
  for(const bad of [{hand:'other'},{direction:'left'},{strength:1.01}])
    assert.throws(()=>command(s,'Leo',{do:'push resident',who:'Nia',part:'right hand',direction:'down',strength:.1,...bad}))
})

test('a straight elbow cannot extend through its stop',async()=>{
  const {q,r}=await run({shoulder:66,elbow:0,out:10,tension:0})
  assert.ok(r.displacementMm>20);assert.equal(q.joints.rightElbow,0)
})

test('only the residual horizontal load reaches balance and a real catch lands',async()=>{
  const low=await run(straight),high=await run({...straight,strength:1,skin:true})
  assert.ok(low.r.forceN>0&&!low.caught);assert.equal(low.r.bodyNs,0)
  assert.equal(low.r.outcome,'stable')
  assert.ok(high.r.bodyNs>0&&high.r.bodyNs<high.r.impulseNs)
  assert.ok(high.caught&&high.landed&&high.r.minSupport<2&&high.r.feet===2)
  assert.equal(high.r.outcome,'step');assert.ok(high.r.bodyMm>5)
})

test('repeat runs and 30/60 fps give identical force, arm, root and support samples at each height pairing',async()=>{
  for(const heights of [[1.8,1.68],[1.55,1.95],[1.95,1.55]]){
    const first=await run({heights,skin:heights[0]!==1.8})
    for(const tension of [0,1]){
      const opts={tension,mode:tension?'brace':'yield',heights}
      const once=await run(opts)
      assert.equal(once.r.contact,'kept')
      for(const fps of [30,60]){
        const twice=await run({...opts,fps})
        assert.deepEqual(twice.r,once.r);assert.deepEqual(twice.trace,once.trace)
      }
    }
    assert.equal(first.r.contact,'kept')
    for(const fps of [60,30]){
      const repeat=await run({fps,heights,skin:fps===30})
      assert.deepEqual(repeat.r,first.r)
      assert.deepEqual(repeat.trace,first.trace)
    }
  }
})
