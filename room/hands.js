import * as THREE from 'three';

const V=THREE.Vector3, up=new V(0,1,0), down=new V(0,-1,0);
const bindArm=new THREE.Quaternion(1,0,0,0);
const {clamp,lerp}=THREE.MathUtils;
const sphere=new THREE.SphereGeometry(1,16,12);
const tube=new THREE.CylinderGeometry(1,1,1,12);
const paint=(color,roughness=.7)=>new THREE.MeshStandardMaterial({color,roughness});
const R=.078; // metres. The contact sphere approximates the flesh, excluding the stem.
function part(parent,geometry,material){
  const m=new THREE.Mesh(geometry,material);
  m.castShadow=m.receiveShadow=true;
  parent.add(m);
  return m;
}
function oval(parent,material,x,y,z,w,h=w,d=w){
  const m=part(parent,sphere,material);
  m.position.set(x,y,z);
  m.scale.set(w,h,d);
  return m;
}
function link(parent,material,r1,r2=r1){
  return part(parent,r1===r2?tube:new THREE.CylinderGeometry(r2/r1,1,1,16),material);
}
const axis=new V();
function join(mesh,start,end,r,dressed=false){
  axis.subVectors(end,start);
  mesh.position.copy(start).lerp(end,.5);
  mesh.scale.set(r,axis.length(),r);
  // The dressed mesh is authored hanging down. Undo the export's Y/Z
  // flip around X first and swing from that bind pose. Swinging a cylinder
  // from +Y instead would spin the elbow details as the arm crossed rest.
  mesh.quaternion.setFromUnitVectors(dressed?down:up,axis.normalize());
  if(dressed)mesh.quaternion.multiply(bindArm);
}

export const digitNames=['thumb','index','middle','ring','little'];
export function restHand(side){
  return {x:side*.225,y:.704,z:.065,pitch:1.38,yaw:0,roll:0,fingers:[0,0,0,0,0]};
}

// In the resident's frame, +Z follows the fingers and the palm faces inward.
// Specify a palm centre and two directions. Remove the offset to the motor's
// command origin so both hands can use exactly the same physical pose.
export function gestureHand(name,side,progress=.5){
  const s=side==='left'?1:-1;
  let palm,forward,normal,fingers;
  if(name==='salute'){
    // Straight fingers together by the outer brow, palm down, thumb tucked.
    palm=new V(s*.249,1.612,.219);
    forward=new V(-s*.93,.30,-.21);
    normal=new V(0,-.93,.37);
    fingers=[.87,.025,.025,.025,.025];
  }else if(name==='wave'){
    const swing=Math.sin(clamp(progress,0,1)*3*Math.PI);
    palm=new V(s*(.42+.042*swing),1.545,.337);
    forward=new V(s*.43*swing,1,.26);
    normal=new V(0,-.26,1);
    fingers=[.45,.035,.06,.08,.12];
  }else if(name==='point'){
    palm=new V(s*.205,1.295,.596);
    forward=new V(-s*.065,-.028,1);
    normal=new V(-s,-.18,0);
    fingers=[.85,.005,.93,.96,.98];
  }else throw new RangeError('Unknown gesture '+name);
  forward.normalize();
  const lateral=normal.addScaledVector(forward,-normal.dot(forward)).normalize().multiplyScalar(-s);
  const across=new V().crossVectors(forward,lateral);
  const basis=new THREE.Matrix4().makeBasis(lateral,across,forward);
  const rot=new THREE.Euler().setFromRotationMatrix(basis,'YXZ');
  palm.addScaledVector(lateral,-s*.048).addScaledVector(forward,.012);
  return {x:palm.x,y:palm.y,z:palm.z,pitch:rot.x,yaw:rot.y,roll:rot.z,fingers};
}

