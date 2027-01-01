// A hand that is holding something, and contacts where the two bodies do not use the same arm.
// The free hand does it where the action leaves the choice open. Otherwise the line says whose hand is full.
// It is never told as a refusal, no hand stays hanging in the air, and a held thing moves only with its holder.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,halt,snapPose,tick} from '../web/engine.js'
import {compile} from '../web/agent.js'
import {god} from '../web/god.js'
import {initPhysics} from '../web/physics.js'
import {answerContact,liveContactAsk} from '../web/resident-contact.js'

const names=['Leo','Nia'],dt=1/60
const apart=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const command=(s,n,row)=>enqueue(s,n,compile(s,n,row).ops)
const said=(s,n)=>s.minds[n].result?.result||''
const slot=side=>side==='left'?'heldLeft':'held'
// Put a thing in a hand the way a grip leaves it: in front of the body.
function hold(s,n,side,id='apple'){s.people[n][slot(side)]=id;snapPose(s,n)}
// Run until both are done. Report the longest way the thing came in one tick.
function play(s,{each,seconds=14,id='apple'}={}){
  let jump=0,at
  for(let i=0;i<seconds*60;i++){
    const before={...s.items[id]}
    each?.(i);if(each?.moved){each.moved=false;Object.assign(before,s.items[id])}
    tick(s,dt)
    const d=apart(before,s.items[id])
    if(d>jump){jump=d;at=i}
    if(i>10&&names.every(n=>!s.people[n].action&&!s.people[n].queue.length))break
  }
  return {jump,at}
}

function facing(kind,d,hands=[]){
  const s=createWorld();s.people.You.away=true
  for(const [i,n] of names.entries()){
    Object.assign(s.people[n],{x:(i-.5)*d,z:0,yaw:(.5-i)*Math.PI});snapPose(s,n)
  }
  s.greet=(i=0)=>enqueue(s,names[i],[{op:'greet',kind,to:names[1-i],...(hands[i]?{hand:hands[i]}:{})}])
  return s
}

test('a thing given into the shaking hand breaks the handshake, and both hear whose hand it was',()=>{
  for(const who of names){
    const s=facing('handshake',.86);s.greet(0);s.greet(1)
    for(let i=0;i<40;i++)tick(s,dt)
    assert.ok(names.every(n=>s.people[n].action?.joined!=null))
    god(s,{}).give(who,'apple');tick(s,dt)
    for(const n of names){
      assert.equal(s.people[n].action,null)
      assert.equal(s.minds[n].result.ok,false)
      assert.match(said(s,n),new RegExp(who+'’s right hand is holding the apple'),n+' hears: '+said(s,n))
      assert.doesNotMatch(said(s,n),/ended the|alignment/)
    }
    assert.equal(s.people[who].held,'apple')
  }
})

test('the other joined greetings name the occupied hand too, on both sides',()=>{
  for(const [kind,d] of [['high five',.86],['hold hands',.62],['hug',.5],['shoulder touch',.5]])for(const who of names){
    const s=facing(kind,d);s.greet(0);s.greet(1)
    for(let i=0;i<30;i++)tick(s,dt)
    assert.ok(names.every(n=>s.people[n].action?.joined!=null),kind)
    god(s,{}).give(who,'apple');tick(s,dt);tick(s,dt)
    for(const n of names){
      assert.equal(s.people[n].action,null)
      assert.match(said(s,n),new RegExp(who+'’s right hand is holding the apple'),kind+', '+n+' hears: '+said(s,n))
    }
  }
})

test('an offer that meets a full hand says so; an offer that meets a free hand is only not returned',()=>{
  const busy=facing('handshake',.86);hold(busy,'Nia','right');busy.greet(0);play(busy)
  assert.match(said(busy,'Leo'),/did not return the handshake.*Nia’s right hand is holding the apple/)
  const idle=facing('handshake',.86);idle.greet(0);play(idle)
  assert.equal(said(idle,'Leo'),'Nia did not return the handshake')
  const other=facing('handshake',.86);hold(other,'Nia','left');other.greet(0);play(other)
  assert.equal(said(other,'Leo'),'Nia did not return the handshake','the left hand is no part of a handshake')
})

