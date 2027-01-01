// A short spoken sentence is decided at once from the words and the body. The mind is a stand-in, the world,
// the line of orders and the body are real.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createWorld,tick,housing} from '../web/engine.js'
import {createLife,named} from '../web/life.js'
import {god} from '../web/god.js'
import {addResident} from '../web/cast.js'
import {createPlaces} from '../web/turnplaces.js'
import {createQuick} from '../web/quickturn.js'
import {whereIs} from '../web/open.js'
import {spawnThing} from '../web/kits.js'
import {compile} from '../web/agent.js'
import {holdArms,stepArms,dropArms} from '../web/heldarms.js'

test('a long straight order sees and verifies a boundary beyond six metres',()=>{
  const s=createWorld(),p=s.people.Nia
  Object.assign(p,{x:21,z:16,y:0,yaw:Math.PI/2})
  for(const n of ['Leo','You'])s.people[n].away=true
  s.open=true
  s.stageControls={people:{Nia:{keep:{x:p.x,z:p.z,radius:8}}}}
  const q=createQuick(s)
  assert.equal(q.facts('Nia',[{text:'Walk 10 metres forward.',at:0}]).ahead.m,8)
  assert.equal(q.facts('Nia',[{text:'Walk 5 metres forward.',at:0}]).ahead.m,6)
  assert.equal(q.hindered('Nia',{side:'forward',metres:10}),true)
  assert.equal(q.hindered('Nia',{side:'forward',metres:7}),false)
})

const flush=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve))}
const walk=(forward,right=0)=>({do:'walk',forward,right}),body=(...poses)=>({do:'body',poses})
const act=(steps,when='now')=>({way:'do',kind:'order',finished:true,reply:'',steps,when})
const words=(way,reply,fields={})=>({way,kind:way==='cannot'?'cannot':'talk',finished:true,reply,...(way==='cannot'?{reason:reply,side:'forward',metres:2}:{}),...(way==='talk'?{wants:'words'}:{}),...fields})

// answers: one for every short question, in order. A mind needs `after` seconds.
function room(answers=[],{after=1,other,slots=2,more=[],late=false}={}){
  const s=createWorld(),asked=[],open=[];let wall=0
  for(const n of more)addResident(s,n,{},housing(s))
  s.rng=3;s.settings.manner='order'
  for(const m of Object.values(s.minds))m.initiative=false
  Object.assign(s.people.Nia,{x:0,z:1,yaw:0});Object.assign(s.people.Leo,{x:-1.5,z:2})
  const model={provider:'local',isolated:true,slots,ready:true,sees:true,generation:1,room:48000}
  const life=createLife(s,{model:()=>model,ready:()=>!s.paused,demo:()=>false,engaged:()=>false,monotonic:()=>wall,random:()=>.41,changed(){},eyes:()=>'data:image/jpeg;base64,AA==',
    cancelBrain(n){if(late)return;for(const q of open.filter(q=>q.name===n)){open.splice(open.indexOf(q),1);q.fail(Error('The worker cancelled the question.'))}},
    brain:(kind,c)=>new Promise((done,fail)=>{
      const q={kind,name:c.name,at:wall,c:structuredClone(c),done,fail}
      q.value=kind==='quick'?answers.shift():other?.(kind,c)
      if(typeof q.value==='function')q.value=q.value(c)
      asked.push(q);open.push(q)
    })})
  const host=god(s,life)
  const run=async(seconds,until)=>{
    for(let i=0;i<seconds*20;i++){
      wall+=.05;tick(s,.05);life.step(.05)
      for(const q of open.filter(q=>q.value&&wall-q.at>=after)){open.splice(open.indexOf(q),1);q.value.error?q.fail(Error(q.value.error)):q.done(structuredClone(q.value))}
      await flush()
      if(until?.())return true
    }
    return false
  }
  const say=(text,extra={},channel='Room',to='Nia')=>host.chat(channel,text,to,true,false,{spoken:true,...extra})
  return {s,p:s.people.Nia,m:s.minds.Nia,life,host,asked,open,run,say,quick:()=>asked.filter(q=>q.kind==='quick'),full:()=>asked.filter(q=>q.kind==='hear'&&q.name==='Nia')}
}
const up=p=>p.armsHeld?.right?.name==='up'&&p.armsHeld?.left?.name==='up'

