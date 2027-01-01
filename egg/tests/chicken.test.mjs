import assert from 'node:assert/strict'
import test from 'node:test'
import * as E from '../web/engine.js'
import * as T from '../web/vendor/three.module.min.js'
import {stepAnimals} from '../web/animals.js'
import {createAnimalBodies} from '../web/animalbody.js'
import {fowlScale,peck} from '../web/chickenbody.js'
import {publicView} from '../web/public-view.js'
import {land} from '../web/places.js'
import {solidAt} from '../web/grid.js'

const fowl=s=>s.wildlife.list.filter(a=>a.kind==='hen'||a.kind==='cock')
const world=(hour=12)=>{const s=E.createWorld();s.settings={auto:false};s.sky.sync=false;s.sky.rate=1;s.sky.hour=hour;return s}
// One hen alone, so nothing else decides what she does.
const alone=(hour=12)=>{const s=world(hour),hen=s.wildlife.list.find(a=>a.kind==='hen');s.wildlife.list=[hen];return {s,hen}}
const run=(s,seconds,each)=>{for(let t=0;t<seconds;t+=.5){s.time+=.5;stepAnimals(s,.5);each?.()}}
const food=(s,x,z)=>{s.wildlife.food=[{id:'wild1',kind:'worm',x,y:0,z,home:{x,z},available:true,regrowAt:0}];return s.wildlife.food[0]}

function show(t){
  const scene=new T.Scene(),body=createAnimalBodies(scene,T);t.after(()=>body.dispose())
  const [bodies,heads,legs,eyes,tails,beaks]=scene.children,m=new T.Matrix4()
  const points=(mesh,i)=>{mesh.getMatrixAt(i,m);const p=mesh.geometry.attributes.position;return Array.from({length:p.count},(_,j)=>new T.Vector3().fromBufferAttribute(p,j).applyMatrix4(m))}
  const centre=(mesh,i)=>{mesh.getMatrixAt(i,m);return new T.Vector3().setFromMatrixPosition(m)}
  return {scene,bodies,heads,legs,eyes,tails,beaks,points,centre,draw:(a,time)=>body.update({enabled:true,list:[a].flat()},time)}
}
// Legs come as shank and three toes for the left side, then for the right side.
const soles=(r,bird=0)=>[1,5].map(i=>{
  const all=[0,1,2].flatMap(j=>r.points(r.legs,bird*8+i+j))
  return {low:Math.min(...all.map(p=>p.y)),at:r.centre(r.legs,bird*8+i+1)}
})

test('in the real engine loop every hen and the cock walk, peck and stand on open ground',()=>{
  const s=world(),seen=new Map(fowl(s).map(a=>[a.id,new Set()])),from=new Map(fowl(s).map(a=>[a.id,[a.x,a.z]])),far=new Map()
  for(let i=0;i<120*30;i++){
    E.tick(s,1/30)
    for(const a of fowl(s)){
      seen.get(a.id).add(a.mode);const [x,z]=from.get(a.id);far.set(a.id,Math.max(far.get(a.id)||0,Math.hypot(a.x-x,a.z-z)))
      assert.equal(solidAt(s,a.x,.25,a.z),false);assert.ok(Math.hypot(a.x,a.z)>=land.shell)
      if(a.mode==='peck'||a.mode==='idle')assert.equal(a.walk,0,'a standing bird does not report a walking speed')
    }
  }
  assert.equal(seen.size,5)
  for(const [id,modes] of seen){for(const mode of ['walk','peck','idle'])assert.ok(modes.has(mode),id+' never did '+mode);assert.ok(far.get(id)>.5,id+' stayed in place')}
})

test('the same start gives the same birds',()=>{
  const a=world(),b=world();run(a,300);run(b,300)
  assert.deepEqual(fowl(a),fowl(b))
})

