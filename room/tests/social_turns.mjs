import assert from 'node:assert/strict';
import {createMind} from '../mind.js';
for(const [name,partner] of [['Leo','Nia'],['Nia','Leo']]){
  const pos={x:0,z:0},a={name,pos,angle:0},peer={pos,name:partner},player={pos,human:true};
  const calls=[],moves=[],heard=[];
  let t=0,offer,joining=false;
  const world={clock:()=>t,capture:()=>'',offerFor:()=>offer,
    senses:()=>({visible:{[partner]:{range:1}},sensedOffer:offer}),
    emit:(_,text,hidden,react,idle,depth)=>heard.push({text,hidden,react,depth}),
    act:(_,act)=>{moves.push(act);if(act.type==='accept'){offer=null;joining=a.task=true;}},
    withdraw:()=>{if(joining){joining=a.task=false;mind.outcome('Withdrew',false,'accept','withdrawn');}},
    request:(_,body)=>new Promise(resolve=>calls.push({body,resolve}))};
  const mind=createMind(a,peer,world);
  async function answer(action,extra={}){
    calls.at(-1).resolve({action,goal:'keep',...extra});
    await Promise.resolve();
  }
  offer={id:1,item:'pen',from:partner};
  mind.listen(peer,'Offer',false,true,false,false,1);mind.tick();
  offer={...offer,id:2};
  await answer({type:'accept',item:'pen',target:partner});
  assert.equal(moves.length,0);
  t+=2;
  mind.listen(peer,'New offer',false,true,false,false,2);mind.tick();
  assert.equal(calls.at(-1).body.message,'New offer');
  await answer({type:'wait'});
  t+=4;mind.tick();
  assert.equal(calls.at(-1).body.senses.sensedOffer.id,2);
  a.sight={};
  await answer({type:'accept',item:'pen',target:partner});
  assert.equal(moves.at(-1).offerId,2);
  // Routine observation and rejected drafts cannot overwrite the agreement.
  for(const choice of [{type:'wait'},null]){
    t+=3;mind.sound(peer,'impact '+t);mind.tick();
    await answer(choice);
    assert.equal(mind.snapshot().attempt.type,'accept');
  }
  t+=3;mind.sound(peer,'distant crash');mind.tick();
  await answer({type:'stop'});
  const history=mind.snapshot().lessons;
  assert.equal(history.filter(e=>e.type==='accept').length,1);
  assert.equal(history.at(-1).code,'withdrawn');
  assert.equal(moves.at(-1).type,'stop');
  a.sight=undefined;
  t+=3;mind.listen(player,'Private word?',true);mind.tick();
  await answer({type:'wait'},{reply:'Private answer',address:partner});
  assert(heard.at(-1).hidden&&!heard.at(-1).react);
  t+=3;mind.listen(player,'What did you reply?',true);mind.tick();
  assert.equal(calls.at(-1).body.lastSpoken,'Private answer');
  await answer({type:'wait'});
  for(const topic of ['Rain','Snow']){
    t+=3;mind.listen(player,topic+' today?',true);mind.tick();
    await answer({type:'wait'},{reply:'Perhaps'});
  }
  t+=3;mind.listen(player,'Which private word?',true);mind.tick();
  assert.deepEqual(calls.at(-1).body.recalledTurn,{heard:'Private word?',said:'Private answer'});
  await answer({type:'wait'});
  t+=3;mind.listen(player,'Which private word?');mind.tick();
  assert(!JSON.stringify(calls.at(-1).body).includes('Private answer'));
  await answer({type:'wait'});
  t+=3;mind.listen(player,'Ask your friend');mind.tick();
  assert(!JSON.stringify(calls.at(-1).body).includes('Private answer'));
  await answer({type:'wait'},{reply:'What do you think?',address:partner});
  assert(heard.at(-1).react&&!heard.at(-1).hidden);
  t+=3;mind.listen(peer,'About what?',false,true,false,false,undefined,2);mind.tick();
  await answer({type:'wait'},{reply:'Which one?'});
  assert.equal(heard.at(-1).depth,3);
  assert(!heard.at(-1).react);
  // In a duet the listener may engage with a statement, without a question
  // mark or a predetermined conversation length. A burst keeps both lines.
  t+=3;mind.listen(peer,'I changed my mind.',false,true,false,false,undefined,4);
  t+=.4;mind.listen(peer,'It looks different here.',false,true,false,false,undefined,5);mind.tick();
  const latest=calls.at(-1).body;
  assert.equal(latest.message,'It looks different here.');
  assert.equal(latest.heardAt,t);
  assert(latest.dialogue.some(([who,s])=>who===partner&&s==='I changed my mind.'));
  assert(!JSON.stringify(latest.dialogue).includes('Private answer'));
  await answer({type:'wait'},{dialogue:true,reply:'Tell me more.'});
  assert(heard.at(-1).react);
  assert.equal(heard.at(-1).depth,6);
  t+=3;mind.listen(peer,'I need time.',false,true);mind.tick();
  const before=heard.length;
  await answer({type:'wait'},{dialogue:true,reply:''});
  assert.equal(heard.length,before);
  t+=6;mind.tick();
  assert.equal(calls.at(-1).body.mode,'self');
  const count=heard.length;
  mind.listen(peer,'A moment please.',false,true);
  await answer({type:'wait'},{reply:'Interrupted observation.'});
  assert.equal(heard.length,count);
  t+=1;mind.tick();
  assert.equal(calls.at(-1).body.message,'A moment please.');
  await answer({type:'wait'});
  t+=3;mind.listen(peer,'The window faces north.',false,true);mind.tick();
  t+=1;mind.listen(player,'What did you just hear?');mind.tick();
  const interrupted=calls.at(-1).body;
  assert.equal(interrupted.mode,'room');
  assert(interrupted.dialogue.some(([who,line])=>who===partner&&line==='The window faces north.'));
  assert(!JSON.stringify(interrupted.dialogue).includes('Private answer'));
  assert(interrupted.memory.some(s=>s.includes(partner+': The window faces north.')));
  assert(!JSON.stringify(interrupted).includes('Private word?'));
  await answer({type:'wait'});
}
console.log('Offer identity, sensory updates, withdrawal attribution, conversation limits and private scope passed.');
