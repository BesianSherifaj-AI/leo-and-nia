import assert from 'node:assert/strict';
import {createMind} from '../mind.js';

for(const name of ['Leo','Nia']){
  const pos={x:0,z:0}, player={pos,human:true};
  const a={name,pos,angle:0,distance:0},peer={name:name==='Leo'?'Nia':'Leo',pos};
  const requests=[],moves=[];
  let time=0,answer,visible={};
  const mind=createMind(a,peer,{
    clock:()=>time, capture:()=>'', emit:()=>{},
    senses:()=>({visible}),act:(_,action)=>moves.push(action),
    request:async(_,request)=>{requests.push(request);return answer;}
  });
  async function take(action,params={}){
    time+=3;
    answer={action,...params};
    mind.tick();await Promise.resolve();
    assert.deepEqual(moves.at(-1),action);
    return requests.at(-1);
  }
  const rest={type:'wait'}, idle='I am waiting for '+peer.name;
  await take(rest,{goal:idle,reply:idle});
  mind.listen(peer,'I am waiting for '+name,false,true,false,true);
  const hearing=await take(rest,{goal:idle});
  assert.equal(hearing.mode,'peer');
  assert.equal(hearing.message,'I am waiting for '+name);
  const fresh=await take(rest);
  assert.equal(fresh.goal,'');
  assert(!fresh.lastAction&&!fresh.memory.some(line=>line.includes('waiting')));
  assert.equal(fresh.experience.choices['at rest'],2);
  assert.equal(fresh.experience.similarViewSeconds,6);
  // No forced exit even after many decisions to rest.
  for(let i=0;i<18;i++)await take(rest,{goal:idle});
  assert(moves.every(m=>m.type==='wait'));
  const saved=mind.snapshot();
  assert.equal(saved.glimpses[0].length,16);
  assert.equal(saved.history.filter(e=>e.kind==='chat').length,2);
  time+=100;
  mind.restore(saved);
  visible={pen:{eyes:'LR',point:[.1,.3,.4]}};
  const explore=await take({type:'turn',yaw:70});
  assert.deepEqual(explore.experience.newToRecentView,['pen']);
  assert.equal(explore.experience.similarViewSeconds,0);
  assert(explore.experience.secondsSampled<46);
  a.angle=-Math.PI/2;a.distance=1.1;
  const walking=await take({type:'walk',forward:1,right:0});
  assert.equal(walking.experience.metresTravelled,1.1);
  assert(!walking.experience.directionsNotRecentlyFaced.includes('left'));
  const slots={kind:'task',item:'pen'};
  mind.listen(player,'Pick up the pen');
  await take(rest,{goal:'watch',decision:{slots,pursue:false}});
  assert(!mind.snapshot().objective.closed);
  const retry=await take(rest);
  assert.equal(retry.intent,'Pick up the pen');
  assert(!retry.objective.closed);
  mind.listen(player,'Pick up the pen');
  await take({type:'posture',posture:'stand'},{decision:{slots,pursue:true}});
  assert(!mind.snapshot().objective.closed);
  const reconsider=await take({type:'turn',yaw:45},{decision:{slots,pursue:false}});
  assert.equal(reconsider.intent,'Pick up the pen');
  assert(!mind.snapshot().objective.closed);
  mind.listen(player,'Cancel');
  await take({type:'stop'},{decision:{slots:{kind:'cancel'}}});
  assert(mind.snapshot().objective.closed&&!mind.snapshot().objective.verified);
  assert.equal(mind.snapshot().objective.reason,'cancelled');
  mind.roomReset();
  assert.deepEqual(mind.snapshot().glimpses,[[],[]]);
  visible={apple:{eyes:'R'}};
  mind.listen(player,'Private conversation',true);
  await take(rest);
  visible={};
  await take(rest);
  mind.listen(peer,'Have you moved?');
  const publicTurn=await take(rest);
  assert(!JSON.stringify(publicTurn).includes('apple'));
  assert.equal(publicTurn.experience.secondsSampled,0);
  mind.reset();
  assert.deepEqual(mind.snapshot().glimpses,[[],[]]);
}
console.log('Both residents retain voluntary rest, fresh observations, privacy and player cancellation.');