test('a hungry hen walks to a worm, and it is gone only after the peck',()=>{
  const {s,hen}=alone();hen.x=9.6;hen.z=3.7;hen.hunger=60;const worm=food(s,11,4.4);let pecking=0
  run(s,20,()=>{if(hen.mode==='peck'&&worm.available){pecking++;assert.ok(hen.hunger>=60);const d=Math.hypot(worm.x-hen.x,worm.z-hen.z);assert.ok(d<=.37&&Math.abs(Math.sin(hen.yaw)*(worm.x-hen.x)+Math.cos(hen.yaw)*(worm.z-hen.z)-d)<1e-6,'she faces the worm within reach')}})
  assert.ok(pecking>=2);assert.equal(worm.available,false);assert.ok(hen.hunger<34)
})

test('pecking bare ground feeds nobody, and food taken away during the peck is not eaten',()=>{
  const {s,hen}=alone();s.wildlife.food=[];hen.hunger=20;let before=hen.hunger,pecks=0
  run(s,120,()=>{assert.ok(hen.hunger>=before);before=hen.hunger;if(hen.mode==='peck')pecks++})
  assert.ok(pecks>0)
  hen.hunger=60;const worm=food(s,hen.x+.3,hen.z)
  run(s,.5);assert.equal(hen.mode,'peck');assert.equal(hen.bite,'wild1')
  worm.available=false;worm.regrowAt=1e9;const hungry=hen.hunger;run(s,5)
  assert.ok(hen.hunger>=hungry);assert.equal(hen.bite,null)
})

test('at night the birds gather, sit down and stay down; by day they go on',()=>{
  const s=world(23);run(s,60)
  const places=fowl(s).map(a=>[a.x,a.z]);run(s,60)
  assert.deepEqual(fowl(s).map(a=>[a.x,a.z]),places)
  assert.ok(fowl(s).every(a=>a.mode==='roost'&&a.walk===0))
  s.sky.hour=12-s.time/3600;s.sky.sync=false;run(s,60)
  assert.ok(fowl(s).some(a=>a.mode!=='roost'))
})

test('a saved bird goes on after loading, and a save from before this change works',()=>{
  const s=world();run(s,40)
  const copy=JSON.parse(JSON.stringify(s));E.upgrade(copy);run(s,30);run(copy,30)
  assert.deepEqual(fowl(copy),JSON.parse(JSON.stringify(fowl(s))))
  const old=world();for(const a of fowl(old)){a.mode='scratch';for(const k of ['bout','bite','spot','until'])delete a[k]}
  E.upgrade(old);run(old,60);assert.ok(fowl(old).every(a=>['walk','peck','idle'].includes(a.mode)))
  // A clock set back must not leave a bird waiting for a time that is hours away.
  for(const a of fowl(old)){a.mode='idle';a.until=old.time+9999}
  const at=fowl(old).map(a=>a.bout);run(old,10);assert.ok(fowl(old).every((a,i)=>a.bout!==at[i]))
})

test('the public feed carries the behaviour and none of the private bookkeeping',()=>{
  const s=world();run(s,40);const a=fowl(s)[0]
  const out=JSON.stringify(publicView('A',{snap:{wildlife:{enabled:true,list:[a],food:[],events:[]}}}))
  assert.ok(out.includes('"mode":"'+a.mode+'"'),out);assert.ok(!/"(?:bout|bite|until|spot)"/.test(out))
})

test('the jointed bird uses the six shared meshes and every part stands on or above the ground',t=>{
  const r=show(t)
  for(const kind of ['hen','cock'])for(const mode of ['idle','walk','peck','roost','dust-bathe'])for(let i=0;i<150;i++){
    const a={id:kind+mode,kind,mode,x:3,y:0,z:mode==='walk'?-2+Math.floor(i/15)*.15:-2,yaw:0,phase:.7,walk:mode==='walk'?.6:0}
    r.draw(a,i/60)
    if(i%10)continue
    assert.equal(r.scene.children.length,6);assert.deepEqual(r.scene.children.map(m=>m.count),[1,10,8,2,5,5])
    for(const mesh of r.scene.children)for(let j=0;j<mesh.count;j++){
      const low=Math.min(...r.points(mesh,j).map(p=>p.y));assert.ok(Number.isFinite(low)&&low>-.004,kind+' '+mode+' sinks to '+low)
    }
    if(mode!=='walk')for(const foot of soles(r))assert.ok(foot.low<.008,'both feet are on the ground')
  }
})

