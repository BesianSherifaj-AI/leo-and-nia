// Faults an independent reading found in the animals: Milo ate what was thrown for him and what a resident
// was after, a word held only ten seconds, the search for a roof was slow, and a save could leave him in a
// mode the released game does not know. And his own play, which a trusting Milo never reached.
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import test from 'node:test'
import * as E from '../web/engine.js'
import {animalCommand,stepAnimals} from '../web/animals.js'
import {read} from '../web/world/animal-ai.js'
import {roofed} from '../web/senses.js'

const json=v=>JSON.parse(JSON.stringify(v))
const world=(weather='clear',hour=12)=>{const s=E.createWorld();s.settings={auto:false};s.sky.sync=false;s.sky.rate=.001;s.sky.hour=hour;s.sky.weather=weather;return s}
// Milo alone, hungry, with You beside him and no food but what a test puts down.
function milo(hunger=60,weather='clear'){
  const s=world(weather),dog=s.wildlife.list.find(a=>a.kind==='dog'),you=s.people.You;s.wildlife.list=[dog];dog.hunger=hunger
  for(const id of ['apple','orange'])s.items[id].hidden=1e9
  Object.assign(you,{x:9,z:7,y:0,away:false});Object.assign(dog,{x:9,z:6});s.time+=1;stepAnimals(s,.5)
  return {s,dog,you}
}
const run=(s,seconds,each)=>{for(let t=0;t<seconds;t+=.5){s.time+=.5;stepAnimals(s,.5);each?.(t)}}
const put=(s,id,x,z,more={})=>s.items[id]={x,y:.05,z,vx:0,vy:0,vz:0,...more}
const eaten=(s,id)=>s.items[id].hidden>s.time
const say=(s,dog,word)=>assert.ok(animalCommand(s,'You',{action:'tell',animal:dog.id,word}).ok)
const thirst=(s,dog,n)=>{s.worldSim={version:1,animalAi:{version:1,byId:{[dog.id]:{thirst:n,lastChoice:null,holdS:0}}}}}

// ---------- 1. Food that is somebody's ----------
test('what You threw for Milo is brought and never eaten, with the word and without it, also when You have left',()=>{
  for(const id of ['orange','apple'])for(const word of ['fetch','']){
    const {s,dog,you}=milo();if(word)say(s,dog,word);put(s,id,10,8.5,{vx:1.2});const seen=new Set()
    run(s,60,t=>{if(t>=1)s.items[id].vx=0;seen.add(dog.mode);assert.ok(!eaten(s,id),id+' eaten after '+t+' s')})
    assert.ok(seen.has('drop'));you.x+=8;run(s,120);assert.ok(!eaten(s,id))
    const t=E.upgrade(json(s));t.people.You.away=true;run(t,120);assert.ok(!eaten(t,id),'nor after a save')
  }
})
test('an egg thrown for him, or an orange thrown while he had to sit, is not eaten either',()=>{
  const a=milo();put(a.s,'egg',10,6,{vx:1.2});run(a.s,1);a.s.items.egg.vx=0;a.you.away=true;run(a.s,60);assert.ok(!eaten(a.s,'egg'))
  const b=milo();say(b.s,b.dog,'sit');put(b.s,'orange',11,4,{vx:1.2});run(b.s,1);b.s.items.orange.vx=0;run(b.s,12);b.dog.cue='';b.you.away=true;run(b.s,60);assert.ok(!eaten(b.s,'orange'))
})
test('Leo takes the orange he was sent for, past a hungry Milo, and after a fetch too',()=>{
  for(const fetched of [false,true]){
    const {s,dog,you}=milo(),leo=s.people.Leo;s.people.Nia.away=true
    if(fetched){say(s,dog,'fetch');put(s,'orange',10,8.5,{vx:1.2});for(let i=0;i<500;i++){E.tick(s,.05);if(i===20)s.items.orange.vx=0}you.x+=6}
    else{put(s,'orange',12,6.5);you.away=true}
    Object.assign(leo,{x:9,z:10,y:0});E.snapPose(s,'Leo');const o=s.items.orange
    E.enqueue(s,'Leo',[{op:'go',to:{x:o.x-.3,z:o.z+.4}},{op:'take',target:'orange'}]);for(let i=0;i<600&&(leo.action||leo.queue.length);i++)E.tick(s,.05)
    assert.equal(s.minds.Leo.result?.ok,true,s.minds.Leo.result?.result);assert.ok(!eaten(s,'orange'))
  }
})
test('food in an order that still waits, on the way of a walk, in a hand or at somebody\'s feet is left alone',()=>{
  const cases={
    queued:(s,p)=>{p.queue.push({op:'wait',seconds:99},{op:'take',target:'egg'})},
    walking:(s,p)=>{p.action={op:'go',to:{x:12,z:6},t:0}},
    planned:s=>{s.minds.Nia.doing={kind:'task',jobs:[{do:'take',what:'the egg'}]}},
    under:s=>{s.minds.Nia.doing={kind:'task',jobs:[],under:{kind:'task',jobs:[{do:'take',what:'egg'}]}}},
    waiting:s=>{s.minds.Nia.tasks.push({id:1,status:'waiting',text:'Nia, bring me the egg.'})},
    held:(s,p)=>{p.held='egg'},
    feet:(s,p)=>{p.x=12.9;p.z=6}
  }
  for(const [name,claim] of Object.entries(cases)){
    const {s,dog,you}=milo();you.away=true;s.people.Leo.away=true;const nia=s.people.Nia;Object.assign(nia,{x:16,z:12,y:0});put(s,'egg',12,6);claim(s,nia)
    run(s,30);assert.ok(!eaten(s,'egg'),name);assert.equal(dog.hunger>59,true,name)
  }
  const {s,you}=milo();you.away=true;s.people.Leo.away=true;Object.assign(s.people.Nia,{x:16,z:12,y:0});put(s,'egg',12,6)
  s.minds.Nia.tasks.push({id:1,status:'done',text:'Nia, bring me the egg.'});run(s,30);assert.ok(eaten(s,'egg'),'food that nobody is after is still his')
})
test('food that You set down for him is eaten beside You, also after he was told to come',()=>{
  for(const word of ['','come']){
    const {s,dog}=milo();if(word){say(s,dog,word);run(s,12)}s.pantry.egg=1
    const at={x:s.people.You.x,z:s.people.You.z};s.people.You.x=dog.x+1;s.people.You.z=dog.z
    assert.ok(animalCommand(s,'You',{action:'feed',animal:dog.id,food:'egg'}).ok);Object.assign(s.people.You,at);run(s,20);assert.ok(dog.hunger<50,word)
  }
})

