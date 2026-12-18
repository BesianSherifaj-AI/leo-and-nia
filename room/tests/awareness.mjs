import assert from 'node:assert/strict';
import {createMind} from '../mind.js';
import {createMap} from '../spatial.js';
import {gripTarget,gripResponse,supportCorrection} from '../reflex.js';
const results=[];
const ok=s=>{results.push(s);console.log('PASS',s)};
const resident=name=>({name,angle:0,pos:{x:0,z:0}});
let t=0;
const apple=x=>({apple:{depth:[x,1,2],eyes:'LR'}});
const leo=createMap(resident('Leo'),()=>t,()=>{});
const nia=createMap(resident('Nia'),()=>t,()=>{});
leo.survey(apple(.1),null,false);t=.2;
leo.survey(apple(.25),null,false);
nia.survey(apple(3),null,false);
leo.survey({},()=>false,false);
const soundless=leo.describe(false)[0];
assert.equal(soundless.clue,'last motion');
leo.sound('Soft thump · ahead, about 2.0 m',false);
assert.match(leo.describe(false)[0].clue,/possible sound/);
assert(leo.describe(false)[0].confidence<100);
assert.notDeepEqual(leo.save().lanes[0][0].pos,nia.save().lanes[0][0].pos);
const before=nia.save();
leo.survey({},()=>false,false);
assert.deepEqual(leo.describe(false)[0].clue,'motion + possible sound ahead');
leo.survey({},()=>true,false);
assert.equal(leo.describe(false)[0].clue,'checked empty');
leo.survey(apple(3),null,false);
assert.equal(leo.describe(false,true)[0].confidence,100);
assert.deepEqual(nia.save(),before);
ok('Independent observations, movement, plausible sound, occlusion, absence and correction');
leo.survey({red:{depth:[1,1,3],eyes:'L'}},null,false);
leo.survey({pen:{depth:[1,1,1],eyes:'L'}},null,true);
leo.touch('left','ball',[0,1,1],true);
assert(!leo.describe(false,true).some(e=>e.id==='pen'||e.id==='ball'));
assert(leo.describe(true,true).some(e=>e.source==='felt'));
t+=150;
const old=leo.describe(false,true);
assert(old.find(e=>e.id==='apple').confidence<55);
assert(old.find(e=>e.id==='red').confidence>=95);
const serialized=JSON.parse(JSON.stringify(leo.save()));
const fresh=createMap(resident('Leo'),()=>t,()=>{});
fresh.restore(serialized,0);
assert.equal(fresh.describe(false,true)[0].confidence,old[0].confidence);
t+=999;fresh.restore(serialized,999);
assert.equal(fresh.describe(false,true)[0].confidence,old[0].confidence);
nia.restore(serialized,0);assert.deepEqual(nia.describe(false),[]);
fresh.clearRoom();assert.deepEqual(fresh.describe(false).map(x=>x.id),['red']);
assert.equal(fresh.describe(true).length,0);
fresh.restore(null,0,[{at:t,secret:false,seen:{apple:{eyes:'R',point:[1,2,3]}}}]);
assert.equal(fresh.describe(false)[0].where,'old viewpoint');
ok('Confidence aging, landmarks, private touch, reload, clock shift, reset and legacy restore');
const target={fingers:[.25,.5,.7,.8,0]};
const measured={grip:true,holding:'apple',pads:[.4,.6,0,1,0],slipSpeed:.12};
const delta=gripResponse(target,measured,1/60);
assert(delta>0&&delta<=.045);
const next=gripTarget(target,measured,delta);
assert(next.fingers[0]>.25);assert.equal(next.fingers[2],.7);
assert.equal(next.fingers[3],.8);assert.equal(target.fingers[0],.25);
assert.equal(gripResponse({...target,releasing:true},measured,1/60,delta),0);
assert.equal(gripResponse(target,{...measured,shared:'Nia'},1/60,delta),0);
assert.equal(gripResponse(target,{...measured,holding:null},1/60,delta),0);
assert.equal(supportCorrection([{i:1,toe:0,heel:.02},{i:-1,toe:.02,heel:.03}]),undefined);
ok('Slip increases opposed contact only within limits, opening, shared support and loss override it');
for(const name of ['Leo','Nia']){
 const a=resident(name),peer=resident(name==='Leo'?'Nia':'Leo');
 a.sensation={left:{},right:{holding:'pen',grip:true},visible:{}};
 let calls=[],choices=[],words=[];
 const m=createMind(a,peer,{clock:()=>t,senses:()=>a.sensation,capture:()=>'',act:(_,c)=>choices.push(c.type),
  emit:(_,s)=>words.push(s),request:(_,req)=>new Promise(resolve=>calls.push({resolve,req}))});
 const reply=async(action,phrase='')=>{calls.at(-1).resolve({action,reply:phrase,goal:'keep'});await Promise.resolve()};
 m.observe(a.sensation);m.tick();await reply({type:'walk',forward:1});a.task=true;
 t+=1;m.sound({pos:{x:0,z:-1}},'Footsteps');m.tick();
 assert(calls.at(-1).req.attention.active);assert.equal(calls.length,2);
 for(let i=0;i<10;i++){m.sound({pos:{x:0,z:-1}},'Footsteps');m.tick();}
 assert.equal(calls.length,2);
 await reply({type:'walk',forward:1});
 assert.deepEqual(choices,['walk','wait']);
 t+=1;m.sound({pos:{x:0,z:1}},'Soft thump');m.tick();
 a.sensation.right={};m.observe(a.sensation);
 await reply({type:'store',side:'right'},'I am holding a pen');
 assert.equal(m.snapshot().stale,1);assert(!choices.includes('store'));assert.equal(words.length,0);
 t+=1;m.tick();assert.equal(calls.at(-1).req.senses.right.holding,undefined);
 await reply({type:'stop'});assert.equal(choices.at(-1),'stop');
 m.survey(apple(1));m.survey({},()=>false);
 const saved=structuredClone(m.snapshot());m.reset();m.restore(saved);
 assert(m.snapshot().places.some(o=>o.id==='apple'));
 m.roomReset();assert(!m.snapshot().places.length);
 m.restore({...saved,owner:peer.name});assert(!m.snapshot().places.length);
 ok(name+' preserves walk, handles a burst, rejects stale speech and action, accepts stop and protects ownership');
}
{
 const a=resident('Leo'),b=resident('Nia'),player={...resident('Player'),human:true};
 const frames=[],choices=[];
 const s={visible:{},left:{},right:{}};
 const m=createMind(a,b,{clock:()=>t,senses:()=>s,capture:()=>'',emit:()=>{},
   act:(_,c)=>choices.push(c.type),request:async(_,state)=>{
     frames.push(state);return {action:{type:'wait'},goal:'keep'};
   }});
 m.listen(player,'A private observation.',true);m.tick();await Promise.resolve();
 m.survey(apple(3));m.survey({},()=>false);
 assert(m.snapshot().places.some(o=>o.id==='apple'));
 m.listen(player,'What did you hear?',false);m.tick();await Promise.resolve();
 assert(!JSON.stringify(frames.at(-1)).includes('apple'));
 assert(!JSON.stringify(frames.at(-1)).includes('A private observation.'));
 ok('Private sight and utterance stay out of a public decision');
}
for(const [who,turn] of [['Leo',true],['Nia',false]]){
 const p=resident(who),peer=resident(who==='Leo'?'Nia':'Leo');
 p.task=true;p.study={active:true};p.sensation={left:{},right:{},visible:{}};
 const frames=[],choices=[];
 const m=createMind(p,peer,{clock:()=>t,senses:()=>p.sensation,capture:()=>'',emit:()=>{},
  act:(_,choice)=>choices.push(choice.type),request:async(_,state)=>{
    frames.push(state);return {action:turn?{type:'turn',yaw:60}:{type:'wait'},goal:'keep'};
  }});
 m.observe(p.sensation);
 p.sensation.right={grip:true,holding:'pen'};
 m.observe(p.sensation);
 m.tick();assert.equal(frames.length,0);
 m.sound({pos:{x:0,z:-1}},'Soft thump');
 m.tick();await Promise.resolve();
 assert.equal(choices[0],turn?'turn':'wait');
 assert.equal(frames[0].senses.right.holding,'pen');
 assert.equal(frames[0].sounds.length,1);
 t+=1;
 p.sensation.right={};
 m.observe(p.sensation);m.tick();await Promise.resolve();
 assert.equal(frames.length,2);
 ok(who+' can choose independently during a reach and immediately notices a lost load');
}
