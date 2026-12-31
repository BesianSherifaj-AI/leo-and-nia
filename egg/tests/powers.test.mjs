import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {createWorld,enqueue,tick,upgrade,halt,housing,move,snapPose,restingSurface} from '../web/engine.js'
import {spend,drain,refund,stepPowers,recoveryRate,applyFood,powerFacts,upgradePowers,refusal,restoreFocus} from '../web/powers.js'
import {strength} from '../web/focus.js'
import {liftFacts} from '../web/weight.js'

const room=()=>createWorld()
test('every up-front and per-second cost is exact',()=>{
  const s=room(),m=s.minds.Leo.mood
  m.energy=100;m.focus=80
  assert.equal(spend(s,'Leo','jump').cost,1);assert.equal(m.energy,99)
  assert.equal(spend(s,'Leo','highJump').cost,3);assert.equal(m.energy,96)
  assert.equal(spend(s,'Leo','flyTakeoff').cost,3);assert.equal(m.energy,93)
  assert.equal(spend(s,'Leo','teleport',{distance:20}).cost,11);assert.equal(m.energy,82)
  assert.equal(drain(s,'Leo','run',1).spent,.7);assert.ok(Math.abs(m.energy-81.3)<1e-10)
  assert.equal(drain(s,'Leo','fly',1).spent,2.2);assert.ok(Math.abs(m.energy-79.1)<1e-10)
  assert.equal(drain(s,'Leo','carry',1).spent,.4);assert.ok(Math.abs(m.energy-78.7)<1e-10)
  assert.equal(spend(s,'Leo','thought').cost,8);assert.equal(m.focus,72)
  assert.equal(spend(s,'Leo','thought',{picture:'eyes'}).cost,10);assert.equal(m.focus,62)
  assert.equal(spend(s,'Leo','search').cost,3);assert.equal(m.focus,59)
  assert.equal(spend(s,'Leo','read').cost,1);assert.equal(m.focus,58)
})

test('refusals are exact, refunds are capped, and each setting gates its own extra',()=>{
  const s=room(),m=s.minds.Leo.mood
  m.energy=0;m.focus=0
  const jump=spend(s,'Leo','jump'),thought=spend(s,'Leo','thought',{picture:'screen'})
  assert.deepEqual([jump.cost,jump.have,jump.missing,jump.seconds],[1,0,1,4])
  assert.deepEqual([thought.cost,thought.have,thought.missing,thought.seconds],[10,0,10,100])
  assert.match(refusal(jump),/1\.00.*0\.00.*1\.00.*0:04/)
  assert.equal(refund(s,'Leo',10),10);assert.equal(m.focus,10)
  assert.equal(refund(s,'Leo',140),90);assert.equal(m.focus,100)
  s.settings.powers.fly=false;assert.equal(spend(s,'Leo','flyTakeoff').disabled,true)
  s.settings.powers.teleport=false;assert.equal(spend(s,'Leo','teleport',{distance:1}).disabled,true)
  s.settings.powers.search=false;assert.equal(spend(s,'Leo','search').disabled,true)
  s.settings.freeEnergy=true;m.energy=0;assert.equal(spend(s,'Leo','jump').ok,true);assert.equal(m.energy,0)
})

test('people without resident meters keep unmetered movement extras',()=>{
  const s=room()
  assert.equal(spend(s,'You','jump').ok,true);assert.equal(spend(s,'You','jump').cost,0)
  assert.equal(drain(s,'You','run',3).ratio,1)
})