// ---------- 3. How long a word holds ----------
// Seconds from the word: a trick 10 and 60, "come" 180, "do not move" without end.
test('each kind of word holds him through thirst, hunger, rain and the wish to play for its own time',()=>{
  const last={come:179,here:179,paw:69,speak:69,drop:69,bed:69,wait:900,sit:900,down:900,stay:900}
  for(const [word,seconds] of Object.entries(last))for(const weather of ['clear','rain']){
    const {s,dog,you}=milo(90,weather);for(const w of ['bed','wait','here'])dog.learned.push(w);dog.curiosity=100;thirst(s,dog,80);put(s,'egg',dog.x-4,dog.z);say(s,dog,word)
    run(s,12);const at=[dog.x,dog.z],mode=dog.mode;assert.ok(word==='stay'||Math.hypot(dog.x-you.x,dog.z-you.z)<1.6,word)
    run(s,seconds-12,t=>{assert.deepEqual([dog.x,dog.z],at,word+' in '+weather+' '+t);assert.equal(dog.mode,mode);assert.equal(dog.cue,word)})
    assert.ok(!eaten(s,'egg'));if(seconds<900){run(s,1);assert.equal(dog.cue,'',word+' is over')}
  }
})
test('after its time a thirsty Milo drinks, a curious one plays, and one without a need stays where he is at first',()=>{
  for(const [word,seconds] of [['paw',70],['come',180]]){
    const a=milo(10);thirst(a.s,a.dog,60);say(a.s,a.dog,word);run(a.s,seconds-1);assert.ok(read(a.s.worldSim.animalAi,'dog').thirst>60);run(a.s,40);assert.ok(read(a.s.worldSim.animalAi,'dog').thirst<50)
    const b=milo(10);thirst(b.s,b.dog,0);b.dog.curiosity=90;say(b.s,b.dog,word);run(b.s,seconds);const at=[b.dog.x,b.dog.z];run(b.s,30,()=>assert.equal(b.dog.mode,'rest'));assert.deepEqual([b.dog.x,b.dog.z],at)
    const seen=new Set();run(b.s,70,()=>seen.add(b.dog.mode));assert.ok(seen.has('play'),word)
  }
})
test('what the caller does with him starts the time of "come" anew, and what somebody else does, does not',()=>{
  const ends=(act,who='You')=>{const q=milo(10),{s,dog,you}=q;thirst(s,dog,0);say(s,dog,'come');run(s,150);Object.assign(s.people[who],{x:dog.x+1,z:dog.z,away:false});act(s,dog,you);let n=150;while(dog.cue&&n<900){run(s,.5);n+=.5}return n}
  const tell=(action,more={},by='You')=>(s,dog)=>assert.ok(animalCommand(s,by,{action,animal:dog.id,...more}).ok)
  assert.equal(ends(()=>{}),180);for(const act of [tell('pet'),tell('praise'),tell('tell',{word:'come'}),s=>{s.pantry.egg=1;tell('feed',{food:'egg'})(s,s.wildlife.list[0])}])assert.equal(ends(act),330)
  assert.equal(ends(tell('pet',{},'Nia'),'Nia'),180)
  const thrown=ends((s,dog)=>{put(s,'ball',dog.x-2,dog.z,{vx:-1});run(s,.5);assert.equal(dog.fetching,'ball');s.items.ball.vx=0});assert.ok(thrown>330&&thrown<345,'thrown '+thrown)
})
test('a call with a word is "come", a call by name or without a word holds ten seconds, and neither ends "stay"',()=>{
  for(const [word,seconds] of [['quickly',180],['',10],['Milo',10]]){
    const {s,dog}=milo(10);thirst(s,dog,80);assert.ok(animalCommand(s,'You',{action:'call',animal:dog.id,word}).ok)
    run(s,seconds-1,()=>assert.equal(dog.mode,'follow'));run(s,3);assert.notEqual(dog.mode,'follow',word)
  }
  const {s,dog}=milo(10);say(s,dog,'stay');run(s,1);const at=[dog.x,dog.z];assert.ok(animalCommand(s,'You',{action:'call',animal:dog.id,word:'quickly'}).ok);run(s,300);assert.equal(dog.cue,'stay');assert.deepEqual([dog.x,dog.z],at)
})
test('a throw ends a trick: he fetches, and is free after that',()=>{
  const {s,dog,you}=milo(10);thirst(s,dog,80);say(s,dog,'paw');run(s,12);put(s,'ball',dog.x+2,dog.z,{vx:2});run(s,.5);assert.equal(dog.fetching,'ball');s.items.ball.vx=0
  run(s,10);assert.equal(dog.cue,'');assert.ok(Math.hypot(s.items.ball.x-you.x,s.items.ball.z-you.z)<2);run(s,40);assert.ok(read(s.worldSim.animalAi,dog.id).thirst<50)
})

