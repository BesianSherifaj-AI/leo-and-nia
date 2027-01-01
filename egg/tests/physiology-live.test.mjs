// The resident body in the running world: what work and temperature add to needs that exist already.
// The step is called after the engine tick here. It counts a moment once, so these tests also hold
// when the engine calls it itself.
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import test from 'node:test'
import * as E from '../web/engine.js'
import {createStage} from '../web/stage.js'
import {bodyStep,freshBody} from '../web/senses.js'
import {powerFacts,spend} from '../web/powers.js'
import {physiologyOff,stepPhysiology} from '../web/world/physiology-live.js'

const json=v=>JSON.parse(JSON.stringify(v)),near=(got,want,by,text='')=>assert.ok(Math.abs(got-want)<=by,text+' '+got+' vs '+want)
// A fixed day, so that the air outside does not follow the calendar of this PC.
const winter=Date.UTC(2027,0,15,12),summer=Date.UTC(2027,6,15,12)
const day=(t,now=winter)=>t.mock.timers.enable({apis:['Date'],now})
function world(energy=20,weather='clear'){
  const s=E.createWorld();s.settings={...s.settings,auto:false};s.place={name:'',lat:45,lon:0}
  Object.assign(s.sky,{sync:false,rate:0,hour:12,weather,until:0});s.people.You.away=true
  E.upgrade(s);s.people.Nia.x=2
  for(const n of ['Leo','Nia']){s.minds[n].mood.energy=energy;s.people[n].sense=freshBody()}
  return s
}
const put=(s,n,x,z)=>{Object.assign(s.people[n],{x,z});E.snapPose(s,n)}
function run(s,seconds,each){for(let i=0;i<seconds*60;i++){each?.(s);E.tick(s,1/60);stepPhysiology(s,1/60)}return s}
const food=(s,n)=>s.people[n].sense.food,energy=(s,n)=>s.minds[n].mood.energy,own=(s,n)=>s.worldSim.physiology.people[n]
const moves=['step left','sway','clap','spin'].map(move=>({move,tenths:30}))
const dance=n=>s=>{const p=s.people[n];if(!p.action&&!p.queue.length)E.enqueue(s,n,[{op:'dance',moves}])}