test('a short spoken sentence gets the short question, without picture and memories, and the body moves',async()=>{
  const r=room([act([walk(1)])])
  const z=r.p.z,x=r.p.x
  r.say('Move forward.')
  assert.ok(await r.run(4,()=>Math.hypot(r.p.x-x,r.p.z-z)>.05),'moves')
  const c=r.quick()[0].c
  assert.equal(r.full().length,0)
  for(const k of ['image','story','book','available','history'])assert.equal(c[k],undefined,k)
  assert.equal(c.must,true);assert.equal(c.quick.heard[0].text,'Move forward.')
  assert.match(c.quick.body,/^Standing\. Both arms hang at rest\. Hands empty\. Not moving\.$/)
  assert.ok(JSON.stringify(c).length<6000,'small: '+JSON.stringify(c).length)
  await r.run(6)
  assert.ok(Math.abs(Math.hypot(r.p.x-x,r.p.z-z)-1)<.12,'about one metre')
  assert.equal(r.m.orders.length,0)
})
test('typed orders, long sentences and sleepers keep the full question',async()=>{
  for(const start of [r=>r.host.chat('Room','Move forward.','Nia',true,false,{}),r=>r.say('Please walk over to the big board and then look around there and tell me what you see now.'),r=>{r.p.asleep=true;r.say('Move forward.')}]){
    const r=room();start(r);await r.run(3)
    assert.equal(r.quick().length,0);assert.equal(r.full().length,1)
  }
})
test('forward, back, left and right are told as the body really walks them',async()=>{
  const turns=[[0,0,-1],[Math.PI/2,1,0],[Math.PI,0,1]]
  for(const [yaw,dx,dz] of turns){
    const r=room([act([walk(.5)])]);r.p.yaw=yaw
    const from={x:r.p.x,z:r.p.z}
    r.say('Move forward.');await r.run(6)
    assert.ok((r.p.x-from.x)*dx+(r.p.z-from.z)*dz>.4,'yaw '+yaw)
  }
  // The table stands to the right of somebody who looks at the board from the middle of the room.
  const r=room();Object.assign(r.p,{x:1.4,z:1.05,yaw:0});Object.assign(r.s.people.Leo,{x:-4,z:3})
  const f=createQuick(r.s).facts('Nia',[])
  assert.equal(f.right.by,'table');assert.ok(f.right.m<1.5);assert.notEqual(f.left.by,'table')
})
test('hands up, then hands down: the second question knows what the first one did',async()=>{
  const r=room([act([body({both_arms:'up'})]),act([body({both_arms:'rest'})])])
  r.say('Put your hands up.');assert.ok(await r.run(5,()=>up(r.p)));await r.run(5)
  r.say('Put your hands down.');await r.run(1.5)
  const q=r.quick()[1].c.quick
  assert.match(q.body,/Both arms are held up, for \d+ s now/)
  assert.equal(q.just[0].said,'Put your hands up.');assert.match(q.just[0].did,/both arms up/);assert.ok(q.just[0].result&&!/still running/.test(q.just[0].result))
  await r.run(5);assert.ok(!up(r.p))
})
test('already so: true closes the order, false goes to the full question',async()=>{
  const r=room([words('already','I am standing.',{so:{posture:'standing'}})]);r.say('Stand up.');await r.run(3)
  assert.equal(r.full().length,0);assert.equal(r.m.tasks.find(q=>q.text==='Stand up.')?.status??'done','done')
  assert.ok(r.s.chat.some(q=>q.from==='Nia'&&q.text.includes('standing')))
  const w=room([words('already','I sit already.')]);w.say('Sit down.');await w.run(3)
  assert.equal(w.full().length,1);assert.ok(!w.s.chat.some(q=>q.text.includes('I sit already')))
})
test('cannot: the reason is spoken and written at the order',async()=>{
  const r=room([words('cannot','The table is right in front of me.')]);Object.assign(r.p,{x:3.45,z:2,yaw:0});r.say('Take two steps forward.');await r.run(3)
  const row=[...r.m.tasks,...r.s.chat].map(q=>JSON.stringify(q)).join()
  assert.ok(row.includes('The table is right in front of me.'));assert.ok(!r.m.tasks.some(q=>q.status==='done'))
})
test('a step that the world refuses is never called done',async()=>{
  const r=room([act([walk(3)])]);Object.assign(r.p,{x:0,z:-3,yaw:0})
  r.say('Move forward.');await r.run(12)
  assert.notEqual(r.m.tasks.find(q=>q.text==='Move forward.')?.status,'done')
  assert.ok(r.asked.some(q=>q.kind==='act'),'the full mind hears what blocked the way')
})
test('think longer: the full question gets his exact words',async()=>{
  const r=room([{way:'think'}]);const text='Go to the red thing over there.'
  r.say(text);await r.run(3)
  assert.equal(r.full().length,1);assert.equal(r.full()[0].c.text,text);assert.equal(r.quick().length,1)
})
test('half a sentence waits for the rest and is heard as one, and alone it goes on after four seconds',async()=>{
  const r=room([{way:'wait'},act([body({left_arm:'to head'})])])
  r.say('Put your left hand on the');await r.run(2.2);r.say('your head.');await r.run(2.5)
  assert.deepEqual(r.quick()[1].c.quick.heard.map(q=>[q.text,q.half]),[['Put your left hand on the',true],['your head.',false]])
  assert.equal(r.full().length,0);assert.equal(r.m.orders.length,0)
  const w=room([{way:'wait'}]);w.say('Put your left hand on the');await w.run(4)
  assert.equal(w.full().length,0);await w.run(2);assert.equal(w.full()[0]?.c.text,'Put your left hand on the')
})
test('a correction takes the place of the running walk, an addition follows it',async()=>{
  const r=room([act([walk(1)]),act([walk(-.5)])]);r.say('Move forward.');await r.run(1.4)
  r.say('No, back.');await r.run(1.2)
  assert.match(r.quick()[1].c.quick.running,/^walk 1\.0 m forward, moved/)
  await r.run(6);assert.ok(!r.m.tasks.some(q=>['active','waiting','paused'].includes(q.status)),'the old walk does not come back')
  const w=room([act([walk(1)]),act([body({both_arms:'up'})],'after')]);const z=w.p.z
  w.say('Move forward.');await w.run(1.4);w.say('And then put your hands up.');await w.run(8)
  assert.ok(up(w.p));assert.ok(z-w.p.z>.85,'walked to the end first')
})
test('an addition to something endless happens in between, and then that goes on',async()=>{
  const r=room([act([{do:'follow',who:'Leo',seconds:0}]),act([body({both_arms:'up'})],'after')])
  r.say('Follow Leo.');await r.run(3);r.say('Put your hands up.');assert.ok(await r.run(4,()=>up(r.p)))
  await r.run(4);assert.equal(r.m.tasks.find(q=>q.text==='Follow Leo.')?.status,'active')
})
test('larger work waits while he speaks and goes on when he is silent',async()=>{
  const r=room([act([body({both_arms:'up'})])],{other:kind=>kind==='hear'&&{kind:'order',task:'rounds',steps:[{do:'circle',around:'table',times:20}],finished:true,when:'now',reply:''}})
  r.host.chat('Room','Walk around the table twenty times.','Nia',true,false,{});await r.run(4)
  const big=()=>r.m.tasks.find(q=>q.instruction?.startsWith('Walk around'))?.status
  assert.equal(big(),'active');r.say('Put your hands up.');await r.run(12)
  assert.equal(big(),'paused');assert.ok(up(r.p),'arms stay up')
  await r.run(20);assert.equal(big(),'active')
})
test('sentences that come while the mind is busy are heard together, none is lost',async()=>{
  const r=room([act([walk(.5)]),act([body({both_arms:'up'})],'after')],{after:2})
  r.say('Move forward.');await r.run(.5);r.say('Put your hands up.');await r.run(.5);r.say('And look at me.');await r.run(3)
  assert.deepEqual(r.quick()[1].c.quick.heard.map(q=>q.text),['Put your hands up.','And look at me.'])
  await r.run(6);assert.equal(r.m.orders.length,0);assert.ok(up(r.p))
})
test('while he talks nobody starts a thought of their own at the one he talks to, and one place stays free',async()=>{
  const r=room([act([body({both_arms:'up'})])])
  for(const m of Object.values(r.s.minds))m.initiative=true
  r.say('Put your hands up.');await r.run(18)
  assert.equal(r.asked.filter(q=>q.name==='Nia'&&q.kind!=='quick').length,0)
  await r.run(40);assert.ok(r.asked.some(q=>q.name==='Nia'&&q.kind!=='quick'),'free life comes back')
  let free=1;const held=[],places=createPlaces({size:()=>2,now:()=>0,spare:()=>free})
  const enter=(n,rank)=>{const t=places.enter({n,rank,alive:()=>true});t.ready.then(()=>held.push(n),()=>{});return t}
  enter('Leo',2);enter('Mira',2);places.pump();await flush();assert.deepEqual(held,['Leo'])
  enter('Nia',0);places.pump();await flush();assert.deepEqual(held,['Leo','Nia'])
  const p=createPlaces({size:()=>2,now:()=>0,spare:()=>free}),got=[];free=Infinity
  for(const [n,rank] of [['Leo',2],['Nia',0]])p.enter({n,rank,alive:()=>true}).ready.then(()=>got.push(n),()=>{})
  p.pump();await flush();assert.deepEqual(got,['Nia'],'between two sentences nobody else starts')
  free=0;p.pump();await flush();assert.deepEqual(got,['Nia','Leo'])
})
test('the body starts with the first sentence while the mind still thinks about the next one',async()=>{
  const r=room([act([walk(1)]),act([body({both_arms:'up'})],'after')],{after:1.5}),z=r.p.z
  r.say('Move forward.');await r.run(1);r.say('Put your hands up.')
  assert.ok(await r.run(1.2,()=>z-r.p.z>.1));assert.equal(r.quick().length,2);assert.ok(r.open.length)
  await r.run(6);assert.ok(up(r.p));assert.ok(z-r.p.z>.85)
})
test('his next word does not wait behind a walk that something blocks',async()=>{
  // From the live run: she stood against him, the game asked her again and again, and "Put your hands up" waited a minute.
  const r=room([act([walk(4)]),act([body({both_arms:'up'})],'after')],{other:(kind,c)=>kind==='act'&&c.name==='Nia'?{steps:[walk(1)],then:'keep going',say:''}:undefined})
  Object.assign(r.s.people.You,{x:0,y:0,z:-.2,away:false})
  r.say('Move forward.')
  assert.ok(await r.run(12,()=>r.m.practice.some(q=>!q.ok)),'blocked')
  r.say('Put your hands up.')
  assert.ok(await r.run(6,()=>up(r.p)),'the arms go up')
  const row=r.m.tasks.find(q=>/Move forward/.test(q.instruction||q.text))
  assert.equal(row.status,'failed');assert.match(row.result,/Blocked/)
  await r.run(6);assert.equal(r.m.tasks.filter(q=>q.quick&&['active','waiting','paused'].includes(q.status)).length,0)
})
test('a walk that goes well is not cut by an addition',async()=>{
  const r=room([act([walk(2)]),act([body({both_arms:'up'})],'after')]),z=r.p.z
  r.say('Move forward.');await r.run(2);r.say('Put your hands up.');await r.run(9)
  assert.ok(z-r.p.z>1.85);assert.ok(up(r.p));assert.ok(r.m.tasks.filter(q=>q.quick).every(q=>q.status==='done'))
})
test('Stop acts before any mind, also on a running short order',async()=>{
  const r=room([act([walk(3)])]);r.say('Move forward.');assert.ok(await r.run(4,()=>r.p.action))
  r.say('Stop.');await r.run(.1);const at={x:r.p.x,z:r.p.z}
  await r.run(3);assert.ok(Math.hypot(r.p.x-at.x,r.p.z-at.z)<.05);assert.equal(r.quick().length,1)
})
test('a private sentence stays private, also in the next question of the room',async()=>{
  const r=room([act([body({right_arm:'up'})]),act([body({right_arm:'rest'})])])
  r.say('Raise your right hand.',{},'Nia');await r.run(4)
  assert.equal(r.quick()[0].c.private,true)
  r.say('Put it down.');await r.run(3)
  assert.ok(!JSON.stringify(r.quick()[1].c).includes('Raise your right hand'))
})
test('an answer that cannot be read is asked once more in the full question',async()=>{
  const r=room([{error:'Invalid model decision.'}]);r.say('Move forward.');await r.run(6)
  assert.equal(r.quick().length,1);assert.equal(r.full()[0]?.c.text,'Move forward.')
})
test('a sentence not heard clearly says so to the mind',async()=>{
  const r=room([words('ask','Which hand?')]);r.say('Lift your leaft hand.',{unsure:true});await r.run(3)
  assert.equal(r.quick()[0].c.quick.heard[0].unsure,true);assert.equal(r.m.orders.length,0)
})
test('ten residents: the facts stay small and no list of command words decides',async()=>{
  const r=room([act([walk(1)])],{more:['Mira','Tom','Ida','Ben','Zoe','Max','Eva','Jon']})
  r.say('Move forward.');await r.run(.5)
  const q=r.quick()[0].c.quick
  assert.ok(q.others.length<=9);assert.ok(q.residents.length>=9);assert.ok(!q.residents.includes('You'))
  const code=readFileSync(new URL('../web/quickturn.js',import.meta.url),'utf8')
  for(const word of ['forward.','hands up','put your','move '])assert.ok(!code.toLowerCase().includes(word),word)
})

