import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,halt,snapPose,tick} from '../web/engine.js'
import {compile} from '../web/agent.js'
import {createLife} from '../web/life.js'
import {answerContact,borne,contactFacts,liveContactAsk,setContactOrderCheck} from '../web/resident-contact.js'

const names=['Leo','Nia'],dt=1/60
const setup=()=>{
  const s=createWorld()
  s.people.You.away=true
  const {Leo:p,Nia:q}=s.people
  Object.assign(p,{x:0,z:2,yaw:Math.PI})
  Object.assign(q,{x:0,z:2.67,yaw:0})
  for(const n of names)snapPose(s,n)
  return {s,p,q}
}
const advance=(s,t)=>{for(let i=0;i<Math.round(t/dt);i++)tick(s,dt)}
const step=(s,n,row)=>enqueue(s,n,compile(s,n,row).ops)
const result=(s,n='Leo')=>s.minds[n].result
const facts=(s,n)=>contactFacts(s,n).join('\n')
const stance=(s,mode,tension=mode==='yield'?0:1)=>{
  step(s,'Nia',{do:'contact stance',who:'Leo',mode,tension})
  advance(s,.05)
}
const push=(s,strength=1)=>step(s,'Leo',{do:'push resident',who:'Nia',part:'torso',direction:'away',strength})
const guide=(s,part,angle,secondary)=>step(s,'Leo',{do:'guide resident',who:'Nia',part,angle,secondary})
const lift=s=>step(s,'Leo',{do:'lift resident',who:'Nia'})
const invite=s=>s.minds.Nia.asks?.find(q=>q.contact)
const done=(s,pattern,n='Leo')=>{
  const r=result(s,n);assert.equal(r?.ok,true,JSON.stringify(r));assert.match(r.result,pattern)
  return r.result
}

test('a walk hits the body sweep and both residents read the contact force',()=>{
  const {s,p,q}=setup()
  step(s,'Leo',{do:'walk',forward:2,right:0})
  advance(s,.7)
  assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>=.58-1e-8)
  assert.equal(q.z,2.67)
  assert.equal(result(s).ok,false)
  assert.match(facts(s,'Nia'),/Leo contacted your torso, [1-9][\d.]* N\./)
  assert.match(facts(s,'Leo'),/Your torso contacted Nia: torso, [1-9][\d.]* N\./)
})

test('a host order to the actor cannot override a recipient order or a refusal',()=>{
  const {s,p,q}=setup(),start={...q}
  const checks=[]
  setContactOrderCheck(s,(name,except)=>{checks.push([name,except]);return name==='Nia'})
  s.minds.Leo.doing={must:true,row:'actor'}
  guide(s,'head',30,10);advance(s,.35)
  const ask=invite(s)
  assert.ok(liveContactAsk(s,'Nia',ask))
  assert.equal(q.joints.headYaw,start.joints.headYaw)
  assert.ok(checks.some(([name,except])=>name==='Nia'&&except===undefined))
  answerContact(s,'Nia',ask,false);advance(s,.15)
  assert.equal(result(s).ok,false)
  assert.match(result(s).result,/Nia declined contact/)
  assert.equal(p.action,null)
  assert.equal(q.joints.headYaw,undefined)
})

test('a push is measured after assent, with support, energy and tension affecting movement',()=>{
  for(const [mode,tension,energy,pattern] of [
    ['yield',0,82,/stepped back/],['brace',1,82,/held firm/],['yield',0,9,/held firm/]
  ]){
    const {s,q}=setup(),start={x:q.x,z:q.z}
    s.minds.Leo.mood.energy=energy
    stance(s,mode,tension);push(s)
    if(mode==='brace'){
      advance(s,.25);const ask=invite(s);assert.ok(liveContactAsk(s,'Nia',ask))
      answerContact(s,'Nia',ask,true)
    }
    advance(s,2.3)
    const text=done(s,pattern)
    const measured=Number(/([\d.]+) cm/.exec(text)[1])
    assert.ok(Math.abs(measured-100*Math.hypot(q.x-start.x,q.z-start.z))<=.06,text)
    assert.match(facts(s,'Nia'),/Leo contacted your torso, [\d.]+ N/)
    assert.match(facts(s,'Leo'),new RegExp('Nia: muscle tension '+tension.toFixed(2)))
  }
})

