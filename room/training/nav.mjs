import {fit,random} from './search.mjs';
import {steer} from '../workbench.js';
import fs from 'node:fs';
const rnd=random(121);
const cases=Array.from({length:60},(_,i)=>[(rnd()-.5)*7,(rnd()-.5)*9,(rnd()-.5)*6,i%2?.024:.007]);
let trials=0;
const result=fit(1019,[[-1,1.4],[-.5,.5],[-.5,.5],[-1,1.4],[-1,1.4]],16,24,p=>{
  let score=0;
  for(let [x,z,a,s] of cases){
    trials++;
    for(let j=0;j<850;j++){
      const [u,v,b]=steer(p,x,z,a,s);
      if(Math.abs(a)>.0001)a-=b;
      else{x-=u;z-=v;}
      score-=1+.1*(Math.hypot(x,z)+Math.abs(a));
      if(Math.hypot(x,z)<.0001&&Math.abs(a)<.0001)break;
    }
  }
  return score;
});
fs.writeFileSync('training/nav.json',JSON.stringify({...result,trials}));
console.log(trials,result);