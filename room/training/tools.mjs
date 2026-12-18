// Offline evolution and blind validation against the live physics implementation.
import {T,makeArms,createPhysical,fit} from './search.mjs';
import fs from 'node:fs';
const {createBody}=await import('../body.js'),{floorGrip}=await import('../floorGrip.js');
const scene=new T.Scene(),group=new T.Group();scene.add(group);
const key=process.argv[2]||'pen',wide=key==='ball',apple=key==='apple';
const r=wide?.144:apple?.076:key==='spray'?.035:.025;
const o={key,group,pos:group.position,movable:true,tip:key==='pen'?.147:.139};
const people=['Learner'].map(name=>{
  const root=new T.Group(),person=new T.Group(),bones={};root.add(person);scene.add(root);
  function joint(id,parent,x,y){const n=bones[id]=new T.Group();parent.add(n);n.position.set(x,y,0);return n;}
  for(const s of [-1,1]){
    const leg=joint('leg'+s,person,.1*s,.905),shin=joint('shin'+s,leg,0,-.415);
    joint('foot'+s,shin,0,-.376);
  }
  return {name,person,root,head:joint('head',person,0,1.49),bones,arms:makeArms(person),pos:root.position,angle:0,pitch:0};
});

const [a]=people,objects=[o],phys=createPhysical({scene,people,objects});
const body=createBody({scene,people,objects,physical:phys});
const dt=1/60,round=v=>Math.round(v*1000)/1000;
const step=()=>{body.pose(a,dt);phys.tick(dt);};
const ranges=[wide?[-.03,.03]:[-.371,-.24],wide?[.61,.735]:[.315,.455],[.53,.88],[2.41,2.68],[2.8,5.3],
 wide?[-.145,-.07]:[-.036,.033],wide?[-.062,.067]:[.005,.068],[-.022,.022],
 wide?[-.3,1.82]:[1.4,1.72],[-.1,.1],[-.16,.16],
 ...Array.from({length:5},()=>[.24,1]),[.06,.42],
 wide?[-.14,-.075]:[-.3,-.19],[1.18,1.41],[.33,.45],[.5,1.9],[.015,.11],[.36,2]];
function trial(w,angle=0,err=0,trace=false){
  body.home(a,0);phys.reset();o.pos.set(0,.016+r,0);
  if(!wide&&!apple)group.rotation.set(Math.PI/2,angle,0,'YXZ');
  a.pos.set(-w[0],.016,-w[1]);step();step();
  const m={key};let score=0,lift=0,held=0,up=0,touch=0,eq=0,digit=0,loss=0;
  for(let i=0;i<290;i++){
    const hands=phys.state(a),h=hands.right;
    let p;
    if(!m.origin&&a.joints[2]>=w[3]-.002){
      p=a.person.worldToLocal(o.pos.clone()).toArray();p[0]+=err;p[2]-=.57*err;
    }
    floorGrip(w,a,m,hands,p,angle,wide,phys.control);
    step();
    const y=o.pos.y;
    if(trace&&i%8===0)console.log(i,round(a.joints[2]),[h.x,h.y,h.z].map(round),h.grip,round(y),h.pads.map(round),o.pos.toArray().map(round));
    if(h.pressure){touch++;score+=h.pressure*.013;digit=Math.max(digit,h.pads.filter(x=>x>.01).length);}
    if(h.holding===key&&(!wide||hands.left.holding===key)){
      held++;loss=0;
      lift=Math.max(lift,y-.016-r);score+=.19;
      if(a.joints[2]<.0005&&y>1.10)up++;
      if(up>=35)break;
    }else if(held&&++loss>5)break;
    if(m.origin&&!held&&++eq>48)break;
  }
  const dir=new T.Vector3(0,1,0).applyQuaternion(group.quaternion);
  const ok=up>=35&&(wide||apple||dir.z>.89);
  score+=digit*.13+Math.min(1.17,lift)*120+up*1.7+(ok?130:0);
  if(!wide&&!apple&&up)score+=dir.z*25;
  return {score,lift,ok,held,up,touch,dir:dir.toArray().map(round)};
}
const seed=+(process.argv[4]||4201),mode=process.argv[3]||'test';
const file='training/'+key+'-'+seed+'.json';
if(seed>=4500&&seed<4600){
  // Reserve extra knee/head clearance for a second person beside the load.
  ranges[1]=wide?[.665,.735]:[.415,.475];
  ranges[2]=wide?[.565,.675]:[.54,.695];
}
const saved=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):null;
const angles=wide||apple?[0]:[0,1.3,-1.3,2.7,-2.7,.65,-.65,1.9,-1.9,Math.PI];
if(mode==='verify'){
  const list=process.argv.slice(4).map(Number).map(id=>{
    const model=JSON.parse(fs.readFileSync('training/'+key+'-'+id+'.json'));
    const turns=[];
    const angles=wide?[0]:Array.from({length:39},(_,i)=>i%2?-.15*Math.ceil(i/2):.15*Math.ceil(i/2));
    for(const t of angles){
      if([0,.00085,-.00085].every(e=>trial(model.w,t,e).ok))turns.push(+t.toFixed(2));
    }
    console.log(key,id,turns.length,turns.join(','));
    return {...model,turns};
  }).filter(v=>v.turns.length);
  if(!list.length)throw Error('No validated stance for '+key);
  fs.writeFileSync('training/verified-'+key+'.json',JSON.stringify(list));
}else if(mode==='fit'){
  const gen=+process.argv[5]||16,size=+process.argv[6]||36;
  let total=0,success=0;
  const best=fit(seed,ranges,gen,size,(w,k,j)=>{
    const run=(u,e)=>{const r=trial(w,u,e);total++;success+=+r.ok;return r;};
    const side=seed>=4600?2.24:0;
    const r=run(side,0);
    if(!r.ok)return r.score;
    const ds=side?[run(side,-.001),run(side,.001),run(side-.15,0),run(side+.15,0)]:wide||apple?[run(0,-.002),run(0,.002)]:[run(.47,.001),run(-.47,-.001),run(.08,-.002),...(k>=gen*.4?[run(-1.06,.001),run(1.06,-.001)]:[])];
    return 400+Math.min(...ds.map(x=>x.score))+.9*ds.reduce((n,x)=>n+x.score,0)/ds.length+.1*r.score;
  },(k,r)=>console.log(k,round(r.score),success,total),process.argv[7]?JSON.parse(fs.readFileSync('training/'+process.argv[7]+'.json')).w.map((x,i)=>Math.min(ranges[i][1],Math.max(ranges[i][0],x))):null);
  const model={w:best.p,seed,gen,size,success,total};
  console.log(model,trial(model.w));fs.writeFileSync(file,JSON.stringify(model));
}else{
  const w=saved?.w||ranges.map(([l,h])=>(l+h)/2);
  if(mode==='trace')console.log(trial(w,+process.argv[5]||0,0,true));
  else for(const angle of angles){const t=trial(w,angle);console.log(round(angle),t.ok,round(t.lift),t.held,t.dir);}
}