test('a strong push can cause a measured fall with a lighter recipient',()=>{
  const {s,q}=setup()
  s.cast.Nia.look.size=.9;s.minds.Leo.mood.energy=100
  stance(s,'yield');push(s);advance(s,2)
  done(s,/Nia lost balance and moved [1-9][\d.]* cm/)
  assert.equal(q.fall?.phase,'down')
  assert.match(facts(s,'Leo'),/Nia: muscle tension 0\.00 \(yield\), balance down/)
  assert.match(facts(s,'Nia'),/You lost balance and moved [1-9][\d.]* cm\./)
})

test('guide follows the head, arm and hand joints and reports clamped measured angles',()=>{
  for(const [part,angle,secondary,key] of [['head',28,-10,'headYaw'],['right arm',26,30,'rightShoulder'],['right hand',18,18,'rightWrist']]){
    const {s,q}=setup()
    s.minds.Nia.doing={must:true,row:'recipient'}
    setContactOrderCheck(s,(n,except)=>n==='Nia'&&except!=='recipient')
    stance(s,'yield')
    guide(s,part,angle,secondary);advance(s,3.7)
    done(s,/Guided Nia/)
    assert.ok(Math.abs(q.joints[key]-angle)<.7,JSON.stringify(q.joints))
  }
  const {s,q}=setup()
  stance(s,'yield');guide(s,'head',180,0);advance(s,3.8)
  assert.equal(result(s).ok,false)
  assert.match(result(s).result,/Joint limit/)
  assert.ok(q.joints.headYaw>25&&q.joints.headYaw<180)
  stance(s,'brace');guide(s,'head',0,0);advance(s,.15)
  assert.match(result(s).result,/Nia is bracing/)
})

test('lift requires both hands and enough energy, carries a real body and sets it down on support',()=>{
  for(const failure of ['hands','energy']){
    const {s,p}=setup();stance(s,'yield')
    if(failure==='hands')p.held='apple'
    else s.minds.Leo.mood.energy=12
    lift(s);advance(s,1.3)
    assert.equal(result(s).ok,false)
    assert.match(result(s).result,failure==='hands'?/Both hands/:/current limit/)
  }
  const {s,p,q}=setup()
  stance(s,'yield');lift(s);advance(s,2.1)
  done(s,/Lifted Nia [\d.]+ cm with both hands/)
  assert.ok(borne(q)&&q.air&&q.y>=.195)
  const start=q.z
  step(s,'Leo',{do:'walk',forward:-.55,right:0});advance(s,1.35)
  done(s,/Moved/)
  assert.ok(Math.abs(q.z-start+.55)<.025)
  assert.ok(Math.hypot(q.x-p.x,q.z-p.z)>=.58)
  step(s,'Leo',{do:'set down resident',who:'Nia',where:'rug'});advance(s,6)
  done(s,/Set Nia down at x [\d.-]+, z [\d.-]+\. Feet at support\./)
  assert.ok(Math.hypot(q.x+3.1,q.z-3.1)<1.6)
  assert.equal(q.y,0);assert.equal(q.air,false)
  assert.ok(q.feet.left.support||q.feet.right.support)
  assert.equal(borne(q),undefined)
})

