import {arena} from './arena.mjs';
import {fit,random} from './search.mjs';
import fs from 'node:fs';
const id=+process.argv[2],role=id?'wipe':'write',sim=arena(id);
const bounds=[[.318,.417],[-.274,-.13],[1.23,1.44],[.086,.175],[1.15,1.99],[.19,.7],[.65,2.52],[-.302,-.132],[-.05,.05],[-.19,.19],[-.074,.074],[-.085,.085],[-.065,.07],[.12,.37],[-.13,.13]];
const groups=[[0,0],[.004,-.006],[-.005,.005]];
let tried=0,pass=0;
const search=fit(42351+id,bounds,13,30,(w,k,j)=>{
  let score=0;
  for(const [dx,dz] of groups){
    const v=sim(w,dx,dz);tried++;if(v.stage==='done')pass++;
    score+=v.score;
    if(v.stage==='grip'||(!dx&&v.stage==='slip'))break;
  }
  return score;
},(k,b)=>{
  console.log(role,k,tried,pass,+b.score.toFixed(2));
  fs.writeFileSync('training/'+role+'.json',JSON.stringify({tried,pass,...b}));
});
const r=random(9917),stats={};
for(let i=0;i<32;i++){
  const v=sim(search.p,(r()-.5)*.019,(r()-.5)*.018);
  stats[v.stage]=(stats[v.stage]||0)+1;
}
console.log({role,stats},search.p,sim(search.p,0,0,true));
fs.writeFileSync('training/'+role+'.json',JSON.stringify({tried,pass,stats,...search}));