// ---------- After the review ----------
// A mind that is told what runs answers "goes on" for an addition. Not told, it can only say now.
const adds=(...steps)=>c=>act(steps,c.quick.running||c.quick.waiting?'after':'now')
const row=(r,text)=>r.m.tasks.find(q=>q.text===text)
const open=q=>!!q&&['active','waiting','paused'].includes(q.status)

test('an accepted sentence is not lost when the next one is asked in the pause between two steps',async()=>{
  let gaps=0
  for(let gap=0;gap<12;gap++){
    const r=room([act([walk(.5)]),adds(body({both_arms:'up'})),adds({do:'look',at:'Leo'})],{after:.3})
    r.say('Move forward.');await r.run(.6);r.say('And then put your hands up.');await r.run(.4)
    assert.ok(await r.run(8,()=>row(r,'And then put your hands up.')?.status==='waiting'&&!r.m.tasks.some(q=>q.status==='active')))
    await r.run(gap*.05);if(row(r,'And then put your hands up.').status==='waiting')gaps++
    r.say('Look at Leo.');await r.run(8)
    assert.match(r.quick()[2].c.quick.waiting,/both arms up/,'the mind is told, pause '+gap)
    assert.ok(up(r.p),'hands go up, pause '+gap);assert.equal(r.m.orders.length,0)
    assert.ok(!r.m.tasks.some(q=>q.status==='stopped'))
  }
  assert.ok(gaps>5,'really in the pause')
})
test('a correction in that pause drops what waited, because the mind said so',async()=>{
  const r=room([act([walk(.5)]),adds(body({both_arms:'up'})),act([walk(-.5)])],{after:.3})
  r.say('Move forward.');await r.run(.6);r.say('And then put your hands up.');await r.run(.4)
  await r.run(8,()=>row(r,'And then put your hands up.')?.status==='waiting'&&!r.m.tasks.some(q=>q.status==='active'))
  r.say('No, go back.');await r.run(8)
  assert.ok(!up(r.p));assert.equal(row(r,'And then put your hands up.').status,'stopped')
})
test('a natural spoken stop ends only the visible walk and leaves a private retry on time',async()=>{
  const privateText='Turn a little to the right.'
  const r=room([act([walk(4)]),{way:'stop',kind:'stop',reply:''}],{after:.2,
    other:kind=>kind==='hear'?{kind:'stop'}:kind==='act'?{steps:[{do:'turn',degrees:31}],then:'finished'}:null})
  r.host.chat('Nia',privateText,'Nia',true,false,'order')
  await r.run(1)
  const pending=row(r,privateText),deadline=pending.planRetryAt
  assert.ok(pending.secret&&Number.isFinite(deadline))
  r.say('Walk forward four metres.');await r.run(.8)
  r.say('That will do nicely, thank you.');await r.run(.5)
  assert.equal(r.quick().length,2)
  assert.equal(row(r,'Walk forward four metres.').status,'stopped')
  assert.equal(pending.status,'paused')
  assert.equal(pending.planRetryAt,deadline)
  const z=r.p.z;await r.run(2);assert.ok(Math.abs(z-r.p.z)<.01)
  assert.ok(await r.run(15,()=>pending.status==='done'))
  const plans=r.asked.filter(q=>q.kind==='act'&&q.name==='Nia')
  assert.equal(plans.length,1)
  assert.equal(plans[0].c.private,true)
  assert.equal(plans[0].c.task,privateText)
  assert.ok(plans[0].at>=deadline&&plans[0].at<deadline+1)
})
test('a short model stop cannot cancel a private walk or lose the new Room order',async()=>{
  const spoken='Turn a little to the right.'
  const r=room([act([walk(4)]),{way:'stop',kind:'stop',reply:''}],{after:.2,
    other:(kind,c)=>kind==='hear'?{kind:'stop'}:kind==='act'?{steps:[{do:'turn',degrees:31}],then:'finished'}:null})
  r.say('Walk to the secret spot.',{},'Nia')
  await r.run(.8);r.say(spoken);await r.run(1.2)
  const context=r.quick()[1].c.quick
  assert.ok(context.busy&&!context.fixed)
  assert.ok(!JSON.stringify(context).includes('secret spot'))
  assert.equal(row(r,'Walk to the secret spot.').status,'active')
  assert.deepEqual(r.full().map(q=>q.c.text),[spoken,spoken])
  assert.ok(Number.isFinite(row(r,spoken).planRetryAt))
  assert.ok(await r.run(22,()=>row(r,spoken).status==='done'))
  assert.equal(row(r,'Walk to the secret spot.').status,'done')
  assert.equal(r.asked.filter(q=>q.kind==='act'&&q.name==='Nia').length,1)
})
test('a private walk is not ended by a sentence in the room, and the room question does not name it',async()=>{
  const r=room([act([walk(4)]),act([body({both_arms:'up'})])]),z=r.p.z
  r.say('Walk to the secret spot.',{},'Nia');await r.run(1.6);r.say('Put your hands up.');await r.run(8)
  const c=JSON.stringify(r.quick()[1].c);assert.ok(!c.includes('secret spot')&&!c.includes('walk 4'));assert.match(r.quick()[1].c.quick.body,/Now walking/)
  assert.ok(z-r.p.z>3.9,'walked to the end '+(z-r.p.z));assert.ok(up(r.p))
})
test('an addition while something endless is paused happens first and is not kept waiting',async()=>{
  const r=room([act([{do:'follow',who:'Leo',seconds:0}]),adds(body({both_arms:'up'})),adds(body({both_arms:'rest'}))],{after:.4})
  r.say('Follow Leo.');await r.run(3);r.say('Put your hands up.')
  assert.ok(await r.run(6,()=>row(r,'Put your hands up.')?.status==='done'));r.say('Put them down.');await r.run(8)
  assert.ok(!up(r.p));assert.equal(row(r,'Follow Leo.').status,'active')
  const w=room([act([walk(1)]),adds({do:'follow',who:'Leo',seconds:0}),adds(body({both_arms:'up'}))],{after:.3})
  w.say('Move forward.');await w.run(.6);w.say('Then follow Leo.');await w.run(.5);w.say('Put your hands up.');await w.run(10)
  assert.ok(up(w.p),'not behind the endless one');assert.equal(row(w,'Then follow Leo.').status,'active')
})
test('a correction heard together with the first sentence is not turned round by the game',async()=>{
  const other=(k,c)=>k==='act'&&/did not sit down/.test(JSON.stringify(c))&&{steps:[{do:'sit'}],then:'finished',finished:true}
  for(const [second,step] of [['No, put your hands up.',body({both_arms:'up'})],['No, come here.',{do:'go',to:'You'}]]){
    const r=room([act([walk(.3)]),{...act([step]),counts:'only the last sentence'}],{after:1.5,other})
    r.say('Move forward.');await r.run(.4);r.say('Sit down.');await r.run(.4);r.say(second);await r.run(25)
    assert.equal(r.quick()[1].c.quick.several,true)
    assert.ok(!r.p.seated,second);assert.equal(r.asked.filter(q=>q.kind==='act').length,0,'no false note')
    assert.equal(row(r,'Sit down. '+second).status,'done')
  }
  // One spoken text can hold both sentences too.
  const w=room([{...act([body({both_arms:'up'})]),counts:'only the last sentence'}],{other});w.say('Sit down. No, put your hands up.');await w.run(15)
  assert.equal(w.quick()[0].c.quick.several,true);assert.ok(up(w.p)&&!w.p.seated);assert.equal(w.asked.filter(q=>q.kind==='act').length,0)
})
test('of two wanted sentences none may be left out',async()=>{
  const r=room([{...act([body({both_arms:'up'})]),counts:'every sentence'}]);r.say('Sit down. And put your hands up.');await r.run(12)
  const note=r.asked.find(q=>q.kind==='act');assert.ok(note);assert.match(JSON.stringify(note.c),/did not sit down.*took that back/)
  const one=room([act([walk(.5)])]);one.say('Move forward.');await one.run(1);assert.equal(one.quick()[0].c.quick.several,false)
})
test('talk is no hidden no: a movement goes to the full turn, asked twice, then shown as failed',async()=>{
  const other=k=>k==='hear'&&{kind:'talk',reply:'I would rather stay here.',steps:[],finished:true,when:'now',task:''}
  for(const [text,wants] of [['Sit down.','words'],['Move forward.','a movement'],['Move forward.',undefined]]){
    const r=room([words('talk','I would rather stay here.',{wants})],{other});r.say(text);await r.run(10)
    assert.equal(r.full().length,2,text+wants);assert.equal(row(r,text).status,'failed');assert.match(row(r,text).result,/only answered with words/)
    assert.equal(r.m.orders.length,0)
  }
  const h=room([words('talk','Hello!')]);h.say('Hello Nia.');await h.run(5)
  assert.equal(h.full().length,0);assert.equal(h.s.chat.at(-1).text,'Hello!');assert.equal(row(h,'Hello Nia.').status,'done')
})
test('already is compared with the body, for arms and for walks',async()=>{
  for(const [text,so] of [['Put your hands up.',{both_arms:'up'}],['Put your hands up.',undefined],['Move forward.',undefined],['Move forward.',{posture:'standing'}],['Sit on the ground.',{posture:'on the ground'}],['Come to the table.',{at:'table'}],['Take the cube.',{holding:'cube'}]]){
    const r=room([words('already','It is so.',so?{so}:{})]);r.say(text);await r.run(5)
    assert.equal(r.full().length,1,text);assert.notEqual(row(r,text)?.status,'done');assert.ok(!r.s.chat.some(q=>q.text.includes('It is so')))
  }
  const r=room([act([body({both_arms:'up'})]),words('already','They are up.',{so:{both_arms:'up'}})])
  r.say('Put your hands up.');await r.run(8);r.say('Hands in the air.');await r.run(3)
  assert.equal(r.full().length,0);assert.equal(row(r,'Hands in the air.').status,'done')
  const w=room([words('already','They hang.',{so:{both_arms:'rest'}})]);w.say('Put your hands down.');await w.run(3);assert.equal(w.full().length,0)
})
test('cannot is compared with the measured free way',async()=>{
  const r=room([words('cannot','The table is in front of me.',{metres:1})]);r.say('Move forward.');await r.run(5)
  assert.ok(r.quick()[0].c.quick.ahead.m>1.2);assert.equal(r.full().length,1);assert.ok(!r.s.chat.some(q=>q.text.includes('in front of me')))
  const w=room([words('cannot','That is too far.',{metres:12})]);Object.assign(w.p,{x:0,z:-2,yaw:0});w.say('Walk twelve metres forward.');await w.run(3)
  assert.equal(w.full().length,0);assert.equal(row(w,'Walk twelve metres forward.').status,'failed')
})
test('a begun typed order gets its turns while he keeps talking',async()=>{
  const r=room(Array.from({length:10},(_,i)=>act([body({both_arms:i%2?'rest':'up'})])),{other:k=>k==='hear'&&{kind:'order',task:'walk and jump',steps:[walk(1),{do:'jump',times:3}],finished:true,when:'now',reply:''}})
  r.host.chat('Room','Walk to the front and jump three times.','Nia',true,false,{});await r.run(2)
  for(let i=0;i<8;i++){r.say(i%2?'Hands down.':'Hands up.');await r.run(15)}
  assert.equal(r.m.tasks.find(q=>q.instruction?.startsWith('Walk to the front')).status,'done')
})
test('a spoken conditional Stop reaches full hearing without cancelling an active walk',async()=>{
  for(const [channel,text] of [['Room','Nia, stop, when you reach the bench.'],['Nia','Nia, stop when you reach the bench.']]){
    const r=room([act([walk(4)]),{way:'stop',kind:'stop',reply:''}],{after:.2,
      other:k=>k==='hear'&&{kind:'stop',reply:''}})
    r.say('Move forward.');await r.run(.7)
    assert.equal(r.p.action?.op,'walk')
    const a=r.say(text,{},channel)
    assert.equal(a.stopped,undefined)
    await r.run(.6)
    assert.equal(r.quick().length,1)
    assert.equal(r.full()[0]?.c.text,text)
    assert.equal(row(r,'Move forward.')?.status,'active')
    assert.equal(r.p.action?.op,'walk')
  }
})
test('in Ask the mind can end its own walk, but not an order of his',async()=>{
  const free=k=>k==='hear'&&{kind:'yes',task:'walk',steps:[walk(3)],finished:true,when:'now',reply:''}
  const r=room([{way:'stop',kind:'stop',reply:''}],{other:free});r.s.settings.manner='ask'
  r.host.chat('Room','Could you walk?','Nia',true,false,{});await r.run(1.6);assert.equal(r.p.action?.op,'walk')
  r.say('That is enough now, thank you.');await r.run(1.5);const z=r.p.z;await r.run(3)
  assert.ok(Math.abs(r.p.z-z)<.05,'stands');assert.ok(!r.m.tasks.some(open));assert.ok(!r.quick()[0].c.quick.fixed)
  const w=room([act([walk(3)]),{way:'stop',kind:'stop',reply:''}]);w.say('Move forward.');await w.run(1.6)
  w.s.settings.manner='ask';w.say('Is that enough?');await w.run(1.5)
  assert.equal(w.quick()[1].c.quick.fixed,true);assert.equal(row(w,'Move forward.').status,'active')
})
test('a small thing that the body cannot take by its name is not offered, a place is found by its first forty signs',async()=>{
  const {s}=room(),part={name:'a',shape:'box',at:[5,1,5],size:[2,2,2],tilt:[0,0,0],color:'#aa2222'}
  // Two things of one name get their number behind it. The body reads forty signs.
  for(const x of [.5,-.4]){spawnThing(s,{name:'x',what:'',size:'hand',parts:[part],does:[]},{x,y:0,z:-.6});s.things.at(-1).name='Assembly with a long wooden handle 12345'}
  Object.assign(s.people.Nia,{x:0,z:1,yaw:0})
  const {small}=createQuick(s).facts('Nia',[])
  assert.ok(small.includes('cube'))
  for(const what of small)assert.ok(!compile(s,'Nia',{do:'take',what}).bad,what)
  const name='The very long wooden garden table with nine carved legs'
  s.things.push({id:'t91',name,big:true,x:1,z:2,parts:[],does:[],by:'Leo'})
  assert.equal(whereIs(s,'Nia',name.slice(0,40))?.id,'t91')
})

