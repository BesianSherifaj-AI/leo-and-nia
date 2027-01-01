import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,halt,upgrade} from '../web/engine.js'
import {compile,whereText,pose} from '../web/agent.js'
import {openStep} from '../web/open.js'
import {createLife} from '../web/life.js'
import {armUse,armsText,dropArms,holdArms,stepArms,byHost,keptOrder} from '../web/heldarms.js'
import {fittedScene} from './fitted-scene.mjs'

const palmsUp=p=>p.hand.y>p.y+1.75&&p.left.y>p.y+1.75
const palmGap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const palms=p=>[p.hand,p.left].map(q=>({...q}))

// Assert neither palm moves farther than the allowed distance in one tick.
function noPalmJump(before,p){
  assert.ok(palmGap(before[0],p.hand)<=.15&&palmGap(before[1],p.left)<=.15,JSON.stringify({before,hand:p.hand,left:p.left,action:p.action?.op}))
}

// Enqueue a compiled action and advance it until the action queue is empty.
function run(s,who,step,seconds=30){
  const p=s.people[who]
  enqueue(s,who,compile(s,who,step).ops)
  for(let i=0;i<seconds*60&&(p.action||p.queue.length);i++)tick(s,1/60)
  return p
}

const keep='Keep both hands up until I say to lower them.'
// Retain the pose only because the order explicitly asks for it.
function held(s,who='Leo'){
  const mind=s.minds[who],doing=mind.doing
  mind.doing={kind:'task',host:true,data:{text:keep}}
  try{return run(s,who,{do:'body',poses:[{right_arm:'up',left_arm:'up'}]})}
  finally{mind.doing=doing}
}

test('held arms stay up, round trip through upgrade, and survive locomotion',()=>{
  let s=createWorld(),p=held(s)
  for(let i=0;i<300*60;i++)tick(s,1/60)
  assert.ok(palmsUp(p))
  s=JSON.parse(JSON.stringify(s))
  upgrade(s)
  p=s.people.Leo
  for(let i=0;i<120;i++)tick(s,1/60)
  assert.ok(palmsUp(p))
  for(const step of [{do:'walk',forward:2},{do:'go',to:'table'},{do:'turn',degrees:90},{do:'jump'}]){
    let min=Infinity
    const before={x:p.x,z:p.z}
    enqueue(s,'Leo',compile(s,'Leo',step).ops)
    for(let i=0;i<2400&&(p.action||p.queue.length);i++){
      const prior=palms(p)
      tick(s,1/60)
      noPalmJump(prior,p)
      min=Math.min(min,p.hand.y,p.left.y)
      assert.ok(palmsUp(p))
    }
    assert.ok(min>p.y+1.75)
    if(step.do==='walk')assert.ok(Math.hypot(p.x-before.x,p.z-before.z)>1.7)
  }
})

test('a completed order still owns its pose and its words stay off the scene wire',()=>{
  for(const end of ['done','removed','replaced','work']){
    const s=createWorld(),p=s.people.Leo,m=s.minds.Leo
    const text='Raise both arms for the private rehearsal.'
    const row={id:17,text,from:'You',status:'active'}
    m.tasks.push(row);m.doing={kind:'task',host:true,row:row.id}
    run(s,'Leo',{do:'body',poses:[{both_arms:'up'}]})
    assert.ok(palmsUp(p))
    assert.equal(keptOrder(p),text)
    assert.doesNotMatch(JSON.stringify(fittedScene({Leo:p})),/private rehearsal|armsHeld|keptOrder/)
    if(end==='done'){row.status='done';m.doing=null}
    if(end==='removed')m.tasks=[]
    if(end==='replaced')row.text='Make music.'
    if(end==='work')enqueue(s,'Leo',[{op:'go',to:'table'}])
    for(let i=0;i<180;i++)tick(s,1/60)
    if(end==='done'||end==='work'){
      assert.equal(keptOrder(p),text)
      assert.ok(palmsUp(p))
      continue
    }
    assert.equal(keptOrder(p),undefined,end)
    assert.equal(p.armsHeld,undefined,end)
    assert.ok(p.hand.y<1.1&&p.left.y<1.1,end)
  }
})