// The command origin is in front of the palm. A wrist pose is expressed in the
// person's frame. Bone lengths stay fixed regardless of what is nearby.
function arm(person,side,skin,shirt,trim,dressed){
  const at=(x,y,z)=>new V(x*side,y,z);
  const shoulder=at(.202,1.316,0);
  const upper=link(person,skin,.067,.056), lower=link(person,skin,.056,.037);
  const elbow=oval(person,skin,0,0,0,.057);
  const sleeve=dressed?null:link(person,shirt,.084,.079), cuff=dressed?null:link(person,trim,.08);
  if(dressed)elbow.visible=false;
  if(!dressed)oval(person,shirt,shoulder.x,shoulder.y-.018,0,.085,.078,.092);
  const hand=new THREE.Group();
  person.add(hand);
  const wrist=at(.047,0,-.084);
  const joint=oval(hand,skin,wrist.x,0,wrist.z,.037,.04,.038);
  const palm=oval(hand,skin,side*.048,0,-.012,.026,.055,.067);
  if(dressed){
    // Thenar and hypothenar pads blend the wrist into the metacarpals.
    oval(hand,skin,side*.039,.02,-.042,.018,.032,.038);
    oval(hand,skin,side*.05,-.021,-.035,.019,.03,.047);
    for(const y of [.035,.012,-.011,-.034])
      oval(hand,skin,side*.053,y,.022,.014,.013,.029);
  }
  const pads=[{node:palm,r:.026,index:-1}];
  const nail=dressed?paint(skin.color.clone().lerp(new THREE.Color(0xffdfcc),.42),.58):null;
  const fingers=digitNames.map((name,i)=>{
    const thumb=i===0, y=[.023,.035,.012,-.011,-.034][i], r=thumb?.014:.011;
    const base=at(thumb?.048:.05,y,thumb?-.056:.041);
    const size=[1,.975,1,.94,.82][i];
    oval(hand,skin,base.x,base.y,base.z,r);
    const nodes=Array.from({length:thumb?2:3},()=>oval(hand,skin,0,0,0,r));
    const bones=nodes.map(()=>link(hand,skin,r));
    nodes.forEach((node,k)=>pads.push({node,r,index:i,tip:k===nodes.length-1}));
    const tip=nail?oval(hand,nail,0,0,0,.0026,r*.67,r*.73):null;
    return (c,force)=>{
      let prev=base;
      for(let k=0;k<nodes.length;k++){
        const next=nodes[k].position;
        if(thumb){
          const angle=k===0?1.88-.65*c:1.84-.79*c;
          next.copy(prev).addScaledVector(at(-Math.sin(angle),0,Math.cos(angle)),k===0?.045:.039);
          next.y+=(k===0?1:-1)*(.032*(1-c)+.005);
        }else{
          const angle=.07+[1.60,2.16,2.92][k]*c;
          const length=[.043,.035,.026][k]*size;
          next.set(prev.x-side*length*Math.sin(angle),prev.y,prev.z+length*Math.cos(angle));
        }
        join(bones[k],prev,next,r);
        if(tip && k===nodes.length-1){
          // Flatten just the visible fingertip under measured pressure.
          // Simulation pad locations and contact radii remain unchanged.
          const pressure=clamp(force||0,0,1);
          const angle=Math.atan2(prev.x-next.x,next.z-prev.z);
          const sign=thumb?-side:side;
          const pad=nodes[k];
          pad.rotation.y=-angle;
          pad.scale.set(r*(1-.14*pressure),r*(1+.07*pressure),r);
          tip.position.copy(next).lerp(prev,.12);
          tip.position.x+=sign*Math.cos(angle)*pad.scale.x;
          tip.position.z+=sign*Math.sin(angle)*pad.scale.x;
          tip.rotation.y=-angle;
        }
        prev=next;
      }
    };
  });
  let ready=false;
  const state=restHand(side),omega=new THREE.Euler(0,0,0,'YXZ');
  const aim=new V(),delta=new V(),pole=new V(),mid=new V(),end=new V(),desired=new V();
  const guide=new V(),cachedPole=new V(),alongHand=new V();
  const L=.304,F=.268;
  // Limit deep flexion to 153 degrees. The stop avoids crossing through
  // the shoulder on the way up to the face, without changing full reach.
  const minimum=dressed?Math.sqrt(L*L+F*F+2*L*F*Math.cos(153*Math.PI/180)):.10;
  function pose(dt,target,pressure,speed=1.55){
    const immediate=!ready || dt===0;
    ready=true;
    const limit=immediate?Infinity:dt;
    desired.set(target.x,target.y,target.z);
    const dist=desired.distanceTo(hand.position);
    hand.position.lerp(desired,immediate?1:Math.min(1,limit*speed/Math.max(dist,1e-6)));
    for(const key of ['pitch','yaw','roll'])state[key]+=clamp(target[key]-state[key],-limit*5,limit*5);
    hand.quaternion.setFromEuler(omega.set(state.pitch,state.yaw,state.roll,'YXZ'));
    for(let i=0;i<5;i++){
      // A compressed pad resists further closure. Opening is always possible.
      if(immediate || !(pressure?.[i]>=1 && target.fingers[i]>state.fingers[i]))
        state.fingers[i]+=clamp(target.fingers[i]-state.fingers[i],-limit*3.8,limit*3.8);
      fingers[i](state.fingers[i],(immediate&&target.pads?target.pads:pressure)?.[i]);
    }
    // Solve the shoulder, elbow and wrist together. Finger curl remains
    // independent of the aim so a gesture can never fake a grip.
    end.copy(wrist).applyQuaternion(hand.quaternion).add(hand.position);
    delta.subVectors(end,shoulder);
    const d=clamp(delta.length(),minimum,L+F-.0002);
    if(delta.lengthSq()<1e-9)delta.set(0,-1,0);
    delta.normalize();
    aim.copy(shoulder).addScaledVector(delta,d);
    hand.position.add(guide.subVectors(aim,end));
    const along=(d*d+L*L-F*F)/(2*d);
    pole.set(side*.26,-1,-.72);
    if(dressed){
      // As the hand rises, align the forearm with the hand's long axis
      // while keeping the elbow outside the ribs. At an axial singularity
      // reuse the previous bend plane rather than snapping through the arm.
      const raised=THREE.MathUtils.smoothstep(aim.y,1.17,1.51);
      alongHand.set(0,0,1).applyQuaternion(hand.quaternion);
      guide.set(.61*side,-.32,.03).addScaledVector(alongHand,-.84);
      pole.lerp(guide,raised);
    }
    pole.addScaledVector(delta,-pole.dot(delta));
    if(pole.lengthSq()<.001){
      pole.copy(cachedPole).addScaledVector(delta,-cachedPole.dot(delta));
      if(pole.lengthSq()<.001){
        pole.set(Math.abs(delta.x)<.9?side:0,Math.abs(delta.x)<.9?0:1,0);
        pole.addScaledVector(delta,-pole.dot(delta));
      }
    }
    pole.normalize();
    cachedPole.copy(pole);
    mid.copy(shoulder).addScaledVector(delta,along).addScaledVector(pole,Math.sqrt(Math.max(0,L*L-along*along)));
    elbow.position.copy(mid);
    join(upper,shoulder,mid,.067,dressed);
    join(lower,mid,aim,.056,dressed);
    if(!dressed){
      const edge=end.copy(shoulder).lerp(mid,.56);
      join(sleeve,shoulder,edge,.084);
      join(cuff,edge,edge.clone().lerp(mid,.145),.08);
    }
    state.x=hand.position.x;state.y=hand.position.y;state.z=hand.position.z;
  }
  return {pose,hand,joint,elbow,lower,upper,pads,state,shoulder,reset(){ready=false;cachedPole.set(0,0,0);},
    rotation:q=>hand.getWorldQuaternion(q),center:out=>hand.getWorldPosition(out)};
}
export function makeArms(person,skin,shirt,trim,dressed=false){
  return {right:arm(person,-1,skin,shirt,trim,dressed),left:arm(person,1,skin,shirt,trim,dressed)};
}

