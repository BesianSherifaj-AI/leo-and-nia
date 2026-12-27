import test from 'node:test'
import assert from 'node:assert/strict'
import {addForm,checkForm,inside,topAt,whyNot,frameOf,shapes} from '../web/forms.js'
import {floorAt,noRoom,solidAt,put,place,cell,reserved,press} from '../web/grid.js'
import {createWorld,tick,enqueue} from '../web/engine.js'
import {runProgram,describe} from '../web/chips.js'

const world=()=>{const s=createWorld();s.people.You.away=true;s.forms??=[];return s}
const tools=s=>({solid:(x,y,z)=>solidAt(s,x,y,z),closed:(x,z)=>reserved(s,Math.floor(x/.5),Math.floor(z/.5))})
const add=(s,f)=>{const r=addForm(s,f,tools(s));assert.equal(typeof r,'object',String(r));return r}
const X=-19,Z=4

test('every shape has its own outline',()=>{
  const f=s=>checkForm({shape:s,x:0,y:1,z:0,w:2,h:2,d:2}),at=(s,...p)=>inside(f(s),...p)
  assert.ok(at('box',.95,1.95,.95));assert.ok(!at('ball',.95,1.95,.95));assert.ok(at('ball',0,1.95,0))
  assert.ok(at('tube',0,1.9,.95));assert.ok(!at('tube',.9,1.9,.9));assert.ok(at('cone',0,1.9,0)&&!at('cone',.5,1.9,0))
  assert.ok(at('ramp',0,1.9,-.95)&&!at('ramp',0,1.9,.5));assert.ok(at('roof',0,1.9,.9)&&!at('roof',.8,1.9,0))
  assert.ok(!at('arch',0,.5,0)&&at('arch',.9,.5,0)&&at('arch',0,1.95,0));assert.ok(!at('ring',0,1,0)&&at('ring',.8,1,0));assert.ok(at('dome',0,1.9,0)&&!at('dome',.9,1.9,0))
  for(const s of Object.keys(shapes))assert.ok(f(s))
})
test('turning and tilting really turn the outline',()=>{
  const bar=checkForm({shape:'box',x:0,y:1,z:0,w:4,h:.2,d:.2})
  assert.ok(inside(bar,1.9,1,0)&&!inside(bar,0,1,1.9))
  bar.turn=90;assert.ok(!inside(bar,1.9,1,0)&&inside(bar,0,1,1.9))
  bar.turn=45;assert.ok(inside(bar,1.2,1,1.2)&&!inside(bar,1.2,1,-1.2),'a turn to the right')
  bar.turn=0;bar.roll=90;assert.ok(inside(bar,0,2.9,0));assert.ok(frameOf(bar).hi[1]>2.95)
})
test('people walk up stairs and ramps, through arches, and not through walls',()=>{
  const s=world(),p=s.people.Leo
  add(s,{shape:'stairs',x:X,y:1,z:Z,w:2,h:2,d:4});add(s,{shape:'box',x:X,y:1,z:Z-3,w:2,h:2,d:2})
  Object.assign(p,{x:X,z:Z+3,y:0,yaw:0});enqueue(s,'Leo',[{op:'go',to:{x:X,z:Z-3}}])
  for(let i=0;i<60*14&&(!i||p.action||p.queue.length);i++)tick(s,1/60)
  assert.ok(p.y>1.9,'stands on top: '+p.y+' '+JSON.stringify(s.minds.Leo.result))
  assert.ok(noRoom(s,X+1.05,Z-3,0),'the wall beside it is solid')
  const t=world();add(t,{shape:'arch',x:X,y:1.5,z:Z,w:3,h:3,d:.6})
  assert.ok(!noRoom(t,X,Z,0),'free under the arch');assert.ok(noRoom(t,X+1.25,Z,0),'closed at its leg')
  Object.assign(t.people.Leo,{x:X,z:Z+2,y:0,yaw:0});enqueue(t,'Leo',[{op:'walk',amount:4}]);for(let i=0;i<60*8;i++)tick(t,1/60)
  assert.ok(t.people.Leo.z<Z-1.5,'walked through')
})
test('a ball rolls down a ramp and lies still on the flat',()=>{
  const s=world();add(s,{shape:'ramp',x:X,y:.75,z:Z,w:3,h:1.5,d:4})
  Object.assign(s.items.football,{x:X,y:2.4,z:Z-1.2,vx:0,vy:0,vz:0});for(let i=0;i<60*6;i++)tick(s,1/60)
  assert.ok(s.items.football.z>Z+1.8,'it rolled south: '+s.items.football.z);assert.ok(s.items.football.y<.3)
  const f=world();add(f,{shape:'box',x:X,y:.5,z:Z,w:3,h:1,d:3});Object.assign(f.items.football,{x:X,y:1.6,z:Z,vx:0,vy:0,vz:0});for(let i=0;i<60*3;i++)tick(f,1/60)
  assert.ok(Math.abs(f.items.football.z-Z)<.05&&f.items.football.y>1)
})
test('nothing floats, and nothing stands on the pond, in the Egg or on somebody',()=>{
  const s=world(),t=tools(s),q=f=>whyNot(s,checkForm(f),t)
  assert.match(q({shape:'box',x:X,y:4,z:Z,w:1,h:1,d:1}),/float/);add(s,{shape:'tube',x:X,y:1.75,z:Z,w:.4,h:3.5,d:.4});assert.equal(q({shape:'box',x:X,y:4,z:Z,w:1,h:1,d:1}),'')
  assert.match(q({shape:'box',x:17,y:.5,z:8,w:1,h:1,d:1}),/pond/);assert.match(q({shape:'box',x:0,y:.5,z:0,w:1,h:1,d:1}),/Egg/)
  Object.assign(s.people.Leo,{x:X+3,z:Z,y:0});assert.match(q({shape:'box',x:X+3,y:.5,z:Z,w:1,h:1,d:1}),/Leo is standing/)
  assert.equal(place(s,Math.floor(X/.5),7,Math.floor(Z/.5),'lamp'),'','blocks may rest on shapes')
})
test('dials, comparers, counters and toggles count and compare',()=>{
  const s=world(),x=-40,z=8,run=(n=6)=>{for(let i=0;i<n*6+6;i++)tick(s,1/60)}
  const p=(dx,k,d=1,data=0)=>assert.equal(place(s,x+dx,0,z,k,d,data),'',k)
  p(0,'dial',0,9);p(1,'wire');p(2,'wire');p(3,'compare',1,7);p(4,'lamp');run()
  assert.equal(cell(s,x+2,0,z)[2],8);assert.equal(cell(s,x+4,0,z)[2],1,'8 is at least 7')
  put(s,x,0,z,['dial',0,5,0]);run();assert.equal(cell(s,x+4,0,z)[2],0,'4 is not')
  const y=z+4,q=(dx,k,d=1,data=0)=>assert.equal(place(s,x+dx,0,y,k,d,data),'',k)
  q(0,'button');q(1,'counter',1,3);q(2,'lamp');for(let i=0;i<3;i++){press(s,x,0,y);run(16)}
  assert.equal(cell(s,x+1,0,y)[5],3);assert.equal(cell(s,x+2,0,y)[2],1)
  const w=z+8,r=(dx,k,d=1,data=0)=>assert.equal(place(s,x+dx,0,w,k,d,data),'',k)
  r(0,'button');r(1,'toggle',1);r(2,'lamp');press(s,x,0,w);run(16);assert.equal(cell(s,x+2,0,w)[2],1,'stays on');press(s,x,0,w);run(16);assert.equal(cell(s,x+2,0,w)[2],0)
  const v=z+12;place(s,x,0,v,'dial',0,11);place(s,x+1,0,v,'display',2);run();assert.equal(cell(s,x+1,0,v)[2],11)
})

