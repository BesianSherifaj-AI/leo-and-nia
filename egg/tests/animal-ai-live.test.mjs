// The needs of world/animal-ai.js at work in the real animals: where they drink, take cover and roost,
// whom they never move, and that a broken save stops nobody.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as E from '../web/engine.js'
import {animalCommand,initAnimals,stepAnimals} from '../web/animals.js'
import {mend,read,step} from '../web/world/animal-ai.js'
import {land,pond,treeHidden,trees} from '../web/places.js'
import {solidAt} from '../web/grid.js'
import {roofed} from '../web/senses.js'

const json=v=>JSON.parse(JSON.stringify(v))
const world=(hour=12,weather='clear')=>{const s=E.createWorld();s.settings={auto:false};s.sky.sync=false;s.sky.rate=1;s.sky.hour=hour;s.sky.weather=weather;return s}
const only=(s,...kinds)=>{s.wildlife.list=s.wildlife.list.filter(a=>kinds.includes(a.kind));return s.wildlife.list}
const run=(s,seconds,each)=>{for(let t=0;t<seconds;t+=.5){s.time+=.5;stepAnimals(s,.5);each?.()}}
const thirst=(s,thirst,lastChoice=null)=>{s.worldSim={version:1,animalAi:{version:1,byId:Object.fromEntries(s.wildlife.list.map(a=>[a.id,{thirst,lastChoice,holdS:0}]))}}}
const mine=(s,a)=>read(s.worldSim.animalAi,a.id)
const shore=a=>Math.hypot(a.x-pond.x,a.z-pond.z)-pond.r
const underTree=(s,a)=>trees.some((t,i)=>!treeHidden(s,i)&&Math.hypot(t.x-a.x,t.z-a.z)<1.45)
// Three blocks high is taller than any animal here looks over.
const wall=(s,x,z)=>{for(let y=0;y<3;y++)s.grid.cells[[Math.floor(x*2),y,Math.floor(z*2)]]=['stone',0]}
const built=s=>{s.heavy=(s.heavy||0)+1;const c=json(s);return E.upgrade(c)}

test('a zero-duration step changes nothing and does not throw',()=>{
  const s=world(12,'rain');thirst(s,80);run(s,3)
  s.time+=5;const before=json(s);stepAnimals(s,0);assert.deepEqual(json(s),before)
  const view={animals:[{id:'hen1',kind:'hen',hunger:90,sleep:0,trustMax:0,env:{lux:2e4,rainMmH:9,windMps:3,tempC:18,nearFoodM:1,nearWaterM:.2,nearShelterM:1}}]}
  const state={version:1,byId:{hen1:{thirst:60,lastChoice:'drink',holdS:1}}},out=step(state,view,0)
  assert.deepEqual(out.state,state);assert.equal(out.decisions[0].choice,'drink')
})

test('a thirsty animal walks to the edge of the pond, drinks on dry ground and goes on',()=>{
  for(const kind of ['hen','cock','dog','cat','bird']){
    const s=world(),[a]=only(s,kind);s.wildlife.list=[a];thirst(s,60);let at=null,was=60
    run(s,40,()=>{
      assert.ok(shore(a)>=0,kind+' is in the water');const now=mine(s,a).thirst
      if(now<was-1&&mine(s,a).lastChoice==='drink'){at??=shore(a);assert.ok(shore(a)<=.5,kind+' drinks '+shore(a)+' m away');assert.equal(a.walk,0)}
      was=now
    })
    assert.ok(at!==null,kind+' drank');assert.ok(mine(s,a).thirst<10,kind+' has had enough')
    assert.notEqual(mine(s,a).lastChoice,'drink')
  }
})

test('behind a wall there is no water, and a wall on the near side only moves the place',()=>{
  const shut=world();only(shut,'hen');shut.wildlife.list.length=1
  for(let x=7.5;x<12.5;x+=.5)for(const z of [1,6.5])wall(shut,x,z)
  for(let z=1;z<7;z+=.5)for(const x of [7.5,12.5])wall(shut,x,z)
  const s=built(shut),[hen]=s.wildlife.list;assert.ok(solidAt(s,12.6,.25,4));thirst(s,90)
  run(s,120,()=>assert.ok(hen.x>7.5&&hen.x<12.5&&hen.z>1&&hen.z<7))
  assert.ok(mine(s,hen).thirst>90);assert.notEqual(mine(s,hen).lastChoice,'drink')
})

