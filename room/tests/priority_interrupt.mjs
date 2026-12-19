import assert from 'node:assert/strict';
import {createMind} from '../mind.js';
for(const name of ['Leo','Nia'])for(const hidden of [false,true]){
  const pos={x:0,z:0},a={name,pos,angle:0},peer={pos,name:name==='Leo'?'Nia':'Leo'},player={pos,human:true};
  let t=0,offers=false,grip=false;
  const requests=[],moves=[];
  const mind=createMind(a,peer,{
    clock:()=>t,capture:()=>'',emit(){},
    senses:()=>({visible:{},right:{grip,holding:grip?'pen':null},sensedOffer:offers?{from:peer.name,item:'apple'}:null}),
    act:(_,action)=>{moves.push(action.type);if(action.type==='pickup')a.task=true;if(action.type==='stop')a.task=false;},
    request:(_,data)=>new Promise(resolve=>requests.push({data,resolve}))
  });
  const slots={kind:'task',item:'pen',steps:[{type:'pickup',target:'pen'}]};
  const answer=async(action,chosen=slots)=>{
    requests.at(-1).resolve({action,decision:{slots:chosen},goal:'keep'});
    await Promise.resolve();
  };
  // Both a pre-queued message and chatter arriving during inference.
  mind.listen(peer,'I found a ball');
  mind.listen(player,'Pick up the pen',hidden);mind.tick();
  mind.listen(peer,'Come play');
  await answer({type:'pickup',target:'pen'});
  assert.deepEqual(moves,['pickup']);
  offers=true;t+=2;
  mind.sound(peer,'Soft thump');mind.listen(peer,'Catch this');mind.tick();
  assert.equal(requests.length,1);
  assert.equal(mind.snapshot().attempt.type,'pickup');
  // A public question may be answered, but even a bad motor suggestion from
  // that turn must not replace the action that is awaiting a grip reading.
  mind.listen(player,'What can you see?');mind.tick();
  if(hidden)assert(!JSON.stringify(requests.at(-1).data).includes('Pick up the pen'));
  await answer({type:'approach',target:'ball'},{kind:'question'});
  assert.deepEqual(moves,['pickup','wait']);
  assert.equal(mind.snapshot().attempt.type,'pickup');
  a.task=false;grip=true;mind.outcome('Confirmed pen grip',true,'pickup');
  assert(mind.snapshot().objectives[+hidden].verified);
  grip=false;t+=3;
  mind.listen(player,'Pick up the pen',hidden);mind.tick();
  await answer({type:'pickup',target:'pen'});
  t+=91;mind.tick();
  assert.equal(moves.at(-1),'stop');
  const objective=mind.snapshot().objectives[+hidden];
  assert.equal(objective.events.at(-1).code,'timeout');
  assert(!objective.closed);
  mind.listen(player,'Go ahead',hidden);mind.tick();
  assert(mind.busy);
  const count=requests.length;
  mind.listen(player,'Stop now.',hidden);mind.tick();
  assert(!mind.busy&&requests.length===count);
  assert.equal(moves.at(-1),'stop');
  await answer({type:'pickup',target:'pen'});
  assert.equal(moves.at(-1),'stop');
  assert.equal(mind.snapshot().queued,0);
  assert.equal(mind.snapshot().objectives[+hidden].reason,'cancelled');
  mind.listen(player,'Do not stop.',hidden);mind.tick();
  assert(mind.busy);mind.cancel();
}
console.log('Peer messages, sounds, offers, questions, bounded timeout and explicit cancellation passed.');
{
  const health=[],pos={x:0,z:0},a={name:'Nia',pos,angle:0,evolution:{outcome(){},health:(...args)=>health.push(args)}};
  let time=0,n=0;
  const mind=createMind(a,{name:'Leo',pos},{clock:()=>time,capture:()=>'',senses:()=>({visible:{}}),
    act(){},request:async()=>{
      if(++n===1)throw Error('Resident is busy');
      return {action:{type:'press_button',side:'right'},decision:{slots:{kind:'task',steps:[{type:'press_button'}]}}};
    }});
  mind.listen({human:true,pos},'press the button',true);
  mind.tick();await Promise.resolve();
  assert.equal(health.length,0);
  assert.equal(mind.snapshot().queued,1);
  time=.7;mind.tick();await Promise.resolve();
  assert.equal(n,2);
  time=1.7;mind.sound({pos},'Soft thump');mind.tick();
  assert.equal(n,2);
  mind.outcome('Felt the switch depress.',true,'press_button');
  assert(mind.snapshot().objective.verified);
}