function queuedWord(answer,secret=false){
  const r=room([answer],{other:kind=>kind==='hear'?{kind:'order',finished:true,steps:[{do:'say',text:'Maple.'}]}:null})
  r.life.order('Nia',{text:'Wait.',steps:[{do:'wait',seconds:30}],fin:true,secret})
  r.life.order('Nia',{text:'Say the word birch aloud.',steps:[{do:'say',text:'Birch.'}],fin:true,when:'after',secret})
  return r
}
const replies=r=>r.s.chat.filter(q=>q.from==='Nia').map(q=>[q.channel,q.text])
for(const channel of ['Room','Nia'])test('a short spoken reply cannot close with a different pending word in '+channel,async()=>{
  const r=queuedWord(words('talk','Birch.'),channel==='Nia'),text='Say the word maple aloud.'
  r.say(text,{},channel)
  assert.ok(await r.run(6,()=>row(r,text)?.status==='done'))
  assert.deepEqual(replies(r),[[channel,'Maple.']])
  assert.equal(r.quick().length,1)
  assert.deepEqual(r.full().map(q=>[q.c.text,!!q.c.private]),[[text,channel==='Nia']])
  assert.equal(row(r,text).result,'said: “Maple.”')
  assert.equal(row(r,'Say the word birch aloud.').status,'waiting')
  await r.run(6)
  assert.deepEqual(replies(r),[[channel,'Maple.'],[channel,'Birch.']])
  assert.equal(row(r,'Say the word birch aloud.').result,'said: “Birch.”')
})
test('a short spoken reply can still use the requested word or answer a free question immediately',async()=>{
  for(const text of ['Say birch aloud.','Name a kind of tree.']){
    const r=queuedWord(words('talk','Birch.'))
    r.say(text)
    await r.run(3)
    assert.deepEqual(replies(r),[['Room','Birch.']])
    assert.equal(r.full().length,0)
    assert.equal(row(r,text).status,'done')
    assert.equal(row(r,'Say the word birch aloud.').status,'waiting')
  }
})
test('Stop during a short spoken reply fallback leaves no late words or false receipt',async()=>{
  const r=queuedWord(words('talk','Birch.')),text='Say maple aloud.'
  r.say(text)
  assert.ok(await r.run(3,()=>r.full().length===1))
  assert.deepEqual(replies(r),[])
  r.say('Stop.')
  await r.run(6)
  assert.deepEqual(replies(r),[])
  assert.ok(!r.m.tasks.some(q=>q.text===text&&q.status==='done'))
})

