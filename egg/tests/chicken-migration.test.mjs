// Saved chickens from before the jointed birds: each one comes back as the same animal with the new body,
// once. The same rule as for Leo and Nia: one id, one body, and a new drawing replaces the old one.
// The renderer runs on real three.js scene objects without a GPU, so these tests count and place what
// would be drawn. They cannot show how it looks on a screen.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as E from '../web/engine.js'
import * as T from '../web/vendor/three.module.min.js'
import {initAnimals} from '../web/animals.js'
import {createAnimalBodies} from '../web/animalbody.js'
import {connect} from '../web/remote.js'
import {worker} from './fixtures/astra-worker.mjs'
import {socketFixture} from './fixtures/socket-fixture.mjs'

const json=v=>JSON.parse(JSON.stringify(v))
const isFowl=a=>a.kind==='hen'||a.kind==='cock',fowl=s=>s.wildlife.list.filter(isFowl)
const ids=s=>fowl(s).map(a=>a.id)
const world=()=>{const s=E.createWorld();s.settings={...s.settings,auto:false};s.sky.sync=false;s.sky.rate=1;s.sky.hour=12;return s}
const run=(s,seconds)=>{for(let i=0;i<seconds*30;i++)E.tick(s,1/30)}
// A save whose chickens hold what an owner would miss, but nothing the jointed birds added.
function oldSave(){
  const s=json(world());s.pantry={...s.pantry,egg:7};s.wildlife.eggs=9;s.time=500
  fowl(s).forEach((a,i)=>{
    for(const k of ['mode','bout','bite','spot','until'])delete a[k]
    Object.assign(a,{name:'Old '+(i+1),x:9.1+i*.6,z:3.1+(i%2)*.7,yaw:.3*i,hunger:41+i,sleep:12+i,curiosity:20+i,trust:{Nia:2+i,You:1},laidDay:3,lastAction:'eating',lastActionAt:400+i,ownerNote:'keep '+i})
  })
  return s
}
const kept=(before,after)=>{for(const k in before)assert.deepEqual(after[k],before[k],before.id+' kept '+k)}

function renderer(t,scene=new T.Scene()){
  const body=createAnimalBodies(scene,T);t.after(()=>body.dispose())
  return {scene,body,draw:(wildlife,time=0)=>body.update(wildlife,time)}
}
// A jointed bird has ten head pieces, eight leg pieces, two eyes, five tail and five beak pieces. The plain one
// had one head, two legs, two eyes, one tail and one beak, so any plain bird or any extra bird changes the counts.
function oneJointedBodyEach(scene,wildlife,label){
  const birds=wildlife.list.filter(isFowl),n=birds.length,unique=new Set(birds.map(a=>a.id))
  assert.equal(unique.size,n,label+': one animal per id')
  assert.equal(scene.children.length,6,label+': one set of six shared meshes')
  assert.deepEqual(scene.children.map(m=>m.count),[n,10*n,8*n,2*n,5*n,5*n],label+': only jointed birds, one per id')
  const m=new T.Matrix4(),p=new T.Vector3()
  birds.forEach((a,i)=>{scene.children[0].getMatrixAt(i,m);p.setFromMatrixPosition(m);assert.ok(Math.hypot(p.x-a.x,p.z-a.z)<.45,label+': '+a.id+' is drawn where it is')})
}
const onlyFowl=w=>({...w,enabled:true,list:w.list.filter(isFowl),food:[]})

test('an old save loads as the same chickens with everything they had, and they get a behaviour',()=>{
  const save=oldSave(),before=json(save),s=E.upgrade(json(save))
  assert.deepEqual(ids(s),['hen1','hen2','hen3','hen4','cock'])
  fowl(before).forEach((a,i)=>{kept(a,fowl(s)[i]);assert.equal(fowl(s)[i].mode,'stand')})
  assert.equal(s.wildlife.eggs,9);assert.equal(s.pantry.egg,7)
  assert.deepEqual(s.wildlife.list.filter(a=>!isFowl(a)),before.wildlife.list.filter(a=>!isFowl(a)))
  assert.deepEqual(s.wildlife.food,before.wildlife.food);assert.deepEqual(s.wildlife.feed,before.wildlife.feed)
})

test('old and new saves survive save and reload, and the birds then live on',()=>{
  const fresh=world();run(fresh,30)
  for(const save of [oldSave(),json(fresh)]){
    const s=E.upgrade(json(save)),again=E.upgrade(json(s))
    assert.deepEqual(json(fowl(again)),json(fowl(s)))
    fowl(save).forEach((a,i)=>kept(a,fowl(again)[i]))
    const list=ids(again);run(again,60)
    assert.deepEqual(ids(again),list)
    for(const a of fowl(again)){assert.ok(['walk','peck','idle','forage','dust-bathe'].includes(a.mode));assert.ok([a.x,a.z,a.hunger].every(Number.isFinite))}
  }
})

test('a sparse old record is completed without touching what it holds, and lays no egg for it',()=>{
  const s=oldSave();s.time=3*1440;const eggs=s.wildlife.eggs
  s.wildlife.list=[{id:'hen7',kind:'hen',name:'Bare',x:9.4,z:3.9},{id:'cock',kind:'cock',name:'Lone',x:10.2,z:3.2,hunger:null,phase:null,trust:null}]
  E.upgrade(s);const [hen,cock]=s.wildlife.list
  kept({id:'hen7',kind:'hen',name:'Bare',x:9.4,z:3.9},hen)
  run(s,30)
  assert.equal(s.wildlife.eggs,eggs)
  for(const a of [hen,cock]){for(const k of ['x','y','z','yaw','phase','hunger','sleep','curiosity'])assert.ok(Number.isFinite(a[k]),a.id+' '+k);assert.deepEqual(a.trust,{})}
})

