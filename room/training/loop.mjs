// Evolution uses a shape score only. No teacher positions or target velocities.
import {fit,scores,random} from './search.mjs';
import {guide,beginWork} from '../workbench.js';
import fs from 'node:fs';
const n=210,evalNet=net=>{
  const s=beginWork(),pts=[],h={x:0,y:0,z:0,pitch:0,yaw:0,roll:0};
  for(let i=0;i<n;i++){
    guide(Array(15).fill(0),net,s,h,1,0);
    const [p,q]=s.cells;
    pts.push(net.length>6?[p*net[6]+q*net[7],q*net[8]]:s.cells);
    if(Math.max(...s.cells.map(Math.abs))>=.15)return {score:-50+i/10};
  }
  const v=scores(pts);
  return {score:4*v.coverage-55*v.err-25*v.gap-25*Math.abs(v.r-.095)-5*Math.abs(v.arc-.60),v};
};
const result=fit(7845,[[-.024,.024],[-.06,.06],[-.06,.06],[-.024,.024],[-.11,.11],[-.11,.11]],65,220,p=>evalNet(p).score);
const rand=random(9124);
for(let j=0;j<38000;j++){
  const g=rand()**3*.018, p=result.p.slice();
  if(j%2){
    const i=Math.floor(rand()*6);p[i]+=g*(rand()-.5);
  }else{
    const i=j%4===0?0:1;
    const d=g*(rand()-.5);
    p[i]+=d;p[3-i]+=(i?1:-1)*d;
  }
  const score=evalNet(p).score;
  if(score>result.score){result.score=score;result.p=p;}
}
result.p.push(1,0,1);
for(let i=0;i<5500;i++){
  const p=result.p.slice();
  p[6+Math.floor(rand()*3)]+=(rand()-.5)*rand()**2*.5;
  const score=evalNet(p).score;
  if(score>result.score){result.score=score;result.p=p;}
}
const stats=evalNet(result.p);
console.log(result,stats);
if(stats.score<3.8)throw Error('Inadequate coverage');
fs.writeFileSync('training/loop.json',JSON.stringify({net:result.p,n,trials:65*220+43500,...stats}));

