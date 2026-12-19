import * as T from 'three';
import {gripResponse,gripTarget} from './reflex.js';
import {restHand,digitNames,makePocket} from './hands.js';
import {arenaHit,interact,crateState,restoreCrate} from './arena.js';

const V=T.Vector3,Q=T.Quaternion,up=new V(0,1,0),{clamp}=T.MathUtils;
const sides=['right','left'], axes=['x','y','z','pitch','yaw','roll'];
const properties={
  pen:[.025,.079,.048,.46,'plastic'],
  eraser:[.025,.079,.12,.56,'rubber'],
  spray:[.035,.073,.18,.42,'metal'],
  apple:[.076,0,.19,.46,'fruit skin'],
  ball:[.144,0,.32,.62,'rubber']
};
function empty(){return {pressure:0,pads:[0,0,0,0,0],palm:0,grip:false};}
function partState(){return {left:empty(),right:empty(),contacts:[]};}
function rigid(o){
  const [r,h,mass,mu,material]=properties[o.key];
  return {o,r,h,mass,mu,material,p:o.pos,q:o.group.quaternion,v:new V(),w:new V(),
    start:o.pos.clone(),startQ:o.group.quaternion.clone(),held:false,supports:[],graspers:[],points:[]};
}
function inHand(a,side){
  const arm=a.arms[side];
  return {a,side,arm,pos:new V(),v:new V(),rot:new Q(),omega:new V(),
    pads:arm.pads.map(p=>({...p,pos:new V(),v:new V()})),ready:false};
}
function sampleHand(hand,dt){
  const {arm,pos,v,rot,omega}=hand;
  const here=arm.center(new V()),q=arm.rotation(new Q());
  v.set(0,0,0);omega.set(0,0,0);
  if(hand.ready && dt>0){
    v.subVectors(here,pos).multiplyScalar(1/dt).clampLength(0,5.5);
    const dq=q.clone().multiply(rot.clone().invert());
    const len=Math.hypot(dq.x,dq.y,dq.z);
    if(len>1e-7)omega.set(dq.x,dq.y,dq.z).multiplyScalar(2*Math.atan2(len,Math.abs(dq.w))*Math.sign(dq.w)/(len*dt)).clampLength(0,12);
  }
  for(const pad of hand.pads){
    pad.v.copy(pad.pos);
    pad.pos.copy(pad.node.position).applyQuaternion(q).add(here);
    if(hand.ready&&dt>0)pad.v.sub(pad.pos).multiplyScalar(-1/dt).clampLength(0,8);
    else pad.v.set(0,0,0);
  }
  pos.copy(here);rot.copy(q);hand.ready=true;
}
// Keep the strongest contact per region/material. Resolve its location in
// the wearer's current frame, including when crouching or turning.
const inverseBody=new T.Matrix4(),samplePoint=new V(),relative=new V();
function note(a,part,material,pressure,point,velocity,otherVelocity,normal){
  const t=a.sensation,level=clamp(pressure,0,1);
  const prev=t.contacts.find(c=>c.part===part && c.material===material);
  if(prev&&prev.pressure>=level)return;
  const hit=prev||{part,material};
  if(!prev)t.contacts.push(hit);
  hit.pressure=level;
  if(!point||!velocity)return;
  hit.location=samplePoint.copy(point).applyMatrix4(inverseBody.copy(a.person.matrixWorld).invert()).toArray();
  relative.copy(velocity);
  if(otherVelocity)relative.sub(otherVelocity);
  hit.speed=relative.length();
  const approach=normal?relative.dot(normal):0;
  hit.motion=hit.speed<.025?'still':approach>.04?'pressing':approach<-.04?'separating':normal?'sliding':'moving';
}
function press(hand,pad,material,level,otherVelocity,normal){
  const s=hand.a.sensation[hand.side];
  s.pressure=Math.max(s.pressure,level);
  if(pad.index<0)s.palm=Math.max(s.palm,level);
  else s.pads[pad.index]=Math.max(s.pads[pad.index],level);
  note(hand.a,hand.side+' '+(pad.index<0?'palm':digitNames[pad.index]),material,level,
    pad.pos,pad.v,otherVelocity,normal);
}