test('halt keeps held arms and rest lowers one side only',()=>{
  const s=createWorld(),p=held(s)
  enqueue(s,'Leo',compile(s,'Leo',{do:'walk',forward:2}).ops)
  tick(s,.2)
  halt(s,'Leo')
  for(let i=0;i<120;i++){
    const prior=palms(p)
    tick(s,1/60)
    noPalmJump(prior,p)
  }
  assert.ok(p.armsHeld)
  assert.ok(p.hand.y>p.y+1.75)
  s.minds.Leo.doing={kind:'task',host:true}
  enqueue(s,'Leo',compile(s,'Leo',{do:'body',poses:[{right_arm:'rest'}]}).ops)
  for(let i=0;i<300;i++){
    const prior=palms(p)
    tick(s,1/60)
    noPalmJump(prior,p)
  }
  assert.ok(p.hand.y<p.y+1.65)
  assert.ok(p.left.y>p.y+1.75)
})

test('left rest is independent and held arms survive sitting and standing for both residents',t=>{
  const s=createWorld(),p=held(s)
  s.minds.Leo.doing={kind:'task',host:true}
  run(s,'Leo',{do:'body',poses:[{left_arm:'rest'}]})
  s.minds.Leo.doing=null
  for(let i=0;i<300;i++)tick(s,1/60)
  assert.ok(p.hand.y>p.y+1.75)
  assert.ok(p.left.y<p.y+1.65)
  const minima={}
  for(const who of ['Leo','Nia']){
    const q=s.people[who]
    held(s,who)
    let min=Infinity
    for(const step of [{do:'sit'},{do:'stand'}]){
      enqueue(s,who,compile(s,who,step).ops)
      for(let i=0;i<1200&&(q.action||q.queue.length);i++){
        tick(s,1/60)
        min=Math.min(min,q.hand.y-q.y,q.left.y-q.y)
        assert.ok(q.hand.y>q.y+1.2,who+' right palm '+(q.hand.y-q.y))
        assert.ok(q.left.y>q.y+1.2,who+' left palm '+(q.left.y-q.y))
      }
    }
    assert.ok(min>1.2,who+' minimum palm height '+min)
    minima[who]=min
  }
  t.diagnostic('Minimum palm height above resident origin: Leo '+minima.Leo.toFixed(3)+' m; Nia '+minima.Nia.toFixed(3)+' m.')
})

test('taking the apple in the host order ends the right hold and reports why',()=>{
  const s=createWorld(),p=held(s)
  s.minds.Leo.doing={kind:'task',host:true}
  enqueue(s,'Leo',compile(s,'Leo',{do:'take',what:'apple'}).ops)
  for(let i=0;i<1800&&(p.action||p.queue.length);i++)tick(s,1/60)
  assert.equal(p.held,'apple')
  assert.equal(p.armsHeld?.right,undefined)
  assert.ok(p.armsHeld?.left)
  assert.match(JSON.stringify(p.sense?.felt||s.minds.Leo.sense?.felt||[]),/right arm came down/)
  assert.ok(p.left.y>p.y+1.75)
})

test('host authority uses the active task and its row, not any old task',()=>{
  const s=createWorld(),p=s.people.Leo
  s.minds.Leo.doing={kind:'task',host:true}
  held(s)
  s.minds.Leo.doing={kind:'task'}
  s.minds.Leo.tasks=[{id:1,from:'You',status:'done'}]
  run(s,'Leo',{do:'body',poses:[{right_arm:'rest',left_arm:'rest'}]})
  for(let i=0;i<180;i++)tick(s,1/60)
  assert.ok(palmsUp(p))
  s.minds.Leo.doing={kind:'task',host:true}
  run(s,'Leo',{do:'body',poses:[{right_arm:'rest',left_arm:'rest'}]})
  assert.equal(p.armsHeld,undefined)
  s.minds.Leo.doing={kind:'task',row:1}
  held(s)
  run(s,'Leo',{do:'body',poses:[{right_arm:'rest',left_arm:'rest'}]})
  assert.equal(p.armsHeld,undefined)
})

