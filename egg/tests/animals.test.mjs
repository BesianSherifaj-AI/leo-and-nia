import assert from 'node:assert/strict'
import * as E from '../web/engine.js'
import {animalCommand,animalHeld,animalSpot,animalsElsewhere,animalsNear,findAnimal,initAnimals,stepAnimals} from '../web/animals.js'
import {compile} from '../web/agent.js'
import {createAnimalBodies} from '../web/animalbody.js'
import * as T from '../web/vendor/three.module.min.js'
import {land} from '../web/places.js'
import {solidAt} from '../web/grid.js'
import {legacySpeed} from '../web/vehicle.js'

const world=()=>{const s=E.createWorld();s.sky.sync=false;s.sky.rate=1;s.sky.hour=12;return s}
const counts=s=>Object.fromEntries(['hen','cock','dog','cat','bird','fish'].map(kind=>[kind,s.wildlife.list.filter(a=>a.kind===kind).length]))
const s=world()
assert.deepEqual(counts(s),{hen:4,cock:1,dog:1,cat:1,bird:10,fish:5})
assert.equal(s.wildlife.food.length,18)
assert.ok(s.animals&&typeof s.animals==='object'&&!('list' in s.animals))
assert.equal(new Set(s.wildlife.list.map(a=>a.name.toLowerCase())).size,22)
const admin=world(),hen=admin.wildlife.list.find(a=>a.kind==='hen'),cat=admin.wildlife.list.find(a=>a.kind==='cat'),adminDog=admin.wildlife.list.find(a=>a.kind==='dog')
admin.people.You.x=cat.x+1;admin.people.You.z=cat.z
assert.equal(animalCommand(admin,'You',{action:'name',animal:cat.id,name:'Mittens'}).ok,true)
assert.equal(cat.name,'Mittens')
assert.equal(animalCommand(admin,'You',{action:'remove',animal:hen.id}).ok,true)
assert.equal(admin.wildlife.safe.length,1)
assert.equal(animalCommand(admin,'You',{action:'add',kind:'hen',name:'New Hen'}).ok,true)
assert.equal(admin.wildlife.list.filter(a=>a.kind==='hen').length,4)
assert.equal(animalCommand(admin,'You',{action:'add',kind:'bird',name:'Extra bird'}).ok,false)
admin.people.You.x=adminDog.x+1;admin.people.You.z=adminDog.z
assert.equal(animalCommand(admin,'You',{action:'call',animal:adminDog.id}).ok,true)
assert.equal(adminDog.calling.by,'You')
assert.equal(animalCommand(admin,'You',{action:'off'}).ok,true)
assert.equal(animalCommand(admin,'You',{action:'pet',animal:adminDog.id}).ok,false)
assert.equal(animalCommand(admin,'You',{action:'on'}).ok,true)

// Existing saves keep their old name-to-position map and add a separate bounded state.
const old=world(),legacy={keeper:{name:'Old hen',x:18,y:0,z:9,radius:.2}}
old.animals=structuredClone(legacy);delete old.wildlife;E.upgrade(old)
assert.deepEqual(old.animals,legacy)
assert.equal(old.wildlife.list.length,22)
assert.doesNotThrow(()=>legacySpeed(old,{rider:'You',lift:0,does:['drive'],goalSpeed:4,big:1,v:4,x:0,z:0}))

// Somebody inside knows who lives outside, walks to the usual place and then to the animal itself.
const visit=world(),visitor=visit.people.Nia;visit.settings={auto:false}
assert.equal(animalsNear(visit,'Nia').length,0)
assert.match(animalsElsewhere(visit,'Nia'),/Milo \(dog\), Juniper \(cat\)/)
assert.equal(findAnimal(visit,'Nia','the dog').name,'Milo')
assert.equal(findAnimal(visit,'Nia','Juniper').kind,'cat')
assert.equal(findAnimal(visit,'Nia','horse'),null)
assert.equal(animalSpot(visit,'Nia',findAnimal(visit,'Nia','dog')).kind,'spot')
const walkTo=ops=>{visitor.queue.push(...ops);let t=0;while(t<90&&(visitor.queue.length||visitor.action)){E.tick(visit,1/30);t+=1/30}return t}
const walked=walkTo(compile(visit,'Nia',{do:'go',to:'dog'}).ops),outdoorDog=visit.wildlife.list.find(a=>a.kind==='dog')
assert.ok(walked<60&&Math.hypot(visitor.x-outdoorDog.x,visitor.z-outdoorDog.z)<1.45,'Nia stands beside the dog')
assert.equal(animalSpot(visit,'Nia',outdoorDog).kind,'animal')
const trust=outdoorDog.trust.Nia||0
walkTo(compile(visit,'Nia',{do:'animal',animal:'dog',action:'pet'}).ops)
assert.ok(outdoorDog.trust.Nia>trust,'petting reached the dog')

