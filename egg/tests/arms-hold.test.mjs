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
function raised(prepare,words=text){
  const s=createWorld(),p=s.people.Leo,m=s.minds.Leo
  s.settings={...s.settings,auto:false,voice:false}
  Object.assign(p,{x:12,z:14,yaw:0});prepare?.(s)
  const row={id:1,text:words,from:'You',sourceKind:'owner',must:true,status:'active'}
  m.tasks.push(row);m.doing={kind:'task',host:true,row:1}
  go(s,up)
  assert.ok(arms(p)>1.6,'up at first');if(words===text)assert.ok(!p.armsHeld.right.persist)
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

// ---------- An order to keep the pose until told ----------
const keepWords=[
  'Keep both arms up until I say to lower them.','Keep both your arms up until I say…','Keep both of your arms up until I tell you.',
  'Raise both arms until I say stop.','Hold your hands up high until I say so.','Put your arms up and leave them up until I say.',
  'Raise both arms and do not lower them until I say.','Raise your arms and keep them like that.','Stay with your arms up until I say otherwise.',
  'Keep your left and right arms up until I say.','Keep both hands in the air until I say.','Arms up, and keep them up!',
  'Hold your arms up until I tell you to stop.','Leo, raise both arms until told otherwise.','Raise both arms. Don’t put them down.',
  'Raise your arms and don\'t drop them.','Raise both arms and stay like that.','Hands up. Hold it!','Raise both arms and keep them there.',
  'Put both arms up and keep them raised.','Raise your arms and don\'t move your arms.','Raise both arms, walk to Nia and don\'t lower them.',
  'Until I say stop, raise both arms.','Keep your arms up, okay?','Keep them up until I say.','Raise your arms, you can lower them when I say.']
const plainWords=[
  'Raise your arms.','Hands up!','Raise your arms for a moment.','Raise your arms until you are tired.','Keep your arms up until you are tired.',
  'Keep both arms up for ten seconds.','Did I tell you to keep your arms up until I say stop?','Are you going to keep your arms up?',
  'Raise both arms, then walk around until I say stop.','Don\'t raise your arms until I say.','Raise your arms, then take the apple and don\'t drop it.',
  'Raise your arms, then go to the bench and stay there until I say.','Keep your arms up, but you can lower them whenever you want.']

// The order and the later free turn both go through the real life loop, as the reviewer played it.
async function ownRest(text){
  const s=createWorld(),p=s.people.Leo,nothing={do:'nothing',minutes:0,thought:'',feeling:'',goal:'',say:''}
  s.settings={...s.settings,auto:false,manner:'order',voice:false}
  Object.assign(p,{x:12,z:14,yaw:0});Object.assign(s.people.Nia,{x:12,z:11,yaw:Math.PI})
  let free={...nothing,do:'own steps',idea:'relax'},acted=0
  const life=createLife(s,{brain:async(kind,c)=>{
    if(c.name!=='Leo')return kind==='choose'?nothing:{mode:'pass'}
    if(kind==='hear')return {kind:'order',task:text,steps:[structuredClone(up)],finished:true,when:'now',reply:''}
    if(kind==='choose'){const r=free||nothing;free=null;return r}
    if(kind==='act'){if(free)return {steps:[],then:'finished',say:''};acted++;return {think:'',steps:acted===1?[{do:'body',poses:[{both_arms:'rest'}]}]:[],then:'finished'}}
    return {say:'',then:'finished',stay:true}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){}})
  const run=async t=>{for(let i=0;i<t*20;i++){tick(s,.05);life.step(.05);await new Promise(setImmediate)}}
  life.hear('Leo','Room',text,'Leo');await run(8)
  const first=arms(p)
  s.settings.auto=true;s.minds.Leo.initiative=true;life.resume('Leo');await run(25)
  return {s,p,life,first,acted}
}
for(const words of keepWords)test('kept until told, the own free turn cannot lower them: '+words,async()=>{
  const {p,first,acted}=await ownRest(words)
  assert.ok(first>1.6,'up at first '+first);assert.ok(acted>0,'the own turn was played');assert.ok(arms(p)>1.6,'palms at the end '+arms(p))
})
for(const words of plainWords)test('no order to keep them: '+words,()=>{
  const s=raised(null,words),p=s.people.Leo
  s.minds.Leo.doing={...own};go(s,{do:'body',poses:[{both_arms:'rest'}]});settle(s)
  assert.equal(p.armsHeld,undefined);assert.ok(low(p.hand)&&low(p.left))
})
test('a plain raise played through the life loop is still lowered by the own choice',async()=>{
  const {p,first,acted}=await ownRest('Raise both arms.')
  assert.ok(first>1.6&&acted>0);assert.ok(low(p.hand)&&low(p.left))
})
test('only the named arm is kept',()=>{
  for(const words of ['Raise both arms and keep your left arm up until I say.','Raise both arms, but don\'t lower your left hand.']){
    const p=raised(null,words).people.Leo
    assert.equal(p.armsHeld.left.persist,true,words);assert.equal(p.armsHeld.right.persist,false,words)
  }
})
test('host rest, a new host pose and stop end a kept pose',()=>{
  const words='Raise both arms until I say stop.'
  for(const [say,pose] of [['You can lower them.','rest'],['Arms forward.','forward']]){
    const s=raised(null,words),p=s.people.Leo,m=s.minds.Leo
    m.tasks.push({id:2,text:say,from:'You',sourceKind:'owner',must:true,status:'active'});m.doing={kind:'task',host:true,row:2}
    go(s,{do:'body',poses:[{both_arms:pose}]});settle(s)
    if(pose==='rest')assert.equal(p.armsHeld,undefined)
    else{assert.equal(p.armsHeld.right.name,pose);assert.equal(p.armsHeld.right.persist,false)}
  }
  const s=raised(null,words)
  createLife(s,{brain:async()=>({}),ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak(){}}).stop('Leo')
  settle(s);assert.equal(s.people.Leo.armsHeld,undefined)
})

// ---------- A polite request is the order, a question about the arms is not ----------
const politeWords=[
  'Can you keep your arms up until I say?','Could you hold your hands up till I tell you','Leo, can you please keep both arms up until I say stop?',
  'Would you keep your arms up?','Will you raise your arms and keep them up until I say?','Please could you leave your hands up until I tell you?',
  'Would you mind keeping your arms up until I say?','Can you not lower your arms until I say?','Raise your arms. Can you keep them up?',
  'Keep your arms up until I say, will you?','Raise your arms, could you hold them there until I say?']
const armQuestions=[
  'Are your arms up?','Raise your arms. Are you keeping them up until I say?','Raise your arms. How long can you keep your arms up?',
  'Raise your arms. Can you tell me if you keep your arms up until I say?','Raise your arms. Would you keep your arms up if I asked?',
  'Raise your arms. Do you keep your arms up until I say?','Can you raise your arms?','Could you keep your arms up for ten seconds?',
  'Can you keep your arms up until you are tired?']
for(const words of politeWords)test('a polite request to keep them counts: '+words,()=>{
  const s=raised(null,words),p=s.people.Leo
  s.minds.Leo.doing={...own};go(s,{do:'body',poses:[{both_arms:'rest'}]});settle(s)
  assert.ok(p.armsHeld?.right?.persist&&p.armsHeld?.left?.persist);assert.ok(arms(p)>1.6)
})
for(const words of armQuestions)test('no order to keep them, asked: '+words,()=>{
  const p=raised(null,words).people.Leo
  assert.equal(p.armsHeld.right.persist,false);assert.equal(p.armsHeld.left.persist,false)
})

// ---------- Only the host, or the resident's own choice, ends the host's pose ----------
const brief={wave:[{op:'wave',target:'right'}],salute:[{op:'salute',target:'right'}],clap:[{op:'emote',target:'clap'}],'high five':[{op:'greet',to:'Nia',kind:'high five',seconds:2}]}
const others={viewer:{kind:'task',host:true,sourceKind:'stream',sourceName:'Sam',data:{must:true}},
  'the other resident':{kind:'task',sourceKind:'resident',sourceName:'Nia'},'the other resident, older save':{kind:'task',data:{from:'Nia'}}}
function steps(s,ops){const p=s.people.Leo;enqueue(s,'Leo',structuredClone(ops));for(let i=0;i<3600&&(p.action||p.queue.length);i++)tick(s,1/60)}
for(const [who,doing] of Object.entries(others))test('what '+who+' asks for only borrows the arms of an ordinary host pose',()=>{
  for(const [name,ops] of Object.entries(brief)){
    const s=raised(),p=s.people.Leo;s.minds.Leo.doing=structuredClone(doing)
    steps(s,ops);s.minds.Leo.doing=null;settle(s)
    assert.ok(p.armsHeld?.right&&p.armsHeld?.left,name);assert.ok(arms(p)>1.6,name+' '+arms(p))
  }
  const s=raised(),p=s.people.Leo;s.minds.Leo.doing=structuredClone(doing)
  go(s,{do:'body',relax:true,host:true,poses:[{right_arm:'wave'}]});s.minds.Leo.doing=null;settle(s)
  assert.ok(arms(p)>1.6,'a wave with relax '+arms(p))
})
test('an answer to the other resident in between leaves the host pose too',()=>{
  const s=raised(),p=s.people.Leo,m=s.minds.Leo;m.aside=true
  steps(s,brief['high five']);m.aside=false;settle(s);assert.ok(arms(p)>1.6)
})
test('a wave step of the host, also one he only asked for, still ends it as before',()=>{
  for(const doing of [host,{kind:'task',sourceKind:'unknown',data:{from:'You'}}]){
    const s=raised(),p=s.people.Leo;s.minds.Leo.doing=structuredClone(doing)
    steps(s,brief.wave);settle(s);assert.equal(p.armsHeld?.right,undefined);assert.ok(low(p.hand)&&high(p.left))
  }
})
