// Blender supplies geometry per rigid bone. The existing solver remains the sole
// owner of joint transforms, finger curls, contact, mass and the two eye poses.
import * as THREE from 'three';
import * as catalog from './characters.js';

const matte = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.83});
const bytes = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
const lut = Array.from({length:256},(_,v)=>v<=10 ? v/3294.6 : ((v/255+.055)/1.055)**2.4);
const makeGeometry = ([xyz,rgb,faces])=>{
  const p=new Int16Array(bytes(xyz).buffer);
  const index=new Uint16Array(bytes(faces).buffer);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(Float32Array.from(p,x=>x*.0001),3));
  g.setAttribute('color',new THREE.BufferAttribute(Float32Array.from(bytes(rgb),c=>lut[c]),3));
  g.setIndex(new THREE.BufferAttribute(index,1));
  g.computeVertexNormals();
  return g;
};

// Two transverse offsets resolve gravity in the moving bone's frame.
// A third target compresses the surface under contact. The envelope keeps
// both joints anchored and leaves the solver's rigid link lengths intact.
function flexibleSurface(link,radius,region){
  const g=link.geometry,vertices=g.getAttribute('position');
  const targets=Array.from({length:3},()=>new THREE.BufferAttribute(new Float32Array(vertices.count*3),3));
  for(let i=0;i<vertices.count;i++){
    const envelope=Math.max(0,1-4*vertices.getY(i)**2)**2;
    const offset=.002*envelope/radius;
    targets[0].setX(i,offset);
    targets[1].setZ(i,offset);
    targets[2].setXYZ(i,-.04*envelope*vertices.getX(i),0,-.04*envelope*vertices.getZ(i));
  }
  g.morphTargetsRelative=true;
  g.morphAttributes.position=targets;
  link.updateMorphTargets();
  const down=new THREE.Vector3(),rotation=new THREE.Quaternion();
  return (contacts)=>{
    down.set(0,-1,0).applyQuaternion(link.getWorldQuaternion(rotation).invert());
    let pressure=0;
    for(const hit of contacts)if(region.includes(hit.part))pressure=Math.max(pressure,hit.pressure||0);
    const weights=link.morphTargetInfluences;
    weights[0]=down.x;
    weights[1]=down.z;
    weights[2]=Math.min(1,pressure);
  };
}

// This is the same two-bone shoulder weighting as the editable Blender
// armature. Rotate the outer sleeve around the actual shoulder socket.
// The collar edge stays attached to the trunk when an arm rises.
function shoulderSurface(mesh,arm,side){
  const {position,normal}=mesh.geometry.attributes;
  const rest=position.array.slice(),normals=normal.array.slice();
  const blend=new Float32Array(position.count);
  for(let i=0;i<blend.length;i++)
    blend[i]=.72*THREE.MathUtils.smoothstep(position.getX(i)*side,.16,.30);
  const pivot=arm.shoulder.clone().sub(mesh.position);
  const down=new THREE.Vector3(0,-1,0),prev=new THREE.Vector3(),dir=new THREE.Vector3();
  const v=new THREE.Vector3(),p=new THREE.Vector3(),q=new THREE.Quaternion();
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  // Elbow can travel a full arc around the shoulder. Use a conservative
  // bound for frustum culling and eye raycasts while the cap moves.
  mesh.geometry.boundingSphere=new THREE.Sphere(pivot.clone(),.15);
  return ()=>{
    dir.subVectors(arm.elbow.position,arm.shoulder).normalize();
    if(dir.distanceToSquared(prev)<1e-8)return;
    prev.copy(dir);
    q.setFromUnitVectors(down,dir);
    for(let i=0;i<blend.length;i++){
      const w=blend[i];if(!w)continue;
      p.fromArray(rest,3*i);
      v.copy(p).sub(pivot).applyQuaternion(q).add(pivot);
      p.lerp(v,w);
      position.setXYZ(i,p.x,p.y,p.z);
      p.fromArray(normals,3*i);
      v.copy(p).applyQuaternion(q);
      p.lerp(v,w).normalize();
      normal.setXYZ(i,p.x,p.y,p.z);
    }
    position.needsUpdate=normal.needsUpdate=true;
  };
}

