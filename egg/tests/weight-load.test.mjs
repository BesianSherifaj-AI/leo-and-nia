import {test} from 'node:test'
import assert from 'node:assert/strict'
import {applyImpulse,createWorld,enqueue,halt,snapPose,tick,upgrade} from '../web/engine.js'
import {carryLimitKg,carryLoadKg,carriedLoads,gravity,impactEnergyJ,massFor,massKg,throwFlight,sharedLiftMembers,teamHandLiftFacts} from '../web/weight.js'
import {feelText,stepTouch} from '../web/touch.js'
import {edgeLoad} from '../web/motion/carry.js'
import {partSpec} from '../web/circuits.js'
import {addForm} from '../web/forms.js'
import {reserved,solidAt} from '../web/grid.js'
import {solids,stations} from '../web/places.js'

const dt=1/60
const advance=(s,seconds)=>{for(let i=0;i<Math.ceil(seconds/dt);i++)tick(s,dt)}

test('the loose pose, material geometry and machine records describe the same mass',()=>{
  const s=createWorld(),p=s.people.Leo
  s.items.t900={x:4,y:1,z:0}
  s.things.push({id:'t900',material:'wood',size:[.1,.2,.3]})
  assert.ok(Math.abs(massFor(s,'t900')-3.9)<1e-12)
  const box={kind:'frame',id:'frame',size:[.1,.2,.3],params:{kg:5}}
  s.items.t901={x:4,y:1,z:0}
  s.things.push({id:'t901',v:2,parts:[box],links:[],done:1})
  assert.equal(massFor(s,'t901'),partSpec(box).kg)
  box.params.kg=6;s.thingRev++
  assert.equal(massFor(s,'t901'),6)
  box.params.kg=5;s.thingRev++
  s.items.t900.massKg=NaN;s.items.t900.mass=3
  assert.equal(massFor(s,'t900'),3)
  assert.equal(massKg('prop',{massKg:0,mass:2.5}),2.5)
  p.held='t900';p.heldLeft='t901';p.brace='left';p.belt='apple'
  assert.deepEqual(carriedLoads(s,'Leo'),{right:3,left:5,total:8})
  assert.equal(carryLoadKg(s,'Leo'),8.18)
  const downward=throwFlight(3,2,-1.75)
  assert.ok(Math.abs(2-1.75*downward.seconds-.5*gravity*downward.seconds**2)<1e-12)
})

test('a real heavier object moves the centre of mass and publishes contact force and strain',()=>{
  const s=createWorld(true),p=s.people.Leo
  stepTouch(s,dt)
  const before={...p.sense.body.com}
  s.items.t900={x:p.x+1,y:1,z:p.z,mass:10}
  p.held='t900';p.hand={...s.items.t900}
  stepTouch(s,dt)
  const b=p.sense.body
  assert.ok(b.com.x-before.x>.1)
  assert.equal(b.contacts.find(c=>c.other==='t900').forceN,98.1)
  assert.equal(b.strain['right arm'],1)
  assert.match(feelText(s,'Leo'),/98\.1 N/)
  assert.match(feelText(s,'Leo'),/Balance margin -?\d+\.\d cm/)
  assert.match(feelText(s,'Leo'),/right arm strain 100%/)
  const total=b.contacts.filter(c=>c.part.endsWith(' foot')).reduce((sum,c)=>sum+c.forceN,0)
  assert.ok(Math.abs(total-80*gravity)<.1)
})

test('fall energy agrees with landing speed and a restored fall waits for a chosen rise',()=>{
  const s=createWorld(true),p=s.people.Leo
  s.items.t900={x:p.x,y:1,z:p.z,mass:5}
  p.held='t900'
  applyImpulse(s,'Leo',{x:260,z:0});tick(s,dt)
  assert.equal(p.fall.phase,'falling')
  assert.equal(p.fall.energyJ,75*gravity*.62)
  const saved=upgrade(structuredClone(s)),q=saved.people.Leo
  advance(s,2);advance(saved,2)
  assert.equal(p.fall.phase,'down')
  assert.deepEqual(q.fall,p.fall)
  assert.ok(Math.abs(impactEnergyJ(75,p.fall.speed)-p.fall.energyJ)<1e-9)
  advance(saved,4)
  assert.equal(q.fall.phase,'down')
  enqueue(saved,'Leo',[{op:'stand'}]);advance(saved,2)
  assert.equal(q.fall,undefined)
})

