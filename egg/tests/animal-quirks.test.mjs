// Two old faults of the animals: a hungry Milo never looked for food because he trusts You from the start,
// and the sleep of hens and the cock rose every night and never fell again.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as E from '../web/engine.js'
import {animalCommand,stepAnimals} from '../web/animals.js'
import {read} from '../web/world/animal-ai.js'
import {land} from '../web/places.js'

const json=v=>JSON.parse(JSON.stringify(v))
const world=(hour=12)=>{const s=E.createWorld();s.settings={auto:false};s.sky.sync=false;s.sky.rate=1;s.sky.hour=hour;s.sky.weather='clear';return s}
const only=(s,...kinds)=>{s.wildlife.list=s.wildlife.list.filter(a=>kinds.includes(a.kind));return s.wildlife.list}
const run=(s,seconds,each)=>{for(let t=0;t<seconds;t+=.5){s.time+=.5;stepAnimals(s,.5);each?.()}}
const put=(s,id,x,z,more={})=>s.items[id]={x,y:.05,z,vx:0,vy:0,vz:0,...more}
const alone=(hunger=70)=>{const s=world(),[dog]=only(s,'dog');dog.hunger=hunger;for(const id of ['apple','orange','egg'])if(s.items[id])s.items[id].hidden=1e9;return {s,dog}}
const thirst=(s,a,n)=>{s.worldSim={version:1,animalAi:{version:1,byId:{[a.id]:{thirst:n,lastChoice:null,holdS:0}}}}}

test('a hungry Milo walks to food and eats it, and still trusts You',()=>{
  const {s,dog}=alone();put(s,'egg',dog.x+3,dog.z);assert.equal(dog.trust.You,1.25);const seen=new Set()
  run(s,10,()=>seen.add(dog.mode));assert.ok(seen.has('sniff'));assert.ok(s.items.egg.hidden>s.time,'the egg was eaten');assert.ok(dog.hunger<50)
  assert.equal(dog.trust.You,1.25);assert.equal(dog.mode,'rest');assert.equal(dog.walk,0)
})

test('food that You set down for a hungry Milo is eaten where it lies',()=>{
  const {s,dog}=alone();s.pantry.egg=1;s.people.You.x=dog.x+1;s.people.You.z=dog.z
  assert.ok(animalCommand(s,'You',{action:'feed',animal:dog.id,food:'egg'}).ok);run(s,10);assert.ok(dog.hunger<50);assert.equal(s.wildlife.feed[0].available,false)
})

test('a Milo who is not hungry, and a hungry one without food, rest as before',()=>{
  for(const hunger of [24,90]){
    const {s,dog}=alone(hunger),from=[dog.x,dog.z];if(hunger===24)put(s,'egg',dog.x+3,dog.z)
    run(s,20,()=>assert.ok(['stand','rest'].includes(dog.mode),dog.mode));assert.deepEqual([dog.x,dog.z],from)
  }
})

test('a call, a word and a throw come before food',()=>{
  const near=(act,seconds)=>{const {s,dog}=alone(100);s.people.You.x=dog.x+1;s.people.You.z=dog.z;put(s,'egg',dog.x-2,dog.z);act(s,dog);run(s,seconds);assert.ok(!(s.items.egg.hidden>s.time));return dog}
  assert.equal(near((s,d)=>animalCommand(s,'You',{action:'call',animal:d.id}),9).mode,'follow')
  for(const word of ['sit','down','stay'])assert.equal(near((s,d)=>animalCommand(s,'You',{action:'tell',animal:d.id,word}),30).mode,word)
  assert.notEqual(near((s,d)=>animalCommand(s,'You',{action:'tell',animal:d.id,word:'fetch'}),30).mode,'sniff')
  assert.equal(near((s,d)=>put(s,'ball',d.x+3,d.z,{vx:2}),.5).fetching,'ball')
})

test('food in the house, or in somebody\'s hand, is no food for Milo and does not keep him from the water',()=>{
  const {s,dog}=alone(100),r=Math.hypot(dog.x,dog.z),in_=(land.shell-1)/r;put(s,'apple',dog.x*in_,dog.z*in_)
  const nia=s.people.Nia;nia.x=dog.x+2;nia.z=dog.z;nia.held='egg';put(s,'egg',nia.x-.4,nia.z)
  const from=[dog.x,dog.z];run(s,20);assert.deepEqual([dog.x,dog.z],from);assert.equal(nia.held,'egg');assert.equal(dog.hunger,100)
  thirst(s,dog,60);run(s,40);assert.ok(read(s.worldSim.animalAi,dog.id).thirst<10)
})

test('food at somebody\'s feet waits until there is room, without Milo running about',()=>{
  const {s,dog}=alone(),you=s.people.You;you.x=dog.x+2;you.z=dog.z;put(s,'egg',you.x+.1,you.z);const from=[dog.x,dog.z]
  run(s,10);assert.deepEqual([dog.x,dog.z],from);you.x+=3;run(s,10);assert.ok(dog.hunger<50)
})

test('the sleep of hens and the cock rises at night and is gone again during the day',()=>{
  const s=world(21),list=only(s,'hen','cock'),hours=(from,n)=>{for(let h=0;h<n;h+=.25){s.sky.hour=(from+h)%24;run(s,15)}}
  for(let d=0;d<7;d++){
    hours(21,8);for(const a of list)assert.ok(a.sleep>10&&a.sleep<40,a.id+' in the night '+a.sleep)
    hours(5.75,14.5);for(const a of list)assert.ok(a.sleep<1,a.id+' in the evening '+a.sleep)
  }
})

test('an old save with worn-out hens loads as it is and recovers, and the same start gives the same end',()=>{
  const old=json(world());for(const a of old.wildlife.list)a.sleep=100
  const s=E.upgrade(json(old)),t=E.upgrade(json(old));assert.ok(s.wildlife.list.every(a=>a.sleep===100))
  s.sky.hour=t.sky.hour=12;run(s,60);run(t,60);assert.deepEqual(json(s.wildlife),json(t.wildlife))
  for(const a of s.wildlife.list)if(a.kind==='hen'||a.kind==='cock')assert.ok(a.sleep<98)
})
