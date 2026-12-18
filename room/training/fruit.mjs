// Black-box policy fitting. Object pose is ground truth for rewards only.
// Trials reset two independent skeletons and integrate the production solver.
import {T,makeArms,createPhysical,random,fit} from './search.mjs';
import {muscle} from '../dexterity.js';
import fs from 'node:fs';
const {makeFruit}=await import('../hands.js');
const scene=new T.Scene(),fruit=makeFruit(scene),o=fruit.apple;
const people=['Leo','Nia'].map(name=>{
  const person=new T.Group();scene.add(person);
  return {name,person,arms:makeArms(person)};
});
const [a,b]=people,phys=createPhysical({scene,people,fruit,objects:[fruit.base,o]});
const dt=1/60,round=v=>Math.round(v*100)/100;
const local=p=>p.person.worldToLocal(o.pos.clone()).toArray().map(round);
const step=()=>{for(const p of people)phys.pose(p,dt);phys.tick(dt)};
const hand=p=>phys.state(p).right;
const ranges=[[-.05,.05],[-.047,.047],[-.044,.044],[-.6,.6],[-.65,.65],[-.8,.8],
 ...Array(5).fill([0,1.4]),[.003,.08],[-.033,.033],[0,.265],[-.04,.065],[.025,.14],[.04,.29],
 [-.25,.06],[-.24,.16],[-.31,.07],[-1.5,.5],[.002,.015],[.004,.023],[.1,1],[-.26,.32],[-.32,-.13],[.426,.549]];
// A recipient is rewarded for securing the shared load while the donor
// relinquishes it. Evaluate approach, opposed support and independent lift.
function trial(g,t=null,err=0,debug=false){
  phys.reset();
  const u=g[25],v=g[26];
  a.person.position.set(o.pos.x-u,.016,o.pos.z-v);a.person.rotation.y=0;
  b.person.position.set(0,.016,4);b.person.rotation.y=Math.PI;
  step();step();
  let m={},n={},start=local(a),recv,score=0,first=0,second=0,solo=0,both=0,height=0,lost=false,conflict=0;
  start[0]+=err;start[2]-=err*.6;
  for(let i=0;i<(t?208:88);i++){
    let h=hand(a),q=hand(b);
    phys.control(a,muscle(g,m,h,start,h.shared==='Nia'));
    if(t&&i===83){
      b.person.position.set(o.pos.x+t[25],.016,o.pos.z+t[26]);
      b.person.updateMatrixWorld(true);recv=local(b);
      recv[0]-=err*.6;recv[2]+=err;
    }
    if(recv)phys.control(b,muscle(t,n,q,recv,false));
    step();h=hand(a);q=hand(b);
    const y=o.pos.y-1.094;
    if(debug&&i%10===0)console.log(i,+y.toFixed(3),h.grip,q.grip,m.accepted,h.fingers.map(round),q.fingers.map(round),o.pos.toArray().map(round));
    if(i<83){
      if(h.grip){first++;height=y;}
      score+=h.pressure*.012+(h.grip?.2+Math.min(.19,y)*4:0);
      if(i===82&&(!h.grip||height<.11))return {score:score-60,first,height};
    }else if(t){
      if(q.grip)second++;
      if(q.grip&&h.grip)both++;
      if(!h.grip&&q.grip&&m.accepted&&y>.08)solo++;
      if(!h.grip&&!q.grip){lost=true;break;}
      score+=q.pressure*.01;
      if(i>108&&h.pressure&&q.pressure){
        const x=a.arms.right.hand.position,z=b.arms.right.hand.position;
        const d=Math.hypot(a.person.position.x+x.x-b.person.position.x+z.x,x.y-z.y,a.person.position.z+x.z-b.person.position.z+z.z);
        conflict+=Math.max(0,.05-d);
      }
    }
  }
  if(t)score+=second*.3+Math.min(10,both)+solo*2+(solo>40&&hand(b).grip&&!hand(a).grip&&hand(a).pressure===0?80:0)-(lost?100:0)-conflict*6;
  return {score,first,height,second,both,solo,lost,conflict,clear:hand(a).pressure===0,held:hand(b).grip};
}
const file='training/fruit.json';
const mode=process.argv[2]||'fit',saved=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):null;
const max=Number(process.argv[3]||12),sz=Number(process.argv[4]||36);
if(mode==='pick'){
  const gen=fit(774,ranges.map((r,i)=>i>=17&&i<=21?[0,0]:r),max,sz,(p,k,j)=>{
    const r=trial(p);
    return r.score+(r.height>.11&&r.first>40?(trial(p,null,.004).score+trial(p,null,-.004).score)*.4:0);
  },(k,r)=>console.log(k,r.score.toFixed(1)));
  console.log(trial(gen.p));fs.writeFileSync(file,JSON.stringify({g:gen.p,pick:max*sz}));
}else if(mode==='pair'){
  const dims=[16,17,18,19,20,21];
  const weights=[...dims.map(i=>ranges[i]),...ranges.map((r,i)=>i===13?[-.04,.12]:i===1?[0,.074]:r)];
  const decode=p=>{const g=saved.g.slice();dims.forEach((i,j)=>g[i]=p[j]);return [g,p.slice(dims.length)]};
  const res=fit(272,weights,max,sz,(p,k)=>{
    const [g,t]=decode(p);
    const x=trial(g,t);
    if(x.solo>25)return x.score+.46*trial(g,t,.004).score+.46*trial(g,t,-.004).score;
    return x.score;
  },(k,x)=>console.log(k,x.score.toFixed(1)));
  const [g,t]=decode(res.p);
  console.log(trial(g,t));fs.writeFileSync(file,JSON.stringify({...saved,g,t,pair:max*sz}));
}else if(mode==='refine'){
  // Include the millimetre perturbations where grip was lost in validation.
  const scores=[];
  for(let i=0;i<16;i++){
    const g=saved.g.slice();g[16]=.22+.02*i;
    let worst=Infinity,total=0;
    for(let e=-5;e<=5;e++){
      const r=trial(g,saved.t,e*.001);
      worst=Math.min(worst,r.solo);
      total+=r.score;
    }
    scores.push({g,worst,total});
  }
  scores.sort((a,b)=>b.worst-a.worst||b.total-a.total);
  console.log(scores[0].worst,scores[0].g[16]);
  fs.writeFileSync(file,JSON.stringify({...saved,g:scores[0].g,refine:176}));
}else if(mode==='export'){
  for(let i=-5;i<=5;i++){
    const r=trial(saved.g,saved.t,i*.001);
    if(r.lost||r.both<1||r.solo<60||!r.held||!r.clear)throw Error('Transfer validation failed at '+i);
  }
  fs.writeFileSync('fruitPolicy.js','// Generated by node training/fruit.mjs export\nexport const fruitPolicy='+JSON.stringify(saved)+';\n');
}else{
  for(let e=-.005;e<=.0051;e+=.001)console.log(round(e*1000),JSON.stringify(trial(saved.g,saved.t,e,mode==='trace'&&Math.abs(e)<.0001)));
}