test('an overload reports edge forces only after the palms have made contact',()=>{
  const s=createWorld(),p=s.people.Leo,b=s.items.cube
  b.mass=90
  Object.assign(p,{x:b.x+.56,y:0,z:b.z,yaw:-Math.PI/2})
  snapPose(s,'Leo')
  const a=p.action={op:'take',target:'cube',both:true},facts={loadKg:90,limitKg:38,text:'52 kg above capacity.'}
  assert.equal(edgeLoad(s,'Leo',p,a,b,facts),false)
  assert.equal(a.liftLoad,undefined)
  edgeLoad(s,'Leo',p,a,b,facts)
  s.time+=.17;edgeLoad(s,'Leo',p,a,b,facts)
  stepTouch(s,dt)
  assert.equal(p.sense.body.contacts.filter(c=>c.other==='cube').length,2)
  assert.equal(p.sense.body.contacts.find(c=>c.other==='cube').forceN,186.4)
  assert.equal(p.held,null)
  s.time+=.17
  assert.match(edgeLoad(s,'Leo',p,a,b,facts),/372\.78 N, 441\.45 N/)
})

test('a side pull rotates a heavy cube around its grounded edge and settles even after cancellation',()=>{
  for(const interrupt of [false,true]){
    let s=createWorld(),p=s.people.Leo,b=s.items.cube
    s.people.Nia.away=s.people.You.away=true
    Object.assign(p,{x:.56,y:0,z:0,yaw:-Math.PI/2})
    Object.assign(b,{x:0,y:.26,z:0,mass:50,vx:0,vy:0,vz:0})
    snapPose(s,'Leo')
    enqueue(s,'Leo',[{op:'take',target:'cube'}])
    let peak=0,stopped=false
    for(let i=0;i<150;i++){
      tick(s,dt)
      assert.equal(p.held,null)
      if(!b.edgeTilt)continue
      const t=b.edgeTilt.angle,c=Math.cos(t),u=Math.sin(t)
      assert.ok(Math.abs(b.x-.26*c+.26*u+.26)<1e-6)
      assert.ok(Math.abs(b.y-.26*c-.26*u)<1e-6)
      peak=Math.max(peak,.52*u)
      if(interrupt&&!stopped&&peak>.01){
        s=upgrade(JSON.parse(JSON.stringify(s)));p=s.people.Leo;b=s.items.cube
        halt(s,'Leo');stopped=true
      }
    }
    assert.ok(peak>(interrupt?.01:.03))
    assert.equal(b.edgeTilt,undefined)
    assert.ok(Math.hypot(b.x,b.y-.26,b.z)<1e-6)
    if(!interrupt)assert.match(s.minds.Leo.result.result,/Near edge lifted [\d.]+ cm/)
  }
})

test('live overloaded take, catch, transfer and retrieval leave possession unchanged',()=>{
  const make=op=>{
    const s=createWorld(),p=s.people.Nia,q=s.people.Leo
    Object.assign(p,{x:.56,y:0,z:0,yaw:-Math.PI/2})
    Object.assign(q,{x:-.56,y:0,z:0,yaw:Math.PI/2})
    Object.assign(s.items.cube,{x:0,y:.26,z:0,mass:65,vx:0,vy:0,vz:0})
    s.items.ball.mass=18
    snapPose(s,'Nia');snapPose(s,'Leo')
    if(op==='accept'){
      p.x=.43;q.x=-.43
      q.held='ball';q.offer='Nia';q.hand={x:0,y:1.23,z:0}
      Object.assign(s.items.ball,q.hand)
    }
    if(op==='retrieve')p.belt='ball'
    const target={take:'cube',catch:'ball',accept:'Leo',retrieve:'belt'}[op]
    enqueue(s,'Nia',[{op,target}]);advance(s,op==='take'?3:.1)
    assert.equal(p.held,null)
    assert.equal(s.minds.Nia.result.ok,false)
    assert.match(s.minds.Nia.result.result,op==='take'?/by 38 kg.*Side load/:/by 4\.5 kg/)
    if(op==='accept')assert.equal(q.held,'ball')
    if(op==='retrieve')assert.equal(p.belt,'ball')
    if(op==='take')assert.ok(Math.abs(s.items.cube.y-.26)<1e-8)
  }
  for(const op of ['take','catch','accept','retrieve'])make(op)
})