test('loading and preparing again and again adds no chicken and changes none',()=>{
  const s=E.upgrade(oldSave()),first=json(fowl(s))
  for(let i=0;i<5;i++){E.upgrade(s);initAnimals(s)}
  assert.deepEqual(json(fowl(s)),first)
})

test('a save that holds one chicken twice gives one animal, and a chicken without an id gets a free one',()=>{
  const s=oldSave(),[hen]=fowl(s),twin={...json(hen),x:12,name:'Copy'},bare=json(hen);delete bare.id;bare.name='Nameless'
  s.wildlife.list=[...s.wildlife.list,twin,bare]
  E.upgrade(s)
  assert.deepEqual(ids(s),['hen1','hen2','hen3','hen4','cock','hen5'])
  kept(hen,fowl(s)[0]);assert.equal(fowl(s)[5].name,'Nameless')
})

test('one jointed body per chicken after the first draw, a reload, a new scene and a repeated build',t=>{
  const r=renderer(t),save=oldSave(),s=E.upgrade(json(save))
  r.draw(onlyFowl(s.wildlife),s.time);oneJointedBodyEach(r.scene,onlyFowl(s.wildlife),'first')
  for(let i=1;i<4;i++){const again=E.upgrade(json(save));r.draw(onlyFowl(again.wildlife),again.time+i);oneJointedBodyEach(r.scene,onlyFowl(again.wildlife),'reload '+i)}
  // Building the animals twice in one scene replaces the first set. The old one can no longer draw or remove anything.
  const second=renderer(t,r.scene);second.draw(onlyFowl(s.wildlife),s.time);oneJointedBodyEach(r.scene,onlyFowl(s.wildlife),'second build')
  r.body.dispose();oneJointedBodyEach(r.scene,onlyFowl(s.wildlife),'old set released')
  second.body.dispose();assert.equal(r.scene.children.length,0)
  const page=renderer(t);page.draw(onlyFowl(s.wildlife),s.time);oneJointedBodyEach(page.scene,onlyFowl(s.wildlife),'new page')
})

test('the picture never falls back to the plain chicken, and a repeated id is drawn once',t=>{
  const r=renderer(t),bare=['hen','cock'].map((kind,i)=>({id:kind,kind,x:i*3,y:0,z:0,yaw:0,phase:i}))
  for(const time of [0,.1,5]){r.draw({enabled:true,list:bare},time);oneJointedBodyEach(r.scene,{list:bare},'no mode')}
  r.draw({enabled:true,list:[...bare,{...bare[0],x:9}]},6);oneJointedBodyEach(r.scene,{list:bare},'repeated id')
  // Without ids two birds are still two birds.
  const nameless=bare.map(({id,...a})=>a);r.draw({enabled:true,list:nameless},7)
  assert.deepEqual(r.scene.children.map(m=>m.count),[2,20,16,4,10,10])
  const m=new T.Matrix4();r.scene.children[0].getMatrixAt(1,m);assert.ok(Math.abs(m.elements[12]-3)<.2)
})

test('the real worker loads an old save and sends each chicken once, also after attach and restart',async t=>{
  const save=oldSave(),w=await worker(t,{state:json(save)}),r=renderer(t)
  const pictures=()=>w.packets.filter(p=>p[0]==='A').map(p=>JSON.parse(p.slice(1)).snap?.wildlife).filter(Boolean)
  const check=label=>{const all=pictures();assert.ok(all.length,label+': animals were sent');const now=onlyFowl(all.at(-1));assert.deepEqual(now.list.map(a=>a.id),ids(save),label);assert.ok(now.list.every(a=>a.mode),label);r.draw(now,w.now()/1000);oneJointedBodyEach(r.scene,now,label)}
  await w.boot();await w.send('attach');await w.tick(200);check('start')
  for(let i=0;i<3;i++){w.packets.length=0;await w.send('attach');await w.tick(200);check('attach '+i)}
  w.packets.length=0;const s=await w.restart();await w.send('attach');await w.tick(200);check('restart')
  assert.deepEqual(ids(s),ids(save))
})

test('a page that loses its line and connects again keeps one body per chicken',t=>socketFixture(async f=>{
  const r=renderer(t),s=E.upgrade(oldSave()),room=connect('synthetic',{})
  const full=(line,time,engineId)=>line.packet({full:true,engineId,snap:{time,people:{},minds:{},wildlife:json(onlyFowl(s.wildlife))}})
  const check=label=>{r.draw(room.s.wildlife,room.s.time);oneJointedBodyEach(r.scene,room.s.wildlife,label);assert.deepEqual(ids(room.s),ids(s),label)}
  await f.turn();let line=f.sockets[0]
  line.open();full(line,10,'a');check('first');full(line,11,'a');check('repeated full picture')
  for(const [time,engine] of [[12,'a'],[3,'b']]){line.close();line=await f.retry();line.open();full(line,time,engine);check('reconnect to '+engine)}
}))