test('energy recovery rates match posture and food multipliers',()=>{
  const s=room(),p=s.people.Leo
  assert.equal(recoveryRate(s,'Leo'),.25)
  p.seated='bench';assert.equal(recoveryRate(s,'Leo'),.375)
  p.seated=null;p.recline=true;assert.equal(recoveryRate(s,'Leo'),.625)
  p.recline=false;p.asleep=true;assert.equal(recoveryRate(s,'Leo'),1)
  p.asleep=false
  applyFood(s,'Leo','apple');assert.equal(recoveryRate(s,'Leo'),.325)
  applyFood(s,'Leo','banana');assert.equal(recoveryRate(s,'Leo'),.425)
  p.seated='bench';assert.ok(Math.abs(recoveryRate(s,'Leo')-.6375)<1e-12)
  const tea=room();applyFood(tea,'Leo','tea');assert.ok(Math.abs(recoveryRate(tea,'Leo','focus')-.14)<1e-12)
  tea.people.Leo.asleep=true;assert.ok(Math.abs(recoveryRate(tea,'Leo','focus')-.42)<1e-12)
  tea.people.Leo.asleep=false;tea.people.Leo.x=20;tea.people.Leo.z=20;assert.ok(recoveryRate(tea,'Leo','focus')>.18)
})

test('heavy carrying drains only above half of the measured body limit',()=>{
  const s=room(),p=s.people.Leo,m=s.minds.Leo
  m.mood.energy=50;p.held='t1';s.things.push({id:'t1',name:'load',massKg:20,parts:[],does:[]});s.items.t1={x:p.x,y:1,z:p.z}
  stepPowers(s,1);assert.ok(Math.abs(m.mood.energy-49.85)<1e-9)
  p.held='t2';s.things.push({id:'t2',name:'light load',massKg:18,parts:[],does:[]});s.items.t2={x:p.x,y:1,z:p.z}
  m.mood.energy=50;stepPowers(s,1);assert.equal(m.mood.energy,50.25)
})

test('food effects renew by food, cap at three, and apply each listed food benefit',()=>{
  const s=room(),mind=s.minds.Leo,m=mind.mood
  m.energy=40
  const apple=applyFood(s,'Leo','apple');assert.equal(apple.energy,.3);assert.equal(apple.until,600)
  s.time=120;applyFood(s,'Leo','apple');assert.equal(mind.power.foods.length,1);assert.equal(mind.power.foods[0].until,720)
  assert.equal(applyFood(s,'Leo','bread').energy,.2)
  assert.equal(applyFood(s,'Leo','water').energy,.1)
  applyFood(s,'Leo','tea');assert.equal(mind.power.foods.length,3);assert.ok(!mind.power.foods.some(e=>e.key==='water'))
  assert.equal(applyFood(s,'Leo','cookie').instant,12);assert.equal(m.energy,52)
  assert.equal(applyFood(s,'Leo','chocolate').instant,12);assert.equal(m.energy,64)
  const soup=room(),hot=applyFood(soup,'Leo','t3',{parts:['water','potato'],hot:10});assert.equal(hot.energy,.25);assert.equal(hot.hot,true)
  assert.equal(applyFood(soup,'Leo','banana').energy,.4)
  for(const food of ['orange','strawberry','carrot','potato','tomato','pumpkin','corn','onion','egg','grain','seed','crumb','basil','lavender','sunflower','tulip'])assert.ok(applyFood(soup,'Leo',food),food)
  assert.ok(mind.power.foods.length<=3)
})