test('a heavy print is completed and supported without entering the hand',()=>{
  const s=createWorld(),p=s.people.Leo,spot=stations.fabricator[0],printer=solids.fabricator
  s.people.Nia.away=s.people.You.away=true
  Object.assign(p,spot);snapPose(s,'Leo')
  const thing={v:2,name:'Weighted print',size:'hand',links:[],
    parts:[{id:'frame',kind:'frame',size:[.1,.1,.1],at:[0,0,0],tilt:[0,0,0],params:{kg:25}}]}
  enqueue(s,'Leo',[{op:'make',thing}]);advance(s,6)
  const print=s.things.find(t=>t.name===thing.name),pose=s.items[print.id]
  assert.equal(print.done,1)
  assert.equal(p.held,null)
  assert.equal(massFor(s,print.id),25)
  assert.ok(Math.abs(pose.x-printer.x)<.001&&Math.abs(pose.y-printer.top-.12)<.001)
  assert.match(s.minds.Leo.result.result,/remains on the printer.*by 6 kg/)
})

test('a 22 kg load travels up 2 m of steps and costs 0.4 energy points per second',()=>{
  const s=createWorld(),p=s.people.Leo,x=-19,z=4
  s.people.You.away=true
  const tools={solid:(x,y,z)=>solidAt(s,x,y,z),closed:(x,z)=>reserved(s,Math.floor(x/.5),Math.floor(z/.5))}
  for(const shape of [{shape:'stairs',x,y:1,z,w:2,h:2,d:4},{shape:'box',x,y:1,z:z-3,w:2,h:2,d:2}])
    assert.equal(typeof addForm(s,shape,tools),'object')
  Object.assign(p,{x,y:0,z:z+3,yaw:0,held:'block81',heldLeft:'block82'})
  s.items.block81={x,y:1,z,mass:11};s.items.block82={x,y:1,z,mass:11}
  snapPose(s,'Leo')
  const energy=s.minds.Leo.mood.energy,start=s.time
  enqueue(s,'Leo',[{op:'go',to:{x,z:z-3}}])
  for(let i=0;i<20/dt&&(!i||p.action||p.queue.length);i++){
    tick(s,dt)
    assert.equal(carryLoadKg(s,'Leo'),22)
    assert.ok(!p.fall)
    assert.deepEqual([s.items.block81.x,s.items.block81.y,s.items.block81.z],[p.hand.x,p.hand.y,p.hand.z])
  }
  assert.ok(p.y>1.9,JSON.stringify(s.minds.Leo.result))
  // Recovery adds 0.25 per simulated second, carrying spends 0.4.
  assert.ok(Math.abs(s.minds.Leo.mood.energy-energy+(s.time-start)*.15)<1e-8)
})

function teamWorld(reverse){
  const s=createWorld(),b=s.items.cube
  Object.assign(b,{x:0,y:.26,z:0,mass:50,vx:0,vy:0,vz:0})
  if(reverse)s.people=Object.fromEntries(Object.entries(s.people).reverse())
  for(const [n,sign] of [['Leo',1],['Nia',-1]]){
    Object.assign(s.people[n],{x:sign*.56,y:0,z:0,yaw:-sign*Math.PI/2})
    snapPose(s,n)
  }
  return s
}

test('two pairs can acquire different shared loads in the same tick',()=>{
  const s=teamWorld(false)
  s.people.You.away=true
  s.items.crate88={x:0,y:.14,z:2,kg:25,half:[.16,.14,.10]}
  for(const [name,source,side] of [['Pat','Leo',1],['Sam','Nia',-1]]){
    s.people[name]={...structuredClone(s.people[source]),x:side*.5,z:2+side*.13}
    s.minds[name]=structuredClone(s.minds[source])
    s.cast[name]=structuredClone(s.cast[source])
    s.skills[name]={}
    snapPose(s,name)
  }
  for(const [id,a,b] of [['cube','Leo','Nia'],['crate88','Pat','Sam']]){
    enqueue(s,a,[{op:'take',target:id,partner:b}])
    enqueue(s,b,[{op:'take',target:id,partner:a}])
  }
  advance(s,3)
  assert.deepEqual(s.items.cube.carriers,['Leo','Nia'])
  assert.deepEqual(s.items.crate88.carriers,['Pat','Sam'],JSON.stringify(['Pat','Sam'].map(n=>s.minds[n].result||s.people[n].action)))
})

