// CPU-only integration tests. All motion below is input from the test harness.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
registerHooks({resolve(specifier,context,next){
  return specifier==='three'?{url:new URL('../vendor/three.module.min.js',import.meta.url).href,shortCircuit:true}:next(specifier,context);
}});
const T=await import('three');
const {createPhysical}=await import('../physical.js');
const {makeArms}=await import('../hands.js');
const {createBody}=await import('../body.js');
const dt=1/60;
const zero=[0,0,0,0,0],curl=[1,1,1,1,1];

function trial(key='pen',side='right',second=false){
  const scene=new T.Scene(),events=[];
  function resident(name,x){
    const root=new T.Group(),person=new T.Group(),head=new T.Group(),bones={};
    root.add(person);person.add(head);scene.add(root);
    root.position.set(x,.016,0);head.position.y=1.49;
    for(const id of [-1,1])for(const part of ['leg','shin','foot'])bones[part+id]=new T.Group();
    return {name,person,root,head,bones,pos:root.position,angle:0,pitch:0,arms:makeArms(person),
      motor:{cancel(){},status(){return {version:0}},tick(){}},
      brain:{event(text){events.push(text)},outcome(){}}};
  }
  const owner=resident('Leo',0),other=resident('Nia',2);
  const people=[owner,other],objects=['apple','pen','eraser','spray','ball'].map((id,i)=>{
    const group=new T.Group();scene.add(group);
    group.position.set(-3,1,-2+i*.7);
    return {group,pos:group.position,movable:true,key:id,tip:id==='pen' ? .147 : 0};
  });
  const obj=objects.find(o=>o.key===key);
  const physical=createPhysical({scene,people,sims:people,objects});
  const body=createBody({scene,people,sims:people,objects,physical,assist:()=>false,clock:()=>0,canStand:()=>true});
  const flex=key==='spray'?[1,0,1,1,1]:curl;
  function tick(n=1){
    for(let i=0;i<n;i++){
      for(const a of people)body.pose(a,dt);
      physical.tick(dt);
    }
  }
  function hand(c={},target=side,who=owner){
    physical.control(who,{side:target,...c});
  }
  const sense=(who=owner)=>body.senses(who);
  const pocket=(type,target=side,who=owner)=>body.act(who,{type,side:target});
  const start={x:side==='right'?-.23:.23,y:1.11,z:.39,pitch:0,fingers:flex};
  hand(start);
  obj.pos.set(start.x,start.y+.016,start.z);
  if(second){
    hand({...start,x:.23,fingers:curl},'left',other);
    objects.find(o=>o.key==='pen').pos.set(2.23,1.126,.39);
  }
  for(const a of people)body.pose(a,0);
  tick(10);
  return {owner,other,obj,physical,objects,body,events,tick,hand,sense,pocket,side,key,flex,scene};
}

const right='right',left='left';
const sign=side=>side===left ? 1 : -1;
function command(f,side,control,n=60){
  f.body.act(f.owner,{type:'hand',side,...control});
  f.tick(n);
}
function store(f){
  const {side,key,obj,pocket,sense}=f;
  const before=sense();
  assert.equal(before[side].holding,key);
  assert(before[side].loadKg>0 && before[side].strain>0 && before[side].strain<=1);
  assert(Number.isFinite(before[side].slipSpeed));
  assert.equal(pocket('store'),false,'Cannot store beyond reach');
  assert.equal(pocket('retrieve'),false,'Cannot retrieve from an empty pocket');
  assert.equal(pocket('store',side,f.other),false,'Cannot store a stranger’s support');
  const [x,y,z]=before.pocket.point;
  command(f,side,{x,y,z});
  assert(sense().pocket[side].ready,JSON.stringify([key,side,sense().pocket]));
  const p=obj.pos.clone(),q=obj.group.quaternion.clone();
  assert(pocket('store'));
  assert.equal(obj.pocket,f.owner.name);
  assert.equal(obj.group.parent,f.scene);
  assert(obj.pos.equals(p)&&obj.group.quaternion.equals(q),'No snap on storage');
  assert.equal(sense()[side].holding,undefined);
  assert.equal(sense().pocket.item,key);
  assert.equal(sense(f.other).pocket.item,null);
  assert.equal(pocket('store'),false,'Slot already full');
  command(f,side,{fingers:zero},24);
  command(f,side,{x:sign(side)*.24,z:.37},30);
  assert.equal(pocket('retrieve'),false,'No retrieval from a distance');
  assert.equal(pocket('retrieve',side,f.other),false,'No access to someone else’s pocket');
  assert(sense().contacts.some(c=>c.part==='belt'&&c.pressure>0));
}
let corrections=0;
function retrieve(f,side){
  const {sense,obj,pocket}=f;
  const [x,y,z]=sense().pocket.point;
  command(f,side,{x,y,z,pitch:0,fingers:zero},30);
  assert(!pocket('retrieve',side),'An open hand cannot recover a load');
  command(f,side,{fingers:f.flex},25);
  assert(sense().pocket[side].contact);
  if(!sense().pocket[side].ready){
    // Mimic a second request from a resident who feels fingers pressed
    // against the tool but very little pressure against the palm.
    const h=sense()[side];
    assert(h.palm<.25 && Math.max(...h.pads)>.8);
    assert(!pocket('retrieve',side),'Weak contact leaves the belt engaged');
    command(f,side,{x:h.x-.002*sign(side)},10);
    corrections++;
  }
  assert(sense().pocket[side].ready);
  assert(sense()[side].touching.includes(f.key));
  const p=obj.pos.clone(),q=obj.group.quaternion.clone();
  assert(pocket('retrieve',side));
  assert.equal(obj.pocket,undefined);
  assert.equal(obj.group.userData.pocket,undefined);
  assert.equal(sense().pocket.item,null);
  assert(obj.pos.equals(p)&&obj.group.quaternion.equals(q),'No snap on retrieval');
  command(f,side,{x:sign(side)*.22,z:.32});
  assert.equal(sense()[side].holding,f.key,'Grip survives the initial carry');
  assert(obj.pos.distanceTo(p)>.18,'A loaded hand can actually move the object');
  command(f,side,{fingers:zero});
  assert.equal(sense()[side].holding,undefined);
  assert(obj.pos.y<p.y-.5,'Opening the grip restores free fall');
}
for(const key of ['pen','eraser','apple','spray'])for(const from of [left,right])for(const to of [left,right]){
  const f=trial(key,from);
  store(f);
  const local=f.owner.person.worldToLocal(f.obj.pos.clone());
  for(let i=0;i<50;i++){
    f.owner.pos.z-=.012;f.owner.angle+=.016;
    f.tick();
  }
  assert(f.owner.person.worldToLocal(f.obj.pos.clone()).distanceTo(local)<1e-5);
  assert.equal(f.sense().pocket.item,key);
  const snap=JSON.parse(JSON.stringify(f.physical.snapshot(false)));
  f.physical.reset();
  assert.equal(f.obj.pocket,undefined);
  assert.equal(f.sense().pocket.item,null);
  f.physical.restore(snap);
  assert.equal(f.sense().pocket.item,key);
  assert.equal(f.obj.pocket,'Leo');
  assert(!f.pocket('retrieve',to),'A saved contact cannot authorize retrieval');
  f.tick(3);
  retrieve(f,to);
}
console.log('16/16 storage, ownership, carry, save, reset, pressure-gated retrieval and release combinations passed, corrections',corrections);