test('the two food rates charged already are still those of bodyStep',()=>{
  const s=world()
  s.people.Nia.action={op:'write'};bodyStep(s,1)
  near(food(s,'Leo'),78-.006,1e-9);near(food(s,'Nia'),78-.011,1e-9)
})
test('standing, sitting and sleeping indoors cost exactly what they cost before: no double drain',t=>{
  day(t);const s=world(),from=food(s,'Leo')
  run(s,60);near(food(s,'Leo'),from-.006*60,.012);near(energy(s,'Leo'),20+.25*60,.3)
  s.people.Leo.seated='bench';s.people.Nia.recline=true;s.people.Nia.asleep=true
  const before=food(s,'Nia'),e=energy(s,'Nia')
  for(let i=0;i<20;i++){s.time+=1;bodyStep(s,1);s.bodyAt=0;stepPhysiology(s,1)}
  near(food(s,'Nia'),before-.12,1e-6);assert.equal(energy(s,'Nia'),e)
})
test('a cold yard costs more food and slows recovery, and a warm room does not',t=>{
  day(t);const s=world();put(s,'Leo',0,24);run(s,120)
  const outside=78-food(s,'Leo'),inside=78-food(s,'Nia')
  near(inside,.72,.012);assert.ok(outside>inside*1.3&&outside<inside*3,outside+' outside, '+inside+' inside')
  const gained=energy(s,'Leo')-20,room=energy(s,'Nia')-20
  assert.ok(gained>=room*.49&&gained<room*.8,gained+' outside, '+room+' inside')
})
test('a mild summer yard costs nothing extra, a hot one slows recovery and takes water',t=>{
  day(t,summer);const mild=world();mild.sky.hour=8;put(mild,'Leo',0,24);run(mild,60)
  near(food(mild,'Leo'),food(mild,'Nia'),1e-6);assert.ok(energy(mild,'Leo')>20+.25*60*.8)
  const hot=world();hot.place.lat=5;hot.sky.hour=15;put(hot,'Leo',0,24);run(hot,60)
  near(food(hot,'Leo'),food(hot,'Nia'),1e-6);assert.ok(energy(hot,'Leo')<energy(hot,'Nia')-2)
  assert.ok(own(hot,'Leo').waterDeficitL>own(hot,'Nia').waterDeficitL*1.5)
})
test('hard work costs more than rest, and whoever recovers keeps recovering',t=>{
  day(t);const s=run(world(),120,dance('Leo'))
  const work=78-food(s,'Leo'),rest=78-food(s,'Nia')
  assert.ok(work>.011*120*1.2&&work<.011*120*2.5,String(work));near(rest,.72,.012)
  assert.ok(energy(s,'Leo')<energy(s,'Nia')-2&&energy(s,'Leo')>20+.125*118)
  assert.ok(own(s,'Leo').waterDeficitL>own(s,'Nia').waterDeficitL)
  assert.ok(s.skills.Leo.dance.ok>5&&!s.skills.Leo.dance.fail,'the work goes on as before')
})
test('a heavy load keeps its one price in energy and adds food',t=>{
  day(t);const s=world(50),p=s.people.Leo;s.things.push({id:'t9',name:'load',massKg:30,parts:[],does:[]});s.items.t9={x:p.x,y:1,z:p.z}
  // Only the slow steps: the body of this test does not have to lift anything.
  for(let i=0;i<30;i++){s.time+=1;p.held='t9';p.action={op:'hold'};p.motor.drive=.6;(p.sense.body??={}).loadKg=30;bodyStep(s,1);s.bodyAt=0;stepPhysiology(s,1)}
  assert.equal(energy(s,'Leo'),50);assert.ok(78-food(s,'Leo')>.011*30*1.2)
})
test('nothing harmful happens at zero',t=>{
  day(t);const s=world(0);put(s,'Leo',0,24);for(const n of ['Leo','Nia'])s.people[n].sense=Object.assign(freshBody(),{food:.01})
  run(s,30,dance('Nia'));assert.equal(food(s,'Leo'),0);assert.equal(food(s,'Nia'),0)
  assert.ok(energy(s,'Leo')>3);assert.ok(s.skills.Nia.dance.ok>=1);assert.equal(physiologyOff(s),'')
})
test('fountain, apple and dish count once as water, a failed drink does not',t=>{
  day(t);const s=run(world(),3),q=own(s,'Leo'),m=s.minds.Leo;q.waterDeficitL=2
  const result=(op,more)=>m.practice.push({at:Math.round(s.time*100)/100+.01,op,ok:true,...more})
  result('drink');run(s,2.1);near(own(s,'Leo').waterDeficitL,1.75,.001)
  run(s,3);near(own(s,'Leo').waterDeficitL,1.75,.001)
  result('eat',{food:'apple'});result('eat',{food:'t4'});result('drink',{ok:false});run(s,2.1)
  near(own(s,'Leo').waterDeficitL,1.75-.155-.255,.001);assert.ok(own(s,'Nia').waterDeficitL<.01)
})
test('a real drink at a real fountain is found',t=>{
  day(t);const s=run(world(),2),p=s.people.Leo
  s.things.push({id:'t5',name:'Water Fountain',kit:'fountain',does:['water','light'],on:true,done:1,parts:[],big:1,x:p.x,y:0,z:p.z-.8,yaw:0});s.items.t5={x:p.x,y:.1,z:p.z-.8,vx:0,vy:0,vz:0}
  own(s,'Leo').waterDeficitL=1;E.enqueue(s,'Leo',[{op:'drink',id:'t5'}]);run(s,8)
  assert.equal(s.minds.Leo.practice.find(r=>r.op==='drink')?.ok,true,JSON.stringify(s.minds.Leo.practice))
  near(own(s,'Leo').waterDeficitL,.75,.002)
})
test('clothes that the save names change how the cold is felt',t=>{
  day(t,summer);const s=world();put(s,'Leo',0,24);put(s,'Nia',3,24);s.sky.hour=3;s.place.lat=60
  s.cast.Leo.look.wear={ids:['pullover','jeans'],colours:{}};s.cast.Nia.look.wear={ids:['training-shirt','training-shorts'],colours:{}}
  run(s,40);assert.ok(energy(s,'Leo')>energy(s,'Nia')+.1,energy(s,'Leo')+' '+energy(s,'Nia'));assert.ok(food(s,'Leo')>food(s,'Nia'))
})
test('two residents are independent, and one who is away stays as they were',t=>{
  day(t);const a=run(world(),40,dance('Leo')),b=run(world(),40)
  assert.equal(food(a,'Nia'),food(b,'Nia'));assert.deepEqual(own(a,'Nia'),own(b,'Nia'));assert.notDeepEqual(own(a,'Leo'),own(b,'Leo'))
  const was=json(own(a,'Nia'));a.people.Nia.away=true;run(a,20);assert.deepEqual(own(a,'Nia'),was)
})
test('a save goes on exactly where it stopped, at any moment within a second',t=>{
  day(t);const a=world();put(a,'Leo',0,24);run(a,10.4)
  const c=E.upgrade(json(a));run(a,20);run(c,20)
  for(const n of ['Leo','Nia']){assert.equal(food(a,n),food(c,n));assert.equal(energy(a,n),energy(c,n))}
  assert.deepEqual(c.worldSim.physiology,a.worldSim.physiology);assert.deepEqual(Object.keys(a.worldSim.physiology),['version','people','at'])
})
test('an old save starts quietly and keeps what other parts of the world stored',t=>{
  day(t);const old=json(world());delete old.worldSim;const s=E.upgrade(old),from=food(s,'Leo')
  run(s,5);assert.ok(own(s,'Leo').waterDeficitL>0);near(food(s,'Leo'),from-.03,.007)
  const other=world();other.worldSim={version:1,water:{tanks:{}}};run(other,3);assert.deepEqual(other.worldSim.water,{tanks:{}})
  // A clock that was set back does not charge anything for the time between.
  s.worldSim.physiology.at=s.time+500;const f=food(s,'Leo');run(s,3);near(food(s,'Leo'),f-.018,.007);assert.ok(s.worldSim.physiology.at<s.time+.01)
})
test('damaged state switches it off once, the tick goes on and nothing is half written',t=>{
  day(t)
  for(const bad of [{version:1,people:{Leo:{waterDeficitL:'x',sleepPressure:.3}},at:0},{version:'one'},{version:1,people:{},at:'x'},5]){
    const s=world();s.worldSim={version:1,physiology:json(bad)};run(s,5)
    assert.ok(physiologyOff(s),JSON.stringify(bad));assert.deepEqual(s.worldSim.physiology,bad);near(food(s,'Leo'),78-.03,.007)
  }
  const s=run(world(),3),f=food(s,'Nia');s.minds.Nia.mood.energy=NaN;s.minds.Leo.mood.energy='x'
  const at=s.time;s.time+=1;s.bodyAt=0;assert.doesNotThrow(()=>stepPhysiology(s,1));assert.ok(physiologyOff(s));assert.equal(food(s,'Nia'),f);s.time=at
})
test('state of a newer version is left alone, and the practice room has none',t=>{
  day(t);const newer={version:2,people:{Leo:{other:1}}},s=world();s.worldSim={version:1,physiology:json(newer)}
  run(s,3);assert.deepEqual(s.worldSim.physiology,newer);assert.equal(physiologyOff(s),'')
  const room=world();room.practiceRoom=true;room.bodyAt=0;stepPhysiology(room,1);assert.equal(room.worldSim?.physiology,undefined)
})
test('free energy is not touched',t=>{
  day(t);const s=world();s.settings.freeEnergy=true;put(s,'Leo',0,24);run(s,20);near(energy(s,'Leo'),energy(s,'Nia'),1e-9)
})
// The host's stage stands outdoors. Leo is on it, and Nia stands beside it in the same winter air.
function onStage(){
  const s=world();let now=0;const stage=createStage(s,null,()=>{},()=>now)
  const command=(op,data={})=>stage.command(op,{who:'Leo',...data})
  command('bring');put(s,'Nia',3,24);run(s,2)
  const go=(seconds,each)=>{for(let i=0;i<seconds*60;i++){
    now+=1/60;each?.(i)
    if(stage.active()){stage.before(1/60);E.tick(s,1/60,stage);stepPhysiology(s,1/60,stage);stage.step(1/60)}
    else{E.tick(s,1/60);stepPhysiology(s,1/60)}
  }}
  return {s,stage,command,go}
}
test('whatever the host does with a body on the Stage takes no energy, and the cold still counts in food',t=>{
  day(t)
  const cases={keep:()=>{},freeze:()=>{},dance:(c,i)=>{if(!c.stage.public().people.Leo.move)c.command('move',{move:'dance'})},
    drive:(c,i)=>{if(i%6===0)c.command('drive',{x:i%240<120?1:-1,z:0,turn:0})},pull:(c,i)=>{if(i%12===0)c.command('pull',{part:'rightHand',x:-.2,y:.4,z:.1})}}
  const used={}
  for(const [name,each] of Object.entries(cases)){
    const c=onStage(),{s,go}=c;if(name==='keep'||name==='freeze')c.command(name)
    const e=energy(s,'Leo'),f=food(s,'Leo'),other=energy(s,'Nia');go(12,i=>each(c,i))
    near(energy(s,'Leo'),e+12*.25,1e-8,name);assert.ok(energy(s,'Nia')<other+12*.25-.2,'Nia outside is still cold')
    used[name]=f-food(s,'Leo');assert.ok(used[name]>.006*12*1.1,name+' cold '+used[name])
  }
  for(const name of ['dance','drive','pull','freeze'])near(used[name],used.keep,.012,'food for '+name)
})
test('a second in which the host held the body only for a moment is free, and the next own second is not',t=>{
  day(t);const c=onStage(),{s,go,command}=c
  while(s.bodyAt!==0)go(1/60)
  let e=energy(s,'Leo');go(.2);command('freeze');go(.2);command('thaw');go(.55);while(s.bodyAt!==0)go(1/60)
  near(energy(s,'Leo'),e+(s.time-c.s.worldSim.physiology.at)*.25+.25,.006)
  e=energy(s,'Leo');go(2.1);assert.ok(energy(s,'Leo')<e+2.1*.25-.03)
})
test('two residents cost under 0.05 ms a call on average',()=>{
  const s=world();put(s,'Leo',0,24);run(s,2);let worst=0,spent=0;const calls=6000
  for(let i=0;i<calls;i++){s.time+=1/60;s.bodyAt=i%60?.5:0;const a=performance.now();stepPhysiology(s,1/60);const ms=performance.now()-a;spent+=ms;worst=Math.max(worst,ms)}
  let due=0;for(let i=0;i<500;i++){s.time+=1;s.bodyAt=0;const a=performance.now();stepPhysiology(s,1/60);due+=performance.now()-a}
  console.log('ms a call '+(spent/calls).toFixed(5)+', a call that is due '+(due/500).toFixed(4)+', longest '+worst.toFixed(3))
  assert.ok(spent/calls<.05)
})
test('the energy line tells the rate that is really gained when effort or cold slows it',t=>{
  day(t);const s=world(),rate=n=>+/\(\+([\d.]+)\/s/.exec(powerFacts(s,n))[1]
  run(s,3);near(rate('Leo'),.25,1e-9,'rested')
  put(s,'Leo',30,30);put(s,'Nia',30,34)
  run(s,5)
  const from=energy(s,'Leo'),at=s.time,told=rate('Leo')
  for(let i=0;i<1200;i++){E.tick(s,1/60);stepPhysiology(s,1/60)}
  const real=(energy(s,'Leo')-from)/(s.time-at)
  assert.ok(real<.24,'the cold slows it: '+real);near(told,real,.02,'told and real')
  put(s,'Leo',2,0);run(s,3);near(rate('Leo'),.25,1e-9,'indoors again')
  // A note of an older second is not told as the rate of now.
  put(s,'Leo',30,30);run(s,5);assert.ok(rate('Leo')<.24);s.time+=10;near(rate('Leo'),.25,1e-9,'old note')
})
test('a broken hour in the running clock becomes the last good hour and keeps the body going',t=>{
  for(const place of [true,false])for(const bad of [NaN,null,undefined,Infinity]){
    const s=world();if(!place)delete s.place
    s.sky.hour=17;run(s,2);s.sky.hour=bad;run(s,3)
    assert.equal(physiologyOff(s),'',String(bad));near(s.sky.hour,17,.01,String(bad));assert.ok(s.worldSim.physiology.at>s.time-1.5)
  }
  // Broken after the clock of this step: the body itself meets it.
  const s=world();s.sky.hour=17;run(s,2);s.time+=1;s.bodyAt=0;s.sky.hour=NaN;stepPhysiology(s,1)
  assert.equal(physiologyOff(s),'');near(s.sky.hour,17,.01)
  // A broken rate would break the hour again at every step.
  s.sky.rate=NaN;run(s,3);assert.equal(physiologyOff(s),'');near(s.sky.hour,17,.1)
})
test('a save with a broken hour or rate loads with the last good hour, or ten',()=>{
  for(const [sky,hour] of [[{hour:null,seenHour:17},17],[{hour:null,seenHour:null},10],[{hour:'x'},10],[{hour:-1},23],[{hour:12,rate:null},12]]){
    const s=json(world());delete s.sky.seenHour;Object.assign(s.sky,sky);E.upgrade(s)
    assert.equal(s.sky.hour,hour,JSON.stringify(sky));run(s,3);assert.equal(physiologyOff(s),'');assert.ok(Number.isFinite(s.sky.hour))
  }
})
test('a refusal counts its recovery time with the rate that is really gained',t=>{
  day(t);const s=world(),wait=()=>{s.minds.Leo.mood.energy=0;return spend(s,'Leo','highJump').seconds}
  run(s,3);near(wait(),12,1e-9,'rested')
  put(s,'Leo',30,30);run(s,5)
  const told=wait(),from=s.time
  while(energy(s,'Leo')<3&&s.time-from<60){E.tick(s,1/60);stepPhysiology(s,1/60)}
  assert.ok(told>12.5,'the cold makes it longer: '+told);near(told,s.time-from,1.5,'told and real')
})
