import * as T from 'three';
import {createMotor} from '../motor.js';
import {makeArms} from '../hands.js';
import {createPhysical} from '../physical.js';
import {makeBoard} from '../board.js';

function assert(value,error) {if(!value)throw Error(error);}

function actualRoom(name){
  const scene=new T.Scene(), person=new T.Group(), kit=makeBoard(scene);
  scene.add(person);
  const mat=new T.MeshBasicMaterial();
  const a={name,person,pos:person.position,angle:Math.PI/2,arms:makeArms(person,mat,mat,mat)};
  person.rotation.y=a.angle;
  const objects=[kit.board,kit.pen,kit.eraser];
  const physical=createPhysical({scene,people:[a],sims:[a],objects,kit});
  a.physical=physical;
  const motor=createMotor(a);
  function step(){
    motor.tick(1/60);
    physical.pose(a,1/60);
    physical.tick(1/60);
  }
  function attempt(i){
    const side=i%2?'left':'right';
    const x=(.12+i*.014)*(side==='left'?1:-1);
    const y=kit.pen.home.y,z=.32+i*.011;
    const point=[x,y-.016,z].map(t=>Math.round(t*100)/100);
    physical.reset();
    person.position.set(kit.pen.home.x-z,.016,kit.pen.home.z+x);
    a.sight={pen:{point}};
    step();
    assert(motor.reach({kind:'pen',hand:side,grip:true,point}),'Reach rejected');
    let holding=0;
    for(let j=0;j<280;j++) {
      step();
      if(physical.state(a)[side].grip && kit.pen.pos.y-y>=.04)holding++;
      else holding=0;
      if(holding>=180)break;
    }
    return holding>=180;
  }
  function measure(){
    const holds=Array.from({length:10},(_,i)=>attempt(i)).filter(Boolean).length;
    physical.reset();motor.cancel();
    return holds;
  }
  return {a,motor,measure,step};
}

export async function run(){
  const rooms=['Leo','Nia'].map(actualRoom);
  const out={};
  for(const r of rooms)out[r.a.name]={before:r.measure()};
  const results=await Promise.all(rooms.map((r,i)=>r.motor.practice({seed:i?123:1023})));
  for(const [i,r] of rooms.entries()){
    const result=results[i],evidence=result.evidence;
    assert(result.accepted,'Gain not verified');
    const measured=r.measure();
    assert(measured>out[r.a.name].before,'Learned skill did not transfer to board');
    Object.assign(out[r.a.name],{after:measured,validated:result.after,total:result.total,
      evidence:evidence.proposed,linked:evidence.linked.holds,elapsedMs:result.elapsedMs,verificationMs:result.verificationMs});
    assert(!rooms[1-i].motor.load(r.motor.save()),'Controller crossed residents');
  }
  return out;
}