test('a handshake is refused at once with a full right hand and goes ahead with a full left one',()=>{
  const s=facing('handshake',.86);hold(s,'Leo','right');s.greet(0);tick(s,dt)
  assert.match(said(s,'Leo'),/^Free the working hand first.*right hand is holding the apple/)
  assert.equal(s.people.Leo.held,'apple')
  const t=facing('handshake',.86);hold(t,'Leo','left');t.greet(0);t.greet(1)
  const {jump}=play(t)
  for(const n of names)assert.ok(t.minds[n].result.ok,said(t,n))
  assert.equal(t.people.Leo.heldLeft,'apple');assert.ok(jump<.03,'apple jumped '+jump)
})

test('a shoulder touch without a wished hand changes over while walking when its hand fills up',()=>{
  const s=facing('shoulder touch',2.6);hold(s,'Leo','right');s.greet(0)
  for(let i=0;i<15;i++)tick(s,dt)
  const p=s.people.Leo
  assert.equal(p.action.hand,'left');assert.equal(p.action.met,undefined)
  p.held=null;hold(s,'Leo','left');s.greet(1)
  play(s)
  for(const n of names)assert.ok(s.minds[n].result.ok,said(s,n))
  // A wished hand is not exchanged for the other one.
  const t=facing('shoulder touch',2.6,['left']);t.greet(0)
  for(let i=0;i<15;i++)tick(t,dt)
  hold(t,'Leo','left');tick(t,dt)
  assert.equal(t.minds.Leo.result.ok,false);assert.match(said(t,'Leo'),/left hand is holding the apple/)
})

// Nia stands with both arms raised forward and permits touch.
async function raised(t,{distance=.94,permit=true}={}){
  const s=createWorld(),{Leo:p,Nia:q}=s.people
  s.people.You.away=true
  Object.assign(p,{x:0,z:2,yaw:Math.PI});Object.assign(q,{x:0,z:2+distance,yaw:0})
  for(const a of ['left','right'])Object.assign(q.joints,{[a+'Shoulder']:58,[a+'ShoulderOut']:28,[a+'Elbow']:18})
  for(const n of names)snapPose(s,n)
  const ph=await initPhysics(s);t.after(()=>ph.dispose())
  if(permit)command(s,'Nia',{do:'contact stance',who:'Leo',mode:'yield',tension:.45})
  for(let i=0;i<6;i++)tick(s,dt)
  return {s,p,q}
}
const press=(s,o)=>command(s,'Leo',{do:'push resident',who:'Nia',part:'right hand',direction:'down',strength:.04,...o})
const once=(when,then)=>{const f=()=>{if(!f.done&&when()){f.done=f.moved=true;then()}};return f}

test('the thing in the other hand comes along when the presser turns to the arm',async t=>{
  const {s,p}=await raised(t)
  hold(s,'Leo','left');press(s)
  const {jump,at}=play(s)
  const r=s.minds.Leo.result.press
  assert.equal(r.hand,'right');assert.equal(r.contact,'kept')
  assert.ok(jump<.06,'apple moved '+jump+' m in tick '+at)
  assert.ok(apart(s.items.apple,p.left)<1e-9)
})

