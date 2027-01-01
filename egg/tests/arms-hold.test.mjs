import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue} from '../web/engine.js'
import {compile} from '../web/agent.js'
import {god} from '../web/god.js'
import {createLife} from '../web/life.js'

// The owner approved it on 2027-01-01, with the resident's own choice as one way to end it. act.py RULES: "When your host asked for it, the arms stay in the last pose until your host says otherwise, also while you walk or sit."
const arms=p=>Math.min(p.hand.y,p.left.y)-p.y

// The host's sentence goes through life.hear, the steps of the answer through the real compile, queue and engine.
async function play(text,steps){
  const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false}
  Object.assign(s.people.Leo,{x:12,z:14,yaw:0})
  const left=steps.map(step=>({...step})),seen={},p=s.people.Leo,from={x:p.x,z:p.z}
  const life=createLife(s,{brain:async(kind,c)=>{
    if(c.name!=='Leo')return {mode:'pass'}
    if(kind==='hear')return {kind:'order',task:text,steps:left.splice(0,1),finished:false,when:'now',reply:''}
    if(kind==='act'){const next=left.splice(0,1);return {steps:next,then:next.length?'keep going':'finished',say:''}}
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){}})
  life.hear('Leo','Room',text,'Leo')
  let raised=false
  for(let i=0,quiet=0;i<6000&&quiet<60;i++){
    tick(s,.05);life.step(.05);await new Promise(setImmediate)
    raised||=arms(p)>1.6
    const op=p.action?.op
    if(raised&&['walk','sit'].includes(op))seen[op]=Math.min(seen[op]??Infinity,arms(p))
    quiet=raised&&!left.length&&!s.minds.Leo.doing?quiet+1:0
  }
  return {raised,seen,walked:Math.hypot(p.x-from.x,p.z-from.z),pose:p.pose,end:arms(p),text}
}
const up={do:'body',poses:[{both_arms:'up',tenths:10}]},walk={do:'walk',forward:2,right:0},sit={do:'sit'}

for(const text of ['Leo, keep both arms up until I say to lower them, then walk and sit down.','Leo, raise both arms, then walk and sit down.'])
  test('ordered arms stay up through the walk step and the sit step: '+text,async t=>{
    const r=await play(text,[up,walk,sit]);t.diagnostic(JSON.stringify(r))
    assert.ok(r.raised,'the arms went up')
    assert.ok(r.seen.walk!=null&&r.seen.sit!=null,'both steps were played')
    assert.ok(r.seen.walk>1.2,'lowest palm while walking '+r.seen.walk)
    assert.ok(r.seen.sit>1.2,'lowest palm while sitting '+r.seen.sit)
    assert.ok(r.end>1.2,'palms at the end '+r.end)
  })

// ---------- What ends the pose of an order that did not say keep ----------
const text='Raise both arms.'
function raised(prepare){
  const s=createWorld(),p=s.people.Leo,m=s.minds.Leo
  s.settings={...s.settings,auto:false,voice:false}
  Object.assign(p,{x:12,z:14,yaw:0});prepare?.(s)
  const row={id:1,text,from:'You',sourceKind:'owner',must:true,status:'active'}
  m.tasks.push(row);m.doing={kind:'task',host:true,row:1}
  go(s,up)
  assert.ok(arms(p)>1.6,'up at first');assert.ok(!p.armsHeld.right.persist)
  row.status='done';m.doing=null
  return s
}
function settle(s,seconds=3){for(let i=0;i<seconds*60;i++)tick(s,1/60)}
function go(s,step){
  const p=s.people.Leo;enqueue(s,'Leo',compile(s,'Leo',step).ops)
  for(let i=0;i<3600&&(p.action||p.queue.length);i++)tick(s,1/60)
  return s.minds.Leo.practice.at(-1)
}
const own={kind:'task',idea:'relax',sourceKind:'resident',sourceName:'Leo'},host={kind:'task',host:true,sourceKind:'owner'}
const high=q=>q.y>1.55,low=q=>q.y<1.15

test('walking, going, following, turning, jumping, sitting and standing leave the pose alone',()=>{
  for(const doing of [host,own,null])for(const step of [walk,{do:'go',to:'Nia'},{do:'follow',who:'Nia',seconds:3},{do:'turn',degrees:90},{do:'jump'},{do:'sit on the ground'},sit,{do:'stand'}]){
    const s=raised(),p=s.people.Leo;s.minds.Leo.doing=doing&&{...doing}
    enqueue(s,'Leo',compile(s,'Leo',step).ops)
    for(let i=0;i<3600&&(p.action||p.queue.length);i++){tick(s,1/60);assert.ok(arms(p)>1.2,step.do+' '+arms(p))}
    settle(s);assert.ok(p.armsHeld?.right&&p.armsHeld?.left,step.do);assert.ok(arms(p)>1.2,step.do)
  }
})

test('a new pose order of the host replaces or ends it',()=>{
  const s=raised(),p=s.people.Leo;s.minds.Leo.doing={...host}
  go(s,{do:'body',poses:[{both_arms:'forward'}]});settle(s)
  assert.equal(p.armsHeld.right.name,'forward');assert.ok(arms(p)<1.6&&arms(p)>1.1)
  go(s,{do:'body',poses:[{both_arms:'rest'}]});settle(s)
  assert.equal(p.armsHeld,undefined);assert.ok(low(p.hand)&&low(p.left))
})

