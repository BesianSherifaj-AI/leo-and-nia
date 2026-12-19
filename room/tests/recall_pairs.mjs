// Paired, isolated navigation trials. The controller sees bearings only through
// its own survey and gets a live target only inside the test's field of view.
import assert from 'node:assert/strict';
import {createMind} from '../mind.js';
import {navigation} from '../navigate.js';
const delta=(x,y)=>Math.atan2(Math.sin(x-y),Math.cos(x-y));
const point=angle=>[1.16*Math.sin(angle),.6,1.16*Math.cos(angle)];
const seen=(id,theta)=>({[id]:{depth:point(theta),eyes:'LR'}});

// A conversation can resume at sighted speaking distance. An ordinary
// approach still has to walk closer, even looking at the very same person.
for(const speaking of [true,false]){
  const {a,time}=resident('Leo');
  const body={halt(){},act(){},sense(){a.sight={Nia:{depth:{x:0,y:1.6,z:3.2}}};}};
  const nav=navigation(a,body,{canStand:()=>true},time);
  nav.start('Nia',speaking);nav.tick();
  assert.equal(nav.active,!speaking);
}

function resident(name){
  const a={name,angle:0,pos:{x:0,z:0},posture:'stand',joints:[0,0,0],study:{active:false}};
  let time=0;
  a.brain=createMind(a,{name:name==='Leo'?'Nia':'Leo',pos:a.pos},{clock:()=>time});
  const advance=()=>time+=.15;
  return {a,advance,time:()=>time};
}

function compare(name,theta,recall){
  const first=resident(name);
  first.a.angle=theta;
  first.a.brain.survey({...seen('pen',theta),...seen('eraser',theta+.2)});
  first.advance();first.a.angle=0;
  first.a.brain.survey({},()=>false); // blocked line of sight
  const saved=JSON.parse(JSON.stringify(first.a.brain.snapshot()));
  assert.deepEqual(saved.spatial.lanes[0],saved.experience.public.locations);
  assert.equal(saved.experience.private.locations.length,0);
  if(!recall){
    saved.spatial.lanes[0]=saved.spatial.lanes[0].filter(e=>e.id!=='pen');
    saved.experience.public.locations=saved.spatial.lanes[0];
  }
  const {a,advance,time}=resident(name);
  a.brain.restore(saved);
  assert.equal(a.brain.rememberedBearing('pen')!==null,recall);
  assert(a.brain.rememberedBearing('eraser')!==null);
  let turns=0,firstSight=null;
  const body={halt(){},sense(){
    // The distractor is in the initial view and must not complete the search.
    a.sight={eraser:{depth:{x:0,y:.6,z:1.16}}};
    if(Math.abs(delta(a.angle,theta))<.32){
      const [x,y,z]=point(theta);
      a.sight.pen={depth:{x,y,z}};
      firstSight??=turns;
    }
  },act(_,action){
    assert.equal(action.type,'turn');
    turns++;a.angle-=action.yaw*Math.PI/180;
  }};
  const nav=navigation(a,body,{canStand:()=>true},time);
  nav.start('pen');
  while(firstSight===null&&nav.active&&turns<15){advance();nav.tick();}
  assert(firstSight>0,'navigation must reacquire the actual target');
  return firstSight;
}

for(const name of ['Leo','Nia']){
  const pairs=[-1.22,1.22,-1.83,1.83,-2.44,2.44].map(angle=>({
    angle,without:compare(name,angle,false),with:compare(name,angle,true)}));
  assert(pairs.every(p=>p.with<=p.without));
  assert(pairs.filter(p=>p.with<p.without).length>=3);
  const {a,advance}=resident(name);
  a.brain.survey(seen('pen',1.83));
  advance();a.brain.survey({},()=>false);
  assert(a.brain.rememberedBearing('pen')>0);
  // A hidden relocation generates no signal. An unobstructed check contradicts
  // the old location. A new observation, then loss of sight, changes the search.
  advance();a.brain.survey(seen('eraser',1.83),p=>p[0]>.5);
  assert.equal(a.brain.rememberedBearing('pen'),null);
  assert.equal(a.brain.snapshot().places.find(e=>e.id==='pen').clue,'checked empty');
  advance();a.brain.survey(seen('pen',-1.83));
  advance();a.brain.survey({},()=>false);
  const fresh=resident(name);
  fresh.a.brain.restore(JSON.parse(JSON.stringify(a.brain.snapshot())));
  assert(fresh.a.brain.rememberedBearing('pen')<0);
  console.log(name,'turns until first confirmed sight after reload',JSON.stringify(pairs));
}
