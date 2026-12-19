// Isolated clocks and synthetic callbacks. These records never reach a room save.
import assert from 'node:assert/strict';
import {createMind} from '../mind.js';
import {createExperience} from '../experience.js';

for(const name of ['Leo','Nia']){
  const pos={x:0,z:0},a={pos,name,angle:0},peer={pos,name:name==='Leo'?'Nia':'Leo'},player={pos,human:true};
  let now=0,answer,request,requests=0;
  const emitted=[];
  const mind=createMind(a,peer,{clock:()=>now,capture:()=>'',act(){},
    senses:()=>({visible:{},posture:'stand'}),emit:(_,text)=>emitted.push(text),
    request:async(_,req)=>{request=req;requests++;return answer;}});
  async function decide(action,goal,course,message,slots,hidden=false){
    now+=3;
    if(message)assert(mind.listen(player,message,hidden));
    answer={action,goal,course,...(slots?{decision:{slots,pursue:false},reply:'Done!'}:{})};
    const n=requests;mind.tick();await Promise.resolve();
    assert.equal(requests,n+1,mind.status);
  }
  const move={type:'approach',target:'blue'};
  await decide(move,'Study the blue surface','start');
  const id=mind.snapshot().personal.intention.id;
  assert.equal(mind.snapshot().personal.verified,0);
  mind.outcome('path blocked',false,'approach');
  await decide(move,'Unrelated spontaneous suggestion','continue');
  assert.equal(request.reflection.intention.goal,'Study the blue surface');
  mind.outcome('still blocked',false,'approach');
  const slots={kind:'task',steps:[{type:'push'},{type:'wave'}],station:'crate'};
  await decide({type:'approach',target:'crate'},'find crate',null,'Push the crate then wave',slots);
  assert.equal(request.reflection.rethink,'approach blue');
  assert.equal(mind.snapshot().personal.intention.state,'paused');
  assert.equal(mind.snapshot().personal.verified,0);
  assert(!mind.snapshot().objective.closed);
  mind.outcome('at crate',true,'approach');
  assert.equal(mind.snapshot().objective.step,0);
  await decide({type:'push'},'push',null,null,slots);
  mind.outcome('not moved',false,'push');
  assert.equal(mind.snapshot().objective.step,0);
  await decide({type:'push'},'push again',null,null,slots);
  mind.outcome('crate moved',true,'push');
  assert.equal(mind.snapshot().objective.step,1);
  const saved=mind.snapshot();
  assert.equal(saved.experience.public.lessons.find(l=>l.action==='push').afterFailure.observed,'not moved');
  assert.equal(saved.experienceRevision,mind.experienceRevision);
  mind.tick(); // Pending observation may start but may not change the archive synchronously.
  assert.equal(saved.experienceRevision,mind.experienceRevision);
  mind.restore(saved);
  await decide({type:'wave'},'wave',null,null,slots);
  assert(!mind.snapshot().objective.closed);
  mind.outcome('wrong motion',true,'salute');
  assert(!mind.snapshot().objective.closed);
  mind.outcome('wave confirmed',true,'wave');
  assert(mind.snapshot().objective.verified);
  assert(!emitted.includes('Done!'));
  await decide({type:'walk',right:.3},'keep','continue');
  assert.equal(request.reflection.intention.goal,'Study the blue surface');
  assert.equal(mind.snapshot().personal.intention.id,id);
  a.pos={x:-.3,z:0};
  mind.outcome('sidestepped',true,'walk');
  assert.equal(mind.snapshot().personal.intention.progress,1);
  await decide({type:'salute'},'secret',null,'private request',{kind:'task',steps:[{type:'salute'}]},true);
  mind.outcome('private observation',true,'salute');
  mind.restore(JSON.parse(JSON.stringify(mind.snapshot())));
  await decide({type:'wait'},'keep','continue');
  assert.equal(request.private,false);
  assert.equal(request.reflection.intention.goal,'Study the blue surface');
  assert(!JSON.stringify(request).includes('private observation'));
  await decide({type:'wait'},'',null,'What changed?',{kind:'question'});
  assert(!JSON.stringify(request).includes('private observation'));
  assert(!JSON.stringify(mind.snapshot().experience.public).includes('private observation'));
  const stranger=createExperience(peer.name,()=>now);
  stranger.restore(mind.snapshot().experience);
  assert.equal(stranger.summary(false).total,0);
  assert.equal(stranger.summary(true).verified,0);
  assert.equal(mind.snapshot(false).experience,undefined);
  // A past detour can inform the same skill after a reset. Failed attempts alone
  // cannot establish a reusable recovery or a new memory in another resident.
  const practice=createExperience(name,()=>now);
  const tryMove=(label,ok)=>practice.record({label,text:label,ok,measured:true,secret:false,plan:6,
    source:'self',type:label.split(' ')[0]});
  tryMove('approach steps',false);
  tryMove('turn_body right',true);
  assert.equal(practice.recall(false,'steps',{seen:[],hands:[]}).recoveries,undefined);
  tryMove('approach steps',true);
  practice.resetRoom();
  const learned=practice.recall(false,'steps',{seen:['steps'],hands:[]});
  assert.equal(learned.recoveries[0].method,'turn_body right');
  assert.equal(learned.trials,undefined);
  assert.equal(practice.recall(false,'draw',{seen:[],hands:[]}),undefined);
  // Do not send the resident back to the same unchanged position. A moved
  // target or resident needs a fresh observation, even after a reload.
  practice.record({type:'approach',label:'approach blue',ok:true,measured:true,secret:false,
    source:'self',text:'arrived',arrival:{x:0,z:0,range:.76}});
  const restored=createExperience(name,()=>now);
  restored.restore(JSON.parse(JSON.stringify(practice.save())));
  const near=(x,range,hidden=false)=>restored.recall(hidden,'blue',
    {seen:['blue'],hands:[],x,z:0,ranges:{blue:range}})?.alreadyNear;
  assert.deepEqual(near(0,.78),['blue']);
  assert.equal(near(0,.78,true),undefined);
  assert.equal(near(.4,.78),undefined);
  assert.equal(near(0,1.6),undefined);
  now+=91;
  assert.equal(near(0,.78),undefined);
  const loop=createExperience(name,()=>now);
  const visit=id=>loop.record({type:'approach',label:'approach '+id,ok:true,source:'self',
    secret:false,measured:true,before:{hands:[null,null]}});
  const check=hands=>loop.recall(false,'',{seen:[],hands})?.recentCircuit;
  ['Leo','Player','Leo','Player'].forEach(visit);
  assert.deepEqual(check([null,null]),['approach Player','approach Leo']);
  assert.equal(check([null,'pen']),undefined);
  now+=30;
  assert.equal(check([null,null]),undefined);
}
console.log('Personal goals, interrupted and restored requests, physical evidence, private lanes and owners passed.');
