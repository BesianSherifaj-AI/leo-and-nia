// Cross-entropy search. Score walking, balance, search, turning and braking
// decisions in random layouts. Evaluation uses separate seeds and fixed weights.
import {fit,random} from './search.mjs';
import {stridePolicy,choose} from '../steering.js';
import fs from 'node:fs';
function layouts(n,seed){
  const r=random(seed),cases=[];
  while(cases.length<n){
    const start=[(r()-.5)*9,(r()-.5)*9];
    const target=[(r()-.5)*9,(r()-.5)*9];
    const obs=Array.from({length:6},()=>[(r()-.5)*10,(r()-.5)*10,.5+r()*.64]);
    const valid=(x,z)=>x*x+z*z<6.1**2&&!obs.some(([u,v,a])=>(x-u)**2+(z-v)**2<a*a);
    if(!valid(...start)||!valid(...target)||Math.hypot(start[0]-target[0],start[1]-target[1])<1.4)continue;
    cases.push({start,target,valid,angle:r()*Math.PI*2,stand:r()<.5,goal:.98+r()*.47});
  }
  return cases;
}
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
function rollout(w,{start,target:[u,v],valid,angle,stand,goal}){
  let [x,z]=start,prev=null,found=false,hits=0,travel=0;
  const initial=Math.hypot(u-x,v-z);
  for(let i=0;i<72;i++){
    const dx=u-x,dz=v-z,d=Math.hypot(dx,dz);
    const error=wrap(Math.atan2(dx,dz)-angle);
    if(Math.abs(error)<.77&&stand)found=true;
    const act=choose(w,+stand,+found,found?d:goal,goal,found?error:0);
    if(act===0){if(stand)hits++;stand=true;}
    if(act===1)angle+=found?Math.sign(error)*Math.min(Math.abs(error),.45):.61;
    if(act===2){
      if(!stand||!found){hits++;continue;}
      const a=stridePolicy(w,dx,dz,(du,dv)=>valid(x+du,z+dv),prev,d-goal);
      if(!a){hits++;continue;}
      x+=a.x*a.length;z+=a.z*a.length;travel+=a.length;prev=a;
    }
    if(act===3){
      const ok=stand&&found&&Math.abs(error)<.32&&d<=goal+.075&&d>=goal-.1;
      return [ok?80-i*.23-1.6*(travel-initial)-hits*3:-20-10*Math.abs(d-goal)-hits*3,ok];
    }
  }
  return [-35-10*Math.hypot(x-u,z-v)-hits*3,false];
}
const tr=layouts(95,877),test=layouts(1400,1933);
const evaluate=(p,batch)=>batch.reduce((a,s)=>a+rollout(p,s)[0],0)/batch.length;
const report=(p)=>test.filter(s=>rollout(p,s)[1]).length;
const bounds=[[-1,2],[-1,5],[-.5,1.5],[-2,3],[.16,.37],[-1,5],[-1,5],[-1,3],[-.3,2],[-.3,3]];
const {p,score}=fit(1192,bounds,18,21,p=>evaluate(p,tr));
const summary={seed:1192,rollouts:18*21*tr.length,score,success:report(p),heldOut:test.length,baseline:report([1,0,0,0,.25,4,3,.6,.8,1]),weights:p};
console.log(summary);
fs.writeFileSync('training/steering.json',JSON.stringify(summary,null,2));
fs.writeFileSync('strideWeights.js','// Fitted by training/steering.mjs\nexport const strideWeights='+JSON.stringify(p)+';\n');