// ---------- 4. Cost ----------
const forms=Array.from({length:300},(_,i)=>({id:'f'+(i+1),shape:'box',x:5+(i%20)*.5,y:4,z:-3+Math.floor(i/20)*.8,w:1,h:.3,d:1,turn:0,tilt:0,roll:0,color:'blue'}))
const built=(list,weather='rain')=>{const s=world(weather);s.forms=json(list);s.formRev=(s.formRev||0)+1;s.heavy=(s.heavy||0)+1;return E.upgrade(json(s))}
test('with 300 shapes over the yard in the rain a step of all animals stays under 1 ms on average',t=>{
  // Only the average is asserted: the longest single step is wall-clock time and is not steady while other tests run. It is printed.
  // The best of three, since the computer may have other work.
  let best=null
  for(let k=0;k<3;k++){
    const s=built(forms);let sum=0,max=0
    for(let i=0;i<400;i++){s.time+=.5;const q=performance.now();stepAnimals(s,.5);const d=performance.now()-q;if(i>5)max=Math.max(max,d);sum+=d}
    if(!best||max<best.max)best={avg:sum/400,max}
  }
  t.diagnostic('average '+best.avg.toFixed(2)+' ms, longest '+best.max.toFixed(1)+' ms');assert.ok(best.avg<1,JSON.stringify(best))
})
test('a roof in the yard is still found, and a roof that is gone is not waited under',()=>{
  const s=built([{...forms[0],x:12,z:6,w:2,d:2}]),dog=s.wildlife.list.find(a=>a.kind==='dog');s.wildlife.list=[dog];Object.assign(dog,{x:11.5,z:8})
  run(s,60);assert.ok(roofed(s,dog));assert.equal(dog.mode,'rest');const c=E.upgrade(json(s));run(s,30);run(c,30);assert.deepEqual(json(c.wildlife),json(s.wildlife))
  s.forms=[];s.formRev++;run(s,60);assert.ok(!roofed(s,dog)&&Math.hypot(dog.x-12,dog.z-6)>1)
})

