import {supportCorrection} from './reflex.js';
import {restHand} from './hands.js';
import {sightFilter} from './sight.js';
import {athletics,athleticAction} from './athletics.js';
import * as THREE from 'three';
const {clamp,degToRad:rad,radToDeg:deg}=THREE.MathUtils;
const V=THREE.Vector3;
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
const approach=(a,b,d)=>a+clamp(b-a,-d,d);
const round=x=>Math.round(x*100)/100;
const limits={spine:[-12,24],hip:[-45,18],knee:[0,72],ankle:[-25,25]};
const neutral=()=>({spine:0,hip:0,knee:0,ankle:0});
// Limit a raised foot by the clearance of the same heel and toe probes
// reported by floorSupport(). The other foot remains on the ground.
function solePitch(hip,knee,angle){
  const height=.114+.415*(1-Math.cos(hip))+.376*(1-Math.cos(hip+knee));
  const clear=t=>height>=.114*Math.cos(t)+(t>0?.19:-.102)*Math.sin(t);
  if(clear(angle))return angle;
  let lo=0,hi=angle;
  for(let i=0;i<10;i++){
    const mid=(lo+hi)*.5;
    if(clear(mid))lo=mid;else hi=mid;
  }
  return lo;
}
const poses={
  // Torso inclination, hip and knee flexion, minimum hip height.
  stand:[0,0,0,.13],bend:[1.04,-.52,.87,.13],crouch:[.55,-1.32,2.48,.16],
  sit:[.05,-1.55,.01,.159], lie:[-Math.PI/2,-Math.PI/2,0,.225]
};
export function createBody({people,sims,objects,physical,kit,canStand,step,scene,clock,assist,lower,roof,section}){
  const skills=athletics({objects,physical,step});
  const homes=people.map(a=>[a.pos.x,a.pos.z,a.angle,a.pitch]);
  const ray=new THREE.Raycaster(),dir=new V(),origin=new V(),proj=new V();
  const candidates=[...objects,...people],filter=sightFilter();
  function home(a,i){
    const [x,z,angle,pitch]=homes[i];
    a.pos.set(x,.016,z);
    Object.assign(a,{angle,pitch,neck:0,aim:0,tilt:pitch,stride:0,swing:0,footstep:0,distance:0,
      flex:null,posture:'stand',joints:[...poses.stand],block:null,foot:0,kick:null,sight:{},motion:null,
      adjustment:null,path:null,velocity:0,seenAt:-1,challengeMove:null,flight:null});
  }
  people.forEach(home);
  function obstructed(a,angle,posture=a.posture,x=a.pos.x,z=a.pos.z){
    const target=Array.isArray(posture)?posture:poses[posture];
    const [back,leg,knee]=target;
    const h=Math.max(target[3],.114+.415*Math.cos(leg)+.376*Math.cos(leg+knee));
    const kz=-.415*Math.sin(leg),ky=h-.415*Math.cos(leg);
    for(const [depth,y] of [[.83*Math.sin(back),h+.83*Math.cos(back)],[kz,ky],[kz-.376*Math.sin(leg+knee),ky-.376*Math.cos(leg+knee)]]){
      if(Math.abs(depth)>.08&&!canStand(a,x+Math.sin(angle)*depth,z+Math.cos(angle)*depth,y,Array.isArray(posture)?(y>.54?.18:.12):a.radius))return true;
    }
    return false;
  }
  function blocked(a,side){
    const travelled=round(a.motion?.travel||0);
    a.block={limb:side,at:clock(),travelled};
    if(!a.motion?.guided)a.brain?.outcome?.(side+' blocked after '+travelled+' m.',false,'walk');
    a.brain?.event(side+' obstructed. Stopped after '+travelled+' m.');
  }
  function neutralize(a){
    if(a.adjustment)a.adjustment.target=neutral();
  }
  function adjustJoint(a,c){
    const reject=reason=>{a.brain?.outcome?.(reason,false,'joint');return false;};
    if(!Object.hasOwn(limits,c.joint)||!Number.isFinite(c.degrees)||
       (c.joint!=='spine'&&!['right','left'].includes(c.side)))return reject('Unknown joint request.');
    if(a.posture!=='stand'||a.kick||a.flex||a.motion||a.swing>.05||a.nav?.active||a.study?.active)
      return reject('Stand still to adjust a joint.');
    const current=a.adjustment||{side:c.side||'right',target:neutral(),pose:neutral()};
    const target={...current.target,[c.joint]:rad(clamp(c.degrees,...limits[c.joint]))};
    const side=c.joint==='spine'?current.side:c.side;
    if(side!==current.side&&['hip','knee','ankle'].some(k=>current.pose[k]||current.target[k]))
      return reject('Return the working leg to rest first.');
    if(obstructed(a,a.angle,[target.spine,target.hip,target.knee,.13]))
      return reject('That movement is obstructed.');
    a.adjustment={side,target,pose:current.pose};
    return true;
  }
  function halt(a){
    const prior=a.challengeMove?.restore;
    neutralize(a);
    a.carry=null;a.flex=null;a.motor?.cancel();a.path=a.motion=a.kick=null;
    a.aim=a.neck;a.tilt=a.pitch;
    for(const side of ['left','right']){
      if(a.hands[side]?.releaseMotion)finishRelease(a,side,false,'Release interrupted.');
      const s=a.arms[side].state;
      const old=a.hands[side],touch=a.sensation?.[side];
      const held=old&&touch?.holding&&touch.grip;
      a.hands[side]={...s,fingers:[...(held?old:s).fingers],
        ...(held?{opening:old.opening,releasing:old.releasing}:{})};
    }
    if(prior)skills.cancel(a);
  }
  function relax(a){
    neutralize(a);
    a.aim=a.tilt=0;
    for(const side of ['left','right']){
      const hand=a.sensation[side];
      if(!hand.grip&&!hand.holding)a.hands[side]=restHand(side==='left'?1:-1);
    }
  }
  function finishRelease(a,side,ok,text){
    const target=a.hands[side];
    delete target.releaseMotion;
    a.brain?.event?.(text);
    a.brain?.outcome?.(text,ok,'hand',ok?'released':'still-held');
  }
  function releaseStep(a,side,dt){
    const target=a.hands[side],r=target.releaseMotion;
    if(!r)return;
    r.age+=dt;
    const arm=a.arms[side].state,s=a.sensation[side];
    const spread=arm.fingers.every(f=>f<.025);
    const contact=s.holding||s.touching?.includes(r.item);
    r.clear=spread&&!contact?r.clear+dt:0;
    if(r.clear>=.1)return finishRelease(a,side,true,'Released '+r.item+' from '+side+' hand.');
    if(r.age>1.65)return finishRelease(a,side,false,'Still in contact with '+r.item+'.');
    if(!spread||!contact&&r.withdraw===undefined)return;
    // An open hand can still cradle the load. Turn palm down and slide out
    // from under it, leaving the object to the normal contact solver.
    if(r.withdraw===undefined){
      r.withdraw=0;
      for(const key of ['x','y','z','pitch','yaw','roll'])r[key]=arm[key];
    }
    const sign=side==='left'?1:-1;
    const u=THREE.MathUtils.smoothstep(r.withdraw+=dt,0,.46);
    target.x=r.x+sign*.067*u;
    target.y=r.y-.15*u;
    target.z=r.z-.132*u;
    target.pitch=r.pitch+(.72-r.pitch)*u;
    target.yaw=r.yaw+(sign*.19-r.yaw)*u;
    target.roll=r.roll+wrap(sign*1.27-r.roll)*u;
  }
  function act(a,c){
    if(athleticAction(c.type)){
      halt(a);sense(a);
      return skills.start(a,c.type);
    }
    if(a.challengeMove&&!['wait','look'].includes(c.type))halt(a);
    if(c.type!=='wait'&&c.type!=='look')a.carry=null;
    if(c.type==='hands'){
      act(a,{...c.left,type:'hand',side:'left'});
      act(a,{...c.right,type:'hand',side:'right'});
      return;
    }
    const side=c.side==='left'?'left':'right';
    if(c.type==='wait')return;
    if(c.type==='joint')return adjustJoint(a,c);
    if(['posture','turn','walk','kick'].includes(c.type))neutralize(a);
    if(c.type==='stop')return halt(a);
    if(c.type==='relax')return relax(a);
    if(c.type==='posture'){
      if(obstructed(a,a.angle,c.posture))return blocked(a,'Body');
      a.motion=a.kick=null;
      a.flex=null;a.posture=c.posture;return;
    }
    if(c.type==='turn'){
      a.motion={turn:rad(-c.yaw)};
      return;
    }
    if(c.type==='walk'){
      if(a.posture==='lie'||a.posture==='sit'){
        a.brain.outcome?.('Feet not supporting body. Need to stand.',false,'walk');
        return a.brain.event('Cannot take a step in this posture.');
      }
      const x=-(c.right||0),z=c.forward||0;
      a.motion={x,z,travel:0};
      const {left,right}=physical.state(a),key=right.holding||left.holding;
      if(key&&(!left.holding||!right.holding||left.holding===right.holding)){
        const C=Math.cos(a.angle),S=Math.sin(a.angle);
        a.carry={key,goal:{x:a.pos.x+C*x+S*z,z:a.pos.z-S*x+C*z,yaw:a.angle}};
      }
      return;
    }
    if(c.type==='look'){
      if(c.target){
        const p=a.sight[c.target]?.point;
        if(!p)return a.brain.event('No longer in sight.');
        a.aim=clamp(Math.atan2(p[0],p[2]),-1.31,1.31);
        a.tilt=clamp(Math.atan2(p[1]-1.613,Math.hypot(p[0],p[2])),-1.38,1.17);
      }else{
        a.aim=clamp(a.neck-rad(c.yaw||0),-1.31,1.31);
        if(Number.isFinite(c.pitch))a.tilt=clamp(rad(c.pitch),-1.38,1.17);
      }
      return;
    }
    if(c.type==='kick'){
      if(a.posture!=='stand')return a.brain.event('Cannot swing leg here.');
      a.kick={side,t:0};return;
    }
    a.motor.cancel();a.path=null;
    if(c.type==='store'||c.type==='retrieve'){
      const result=physical.pocket(a,c.type,side);
      const text=result.ok?(c.type==='store'?'Secured '+result.item+' in belt pocket.':
        'Released '+result.item+' into '+side+' grip.'):result.reason;
      a.brain?.event?.(text);a.brain?.outcome?.(text,result.ok,c.type);
      return result.ok;
    }
    if(c.type==='reach'){
      const point=a.sight[c.target]?.point;
      if(!point){
        a.brain.outcome?.('Lost sight of target.',false,'reach');
        return a.brain.event('Lost sight of target.');
      }
      const gap=a.sight[c.target].handGap;
      if(gap>.05)a.brain.event('Target beyond arm reach by about '+gap+' m.');
      return a.motor.reach({hand:side,point:[...point],grip:c.grip,kind:c.target});
    }
    if(c.type==='hand'){
      a.manualActiveUntil=performance.now()+1000;
      physical.control(a,c,true);
      if(c.releaseIntent===true&&c.fingers?.length===5&&c.fingers.every(v=>v===0)){
        const item=a.sensation[side].holding;
        if(!item)return finishRelease(a,side,false,'No load sensed in '+side+' hand.');
        a.hands[side].releaseMotion={item,age:0,clear:0};
      }
    }
    if(c.type==='stroke')a.path={side,points:c.points.map(p=>[...p]),time:0};
  }
  function advance(a,dt){
    const m=a.motion;
    a.velocity=0;
    a.neck=approach(a.neck,a.aim,dt*3);
    a.pitch=approach(a.pitch,a.tilt,dt*2.5);
    if(a.block&&clock()-a.block.at>3)a.block=null;
    for(const side of ['left','right'])if(a.hands[side].releaseMotion)releaseStep(a,side,dt);
    if(skills.advance(a,dt))return;
    if(m&&m.turn!==undefined){
      // Limit wrist acceleration through a loaded turn, just as the
      // carrying controller does when steering towards a partner.
      const limit=dt*((a.sensation.right.grip||a.sensation.left.grip)?.45*a.motor.carryGain:2.45);
      const d=clamp(m.turn,-limit,limit),next=wrap(a.angle+d);
      if(obstructed(a,next)){blocked(a,'Body');a.motion=null;}
      else {a.angle=next;m.turn-=d;if(Math.abs(m.turn)<.001)a.motion=null;}
    }else if(m){
      const n=Math.hypot(m.x,m.z),s=Math.sin(a.angle),c=Math.cos(a.angle);
      const speed=a.carry?(m.speed=Math.min(.42,(m.speed||0)+dt*2.4,Math.sqrt(n*4.8))):a.posture==='stand'?1.45:.53;
      const d=Math.min(n,speed*dt),k=d/(n||1);
      const dx=(s*m.z+c*m.x)*k,dz=(c*m.z-s*m.x)*k;
      if(!m.servo&&dx>0&&kit?.bounds){
        const {left,right}=physical.state(a);
        if([left,right].some(({tip})=>tip&&tip.x+dx>kit.bounds.x-.045&&Math.abs(tip.z+dz)<kit.bounds.w*.5)){
          blocked(a,'Held tool');a.motion=null;return;
        }
      }
      const moved=obstructed(a,a.angle,a.posture,a.pos.x+dx,a.pos.z+dz)?0:step(a,dx,dz);
      a.velocity=moved/dt;m.travel+=moved;
      if(moved<d*.94){
        const left=canStand(a,a.pos.x+dx*2+c*.092,a.pos.z+dz*2-s*.092);
        const right=canStand(a,a.pos.x+dx*2-c*.092,a.pos.z+dz*2+s*.092);
        blocked(a,left===right?'Both shins':left?'Right shin':'Left shin');a.motion=null;
      }else if(n<=d+.001){a.motion=null;if(!m.servo&&!m.guided)a.brain.outcome?.('Walked '+round(m.travel)+' m.',true,'walk');
        if(!m.servo&&!m.guided)a.brain.event('Walked '+round(m.travel)+' m.');}
      else {m.x*=1-k;m.z*=1-k;}
    }
    if(a.kick&&(a.kick.t+=dt)>.51)a.kick=null;
    if(a.path){
      const p=a.path,[x,y,z]=p.points[0],hand=a.arms[p.side].state;
      physical.control(a,{side:p.side,x,y,z});p.time+=dt;
      if(Math.hypot(x-hand.x,y-hand.y,z-hand.z)<.018||p.time>1.1){
        p.time=0;p.points.shift();if(!p.points.length)a.path=null;
      }
    }
    a.motor.tick(dt);
  }
  function pose(a,dt){
    if(dt){
      if(a.adjustment){
        if(a.motion||a.kick||a.flex||a.posture!=='stand'||a.study?.active||a.nav?.active)neutralize(a);
        const {pose,target}=a.adjustment;
        for(const k of Object.keys(limits))pose[k]=approach(pose[k],target[k],dt*(k==='knee'?4.1:k==='hip'?2.7:2.05));
        if(Object.values(pose).every(v=>!v))a.adjustment=null;
      }
      // A continuous joint request uses the same angular limits as a named posture.
      const target=a.flex||(a.adjustment&&a.posture==='stand'?[a.adjustment.target.spine,0,0,.13]:poses[a.posture]);
      a.joints=a.joints.map((v,i)=>approach(v,target[i],dt*[2.05,2.7,4.1,.5][i]));
      a.swing=approach(a.swing,a.velocity>.03?1:0,dt*6);
    }
    const [lean,hip,knee,minH]=a.joints;
    const h=Math.max(minH,.114+.415*Math.cos(hip)+.376*Math.cos(hip+knee));
    a.root.rotation.y=a.angle;
    a.person.rotation.x=lean;
    a.person.position.set(0,h-.905*Math.cos(lean),-.905*Math.sin(lean));
    a.head.rotation.set(-a.pitch,a.neck,0,'YXZ');
    for(const i of [-1,1]){
      const swing=i*Math.sin(a.stride)*a.swing;
      const kick=a.kick&&a.kick.side===(i<0?'right':'left')?Math.sin(a.kick.t/.51*Math.PI):0;
      a.bones['leg'+i].rotation.x=hip-lean+swing*.36-kick*.95;
      a.bones['shin'+i].rotation.x=knee+Math.max(0,swing)*.35;
      a.bones['foot'+i].rotation.x=clamp(-hip-knee,a.posture==='crouch'?-1.62:-.6,.56);
      if(a.adjustment?.side===(i<0?'right':'left')){
        const v=a.adjustment.pose;
        a.bones['leg'+i].rotation.x+=v.hip;
        a.bones['shin'+i].rotation.x+=v.knee;
        a.bones['foot'+i].rotation.x+=solePitch(v.hip,v.knee,v.ankle)-v.hip-v.knee;
      }
    }
    skills.pose(a);
    physical.pose(a,dt);
    a.root.updateMatrixWorld(true);
    let support;
    const balance=clamp(a.profile?.balanceAssist??1,0,1);
    if(balance&&!a.human&&!a.kick&&!a.flex&&!a.challengeMove&&a.posture==='stand'&&a.swing>.05){
      support=supportCorrection(soleGaps(a));
      if(support){
        const foot=a.bones['foot'+support.i];
        foot.rotation.x+=support.pitch*balance;
        foot.updateMatrixWorld(true);
        if(dt&&!a.balancing)a.brain?.reflex?.('balance',support.i===1?'left foot':'right foot');
      }
    }
    a.balancing=!!support;
  }
  // Only provide depth for a target when a first-hit ray from an eye reaches its mesh.
  function sense(a){
    const range=clamp(a.profile?.visionRange??18,1,18);
    const seen={},roots=[...candidates.filter(o=>o!==a).map(o=>o.person||o.group),
      ...a.person.children.filter(o=>o!==a.head)];
    // For two points inside a convex shell, the segment cannot intersect it.
    // Retain the full wall test for outside observers and near-boundary rays.
    const shell=[...roots,lower,roof];
    filter.build(roots);
    const inside=p=>section&&p.y>0&&p.y<4&&Math.hypot(p.x,p.z)<section(p.y)-.015;
    const first=p=>inside(origin)&&inside(p)?filter.first(ray):ray.intersectObjects(shell,true)
      .find(h=>h.object.visible&&!h.object.material?.transparent);
    const targets=candidates.filter(o=>o!==a).map(o=>{
      const p=o.pos.clone();
      if(o.head)o.head.getWorldPosition(p);
      else if(!o.movable)p.y=o.y||o.mesh?.position.y||.6;
      return {id:o.key||o.name,p,group:o.group||o.person};
    });
    const rails=targets.find(o=>o.id==='bars');
    if(rails){
      const span=candidates.find(o=>o.key==='bars').halfSpan;
      const center=rails.p;
      rails.center=center;rails.p=center.clone();rails.p.x+=span;
      targets.push({...rails,p:center.clone().add(new V(-span,0,0))});
    }
    // Look for an exposed shoulder or torso when a head is hidden.
    for(const o of targets.slice()){
      if(!['Leo','Nia','You'].includes(o.id))continue;
      for(const x of [-.18,.18,0]){
        const p=o.p.clone().add(new V(x,x?-.26:-.5,0).applyQuaternion(o.group.quaternion));
        targets.push({...o,p,peripheral:true});
      }
    }
    // A finger may hide the centre but leave the fruit's curved rim in view.
    const fruit=targets.find(o=>o.id==='apple');
    if(fruit)for(const offset of [[0,.055,0],[.059,0,0],[-.059,0,0],[0,0,.059],[0,0,-.059],[0,-.055,0]]){
      targets.push({...fruit,center:fruit.p,p:fruit.p.clone().add(new V(...offset))});
    }
    // A thin tool can be visible at either end while its centre is hidden.
    for(const o of targets.slice()){
      if(!['pen','eraser','spray'].includes(o.id))continue;
      const axis=new V(0,1,0).applyQuaternion(o.group.quaternion);
      for(const d of [-.067,.067])targets.push({...o,center:o.p,p:o.p.clone().addScaledVector(axis,d)});
    }
    // A resident can hide the middle of a distant board while leaving paper
    // in view. Each fallback point still needs an unblocked ray in this eye.
    if(Math.abs(a.pos.x-kit.bounds.x)>1.9){
      const {x,y,w,h}=kit.bounds;
      for(const u of [-.4,.4])for(const v of [.36,-.36]){
        targets.push({id:'board',group:kit.board.group,p:new V(x,y+h*v,w*u),paper:true});
      }
    }
    for(const side of ['right','left']){
      const arm=a.arms[side];
      targets.push({id:side+'Hand',p:arm.pads[0].node.getWorldPosition(new V()),group:arm.hand});
    }
    for(const sign of [1,-1]){
      a.eye.position.x=.062*sign;
      a.eye.updateWorldMatrix(true,false);
      a.eye.getWorldPosition(origin);
      // A nearby writing surface can fill an eye while its centre lies outside the frame.
      // Sample visible paper, never the far side of a hand or the occluded board centre.
      if(Math.abs(origin.x-kit.bounds.x)<2.2){
        const {x,y,w,h}=kit.bounds;
        for(const [sx,sy] of [[0,0],[0,.55],[0,-.55],[.65,0],[-.65,0],[.65,.55],[-.65,.55]]){
          ray.setFromCamera({x:sx,y:sy},a.eye);
          if(ray.ray.direction.x<.001)continue;
          const t=(x-origin.x)/ray.ray.direction.x;
          if(t<=.008||t>Math.min(range,3.2))continue;
          const p=ray.ray.at(t,new V());
          if(Math.abs(p.z)>w/2||Math.abs(p.y-y)>h/2)continue;
          ray.near=.008;ray.far=t+.01;
          const hit=first(p);
          if(hit?.object.parent!==kit.board.group||hit.object.geometry.type!=='PlaneGeometry')continue;
          const local=a.person.worldToLocal(p.clone()).toArray().map(round);
          const entry=seen.board??={point:local,range:round(t),eyes:'',surface:true,
            handGap:round(Math.max(0,Math.hypot(Math.abs(local[0])-.215,local[1]-1.32,local[2])-.62))};
          if(!entry.depth)Object.defineProperty(entry,'depth',{value:p});
          entry.eyes+=sign===1?'L':'R';
          break;
        }
      }
      for(const {id,p,group,paper,center,peripheral} of targets){
        if((center||peripheral)&&seen[id]?.eyes.includes(sign===1?'L':'R'))continue;
        const sampleCentre=id==='board'&&!paper&&seen.board?.surface&&a.nav?.active;
        if(id==='board'&&!sampleCentre&&seen.board?.eyes.includes(sign===1?'L':'R'))continue;
        proj.copy(p).project(a.eye);
        if(Math.abs(proj.x)>1||Math.abs(proj.y)>1||Math.abs(proj.z)>1)continue;
        const d=dir.subVectors(p,origin).length();
        if(d>range)continue;
        ray.set(origin,dir.normalize());ray.near=.008;ray.far=d+.03;
        const hit=first(p);
        if(paper&&hit?.object.geometry?.type!=='PlaneGeometry')continue;
        let node=hit?.object;
        while(node&&node!==group)node=node.parent;
        if(!node)continue;
        if(sampleCentre){
          if(!seen.board.fixation)Object.defineProperty(seen.board,'fixation',{value:p.clone()});
          continue;
        }
        const local=a.person.worldToLocal((center||p).clone()).toArray().map(round);
        const entry=seen[id]??={point:local,range:round(d),eyes:''};
        if(id==='console'&&hit.object.userData.display)entry.display=true;
        const wearer=group.userData.pocket;
        if(wearer)entry.inPocket=wearer;
        // Preserve depth precision for motor control without inflating prompt or wire data.
        if(!entry.depth){
          Object.defineProperty(entry,'depth',{value:(center||p).clone()});
          if(peripheral)Object.defineProperty(entry,'partial',{value:true});
          if(['pen','eraser','spray'].includes(id))Object.defineProperty(entry,'axis',{value:new V(0,1,0).applyQuaternion(group.quaternion)});
        }
        entry.handGap=round(Math.max(0,Math.hypot(Math.abs(local[0])-.215,local[1]-1.32,local[2])-.62));
        entry.eyes+=sign===1?'L':'R';
      }
      // A visible object beside a visible hand is a cue to look again.
      // Do not read another resident's grip, pressure or private inventory.
      for(const id of ['pen','apple','spray','eraser','ball']){
        const item=seen[id];
        if(!item?.depth||item.nearHand||!item.eyes.includes(sign===1?'L':'R'))continue;
        for(const peer of sims){
          if(peer===a||!seen[peer.name])continue;
          for(const side of ['right','left']){
            const hand=peer.arms[side].hand,p=hand.getWorldPosition(new V());
            if(p.distanceToSquared(item.depth)>.16**2)continue;
            proj.copy(p).project(a.eye);
            if(Math.abs(proj.x)>1||Math.abs(proj.y)>1||Math.abs(proj.z)>1)continue;
            const distance=dir.subVectors(p,origin).length();
            if(distance>range)continue;
            ray.set(origin,dir.normalize());ray.near=.008;ray.far=distance+.03;
            let node=first(p)?.object;
            while(node&&node!==hand)node=node.parent;
            if(node===hand)item.nearHand=peer.name;
          }
        }
      }
    }
    a.eye.position.x=0;a.eye.updateWorldMatrix(true,false);
    a.sight=seen;a.seenAt=clock();
    a.brain?.survey?.(seen,coords=>{
      const p=new V(...coords);
      proj.copy(p).project(a.eye);
      if(Math.abs(proj.x)>.92||Math.abs(proj.y)>.92||Math.abs(proj.z)>1)return false;
      a.eye.getWorldPosition(origin);
      const d=dir.subVectors(p,origin).length();
      if(d<.14||d>range)return false;
      ray.set(origin,dir.normalize());ray.near=.008;ray.far=d-.015;
      return !first(p);
    });
  }
  // Sample the actual articulated rig against the floor. Keep signed
  // millimetres so swing, planted feet and penetration are distinguishable.
  function soleGaps(a){
    const point=new V();
    return [1,-1].map(i=>{
      const foot=a.bones['foot'+i];
      const sole=z=>{
        point.set(foot.userData.soleX??.034*i,-.114,z).applyMatrix4(foot.matrixWorld);
        return point.y-skills.floor(point);
      };
      return {i,heel:sole(-.102),toe:sole(.19)};
    });
  }
  function floorSupport(a){
    const clearance={},point=new V();
    for(const {i,toe,heel} of soleGaps(a))
      clearance[i===1?'left':'right']=Math.round(1000*Math.min(heel,toe));
    const low=(y,z)=>{
      point.set(0,y,z).applyMatrix4(a.person.matrixWorld);
      return Math.round(1000*(point.y-skills.floor(point)));
    };
    clearance.seat=low(.779,-.005);
    clearance.back=low(1.22,-.142);
    const contacts=Object.entries(clearance).filter(([k,mm])=>mm<=(k==='seat'?36:k==='back'?85:12)).map(([part])=>part);
    return {clearance,contacts};
  }
  function senses(a){
    const apple=objects.find(o=>o.key==='apple');
    const dist=a.head.getWorldPosition(new V()).distanceTo(apple.pos);
    const smellRange=clamp(a.profile?.smellRange??1.8,0,4);
    const support=floorSupport(a);
    const out={...physical.state(a),visible:a.sight,posture:a.posture,movementSkill:skills.senses(a),
      floorGapMm:support.clearance,
      jointsDeg:{spine:Math.round(deg(a.joints[0])),hip:Math.round(deg(a.joints[1])),knee:Math.round(deg(a.joints[2]))},
      pitch:Math.round(deg(a.pitch)),headRight:Math.round(-deg(a.neck)),incline:Math.round(deg(a.joints[0])),
      moving:round(a.velocity),motion:a.motion?'active':a.kick?'leg swinging':a.path?'moving hand':'still',
      support:a.challengeMove?.supportN?'parallel bars':support.contacts.join(' + ')||'between contacts',
      blocked:a.block?.limb||null,stepBeforeBlock:a.block?.travelled,smell:dist<smellRange?'fruit '+round(1-dist/smellRange):'none'};
    if(assist()){
      out.proximity=[];
      for(let i=0;i<8;i++){
        const f=a.angle-i*Math.PI/4;
        for(let r=.08;r<=1.2;r+=.08)if(!canStand(a,a.pos.x+Math.sin(f)*r,a.pos.z+Math.cos(f)*r)){
          out.proximity.push({rightDegrees:i<=4?i*45:i*45-360,clearance:round(r)});break;
        }
      }
    }
    const motor=a.motor?.status();
    if(a.adjustment){
      const {side,pose:v}=a.adjustment;
      out.jointsDeg[side]={hip:round(deg(v.hip)),knee:round(deg(v.knee)),
        ankle:round(deg(solePitch(v.hip,v.knee,v.ankle)))};
    }
    out.skill={exchange:!!motor?.version,penGrip:motor?.version||0,board:motor?.version?a.study?.skill:null,
      pickup:motor?.version?'verified':motor?.compatible===false?'hand rig changed':'direct hand control only'};
    for(const side of ['left','right']){
      const t=a.hands[side],s=out[side];
      if(s.tip&&Number.isFinite(s.tip.x))s.tip=a.person.worldToLocal(new V(s.tip.x,s.tip.y,s.tip.z)).toArray().map(round);
      const miss=Math.hypot(s.x-t.x,s.y-t.y,s.z-t.z);
      if(miss>.025)s.commandError=round(miss);
    }
    const sampled=JSON.parse(JSON.stringify(out,(_,v)=>typeof v==='number'?round(v):v));
    // A centimetre bin can span both edges of a fingertip contact. Report
    // measured belt and wrist offsets in millimetre increments, independently
    // of the coarser vision estimates for things elsewhere in the room.
    if(out.pocket){
      const mm=x=>Math.round(x*1000)/1000;
      sampled.pocket.point=out.pocket.point.map(mm);
      for(const side of ['left','right']){
        sampled.pocket[side].delta=out.pocket[side].delta.map(mm);
        for(const key of ['x','y','z'])sampled[side][key]=mm(out[side][key]);
      }
    }
    return sampled;
  }
  return {home,pose,act,adjustJoint,sense,senses,advance,halt,obstructed};
}

