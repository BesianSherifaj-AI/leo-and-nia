import assert from 'node:assert/strict';
import {createMind} from '../mind.js';

let slowdowns=0, time=0, requests=[], calls=[], said=[];
const a={name:'Leo',angle:0,pos:{x:0,z:0}}, peer={name:'Nia',pos:{x:2,z:1}};
const player={name:'Player',human:true,pos:{x:0,z:12}};
const world={
  clock:()=>time,
  slowForSenses:()=>slowdowns++,
  capture:()=> 'current JPEG',
  senses:()=>({visible:{},blocked:'shin'}),
  act:(_,c)=>calls.push(c),
  emit:(_,text,secret,react)=>said.push({text,secret,react}),
  request:(route,state,signal)=>new Promise(resolve=>requests.push({route,state,signal,resolve}))
};
const mind=createMind(a,peer,world);
const answer=async (action,reply='',goal='')=>{
  requests.at(-1).resolve({action,reply,goal,see:'egg'});
  await Promise.resolve();
};
const sit={type:'posture',posture:'sit'};
assert.equal(mind.listen(player,'outside hearing'),false);
mind.sound(player,'distant');
assert.equal(mind.snapshot().historyCount,0);
mind.tick();
assert.equal(requests[0].state.mode,'self');
assert.equal(requests[0].state.senses.blocked,'shin');
assert.equal(mind.listen(player,'walk forward secret987',true),true);
assert.equal(requests[0].signal.aborted,true);
await answer(sit,'stale reply');
assert.equal(calls.length,0);
mind.tick();
assert.equal(requests[1].state.mode,'private');
await answer({type:'wait'},'I decline secret987','secret987');
assert.deepEqual(calls,[{type:'wait'}]);
assert.equal(a.lastEye,'current JPEG');
assert.equal(said[0].secret,true);
assert.equal(mind.listen(peer,'Did you say something?'),true);
mind.tick();
assert.equal(requests[2].state.mode,'peer');
assert.equal(JSON.stringify(requests[2].state).includes('secret987'),false);
await answer(sit,'Hello');
assert.deepEqual(said[1],{text:'Hello',secret:false,react:false});
assert.deepEqual(calls[1],sit);
player.pos.z=1;
mind.listen(player,'walk backward');
const saved=mind.snapshot();
mind.reset();
assert.equal(a.lastEye,null);
assert.equal(mind.snapshot().historyCount,0);
assert.equal(mind.snapshot(false).inbox,undefined);
time=12;
mind.restore(saved);
mind.tick();
assert.match(requests.at(-1).state.message,/walk backward/);
time+=5.2;
await answer(sit,'expired');
assert.equal(mind.snapshot().expired,1);
assert.equal(slowdowns,1);
assert.equal(calls.length,2);
assert.equal(mind.snapshot().inbox.length,1);
time+=1;
mind.tick();
mind.reset();
await answer(sit,'cancelled by reset');
assert.equal(mind.snapshot().historyCount,0);
assert.equal(calls.length,2);
mind.suspend();
mind.listen(player,'remember code graphite');
mind.tick();
assert.equal(mind.busy,false);
mind.refresh();
mind.tick();
await answer({type:'wait'},'Graphite.');
for(let j=0;j<1200;j++){
  time+=.01;
  mind.event('contact '+j);
}
mind.listen(player,'What code did I mention?');
mind.tick();
assert.ok(requests.at(-1).state.memory.some(line=>line.includes('graphite')));
await answer({type:'wait'});
assert.equal(mind.snapshot().history.filter(e=>e.kind==='chat').length,3);
assert.ok(mind.snapshot().historyCount<460);
assert.equal(mind.snapshot(false).history.length,12);
console.log('Mind isolation, cancellation, age gates, persistence, recall and command independence passed');

// A burst can arrive on one frame. It must preserve human order, never
// use the next question as a memory and never leak private words aloud.
mind.reset();
mind.listen(peer,'Are you there?');
mind.tick();
const stale=requests.at(-1);
mind.listen(player,'first public');
mind.listen(player,'second private cobalt',true);
mind.listen(player,'third public');
assert.equal(stale.signal.aborted,true);
stale.resolve({action:sit,reply:'late'});
await Promise.resolve();
for(const [idx,text] of ['first public','second private cobalt','third public','Are you there?'].entries()){
  time+=.1;
  mind.tick();
  const {state}=requests.at(-1);
  assert.equal(state.message,text);
  assert.equal(state.mode,['room','private','room','peer'][idx]);
  assert.equal(mind.snapshot(false).queued,Math.max(0,3-idx));
  assert.ok(!JSON.stringify(state.memory).includes('cobalt'));
  if(idx<2)assert.ok(!JSON.stringify(state.memory).includes('third public'));
  await answer({type:'wait'},idx===1?'cobalt':'reply '+idx);
}
assert.equal(mind.snapshot().inbox.length,0);
assert.ok(!said.some(s=>s.text==='late'||(s.text==='cobalt'&&!s.secret)));
mind.listen(player,'try again');
mind.tick();
requests.at(-1).resolve(Promise.reject(new Error('Resident is busy')));
await new Promise(resolve=>setImmediate(resolve));
assert.equal(mind.snapshot().queued,1);
const sent=requests.length;
time+=.16;
mind.tick();
assert.equal(requests.length,sent,'busy resident respects backoff');
time+=.50;
mind.tick();
assert.equal(requests.length,sent+1,'retry exactly once after 650 ms');
assert.equal(requests.at(-1).state.message,'try again');
await answer({type:'wait'});
assert.equal(mind.snapshot().queued,0);
console.log('Human FIFO, privacy, peer interruption and busy retry passed');

mind.reset();
mind.listen(player,'Try passing the amber fruit to Nia',true);
mind.tick();
await answer({type:'walk',forward:1,right:0});
mind.outcome('Right shin blocked after 0 m.',false,'walk');
for(let i=0;i<600;i++){time+=.1;mind.event('sensor '+i);}
const learned=mind.snapshot();
assert.equal(learned.lessons.length,1);
mind.restore(learned);
mind.listen(player,'Pass the amber fruit to Nia',false);
mind.tick();
assert.deepEqual(requests.at(-1).state.lessons,[]);
await answer({type:'wait'});
mind.listen(player,'Try passing the amber fruit again',true);
mind.tick();
assert.match(requests.at(-1).state.lessons.join(' '),/shin blocked/);
await answer({type:'offer_apple'});
mind.outcome('Confirmed independent grip',true,'offer_apple');
assert.equal(mind.snapshot().lessons.at(-1).ok,true);
mind.reset();
assert.deepEqual(mind.snapshot().lessons,[]);
console.log('Failed action recall, privacy, persistence, confirmation and reset passed');