// ---------- 5. Going back ----------
// Of these the released loader leaves a trusting Milo in whatever the save says, so it must be a mode of rest.
test('a save never holds Milo in a mode that only this version ends, and goes on here as if nothing happened',()=>{
  const {s,dog,you}=milo(10);you.away=true;thirst(s,dog,70);dog.curiosity=50;const seen=new Set()
  s.sky.rate=1;run(s,900,t=>{
    seen.add(dog.mode);const c=json(s);assert.ok(['stand','rest'].includes(c.wildlife.list[0].mode),dog.mode)
    if(t%50===0){const b=E.upgrade(c),a=E.upgrade(json(s));run(a,20);run(b,20);assert.deepEqual(json(a.wildlife),json(b.wildlife))}
  })
  for(const m of ['walk','drink','play'])assert.ok(seen.has(m),m)
  const c=E.upgrade(json(s));run(s,200);run(c,200);assert.deepEqual(json(c.wildlife),json(s.wildlife))
})

// ---------- His own play ----------
const isNight=h=>h<5.5||h>20.5,MOST=.8
function tenDays(toy){
  const s=world(),dog=s.wildlife.list.find(a=>a.kind==='dog'),rows=[];s.sky.rate=1;if(toy)put(s,'ball',dog.x+2,dog.z+1)
  for(let d=0;d<10;d++){
    const r={awake:0,night:{},modes:{},far:0};rows.push(r)
    for(let i=0;i<2880;i++){
      s.sky.hour=(12+i/120)%24;s.time+=.5;if(dog.hunger>35)dog.hunger=7;stepAnimals(s,.5);r.far=Math.max(r.far,Math.hypot(dog.x-9.4,dog.z-3.8))
      if(isNight(s.sky.hour))r.night[dog.mode]=(r.night[dog.mode]||0)+1;else{r.awake++;r.modes[dog.mode]=(r.modes[dog.mode]||0)+1}
    }
    Object.assign(r,{curiosity:dog.curiosity,sleep:dog.sleep})
  }
  return {s,rows}
}
for(const toy of [false,true])test('over ten days a free, trusting Milo rests, plays and wanders'+(toy?' with a ball in the yard':'')+', none of it more than 80 percent of his waking time',t=>{
  const {s,rows}=tenDays(toy),sum={};let awake=0
  rows.forEach((r,d)=>{awake+=r.awake;for(const m in r.modes)sum[m]=(sum[m]||0)+r.modes[m]
    t.diagnostic('day '+(d+1)+' '+Object.entries(r.modes).map(([m,n])=>m+' '+(100*n/r.awake).toFixed(1)+'%').join(', ')+'; curiosity '+r.curiosity.toFixed(0)+', at most '+r.far.toFixed(1)+' m from home')})
  t.diagnostic('all '+Object.entries(sum).map(([m,n])=>m+' '+(100*n/awake).toFixed(1)+'%').join(', '))
  for(const m of ['rest','play','walk'])assert.ok(sum[m]/awake>.02,m+' '+JSON.stringify(sum))
  for(const r of rows.slice(1)){
    for(const m in r.modes)assert.ok(r.modes[m]/r.awake<=MOST,m+' '+JSON.stringify(r))
    assert.ok(r.modes.play&&r.modes.walk);assert.ok(!r.night.play);assert.ok(r.curiosity<50&&r.far<12)
  }
  if(toy)assert.deepEqual(json(tenDays(toy).s.wildlife),json(s.wildlife),'the same days give the same end')
})
test('a word, a call, a throw and food interrupt his play at once',()=>{
  const playing=()=>{const q=milo(10);q.dog.curiosity=100;let n=0;while(q.dog.mode!=='play'&&n++<600)run(q.s,.5);assert.equal(q.dog.mode,'play');Object.assign(q.you,{x:q.dog.x+2.5,z:q.dog.z});return q}
  for(const [word,mode] of [['sit','sit'],['come','follow'],['down','down'],['paw','paw']]){const {s,dog}=playing();say(s,dog,word);run(s,.5);assert.equal(dog.mode,mode);run(s,60,()=>assert.equal(dog.mode,mode))}
  {const {s,dog}=playing();assert.ok(animalCommand(s,'You',{action:'call',animal:dog.id}).ok);run(s,.5);assert.equal(dog.mode,'follow')}
  {const {s,dog}=playing();put(s,'ball',dog.x-2,dog.z,{vx:-2});run(s,.5);assert.equal(dog.fetching,'ball')}
  {const {s,dog}=playing();dog.hunger=60;Object.assign(dog,{x:9,z:6});put(s,'egg',12,6);run(s,.5);assert.equal(dog.mode,'sniff');run(s,10);assert.ok(eaten(s,'egg'))}
})
test('a resident on the way to pet him finds him waiting, and his play goes on later',()=>{
  const {s,dog,you}=milo(10);you.away=true;dog.curiosity=100;let n=0;while(dog.mode!=='play'&&n++<600)run(s,.5)
  s.people.Nia.queue.push({op:'wait',seconds:99},{op:'animal',animal:dog.id,action:'pet'});run(s,.5);const at=[dog.x,dog.z]
  run(s,60,()=>assert.equal(dog.mode,'rest'));assert.deepEqual([dog.x,dog.z],at);s.people.Nia.queue=[];n=0;while(dog.mode!=='play'&&n++<200)run(s,.5);assert.equal(dog.mode,'play')
})

