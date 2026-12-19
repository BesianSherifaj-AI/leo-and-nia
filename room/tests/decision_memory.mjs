// Inject test replies only into one isolated journal. No real room or AI.
import assert from 'node:assert/strict';
import {createMind} from '../mind.js';
const a={name:'Leo',angle:0,pos:{x:0,z:0}}, peer={name:'Nia',pos:{x:2,z:1}};
const player={human:true,pos:{x:0,z:1}};
let time=0,next,held=null,request;
const mind=createMind(a,peer,{
  clock:()=>time, capture:()=>'', senses:()=>({visible:{},right:{holding:held,grip:!!held}}),
  act:()=>{}, emit:()=>{}, request:async(_,state)=>{request=state;return next;}
});
const goal={kind:'task',visit:'You',item:'apple',recipient:'Nia',confidence:.95,correction:true};
async function take(text,type,target,slots=goal,secret=true){
  time+=3;
  if(text)assert(mind.listen(player,text,secret));
  next={goal:'',action:{type,target},decision:{slots,pursue:true},reply:'',see:''};
  mind.tick();await Promise.resolve();
  assert.equal(mind.snapshot().action.type,type);
}
const finish=(type,ok=true,code)=>mind.outcome('observed',ok,type,code);
await take('Private walk abc654','approach','Nia',{...goal,correction:false,visit:'Nia'});
await take('No, me first','approach','You');
finish('approach');
assert.deepEqual(mind.snapshot().objective.events.map(e=>e.target),['You']);
let saved=mind.snapshot();
mind.reset();mind.restore(saved);
assert.equal(mind.snapshot().objective.latest,'No, me first');
await take('','pickup','apple');held='apple';finish('pickup');
await take('','offer','Nia');held=null;finish('offer',false,'dropped');
assert(!mind.snapshot().objective.closed);
assert.equal(mind.snapshot().verifiedRepairs,0);
await take('','pickup','apple');held='apple';finish('pickup');
await take('','offer','Nia');finish('offer',true,'completed');held=null;
assert.equal(mind.snapshot().verifiedRepairs,1);
assert(mind.snapshot().objective.verified);
await take('Room request','approach','You',{...goal,correction:false},false);
assert(!JSON.stringify(request).includes('abc654'));assert(!request.repairs);
finish('approach');
await take('','pickup','apple');finish('pickup');
await take('','offer','Nia');finish('offer',false,'unheard');
assert(!mind.snapshot().objective.closed);
await take('','offer','Nia');finish('offer',false,'declined');
assert(mind.snapshot().objective.closed && !mind.snapshot().objective.verified);
assert.equal(mind.snapshot().verifiedRepairs,0);
assert.equal(mind.snapshot().repairs[1].length,1);
mind.clearObjectives();assert.deepEqual(mind.snapshot().objectives,[null,null]);
assert.equal(mind.snapshot().repairs[1].length,1);
mind.reset();assert.deepEqual(mind.snapshot().repairs,[[],[]]);
console.log('Journal restore, drop, retry, verified correction, privacy, refusal and resets pass.');