test('the foot that stands does not slide, and one foot always stands',t=>{
  const r=show(t),a={id:'w',kind:'hen',mode:'walk',x:0,y:0,z:0,yaw:0,phase:0,walk:.6};let old=null,worst=0,checked=0
  for(let i=0;i<360;i++){
    if(i%30===0)a.z+=.3
    r.draw(a,i/60);const now=soles(r),down=now.map(f=>f.low<.004)
    assert.ok(down.some(Boolean),'never both in the air')
    if(i>90)now.forEach((f,j)=>{if(down[j]&&old[j].low<.004){worst=Math.max(worst,Math.hypot(f.at.x-old[j].at.x,f.at.z-old[j].at.z));checked++}})
    old=now
  }
  assert.ok(checked>200);assert.ok(worst<.0015,'foot slid '+worst+' m in one frame while the body moved .01 m')
})

test('a peck brings the beak to the ground where the engine keeps the food, then lifts it',t=>{
  for(const kind of ['hen','cock']){
    const r=show(t),a={id:'p'+kind,kind,mode:'peck',x:0,y:0,z:0,yaw:0,phase:0,walk:0};let low=9,at=0,high=0
    for(let i=0;i<=Math.ceil(peck.period*60);i++){r.draw(a,i/60);const tip=r.points(r.beaks,0).reduce((b,p)=>p.z>b.z||p.y<b.y-.02?p:b),y=Math.min(...r.points(r.beaks,0).map(p=>p.y));if(y<low){low=y;at=tip.z}high=Math.max(high,y)}
    assert.ok(low>-.004&&low<.012,kind+' beak reaches '+low);assert.ok(high>.3);assert.ok(at>.2&&at<.4*fowlScale[kind],kind+' pecks '+at+' m ahead')
  }
})

test('between two engine steps the bird glides instead of jumping',t=>{
  const r=show(t),{s,hen}=alone();let old=null,worst=0,engine=0,was=[hen.x,hen.z]
  for(let i=0;i<60*60;i++){
    s.time+=1/60;stepAnimals(s,1/60);r.draw(hen,s.time);const p=r.centre(r.bodies,0)
    engine=Math.max(engine,Math.hypot(hen.x-was[0],hen.z-was[1]));was=[hen.x,hen.z]
    if(old)worst=Math.max(worst,Math.hypot(p.x-old.x,p.z-old.z));old=p
    assert.ok(Math.hypot(p.x-hen.x,p.z-hen.z)<.45,'the shown bird stays close to the real one')
  }
  assert.ok(engine>.25,'the engine itself moves in large steps');assert.ok(worst<.03,'largest shown step '+worst)
})

test('sixty birds fit, and drawing twice at one moment changes nothing',t=>{
  const r=show(t),list=Array.from({length:60},(_,i)=>({id:'h'+i,kind:i%2?'hen':'cock',mode:'idle',x:i,y:0,z:0,yaw:i,phase:i,walk:0}))
  r.draw(list,1);assert.deepEqual(r.scene.children.map(m=>m.count),[60,600,480,120,300,300])
  for(const m of r.scene.children)assert.ok(m.count<=m.instanceMatrix.count,'no part is dropped')
  const copy=()=>r.scene.children.map(m=>m.instanceMatrix.array.slice(0,m.count*16)),one=copy();r.draw(list,1);assert.deepEqual(copy(),one)
})