test('all of them thirsty at once find room at the edge, each on open ground',()=>{
  const s=world();only(s,'hen','cock','dog','cat','bird');thirst(s,95)
  run(s,90,()=>{for(const a of s.wildlife.list){assert.ok(shore(a)>=0);assert.equal(solidAt(s,a.x,.25,a.z),false);assert.ok(Math.hypot(a.x,a.z)>=land.shell)}})
  for(const a of s.wildlife.list)assert.ok(mine(s,a).thirst<40,a.id+' still has '+mine(s,a).thirst)
})

test('they do not all become thirsty in the same moment',()=>{
  const s=world();run(s,1)
  const all=s.wildlife.list.filter(a=>a.kind!=='fish').map(a=>mine(s,a).thirst)
  assert.ok(new Set(all.map(v=>v.toFixed(1))).size>10);assert.ok(all.every(v=>v>0&&v<=21))
})

test('in heavy rain they stand still under a tree outdoors, and come back when it is over',()=>{
  const s=world(12,'rain');only(s,'hen','cock','dog','cat','bird');for(const a of s.wildlife.list)a.hunger=0
  run(s,90);for(const a of s.wildlife.list){assert.ok(underTree(s,a),a.id+' stands in the rain');assert.ok(Math.hypot(a.x,a.z)>=land.shell)}
  const places=s.wildlife.list.map(a=>[a.x,a.z]);run(s,30);assert.deepEqual(s.wildlife.list.map(a=>[a.x,a.z]),places)
  s.sky.weather='clear';run(s,60);assert.ok(s.wildlife.list.filter(a=>a.kind==='hen').every(a=>!underTree(s,a)))
})

test('a roof that somebody built outdoors is used when it is the nearer cover',()=>{
  const made=world(12,'rain');only(made,'hen');made.wildlife.list.length=1;made.wildlife.list[0].hunger=0
  for(let x=14;x<18;x++)for(let z=10;z<14;z++)made.grid.cells[[x,5,z]]=['stone',0]
  const s=built(made),[hen]=s.wildlife.list;assert.ok(roofed(s,{x:8,y:0,z:6}))
  run(s,40);assert.ok(roofed(s,hen));assert.equal(hen.walk,0)
})

test('with every tree felled and no roof there is no cover, and life goes on as before',()=>{
  const s=world(12,'rain');only(s,'hen');s.grid.felled=trees.map((_,i)=>i);const seen=new Set()
  run(s,60,()=>{for(const a of s.wildlife.list)seen.add(a.mode)});for(const m of ['walk','peck','idle'])assert.ok(seen.has(m))
  assert.ok(s.wildlife.list.every(a=>mine(s,a).lastChoice!=='shelter'))
})

test('hens stay up through the afternoon and the evening and roost at half past eight as before',()=>{
  const s=world(15);only(s,'hen','cock');for(const a of s.wildlife.list)a.hunger=0
  const hour=h=>{s.sky.hour=h;run(s,10)}
  for(const h of [15,17,18.3,19.5,20.4]){hour(h);assert.ok(s.wildlife.list.every(a=>a.mode!=='roost'&&mine(s,a).lastChoice!=='roost'),'roosting at '+h)}
  hour(20.6);assert.ok(s.wildlife.list.every(a=>a.mode==='roost'))
  hour(5.4);assert.ok(s.wildlife.list.every(a=>a.mode==='roost'));hour(5.6);assert.ok(s.wildlife.list.some(a=>a.mode!=='roost'))
})

test('a hen or songbird that took cover from the evening rain sleeps there instead of walking out into it',()=>{
  const s=world(20,'rain');only(s,'hen','bird');for(const a of s.wildlife.list)a.hunger=0
  run(s,40);s.sky.hour=21;run(s,40);assert.ok(s.wildlife.list.every(a=>a.mode===(a.kind==='hen'?'roost':'perch')&&underTree(s,a)&&a.walk===0))
})