for(const [name,channel,first,last,a,b] of [
  ['public','Room','Say the word cedar aloud.','Say the word saffron aloud.','Cedar.','Saffron.'],
  ['private','Nia','Nia, please say “Étoile” aloud!','Say sable.','Étoile!','Sable.'],
  ['repeated','Room','Say pine.','Say pine.','Pine.','Pine.']
])test('queued spoken word orders keep individual replies and receipts, '+name,async()=>{
  const r=room([words('talk','Here.'),words('talk',a),words('talk',b)])
  r.say('Where are you?')
  await r.run(.05);r.say(first,{},channel)
  await r.run(.05);r.say(last,{},channel)
  await r.run(6)
  assert.deepEqual(replies(r),[['Room','Here.'],[channel,a],[channel,b]])
  const calls=r.quick().slice(1).map(q=>[q.c.channel,q.c.quick.heard.map(h=>h.text)])
  assert.deepEqual(calls,[[channel,[first]],[channel,[last]]])
  const rows=r.m.tasks.filter(q=>q.text===first||q.text===last)
  assert.equal(new Set(rows.map(q=>q.id)).size,2)
  assert.ok(rows.every(q=>q.status==='done'&&!!q.secret===(channel==='Nia')))
  assert.equal(r.m.orders.length,0)
  assert.equal(r.full().length,0)
})
test('queued spoken word corrections and added clauses still reach the mind together',async()=>{
  for(const [last,answer] of [['No, say amber instead.','Amber.'],['And then say gold.','Blue. Gold.']]){
    const r=room([words('talk','Here.'),words('talk',answer)])
    r.say('Where are you?')
    await r.run(.05);r.say('Say blue.')
    await r.run(.05);r.say(last)
    await r.run(5)
    assert.deepEqual(r.quick()[1].c.quick.heard.map(q=>q.text),['Say blue.',last])
    assert.deepEqual(replies(r),[['Room','Here.'],['Room',answer]])
    assert.equal(r.full().length,0)
    assert.equal(r.m.orders.length,0)
  }
})