// Measure opposed surface normals, not a canned curl or a distance-to-target test.
// Contact speeds determine the impulse. Nothing parents the object to the wrist.
function contact(hand,b,dt,remaining){
  if(hand.pos.distanceToSquared(b.p)>(b.h+b.r+.20)**2)return;
  const axis=up.clone().applyQuaternion(b.q),hits=[];
  let opposed=0,force=0;
  for(const pad of hand.pads){
    const n=pad.pos.clone().sub(b.p);
    n.addScaledVector(axis,-clamp(n.dot(axis),-b.h,b.h));
    const dist=n.length(),depth=pad.r+b.r-dist;
    if(depth<=0)continue;
    n.multiplyScalar(1/Math.max(1e-6,dist));
    const pressure=clamp(depth/.011,0,1);
    const toward=n.clone().negate();
    const skinVelocity=b.w.clone().cross(pad.pos.clone().sub(b.p)).add(b.v);
    press(hand,pad,b.material,pressure,skinVelocity,toward);
    const sensor=hand.a.sensation[hand.side];
    if(!sensor.touching)sensor.touching=[];
    if(!sensor.touching.includes(b.o.key))sensor.touching.push(b.o.key);
    if(!b.slot && b.o.key==='spray' && pad.index===1 && Math.abs(pad.pos.clone().sub(b.p).dot(axis)-.035)<.022 && pressure>.32){
      b.trigger=Math.max(b.trigger,pressure);
      note(hand.a,hand.side+' index','trigger',b.trigger,pad.pos,pad.v,skinVelocity,toward);
    }
    if(b.r>.10){
      if(depth<=pad.r+.022)b.points.push({hand,n,pad,pressure});
      continue;
    }
    for(const h of hits){
      if(h.pad.index===pad.index)continue;
      const opposing=clamp((-h.n.dot(n)-.14)/.70,0,1);
      opposed=Math.max(opposed,opposing*Math.min(h.pressure,pressure));
    }
    hits.push({n,pressure,pad});
    force+=pressure;
  }
  if(!hits.length)return;
  // A fully extended hand rolling away cannot keep applying squeeze force.
  // Straight finger pads may still have opposing normals around a large
  // sphere. They continue to transmit unilateral impulses and sense pressure.
  const withdrawal=hand.a.hands[hand.side].releaseMotion?.withdraw;
  if(withdrawal>0)opposed*=Math.max(...hand.arm.state.fingers);
  const capacity=opposed*Math.min(18,4+force*5)*b.mu;
  // A belted object is still touchable. Use the very same opposed contact
  // test, but leave its weight on the belt until the wearer asks to take it.
  if(b.slot){
    b.slot.touched.add(hand);
    if(opposed>.035 && capacity>=b.mass*9.81)b.slot.grasped.add(hand);
    return;
  }
  if(opposed>.035){
    if(capacity>=b.mass*9.81){
      const sensor=hand.a.sensation[hand.side];
      sensor.grip=true;sensor.holding=b.o.key;
      sensor.strain=b.mass*9.81/capacity;
      b.supports.push(hand);
    }
    b.graspers.push(hand);
    b.held=true;
    // Hand pose is sampled at frame end. Recover the wrist pivot at the
    // start of this substep and integrate its finite rotation as a chord.
    // A tangent velocity about the final pivot instead adds outward slip
    // on every turn, even while the contact is well inside static friction.
    const centerV=hand.v.clone(),speed=hand.omega.length();
    if(speed>1e-7){
      const offset=b.p.clone().sub(hand.pos).addScaledVector(hand.v,remaining);
      const next=offset.clone().applyAxisAngle(hand.omega.clone().divideScalar(speed),speed*dt);
      centerV.addScaledVector(next.sub(offset),1/dt);
    }
    // Coulomb-limited change in linear and angular speed. Too little pressure slips.
    b.v.add(centerV.sub(b.v).clampLength(0,dt*capacity/b.mass));
    b.w.add(hand.omega.clone().sub(b.w).clampLength(0,dt*capacity/(b.mass*.085)));
  }else{
    for(const {n,pad,pressure} of hits){
      const closing=hand.omega.clone().cross(pad.pos.clone().sub(hand.pos)).add(hand.v).sub(b.v).dot(n);
      if(closing<0)b.v.addScaledVector(n,Math.max(closing,-dt*pressure*40));
    }
  }
}
// A span too large for one hand can still be carried by pressure across two hands.
// The velocity at opposite contact points sets translation and spin.
function wideContact(b,dt){
  let first,second,opposition=0;
  for(let i=0;i<b.points.length;i++){
    const p=b.points[i];
    for(let j=0;j<i;j++){
      const q=b.points[j];
      if(p.hand===q.hand)continue;
      const opposed=clamp((-p.n.dot(q.n)-.26)/.72,0,1)*Math.min(p.pressure,q.pressure);
      if(opposed>opposition){opposition=opposed;first=p;second=q;}
    }
  }
  if(opposition<=.035){
    for(const {n,pad,pressure,hand} of b.points){
      const closing=hand.omega.clone().cross(pad.pos.clone().sub(hand.pos)).add(hand.v).sub(b.v).dot(n);
      if(closing<0)b.v.addScaledVector(n,Math.max(closing,-dt*pressure*40));
    }
    return;
  }
  const capacity=opposition*18*b.mu;
  for(const {hand} of [first,second]){
    if(capacity>=b.mass*9.81){
      const sensor=hand.a.sensation[hand.side];
      sensor.grip=true;sensor.holding=b.o.key;
      sensor.strain=b.mass*9.81/capacity;
      b.supports.push(hand);
    }
    b.graspers.push(hand);
  }
  b.held=true;
  const velocity=({hand,pad})=>hand.omega.clone().cross(pad.pos.clone().sub(hand.pos)).add(hand.v);
  const u=velocity(first),v=velocity(second);
  const span=first.pad.pos.clone().sub(second.pad.pos);
  const omega=span.clone().cross(u.clone().sub(v)).divideScalar(Math.max(.001,span.lengthSq()));
  b.v.add(u.lerp(v,.5).sub(b.v).clampLength(0,dt*capacity/b.mass));
  b.w.add(omega.sub(b.w).clampLength(0,dt*capacity/(b.mass*b.r)));
}
function support(b,dt,practice,kit,fruit){
  const p=b.p, axis=up.clone().applyQuaternion(b.q);
  let floor=.016;
  if(practice && Math.hypot(p.x-practice.x,p.z-practice.z)<.095 && p.y>practice.y-.04)
    floor=practice.y-.104;
  if(!practice && kit?.bounds && Math.abs(p.z)<1.11 && p.x>kit.bounds.x-.245 && p.x<kit.bounds.x+.02 && p.y>.885){
    floor=.841;
    if([kit.pen,kit.eraser].some(o=>Math.abs(o.home.z-p.z)<.052 && Math.abs(o.home.x-p.x)<.04))floor=.867;
  }
  if(fruit && p.y>=1.015 && Math.hypot(p.x-fruit.base.pos.x,p.z-fruit.base.pos.z)<.176)floor=1.018;
  if(b.h && !b.held && Math.abs(axis.y)>.998) b.w.multiplyScalar(.95);
  const bottom=b.h && axis.y<0?Math.max(b.r,-axis.y*(b.o.tip||b.h)):b.r+Math.abs(axis.y)*b.h;
  if(p.y-bottom<floor){
    p.y=floor+bottom;
    if(b.v.y<0)b.v.y=b.v.y<-.4?-b.v.y*(b.o.key==='ball'?.72:.18):0;
    const friction=b.o.key==='ball'?.32:6;
    const speed=Math.hypot(b.v.x,b.v.z);
    const damp=Math.max(0,1-dt*friction/Math.max(1e-8,speed));
    b.v.x*=damp;b.v.z*=damp;b.w.multiplyScalar(b.h&&floor===.016&&!b.held ? .89 : damp);
    if(b.o.key==='ball'||b.o.key==='apple')b.w.set(b.v.z/b.r,0,-b.v.x/b.r);
    if(b.h&&!b.held&&floor===.016){
      // The off-centre mass of a cap makes a vertical landing unstable.
      // Damped gravitational torque levels the long axis, even at zero slide.
      const lever=up.clone().cross(axis);
      if(lever.lengthSq()<.00001)lever.copy(new V(.008,0,0).applyQuaternion(b.q));
      b.w.addScaledVector(lever,dt*83*clamp(axis.y*24,-1,1));
    }else if(b.h&&!b.held&&Math.abs(axis.y)<.97&&Math.abs(axis.y)>.008)
      b.w.addScaledVector(up.clone().cross(axis),dt*22*Math.sign(axis.y));
  }
}

