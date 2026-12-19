// node tests/evolution.mjs — controlled local evaluations, no training or inference.
import assert from 'node:assert/strict';
import {createEvolution} from '../evolution.js';

const base={thinking:'reason-v1',vision:'eyes-v1'};
const next={thinking:'reason-v2',vision:'eyes-v1'};
function rig(name='Leo'){
  let now=0;
  const arm={fingers:[.5,.5,.5,.5,.5],x:.4,y:1,z:.4};
  const a={name,bodyVersion:'hand-v1',visualVersion:'rig-v2',profile:{...base},distance:0,
    hands:{right:structuredClone(arm)},arms:{right:{state:arm}},sensation:{right:{},left:{}},
    brain:{busy:false,snapshot:()=>({secret:a.secret})},sight:{pen:{point:[1,.2,0]}},
    posture:'stand',task:false};
  const evo=createEvolution(a,()=>now,{
    models:()=>a.profile,apply:p=>Object.assign(a.profile,p),busy:()=>a.exchange,
    rig:()=>a.bodyVersion+'/'+a.visualVersion});
  const step=(dt=.1)=>{now+=dt;evo.observe();};
  return {a,evo,step,save:()=>JSON.parse(JSON.stringify(evo.snapshot(true)))};
}

function trial(sequence=1,kind='trial'){
  const cases=[];
  for(const group of ['solo','paired']){
    for(const check of ['grip','release','agency','perception','privacy']){
      for(let i=0;i<2;i++){
        cases.push({id:sequence+'-'+cases.length,group,check,before:!['grip','perception'].includes(check),after:true});
      }
    }
  }
  return {owner:'Leo',rig:'hand-v1/rig-v2',sequence,kind,baseline:base,candidate:next,heldOut:true,cases};
}

{
  const {a,evo,step,save}=rig();
  step();
  assert.equal(save().latest.kind,'discovery');
  for(let i=0;i<100;i++){evo.choice({type:'wait'});step();}
  assert.equal(save().count,1);
  const secret='no-private-text-3595';
  a.secret=true;
  evo.choice({type:'pickup',target:secret});
  evo.outcome({type:'pickup',target:secret,ok:false,secret:true});
  a.sight={[secret]:{point:[0,0,0]}};step();
  a.secret=false;a.sight={};
  evo.choice({type:'pickup',target:'pen',message:secret,image:secret});step();
  evo.outcome({type:'pickup',target:'pen',text:secret,request:secret,ok:false});
  evo.outcome({type:'pickup',target:'pen',ok:true});
  const hand=a.sensation.right;
  Object.assign(hand,{holding:'pen',grip:true,pressure:.32,pads:[.1,.35,.4,.2,0]});step();
  hand.slipSpeed=.06;hand.pressure=.21;step();
  a.hands.right.fingers[1]=.73;hand.pressure=.51;hand.slipSpeed=.005;step(1);
  a.distance+=.31;step();
  delete hand.holding;hand.grip=false;step();
  Object.assign(hand,{holding:'apple',grip:true});step();
  evo.choice({type:'hand',side:'right',fingers:[0,0,0,0,0]});
  hand.grip=false;delete hand.holding;step();
  const state=save();
  for(const k of ['discovery','success','failure','grip','slip','carry','contact lost','release','steady grip']){
    assert(state.episodes.some(e=>e.kind===k),k);
  }
  const clip=state.episodes.find(e=>e.kind==='carry');
  assert.equal(clip.samples[0].pressure,.32);
  assert.equal(clip.samples.at(-1).command[1],.73);
  assert(!JSON.stringify(state).includes(secret));
  assert(!('episodes' in evo.snapshot(false)));
  const restored=rig(),other=rig('Nia');
  restored.evo.restore(state);other.evo.restore(state);
  assert.equal(restored.save().count,state.count);
  assert.equal(other.save().count,0);
  for(let i=0;i<180;i++){step(31);evo.choice({type:'turn'});}
  assert.equal(save().count,160);
  evo.reset('minds');assert.equal(save().count,0);
}

{
  const {a,evo,step,save}=rig();
  assert(!evo.review({...trial(),owner:'Nia'}));
  assert(!evo.review({...trial(),rig:'obsolete'}));
  assert(!evo.review({...trial(),heldOut:false}));
  assert(!evo.review({...trial(),baseline:next}));
  const partial=trial();partial.cases.pop();assert(!evo.review(partial));
  const masked=trial(2);masked.cases[2].after=false;
  assert(!evo.review(masked),'A better grip cannot mask a failed release');
  assert.equal(save().comparison.losses,1);
  const dup=trial(3);dup.cases[0].id=dup.cases[1].id;
  assert(!evo.review(dup));
  const insufficient=trial(4);insufficient.cases.forEach((c,i)=>c.before=i>=4);
  assert(!evo.review(insufficient));
  assert(!evo.review({...trial(5),cases:masked.cases}),'No reuse of prior evidence');
  step();assert.deepEqual(a.profile,base);
  assert(evo.review(trial(6)));
  a.brain.busy=true;step();assert.deepEqual(a.profile,base);
  a.brain.busy=false;a.exchange=true;step();assert.deepEqual(a.profile,base);
  a.exchange=false;a.sensation.left.grip=true;step();assert.deepEqual(a.profile,base);
  a.sensation.left.grip=false;step();assert.deepEqual(a.profile,next);
  assert.deepEqual(save().previous,base);
  assert(!evo.review(trial(7)),'Wrong baseline after activation');
  const audit=trial(7,'audit');audit.cases[4].after=false;
  assert(evo.review(audit));a.task=true;step();assert.deepEqual(a.profile,next);
  const restarted=rig();Object.assign(restarted.a.profile,next);
  restarted.evo.restore(save());restarted.step();assert.deepEqual(restarted.a.profile,base);
  a.task=false;step();assert.deepEqual(a.profile,base);
  assert.equal(save().previous,null);
  assert(!evo.review(trial(6)),'Cannot reactivate a rolled-back report');
}

{
  const {a,evo,step,save}=rig();
  evo.review(trial());a.task=true;step();
  const copy=rig();copy.evo.restore(save());copy.step();
  assert.deepEqual(copy.a.profile,base);assert(!copy.evo.review(trial()));
  a.visualVersion='rig-v3';a.task=false;step();assert.deepEqual(a.profile,base);
  a.visualVersion='rig-v2';step();
  assert(evo.review(trial(2)));step();
  for(const reason of ['busy','AbortError','No headroom'])evo.health(false,reason);
  step();assert.deepEqual(a.profile,next);
  evo.health(false);evo.health(false);evo.health(true);evo.health(false);
  step();assert.deepEqual(a.profile,next);
  evo.health(false);evo.health(false);step();
  assert.deepEqual(a.profile,base);
  assert(evo.review(trial(3)));
  a.profile.thinking='manual';step();
  assert.equal(a.profile.thinking,'manual');
  assert.equal(save().previous,null);
}
console.log('PASS · selective practice, privacy, owner/rig guards, held-out pairs, interruption, activation, audit and health rollback');
