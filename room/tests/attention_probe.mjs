// Observe decision delivery separately from what a model might choose to do.
import assert from 'node:assert/strict';
import {createMind} from '../mind.js';
const before=process.argv.includes('--before');
const output=[];
for(const audible of [false,true]){
  const a={name:'Leo',angle:0,pos:{x:0,z:0},task:true,motion:{x:0,z:1},carry:{key:'pen'}};
  const senses={visible:{},left:{},right:{holding:'pen',grip:true},motion:'active'};
  let t=0, requests=[];
  const b=createMind(a,{},{
    clock:()=>t,capture:()=>'',senses:()=>senses,emit:()=>{},act:()=>{},
    request:async(_,state)=>{requests.push({t,walking:a.task,heard:state.sounds,held:state.senses.right.holding});return {goal:'keep',action:{type:'wait'}};}
  });
  b.observe?.(senses);
  if(audible)b.sound({pos:{x:0,z:-1}},'Soft thump');
  for(let n=0;n<12;n++){t+=.1;b.tick();await Promise.resolve();}
  const noticed=requests.some(r=>r.walking&&r.heard.some(x=>x[1].includes('behind')));
  assert.equal(noticed,audible&&!before);
  assert.equal(a.carry.key,'pen');
  const during=requests.length;
  a.task=false;t+=4;b.tick();await Promise.resolve();
  output.push({audible,noticed,during,requests});
}
console.log(JSON.stringify({mode:'isolated controller, fixed wait response',output},null,2));