test('an order, a fetch, a carried ball and a fresh call are never overruled by thirst or rain',()=>{
  const at=(change,seconds=30)=>{
    const s=world(12,'rain'),dog=s.wildlife.list.find(a=>a.kind==='dog');s.wildlife.list=[dog];thirst(s,95)
    s.people.You.x=dog.x+1;s.people.You.z=dog.z;change(s,dog);const from=[dog.x,dog.z];run(s,seconds);return {s,dog,from}
  }
  for(const word of ['sit','down','stay']){
    const {dog,from,s}=at((s,d)=>assert.equal(animalCommand(s,'You',{action:'tell',animal:d.id,word}).ok,true))
    if(word==='stay')assert.deepEqual([dog.x,dog.z],from);assert.equal(dog.mode,word);assert.ok(shore(dog)>2);assert.ok(mine(s,dog).thirst>95)
  }
  {const {dog,from}=at((s,d)=>{d.cue='fetch'});assert.deepEqual([dog.x,dog.z],from)}
  {const {dog}=at((s,d)=>animalCommand(s,'You',{action:'call',animal:d.id}),9);assert.equal(dog.mode,'follow')}
  {const {dog,s}=at((s,d)=>{s.items.ball={x:d.x+3,y:.12,z:d.z,vx:2,vy:0,vz:0}},.5);assert.equal(dog.fetching,'ball');assert.equal(dog.mode,'fetch');run(s,1);assert.ok(dog.carrying==='ball'||dog.fetching==='ball')}
  const {dog}=at((s,d)=>{d.released=true});assert.equal(dog.at,0)
  // A hen that was just called is not sent off either.
  const s=world(),[hen]=only(s,'hen');s.wildlife.list=[hen];thirst(s,95);s.people.You.x=hen.x+1;s.people.You.z=hen.z
  animalCommand(s,'You',{action:'call',animal:hen.id});run(s,9);assert.notEqual(mine(s,hen).lastChoice,'drink');run(s,30);assert.ok(mine(s,hen).thirst<50)
})

test('a word that was carried out long ago does not keep the dog thirsty for ever',()=>{
  const s=world(),[dog]=only(s,'dog');s.people.You.x=dog.x+1;s.people.You.z=dog.z;thirst(s,90)
  animalCommand(s,'You',{action:'tell',animal:dog.id,word:'paw'});const at=[];run(s,69,()=>at.push([dog.x,dog.z,dog.mode]))
  for(const p of at.slice(20))assert.deepEqual(p,[...at[20].slice(0,2),'paw'],'inside the minute he stays');assert.ok(mine(s,dog).thirst>90)
  run(s,40);assert.ok(mine(s,dog).thirst<50)
})

test('Leo, Nia and You are not touched, and never get a record',()=>{
  const s=world(12,'rain');thirst(s,95);const before=json(s.people);run(s,60);assert.deepEqual(json(s.people),before)
  assert.ok(Object.keys(s.worldSim.animalAi.byId).every(id=>/^(hen|cock|dog|cat|bird)\d*$/.test(id)))
})

test('the numbers of animals stay what they were and the side state stays as small',()=>{
  const s=world(12,'rain');thirst(s,95);run(s,300)
  assert.equal(s.wildlife.list.length,22);assert.equal(Object.keys(s.worldSim.animalAi.byId).length,17)
  s.people.You.x=12;s.people.You.z=4
  for(const kind of ['hen','cock','dog','cat','bird','fish'])assert.equal(animalCommand(s,'You',{action:'add',kind,name:'More '+kind}).ok,false)
})