test('before the touch the free hand takes over when the chosen one fills up; a wished hand does not change',async t=>{
  for(const stage of ['turn','reach']){
    const {s,p}=await raised(t)
    if(stage==='turn')hold(s,'Leo','left') // So the right one is picked, and that needs a turn.
    press(s)
    let first
    const swap=once(()=>stage==='turn'?p.action?.side&&!p.action.press:p.action?.press&&p.action.t>.7,()=>{first=p.action.side;p.held=p.heldLeft=null;hold(s,'Leo',first)})
    const {jump}=play(s,{each:swap}),r=s.minds.Leo.result.press
    assert.ok(swap.done,stage)
    assert.ok(r,stage+': '+said(s,'Leo'));assert.notEqual(r.hand,first)
    assert.equal(r.contact,'kept',stage+': '+said(s,'Leo'))
    assert.equal(p[slot(first)],'apple');assert.ok(jump<.06,stage+' apple jumped '+jump)
  }
  const {s,p}=await raised(t)
  press(s,{hand:'left'})
  play(s,{each:once(()=>p.action?.press,()=>hold(s,'Leo','left'))})
  assert.equal(s.minds.Leo.result.ok,false);assert.match(said(s,'Leo'),/Leo’s left hand is occupied/)
  const again=await raised(t)
  hold(again.s,'Leo','left');press(again.s,{hand:'left'});play(again.s)
  assert.match(said(again.s,'Leo'),/Free the left hand first/)
})

test('changing the hand asks for no second yes and gives none',async t=>{
  const {s,p,q}=await raised(t,{permit:false}),start={...q.hand}
  press(s);for(let i=0;i<10;i++)tick(s,dt)
  const asks=s.minds.Nia.asks.filter(a=>a.contact)
  assert.equal(asks.length,1);assert.equal(p.action.press,undefined)
  hold(s,'Leo','left');for(let i=0;i<30;i++)tick(s,dt)
  assert.equal(p.action.press,undefined);assert.ok(apart(start,q.hand)<1e-9)
  assert.ok(liveContactAsk(s,'Nia',asks[0]));answerContact(s,'Nia',asks[0],true)
  const swap=once(()=>p.action?.press,()=>{p.heldLeft=null;hold(s,'Leo','right')})
  play(s,{each:swap})
  assert.ok(swap.done);assert.equal(s.minds.Nia.asks.filter(a=>a.contact).length,1)
  assert.equal(s.minds.Leo.result.press?.hand,'left')
  const no=await raised(t,{permit:false})
  press(no.s);for(let i=0;i<10;i++)tick(no.s,dt)
  answerContact(no.s,'Nia',no.s.minds.Nia.asks.find(a=>a.contact),false)
  hold(no.s,'Leo','left');play(no.s)
  assert.match(said(no.s,'Leo'),/declined contact/);assert.ok(!no.s.minds.Leo.result.press)
})

test('a hand that fills up during the press ends it, names its owner and does not stay out in the air',async t=>{
  for(const who of names){
    const {s,p,q}=await raised(t)
    press(s)
    let side
    play(s,{each:once(()=>p.action?.press?.time>.3,()=>{side=who==='Leo'?p.action.side:'right';s.people[who][slot(side)]='apple'})})
    assert.equal(s.minds.Leo.result.ok,false)
    assert.match(said(s,'Leo'),new RegExp('Contact lost \\('+who+'’s '+side+' hand is occupied\\)'))
    assert.doesNotMatch(said(s,'Leo'),/refus|withdr/i)
    assert.equal(s.people[who][slot(side)],'apple')
    for(let i=0;i<60;i++)tick(s,dt)
    if(who==='Leo'){
      const palm=side==='left'?p.left:p.hand
      // In front of the own body, where every carried thing rests.
      const right=side==='left'?-.31:.31,c=Math.cos(p.yaw),d=Math.sin(p.yaw)
      const carry={x:p.x+c*right+d*.36,y:p.y+1.05,z:p.z+d*right-c*.36}
      assert.ok(apart(palm,carry)<.06,'the full hand hangs '+apart(palm,carry)+' m from where it carries')
    }
    assert.ok(apart(s.items.apple,who==='Leo'?side==='left'?p.left:p.hand:q.hand)<1e-9)
  }
})