test('queued spoken word turns stay in their channel and an Ask still yields to an Order',async()=>{
  for(const ask of [false,true]){
    const r=room([words('talk','Here.'),words('talk',ask?'Gold.':'Amber.'),words('talk',ask?'Amber.':'Gold.')])
    r.say('Where are you?')
    await r.run(.05);r.say('Say amber.',{manner:ask?'ask':'order'},ask?'Room':'Nia')
    await r.run(.05);r.say('Say gold.')
    await r.run(6)
    const turns=r.quick().slice(1).map(q=>[q.c.channel,q.c.must,q.c.quick.heard.map(h=>h.text)])
    const gold=['Room',true,['Say gold.']]
    assert.deepEqual(turns,ask?[gold,['Room',false,['Say amber.']]]:[['Nia',true,['Say amber.']],gold])
    if(!ask)assert.ok(!JSON.stringify(r.quick()[2].c).toLowerCase().includes('amber'))
    assert.deepEqual(replies(r).slice(1),ask?[['Room','Gold.'],['Room','Amber.']]:[['Nia','Amber.'],['Room','Gold.']])
    assert.equal(r.m.orders.length,0)
    assert.equal(r.full().length,0)
  }
})
test('Stop cancels both queued spoken word orders before any late reply',async()=>{
  const r=room([words('talk','Here.'),words('talk','Blue.'),words('talk','Gold.')])
  r.say('Where are you?')
  await r.run(.05);r.say('Say blue.')
  await r.run(.05);r.say('Say gold.')
  assert.ok(await r.run(3,()=>r.quick().length===2))
  r.say('Stop.');await r.run(6)
  assert.deepEqual(replies(r),[['Room','Here.']])
  assert.equal(r.m.orders.length,0)
  assert.ok(!r.m.tasks.some(q=>q.text.startsWith('Say ')&&q.status==='done'))
})