test('old saves and broken side states play, and a newer one is left alone',()=>{
  const old=json(world());delete old.worldSim;const s=E.upgrade(old);assert.equal(s.worldSim,undefined);run(s,5);assert.equal(s.worldSim.version,1)
  const hen={thirst:25,lastChoice:'idle',holdS:0}
  for(const bad of [null,5,'x',[],{},{version:1},{version:1,byId:null},{version:1,byId:{hen1:null}},{version:1,byId:{hen1:{thirst:NaN}}},{version:1,byId:{hen1:{thirst:'9',holdS:{}}}},{version:1,byId:{dog:hen,hen1:{thirst:null,holdS:null}}}]){
    const s=world();s.worldSim={version:1,animalAi:bad};assert.doesNotThrow(()=>run(s,5));const at=mine(s,s.wildlife.list[0]);assert.ok(Number.isFinite(at.thirst)&&Number.isFinite(at.holdS))
    if(bad?.byId?.dog)assert.ok(Math.abs(read(s.worldSim.animalAi,'dog').thirst-25)<1,'the good record is kept')
  }
  for(const sim of [5,'x',[]]){const s=world();s.worldSim=sim;run(s,5);assert.deepEqual(s.worldSim,sim);assert.ok(s.wildlife.list[0].at>0)}
  const newer={version:2,byId:{hen1:{other:1}}},n=world();n.worldSim={version:1,animalAi:json(newer)};run(n,5);assert.deepEqual(n.worldSim.animalAi,newer);assert.ok(n.wildlife.list[0].at>0)
  assert.equal(mend(newer),newer)
  // One broken animal or a broken sky takes the needs away from nobody else, and moves go on.
  const b=world();b.wildlife.list.find(a=>a.kind==='dog').hunger=NaN;thirst(b,95);run(b,60);assert.ok(mine(b,b.wildlife.list[0]).thirst<50)
  const sky=world();sky.sky.hour=NaN;assert.doesNotThrow(()=>run(sky,5));assert.ok(sky.wildlife.list[0].at>0)
})

test('the same start gives the same animals, also over a save in the middle',()=>{
  const a=world(12,'rain'),b=world(12,'rain');thirst(a,40);thirst(b,40);run(a,30);run(b,30);assert.deepEqual(json(a.wildlife),json(b.wildlife))
  const c=E.upgrade(json(a));run(a,60);run(c,60);assert.deepEqual(json(c.wildlife),json(a.wildlife));assert.deepEqual(json(c.worldSim),json(a.worldSim))
})

test('an insect that a cat does not eat does not hold her in place',()=>{
  const s=world(),[cat]=only(s,'cat');cat.hunger=40;run(s,10);assert.equal(cat.mode,'sun')
  s.items.egg={x:cat.x+2,y:.05,z:cat.z,vx:0,vy:0,vz:0};run(s,10);assert.ok(cat.hunger<30)
})

test('standing still is not reported as walking',()=>{
  const s=world(),[dog]=only(s,'dog');s.people.You.x=dog.x+4;s.people.You.z=dog.z;animalCommand(s,'You',{action:'call',animal:dog.id});run(s,1);assert.ok(dog.walk>0)
  s.people.You.away=true;run(s,1);assert.equal(dog.walk,0)
})

test('a full list of 40 stays 40, each with one small record, and a longer one is cut as before',()=>{
  const s=world(12,'rain'),bird=s.wildlife.list.find(a=>a.kind==='bird')
  s.wildlife.list=Array.from({length:45},(_,i)=>({...json(bird),id:'bird'+(i+1),name:'B'+i,x:9+i%9*.5,z:8+Math.floor(i/9)*.5}));initAnimals(s)
  thirst(s,95);run(s,60);assert.equal(s.wildlife.list.length,40);assert.equal(Object.keys(s.worldSim.animalAi.byId).length,40)
})

test('a dog that trusts somebody drinks as well as any other, and rests after it',()=>{
  const s=world(),[dog]=only(s,'dog');thirst(s,60);const seen=[];run(s,40,()=>{if(seen.at(-1)!==dog.mode)seen.push(dog.mode)})
  assert.deepEqual(seen,['walk','drink','rest']);assert.equal(dog.walk,0)
})

test('food that a trusting dog never goes for does not keep it from the water',()=>{
  const s=world(),[dog]=only(s,'dog');thirst(s,60);dog.hunger=100;s.items.egg={x:dog.x+1,y:.05,z:dog.z,vx:0,vy:0,vz:0}
  run(s,40);assert.ok(mine(s,dog).thirst<10)
})