test('the resident may lower the arms in a later free turn of its own',async()=>{
  for(const poses of [[{both_arms:'rest'}],[{both_arms:'on hip'}]]){
    const s=raised(),p=s.people.Leo,nothing={do:'nothing',minutes:0,thought:'',feeling:'',goal:'',say:''};let free={...nothing,do:'own steps',idea:'relax my arms'},acted=0
    const life=createLife(s,{brain:async(kind,c)=>{
      if(c.name!=='Leo')return kind==='choose'?nothing:{mode:'pass'}
      if(kind==='choose'){const r=free||nothing;free=null;return r}
      if(kind==='act'){acted++;return {think:'',steps:acted===1?[{do:'body',poses}]:[],then:'finished'}}
      return {say:'',then:'finished',stay:true}
    },ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak(){}})
    s.settings.auto=true;settle(s,2);assert.ok(arms(p)>1.6,'up until the own choice')
    s.minds.Leo.initiative=true;life.resume('Leo')
    for(let t=0;t<25;t+=.05){tick(s,.05);life.step(.05);await new Promise(setImmediate)}
    assert.ok(acted>0,'the own turn was played')
    assert.equal(p.armsHeld,undefined);assert.ok(low(p.hand)&&low(p.left),JSON.stringify([p.hand.y,p.left.y]))
  }
})

test('an own different pose is really taken, one arm at a time, and a wave or the same pose changes nothing',()=>{
  let s=raised(),p=s.people.Leo;s.minds.Leo.doing={...own}
  enqueue(s,'Leo',compile(s,'Leo',{do:'body',poses:[{right_arm:'forward',tenths:10}]}).ops)
  let forward=false
  for(let i=0;i<600&&(p.action||p.queue.length);i++){tick(s,1/60);forward||=Math.abs(p.hand.y-1.35)<.15&&high(p.left)}
  settle(s);assert.ok(forward,'the chosen pose was taken')
  assert.equal(p.armsHeld.right,undefined);assert.ok(low(p.hand));assert.ok(high(p.left),'the other arm stays')
  for(const pose of [{right_arm:'wave'},{both_arms:'up'},{head:'nod'}]){
    s=raised();p=s.people.Leo;s.minds.Leo.doing={...own};go(s,{do:'body',poses:[pose]});settle(s);assert.ok(arms(p)>1.6,JSON.stringify(pose))
  }
})

test('a viewer or the other resident cannot end it with a pose of theirs',()=>{
  for(const doing of [{kind:'task',sourceKind:'stream'},{kind:'task',sourceKind:'resident',sourceName:'Nia'},{kind:'task',data:{from:'Nia'}}]){
    const s=raised();s.minds.Leo.doing=doing;go(s,{do:'body',poses:[{both_arms:'rest'}]});settle(s);assert.ok(arms(s.people.Leo)>1.6)
  }
})

test('take and carry end it for the arm they need, eat, a tool and catch too',()=>{
  for(const doing of [host,own]){
    let s=raised(q=>Object.assign(q.people.Leo,{x:0,z:0})),p=s.people.Leo;s.minds.Leo.doing={...doing}
    go(s,{do:'take',what:'apple'});assert.equal(p.held,'apple');settle(s)
    assert.equal(p.armsHeld?.right,undefined);assert.ok(p.hand.y<1.45,'carries low '+p.hand.y);assert.ok(high(p.left),'the free arm stays')
    go(s,walk);assert.ok(p.hand.y<1.45&&high(p.left),'also while carrying')
    for(const [item,step,side] of [['apple',{do:'eat',what:'apple'},'right'],['pen',{do:'draw',where:'board'},'right']]){
      s=raised(q=>god(q,{}).give('Leo',item));p=s.people.Leo;s.minds.Leo.doing={...doing}
      enqueue(s,'Leo',item==='pen'?[{op:'draw',target:'board',points:[[.4,.4],[.4,.6]],amount:0,color:'#111111'}]:compile(s,'Leo',step).ops)
      for(let i=0;i<3600&&(p.action||p.queue.length);i++)tick(s,1/60)
      settle(s);assert.equal(p.armsHeld?.[side],undefined,item)
    }
    s=raised();p=s.people.Leo;s.minds.Leo.doing={...doing}
    enqueue(s,'Leo',[{op:'catch',target:'apple',amount:2}]);settle(s,4);assert.equal(p.armsHeld?.right,undefined,'catch')
  }
})

test('lying down and sleep end it, and it does not come back afterwards',()=>{
  for(const ops of [s=>compile(s,'Leo',{do:'lie down'}).ops,()=>[{op:'sitdown'},{op:'lie'},{op:'nap',amount:300}]]){
    const s=raised(),p=s.people.Leo;s.minds.Leo.doing={...own}
    enqueue(s,'Leo',ops(s));settle(s,20);assert.ok(p.recline||p.asleep,'lies');assert.equal(p.armsHeld,undefined)
    p.queue=[];p.action=null;go(s,{do:'stand'});settle(s);assert.ok(low(p.hand)&&low(p.left))
  }
})

test('a stop of the host ends it',()=>{
  const s=raised(),p=s.people.Leo
  const life=createLife(s,{brain:async()=>({}),ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak(){}})
  life.stop('Leo');settle(s);assert.equal(p.armsHeld,undefined);assert.ok(low(p.hand)&&low(p.left))
})
