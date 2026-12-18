// Integration tests use explicit actuator sequences. No connection to the live room or LM Studio.
import * as T from 'three';
import {makeArms,makeFruit} from '../hands.js';
import {makeBoard} from '../board.js';
import {createPhysical} from '../physical.js';

export function run(){
  const passed=[];
  function check(yes,label){if(!yes)throw Error(label);passed.push(label);}
  const scene=new T.Scene(),person=new T.Group(),foot=new T.Group();
  person.add(foot);scene.add(person);
  foot.position.set(-.12,.12,0);
  const a={person,arms:makeArms(person),bones:{'foot-1':foot}};
  const partner=new T.Group(),b={person:partner,arms:makeArms(partner)};
  scene.add(partner);
  partner.position.x=3;
  const kit=makeBoard(scene),fruit=makeFruit(scene);
  const objects=[fruit.base,fruit.apple,kit.pen,kit.eraser,kit.board];
  const section=y=>{const t=(y-4)/6.62;return 6.62*Math.sqrt(Math.max(0,1-t*t))*(1-.29*t)};
  const inner=new T.MeshStandardMaterial();
  const lower=new T.Group();
  lower.add(new T.Mesh(new T.PlaneGeometry(1,1),inner));
  const phys=createPhysical({scene,people:[a,b],objects,kit,fruit,section,inner,lower});
  const open=[0,0,0,0,0],close=[1,1,1,1,1];
  function step(cmd={},n=1){
    for(let i=0;i<n;i++){
      phys.control(a,cmd);phys.pose(a,1/60);phys.pose(b,1/60);phys.tick(1/60);
    }
    return phys.state(a).right;
  }
  const touching=(who,part,surface)=>phys.state(who).contacts.some(c=>c.part===part&&c.material===surface&&c.pressure>0);

  // Restore pre-upgrade tray data without moving a pen already in flight.
  const old=phys.snapshot();
  delete old.tray;
  for(const it of old.bodies)if(['spray','eraser','pen'].includes(it.key))it.p[0]+=.08;
  const flying=old.bodies.find(it=>it.key==='pen');
  flying.v[0]=.4;
  phys.restore(old);
  check(Math.abs(kit.eraser.pos.x-6.101)<.001 && Math.abs(kit.spray.pos.x-6.105)<.001,'Legacy tray coordinates');
  check(Math.abs(kit.pen.pos.x-6.181)<.001,'Live motion preserved on upgrade');
  phys.reset();
  person.rotation.y=Math.PI/2;person.position.set(5.74,.016,-.99);
  const limited=step({x:-.24,y:1.45,z:.58,pitch:0},25);
  check(limited.z<.4&&touching(a,'right middle','board'),'Board resists hand');
  phys.reset();
  person.rotation.y=0;person.position.set(0,.016,0);

  // A moving ball can be caught between two hands then released with momentum.
  kit.ball.pos.set(0,1.216,.4);
  function both(y,z,x=.108){
    for(const side of ['left','right'])phys.control(a,{x:side==='right'?-x:x,y,z,pitch:0,side});
    step();
  }
  both(1.2,.4);
  for(let i=1;i<=35;i++)both(1.2+i*.005,.4);
  check(phys.state(a).left.grip&&phys.state(a).right.grip&&kit.ball.pos.y>1.37,'Two-handed ball lift');
  for(let i=1;i<=15;i++)both(1.375,.4+.009*i);
  for(let i=1;i<=25;i++)both(1.375,.535+.01*i,.108+i*.024);
  check(!a.grip&&kit.ball.pos.z>.72&&kit.ball.pos.y<.75,'Throw carries momentum');
  phys.reset();
  step({x:-.25,y:1.2,z:.31,pitch:0,fingers:[0,1,0,0,.25]},25);
  check(phys.state(a).right.fingers.join()==='0,1,0,0,0.25','Independent fingers');
  check(phys.state(a).left.fingers.join()===open.join(),'Independent hands');
  step({z:3},100);
  check(phys.state(a).right.z<.71,'Bounded arm reach');

  function take(key,x){
    phys.reset();
    const o=kit[key],spray=key==='spray';
    person.rotation.y=Math.PI/2;person.position.set(5.74,.016,o.pos.z-.24);
    const z=o.pos.x-5.74,y=o.pos.y-.016+(spray?.003:0);
    step({x:x??(key==='eraser'?-.25:-.24),y,z:.21,pitch:0},10);
    step({z},20);
    check(!a.grip,key+' open');
    step({fingers:spray?[1,0,1,1,1]:close},25);
    check(a.grip,key+' grip');
    for(let i=1;i<=45;i++)step({y:y+i*.01});
    check(a.grip && o.pos.y>1.32 && o.group.parent===scene,key+' independent lift');
    for(let i=1;i<=35;i++)step({z:z-.004*i});
    for(let i=1;i<=60;i++)step({pitch:Math.PI/2*i/60});
    check(kit.ink.length===0,key+' no premature ink');
  }
  function stroke(key){
    take(key);
    for(let i=1;i<=52;i++)step({z:.221+i*.004});
    for(let i=1;i<=30;i++)step({y:1.405-.005*i});
    check(touching(a,'right tool tip','board'),key+' transmits contact');
    check(kit.ink.length>5&&kit.ink.every(s=>s[0]===0&&s[1]===(key==='pen'?1:2)),key+' surface path');
  }
  stroke('pen');
  // Retreat just enough to lose contact, shift laterally, then return to the paper.
  for(let i=1;i<=24;i++)step({z:.429-i*.004});
  const gapStart=kit.ink.length;
  for(let i=1;i<=15;i++)step({x:-.24+.004*i});
  check(gapStart===kit.ink.length && a.grip,'Off-surface motion leaves no ink');
  for(let i=1;i<=24;i++)step({z:.333+i*.004});
  const next=kit.ink[gapStart];
  check(next && next[2]===next[4] && next[3]===next[5],'Lifted pen leaves an unconnected gap');
  const snapshot=JSON.parse(JSON.stringify(phys.snapshot()));
  check(kit.inspect()==='blue ink'&&kit.ink.at(-1)[5]-kit.ink[0][5]>75,'Blue free stroke');
  check(!('ink' in phys.snapshot(false)),'No ink in motion updates');
  step({fingers:open},90);
  check(!a.grip&&kit.pen.pos.y<.90&&Math.abs(phys.snapshot(false).bodies.find(s=>s.key==='pen').v[1])<.03,'Release and gravity');
  phys.reset();
  check(kit.inspect()==='blank'&&!kit.ink.length,'Environment reset');
  phys.restore(snapshot);
  check(kit.inspect()==='blue ink'&&kit.ink.length===snapshot.ink.length&&kit.inkVersion===snapshot.inkVersion,'Ink replay');
  check(kit.pen.pos.distanceTo(new T.Vector3(...snapshot.bodies.find(b=>b.key==='pen').p))<1e-6,'Tool replay');
  stroke('eraser');
  // Seed ink below the physically measured eraser path and verify real canvas pixels.
  const wipe=kit.ink.map(row=>row.slice());
  const seed=wipe.map(row=>[0,1,...row.slice(2,6),3]);
  kit.load(seed);check(kit.inspect()==='blue ink','Ink fixture');
  kit.load([...seed,...wipe]);check(kit.inspect()==='blank','Eraser clears pixels');
  const untouched=seed.map(r=>r.map((n,i)=>i===2||i===4?n-200:n));
  kit.load([...seed,...untouched,...wipe]);
  const canvas=kit.board.group.children.find(m=>m.geometry.type==='PlaneGeometry').material.map.image;
  const survivor=canvas.getContext('2d').getImageData(untouched[2][4],untouched[2][5],1,1).data;
  check(survivor[2]>survivor[1] && survivor[0]<60,'Neighbouring blue pixels survive erasure');
  check(kit.inspect()==='blue ink','Antialiased blue edges keep their colour after erasing');
  take('spray');
  step({fingers:close},25);
  check(kit.ink.some(s=>s[1]===3)&&touching(a,'right index','trigger'),'Trigger pressure');
  step({fingers:[1,0,1,1,1]},22);
  const total=kit.ink.length;
  step({y:1.3},20);
  check(a.grip&&kit.ink.length===total,'Selective index release stops spray');

  const closeRadius=kit.ink.find(s=>s[1]===3)[6];
  for(let i=1;i<=58;i++){person.position.x-=.012;step();}
  check(a.grip && total===kit.ink.length,'Carrying without pressure leaves no spray');
  step({fingers:close},25);
  check(kit.ink.length>total && kit.ink.at(-1)[6]>closeRadius*1.7,'Distant spray has a wider footprint');
  phys.reset();
  person.rotation.y=0;person.position.set(0,.016,1.49);
  step({x:-.24,y:1.078,z:.48,pitch:0,fingers:open});
  step({fingers:close},24);
  for(let i=1;i<=35;i++)step({y:1.078+i*.005});
  check(a.grip&&fruit.apple.pos.y>1.24,'Apple lift');
  check(phys.state(a).right.fingers.some(v=>v<.95),'Resistance limits closure');
  step({fingers:open},45);
  check(!a.grip&&fruit.apple.pos.y<1.11,'Apple drop');

  check(!b.grip && !phys.state(b).contacts.some(c=>c.material==='fruit skin'),'An uncaught release does not transfer to the other person');
  phys.reset();
  person.position.set(-1.1,.016,-.92);
  const beforeMiss=kit.ball.pos.clone();
  foot.position.z=.135;step({},25);foot.position.z=0;
  check(!touching(a,'right foot','rubber')&&kit.ball.pos.distanceTo(beforeMiss)<.04,'Missed kick leaves the ball at rest');
  phys.reset();
  person.position.set(-1.63,.016,-.92);
  step({},3);
  foot.position.z=.135;
  step();
  check(touching(a,'right foot','rubber'),'Foot senses ball');
  step({},15);
  check(kit.ball.pos.z>-.25,'Kick impulse');

  phys.reset();
  person.position.set(0,.016,0);
  partner.position.set(-.29,.016,.63);
  step({x:-.24,y:1.225,z:.38,pitch:0},10);
  check(phys.state(a).contacts.some(c=>c.material==='cloth')&&touching(b,'chest','skin'),'Reciprocal skin and cloth touch');
  partner.position.x=3;


  // Pick up a real pen on the tray, move across the room without reparenting
  // the tool, crouch, then draw along the curved shell with the same hand.
  take('pen',-.249);
  const root=new T.Group();scene.add(root);root.add(person);
  root.position.copy(person.position);root.rotation.copy(person.rotation);
  person.position.set(0,0,0);person.rotation.y=0;
  for(let i=1;i<=80;i++){root.position.x=5.74-i*.01;step()}
  for(let i=1;i<=180;i++){root.rotation.y=Math.PI/2-i*Math.PI/180;step()}
  for(let i=1;i<=590;i++){root.position.x=4.94-i*.017;step()}
  for(let i=1;i<=105;i++){
    const f=i/105,lean=.55*f,hip=-1.32*f,knee=2.48*f;
    const h=Math.max(.16,.114+.415*Math.cos(hip)+.376*Math.cos(hip+knee));
    person.rotation.x=lean;
    person.position.set(0,h-.905*Math.cos(lean),-.905*Math.sin(lean));
    step({pitch:Math.PI/2-(Math.PI/2-.98)*f,y:1.405-.113*f,z:.221+.35*f});
  }
  check(a.grip&&!kit.ink.length,'Continuous carry and crouch');
  for(let i=1;i<=95&&!kit.ink.length;i++){root.position.x-=.005;step()}
  for(let i=1;i<=30;i++)step({x:-.249+i*.004,z:.571+i*.001});
  check(a.grip&&kit.ink.length>8&&touching(a,'right tool tip','plaster'),'Held pen reaches curved wall');
  check(kit.ink.some(s=>s[0]===1&&s[1]===1)&&inner.map,'Curved wall nib strike');
  const row=kit.ink.at(-1);
  const pixel=inner.map.image.getContext('2d').getImageData(row[4],row[5],1,1).data;
  check(pixel[0]<180&&pixel[2]>pixel[0],'Wall texture pixels');
  return passed;
}