test('two explicit attempts add limits, carry their share, and either can release the cube',()=>{
  for(const reverse of [false,true]){
    const s=teamWorld(reverse),p=s.people.Leo,q=s.people.Nia,b=s.items.cube
    const leo={op:'take',target:'cube',partner:'Nia'},nia={op:'take',target:'cube',partner:'Leo'}
    enqueue(s,'Leo',[leo]);advance(s,.3)
    assert.equal(q.action,null)
    assert.equal(p.held,null)
    enqueue(s,'Nia',[nia]);advance(s,3)
    assert.ok(s.minds.Leo.result?.ok,s.minds.Leo.result?.result||JSON.stringify(p.action))
    assert.ok(s.minds.Nia.result?.ok,s.minds.Nia.result?.result||JSON.stringify(q.action))
    assert.equal(p.held,'cube');assert.equal(q.held,'cube')
    assert.ok(Math.abs(carryLoadKg(s,'Leo')-50*carryLimitKg(s,'Leo')/65)<1e-9)
    assert.ok(Math.abs(carryLoadKg(s,'Leo')+carryLoadKg(s,'Nia')-50)<1e-9)
    assert.ok(b.y>.9)
    enqueue(s,'Nia',[{op:'drop'}]);advance(s,2)
    assert.equal(p.held,null);assert.equal(q.held,null)
    assert.equal(b.carriers,undefined)
    assert.ok(Math.abs(b.y-.26)<.004)
  }
})

test('both participants receive their combined overload without either acquiring the cube',()=>{
  const s=teamWorld(false),b=s.items.cube
  b.mass=65.5
  enqueue(s,'Leo',[{op:'take',target:'cube',partner:'Nia'}])
  enqueue(s,'Nia',[{op:'take',target:'cube',partner:'Leo'}])
  advance(s,.15)
  for(const n of ['Leo','Nia']){
    assert.equal(s.people[n].held,null)
    assert.equal(s.minds[n].result.ok,false)
    assert.match(s.minds[n].result.result,/65 kg combined limit by 0\.5 kg/)
  }
  assert.equal(b.carriers,undefined)
})

test('overlapping ordinary takes use a shared load and either resident can cancel before contact',()=>{
  for(const stop of [false,true]){
    const s=teamWorld(false),p=s.people.Leo,q=s.people.Nia,b=s.items.cube
    const take={op:'take',target:'cube'}
    enqueue(s,'Leo',[take])
    advance(s,.2)
    assert.equal(q.action,null)
    assert.equal(p.action.partner,undefined)
    enqueue(s,'Nia',[take])
    advance(s,.2)
    assert.equal(p.action.partner,'Nia')
    assert.equal(q.action.partner,'Leo')
    if(stop){
      halt(s,'Nia')
      const at={x:q.x,y:q.y,z:q.z}
      advance(s,2)
      assert.deepEqual({x:q.x,y:q.y,z:q.z},at)
      assert.equal(p.held,null)
      assert.equal(q.held,null)
      assert.equal(q.action,null)
      assert.equal(b.carriers,undefined)
      assert.match(s.minds.Leo.result.result,/Shared lift with Nia ended/)
    }else{
      advance(s,3)
      assert.equal(p.held,'cube')
      assert.equal(q.held,'cube')
      assert.match(feelText(s,'Leo'),/Shared with Nia/)
    }
  }
})

test('a non-cubic imported load uses opposite grips, survives reload and refuses excess on both sides',()=>{
  for(const kg of [30,32.75]){
    const s=createWorld(),id='crate88',b=s.items[id]={x:0,y:.14,z:2,kg,half:[.16,.14,.10]}
    s.people.You.away=true
    const names=['Leo','Nia']
    for(const [i,n] of names.entries()){
      const sign=i?1:-1
      Object.assign(s.people[n],{x:sign*.5,z:2+sign*.13,yaw:-sign*Math.PI/2})
      snapPose(s,n)
      enqueue(s,n,[{op:'take',target:id,partner:names[1-i]}])
    }
    assert.equal(massKg(id,b),kg)
    assert.equal(massFor(s,id),kg)
    assert.equal(teamHandLiftFacts(s,names,id).missingKg,Math.max(0,kg-32.5))
    advance(s,3)
    if(kg>32.5){
      for(const n of names)assert.match(s.minds[n].result.result,/32.5 kg combined one-hand limit by 0.25 kg/)
      assert.equal(b.y,.14)
      assert.deepEqual(sharedLiftMembers(s,id),[])
      continue
    }
    for(const n of names)assert.equal(s.people[n].held,id,s.minds[n].result?.result)
    assert.deepEqual(sharedLiftMembers(s,id),names)
    const restored=upgrade(structuredClone(s))
    advance(restored,.2)
    assert.equal(carryLoadKg(restored,'Leo')+carryLoadKg(restored,'Nia'),kg)
    assert.ok(restored.items[id].y>.95)
    halt(restored,'Leo')
    for(const n of names)assert.equal(restored.people[n].held,null)
    advance(restored,2)
    assert.ok(Math.abs(restored.items[id].y-.14)<.001)
  }
})