test('taking the apple by own choice only borrows the host hold',()=>{
  const s=createWorld(),p=held(s)
  s.minds.Leo.doing={kind:'task'}
  enqueue(s,'Leo',compile(s,'Leo',{do:'take',what:'apple'}).ops)
  for(let i=0;i<1800&&(p.action||p.queue.length);i++)tick(s,1/60)
  assert.ok(p.armsHeld?.right)
  assert.equal(p.armsHeld.right.wait,true)
  run(s,'Leo',{do:'drop',what:'apple'})
  s.minds.Leo.doing=null
  for(let i=0;i<180;i++)tick(s,1/60)
  assert.ok(p.hand.y>p.y+1.75,'back up in free time')
})

test('a free accept borrows the host hold without ending it',()=>{
  const s=createWorld(),p=held(s)
  s.minds.Leo.doing=null
  enqueue(s,'Leo',[{op:'accept',target:'Nia'}])
  for(let i=0;i<600&&(p.action||p.queue.length);i++)tick(s,1/60)
  assert.ok(p.armsHeld?.right)
})

test('fingers-only pose changes the hands without changing either held arm',()=>{
  const s=createWorld(),p=held(s)
  s.minds.Leo.doing={kind:'task',host:true}
  run(s,'Leo',{do:'body',poses:[{fingers:'fist'}]})
  assert.ok(p.armsHeld?.right&&p.armsHeld?.left)
  assert.ok(p.joints.rightHand>0&&p.joints.leftHand>0)
  assert.ok(palmsUp(p))
})

test('a real kick keeps both held palms high on every tick',()=>{
  const s=createWorld(),p=held(s)
  enqueue(s,'Leo',compile(s,'Leo',{do:'kick',what:'football',to:'blue goal',power:40}).ops)
  for(let i=0;i<1800&&(p.action||p.queue.length);i++){
    tick(s,1/60)
    assert.ok(p.hand.y>p.y+1.6&&p.left.y>p.y+1.6)
  }
})

test('dropping holds are omitted from text and can be replaced by a new hold',()=>{
  const s=createWorld(),p=held(s)
  dropArms(p)
  assert.equal(armsText(s,'Leo'),'')
  const goal={...p.armsHeld.right.goal}
  s.minds.Leo.doing={kind:'task',host:true}
  holdArms(s,p,['right'],goal,{right:'up'})
  assert.equal(p.armsHeld.right.drop,undefined)
  assert.equal(p.armsHeld.right.name,'up')
})

test('only the active doing or its own row gives host authority',()=>{
  const s=createWorld(),m=s.minds.Leo
  assert.equal(byHost(s,'Leo'),false)
  m.doing={kind:'task',under:{host:true}}
  assert.equal(byHost(s,'Leo'),false)
  m.doing={kind:'task',host:true}
  assert.equal(byHost(s,'Leo'),true)
  m.aside=true
  assert.equal(byHost(s,'Leo'),false)
  m.aside=false
  m.doing={kind:'task',data:{row:7}}
  m.tasks=[{id:7,from:'You'}]
  assert.equal(byHost(s,'Leo'),true)
})

test('relax on any host body pose ends both holds, while own relax preserves them',()=>{
  for(const poses of [[{legs:'stand'}],[{head:'straight'}],[{both_arms:'bent'}]]){
    const s=createWorld(),p=held(s)
    s.minds.Leo.doing={kind:'task',host:true}
    run(s,'Leo',{do:'body',relax:true,poses})
    for(let i=0;i<180;i++)tick(s,1/60)
    assert.equal(p.armsHeld,undefined)
    assert.ok(p.hand.y<p.y+1.1&&p.left.y<p.y+1.1)
  }
  const s=createWorld(),p=held(s)
  s.minds.Leo.doing={kind:'task'}
  run(s,'Leo',{do:'body',relax:true,poses:[{both_arms:'rest'}]})
  for(let i=0;i<180;i++)tick(s,1/60)
  assert.ok(p.armsHeld?.right&&p.armsHeld?.left)
  assert.ok(palmsUp(p))
})