test('a design holds at its corners, and loose pieces are named before anything is built',()=>{
  const r=runProgram(createWorld(),'You','cylinder("stone",32,0,32,3,6,hollow=True)\ncylinder("stone",32,6,32,4,1,hollow=True)\nsphere("red",32,8,32,3)\nshape("ball",32.5,11,32.5,1,1,1)\nplace("gold",50,9,50)',{files:{}}),text=describe(r.design)
  assert.equal(r.error,'');assert.match(text,/1 piece hangs in the air/);assert.match(text,/gold at 50, 9, 50/)
  assert.doesNotMatch(describe(runProgram(createWorld(),'You','fill("wood",1,0,1,4,3,4)',{files:{}}).design),/ATTENTION/)
})
test('a wide roof rests on thin hollow walls, and one with a gap still floats',()=>{
  const s=world(),x0=-40,z0=60
  for(let y=0;y<5;y++)for(let x=0;x<10;x++)for(let z=0;z<8;z++)if(!x||x===9||!z||z===7)put(s,x0+x,y,z0+z,['stone',0,0])
  const roof={shape:'roof',x:(x0+5)*.5,z:(z0+4)*.5,h:2,w:7,d:5.5}
  assert.match(whyNot(s,checkForm({...roof,y:2.5+1+.3}),tools(s)),/float/)
  assert.equal(whyNot(s,checkForm({...roof,y:2.5+1}),tools(s)),'')
})