test('after guiding a low hand the body stands up through the bend, with what the other hand holds',()=>{
  const s=createWorld(),{Leo:p,Nia:q}=s.people;s.people.You.away=true
  Object.assign(p,{x:0,z:2,yaw:Math.PI});Object.assign(q,{x:0,z:2.67,yaw:0})
  for(const n of names)snapPose(s,n)
  command(s,'Nia',{do:'contact stance',who:'Leo',mode:'yield',tension:.45});for(let i=0;i<6;i++)tick(s,dt)
  hold(s,'Leo','left')
  command(s,'Leo',{do:'guide resident',who:'Nia',part:'left hand',angle:20,secondary:10})
  let bend=0,deep=0,hand=0,last={crouch:p.crouch,hand:{...p.hand},apple:{...s.items.apple}},jump=0
  for(let i=0;i<120;i++){
    tick(s,dt);deep=Math.max(deep,p.crouch)
    bend=Math.max(bend,Math.abs(p.crouch-last.crouch));hand=Math.max(hand,apart(p.hand,last.hand));jump=Math.max(jump,apart(s.items.apple,last.apple))
    last={crouch:p.crouch,hand:{...p.hand},apple:{...s.items.apple}}
  }
  assert.ok(s.minds.Leo.result.ok,said(s,'Leo'));assert.ok(deep>.3)
  assert.ok(bend<.05&&jump<.05,'bend '+bend+', apple '+jump+' m in one tick')
  assert.ok(hand<.08,'guiding hand '+hand+' m in one tick')
  assert.equal(p.crouch,0)
})

test('who is lifted keeps what the hand holds, at the hand, on the way up, along and down',()=>{
  const s=createWorld(),{Leo:p,Nia:q}=s.people;s.people.You.away=true;s.minds.Leo.mood.energy=100
  Object.assign(p,{x:0,z:2,yaw:Math.PI});Object.assign(q,{x:0,z:2.67,yaw:0})
  for(const n of names)snapPose(s,n)
  command(s,'Nia',{do:'contact stance',who:'Leo',mode:'yield',tension:.45});for(let i=0;i<6;i++)tick(s,dt)
  hold(s,'Nia','right')
  const local=()=>{const b=s.items.apple,x=b.x-q.x,z=b.z-q.z,c=Math.cos(q.yaw),d=Math.sin(q.yaw);return {x:x*c+z*d,y:b.y-q.y,z:z*c-x*d}}
  const start=local()
  let off=0,hands=0,last
  const run=n=>{for(let i=0;i<n;i++){tick(s,dt);off=Math.max(off,apart(local(),start))
    if(last)hands=Math.max(hands,apart(last,p.hand));last={...p.hand}}}
  command(s,'Leo',{do:'lift resident',who:'Nia'});run(120)
  assert.ok(s.minds.Leo.result.ok,said(s,'Leo'));assert.ok(q.y>.19)
  command(s,'Leo',{do:'turn',degrees:60});run(120)
  assert.equal(q.held,'apple')
  assert.ok(off<.08,'the apple was left '+off+' m behind')
  assert.ok(hands<.08,'a lifting hand jumped '+hands+' m in one tick')
})

test('a push against the body goes past the side where the other one carries something',()=>{
  for(const side of ['left','right']){
    const s=createWorld(),{Leo:p,Nia:q}=s.people;s.people.You.away=true
    Object.assign(p,{x:0,z:2,yaw:Math.PI});Object.assign(q,{x:0,z:2.67,yaw:0})
    for(const n of names)snapPose(s,n)
    command(s,'Nia',{do:'contact stance',who:'Leo',mode:'yield',tension:.45});for(let i=0;i<6;i++)tick(s,dt)
    hold(s,'Nia',side)
    command(s,'Leo',{do:'push resident',who:'Nia',part:'torso',direction:'away',strength:.5})
    play(s)
    assert.ok(s.minds.Leo.result.ok,side+': '+said(s,'Leo'))
    assert.equal(q[slot(side)],'apple')
  }
})
