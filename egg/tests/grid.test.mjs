import test from 'node:test'
import assert from 'node:assert/strict'
import {freshGrid,place,dig,press,cell,put,view,canPlace,floorAt,noRoom,B,kinds,powered,key,index} from '../web/grid.js'
import {powerStep,rotor} from '../web/power.js'
const X=-30,Z=-60
const world=()=>({time:0,world:[],people:{},items:{},minds:{},sky:{hour:12},grid:freshGrid()})
const run=(s,t)=>{for(let i=0;i<Math.round(t*60);i++){s.time+=1/60;powerStep(s,1/60)}}
const set=(s,list)=>{for(const [x,y,z,kind,dir,data] of list){const why=place(s,X+x,y,Z+z,kind,dir,data);assert.equal(why,'',kind+' '+why)}}
const on=(s,x,y,z)=>!!cell(s,X+x,y,Z+z)?.[2]
const push=(s,x,y,z)=>press(s,X+x,y,Z+z)

test('A lever lights a lamp through a wire, and distance matters',()=>{
  const s=world();set(s,[[0,0,0,'lever'],...Array.from({length:17},(_,i)=>[i+1,0,0,'wire'])])
  set(s,[[5,0,1,'lamp'],[17,0,1,'lamp']]);run(s,.3);assert.equal(on(s,5,0,1),false)
  push(s,0,0,0);run(s,.4);assert.equal(on(s,5,0,1),true);assert.equal(on(s,17,0,1),false,'15 cells is the limit')
  push(s,0,0,0);run(s,.4);assert.equal(on(s,5,0,1),false)
})
test('A repeater refreshes the signal and works one way',()=>{
  const s=world();set(s,[[0,0,0,'lever'],...Array.from({length:12},(_,i)=>[i+1,0,0,'wire']),[13,0,0,'repeater',1,2],...Array.from({length:12},(_,i)=>[i+14,0,0,'wire']),[26,0,0,'lamp']])
  push(s,0,0,0);run(s,1);assert.equal(on(s,26,0,0),true)
  const t=world();set(t,[[0,0,0,'lamp'],[1,0,0,'repeater',1],[2,0,0,'lever']]);push(t,2,0,0);run(t,1);assert.equal(on(t,0,0,0),false)
})
test('A torch is a NOT gate',()=>{
  const s=world();set(s,[[0,0,0,'lever'],[1,0,0,'stone'],[1,1,0,'torch']]);put(s,X+2,1,Z,['lamp',0,0,0])
  run(s,.4);assert.equal(on(s,2,1,0),true);push(s,0,0,0);run(s,.5);assert.equal(on(s,2,1,0),false)
})
test('An AND gate needs both levers',()=>{
  const s=world();set(s,[[0,0,-1,'lever'],[0,0,1,'lever'],[0,0,0,'and',1],[1,0,0,'lamp']])
  push(s,0,0,-1);run(s,.5);assert.equal(on(s,1,0,0),false);push(s,0,0,1);run(s,.5);assert.equal(on(s,1,0,0),true)
})
test('A torch loop keeps blinking without a crash',()=>{
  const s=world();set(s,[[0,0,0,'stone'],[1,0,0,'stone'],[0,1,0,'torch'],[1,1,0,'wire'],[2,0,0,'wire'],[2,0,1,'wire'],[1,0,1,'wire'],[0,0,1,'wire']])
  let changes=0,last=on(s,0,1,0);for(let i=0;i<30;i++){run(s,.1);if(on(s,0,1,0)!==last){changes++;last=on(s,0,1,0)}}
  assert.ok(changes>4)
})
test('A piston pushes blocks and a sticky piston pulls back',()=>{
  const s=world();set(s,[[0,0,0,'lever'],[1,0,0,'sticky',1],[2,0,0,'red'],[3,0,0,'blue']])
  push(s,0,0,0);run(s,.4);assert.equal(cell(s,X+2,0,Z)[0],'head');assert.equal(cell(s,X+3,0,Z)[0],'red');assert.equal(cell(s,X+4,0,Z)[0],'blue')
  push(s,0,0,0);run(s,.4);assert.equal(cell(s,X+2,0,Z)[0],'red');assert.equal(cell(s,X+3,0,Z),undefined)
})
test('More than twelve blocks are too heavy for a piston',()=>{
  const s=world();set(s,[[0,0,0,'lever'],[1,0,0,'piston',1],...Array.from({length:13},(_,i)=>[2+i,0,0,'stone'])]);push(s,0,0,0);run(s,.4);assert.equal(cell(s,X+2,0,Z)[0],'stone')
})
test('A motor turns what is attached to its front and comes to rest again',()=>{
  const s=world();set(s,[[0,0,0,'stone'],[0,1,0,'stone'],[0,2,0,'motor',2],[1,2,0,'lever'],[0,2,1,'wood'],[1,2,1,'red'],[-1,2,1,'red'],[0,3,1,'red']])
  assert.equal(rotor(s,key(X,2,Z),2).length,4);push(s,1,2,0);run(s,1);const r=s.grid.spin[key(X,2,Z)];assert.ok(r.angle>2);assert.equal(cell(s,X+1,2,Z+1)[4],1)
  push(s,1,2,0);run(s,3);assert.deepEqual(s.grid.spin,{});assert.equal(cell(s,X+1,2,Z+1)[4],undefined)
})
test('A button lets go after a second, a plate feels a person and a door opens',()=>{
  const s=world();set(s,[[0,0,0,'button'],[1,0,0,'lamp'],[4,0,0,'plate'],[5,0,0,'door'],[5,1,0,'door']])
  push(s,0,0,0);run(s,.5);assert.equal(on(s,1,0,0),true);run(s,1);assert.equal(on(s,1,0,0),false)
  assert.equal(noRoom(s,(X+5.5)*B,(Z+.5)*B,0),true)
  s.people.Leo={x:(X+4.5)*B,y:0,z:(Z+.5)*B,yaw:0};run(s,.4);assert.equal(on(s,5,1,0),true);assert.equal(noRoom(s,(X+5.5)*B,(Z+.5)*B,0),false)
})
test('An observer notices a change, a clock ticks, a launcher shoots and a rocket flies',()=>{
  const s=world();set(s,[[0,0,0,'observer',3],[1,0,0,'lamp']]);run(s,.5);let lit=0
  set(s,[[-1,0,0,'red']]);for(let i=0;i<8;i++){run(s,.05);lit+=on(s,1,0,0)?1:0}assert.ok(lit>0);run(s,.6);assert.equal(on(s,1,0,0),false)
  const t=world();set(t,[[0,0,0,'clock',0,3],[1,0,0,'launcher',1],[0,0,1,'rocket']]);run(t,2);assert.ok(t.grid.darts.some(d=>d.kind==='foam'));assert.ok(!cell(t,X,0,Z+1))
})
test('Sand falls, support breaks, floating blocks are refused and saplings grow',()=>{
  const s=world();set(s,[[0,0,0,'stone'],[0,1,0,'sand']]);dig(s,X,0,Z);run(s,.4);assert.equal(cell(s,X,0,Z)[0],'sand')
  assert.match(canPlace(s,X+5,3,Z,'red'),/float/);assert.match(canPlace(s,0,0,0,'red'),/Egg/);assert.match(canPlace(s,X,0,Z,'red'),/already/)
  set(s,[[8,0,0,'sapling']]);s.time+=400;run(s,3);assert.equal(cell(s,X+8,0,Z)[0],'wood')
})
test('People step onto one block, not two, and stand on top',()=>{
  const s=world();set(s,[[0,0,0,'stone'],[1,0,0,'stone'],[1,1,0,'stone']])
  const x=(X+.5)*B,z=(Z+.5)*B
  assert.equal(floorAt(s,x,z,0),.5);assert.equal(noRoom(s,x-.02,z,0),false);assert.equal(noRoom(s,x+B,z,0),true);assert.equal(noRoom(s,x+B,z,.5),false)
})
test('Every part can be placed, seen in the text map and dug again',()=>{
  const s=world();powered.forEach((k,i)=>{assert.equal(place(s,X+i*2,0,Z,k,1,3),'',k)});run(s,1)
  assert.match(view(s,X,Z,60,3,3),/=wire/);powered.forEach((k,i)=>dig(s,X+i*2,0,Z));run(s,3);assert.ok(index(s).parts.size<=1)
})
