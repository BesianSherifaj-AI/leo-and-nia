// Fit lower-body and grip feedback, then evaluate handoff under sensory noise.
// Only the training rig seeds poses. Never run in the live world.
import {T,makeArms,createPhysical,fit} from './search.mjs';
import fs from 'node:fs';
const {createBody}=await import('../body.js'),{makeFruit}=await import('../hands.js');
const {lowReach}=await import('../lowReach.js'),{muscle}=await import('../dexterity.js');
const {fruitPolicy:{t}}=await import('../fruitPolicy.js');
const scene=new T.Scene(),fruit=makeFruit(scene),o=fruit.apple;
const people=['Leo','Nia'].map(name=>{
  const root=new T.Group(),person=new T.Group(),bones={};root.add(person);scene.add(root);
  function joint(id,parent,x,y){const n=bones[id]=new T.Group();parent.add(n);n.position.set(x,y,0);return n;}
  for(const s of [-1,1]){
    const leg=joint('leg'+s,person,.1*s,.905),shin=joint('shin'+s,leg,0,-.415);
    joint('foot'+s,shin,0,-.376);
  }
  return {name,person,root,head:joint('head',person,0,1.49),bones,arms:makeArms(person),pos:root.position,angle:0,pitch:0};
});
const [a,b]=people,objects=[o],phys=createPhysical({scene,people,fruit,objects});
const body=createBody({scene,people,objects,physical:phys});
const dt=1/60,round=v=>Math.round(v*100)/100;
const local=p=>p.person.worldToLocal(o.pos.clone()).toArray().map(round);
const step=()=>{for(const p of people)body.pose(p,dt);phys.tick(dt);};
const hand=p=>phys.state(p).right;
const ranges=[[-.38,-.255],[.345,.526],[.52,.92],[2.33,2.67],[3,7],[.2,.88],
 [-.035,.035],[-.03,.045],[-.04,.04],[-.49,.28],[-.34,.34],[-.4,.4],
 [-.05,.065],[.025,.29],[-.155,.055],[0,1.65]];
function trial(w,err=0,trace=false){
  people.forEach(body.home);phys.reset();
  o.pos.set(0,.092,0);
  a.pos.set(-w[0],.016,-w[1]);b.pos.set(0,.016,4);b.angle=Math.PI;
  step();step();
  let m={},n={},recv=null,score=0,lift=0,solo=0,both=0,got=false,misses=0,early=0,touch=0,up=0;
  for(let i=0;i<345;i++){
    const h=hand(a),q=hand(b);
    let point;
    if(!m.origin&&a.joints[2]>=w[3]-.006){
      point=local(a);
      point[0]+=err;point[2]-=err*.6;
    }
    const cmd=lowReach(w,a,m,h,point,h.shared==='Nia');
    if(cmd)phys.control(a,cmd);
    if(!recv&&h.holding&&a.joints[2]<.001&&m.pressure===1){
      if(++up>=12){
        b.pos.set(o.pos.x+t[25],.016,o.pos.z+t[26]);
        body.pose(b,0);
        recv=local(b);recv[0]-=err*.6;recv[2]+=err;
      }
    }
    if(recv)phys.control(b,muscle(t,n,q,recv,false));
    step();
    const y=o.pos.y;
    if(trace&&i%10===0)console.log(i,round(a.joints[2]),m.origin,local(a),[h.x,h.y,h.z].map(round),h.grip,q.grip,round(y),h.pressure.toFixed(1));
    if(!recv){
      if(h.pressure)touch++;
      score+=h.pressure*.012;
      if(h.holding){
        got=true;misses=0;
        lift=Math.max(lift,y-.092);score+=.06;
      }else if(got&&++misses>6)break;
      if(m.origin&&!got&&++early>55)break;
    }else{
      if(q.holding&&h.holding)both++;
      if(q.holding&&!h.holding&&m.accepted&&y>1.18)solo++;else solo=0;
      if(!h.holding&&!q.holding||solo>=65)break;
    }
  }
  const ok=both>=1&&solo>=65&&hand(b).grip&&!hand(a).pressure;
  score+=Math.min(1.22,lift)*130+Math.min(.11,Math.max(0,lift-1.1))*350+Math.min(4,both)+solo*2+(ok?120:0)+(recv?40:0);
  return {score,lift,ok,both,solo,got,up,touch};
}
const file=process.env.FIT_FILE||'training/floor.json',mode=process.argv[2]||'test';
const saved=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):null;
if(mode==='export'){
  const policies=['floor','floor-alt'].map(key=>JSON.parse(fs.readFileSync('training/'+key+'.json')));
  for(const p of policies){
    for(let i=-5;i<=5;i++){
      const result=trial(p.w,i*.001);
      if(!result.ok)throw Error('Reject unverified pickup '+p.seed+' at '+i+' mm');
    }
    console.log('Verified',p.seed);
  }
  fs.writeFileSync('floorPolicy.js','// Generated with node training/floor.mjs export\nexport const floorPolicy='+JSON.stringify(policies)+';\n');
}else if(mode==='fit'){
  const gen=+process.argv[3]||10,size=+process.argv[4]||32;
  let total=0,success=0;
  const best=fit(+(process.argv[5]||8691),ranges,gen,size,(w,k,j)=>{
    const r=trial(w);
    total++;success+=+r.ok;
    if(r.ok){
      const ds=[-.004,.004,...(k>=gen*.65?[-.002,.002]:[])].map(e=>trial(w,e));
      return r.score+Math.min(...ds.map(x=>x.score))+.2*ds.reduce((n,x)=>n+x.score,0)/ds.length;
    }
    return r.score;
  },(k,r)=>console.log(k,round(r.score),success,total));
  const model={w:best.p,seed:+process.argv[5]||8691,gen,size,success,total};
  console.log(model,trial(model.w));fs.writeFileSync(file,JSON.stringify(model));
}else{
  const w=saved?.w||ranges.map(([x,y])=>(x+y)/2);
  
  for(let i=-5;i<=5;i++){
    if(mode==='trace'&&i!==0)continue;
    const r=trial(w,i*.001,mode==='trace');console.log(i,r);
  }
}