test('compile and open reject body poses that name no known part',()=>{
  const s=createWorld()
  for(const poses of [undefined,[],[{right_arm:'wavey'}],[{tenths:5},{left_arm:'rest'}]]){
    const result=compile(s,'Leo',{do:'body',poses})
    assert.equal(result.bad,true,JSON.stringify(poses))
    assert.equal(result.ops.length,0)
    assert.equal(result.result,'That pose names no part of the body. Name both_arms, right_arm, left_arm, head, lean, legs or fingers.')
  }
  assert.throws(()=>openStep(s,{op:'body',frames:[{keep:['right','left','rightHand','leftHand','head','lean','legs']}]}),/That pose names no part of the body/)
})

test('a held arm lowers before each queued working step without adding a palm snap',t=>{
  const steps=[
    {do:'lie down'}, {do:'take',what:'cube'}, {do:'take',what:'apple'},
    {do:'clap'}, {do:'raise hand',hand:'left',centimetres:120}, {do:'examine',what:'apple'}
  ]
  const measure=(step,mode)=>{
    const s=createWorld(),p=s.people.Leo
    if(mode!=='free'){
      held(s)
      s.minds.Leo.doing=mode==='host'?{kind:'task',host:true}:{kind:'task'}
    }else s.minds.Leo.doing={kind:'task'}
    const beforeRows=s.minds.Leo.practice.length
    enqueue(s,'Leo',compile(s,'Leo',step).ops)
    let largest=0
    for(let i=0;i<3600&&(p.action||p.queue.length);i++){
      const prior=palms(p),busy=!!(p.action||p.queue.length)
      tick(s,1/60)
      if(busy)largest=Math.max(largest,palmGap(prior[0],p.hand),palmGap(prior[1],p.left))
    }
    return {largest,rows:s.minds.Leo.practice.slice(beforeRows),p}
  }
  const misses=[]
  for(const step of steps){
    const free=measure(step,'free')
    for(const mode of ['own','host']){
      const heldResult=measure(step,mode)
      const label=step.do+' '+(step.what||step.hand||'')+' '+mode
      t.diagnostic(label+': free '+free.largest.toFixed(3)+' m, held '+heldResult.largest.toFixed(3)+' m')
      if(heldResult.largest>free.largest+.06)misses.push(label+' palm step '+heldResult.largest.toFixed(3)+' vs '+free.largest.toFixed(3))
      if(heldResult.rows.map(r=>r.ok).join(',')!==free.rows.map(r=>r.ok).join(','))misses.push(label+' result differs')
    }
  }
  assert.deepEqual(misses,[])
})

test('borrowed arms stay free through spaced own drawing and rise after doing ends',()=>{
  const s=createWorld(),p=held(s)
  s.minds.Leo.doing={kind:'draw'}
  run(s,'Leo',{do:'take',what:'pen'})
  const stroke={op:'draw',target:'board',points:[[.4,.4],[.4,.6]],amount:0,color:'#111111'}
  let crossed=0,wasHigh=p.left.y>p.y+1.6
  const track=()=>{
    const high=p.left.y>p.y+1.6
    if(high!==wasHigh)crossed++
    wasHigh=high
  }
  for(let i=0;i<6;i++){
    enqueue(s,'Leo',[{...stroke}])
    for(let j=0;j<2400&&(p.action||p.queue.length);j++){tick(s,1/60);track()}
    if(i<5)for(let j=0;j<240;j++){tick(s,1/60);track()}
  }
  assert.equal(crossed,1,'the left palm crosses down once while doing')
  s.minds.Leo.doing=null
  for(let j=0;j<300&&p.left.y<=p.y+1.6;j++){tick(s,1/60);track()}
  assert.equal(crossed,2,'the left palm crosses back up once after doing')
  assert.ok(p.left.y>p.y+1.6)
})