test('focus recovers, decays after twelve minutes, and reports measured meters',()=>{
  const s=room(),m=s.minds.Leo,p=s.people.Leo
  m.mood.focus=0;stepPowers(s,1);assert.ok(m.mood.focus>=1.1)
  m.doing={kind:'draw'};m.power.activity='draw';m.power.activityAt=0;m.mood.focus=50;s.time=721;stepPowers(s,60)
  assert.ok(m.mood.focus<60,'a sustained activity starts its measured decline after twelve minutes')
  const line=powerFacts(s,'Leo');assert.match(line,/Energy \d+ \(\+\d+\.\d\d\/s/);assert.match(line,/Focus \d+/)
  m.mood.focus=0;assert.equal(restoreFocus(s,'Leo','talk',2),2);assert.equal(m.mood.focus,2)
  assert.equal(restoreFocus(s,'Leo','unknown',2),0)
})

test('music and successful animal contact restore focus through their live actions',()=>{
  const music=room(),m=music.minds.Leo,p=music.people.Leo
  m.mood.focus=0;m.power.activity='perform';m.power.activityAt=music.time;p.action={op:'perform'}
  stepPowers(music,1);assert.ok(Math.abs(m.mood.focus-.15)<1e-12)
  const s=room(),mind=s.minds.Leo,person=s.people.Leo,animal=s.wildlife.list.find(a=>a.kind==='dog')
  person.x=animal.x;person.z=animal.z;mind.mood.focus=0;mind.power.activity='idle'
  enqueue(s,'Leo',[{op:'animal',animal:animal.name,action:'pet'}]);tick(s,1/60)
  assert.ok(mind.mood.focus>1,'a successful animal interaction restores a point')
})

test('ordinary work and attention do not change at zero energy',()=>{
  const s=room(),m=s.minds.Leo,p=s.people.Leo
  m.mood.energy=0;const before=strength(s,'Leo')
  m.mood.energy=100;assert.equal(strength(s,'Leo'),before)
  m.mood.energy=0;enqueue(s,'Leo',[{op:'turn',amount:90}]);tick(s,1)
  assert.equal(m.result.ok,true);assert.match(m.result.result,/Turned/)
  assert.ok(Math.abs(m.mood.energy-.25)<.01,'only passive recovery moves the meter')
})

test('go supports walk, legacy run, and soft run-to-walk exhaustion',()=>{
  const s=room(),p=s.people.Leo,m=s.minds.Leo
  p.x=10;p.z=12;p.y=0;p.yaw=0;m.mood.energy=0
  enqueue(s,'Leo',[{op:'go',to:{x:30,z:12},run:true}]);tick(s,1/60)
  assert.equal(p.action.run,false);assert.equal(p.action.runEnded,true)
  assert.equal(p.flying,undefined);assert.ok(p.action)
  assert.equal(m.mood.energy>0,true,'recovery continues while walking')
})

test('Step in changes the distance covered by Shift+W when Running is switched off',()=>{
  const worker=readFileSync(new URL('../web/worker.js',import.meta.url),'utf8')
  const walk=worker.slice(worker.indexOf('  function walk(dt,now){'),worker.indexOf('  function wipe(kind){'))
  const distance=(run,shift)=>{
    const s=room(),p=s.people.You
    Object.assign(p,{x:10,z:12,yaw:0,away:false})
    s.settings.powers.run=run
    const keys=new Set(shift?['KeyW','ShiftLeft']:['KeyW'])
    runInNewContext(walk+'\nwalk(.1,0)',{s,keys,heldUntil:1,pad:null,move,halt,drain})
    return Math.hypot(p.x-10,p.z-12)
  }
  assert.ok(Math.abs(distance(true,true)-.46)<1e-8)
  assert.ok(Math.abs(distance(false,true)-.21)<1e-8)
  assert.equal(distance(false,true),distance(true,false))
})

for(const n of ['Leo','You'])test(n+' can only lift a 26 kg cube with Heavy carrying on and sets it down safely after a switch',()=>{
  const setup=on=>{
    const s=room(),p=s.people[n],b=s.items.cube
    for(const q of Object.values(s.people))q.away=q!==p
    Object.assign(p,{x:0,z:2,yaw:0})
    Object.assign(b,{x:0,y:.26,z:1.46,massKg:26})
    snapPose(s,n);s.settings.powers.carry=on
    enqueue(s,n,[{op:'take',target:'cube'}])
    for(let i=0;i<240&&(p.action||p.queue.length);i++)tick(s,1/60)
    return {s,p,b}
  }
  const off=setup(false)
  assert.equal(off.p.held,null)
  assert.match(off.p.touch,/heavy carrying.*off/i)
  assert.equal(restingSurface(off.s,'cube'),'floor')
  const {s,p,b}=setup(true)
  assert.equal(p.held,'cube')
  if(n==='Leo'){
    s.minds.Leo.mood.energy=50
    for(let i=0;i<60;i++)tick(s,1/60)
    assert.ok(Math.abs(s.minds.Leo.mood.energy-49.85)<1e-8)
  }
  // A braced cube cannot jump. Start a falling frame with the grip intact.
  Object.assign(p,{y:.25,air:true,vy:-.1})
  tick(s,1/60);assert.ok(p.air)
  s.settings.powers.carry=false
  for(let i=0;i<240&&(p.held||!restingSurface(s,'cube'));i++){
    const last={...b}
    tick(s,1/60)
    if(p.air)assert.equal(p.held,'cube')
    if(!p.held)assert.ok(Math.hypot(b.x-last.x,b.y-last.y,b.z-last.z)<.05,'the cube moved continuously during set-down')
    assert.ok(b.y>=.26-1e-8,'the cube stayed above the floor')
  }
  assert.equal(p.held,null)
  assert.equal(restingSurface(s,'cube'),'floor')
})

for(const [n,item,massKg,slot] of [['Leo','cube',26,'held'],['Nia','cube',20,'held'],['You','cube',26,'held'],['Nia','apple',15,'held'],['Leo','apple',20,'heldLeft']])
test(n+' lowers a '+massKg+' kg '+item+' to the floor in '+(slot==='held'?'':'the left hand of ')+'the grip when Heavy carrying goes off',()=>{
  let s=room()
  for(const [k,q] of Object.entries(s.people))q.away=k!==n
  Object.assign(s.people[n],{x:0,z:2,yaw:0})
  s.items[item].massKg=massKg
  if(slot==='heldLeft'){s.people[n].heldLeft=item}
  else{s.people[n].held=item;if(item==='cube')s.people[n].brace='left'}
  snapPose(s,n)
  for(let i=0;i<30;i++)tick(s,1/60)
  s.settings.powers.carry=false
  const half=item==='cube'?.26:.042,high=s.items[item].y
  let steps=0,loose=0
  for(let i=0;i<300&&(s.people[n][slot]||s.people[n].crouch>.001);i++){
    // A save in the middle of the descent keeps the load in the hands.
    if(i===40)s=upgrade(JSON.parse(JSON.stringify(s)))
    const p=s.people[n],b=s.items[item],y=b.y
    tick(s,1/60)
    assert.ok(b.y<=y+1e-6&&y-b.y<.035,'the load rose or fell by '+(y-b.y)+' m in one tick')
    assert.ok(b.y>=half-1e-6)
    if(p[slot]){
      steps++
      const hands=item==='cube'?[p.hand,p.left]:[slot==='held'?p.hand:p.left]
      const grip=hands.reduce((sum,h)=>({x:sum.x+h.x/hands.length,y:sum.y+h.y/hands.length,z:sum.z+h.z/hands.length}),{x:0,y:0,z:0})
      assert.ok(Math.hypot(grip.x-b.x,grip.y-b.y,grip.z-b.z)<.005,'the hands left the load at '+b.y)
    }else{loose=Math.max(loose,b.y);if(!p.lower)assert.equal(p.crouch,0)}
  }
  assert.ok(high>.9&&steps>60)
  assert.ok(loose>0&&loose<half+.03,'the hands let go at '+loose+' m')
  assert.equal(s.people[n][slot],null)
  assert.equal(s.people[n].setDown,undefined)
  assert.equal(restingSurface(s,item),'floor')
})

test('two carriers lower a shared cube together when Heavy carrying goes off',()=>{
  const s=room(),{Leo,Nia}=s.people,b=s.items.cube
  s.people.You.away=true
  Object.assign(b,{x:0,y:.26,z:2,massKg:40})
  Object.assign(Leo,{x:0,z:2.54,yaw:0});Object.assign(Nia,{x:0,z:1.46,yaw:Math.PI})
  snapPose(s,'Leo');snapPose(s,'Nia')
  enqueue(s,'Leo',[{op:'take',target:'cube',partner:'Nia'}]);enqueue(s,'Nia',[{op:'take',target:'cube',partner:'Leo'}])
  for(let i=0;i<360&&(Leo.action||Leo.queue.length||Nia.action||Nia.queue.length);i++)tick(s,1/60)
  assert.ok(Leo.held==='cube'&&Nia.held==='cube'&&b.y>.9,Leo.touch+' '+b.y)
  s.settings.powers.carry=false
  let y=b.y,last=9
  for(let i=0;i<240&&(Leo.held||Leo.lower||Nia.lower);i++){
    tick(s,1/60)
    assert.ok(Math.abs(y-b.y)<.035);y=b.y
    assert.equal(Leo.held,Nia.held)
    if(Leo.held)last=y
  }
  assert.ok(last<.3,'released at '+last)
  assert.ok(!Leo.held&&!Nia.held&&!Leo.setDown&&!Nia.setDown&&!b.carriers)
  assert.equal(restingSurface(s,'cube'),'floor')
  assert.match(Nia.touch,/cube.*40 kg.*Heavy carrying is turned off/)
})

test('the switch names the load and the reason in a full sentence, also in the receipt of the running order',()=>{
  const carry=(mass=26)=>{
    const s=room(),p=s.people.Leo
    s.people.Nia.away=s.people.You.away=true
    Object.assign(p,{x:0,z:2,yaw:0,held:'cube',brace:'left'});s.items.cube.massKg=mass
    snapPose(s,'Leo')
    return {s,p,m:s.minds.Leo}
  }
  const {s,p,m}=carry()
  s.settings.powers.carry=false
  const facts=liftFacts(s,'Leo','cube',{both:true})
  assert.equal(facts.text,'Cannot carry cube: the load is 26 kg, and Heavy carrying is turned off in the host settings.')
  const note='Set down cube: the load is 26 kg, and Heavy carrying is turned off in the host settings.'
  tick(s,1/60)
  assert.equal(p.touch,note)
  assert.equal(p.sense.felt.at(-1).text,note)
  const walk=carry()
  enqueue(walk.s,'Leo',[{op:'go',to:{x:0,z:5}},{op:'place',target:'floor'}])
  for(let i=0;i<30;i++)tick(walk.s,1/60)
  walk.s.settings.powers.carry=false
  const results=[]
  for(let i=0;i<900&&(walk.p.action||walk.p.queue.length);i++){
    tick(walk.s,1/60)
    if(walk.m.result&&results.at(-1)!==walk.m.result)results.push(walk.m.result)
  }
  assert.deepEqual(results.map(r=>[r.op,r.ok]),[['go',true],['place',false]])
  for(const r of results)assert.ok(r.result.endsWith('. '+note),r.result)
  const lifting=carry()
  Object.assign(lifting.p,{held:null});delete lifting.p.brace
  Object.assign(lifting.s.items.cube,{x:0,y:.26,z:1.46});snapPose(lifting.s,'Leo')
  enqueue(lifting.s,'Leo',[{op:'take',target:'cube'}])
  for(let i=0;i<240&&!(lifting.p.held&&lifting.p.crouch<.5);i++)tick(lifting.s,1/60)
  lifting.s.settings.powers.carry=false
  const bend=lifting.p.crouch
  tick(lifting.s,1/60)
  assert.ok(Math.abs(lifting.p.crouch-bend)<.05)
  assert.deepEqual([lifting.m.result.ok,lifting.m.result.op],[false,'take'])
  assert.equal(lifting.m.result.result,facts.text)
  for(let i=0;i<120;i++)tick(lifting.s,1/60)
  assert.equal(restingSurface(lifting.s,'cube'),'floor')
})

test('teleport pays distance, lands on a free place, and rejects locked or unseen spots without charging',()=>{
  const s=room(),p=s.people.Leo,m=s.minds.Leo
  p.x=10;p.z=12;p.y=0;m.mood.energy=100;s.flag={x:14,y:0,z:12}
  enqueue(s,'Leo',[{op:'go',to:'flag',how:'teleport'}]);tick(s,1/60)
  assert.equal(m.result.ok,true);assert.equal(p.teleportEffect.to.x,p.x);assert.ok(p.teleportEffect.until>s.time)
  const spent=100-m.mood.energy+1/240,expected=8+.15*4;assert.ok(Math.abs(spent-expected)<.02)
  const locked=room(),q=locked.people.Leo;locked.flag={x:20,y:0,z:12};locked.locked=true;q.x=0;q.z=0
  const energy=locked.minds.Leo.mood.energy;enqueue(locked,'Leo',[{op:'go',to:'flag',how:'teleport'}]);tick(locked,1/60)
  assert.equal(locked.minds.Leo.mood.energy,energy+1/240);assert.match(locked.minds.Leo.result.result,/locked/)
  const unseen=room(),u=unseen.people.Leo;u.x=0;u.z=0;u.yaw=0
  const start=unseen.minds.Leo.mood.energy;enqueue(unseen,'Leo',[{op:'go',to:{x:0,z:12},how:'teleport'}]);tick(unseen,1/60)
  assert.match(unseen.minds.Leo.result.result,/not visible/);assert.equal(unseen.minds.Leo.mood.energy,start+1/240)
})

test('flight reaches 25 m and glides to a free landing when its energy runs out',()=>{
  const s=room(),p=s.people.Leo,m=s.minds.Leo
  p.x=10;p.z=12;p.y=0;p.yaw=0;m.mood.energy=100
  enqueue(s,'Leo',[{op:'go',to:{x:100,z:12},how:'fly',height:25}])
  for(let i=0;i<270&&!p.flying;i++)tick(s,1/60)
  assert.equal(p.flying,true)
  for(let i=0;i<240&&p.y<24.8;i++)tick(s,1/60)
  assert.ok(p.y>=24.8&&p.y<=25.1,'flight stays within the requested 25 m height')
  m.mood.energy=0
  for(let i=0;i<300&&p.flying;i++)tick(s,1/60)
  assert.equal(p.flying,false);assert.ok(p.y<.1);assert.equal(p.air,false)
  assert.equal(m.result.ok,false);assert.match(m.result.result,/Landed safely/)
})

test('older saves get focus and power defaults without losing resident work',()=>{
  const s=room();s.lines.push([0,0,0,1,'#123456',0]);s.minds.Leo.book.push({text:'also kept'})
  delete s.minds.Leo.mood.focus;delete s.minds.Leo.power;delete s.settings.powers;delete s.settings.freeEnergy
  upgrade(s)
  assert.equal(s.minds.Leo.mood.focus,80);assert.equal(s.minds.Leo.mood.energy,82)
  assert.equal(s.settings.freeEnergy,false);assert.equal(s.settings.powers.fly,true)
  assert.equal(s.lines[0][4],'#123456');assert.equal(s.minds.Leo.book[0].text,'also kept')
  s.minds.Leo.mood.energy=101;s.minds.Leo.mood.focus=-2;upgradePowers(s)
  assert.deepEqual([s.minds.Leo.mood.energy,s.minds.Leo.mood.focus],[100,0])
})

test('speed 10 and eight residents keep power bounded; cancelled teleport does not charge',()=>{
  const s=room();s.speed=10
  for(let i=0;i<6;i++){const n='R'+i;s.people[n]=housing(s).body(i*2,0,20);s.minds[n]={...housing(s).mind(),mood:{energy:100,focus:100}}}
  const m=s.minds.Leo,p=s.people.Leo;m.mood.energy=100;enqueue(s,'Leo',[{op:'go',to:{x:14,z:12},how:'teleport'}]);halt(s,'Leo')
  const before=m.mood.energy;tick(s,1)
  assert.ok(Math.abs(m.mood.energy-before)<.3);assert.ok(Object.values(s.minds).every(q=>q.mood.energy>=0&&q.mood.energy<=100&&q.mood.focus>=0&&q.mood.focus<=100))
  assert.equal(p.teleportEffect,undefined)
})