// The outside bodies stay on open ground, and timed updates never grow their populations.
let moved=0
for(let i=0;i<1200;i++){
  const before=s.wildlife.list.map(a=>[a.x,a.z])
  s.time+=.5;stepAnimals(s,.5)
  if(i%100===0)for(let j=0;j<s.wildlife.list.length;j++)if(Math.hypot(s.wildlife.list[j].x-before[j][0],s.wildlife.list[j].z-before[j][1])>.001)moved++
  if(i%30===0)for(const a of s.wildlife.list){
    assert.ok(Number.isFinite(a.x)&&Number.isFinite(a.y)&&Number.isFinite(a.z),a.name+' has a finite position')
    assert.equal(solidAt(s,a.x,.25,a.z),false,a.name+' is inside a solid')
    if(a.kind!=='fish')assert.ok(Math.hypot(a.x,a.z)>=land.shell,a.name+' crossed into the Egg')
    assert.ok(a.hunger>=0&&a.hunger<=100&&a.sleep>=0&&a.sleep<=100)
  }
}
assert.ok(moved>0)
assert.equal(s.wildlife.list.length,22)
assert.equal(s.wildlife.food.length,18)
assert.ok(s.wildlife.food.every(f=>f.available||f.regrowAt>s.time-1200))
assert.ok(s.wildlife.list.every(a=>!a.dead&&!a.health))

// Thirty in-world days produce one kitchen egg per hen per day with a fixed-size animal list.
const days=world()
for(let d=1;d<=30;d++){days.time=d*1440+1;stepAnimals(days,.5)}
assert.equal(days.wildlife.eggs,120)
assert.equal(days.pantry.egg,120)
assert.ok(days.wildlife.list.filter(a=>a.kind==='hen').every(a=>a.laidDay===30))

// Pantry feed becomes a visible, bounded world item; it cannot duplicate forever.
const feed=world(),dog=feed.wildlife.list.find(a=>a.kind==='dog')
feed.people.You.x=dog.x+1;feed.people.You.z=dog.z;feed.pantry.egg=20
for(let i=0;i<16;i++)assert.equal(animalCommand(feed,'You',{action:'feed',animal:dog.id,food:'egg'}).ok,true)
assert.equal(feed.wildlife.feed.length,16)
assert.equal(Object.keys(feed.items).filter(id=>/^wildfood\d+$/.test(id)).length,16)
assert.equal(animalCommand(feed,'You',{action:'feed',animal:dog.id,food:'egg'}).ok,false)
assert.equal(feed.pantry.egg,4)

// A dog learns from praise after an action and hears its own taught word in any language.
const trained=world(),milo=trained.wildlife.list.find(a=>a.kind==='dog')
trained.people.You.x=milo.x+1;trained.people.You.z=milo.z;milo.lastAction='fetching';milo.lastActionAt=trained.time-2
assert.match(animalCommand(trained,'You',{action:'praise',animal:milo.id,word:'ven'}).text,/learned “ven”/)
trained.lines2=[{id:901,who:'You',text:'ven aqui'}];trained.time=.6;stepAnimals(trained,.5)
assert.equal(milo.cue,'ven')
assert.match(animalCommand(trained,'You',{action:'tell',animal:milo.id,word:'fetch'}).text,/heard “fetch”/)

const awaySpeech=world(),awayDog=awaySpeech.wildlife.list.find(a=>a.kind==='dog')
awaySpeech.people.You.away=true;awaySpeech.lines2=[{id:902,who:'You',text:'sit'}];awaySpeech.time=.6;stepAnimals(awaySpeech,.5)
assert.equal(awayDog.cue,'')

// An actual thrown ball is carried back to the trusted thrower, then released in the world.
const fetch=world(),dog2=fetch.wildlife.list.find(a=>a.kind==='dog')
fetch.people.You.x=dog2.x+3;fetch.people.You.z=dog2.z;dog2.cue='fetch'
fetch.items.ball={x:dog2.x+1,y:.12,z:dog2.z,vx:2,vy:0,vz:0}
for(let i=0;i<20;i++){fetch.time+=.5;stepAnimals(fetch,.5)}
assert.equal(animalHeld(fetch,'ball'),false)
assert.ok(Math.hypot(fetch.items.ball.x-fetch.people.You.x,fetch.items.ball.z-fetch.people.You.z)<2)
const dropped=world(),dog3=dropped.wildlife.list.find(a=>a.kind==='dog')
dropped.people.You.x=dog3.x+1;dropped.people.You.z=dog3.z;dog3.carrying='ball';dropped.items.ball={x:dog3.x,y:.12,z:dog3.z,vx:0,vy:0,vz:0}
assert.equal(animalCommand(dropped,'You',{action:'tell',animal:dog3.id,word:'drop'}).ok,true)
dropped.time=.5;stepAnimals(dropped,.5)
assert.equal(animalHeld(dropped,'ball'),false)
assert.equal(dropped.items.ball.vx,0)

// Resident actions go through the ordinary checked engine queue and consume held food.
const action=world(),milo2=action.wildlife.list.find(a=>a.kind==='dog'),leo=action.people.Leo
leo.x=milo2.x+1;leo.z=milo2.z;leo.held='apple'
const job=compile(action,'Leo',{do:'animal',action:'feed',animal:milo2.name,word:''})
assert.equal(job.ops[0].op,'animal');E.enqueue(action,'Leo',job.ops);E.tick(action,.6)
assert.equal(leo.held,null)
assert.ok(action.items.apple.hidden>action.time)
assert.ok(animalsNear(action,'Leo').some(a=>a.id==='dog'))