{
  const f=trial('apple');
  // A direct actuator impulse bypasses the loaded manual speed limiter.
  f.hand({x:.24,z:.25});f.tick();
  assert(f.sense().right.slipSpeed>.1,'Relative slip is measurable under abrupt load');
  f.tick(40);
  assert(!f.pocket('store'),'A dropped object cannot be recovered from stale finger data');
}
{
  const f=trial('ball');
  f.physical.reset();
  f.obj.pos.set(0,1.016,.24);
  for(const side of [left,right])f.hand({x:sign(side)*.108,y:1,z:.24,pitch:0,fingers:zero},side);
  f.tick();
  assert.equal(f.sense().left.holding,'ball');
  assert(!f.pocket('store',left));
  assert.match(f.events.at(-1),/wide/);
}
{
  const f=trial('spray');
  store(f);
  command(f,right,{x:0,y:1,z:.24,pitch:0,fingers:curl});
  assert(!f.sense().contacts.some(c=>c.material==='trigger'),'Pocket disables the spray trigger');
  command(f,right,{fingers:zero});
  command(f,right,{x:-.24,y:1.1,z:.36});
  // A supine posture keeps the belt above ground. Roll the test rig over
  // to push the load against a solid floor and force a release.
  f.body.act(f.owner,{type:'posture',posture:'lie'});
  f.tick(100);
  assert.equal(f.sense().pocket.item,'spray');
  f.owner.flex=[Math.PI/2,-Math.PI/2,0,.225];
  f.tick(120);
  assert.equal(f.sense().pocket.item,null);
  assert(f.events.some(e=>e.includes('knocked out')));
  assert(f.obj.pos.y>=.016);
}
{
  const f=trial('apple',right,true);
  store(f);
  const {objects,physical,body,other,owner}=f;
  assert.equal(f.sense(other).left.holding,'pen');
  body.act(other,{type:'hand',side:left,x:0,y:1,z:.24});
  f.tick(65);
  assert(f.pocket('store',left,other));
  const saved=JSON.parse(JSON.stringify(physical.snapshot()));
  physical.reset();physical.restore(saved);f.tick(2);
  assert.equal(f.sense(owner).pocket.item,'apple');
  assert.equal(f.sense(other).pocket.item,'pen');
  const clone=saved.bodies.find(row=>row.key==='eraser');
  Object.assign(clone,{pocket:'Nia',offset:[0,0,0],rotation:[0,0,0,1]});
  physical.restore(saved);
  assert.equal(objects.filter(o=>o.pocket==='Nia').length,1,'Reject duplicate slots');
  for(const row of saved.bodies)delete row.pocket;
  physical.restore(saved);
  assert(objects.every(o=>!o.pocket),'Older snapshots cannot inherit stale ownership');
}
console.log('Slip, oversized ball, trigger lockout, floor impact, two wearers and legacy save checks passed.');

