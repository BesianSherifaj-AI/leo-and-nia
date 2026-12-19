import assert from 'node:assert/strict';
import {roleMemory,syncRoles,roles} from '../roleMemory.js';
import {createMind} from '../mind.js';

const report=(turn,note='picture',owner='Leo')=>({
  turn,grounded:true,model:'evolution-'+owner.toLowerCase(),budget:8192,reserve:1536,
  roles:Object.fromEntries(roles.map(k=>[k,{note:k+' '+note,ms:123,tokens:456}]))
});
const action={type:'look'},senses={visible:{apple:{eyes:'L'}},left:{grip:true,holding:'pen'}};
const l=roleMemory('Leo'),n=roleMemory('Nia');
l.accept(true,report(1,'private-blue'),action,senses);
const partial=report(1);
delete partial.roles.movement;
assert.throws(()=>l.accept(false,partial,action,senses));
assert.throws(()=>l.accept(false,report(2),action,senses));
assert.throws(()=>n.accept(false,report(1),action,senses));
assert.equal(l.view(false).turn,1);
for(let i=1;!l.due()&&i<=12;i++){
  l.accept(false,report(i,'word '.repeat(20)),action,senses);
  n.accept(false,report(i,'word '.repeat(20),'Nia'),action,senses);
}
assert(l.due()&&n.due());
const pair=[l,n].map(memory=>({brain:{get needsCompression(){return memory.due()},compress:memory.compact}}));
pair[1].brain.busy=true;
assert.equal(syncRoles(pair,8),'draining');
assert.equal(l.status(false).cycles,0);
pair[1].brain.busy=false;
assert.equal(syncRoles(pair,9),'compressed');
assert.equal(syncRoles(pair,10),'ready');
for(const brain of [l,n]){
  assert.equal(brain.status(false).cycles,1);
  assert.equal(brain.status(false).lastSync,9);
  assert(Math.max(...Object.values(brain.status(false).stored))<=800);
  assert(!JSON.stringify(brain.view(false)).includes('private-blue'));
  assert(brain.view(false).notes.self.at(-1).includes('pen'));
}
const reload=roleMemory('Leo');
reload.restore(JSON.parse(JSON.stringify(l.save())));
assert.deepEqual(reload.view(true),l.view(true));
assert.deepEqual(reload.view(false),l.view(false));
n.restore(l.save());
assert.equal(n.view(false).turn,1);
assert.equal(n.view(true).turn,1);
// Superseded, failed or stale calls cannot leave one role ahead of another.
const a={name:'Leo',pos:{x:0,z:0},profile:{thinking:'evolution-leo',vision:'evolution-leo'}};
let replies=[],t=0,moves=0;
const mind=createMind(a,{name:'Nia'},{clock:()=>t,senses:()=>({visible:{}}),capture:()=>'',act:()=>moves++,
  request:(_,req)=>new Promise(resolve=>replies.push({resolve,req}))});
const turn=async data=>{replies.at(-1).resolve({action,consultation:data});await Promise.resolve()};
mind.tick();mind.suspend();await turn(report(1));mind.refresh();
mind.tick();t+=6;await turn(report(1));mind.refresh();
mind.tick();await turn(partial);mind.refresh();
assert.equal(moves,0);assert.equal(mind.snapshot().roleMemory.lanes[0].turn,0);
mind.tick();await turn(report(1));
assert.equal(moves,1);assert.equal(mind.snapshot().roleMemory.lanes[0].turn,1);
console.log('Passed paired drain, synchronized compression, reload, privacy, cancellation, stale and partial turns');