export function dress(a){
  const {name,person,bones,arms,head}=a;
  const data=catalog.characters[name],surfaces=[];
  const rig=catalog.anatomy?.[name];
  const anchors=rig?.anchors;
  a.contactProfile=rig?.contacts;
  function add(id,parent,x=0,y=0,z=0){
    const mesh = new THREE.Mesh(makeGeometry(data[id]),matte);
    mesh.position.set(x,y,z);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.name=name+' / '+id;
    parent.add(mesh);
    return mesh;
  }
  const chest=add('chest',person,0,1.04,0);
  add('hips',person,0,.905,0);
  add('head',head);
  const lip=add('lip',head,0,.037,.142);
  const knot=data.locks?add('locks',head,0,.29,-.11):null;
  const eyes=[],brows=[];
  for (const i of [-1,1]){
    const side=i<0?'right':'left',arm=arms[side];
    if(anchors){
      const leg=anchors['leg'+i],shin=anchors['shin'+i],foot=anchors['foot'+i];
      bones['leg'+i].position.fromArray(leg);
      bones['shin'+i].position.set(shin[0]-leg[0],shin[1]-leg[1],shin[2]-leg[2]);
      bones['foot'+i].position.set(foot[0]-shin[0],foot[1]-shin[1],foot[2]-shin[2]);
      bones['foot'+i].userData.soleX=0;
      bones['shin'+i].userData.axisX=0;
      arm.shoulder.fromArray(anchors['upper'+i]);
      // The trained reach controller assumes this rest chain. Refuse to
      // load a mismatched edit instead of stretching the visible arm.
      const elbow=anchors['lower'+i],wrist=anchors['hand'+i];
      if(Math.abs(arm.shoulder.y-elbow[1]-.304)>.0001||Math.abs(elbow[1]-wrist[1]-.268)>.0001)
        throw new Error('The arm rig does not match the reach controller');
    }
    for(const id of ['leg','shin','foot'])add(id+i,bones[id+i]);
    const cap=add('shoulder'+i,person,0,1.04,0);
    if(rig)surfaces.push(shoulderSurface(cap,arm,i));
    // join() points the link's unit Y along the chain and applies the
    // measured length as Y scale. Keep local frames and sensor scale intact.
    for (const [id,radius,length] of [['upper',.067,.304],['lower',.056,.268]]){
      const link=arm[id];
      link.geometry=makeGeometry(data[id+i])
        .scale(1/radius,-1/length,-1/radius).translate(0,-.5,0);
      link.material=matte;
      link.name=name+' / '+id+i;
      const region=id==='upper'?[side+' upper arm',side+' arm']:[side+' forearm'];
      surfaces.push(flexibleSurface(link,radius,region));
    }
    eyes.push(add('eye'+i,head,.056*i,.123,.133));
    brows.push(add('brow'+i,head,.058*i,.16,.132));
  }
  // The motor still uses the same pad radii, wrist origin and joint limits.
  a.bodyVersion='articulated-hand-v1';
  a.visualVersion=rig?'adaptive-rig-v3':'adaptive-rig-v2';
  const offset=name==='Leo' ? .38 : 2.49;
  let previous=-1,angle=0,velocity=0;
  a.express=(t)=>{
    if(!Number.isFinite(t)||previous===t)return;
    const dt=Math.min(.06,Math.max(0,t-previous));
    previous=t;
    const phase=t+offset;
    const blink=Math.max(0,Math.sin(phase*1.36+.53*Math.sin(phase*.52))-.989)/.011;
    for(const eye of eyes)eye.scale.y=1-.94*blink;
    const sensed=a.senses||a.sensation;
    for(const apply of surfaces)apply(sensed?.contacts||[]);
    const pressure=Math.max(sensed?.right?.pressure||0,sensed?.left?.pressure||0);
    for(const brow of brows)brow.position.y=.16+.001*Math.sin(phase*1.82)-.003*pressure;
    const history=a.brain?.history;
    let speaking=t<(a.speakingUntil||0);
    if(history)for(let i=history.length-1;i>=Math.max(history.length-12,0);i--){
      const e=history[i];
      if(t-e.at>4)break;
      if(!e.secret&&e.kind==='chat'&&e.from===name&&t>=e.at&&t-e.at<Math.min(4,.09*e.text.length)){
        speaking=true;break;
      }
    }
    lip.position.y=.037-(speaking ? .004*(1+Math.sin(phase*24)) : 0);
    // Gravity resolves in each local frame. Small motions affect the shell
    // only, never moving a joint or issuing a request to the simulation.
    const lean=person.rotation.x;
    chest.scale.z=1+.006*Math.sin(phase*1.75);
    chest.position.z=.005*Math.sin(lean);
    if(knot){
      const rest=-.32*Math.sin(lean+head.rotation.x);
      velocity+=dt*(68*(rest-angle)-12*velocity);
      angle+=dt*velocity;
      knot.rotation.x=angle;
    }
  };
}