// Raised open collar below the fingers. The frame supplies both the visible
// belt attachment and the collision/retention reference in physical.js.
export function makePocket(person){
  const frame=new THREE.Group();
  frame.position.set(0,1,.24);
  person.add(frame);
  const fabric=paint(0x39485e,.94),edge=paint(0x23314a,.93),trim=paint(0x987655,.8);
  const box=(x,y,z,w,h,d,material)=>{
    const mesh=part(frame,new THREE.BoxGeometry(w,h,d),material);
    mesh.position.set(x,y,z);
  };
  box(0,-.055,-.105,.19,.099,.021,edge);
  box(0,-.109,0,.18,.012,.18,edge);
  for(const s of [-1,1]){
    box(0,-.081,s*.092,.19,.064,.009,fabric);
    box(s*.092,-.081,0,.009,.064,.18,fabric);
    box(0,-.049,s*.092,.191,.012,.012,edge);
    box(s*.092,-.049,0,.012,.012,.18,edge);
    box(s*.069,-.071,.098,.009,.05,.005,trim);
    box(s*.064,-.032,-.093,.027,.067,.013,edge);
  }
  return frame;
}

export function makeFruit(scene){
  const stand=new THREE.Group(), fruit=new THREE.Group();
  const wood=paint(0xc78d53), ivory=paint(0xfff0cb);
  function woodwork(r1,r2,h,y,mat){
    const m=part(stand,new THREE.CylinderGeometry(r1,r2,h,48),mat);
    m.position.y=y;
  }
  woodwork(.154,.174,.055,.0275,ivory);
  woodwork(.072,.114,.873,.487,wood);
  woodwork(.17,.074,.042,.944,wood);
  woodwork(.176,.176,.036,.983,ivory);
  stand.position.set(-.24,.017,1.97);
  const profile=[[0,-.063],[.022,-.071],[.043,-.067],[.057,-.051],[.073,-.023],
    [.080,.006],[.078,.034],[.065,.058],[.046,.071],[.026,.069],[.012,.057],[0,.05]];
  const skin=paint(0xd51614,.29);
  const geometry=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),48);
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),y=p.getY(i),w=Math.sin(5*Math.atan2(x,z));
    const k=1+.026*w;
    p.setXYZ(i,x*k,y+w*.004*Math.min(1,Math.hypot(x,z)*27),z*k);
  }
  geometry.computeVertexNormals();
  const body=part(fruit,geometry,skin);
  const stem=part(fruit,new THREE.CylinderGeometry(.004,.006,.054,9),paint(0x60331a));
  stem.position.set(.007,.079,0);stem.rotation.z=-.24;
  const green=paint(0x43862b);
  const leaf=oval(fruit,green,-.023,.098,.008,.041,.006,.018);
  leaf.rotation.set(.52,0,-.46);
  const home=stand.position.clone().add(new V(0,1.074,0));
  fruit.position.copy(home);
  scene.add(stand,fruit);
  return {home,base:{key:'stand',name:'wooden stand',radius:.181,group:stand,pos:stand.position,y:.89},
    apple:{key:'apple',name:'red apple',radius:R,group:fruit,pos:fruit.position,mesh:body,movable:true,size:new V(.16,.144,.16)}};
}