// ---------- Food that was put down, food out of reach, a word during a fetch, a damaged save ----------
// The fruit in Leo's hand, and what he does with it, in the whole engine.
function setDown(ops,host,from={x:10,z:9}){
  const {s,dog,you}=milo(),leo=s.people.Leo;s.people.Nia.away=true;Object.assign(leo,{...from,y:0,yaw:0});Object.assign(you,host);E.snapPose(s,'Leo')
  put(s,'orange',from.x,from.z,{y:.9});leo.held='orange';for(let i=0;i<20;i++)E.tick(s,.05)
  s.minds.Leo.tasks.push({id:1,status:'done',text:'Leo, put the orange down here for me'});E.enqueue(s,'Leo',ops)
  for(let i=0;i<400&&(leo.action||leo.queue.length);i++){E.tick(s,.05);assert.ok(!eaten(s,'orange'),'on the way')}assert.equal(leo.held,null);return {s,dog,you,leo}
}
test('what was set down stays claimed after the order is done; only after ten untouched minutes with nobody near it is his',()=>{
  for(const host of [{x:11,z:10.5},{away:true}]){
    const {s,dog,you,leo}=setDown([{op:'drop'},{op:'go',to:{x:14,z:12}}],host),o=s.items.orange;assert.ok(o.y<.3)
    run(s,500,t=>assert.ok(!eaten(s,'orange'),'after '+t+' s'));const t=E.upgrade(json(s));run(t,60);assert.ok(!eaten(t,'orange'),'nor after a save')
    you.away=false;Object.assign(you,{x:o.x+2,z:o.z});leo.away=true;run(s,200,()=>assert.ok(!eaten(s,'orange'),'somebody is near'))
    dog.hunger=60;you.x+=8;run(s,30);assert.ok(eaten(s,'orange'))
  }
})
test('touching it again starts the ten minutes anew, and food in a save from before is not taken for free',()=>{
  const {s}=setDown([{op:'drop'},{op:'go',to:{x:14,z:12}}],{away:true});const safe=()=>assert.ok(!eaten(s,'orange'));run(s,400,safe);s.items.orange.x+=.2;run(s,400,safe)
  const old=json(world());put(old,'orange',11,6);old.time=5000;old.wildlife.updated=5000;const dog=old.wildlife.list.find(a=>a.kind==='dog');delete dog.handled;old.wildlife.list=[dog];dog.hunger=60;for(const p of Object.values(old.people))p.away=true
  const t=E.upgrade(old);run(t,590,()=>assert.ok(!eaten(t,'orange')));run(t,40);assert.ok(eaten(t,'orange'))
})
test('an order about some fruit or a snack counts for the food that lies there',()=>{
  for(const text of ['Nia, bring me some fruit','Nia, fetch me a snack','Nia, find something to eat']){const {s,you}=milo();you.away=true;Object.assign(s.people.Nia,{x:16,z:12,y:0});put(s,'egg',12,6);s.minds.Nia.tasks.push({id:1,status:'waiting',text});run(s,30);assert.ok(!eaten(s,'egg'),text)}
})
test('food set down for the cat is not for Milo',()=>{
  const {s,dog,you}=milo();const q=world(),cat=q.wildlife.list.find(a=>a.kind==='cat');s.wildlife.list.push(Object.assign(cat,{x:11,z:6,hunger:0}));you.x=11;you.z=7;s.pantry.egg=1
  assert.ok(animalCommand(s,'You',{action:'feed',animal:cat.id,food:'egg'}).ok);you.away=true;run(s,20);assert.equal(s.wildlife.feed[0].available,true);assert.ok(dog.hunger>59)
})
test('he reaches only what lies on the ground: not a low board, a plate on a table, a block or a roof',()=>{
  for(const [y,h] of [[.06,.1],[.25,.5],[.72,.05],[2.4,.1]]){
    const a=milo();a.you.away=true;for(const n of ['Leo','Nia'])a.s.people[n].away=true
    a.s.forms=[{id:'f1',shape:'box',x:11,y,z:6,w:1,h,d:1,turn:0,tilt:0,roll:0,color:'blue'}];a.s.formRev=1;a.s.heavy=1;const s=E.upgrade(json(a.s));put(s,'orange',11,6,{y:y+h/2+.06})
    for(let i=0;i<600;i++)E.tick(s,.05);assert.ok(!eaten(s,'orange'),'at '+s.items.orange.y.toFixed(2))
  }
  for(const y of [.35,.4,2]){const {s,you}=milo();you.away=true;put(s,'egg',11,6,{y});run(s,30);assert.ok(!eaten(s,'egg'),'at '+y)}
})
test('sit, down or another word said during a fetch applies once he has brought the thing',()=>{
  for(const first of ['fetch','paw',''])for(const word of ['sit','down','paw','come'])for(const late of [false,true]){
    const {s,dog,you}=milo(10);if(first)say(s,dog,first);if(first==='paw')run(s,12);put(s,'ball',14,6,{vx:1.2});run(s,.5);assert.equal(dog.fetching,'ball');s.items.ball.vx=0
    if(late)while(!dog.carrying)run(s,.5);else run(s,.5)
    say(s,dog,word);while(dog.fetching||dog.carrying)run(s,.5);assert.ok(Math.hypot(s.items.ball.x-you.x,s.items.ball.z-you.z)<2);run(s,12)
    const at=[dog.x,dog.z],mode=word==='come'?'follow':word;assert.ok(Math.hypot(dog.x-you.x,dog.z-you.z)<1.8);run(s,50,()=>assert.equal(dog.mode,mode,first+' '+word));assert.deepEqual([dog.x,dog.z],at)
    if(word==='sit'||word==='down'){run(s,600);assert.equal(dog.mode,word)}
  }
})
test('a damaged save never stops the animals',()=>{
  const ways=[d=>d.toys='ball',d=>d.toys=[null,5],d=>d.handled='x',d=>d.handled={orange:'y',egg:null},d=>{d.spell='walk';d.until=50;d.spot='x'},d=>{d.spell='play';d.until=50;d.spot={}},d=>{d.spell=5;d.until='x'},
    d=>{d.cue='come';d.calling='You'},d=>{d.calling=5},d=>{d.cue='come';d.calling={by:'You',at:'x',kept:{}}},d=>d.cue=5,d=>d.bout='x',(d,s)=>s.minds.Leo.tasks=[null,5,{status:'active',text:5,state:'abc'}],(d,s)=>s.minds.Leo.doing={jobs:5,under:7},(d,s)=>s.wildlife.feed=[{id:'wildfood1',available:true}]]
  for(const way of ways){const a=milo();put(a.s,'orange',12,6);way(a.dog,a.s);const s=json(a.s),dog=s.wildlife.list[0]
    assert.doesNotThrow(()=>{run(s,30);put(s,'ball',dog.x+2,dog.z,{vx:2});run(s,1);s.items.ball.vx=0;s.people.You.x=dog.x+1;s.people.You.z=dog.z;animalCommand(s,'You',{action:'pet',animal:dog.id});run(s,300)},String(way));assert.ok(Number.isFinite(dog.x)&&Number.isFinite(dog.hunger))}
})