// An actual solo choice and walk, with a slow answer to the next sentence.
async function deskWalk(answers=[act([walk(1)])],after=2.6,late=false){
  const r=room(answers,{after,late,other:(k,c)=>k==='choose'&&c.name==='Leo'?{do:named.computer,posture:'stand'}:
    k==='hear'?{kind:'order',finished:true,steps:[walk(1)]}:null})
  const p=r.s.people.Leo,m=r.s.minds.Leo
  Object.assign(p,{x:0,z:1,yaw:0});Object.assign(r.p,{x:-2,z:3})
  r.s.settings.auto=true;m.initiative=true
  assert.ok(await r.run(10,()=>p.action?.op==='station'&&p.walk>.3))
  m.initiative=false
  assert.equal(p.action.target,'computer')
  return {r,p,m}
}

for(const spoken of [true,false])for(const channel of ['Room','Leo'])
  test('solo walk yields to a pending '+(spoken?'spoken':'typed')+' order in '+channel,async()=>{
    // Five seconds is enough to reach the desk and block the new step.
    const delay=spoken&&channel==='Room'?5:2.6
    const {r,p,m}=await deskWalk(undefined,delay)
    const {x,z,yaw}=p,t=p.action.t
    if(spoken)r.say('Move forward.',{},channel,'Leo')
    else r.host.chat(channel,'Move forward.','Leo',true,false,'order')
    await r.run(delay-.6)
    const hearing=r.open.find(q=>q.name==='Leo')
    assert.equal(hearing.kind,spoken?'quick':'hear')
    assert.equal(hearing.c.private,channel!=='Room')
    assert.deepEqual([p.x,p.z,p.yaw,p.action?.t],[x,z,yaw,t])
    assert.equal(p.walk,0)
    await r.run(3)
    assert.ok(Math.hypot(p.x-x-Math.sin(yaw),p.z-z+Math.cos(yaw))<.01)
    assert.equal(r.asked.some(q=>q.kind==='act'),false,'no repair turn needed')
    const done=m.tasks.filter(q=>q.must)
    assert.equal(done.length,1)
    assert.equal(done[0].status,'done')
    assert.equal(!!done[0].secret,channel!=='Room')
    assert.ok(m.tasks.some(q=>q.status==='paused'&&q.state?.kind==='computer'))
  })

test('solo walk retains its exact destination through clarification and resumes without a new choice',async()=>{
  const {r,p,m}=await deskWalk([words('ask','Which way?')])
  const old=p.action,work=m.doing,{x,z}=p
  r.say('Go to the...', {unsure:true},'Room','Leo')
  await r.run(2)
  assert.equal(r.quick()[0].c.quick.heard[0].unsure,true)
  assert.deepEqual([p.x,p.z],[x,z])
  await r.run(1.5)
  assert.ok(Math.hypot(p.x-x,p.z-z)>.4)
  assert.equal(p.action,old);assert.equal(m.doing,work)
  assert.equal(m.orders.length,0)
})

test('solo walk is unaffected by an Ask, an order to somebody else or a viewer request',async()=>{
  for(const kind of ['ask','other','viewer']){
    const {r,p}=await deskWalk()
    const {x,z}=p
    if(kind==='viewer')r.life.hear('Leo','Room','Move forward.',undefined,undefined,{user:'Guest',mode:'order',text:'Move forward.'})
    else r.say('Move forward.',{manner:kind==='ask'?'ask':'order'},'Room',kind==='ask'?'Leo':'Nia')
    await r.run(1)
    assert.ok(Math.hypot(p.x-x,p.z-z)>1,kind)
  }
})

test('a private host walk keeps moving while a public addition is considered',async()=>{
  const r=room([act([walk(3)]),act([body({both_arms:'up'})],'after')],{after:1.2})
  r.say('Walk forward three metres.',{},'Nia')
  assert.ok(await r.run(4,()=>r.p.walk>.3))
  const first=r.p.action,z=r.p.z
  r.say('Then raise your hands.')
  await r.run(.7)
  assert.equal(r.p.action,first);assert.ok(z-r.p.z>.7)
  await r.run(5)
  assert.ok(up(r.p))
  assert.deepEqual(r.m.tasks.filter(q=>q.must).map(q=>q.status),['done','done'])
})

test('solo walk stays still across a broken sentence and a full hearing',async()=>{
  const {r,p,m}=await deskWalk([{way:'wait'},{way:'think'}])
  const {x,z}=p
  r.say('Move',{},'Room','Leo')
  await r.run(3.5)
  assert.equal(m.orders[0].half,true)
  r.say('forward.',{},'Room','Leo')
  await r.run(4)
  assert.equal(r.open.find(q=>q.name==='Leo')?.kind,'hear')
  assert.deepEqual([p.x,p.z],[x,z])
  await r.run(4)
  assert.equal(m.orders.length,0)
  assert.equal(m.tasks.filter(q=>q.must&&q.status==='done').length,1)
  assert.ok(Math.abs(Math.hypot(p.x-x,p.z-z)-1)<.01)
})

test('solo walk resumes when a pending order is withdrawn or explicitly deferred',async()=>{
  for(const drop of [true,false]){
    const {r,p,m}=await deskWalk([act([body({both_arms:'up'})],'after')])
    const original=p.action,{x,z}=p
    r.say('After that put your hands up.',{},'Room','Leo')
    await r.run(1)
    assert.deepEqual([p.x,p.z],[x,z])
    if(drop)r.life.task('Leo','drop',m.orders[0].id)
    await r.run(2.5)
    assert.equal(p.action,original)
    assert.ok(Math.hypot(p.x-x,p.z-z)>.5)
    assert.equal(m.orders.length,0)
    assert.equal(m.tasks.filter(q=>q.must&&q.status==='waiting').length,drop?0:1)
  }
})

