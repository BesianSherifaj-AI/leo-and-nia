import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){
  return specifier==='three'?{url:new URL('../vendor/three.module.min.js',import.meta.url).href,shortCircuit:true}:next(specifier,context);
}});
export const T=await import('three');
export const {makeArms}=await import('../hands.js');
export const {createPhysical}=await import('../physical.js');
export const {createMotor}=await import('../motor.js');
import fs from 'node:fs';
export const grips=JSON.parse(fs.readFileSync(new URL('grips.json',import.meta.url)));
export function random(seed){
  return ()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
}
export const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export function fit(seed,bounds,n,m,evaluate,onStep,prior=null){
  const rnd=random(seed), norm=()=>Math.sqrt(-2*Math.log(1-rnd()))*Math.cos(6.2831853*rnd());
  let avg=bounds.map(([l,h],i)=>prior?prior[i]:(l+h)/2),scale=bounds.map(([l,h])=>(h-l)*(prior?.11:.29));
  let best;
  for(let k=0;k<n;k++){
    let pool=[];
    for(let j=0;j<m;j++){
      const p=j===0?avg:j===1&&best?best.p:avg.map((a,i)=>clamp(a+norm()*scale[i],...bounds[i]));
      const score=evaluate(p,k,j);
      pool.push({p,score});
    }
    pool.sort((a,b)=>b.score-a.score);
    const elite=pool.slice(0,Math.max(3,Math.ceil(m*.15)));
    best=pool[0];
    avg=avg.map((v,i)=>elite.reduce((s,b)=>s+b.p[i],0)/elite.length);
    scale=scale.map((v,i)=>Math.max(.004*(bounds[i][1]-bounds[i][0]),.32*v+.68*Math.sqrt(elite.reduce((s,b)=>s+(b.p[i]-avg[i])**2,0)/elite.length)));
    onStep?.(k,best);
  }
  return best;
}
export function scores(points){
  if(points.length<3)return {coverage:0,r:0,err:1,gap:1,arc:0};
  const [x,y]=[0,1].map(i=>points.reduce((s,v)=>s+v[i],0)/points.length);
  const ds=points.map(([u,v])=>Math.hypot(u-x,v-y));
  const r=ds.reduce((s,v)=>s+v,0)/ds.length;
  const err=Math.sqrt(ds.reduce((s,v)=>s+(v-r)**2,0)/ds.length);
  const gap=Math.hypot(points[0][0]-points.at(-1)[0],points[0][1]-points.at(-1)[1]);
  const bins=new Set(),arc=points.reduce((sum,[u,v],i)=>{
    bins.add(Math.floor((Math.atan2(v-y,u-x)+Math.PI)*36/(2*Math.PI)));
    return i?sum+Math.hypot(u-points[i-1][0],v-points[i-1][1]):0;
  },0);
  return {x,y,coverage:bins.size/36,r,err,gap,arc};
}