function populate(scene,objects,kit){
  if(!kit?.board)return;
  const mat=(color,roughness=.56)=>new T.MeshStandardMaterial({color,roughness});
  function add(parent,g,m,y=0){
    const mesh=new T.Mesh(g,m);parent.add(mesh);mesh.position.y=y;
    mesh.castShadow=mesh.receiveShadow=true;return mesh;
  }
  const ball=new T.Group(),spray=new T.Group();
  const shell=add(ball,new T.SphereGeometry(.144,32,20),mat(0x12b99d));
  const stripe=mat(0xe5fff3);
  for(let i=0;i<3;i++){
    const band=add(ball,new T.TorusGeometry(.143,.003,8,48),stripe);
    band.rotation.set(i===1?Math.PI/2:0,i===2?Math.PI/2:0,0);
  }
  ball.position.set(-1.75,.16,-.52);
  const barrel=add(spray,new T.CylinderGeometry(.035,.035,.194,28),mat(0x119e82));
  const cream=mat(0xe7faf2),metal=mat(0x99bbc1),dark=mat(0x263c48);
  for(const [r,r2,h,y,m] of [[.037,.037,.012,-.099,metal],[.036,.036,.024,.035,cream],[.024,.035,.028,.10,metal],[.016,.016,.022,.125,dark],[.005,.005,.004,.137,cream]])
    add(spray,new T.CylinderGeometry(r,r2,h,28),m,y);
  spray.position.copy(kit.point(0,.946,.165));
  scene.add(ball,spray);
  for(const [key,name,g,m,r,size,tip] of [
    ['ball','green ball',ball,shell,.144,new V(.288,.288,.288),0],
    ['spray','green spray can',spray,barrel,.037,new V(.074,.244,.074),.139]
  ]){
    const obj={key,name,group:g,mesh:m,pos:g.position,radius:r,movable:true,size,tip};
    objects.push(obj);
    kit[key]=obj;
  }
}
function skinProbes(a){
  const result=[];
  const profile=a.contactProfile;
  const add=(node,part,r,x=0,y=0,z=0,material='skin',surface=false)=>{
    if(node)result.push({a,node,part,r,material,surface,offset:new V(x,y,z),p:new V(),v:new V(),ready:false});
  };
  add(a.person,'chest',.165,0,1.225,0,'cloth');
  add(a.person,'waist',.158,0,1.025,0,'cloth');
  // In the exported rig the origin of the head is at the neck joint.
  // Centre the skull above this pivot so the collider tracks head turns.
  if(profile){
    add(a.head,'head',.143,0,.135,0);
    add(a.head,'crown',.12,0,.206,-.024,'hair',true);
    add(a.head,'chin',.061,0,.047,.077,'skin',true);
  }else add(a.head,'head',.158);
  // Overlapping tactile regions follow the same moving bones. They sense
  // between collision centres without applying the same impulse twice.
  add(a.person,'neck',.074,0,1.435,0,'skin',true);
  add(a.person,'abdomen',.143,0,1.108,.046,'cloth',true);
  add(a.person,'back',.129,0,1.166,-.057,'cloth',true);
  for(const side of sides){
    const i=side==='right'?-1:1;
    const arm=a.arms[side];
    if(profile){
      const p=arm.shoulder;
      add(a.person,side+' shoulder',profile.shoulder,p.x,p.y-.017,p.z,'cloth');
    }else add(a.person,side+' shoulder',.094,i*.167,1.316,0,'cloth',true);
    add(a.person,side+' hip',.096,i*.094,.91,0,'cloth',true);
    if(profile){
      // A sample at 0 is the proximal joint, 1 is distal. The THREE
      // cylinder has its origin at the midpoint and local Y in [-.5,.5].
      for(const [u,r] of profile.upper)
        add(arm.upper,side+(u===.5?' arm':' upper arm'),r,0,u-.5,0,u<.7?'cloth':'skin',u!==.5);
      for(const [u,r] of profile.lower)
        add(arm.lower,side+' forearm',r,0,u-.5,0,'skin',u!==.5);
    }else for(const t of [-.31,.31]){
      // The upper and lower arm mesh transforms scale a unit-length link.
      add(a.arms[side].upper,side+' upper arm',.054,0,t,0,'cloth',true);
      add(a.arms[side].lower,side+' forearm',.043,0,t,0,'skin',true);
    }
    for(const y of [-.093,-.32]){
      add(a.bones?.['leg'+i],side+' thigh',.078,profile?i*.018*(-y/.415):0,y,0,'cloth',true);
      add(a.bones?.['shin'+i],side+' shin',.058,profile?i*.016*(-y/.376):0,y,0,'cloth',true);
    }
    add(a.bones?.['foot'+i],side+' heel',.064,0,profile ? -.05 : -.054,profile ? -.05 : -.058,'shoe',true);
    add(arm.elbow,side+' elbow',profile?.elbow??.057);
    if(!profile){
      add(arm.lower,side+' forearm',.048);
      add(arm.upper,side+' arm',.065);
    }
    add(arm.joint,side+' wrist',profile?.wrist??.036);
    add(a.bones?.['leg'+i],side+' thigh',profile?.thigh??.09,profile ? .009*i : 0,-.2,0,'cloth');
    add(a.bones?.['shin'+i],side+' knee',profile?.knee??.08,0,0,profile ? .008 : 0,'cloth');
    add(a.bones?.['shin'+i],side+' shin',profile?.shin??.078,profile ? .009*i : 0,-.21,profile ? -.009 : 0,'cloth');
    add(a.bones?.['foot'+i],side+' foot',.077,0,profile ? -.037 : -.042,.091,'shoe');
  }
  return result;
}
function measureBody(nodes,dt){
  for(const body of nodes){
    const p=body.offset.clone().applyMatrix4(body.node.matrixWorld);
    if(body.ready)body.v.subVectors(p,body.p).multiplyScalar(1/dt).clampLength(0,7);
    else body.v.set(0,0,0);
    body.p.copy(p);body.ready=true;
  }
}
function bump(b,node,senseOnly=false){
  const sum=b.r+node.r;
  if(node.p.distanceToSquared(b.p)>(sum+b.h)**2)return;
  const normal=b.p.clone().sub(node.p);
  const depth=sum-normal.length();
  // Refine only nearby probes against the closest point on a moving
  // barrel, including ends that can brush a sleeve while held.
  const toward=normal.clone();
  if(b.h){
    const axis=up.clone().applyQuaternion(b.q);
    toward.addScaledVector(axis,-clamp(normal.dot(axis),-b.h,b.h));
  }
  const overlap=sum-toward.length();
  if(overlap<=0)return;
  toward.normalize();
  const point=node.p.clone().addScaledVector(toward,node.r);
  const speed=b.w.clone().cross(point.clone().sub(b.p)).add(b.v);
  note(node.a,node.part,b.material,overlap/.016,point,node.v,speed,toward);
  if(node.surface||senseOnly||depth<=0)return;
  normal.normalize();
  const closing=node.v.clone().sub(b.v).dot(normal);
  if(closing>0){
    b.v.addScaledVector(normal,closing*(b.o.key==='ball'?1.46:1.03));
    if(b.o.key==='ball')b.v.y+=Math.max(0,closing)*.1;
  }
  b.p.addScaledVector(normal,depth);
}
function separate(a,b){
  if(a.slot&&b.slot)return;
  const sum=a.r+b.r;
  const n=a.p.clone().sub(b.p),d=n.length();
  if(d>=sum || d<1e-7)return;
  n.divideScalar(d);
  const wa=a.slot?0:b.slot?1:b.mass/(a.mass+b.mass),wb=1-wa;
  a.p.addScaledVector(n,(sum-d)*wa);b.p.addScaledVector(n,-(sum-d)*wb);
  const speed=Math.max(0,b.v.clone().sub(a.v).dot(n))*1.23;
  a.v.addScaledVector(n,speed*wa);b.v.addScaledVector(n,-speed*wb);
}
const inArch=p=>p.z>0&&Math.abs(p.x)<1.35&&p.y<2.15+Math.sqrt(Math.max(0,1.35**2-p.x**2));
function wallDist(p,section){
  if(!section||inArch(p))return Infinity;
  return section(Math.max(0,p.y))-Math.hypot(p.x,p.z);
}
function onBoard(p,kit){
  const f=kit?.bounds;
  return f && Math.abs(p.z)<f.w/2 && Math.abs(p.y-f.y)<f.h/2;
}
function surfaceGap(o,p){
  if(!o.surfaceGap)return Math.hypot(p.x-o.pos.x,p.z-o.pos.z)-o.radius;
  return o.surfaceGap(p);
}
function bodySenses(hands,nodes,kit,section,objects){
  for(const h of hands){
    const a=h.a;
    for(const pad of h.pads){
      if(!pad.tip && pad.index!==-1)continue;
      const p=pad.pos;
      const wall=wallDist(p,section);
      if(wall<pad.r)press(h,pad,'plaster',clamp((pad.r-wall)/.01,0,1));
      if(onBoard(p,kit)&&Math.abs(kit.bounds.x-p.x)<pad.r)
        press(h,pad,'board',clamp((pad.r-Math.abs(kit.bounds.x-p.x))/.01,0,1));
      for(const o of objects){
        if(o.movable||o.fixture||p.y-pad.r>o.pos.y+(o.size?.y??1.001)+.07)continue;
        const overlap=pad.r-surfaceGap(o,p);
        if(overlap>0)press(h,pad,o.key==='stand'?'wood':'painted surface',clamp(overlap/.012,0,1));
      }
      if(p.y<.016+pad.r)press(h,pad,'floor',clamp((.016+pad.r-p.y)/.01,0,1));
      for(const n of nodes){
        if(n.a===a && n.part.startsWith(h.side+' '))continue;
        const d=p.distanceToSquared(n.p);
        if(d>(pad.r+n.r)**2)continue;
        const f=clamp((pad.r+n.r-Math.sqrt(d))/.012,0,1);
        const toward=n.p.clone().sub(p).normalize();
        press(h,pad,n.material,f,n.v,toward);
        note(n.a,n.part,'skin',f,p,n.v,pad.v,toward.negate());
      }
    }
    for(const other of hands){
      if(other===h || other.pos.distanceToSquared(h.pos)>.105)continue;
      for(const pad of h.pads){
        if(!pad.tip && pad.index>=0)continue;
        for(const op of other.pads){
          const d=pad.pos.distanceToSquared(op.pos);
          if(d<(pad.r+op.r)**2){
            const f=clamp((pad.r+op.r-Math.sqrt(d))/.014,0,1);
            const toward=op.pos.clone().sub(pad.pos).normalize();
            press(h,pad,'skin',f,op.v,toward);press(other,op,'skin',f,pad.v,toward.negate());
            // An open hand can yield to an unexpected, fast-moving touch.
            // Never use a partner's intent, object identity or location.
            if(a!==other.a&&f>.05){
              if(h.v.lengthSq()<.04&&other.v.lengthSq()>.36)a.sensation[h.side].jostled=true;
              if(other.v.lengthSq()<.04&&h.v.lengthSq()>.36)other.a.sensation[other.side].jostled=true;
            }
          }
        }
      }
    }
  }
  for(let i=0;i<nodes.length;i++){
    const n=nodes[i],p=n.p;
    if(p.y-n.r<.018){
      // One floor reading per foot. Its position distinguishes a heel
      // landing from a loaded forefoot without duplicating quiet contact.
      const part=n.part.replace(/ heel$/,' foot');
      note(n.a,part,'floor',(.018+n.r-p.y)/.02,new V(p.x,.016,p.z),n.v,null,new V(0,-1,0));
    }
    if(wallDist(p,section)<n.r)note(n.a,n.part,'plaster',.5,p,n.v);
    if(onBoard(p,kit)&&Math.abs(kit.bounds.x-p.x)<n.r)note(n.a,n.part,'board',.5,p,n.v);
    for(const o of objects){
      if(o.movable||o.fixture)continue;
      const gap=surfaceGap(o,p)-n.r;
      if(gap<.025 && p.y-n.r<=o.pos.y+(o.size?.y??1.02)+.07)
        note(n.a,n.part,o.key==='stand'?'wood':'painted surface',(.025-gap)/.04,p,n.v);
    }
    for(let j=0;j<i;j++){
      const other=nodes[j];
      if(n.a===other.a || p.distanceToSquared(other.p)>(n.r+other.r)**2)continue;
      const level=clamp((n.r+other.r-p.distanceTo(other.p))/.035,0,1);
      const toward=other.p.clone().sub(p).normalize(),where=p.clone().addScaledVector(toward,n.r);
      note(n.a,n.part,other.material,level,where,n.v,other.v,toward);
      note(other.a,other.part,n.material,level,where,other.v,n.v,toward.negate());
    }
  }
}
function planeHit(p,kit,section){
  const board=onBoard(p,kit)&&p.x<kit.bounds.x+.12;
  const dist=wallDist(p,section);
  if(board && kit.bounds.x-p.x < dist)return {dist:kit.bounds.x-p.x,normal:new V(1,0,0),name:'board'};
  const slope=Number.isFinite(dist)?(section(p.y+.005)-section(p.y-.005))*100:0;
  const normal=new V(p.x,0,p.z).normalize();normal.y=-slope;normal.normalize();
  return {dist:dist/Math.hypot(1,slope),normal,name:'wall'};
}
function strike(b,normal,depth){
  b.p.addScaledVector(normal,-depth);
  const out=b.v.dot(normal);
  if(out>0)b.v.addScaledVector(normal,-out*(b.o.key==='ball'?1.74:1.02));
}
function barriers(b,kit,section,objects){
  const dir=up.clone().applyQuaternion(b.q);
  const cap=b.o.tip||0;
  const erasing=b.o.key==='eraser';
  const samples=b.h?[[-b.h,b.r],[0,b.r],[.075,b.r],[cap,0]]:[[0,b.r]];
  for(const [offset,r] of samples){
    const p=b.p.clone().addScaledVector(dir,offset);
    const hit=planeHit(p,kit,section);
    const tip=cap && offset===cap;
    if(tip && b.o.key!=='spray' && hit.dist<=.002 && dir.dot(hit.normal)>(erasing?.75:.32)){
      for(const h of b.graspers)note(h.a,h.side+' tool tip',hit.name==='board'?'board':'plaster',clamp((.003-hit.dist)/.005,0,1),p,b.v,null,hit.normal);
      kit?.mark?.(b.o,hit.name,p,erasing?.069:.006);
      b.marking=true;
    }
    if(hit.dist<r)strike(b,hit.normal,r-hit.dist);
    for(const o of objects)if(o.arena){
      const contact=arenaHit(o,p,r);
      if(contact)strike(b,contact.n,contact.depth);
    }
  }
  for(const o of objects){
    if(o.movable || o.fixture || b.p.y-b.r>o.pos.y+(o.size?.y??1.001)+.067)continue;
    if(o.key==='stand' && b.p.y>=1.013)continue;
    const norm=new V(b.p.x-o.pos.x,0,b.p.z-o.pos.z),dist=norm.length();
    if(dist<b.r+o.radius && dist>1e-6)strike(b,norm.normalize().negate(),b.r+o.radius-dist);
  }
}
function spray(b,kit,section,nodes,bodies){
  if(b.o.key!=='spray' || !b.trigger)return;
  const axis=up.clone().applyQuaternion(b.q);
  const origin=b.p.clone().addScaledVector(axis,b.o.tip);
  for(let i=0;i<=100;i++){
    const d=i*.016,p=origin.clone().addScaledVector(axis,d);
    if(nodes.some(n=>p.distanceToSquared(n.p)<n.r*n.r) ||
       bodies.some(o=>b!==o && p.distanceToSquared(o.p)<o.r*o.r))return;
    const hit=planeHit(p,kit,section);
    if(hit.dist<=.002 && axis.dot(hit.normal)>.12){
      kit.mark(b.o,hit.name,p,.014+(.065+.065*b.trigger)*d);
      b.marking=true;return;
    }
  }
}
// Resolve hand penetration before sampling speed, keeping a thin layer of pad
// compression for touch. Re-solve elbow position at the constrained hand centre.
function constrainHand(a,arm,kit,section,equipment){
  const center=arm.center(new V()),margin=.20;
  const shell=section && Math.hypot(a.pos?.x||0,a.pos?.z||0)<section(0)+.18;
  const nearWall=shell && section(Math.max(0,center.y-.21))-Math.hypot(center.x,center.z)<margin;
  const nearBoard=(!section || shell) && kit?.bounds && center.x>kit.bounds.x-margin && Math.abs(center.z)<kit.bounds.w*.5+margin;
  const close=equipment.some(o=>Math.abs(o.pos.x-center.x)<o.size.x*.5+margin&&
    Math.abs(o.pos.z-center.z)<o.size.z*.5+margin&&center.y<o.size.y+margin);
  if(!nearWall&&!nearBoard&&!close&&center.y>margin)return;
  const rot=arm.rotation(new Q()),correction=new V(),p=new V();
  for(const pad of arm.pads){
    p.copy(pad.node.position).applyQuaternion(rot).add(center).add(correction);
    const reach=pad.r-.002;
    if(close)for(const o of equipment){
      const hit=arenaHit(o,p,pad.r);
      if(!hit)continue;
      // Keep the measured compliance used by the finger force model.
      const allowed=o.key==='crate'?.021:o.key==='bars'?.019:.003;
      if(hit.depth>allowed)correction.addScaledVector(hit.n,allowed-hit.depth);
    }
    if(p.y-reach<.016)correction.y+=.016+reach-p.y;
    if(nearBoard && onBoard(p,kit) && p.x+reach>kit.bounds.x)
      correction.x-=p.x+reach-kit.bounds.x;
    if(nearWall && !inArch(p)){
      const hit=planeHit(p,null,section);
      if(hit.dist<reach)correction.addScaledVector(hit.normal,hit.dist-reach);
    }
  }
  if(correction.lengthSq()<1e-12)return;
  const {x,y,z}=a.person.worldToLocal(center.add(correction));
  arm.pose(0,{...arm.state,x,y,z});
}
// The belt has a single open sleeve. Clamp nothing to a hand. Only a
// supported object already inside the opening can acquire the belt constraint.
function makeSlot(owner,hands){
  const frame=makePocket(owner.person);
  const walls=frame.children.map(piece=>{
    piece.geometry.computeBoundingBox();
    return piece.geometry.boundingBox.clone().translate(piece.position);
  });
  return {owner,frame,walls,hands:hands.filter(h=>h.a===owner),item:null,
    offset:new V(),rotation:new Q(),touched:new Set(),grasped:new Set(),fabric:new Set()};
}
function senseFabric(slot,hands){
  slot.fabric.clear();
  const center=slot.frame.getWorldPosition(new V());
  const inverse=new T.Matrix4().copy(slot.frame.matrixWorld).invert(),p=new V();
  for(const hand of hands){
    if(hand.pos.distanceToSquared(center)>.36**2)continue;
    for(const pad of hand.pads){
      if(!pad.tip&&pad.index>=0)continue;
      p.copy(pad.pos).applyMatrix4(inverse);
      let d=pad.r;
      for(const wall of slot.walls)d=Math.min(d,wall.distanceToPoint(p));
      if(d>=pad.r)continue;
      const strength=clamp((pad.r-d)/.015,0,1);
      press(hand,pad,'pocket fabric',strength);
      note(slot.owner,'belt','touch',strength,pad.pos,pad.v);
      slot.fabric.add(hand);
    }
  }
}
function releaseSlot(slot){
  const b=slot.item;
  if(b){
    b.slot=null;
    delete b.o.pocket;
    delete b.o.group.userData.pocket;
  }
  slot.item=null;
  slot.touched.clear();slot.grasped.clear();slot.fabric.clear();
}
function secure(slot,b,offset,rotation){
  slot.offset.copy(offset);slot.rotation.copy(rotation);
  slot.item=b;b.slot=slot;b.o.pocket=slot.owner.name;
  b.o.group.userData.pocket=slot.owner.name;
  b.held=false;b.trigger=0;b.supports.length=0;b.graspers.length=0;
  slot.touched.clear();slot.grasped.clear();
}
function checkFit(b,offset,rotation){
  if(b.r>.088)return 'Too wide for this pocket.';
  if(offset.y<-.031 || offset.y>.025 || Math.max(Math.abs(offset.x),Math.abs(offset.z))+b.r>.091)
    return 'Move the object into the belt opening.';
  if(b.h){
    const axis=up.clone().applyQuaternion(rotation);
    const bottom=offset.clone().addScaledVector(axis,axis.y<0?b.h:-b.h);
    if(Math.abs(axis.y)<.65 || Math.max(Math.abs(bottom.x),Math.abs(bottom.z))+b.r>.094)
      return 'Straighten the tool over the opening.';
  }
  return null;
}
function updateSlot(slot,dt,kit,section){
  const b=slot.item;
  if(!b)return;
  slot.touched.clear();slot.grasped.clear();
  const q=slot.frame.getWorldQuaternion(new Q()).multiply(slot.rotation);
  const p=slot.frame.localToWorld(slot.offset.clone());
  // A constrained object cannot follow the belt through a hard surface.
  // If knocked out it keeps its previous momentum and resumes free physics.
  const axis=up.clone().applyQuaternion(q);
  for(const sign of [-1,1]){
    const end=p.clone().addScaledVector(axis,b.h*sign);
    if(end.y-b.r<.016 || wallDist(end,section)<b.r ||
        (onBoard(end,kit)&&Math.abs(kit.bounds.x-end.x)<b.r)){
      releaseSlot(slot);
      note(slot.owner,'belt','impact',1);
      slot.owner.brain?.event?.(b.o.key+' knocked out of belt pocket.');
      return;
    }
  }
  b.v.subVectors(p,b.p).multiplyScalar(1/dt).clampLength(0,5.5);
  const dq=q.clone().multiply(b.q.clone().invert());
  const len=Math.hypot(dq.x,dq.y,dq.z);
  b.w.set(0,0,0);
  if(len>1e-7)b.w.set(dq.x,dq.y,dq.z).multiplyScalar(2*Math.atan2(len,Math.abs(dq.w))*Math.sign(dq.w)/(len*dt)).clampLength(0,12);
  b.p.copy(p);b.q.copy(q);
  note(slot.owner,'belt',b.material,Math.min(1,b.mass/.2));
}
function pocketHand(slot,hand,bodies){
  const {owner:a,item,frame}=slot;
  const {side,arm}=hand;
  const grasp=bodies.find(b=>!b.slot && b.supports.includes(hand));
  const origin=frame.position;
  const palm=arm.hand.position;
  const point=item?origin.clone().add(slot.offset):origin;
  const end=grasp?a.person.worldToLocal(grasp.p.clone()):palm;
  const delta=point.clone().sub(end);
  const near=palm.distanceToSquared(point)<.15**2;
  const contact=slot.touched.has(hand)||slot.fabric.has(hand);
  let reason=null;
  if(item){
    if(grasp)reason='Hand already supporting '+grasp.o.key+'.';
    else if(!near)reason='Bring the hand to the pocket.';
    else if(!slot.grasped.has(hand))reason='Close around the exposed '+item.o.key+' until the pads oppose.';
    else if(slot.grasped.size>1)reason='Another hand still has a grip.';
  }else if(!grasp)reason='The hand is not supporting an object.';
  else if(grasp.r>.088)reason='Too wide for this pocket.';
  else if(grasp.graspers.some(h=>h!==hand))reason='Another hand still has a grip.';
  else if(!near)reason='Bring the hand to the pocket.';
  else{
    const localRotation=frame.getWorldQuaternion(new Q()).invert().multiply(grasp.q);
    reason=checkFit(grasp,delta.clone().negate(),localRotation);
  }
  return {delta:delta.toArray(),near,contact,ready:!reason,reason};
}
function pocketState(slot,bodies){
  const point=slot.frame.position.clone();
  if(slot.item)point.add(slot.offset);
  const state={point:point.toArray(),item:slot.item?.o.key||null,loadKg:slot.item?.mass||0};
  for(const hand of slot.hands)state[hand.side]=pocketHand(slot,hand,bodies);
  return state;
}
function gripFeedback(hand,b){
  const sensor=hand.a.sensation[hand.side];
  if(sensor.holding!==b.o.key)return;
  sensor.loadKg=b.mass/b.supports.length;
  const velocity=hand.omega.clone().cross(b.p.clone().sub(hand.pos)).add(hand.v);
  sensor.slipSpeed=velocity.distanceTo(b.v);
}
export function createPhysical({scene,people,sims=[],objects=[],fruit,kit,section,inner,lower,roof}){
  const equipment=objects.filter(o=>o.arena),crate=equipment.find(o=>o.key==='crate');
  let practice=null;
  populate(scene,objects,kit);
  kit?.configureWall?.(inner,lower,roof);
  const nodes=people.flatMap(skinProbes);
  const bodies=objects.filter(o=>properties[o.key]).map(rigid);
  const hands=[],slots=new Map();
  function init(a){
    a.hands={right:restHand(-1),left:restHand(1)};
    a.sensation=partState();
    a.grip=false;a.touch='';a.lastTouch='';
    for(const side of sides){
      const arm=a.arms[side];
      arm.reset();arm.assist=arm.reflexFlex=arm.withdraw=0;
    }
  }
  for(const a of people){
    init(a);
    for(const side of sides)hands.push(inHand(a,side));
    if(a.root && a.name && !a.human)slots.set(a,makeSlot(a,hands));
  }
  function pocket(a,action,side){
    const slot=slots.get(a),hand=slot?.hands.find(h=>h.side===side);
    const fail=reason=>({ok:false,reason});
    if(!hand || practice || !['store','retrieve'].includes(action))return fail('Pocket unavailable.');
    const {item}=slot;
    if(action==='store' && item)return fail('Pocket already contains '+item.o.key+'.');
    if(action==='retrieve' && !item)return fail('Pocket is empty.');
    const {ready,reason}=pocketHand(slot,hand,bodies);
    if(!ready)return fail(reason);
    if(item){
      releaseSlot(slot);
      // Resample the free body's support without adding an impulse.
      // No object or wrist pose changes at release, even for a weak grip.
      contact(hand,item,0);
      if(!item.supports.includes(hand))return fail('Lost the grip on release.');
      gripFeedback(hand,item);a.grip=true;
      return {ok:true,item:item.o.key};
    }
    const b=bodies.find(b=>b.supports.includes(hand));
    const offset=slot.frame.worldToLocal(b.p.clone());
    const rotation=slot.frame.getWorldQuaternion(new Q()).invert().multiply(b.q);
    secure(slot,b,offset,rotation);
    const s=a.sensation[side];
    s.grip=false;
    for(const key of ['holding','tip','shared','loadKg','strain','slipSpeed'])delete s[key];
    a.grip=a.sensation.left.grip||a.sensation.right.grip;
    kit?.breakStroke?.(b.o);
    return {ok:true,item:b.o.key};
  }
  function control(a,cmd,manual=false){
    const side=cmd.side==='left'?'left':'right',t=a.hands[side];
    a.arms[side].withdraw=0;
    delete a.sensation[side].jostled;
    if(manual)t.manual=true;
    else delete t.manual;
    for(const k of axes)if(Number.isFinite(cmd[k]))t[k]=clamp(cmd[k],-Math.PI,Math.PI);
    if(Array.isArray(cmd.fingers)){
      const opening=cmd.fingers.map((v,i)=>Number.isFinite(v)&&v<t.fingers[i]-.01);
      t.opening=manual?opening:undefined;
      t.releasing=manual?opening.filter(Boolean).length>=3||cmd.fingers.every(v=>v===0):opening.some(Boolean);
      for(let i=0;i<5;i++)if(Number.isFinite(cmd.fingers[i]))t.fingers[i]=clamp(cmd.fingers[i],0,1);
    }
  }
  function pose(a,dt){
    for(const side of sides){
      const arm=a.arms[side],target=a.hands[side],sensor=a.sensation[side];
      // Direct wrist requests reserve friction for gravity. Bound acceleration
      // and braking using the measured grip margin, regardless of the goal.
      let speed=1.55;
      if(dt>0 && target.manual && sensor.strain){
        const d=new V(target.x,target.y,target.z).sub(arm.hand.position);
        const length=d.length();
        const along=arm.velocity?.dot(d.normalize())||0;
        const accel=clamp(.55*9.81*(1/sensor.strain-1),1.5,16);
        speed=Math.min(speed,Math.max(0,along)+dt*accel,Math.sqrt(2*accel*length));
      }
      const start=target.manual?arm.hand.position.clone():null;
      const gain=a.human||practice?0:clamp(a.profile?.gripAssist??1,0,1);
      const prior=arm.assist;
      arm.reflexFlex=gain?gripResponse(target,sensor,dt,arm.reflexFlex):0;
      arm.assist=gain*arm.reflexFlex;
      if(!prior&&arm.assist)a.brain?.reflex?.(side+' grip',sensor.holding);
      let pose=gripTarget(target,sensor,arm.assist);
      const open=gain&&target.z>.16&&!sensor.grip&&!sensor.holding&&!a.study?.active&&!a.path&&
        target.fingers.every(f=>f<.04)&&arm.state.fingers.every(f=>f<.04);
      if(!open)arm.withdraw=0;
      else if(dt&&sensor.jostled&&!arm.withdraw){
        arm.withdraw=.17;
        a.brain?.reflex?.(side+' hand','withdrew from a bump');
      }
      if(arm.withdraw>0){
        pose={...target,z:target.z-.11*gain};
        arm.withdraw=Math.max(0,arm.withdraw-dt);
      }
      arm.pose(dt,pose,sensor.pads,speed);
      if(!practice && dt>0)constrainHand(a,arm,kit,section,equipment);
      arm.velocity=start&&dt>0?start.sub(arm.hand.position).multiplyScalar(-1/dt):null;
    }
  }
  function state(a){
    const s={contacts:a.sensation.contacts};
    for(const side of sides)s[side]={...a.arms[side].state,...a.sensation[side]};
    if(!practice && slots.has(a))s.pocket=pocketState(slots.get(a),bodies);
    return s;
  }
  function practiceReset(pen){
    practice=pen.pos.clone();
    for(const slot of slots.values())releaseSlot(slot);
    for(const b of bodies){b.v.set(0,0,0);b.w.set(0,0,0);b.held=false;b.supports.length=0;b.graspers.length=0;}
    for(const a of people)init(a);
    for(const h of hands)h.ready=false;
  }
  function tick(dt){
    if(!(dt>0))return;
    for(const a of people){a.sensation=partState();a.person.updateWorldMatrix(true,true);}
    for(const h of hands)sampleHand(h,dt);
    if(!practice){
      measureBody(nodes,dt);
      bodySenses(hands,nodes,kit,section,objects);
      if(equipment.length)interact(equipment,hands,nodes,press,note,dt,section,[...objects,...people]);
      for(const slot of slots.values()){
        updateSlot(slot,dt,kit,section);
        senseFabric(slot,hands);
      }
    }
    for(const b of bodies){b.marking=false;b.trigger=0;}
    const n=Math.max(1,Math.ceil(dt*120)),t=dt/n;
    for(let i=0;i<n;i++)for(const b of bodies){
      b.held=false;b.supports.length=0;b.graspers.length=0;b.points.length=0;
      if(b.slot){
        if(!i)for(const h of hands)contact(h,b,t,dt);
        continue;
      }
      b.v.y-=9.81*t;
      for(const h of hands)contact(h,b,t,dt-i*t);
      if(b.points.length)wideContact(b,t);
      for(const hand of b.supports){
        const partner=b.supports.find(other=>other.a!==hand.a);
        if(partner)hand.a.sensation[hand.side].shared=partner.a.name;
      }
      if(!practice)for(const node of nodes)bump(b,node,b.held);
      b.p.addScaledVector(b.v,t);
      if(b.w.lengthSq()>1e-8)b.q.premultiply(new Q().setFromAxisAngle(b.w.clone().normalize(),b.w.length()*t)).normalize();
      support(b,t,practice,kit,fruit);
      if(!practice)barriers(b,kit,section,objects);
    }
    if(!practice)for(let i=0;i<bodies.length;i++){
      const b=bodies[i];
      for(let j=0;j<i;j++)separate(b,bodies[j]);
      if(b.slot)continue;
      for(const h of b.supports)gripFeedback(h,b);
      // Estimate the working end from the loaded grip and the tool's known
      // length. This tactile signal disappears as soon as support is lost.
      if(b.o.tip)for(const hand of b.supports){
        const sensor=hand.a.sensation[hand.side];
        if(sensor.holding===b.o.key)sensor.tip=b.p.clone().addScaledVector(up.clone().applyQuaternion(b.q),b.o.tip);
      }
      if(b.trigger)spray(b,kit,section,nodes,bodies);
      if(!b.marking)kit?.breakStroke?.(b.o);
      revision=kit?.inkVersion||revision;
    }
    for(const a of people){
      a.grip=a.sensation.right.grip||a.sensation.left.grip;
      a.touch=a.sensation.contacts.map(c=>c.part+' on '+c.material).join(', ') || 'No contact';
    }
  }

  let revision=0;
  function snapshot(includeInk=true){
    const status={tray:2,bodies:bodies.map(b=>({
      key:b.o.key,p:b.p.toArray(),q:b.q.toArray(),v:b.v.toArray(),w:b.w.toArray(),
      ...(b.slot?{pocket:b.slot.owner.name,offset:b.slot.offset.toArray(),rotation:b.slot.rotation.toArray()}:{})
    })),inkVersion:revision};
    if(crate)status.crate=crateState(crate);
    if(includeInk)status.ink=kit?.ink?.slice()||[];
    return status;
  }
  function restore(s){
    if(!s)return;
    restoreCrate(crate,s.crate,section);
    for(const slot of slots.values())releaseSlot(slot);
    for(const b of bodies){
      b.supports.length=0;b.graspers.length=0;
      const x=s.bodies?.find(item=>item.key===b.o.key);
      if(!x)continue;
      for(const k of ['p','q','v','w'])if(Array.isArray(x[k])&&x[k].length===(k==='q'?4:3)&&x[k].every(Number.isFinite))
        b[k].fromArray(x[k]);
      b.q.normalize();
      // Only migrate untouched upright tray tools. A carried, thrown or dropped
      // object retains its exact position and motion across the tray upgrade.
      if(kit?.bounds && !s.tray && b.h && b.v.lengthSq()<1e-8 && b.w.lengthSq()<1e-8 &&
          Math.abs(b.p.x-b.start.x-.08)<.001 && Math.abs(b.p.z-b.start.z)<.001 &&
          Math.abs(b.p.y-b.start.y)<.004 && up.clone().applyQuaternion(b.q).y>.9999)
        b.p.x=b.start.x;
      b.held=false;b.trigger=0;
      if(x.pocket){
        const slot=[...slots.values()].find(t=>t.owner.name===x.pocket);
        const valid=(p,n)=>Array.isArray(p)&&p.length===n&&p.every(Number.isFinite);
        if(slot&&!slot.item&&valid(x.offset,3)&&valid(x.rotation,4)){
          const offset=new V().fromArray(x.offset),rotation=new Q().fromArray(x.rotation).normalize();
          if(!checkFit(b,offset,rotation))secure(slot,b,offset,rotation);
        }
      }
    }
    if(Array.isArray(s.ink)){
      revision=s.inkVersion||0;
      kit?.load?.(s.ink,revision);
    }
    for(const node of [...hands,...nodes])node.ready=false;
    // A snapshot already includes the measured pose. A reflex from the
    // previous timeline must not withdraw that hand a second time.
    for(const {a,arm,side} of hands){
      arm.assist=arm.reflexFlex=arm.withdraw=0;
      delete a.sensation[side].jostled;
    }
  }
  function reset(){
    restoreCrate(crate,null,section);
    for(const b of bodies){b.p.copy(b.start);b.q.copy(b.startQ);}
    practiceReset({pos:new V()});practice=null;
    for(const node of nodes)node.ready=false;
    kit?.load?.([],++revision);
  }
  return {pose,tick,control,pocket,state,practiceReset,snapshot,restore,reset,get inkVersion(){return revision;}};
}