test('life delivers immediate one-use consent and then exposes measured touch to the recipient',async()=>{
  const {s,q}=setup(),calls=[]
  s.settings={auto:false,manner:'order',voice:false}
  const life=createLife(s,{brain:async(k,c)=>{
    calls.push([k,c]);return k==='asked'?{answer:'yes, now'}:{mode:'pass'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  guide(s,'head',20,0)
  for(let i=0;i<150;i++){tick(s,dt);life.step(dt);await Promise.resolve()}
  const asks=calls.filter(([k,c])=>k==='asked'&&c.contactAsk)
  assert.equal(asks.length,1)
  assert.ok(asks[0][1].contactFacts.some(row=>row.includes('Leo requests contact: guide your head')))
  done(s,/Guided Nia head/)
  assert.ok(q.joints.headYaw>=19)
  assert.match(facts(s,'Nia'),/Leo guided your head to 19\.[\d]°, 0\.0°\./)
})

// Start a real order on the raised arm. Only the residents' decisions are scripted.
function bracedPress(reply){
  const {s,p,q}=setup(),asks=[],acts=[]
  q.z=p.z+.94
  Object.assign(q.joints,{rightShoulder:58,rightShoulderOut:28,rightElbow:18})
  snapPose(s,'Nia')
  stance(s,'brace')
  s.settings={auto:false,manner:'order',voice:false}
  const life=createLife(s,{brain:async(kind,c)=>{
    if(kind==='hear')return {kind:'order',steps:c.name==='Leo'?
      [{do:'push resident',who:'Nia',part:'right hand',direction:'down',strength:.04,hand:'left'}]:
      [{do:'wait',seconds:2}],finished:c.name==='Nia'}
    if(kind==='asked'){
      asks.push({c,at:s.time})
      return reply(asks.length)
    }
    if(kind==='act'){acts.push(c);return {steps:[],then:'finished'}}
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  life.hear('Leo','Room',"Leo, press Nia's right hand down once.",'Leo')
  const run=async seconds=>{
    for(let i=0;i<Math.round(seconds/dt);i++){
      tick(s,dt);life.step(dt);await new Promise(resolve=>setImmediate(resolve))
    }
  }
  return {s,p,q,life,run,asks,acts}
}

test('a braced resident can pass, consider the press, then agree once without yielding',async()=>{
  const {s,p,run,asks,acts}=bracedPress(i=>i===1?{mode:'pass'}:
    i===2?{mode:'later',seconds:3,say:'Give me a moment.'}:{answer:'yes, now'})
  await run(.5)
  assert.equal(asks.length,1)
  assert.ok(liveContactAsk(s,'Nia',invite(s)))
  assert.ok(!p.action.press)
  await run(10)
  assert.equal(asks.length,3)
  for(const {c} of asks){
    assert.deepEqual([c.name,c.source,c.from,c.must,c.contactAsk,c.orderActive],['Nia','peer','Leo',false,true,false])
    assert.match(c.text,/May I press your right hand down .*strength 0\.04/)
    assert.match(c.contactFacts.join('\n'),/Nia: muscle tension 1\.00 \(brace\)/)
  }
  assert.ok(asks[2].at-asks[1].at>=3)
  assert.equal(asks[2].c.said,'Give me a moment.')
  done(s,/Contact kept \(complete\)/)
  assert.equal(invite(s),undefined)
  assert.doesNotMatch(facts(s,'Nia'),/requests contact/)
  assert.equal(acts.length,1)
  assert.equal(acts[0].stepSucceeded,true)
  assert.equal(acts[0].orderRows[0].status,'active')
  assert.match(acts[0].done.at(-1),/^- push Nia: Leo pressed .*Contact kept \(complete\)/)
  assert.equal(s.minds.Leo.tasks[0].status,'done')
})

test('a host order interrupting a contact turn leaves the live press for a fresh decision',async()=>{
  let finish
  const {s,p,life,run,asks}=bracedPress(i=>i===1?new Promise(resolve=>finish=resolve):{answer:'no'})
  await run(.5)
  assert.equal(asks.length,1)
  life.hear('Nia','Room','Nia, wait two seconds.','Nia')
  finish({answer:'yes, now'})
  await run(1)
  assert.equal(asks.length,1)
  assert.ok(liveContactAsk(s,'Nia',invite(s)))
  assert.ok(!p.action.press&&!p.action.reply)
  await run(3)
  assert.equal(s.minds.Nia.tasks[0].status,'done')
  assert.equal(asks.length,2)
  assert.equal(result(s).ok,false)
  assert.match(result(s).result,/Nia declined contact/)
  assert.equal(invite(s),undefined)
})

test('a busy resident waits for a free turn and repeated passes still expire without consent',async()=>{
  const {s,p,q,run,asks}=bracedPress(()=>({mode:'pass'}))
  step(s,'Nia',{do:'look',at:'Leo'})
  await run(.4)
  assert.ok(q.action)
  assert.equal(asks.length,0)
  await run(19)
  assert.ok(asks.length>1&&asks.length<25)
  assert.ok(!p.action.press&&!p.action.reply)
  await run(2)
  assert.equal(result(s).ok,false)
  assert.match(result(s).result,/Nia did not yield/)
  assert.equal(invite(s),undefined)
})

test('a late yes for an expired hand press cannot authorize a new forearm press',async()=>{
  let finish
  const {s,run,asks}=bracedPress(i=>i===1?new Promise(resolve=>finish=resolve):{mode:'decline'})
  await run(21)
  assert.match(result(s).result,/Nia did not yield/)
  step(s,'Leo',{do:'push resident',who:'Nia',part:'left forearm',direction:'away',strength:.3})
  await run(.2)
  assert.equal(asks.length,1)
  assert.ok(liveContactAsk(s,'Nia',invite(s)))
  finish({answer:'yes, now',say:'This answer came too late.'})
  await run(.5)
  assert.equal(asks.length,2)
  assert.match(asks[1].c.text,/press your left forearm away .*strength 0\.30/)
  assert.match(result(s).result,/Nia declined contact/)
  assert.ok(!s.chat.some(row=>row.text==='This answer came too late.'))
})

test('both host orders reach the normal motor path while a recipient order keeps priority',async()=>{
  const {s,q}=setup(),calls=[]
  s.settings={auto:false,manner:'order',voice:false}
  const plans={Nia:{do:'contact stance',who:'Leo',mode:'yield',tension:0},Leo:{do:'guide resident',who:'Nia',part:'head',angle:24,secondary:-5}}
  const life=createLife(s,{brain:async(k,c)=>{
    calls.push([k,c]);return k==='hear'?{kind:'order',task:c.text,steps:[plans[c.name]],finished:true}:{steps:[],then:'finished'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  life.hear('Nia','Room','Nia stay still, Leo may move your head.','Nia')
  life.hear('Leo','Room','Leo move her head.','Leo')
  for(let i=0;i<150;i++){tick(s,dt);life.step(dt);await Promise.resolve()}
  assert.deepEqual(calls.filter(([k])=>k==='hear').map(([,c])=>c.contactPeers),[['Leo'],['Nia']])
  assert.ok(!calls.some(([k])=>k==='asked'))
  done(s,/Guided Nia head/)
  assert.ok(Math.abs(q.joints.headYaw-24)<.7)
})

test('the recipient can step away during the requested reach',()=>{
  const {s,q}=setup()
  stance(s,'yield');guide(s,'head',30,10);advance(s,.15)
  step(s,'Nia',{do:'walk',forward:-1,right:0});advance(s,1.6)
  assert.equal(result(s).ok,false)
  assert.match(result(s).result,/Nia moved or is busy/)
  assert.equal(q.joints.headYaw,undefined)
  assert.ok(q.z>3.6)
})

test('a stop releases the lift and both residents read the actual landing',()=>{
  const {s,q}=setup();stance(s,'yield');lift(s);advance(s,1.8)
  done(s,/Lifted Nia/)
  const height=q.y
  halt(s,'Leo');advance(s,.65)
  assert.equal(q.y,0)
  assert.match(facts(s,'Nia'),new RegExp('You dropped '+(height*100).toFixed(1)+' cm and landed at [1-9][\\d.]* m/s'))
  assert.match(facts(s,'Leo'),/Nia dropped [\d.]+ cm and landed at [1-9][\d.]* m\/s/)
})