test('solo walk never restarts after Stop or takes over a newer manual movement',async()=>{
  for(const stop of [true,false]){
    const {r,p,m}=await deskWalk()
    const {x,z}=p
    r.say('Move forward.',{},'Leo','Leo')
    await r.run(.5)
    if(stop)assert.equal(r.say('Stop.',{},'Room','Leo').did,'stopped')
    else r.life.act('Leo',[walk(-1)])
    await r.run(stop?4:.8)
    if(stop){
      assert.deepEqual([p.x,p.z,p.action,p.queue.length,m.orders.length],[x,z,null,0,0])
      assert.ok(m.tasks.some(q=>q.must&&q.secret&&q.status==='stopped'))
    }else{
      assert.equal(p.action?.op,'walk')
      assert.ok((p.x-x)*Math.sin(p.yaw)-(p.z-z)*Math.cos(p.yaw)<-.5)
    }
  }
})

// The worker advances physics before life.step. The first frame after a
// handoff must already respect surviving orders, even at the highest speed.
test('solo walk stays put before the next life step across a hearing handoff',async()=>{
  for(const mode of ['paused intake','pause','model','edit','next']){
    const {r,p,m}=await deskWalk([words('ask','How far?'),act([walk(1)])],.5)
    const pose=()=>[p.x,p.z,p.yaw,p.action?.t],start=pose()
    if(mode==='paused intake')r.s.paused=true
    r.say(mode==='next'?'Excuse me?':'Move forward.',{},'Room','Leo')
    if(mode==='pause')r.life.pause()
    if(mode==='model')r.life.modelLost()
    if(mode==='edit')r.life.task('Leo','edit',m.orders[0].id,'Step forward.')
    if(mode==='next'){
      r.say('Move forward.',{},'Leo','Leo')
      assert.ok(await r.run(1,()=>m.orders.length===1))
    }
    r.s.paused=false
    r.s.settings.speed=10
    tick(r.s,.05)
    assert.deepEqual(pose(),start,mode)
  }
})

for(const mode of ['drop','edit','clear'])test('a late quick answer cannot apply after a batch '+mode,async()=>{
  const {r,p,m}=await deskWalk([act([walk(-1)]),act([walk(1)])],1,true)
  const {x,z,yaw}=p
  r.s.paused=true
  r.say('Step forward.',{},'Room','Leo')
  r.say('Actually step backward.',{},'Room','Leo')
  r.s.paused=false
  await r.run(.4)
  assert.equal(r.quick()[0].c.quick.heard.length,2)
  const tail=m.orders[1]
  if(mode==='clear')r.life.task('Leo','clear')
  else r.life.task('Leo',mode,tail.id,mode==='edit'?'Move forward one metre.':tail.given)
  await r.run(.85) // The old answer has arrived, the fresh one is pending.
  assert.deepEqual([p.x,p.z],[x,z])
  assert.equal(m.tasks.length,0)
  const expected=mode==='edit'?['Step forward.','Move forward one metre.']:['Step forward.']
  assert.deepEqual(r.quick()[1].c.quick.heard.map(q=>q.text),expected)
  await r.run(3)
  assert.ok(Math.hypot(p.x-x-Math.sin(yaw),p.z-z+Math.cos(yaw))<.01)
  assert.deepEqual(m.tasks.filter(q=>q.must).map(q=>[q.text,q.status]),[[expected.join(' '),'done']])
  assert.equal(m.orders.length,0)
})

test('A fresh explicit Stop after a condition cancels the active walk at intake',async()=>{
  for(const [channel,tail] of [['Room','Stop!'],['Nia','Actually stop now.'],['Room','Nia, stop now!']]){
    const r=room([act([walk(4)])],{after:.2})
    r.say('Move forward.');await r.run(.7)
    assert.equal(r.p.action?.op,'walk')
    const result=r.say('Nia, stop, when Leo claps. '+tail,{},channel)
    assert.equal(result.did,'stopped')
    assert.deepEqual(result.who,['Nia'])
    assert.notEqual(r.p.action?.op,'walk')
    await r.run(.5)
    assert.equal(row(r,'Move forward.')?.status,'stopped')
    assert.equal(r.quick().length,1)
    assert.equal(r.full().length,0)
  }
})
test('an arm on its way up is told as rising, and as held up only once it is there',()=>{
  const s=createWorld(),p=s.people.Nia,q=createQuick(s),told=()=>q.facts('Nia',[]).body
  const goal={rightShoulder:170,leftShoulder:170}
  p.joints={};holdArms(s,p,['right','left'],goal,{right:'up',left:'up'})
  stepArms(s,'Nia',p,.1)
  assert.match(told(),/Both arms are rising, asked up, now at hip height\./);assert.doesNotMatch(told(),/held/)
  for(let i=0;i<300;i++)stepArms(s,'Nia',p,1/60)
  assert.match(told(),/Both arms are held up, for \d+ s now/)
  // One arm is there already, the other one is not.
  p.joints.leftShoulder=p.armsHeld.left.now.leftShoulder=60
  assert.match(told(),/Left arm is rising, asked up, now [^.]+\. Right arm is held up, for \d+ s now\./)
})
test('already so counts an arm only when it has settled where it was asked to be',()=>{
  const s=createWorld(),p=s.people.Nia,q=createQuick(s),run=n=>{for(let i=0;i<n;i++)stepArms(s,'Nia',p,1/60)}
  p.joints={};holdArms(s,p,['right','left'],{rightShoulder:170,leftShoulder:170},{right:'up',left:'up'})
  run(6);assert.equal(q.isSo('Nia',{both_arms:'up'}),false,'rising')
  run(300);assert.equal(q.isSo('Nia',{both_arms:'up'}),true,'up')
  p.joints.leftShoulder=p.armsHeld.left.now.leftShoulder=60
  assert.equal(q.isSo('Nia',{both_arms:'up'}),false,'one still rises');assert.equal(q.isSo('Nia',{right_arm:'up'}),true)
  run(300);dropArms(p);run(6)
  assert.equal(q.isSo('Nia',{both_arms:'rest'}),false,'still sinking');assert.equal(q.isSo('Nia',{both_arms:'up'}),false)
  run(300);assert.equal(q.isSo('Nia',{both_arms:'rest'}),true,'down')
})