// A cancelled queued command has no animal or inventory side effects, even with eight residents.
const cancelled=world(),pet=cancelled.wildlife.list.find(a=>a.kind==='dog'),holder=cancelled.people.Leo
for(let i=0;i<5;i++)cancelled.people['extra'+i]=structuredClone(holder)
holder.x=pet.x+1;holder.z=pet.z;holder.held='apple';E.enqueue(cancelled,'Leo',[{op:'animal',animal:pet.id,action:'feed'}]);E.halt(cancelled,'Leo')
assert.equal(holder.held,'apple');assert.equal(cancelled.wildlife.feed.length,0);assert.equal(pet.hunger,24)
assert.ok(Object.keys(cancelled.people).length>=8);for(let i=0;i<120;i++){cancelled.time+=.5;stepAnimals(cancelled,.5)}
assert.equal(cancelled.wildlife.list.length,22)

// At speed 10, day boundaries still lay one egg per hen per world day.
const fast=world();fast.sky.rate=10
for(let i=1;i<=30;i++){fast.time=i*144;stepAnimals(fast,.5)}
assert.equal(fast.wildlife.eggs,120)

// The procedural renderer shares six instanced meshes and releases all resources.
const scene=new T.Scene(),body=createAnimalBodies(scene,T)
const colours=scene.children.map(m=>m.instanceColor)
assert.ok(colours.every(Boolean),'colour layout exists before wildlife enters view')
body.update(s.wildlife,s.time,new T.Vector3(0,2,0))
assert.equal(scene.children.length,6)
assert.equal(scene.children[0].count,s.wildlife.list.length+s.wildlife.food.filter(f=>f.available).length)
const fish=s.wildlife.list.find(a=>a.kind==='fish'),fishIndex=s.wildlife.list.indexOf(fish),matrix=new T.Matrix4(),position=new T.Vector3(),scale=new T.Vector3(),quaternion=new T.Quaternion()
const at=(mesh,index)=>{mesh.getMatrixAt(index,matrix);matrix.decompose(position,quaternion,scale);return {x:position.x,y:position.y,z:position.z,sx:scale.x,sy:scale.y,sz:scale.z}}
const fishBody=at(scene.children[0],fishIndex),fishHead=at(scene.children[1],fishIndex),fishTail=at(scene.children[4],fishIndex),fishEyes=[at(scene.children[3],fishIndex*2),at(scene.children[3],fishIndex*2+1)]
const alongFish=(p,a=fish)=>(p.x-a.x)*Math.sin(a.yaw||0)+(p.z-a.z)*Math.cos(a.yaw||0)
assert.ok(alongFish(fishHead)>alongFish(fishBody)&&alongFish(fishBody)>alongFish(fishTail),'fish head, body and tail share a forward Z axis')
assert.ok(fishBody.sz>fishBody.sx,'fish body is longer along its swimming direction')
assert.ok(fishEyes.every(eye=>alongFish(eye)>alongFish(fishBody)),'both fish eyes sit at the front')
const dogIndex=s.wildlife.list.findIndex(a=>a.kind==='dog'),dogBody=at(scene.children[0],dogIndex),dogHead=at(scene.children[1],dogIndex),dogTail=at(scene.children[4],dogIndex),dogScale=.58
assert.deepEqual([dogBody.sx,dogBody.sy,dogBody.sz].map(v=>+v.toFixed(5)),[dogScale*1.5,dogScale*.72,dogScale*1.35].map(v=>+v.toFixed(5)),'dog body transforms remain unchanged')
const dogAnimal=s.wildlife.list[dogIndex]
assert.ok(Math.abs(alongFish(dogHead,dogAnimal)-.63*dogScale)<1e-5&&Math.abs(alongFish(dogTail,dogAnimal)+.79*dogScale)<1e-5,'dog head and tail offsets remain unchanged')
body.update(s.wildlife,s.time,new T.Vector3(90,2,0))
assert.equal(scene.children[0].count,0)
const versions=colours.map(a=>a.version)
body.update({...s.wildlife,enabled:false},s.time)
assert.equal(scene.children[0].count,0)
assert.deepEqual(scene.children.map(m=>m.instanceColor),colours)
assert.deepEqual(colours.map(a=>a.version),versions)
body.dispose();assert.equal(scene.children.length,0)

// The 2 Hz animal work stays small when averaged across normal 60 Hz engine ticks.
const perf=world(),start=performance.now()
for(let i=0;i<6000;i++){perf.time+=1/60;stepAnimals(perf,1/60)}
const perTick=(performance.now()-start)/6000
assert.ok(perTick<.25,'mean animal tick '+perTick.toFixed(4)+' ms')
console.log('Animals: 30 days, 120 eggs, 18 returning insects, 16 feed slots, commands, rescue, fetch and 6 instanced draws; mean '+perTick.toFixed(4)+' ms/tick')