test('an exact height is one step of its own, also under the name of older saves',()=>{
  const s=createWorld(),step={hand:'right',centimetres:120}
  const ops=compile(s,'Leo',{do:'hold hand at exact height',...step}).ops
  assert.deepEqual(ops,compile(s,'Leo',{do:'raise hand',...step}).ops)
  assert.equal(ops.at(-1).amount,1.2)
})

test('stepArms reports only the side it writes when the other arm is working',()=>{
  const s=createWorld(),p=held(s)
  p.action={op:'take',hand:'right'}
  assert.deepEqual(stepArms(s,'Leo',p,1/60),['left'])
})

test('pointing from held arms blends smoothly and the arm returns to its hold',()=>{
  const s=createWorld(),p=held(s)
  enqueue(s,'Leo',compile(s,'Leo',{do:'point',at:'table',seconds:1}).ops)
  let min=Infinity
  for(let i=0;i<600&&(p.action||p.queue.length);i++){
    const before=palms(p)
    tick(s,1/60)
    noPalmJump(before,p)
    min=Math.min(min,p.hand.y)
  }
  assert.ok(min>p.y+1.2)
  for(let i=0;i<120;i++)tick(s,1/60)
  assert.ok(p.hand.y>p.y+1.75)
})

test('a wave from held arms is as smooth as a wave from hanging arms, and the arm goes back up',t=>{
  // The wave itself is quick. A hold may not add a jump to it.
  const fastest=hold=>{
    const s=createWorld(),p=s.people.Leo
    if(hold){s.minds.Leo.doing={kind:'task',host:true};held(s);s.minds.Leo.doing={kind:'task'}}
    enqueue(s,'Leo',compile(s,'Leo',{do:'body',poses:[{right_arm:'wave'}]}).ops)
    let most=0,after=0
    for(let i=0;i<620;i++){
      const before=palms(p),busy=!!(p.action||p.queue.length)
      tick(s,1/60)
      const gap=Math.max(palmGap(before[0],p.hand),palmGap(before[1],p.left))
      if(busy)most=Math.max(most,gap);else after=Math.max(after,gap)
    }
    return {most,after,p}
  }
  const free=fastest(false),up=fastest(true)
  t.diagnostic('Fastest palm in one tick, m: free '+free.most.toFixed(3)+' then '+free.after.toFixed(3)+', held '+up.most.toFixed(3)+' then '+up.after.toFixed(3))
  assert.ok(up.most<=free.most+.03,up.most+' against '+free.most)
  assert.ok(up.after<=.15)
  assert.ok(palmsUp(up.p))
})

test('a held-leg pose returns hips while arms remain held',()=>{
  const s=createWorld(),p=held(s)
  enqueue(s,'Leo',compile(s,'Leo',{do:'body',poses:[{legs:'lift left',tenths:2},{legs:'stand',tenths:2}]}).ops)
  for(let i=0;i<600&&(p.action||p.queue.length);i++)tick(s,1/60)
  assert.equal(p.joints.leftHip,undefined)
  assert.ok(p.armsHeld?.right&&p.armsHeld?.left)
})

test('Nia walks two metres with both held palms above her shoulders',()=>{
  const s=createWorld(),p=held(s,'Nia'),start={x:p.x,z:p.z}
  enqueue(s,'Nia',compile(s,'Nia',{do:'walk',forward:2}).ops)
  for(let i=0;i<2400&&(p.action||p.queue.length);i++){
    tick(s,1/60)
    assert.ok(p.hand.y>p.y+1.75)
    assert.ok(p.left.y>p.y+1.75)
  }
  assert.ok(Math.hypot(p.x-start.x,p.z-start.z)>1.7)
})

