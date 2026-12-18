import {random,grips,T,createPhysical,makeArms,createMotor,scores} from './search.mjs';
import {beginWork,guide} from '../workbench.js';
import fs from 'node:fs';
export const loop=JSON.parse(fs.readFileSync('training/loop.json'));
// Same hand, tray, tool and collision solver as the live egg. Never sends actor inputs to a viewer.
export function arena(id){
  const scene=new T.Scene(),person=new T.Group(),mat=new T.MeshBasicMaterial(),group=new T.Group();
  const a={name:grips[id].owner,person,pos:person.position,arms:makeArms(person,mat,mat,mat)};
  const key=id?'eraser':'pen';
  const item={key,movable:true,group,pos:group.position,tip:id?.139:.147};
  item.pos.set(6.101,.971,id?.755:-.75);
  item.home=item.pos.clone();group.rotation.y=Math.PI/2;
  person.rotation.y=Math.PI/2;scene.add(person,group);
  let pts=[],touch=0;
  const kit={bounds:{x:6.27,y:1.444,w:2.38,h:1.19},pen:{home:new T.Vector3(6.101,.971,-.75)},eraser:{home:new T.Vector3(6.101,.971,.755)},
    mark(o,s,p){pts.push([person.position.z-p.z,p.y-.016]);}};
  const phys=createPhysical({scene,people:[a],objects:[item],kit});
  a.physical=phys;const motor=createMotor(a);
  if(!motor.load(grips[id]))throw Error('Invalid saved grip');
  const dt=1/60;
  const tick=()=>{motor.tick(dt);phys.pose(a,dt);phys.tick(dt);};
  let count=0;
  return (w,dx=0,dz=0,detail=false)=>{
    count++;motor.cancel();phys.reset();pts=[];
    const x=w[1]+dx,z=w[0]+dz;
    person.position.set(item.home.x-z,.016,item.home.z+x);
    const round=n=>Math.round(n*100)/100;
    const point=[x,.955,z].map(round);
    a.sight={[key]:{point}};
    tick();motor.reach({hand:'right',kind:key,point,grip:true});
    let lifted=0;
    for(let k=0;k<101;k++){
      tick();
      if(a.sensation.right.grip)lifted=Math.max(lifted,item.pos.y-.971);
    }
    if(!a.sensation.right.grip||lifted<.035)return {score:lifted*2,stage:'grip',lifted};
    const state=beginWork(),depth=z+.169,trace=[];
    let best=100,fell=false,misses=0;
    // Static surface goal for calibration. Test ink is randomized for the eraser.
    const rng=random(919+(dx*1e5|0)+(dz*1e6|0));
    const dots=id?Array.from({length:22},()=>[-.3+.2*rng(),1.21+.2*rng()]):null;
    for(let i=0;i<360;i++){
      const s=phys.state(a),h=s.right;
      if(!h.grip){fell=true;break;}
      const pressure=s.contacts.find(c=>c.part==='right tool tip')?.pressure||0;
      const focus=id?dots[0]:null;
      const cmd=guide(w,id?null:loop.net,state,h,pressure,depth,focus);
      phys.control(a,cmd);
      tick();
      if(detail&&i%20===0)trace.push([i,h.x,h.y,h.z,h.pitch,pressure,item.pos.x,pts.length].map(v=>+v.toFixed(3)));
      const axis=new T.Vector3(0,1,0).applyQuaternion(group.quaternion);
      const gap=6.27-item.pos.x-axis.x*item.tip;
      best=Math.min(best,Math.abs(gap)+Math.abs(1-axis.x)*.06);
      if(state.pressed&&!pressure)misses++;
      if(id&&pts.length){
        const [px,py]=pts.at(-1);
        for(let k=dots.length-1;k>=0;k--)if(Math.hypot(dots[k][0]-px,dots[k][1]-py)<.061)dots.splice(k,1);
        if(!dots.length)break;
      }
      if(!id&&state.samples>=loop.n)break;
      if(state.loss>18||(!state.pressed&&i>125))break;
    }
    const v=scores(pts), held=!fell;
    const good=id?22-dots.length:state.samples;
    const done=held&&(id?good===22:good>=loop.n&&v.coverage>.95&&v.err<.012&&v.gap<.018);
    let score=.6+Number(held)-Math.min(1,best*6)+Math.min(lifted,.09)*4;
    if(pts.length)score+=.8+3*good/(id?22:loop.n)-misses*.012;
    if(!id&&good>120)score+=v.coverage*1.7-14*v.err-6*v.gap-6*Math.abs(.095-v.r);
    if(done)score+=3;
    return {score,stage:done?'done':fell?'slip':!pts.length?'approach':'contact',lifted,good,misses,...(detail?{v,trace}:{})};
  };
}
