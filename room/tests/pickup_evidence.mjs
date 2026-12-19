import assert from 'node:assert/strict';
import {createMind} from '../mind.js';

for(const name of ['Leo','Nia']){
  const pos={x:0,z:0},peer={name:name==='Leo'?'Nia':'Leo',pos},human={pos,human:true};
  const a={name,pos,angle:0};
  let time=0,action,step,emitted=[];
  const slots={kind:'task',steps:[{type:'pickup',target:'pen'}],item:'pen'};
  const mind=createMind(a,peer,{clock:()=>time,act(){},capture:()=>'',emit:(_,v)=>emitted.push(v),
    senses:()=>({visible:{pen:{eyes:'LR'},eraser:{eyes:'LR'}},...a.sensation}),
    request:async(_,req)=>{step=req;return {decision:{slots,pursue:true},action,reply:'Already holding the pen.'};}});
  mind.listen(human,'Pick up the pen');
  async function attempt(target,holding,grip,shared=false){
    a.sensation={right:{grip:false,holding:null}};
    action={type:'pickup',target};
    time+=3;mind.tick();await Promise.resolve();
    assert.equal(mind.snapshot().attempt.target,target);
    a.sensation={right:{holding,grip,shared}};
    mind.outcome('Standing with '+target,true,'pickup');
  }
  // The intended object appears in the same view as the actual held object.
  await attempt('pen','eraser',true);
  assert.equal(mind.snapshot().objective.events.at(-1).code,'grip-mismatch');
  await attempt('pen','pen',false);
  await attempt('pen','pen',true,true);
  assert.equal(mind.snapshot().personal.verified,0);
  assert(!mind.snapshot().objective.closed);
  // A real grip on the wrong object cannot fulfill the request either.
  await attempt('eraser','eraser',true);
  assert.equal(mind.snapshot().objective.step,0);
  assert(!emitted.length);
  mind.restore(JSON.parse(JSON.stringify(mind.snapshot())));
  await attempt('pen','pen',true);
  assert.equal(step.objective.step,0);
  assert(mind.snapshot().objective.verified);
  assert.equal(mind.snapshot().experience.public.lessons.find(l=>l.action==='pickup pen').successes,1);
  assert.deepEqual(emitted,['Standing with pen']);
  mind.listen(human,'Release the pen');time+=3;
  slots.steps=[{type:'hand',item:'pen'}];
  action={type:'hand',side:'right',releaseIntent:true,fingers:[0,0,0,0,0]};
  mind.tick();await Promise.resolve();
  assert(!mind.snapshot().objective.closed);
  a.hands={right:{releaseMotion:{}}};a.task=true;
  a.sensation={right:{grip:false,holding:'pen'}};
  time+=3;mind.tick();
  assert(!mind.snapshot().objective.closed);
  a.task=false;a.hands.right.releaseMotion=null;
  a.sensation.right.holding=null;
  mind.outcome('Hand no longer supports pen',true,'hand','released');
  assert(mind.snapshot().objective.verified);
}
console.log('Only the requested object with observed sole grip confirmed the player request.');