test('host stop releases a held walk within two seconds with a smooth drop',()=>{
  const s=createWorld(),p=s.people.Leo
  s.minds.Leo.doing={kind:'task',host:true}
  held(s)
  enqueue(s,'Leo',compile(s,'Leo',{do:'walk',forward:2}).ops)
  tick(s,.2)
  const life=createLife(s,{brain:async()=>({}),ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak(){}})
  life.stop('Leo')
  let gone=false
  for(let i=0;i<120;i++){
    const before=palms(p)
    tick(s,1/60)
    noPalmJump(before,p)
    if(!p.armsHeld)gone=true
  }
  assert.ok(gone)
  assert.ok(p.hand.y<p.y+1.65)
})

test('pose keeps unnamed groups and preserves legacy full-pose hand joints',()=>{
  const short=pose({right_arm:'up'})[0]
  assert.deepEqual(short.keep,['rightHand','left','leftHand','head','lean','legs'])
  assert.deepEqual(short.named,{right:'up'})
  assert.equal(short.joints.leftShoulder,undefined)
  assert.equal(short.joints.headYaw,undefined)
  assert.equal(short.joints.torsoPitch,undefined)
  assert.equal(short.crouch,undefined)
  const full=pose({right_arm:'up',left_arm:'rest',fingers:'fist',head:'straight',lean:'none',legs:'stand',tenths:6})[0]
  assert.deepEqual(full.joints,{
    rightShoulder:168,rightShoulderOut:8,rightElbow:4,
    rightHand:90,rightThumb:80,rightIndex:90,rightMiddle:90,rightRing:90,rightPinky:90,
    leftShoulder:5,leftShoulderOut:8,leftElbow:10,
    headYaw:0,headPitch:0,torsoPitch:0,torsoYaw:0
  })
  assert.deepEqual(full.keep,[])
  assert.equal(full.time,.6)
  assert.equal(full.crouch,0)
  assert.equal(full.jump,false)
})

test('own poses cannot create a hold, whether doing is an own task or null',()=>{
  for(const doing of [{kind:'task'},null])for(const arm of ['forward','bent','to face','behind back','up']){
    const s=createWorld(),p=s.people.Leo
    s.minds.Leo.doing=doing
    run(s,'Leo',{do:'body',poses:[{both_arms:arm}]})
    for(let i=0;i<180;i++)tick(s,1/60)
    assert.equal(p.armsHeld,undefined,arm+' with '+JSON.stringify(doing))
    assert.ok(p.hand.y<p.y+1.1&&p.left.y<p.y+1.1,arm+' came back down')
  }
})

test('where text reports held arms and omits them when empty',()=>{
  const s=createWorld()
  assert.doesNotMatch(whereText(s,'Leo'),/arms are/)
  held(s)
  assert.match(whereText(s,'Leo'),/arms are up and stay so, for \d+ s now/)
})

