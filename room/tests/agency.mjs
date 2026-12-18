import assert from 'node:assert/strict';
import {createMind} from '../mind.js';
for(const name of ['Nia','Leo']){
  const other=name==='Nia'?'Leo':'Nia';
  const pos={x:0,z:0},human={human:true,pos};
  const a={pos,name,angle:0},peer={pos,name:other};
  let at=0,seen={pen:{eyes:'R',point:[.3,.1,.4]}},requests=[],actions=[];
  const m=createMind(a,peer,{clock:()=>at,emit(){},capture:()=> 'data:image/jpeg;base64,QQ==',
    senses:()=>({visible:seen}),request:(_,req,signal)=>new Promise(resolve=>requests.push({req,signal,resolve})),
    act:(_,action)=>actions.push(action)});
  const answer=async(action,goal='keep')=>{requests.at(-1).resolve({action,goal});await Promise.resolve()};
  m.listen(human,'private-indigo',true);m.tick();
  await answer({type:'approach',target:'You'},'private objective');a.task=true;
  const before=m.snapshot();
  for(const text of [other+', pick up the pen',other+'. Go', 'Hey '+other+', give the apple to '+name]){
    m.listen(human,text);m.tick();
    const b=m.snapshot();
    assert.equal(b.queued,0);assert.equal(b.goal,before.goal);assert.deepEqual(b.attempt,before.attempt);
    assert.equal(b.history.at(-1).overheard,true);assert.equal(b.secret,true);
  }
  assert.equal(requests.length,1);
  m.restore(m.snapshot());at=3;seen={};m.listen(human,'Where was it?',true);m.tick();
  assert.deepEqual(requests.at(-1).req.visualMemory,[{id:'pen',eyes:'R',secondsAgo:3,pointThen:[.3,.1,.4]}]);
  await answer({type:'wait'});at++;
  m.listen(human,name+', where?',false);m.tick();
  const publicReq=requests.at(-1);
  assert.equal(publicReq.req.visualMemory.length,0);assert(!JSON.stringify(publicReq.req).includes('private-indigo'));
  await answer({type:'wait'});assert.equal(m.snapshot().secret,true);
  m.outcome('arrived',true,'approach');m.outcome('duplicate',true,'approach');
  assert.equal(m.snapshot().lessons.length,1);
  a.task=false;m.listen(human,'Leo and Nia, pick it up');m.tick();
  const stale=requests.at(-1);m.listen(human,'Actually, stop');assert(stale.signal.aborted);
  stale.resolve({action:{type:'pickup',target:'pen'}});await Promise.resolve();
  m.tick();assert.equal(requests.at(-1).req.message,'Actually, stop');await answer({type:'stop'});
  assert(!actions.some(c=>c.type==='pickup'));assert.equal(m.snapshot(false).visuals,undefined);
  m.listen(human,'Can either of you see it?');m.tick();
  assert.equal(requests.at(-1).req.message,'Can either of you see it?');await answer({type:'wait'});
  assert(!m.listen({human:true,pos:{x:0,z:9}},name+', come here'));
  m.reset();assert.equal(m.snapshot().visuals.length,0);
}
console.log('Both residents passed named, joint, open, private, range, visual recall, interruption, stale decision and outcome tests');
