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
const pressHand={do:'push resident',who:'Nia',part:'right hand',direction:'down',strength:.04,hand:'left'}
function bracedPress(reply,next=()=>({steps:[],then:'finished'})){
  const {s,p,q}=setup(),asks=[],acts=[]
  q.z=p.z+.94
  Object.assign(q.joints,{rightShoulder:58,rightShoulderOut:28,rightElbow:18})
  snapPose(s,'Nia')
  stance(s,'brace')
  s.settings={auto:false,manner:'order',voice:false}
  const life=createLife(s,{brain:async(kind,c)=>{
    if(kind==='hear')return {kind:'order',steps:c.name==='Leo'?
      [{...pressHand}]:
      [{do:'wait',seconds:2}],finished:c.name==='Nia'}
    if(kind==='asked'){
      asks.push({c,at:s.time})
      return reply(asks.length)
    }
    if(kind==='act'){acts.push(c);return next(acts.length)}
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

test('the presser sees the refusal on the first turn and cannot ask again with an identical push',async()=>{
  const {s,p,run,asks,acts}=bracedPress(()=>({answer:'no'}),i=>i===1?
    {steps:[{...pressHand}],then:'keep going'}:{steps:[],then:'cannot',say:'Nia declined.'})
  await run(4)
  assert.equal(asks.length,1)
  assert.equal(acts.length,2)
  const why=/Nia declined contact.*accept the refusal.*report/i
  for(const c of acts){
    assert.equal(c.stepSucceeded,false)
    assert.match(c.done.at(-1),why)
    assert.match(c.contactFacts.join('\n'),why)
    assert.doesNotMatch(c.contactHint,/Push a raised hand/)
  }
  assert.match(acts[1].repeat.join('\n'),/resident-push on Nia failed 2 times.*declined/)
  assert.equal(acts[1].advice.cause,'same refusal')
  assert.match(acts[1].advice.text,/resident-push Nia.*declined/)
  assert.equal(s.minds.Leo.tasks[0].status,'failed')
  assert.equal(p.action,null)
  stance(s,'yield',.15)
  step(s,'Leo',pressHand);advance(s,4)
  done(s,/Contact kept \(complete\)/)
  assert.doesNotMatch(facts(s,'Leo'),/declined contact/)
})

test('time spent deciding the next step of the same order does not reopen a declined invitation',async()=>{
  let decide
  const {s,run,asks}=bracedPress(()=>({answer:'no'}),i=>i===1?
    new Promise(resolve=>decide=resolve):{steps:[],then:'cannot'})
  await run(21)
  decide({steps:[{...pressHand}],then:'keep going'})
  await run(2)
  assert.equal(asks.length,1)
  assert.equal(s.minds.Leo.practice.length,2)
  assert.match(result(s).result,/declined contact/)
})

test('order retries count identical results, but a successful intervening step clears that count',async()=>{
  for(const intervening of [false,true]){
    const {s,run,asks}=bracedPress(()=>({answer:'no'}),i=>i===5?{steps:[],then:'cannot'}:{
      steps:[...(intervening?[{do:'contact stance',who:'Nia',mode:'neutral',tension:.2}]:[]),{...pressHand}],
      then:'keep going'})
    await run(8)
    const m=s.minds.Leo,pushes=m.practice.filter(row=>row.op==='resident-push')
    assert.equal(pushes.length,intervening?5:3)
    assert.equal(m.tasks[0].status,intervening?'failed':'paused')
    assert.equal(asks.length,1)
    assert.ok(pushes.every(row=>!row.ok&&row.target==='Nia'&&row.result===pushes[0].result))
  }
})

test('a withdrawal stops an immediate repeat before any new invitation',async()=>{
  for(const mode of ['withdraw']){
    const {s,p,run,asks,acts}=bracedPress(()=>({mode:'pass'}))
    await run(.5)
    stance(s,'withdraw')
    await run(1)
    const why=/Nia withdrew/
    const first=result(s),count=asks.length
    assert.match(first.result,why)
    assert.match(first.result,/accept the refusal.*report/i)
    assert.match(acts[0].contactFacts.join('\n'),why)
    step(s,'Leo',pressHand);await run(.1)
    assert.equal(p.action,null)
    assert.notEqual(first,result(s))
    assert.equal(result(s).ok,false)
    assert.match(result(s).result,why)
    assert.equal(asks.length,count)
    assert.ok(!invite(s))
  }
})

// Runs in half seconds and collects every distinct contact invitation that was ever live.
async function watch(s,run,seconds,seen){
  for(let i=0;i<seconds*2;i++){await run(.5);const q=invite(s);if(q)seen.add(q)}
}

test('silence is no answer and never consent: nothing is pressed, nothing is re-asked by itself, one retry through a fresh invitation, then a stop',async()=>{
  const {s,p,q,run}=bracedPress(()=>({mode:'pass'})),seen=new Set(),hand={...q.hand}
  const unmoved=()=>assert.ok(Math.hypot(q.hand.x-hand.x,q.hand.y-hand.y,q.hand.z-hand.z)<.005,'no force without a yes')
  await watch(s,run,21.5,seen)
  const first=result(s)
  assert.equal(first.ok,false)
  assert.ok(!first.press);unmoved()
  assert.equal(seen.size,1,'one invitation for one attempt')
  assert.match(first.result,/Nia did not yield\. Nia gave no answer, and no answer is not consent\. Leo may ask once more or report it\./)
  assert.doesNotMatch(first.result,/refus/i)
  // Left alone, nothing happens: no automatic second invitation and no action.
  await watch(s,run,6,seen)
  assert.equal(seen.size,1);assert.equal(p.action,null);assert.ok(!invite(s));assert.equal(result(s),first)
  // The one retry is the presser's own new step and starts from a fresh permission check.
  step(s,'Leo',pressHand);await watch(s,run,3,seen)
  assert.equal(seen.size,2,'the retry asked again, once')
  assert.ok(p.action&&!p.action.press&&!p.action.inContact);unmoved()
  await watch(s,run,20,seen)
  const second=result(s)
  assert.notEqual(second,first)
  assert.equal(second.ok,false)
  assert.ok(!second.press);unmoved()
  assert.match(second.result,/Nia did not yield\. The retry failed\. Leo should stop and report it\./)
  // Bounded: a third identical attempt is stopped before any new invitation.
  step(s,'Leo',pressHand);await watch(s,run,1,seen)
  assert.equal(p.action,null)
  assert.notEqual(result(s),second)
  assert.equal(result(s).ok,false)
  assert.match(result(s).result,/The retry failed/)
  assert.equal(seen.size,2);assert.ok(!invite(s));unmoved()
})

test('an explicit no is a refusal: no force, and an identical press is blocked without a new invitation',async()=>{
  const {s,p,q,run,asks}=bracedPress(()=>({answer:'no'})),seen=new Set(),hand={...q.hand}
  await watch(s,run,4,seen)
  const refused=result(s)
  assert.equal(refused.ok,false);assert.ok(!refused.press)
  assert.match(refused.result,/Nia declined contact\. Leo should stop, accept the refusal and report it\./)
  assert.doesNotMatch(refused.result,/no answer|once more/i)
  for(let i=0;i<3;i++){
    step(s,'Leo',pressHand);await watch(s,run,1,seen)
    assert.equal(p.action,null)
    assert.match(result(s).result,/declined contact.*accept the refusal/)
  }
  // Answered at the first prompt, so the count of prompts is the count of invitations.
  assert.equal(asks.length,1,'a refusal is never asked again');assert.ok(!invite(s))
  assert.ok(Math.hypot(q.hand.x-hand.x,q.hand.y-hand.y,q.hand.z-hand.z)<.005)
})

test('the retry after silence still needs a yes: a no to it is a refusal and ends it',async()=>{
  let answer={mode:'pass'}
  const {s,p,run,asks}=bracedPress(()=>answer),seen=new Set()
  await watch(s,run,21.5,seen)
  assert.match(result(s).result,/gave no answer/)
  answer={answer:'no'}
  const before=asks.length
  step(s,'Leo',pressHand);await watch(s,run,4,seen)
  const refused=result(s)
  assert.equal(asks.length,before+1,'the retry asked once and was answered')
  assert.ok(!refused.press)
  assert.match(refused.result,/Nia declined contact\. Leo should stop, accept the refusal and report it\./)
  step(s,'Leo',pressHand);await watch(s,run,1,seen)
  assert.equal(p.action,null)
  assert.match(result(s).result,/declined contact.*accept the refusal/)
  assert.equal(asks.length,before+1);assert.ok(!invite(s))
})

test('the retry after silence goes ahead only on a yes, and then it is a real press',async()=>{
  let answer={mode:'pass'}
  const {s,run,asks}=bracedPress(()=>answer),seen=new Set()
  await watch(s,run,21.5,seen)
  assert.match(result(s).result,/gave no answer/)
  answer={answer:'yes, now'}
  const before=asks.length
  step(s,'Leo',pressHand);await watch(s,run,8,seen)
  assert.equal(asks.length,before+1,'the yes was given to a fresh invitation')
  assert.equal(result(s).ok,true)
  assert.match(result(s).result,/Contact kept \(complete\)/)
})

test('after a physical break one retry asks again; a second break ends it, and a third attempt is stopped',async()=>{
  const {s,p,q,run,asks}=bracedPress(()=>({answer:'yes, now'}))
  const untilContact=async()=>{for(let i=0;i<600&&!p.action?.inContact;i++)await run(dt);assert.ok(p.action?.inContact,'pressing')}
  const home=q.z
  await untilContact();q.z+=.45;await run(1)
  const first=result(s),before=asks.length
  assert.equal(first.ok,false)
  assert.match(first.result,/Contact lost \(moved apart\)\. The press was interrupted, not refused\. Leo may try once more/)
  q.z=home;snapPose(s,'Nia');await run(.5)
  step(s,'Leo',pressHand)
  await untilContact()
  assert.equal(asks.length,before+1,'the retry was pressed only after a fresh yes')
  q.z+=.45;await run(1)
  const second=result(s),asked=asks.length
  assert.notEqual(second,first)
  assert.match(second.result,/Contact lost \(moved apart\)\. The retry failed\. Leo should stop and report it\./)
  q.z=home;snapPose(s,'Nia');await run(.5)
  step(s,'Leo',pressHand);await run(.5)
  assert.equal(p.action,null)
  assert.match(result(s).result,/The retry failed/)
  assert.equal(asks.length,asked)
  assert.ok(!invite(s))
})

// The four tests below are CHARACTERIZATIONS of how the boundaries behave today. They pin the behaviour so a
// change is noticed. They do not claim the policy is settled; each names the open question.

test('characterization: a yield keeps allowing later touch of any kind until the stance changes (open: should it end with the push it answered?)',()=>{
  const {s}=setup()
  stance(s,'yield')
  guide(s,'head',24,-5);advance(s,4)
  assert.equal(result(s).ok,true,result(s).result)
  assert.ok(!s.minds.Nia.asks?.some(q=>q.contact),'no invitation was needed under a yield')
  const first=result(s)
  push(s,.1);advance(s,4)
  assert.notEqual(result(s),first)
  assert.equal(result(s).ok,true,result(s).result)
  assert.ok(!s.minds.Nia.asks?.some(q=>q.contact))
  // Neutral ends it: the next contact has to ask.
  stance(s,'neutral',.25)
  const second=result(s)
  guide(s,'head',10,0);advance(s,.5)
  assert.ok(invite(s),'asked again after neutral')
  assert.equal(result(s),second)
})

test('characterization: after a spoken no, a press with another strength is a new request and asks again, never pressing (open: should a no cover every strength and hand?)',async()=>{
  const {s,p,q,run,asks}=bracedPress(()=>({answer:'no'})),seen=new Set(),hand={...q.hand}
  await watch(s,run,4,seen)
  assert.match(result(s).result,/declined contact.*accept the refusal/)
  const refused=result(s),before=asks.length
  step(s,'Leo',{...pressHand,strength:.05});await watch(s,run,4,seen)
  assert.equal(asks.length,before+1,'the varied press asked once more')
  assert.notEqual(result(s),refused)
  assert.equal(result(s).ok,false)
  assert.ok(!result(s).press)
  assert.match(result(s).result,/declined contact.*accept the refusal/)
  assert.ok(Math.hypot(q.hand.x-hand.x,q.hand.y-hand.y,q.hand.z-hand.z)<.005,'no force without a yes')
  assert.equal(p.action,null)
})

test('characterization: a stance chosen while another kind of contact is asked follows the stance rules, not a blanket yes (open: the request is marked answered either way)',()=>{
  for(const [mode,ok,why] of [['brace',false,/Nia is bracing/],['withdraw',false,/Nia withdrew/],['yield',true,null]]){
    const {s,q}=setup(),head={...q.joints}
    guide(s,'head',24,-5);advance(s,.3)
    assert.ok(invite(s),'the guide asked first')
    stance(s,mode);advance(s,4)
    assert.equal(result(s).ok,ok,mode+': '+result(s).result)
    if(why){
      assert.match(result(s).result,why)
      assert.equal(q.joints.headYaw,head.headYaw,'a refused guide moved nothing')
    }
    assert.ok(!s.minds.Nia.asks.some(q=>liveContactAsk(s,'Nia',q)),'no request is left live')
  }
})

function missedReach(){
  const {s,p,q}=setup()
  s.cast.Leo.look.height=1.55
  q.z=p.z+1.03
  Object.assign(q.joints,{rightShoulder:45,rightShoulderOut:12})
  snapPose(s,'Leo')
  snapPose(s,'Nia')
  stance(s,'brace')
  const press=()=>step(s,'Leo',{...pressHand,hand:undefined})
  const agree=()=>{
    advance(s,.1)
    const ask=s.minds.Nia.asks.find(q=>liveContactAsk(s,'Nia',q))
    assert.ok(ask)
    answerContact(s,'Nia',ask,true)
    advance(s,4)
  }
  press();agree()
  const first=result(s)
  assert.equal(first.press?.reason,'out of reach',first.result)
  assert.equal(first.press.contact,'missed',first.result)
  const why=/Contact missed \(out of reach\).*step closer.*try once/i
  assert.match(first.result,why)
  assert.match(facts(s,'Leo'),why)
  press();advance(s,.1)
  assert.equal(p.action,null)
  assert.notEqual(result(s),first)
  assert.equal(result(s).ok,false)
  assert.match(result(s).result,why)
  assert.equal(result(s).press,undefined)
  assert.equal(s.minds.Nia.asks.length,1)
  const closer=forward=>{
    step(s,'Leo',{do:'walk',forward,right:0});advance(s,1)
    done(s,/Moved/)
  }
  return {s,p,press,agree,closer}
}

test('a missed reach permits one new attempt after a step closer, with consent still required',()=>{
  const {s,press,agree,closer}=missedReach()
  closer(.16)
  press();agree()
  done(s,/Contact kept \(complete\)/)
  assert.doesNotMatch(facts(s,'Leo'),/out of reach/)
})

test('a second miss ends the retry even if the presser takes another small step',()=>{
  const {s,p,press,agree,closer}=missedReach()
  closer(.02)
  press();agree()
  assert.equal(result(s).press?.reason,'out of reach',result(s).result)
  assert.match(result(s).result,/retry failed.*stop and report/i)
  closer(.14)
  press();advance(s,.1)
  assert.equal(p.action,null)
  assert.equal(result(s).ok,false)
  assert.match(result(s).result,/retry failed.*stop and report/i)
  assert.equal(s.minds.Nia.asks.length,2)
})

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

test('a stance chosen during a live hand press answers it before a late reply arrives',async()=>{
  for(const mode of ['yield','brace','withdraw']){
    let finish
    const {s,p,life,run,asks}=bracedPress(()=>new Promise(resolve=>finish=resolve))
    await run(.5)
    const ask=invite(s),press=p.action
    assert.ok(liveContactAsk(s,'Nia',ask))
    stance(s,'neutral')
    assert.ok(liveContactAsk(s,'Nia',ask))
    stance(s,mode,.15)
    assert.equal(press.reply,mode==='withdraw'?'no':'yes')
    assert.ok(!liveContactAsk(s,'Nia',ask))
    finish({answer:mode==='withdraw'?'yes, now':'no',say:'Too late.'})
    await run(4)
    assert.equal(asks.length,1)
    assert.ok(!s.chat.some(row=>row.text==='Too late.'))
    assert.match(asks[0].c.contactHint,/contact stance toward Leo\. Brace means yes to this one push\. Yield means yes and keeps allowing Leo’s touch until you choose neutral or withdraw\. Withdraw means no\./)
    assert.doesNotMatch(asks[0].c.contactHint,/Push a raised hand/)
    assert.match(life.facts('Nia').contactHint,/Push a raised hand/)
    assert.doesNotMatch(facts(s,'Nia'),/requests contact/)
    if(mode==='withdraw'){
      assert.equal(result(s).ok,false)
      assert.match(result(s).result,/Nia withdrew/)
    }else done(s,/Contact kept \(complete\)/)
  }
})

test('one contact stance in the invitation turn is an answer and runs as a body step',async()=>{
  for(const mode of ['brace','yield','withdraw']){
    const {s,run,asks}=bracedPress(()=>({steps:[{do:'contact stance',who:'Leo',mode,tension:.15}]}))
    await run(5)
    assert.equal(asks.length,1)
    assert.equal(asks[0].c.contactPush,true)
    assert.equal(invite(s),undefined)
    assert.equal(result(s,'Nia').op,'contact-stance')
    assert.match(result(s,'Nia').result,new RegExp('0.15, stance '+mode+' with Leo'))
    if(mode==='withdraw'){
      assert.equal(result(s).ok,false)
      assert.match(result(s).result,/Nia withdrew/)
    }else done(s,/Contact kept \(complete\)/)
  }
})

test('a queued stance reply cannot grant a replacement press',async()=>{
  let answer
  const {s,p,q,run}=bracedPress(()=>new Promise(resolve=>answer=resolve))
  await run(.5)
  const first=invite(s)
  answer({steps:[{do:'contact stance',who:'Leo',mode:'yield',tension:.15}]})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(q.queue[0].op,'contact-stance')
  halt(s,'Leo')
  step(s,'Leo',{...pressHand,part:'right forearm'})
  advance(s,.15)
  assert.ok(!liveContactAsk(s,'Nia',first))
  assert.ok(s.minds.Nia.asks.some(ask=>liveContactAsk(s,'Nia',ask)))
  assert.ok(!p.action.press&&!p.action.reply)
  assert.match(facts(s,'Nia'),/Nia: muscle tension 1\.00 \(brace\)/)
})

test('bracing in reply permits just that push and exempts only the order setting the stance',()=>{
  const {s}=setup()
  s.minds.Nia.doing={must:true,row:'recipient'}
  setContactOrderCheck(s,(n,except)=>n==='Nia'&&except!=='recipient')
  stance(s,'brace')
  push(s);advance(s,.2)
  assert.ok(liveContactAsk(s,'Nia',invite(s)))
  stance(s,'brace');advance(s,2.3)
  done(s,/held firm/)
  push(s);advance(s,.2)
  assert.ok(s.minds.Nia.asks.some(q=>liveContactAsk(s,'Nia',q)))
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