test('his own example through the entry of host orders: hands up, forward, still up in free time, hands down',async()=>{
  const s=createWorld(),p=s.people.Leo,told=[]
  const answers={
    [keep]:[{do:'body',poses:[{both_arms:'up'}]}],
    'move forward':[{do:'walk',forward:1.5,right:0}],
    'put your hands down':[{do:'body',poses:[{both_arms:'rest'}]}]
  }
  const nothing={do:'nothing',minutes:0,thought:'',feeling:'',goal:'',say:''}
  let free=null
  const brain=async(kind,c)=>{
    if(c.name==='Leo'||kind==='hear')told.push(c.where||'')
    if(kind==='hear')return {kind:'order',reply:'',task:c.text,when:'now',steps:answers[c.text],finished:true,remember:''}
    if(kind==='choose'&&free){const r=free;free=null;return r}
    if(kind==='act')return {think:'',steps:[{do:'body',poses:[{both_arms:'rest'}]}],then:'finished'}
    return kind==='choose'?nothing:{say:'',then:'finished',stay:true}
  }
  const life=createLife(s,{brain,ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak(){}})
  const run=async(seconds,each)=>{for(let t=0;t<seconds;t+=.05){tick(s,.05);life.step();await null;each?.()}}
  const say=text=>life.hear('Leo','Room',text,'Leo')
  say(keep)
  await run(5)
  assert.ok(palmsUp(p),'up after his first sentence')
  const from={x:p.x,z:p.z}
  let low=Infinity
  say('move forward')
  await run(8,()=>{low=Math.min(low,p.hand.y-p.y,p.left.y-p.y)})
  assert.ok(Math.hypot(p.x-from.x,p.z-from.z)>1.2,'he walked')
  assert.ok(low>1.75,'lowest palm on the way '+low)
  assert.ok(told.some(t=>/arms are up and stay so.*host asked/.test(t)),'the mind is told: '+told.at(-1))
  // In free time his word still stands, also against an own choice to lower them.
  s.minds.Leo.initiative=true;free={...nothing,do:'own steps',idea:'relax my arms'};life.resume('Leo')
  await run(20)
  assert.ok(free===null,'the free choice was asked')
  assert.equal(s.minds.Leo.practice.filter(r=>r.op==='body').length,2,'he tried to lower them himself')
  assert.ok(palmsUp(p),'still up in free time')
  say('put your hands down')
  await run(6)
  assert.equal(p.armsHeld,undefined)
  assert.ok(p.hand.y<p.y+1.1&&p.left.y<p.y+1.1,'down '+(p.hand.y-p.y))
})

test('a pose stays by itself, relax lets it sink, and a forgotten relax never freezes a wave',()=>{
  const s=createWorld(),p=s.people.Nia
  run(s,'Nia',{do:'body',relax:true,poses:[{both_arms:'up'}]})
  assert.equal(p.armsHeld,undefined,'relax true sinks back')
  run(s,'Nia',{do:'body',poses:[{right_arm:'wave'}]})
  assert.equal(p.armsHeld,undefined,'a wave is over when it is over')
  s.minds.Nia.doing={kind:'task',host:true,data:{text:keep}}
  run(s,'Nia',{do:'body',poses:[{both_arms:'up'}]})
  assert.ok(palmsUp(p),'both arms from one field')
  run(s,'Nia',{do:'body',poses:[{both_arms:'up',left_arm:'rest'}]})
  assert.ok(p.armsHeld.right&&!p.armsHeld.left,'a named arm goes before both_arms')
})

// Word for word what the real model answered to the form of e6c6821 while the arms were up (review of 30 December).
const emptyAnswers={
  'Put your hands down.':[{do:'body',poses:[{tenths:10}]}],
  'Put your left hand down.':[{do:'body',poses:[{tenths:5},{left_arm:'rest'}]}],
  'Relax your arms.':[{do:'body',poses:[{tenths:8},{tenths:8},{tenths:8},{tenths:8},{tenths:8},{tenths:8}],relax:true}]
}
for(const [sentence,steps] of Object.entries(emptyAnswers))test('an answer that names no part never counts as done: '+sentence,async()=>{
  const s=createWorld(),p=held(s),asked=[]
  const left=sentence.includes('left')
  let early=false
  const brain=async(kind,c)=>{
    if(c.name!=='Leo'&&kind!=='hear')return kind==='choose'?{do:'nothing',minutes:0,thought:'',feeling:'',goal:'',say:''}:{say:'',then:'finished',stay:true}
    if(kind==='hear')return {kind:'order',reply:'',task:c.text,when:'now',steps,finished:true,remember:''}
    if(kind==='act'){asked.push(JSON.stringify(c));return {think:'',steps:[{do:'body',poses:[left?{left_arm:'rest'}:{both_arms:'rest'}]}],then:'finished'}}
    return kind==='choose'?{do:'nothing',minutes:0,thought:'',feeling:'',goal:'',say:''}:{say:'',then:'finished',stay:true}
  }
  const life=createLife(s,{brain,ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak(){}})
  life.hear('Leo','Room',sentence,'Leo')
  const status=()=>s.minds.Leo.tasks.find(r=>r.text===sentence)?.status
  for(let t=0;t<15;t+=.05){
    tick(s,.05);life.step();await null
    if(status()==='done'&&!asked.length)early=true
  }
  assert.equal(early,false,'done although nothing moved')
  assert.ok(asked.length,'the mind was asked again')
  assert.match(asked[0],/names no part of the body/,'and was told why')
  assert.equal(status(),'done')
  assert.ok(p.left.y<p.y+1.1,'the left arm is down')
  assert.equal(p.hand.y>p.y+1.75,left,'the right arm')
})

test('relax beside the pose that is already held keeps the arms up',()=>{
  // Real answer to "Crouch down a little." with the arms up.
  const s=createWorld(),p=held(s)
  s.minds.Leo.doing={kind:'task',host:true}
  run(s,'Leo',{do:'body',relax:true,poses:[{both_arms:'up',head:'down',legs:'crouch',tenths:10}]})
  for(let i=0;i<180;i++)tick(s,1/60)
  assert.ok(palmsUp(p))
})

test('a typed order that needs no model is the word of the host too',()=>{
  const s=createWorld(),p=held(s)
  run(s,'Leo',{do:'body',relax:true,host:true,poses:[{both_arms:'rest'}]})
  assert.equal(p.armsHeld,undefined)
  assert.ok(p.hand.y<p.y+1.1)
})

test('arms sink into the lap and to a held thing without a snap',t=>{
  for(const where of ['ground','apple']){
    const s=createWorld(),p=s.people.Leo
    s.minds.Leo.doing={kind:'task',host:true}
    run(s,'Leo',where==='ground'?{do:'sit on the ground'}:{do:'take',what:'apple'})
    held(s)
    assert.ok(p.armsHeld?.right,where)
    let most=0
    dropArms(p)
    for(let i=0;i<240;i++){
      const before=palms(p)
      tick(s,1/60)
      most=Math.max(most,palmGap(before[0],p.hand),palmGap(before[1],p.left))
    }
    t.diagnostic(where+': largest palm step '+most.toFixed(3)+' m')
    assert.equal(p.armsHeld,undefined)
    assert.ok(most<.1,where+' '+most)
  }
})

test('a step that is taken back while the arms sink lets them go up again',()=>{
  const s=createWorld(),p=held(s)
  s.minds.Leo.doing={kind:'task'}
  enqueue(s,'Leo',compile(s,'Leo',{do:'clap'}).ops)
  for(let i=0;i<30;i++)tick(s,1/60)
  assert.ok(!p.action&&p.queue.length,'the step waits for the arms')
  assert.ok(p.hand.y<p.y+1.9,'on the way down')
  halt(s,'Leo')
  for(let i=0;i<180;i++)tick(s,1/60)
  assert.ok(palmsUp(p))
})

test('on the ground both arms go up together around the thighs, and the body stays seated',t=>{
  for(const who of ['Leo','Nia']){
    const s=createWorld(),p=s.people[who]
    s.minds[who].doing={kind:'task',host:true,data:{text:keep}}
    run(s,who,{do:'sit on the ground'})
    enqueue(s,who,compile(s,who,{do:'body',poses:[{both_arms:'up'}]}).ops)
    let most=0,apart=0
    for(let i=0;i<600&&(p.action||p.queue.length);i++){
      const before=palms(p)
      tick(s,1/60)
      most=Math.max(most,palmGap(before[0],p.hand),palmGap(before[1],p.left))
      apart=Math.max(apart,Math.abs(p.hand.y-p.left.y))
      assert.ok(p.crouch>.6,'still seated')
    }
    t.diagnostic(who+': largest palm step '+most.toFixed(3)+' m, one hand above the other '+apart.toFixed(3)+' m')
    assert.ok(apart<.1,who+' '+apart)
    assert.ok(most<.3,who+' '+most)
    assert.ok(p.ground&&p.hand.y>p.y+1.2&&p.left.y>p.y+1.2)
  }
})
