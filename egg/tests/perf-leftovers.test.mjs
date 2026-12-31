// Work that is skipped or shared may never change what comes out.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {interrupts} from '../web/attention.js'
import {index,put,touch} from '../web/grid.js'
import {initPhysics,stepPhysics} from '../web/physics.js'
import {publicView} from '../web/public-view.js'
import {serializeSnapshot,worldSnapshot} from '../web/snapshot.js'

test('a resting resident skips the list only when nothing is as new as the rest',()=>{
  const s=createWorld(),m=s.minds.Leo,b=s.people.Leo.sense??={};s.time=100
  m.heard=[{at:90,what:'a knock',from:{x:1,y:1,z:2}}];m.news=[{at:95,text:'It rains.'}];b.felt=[{at:97,text:'A tap.'}]
  const fired=(rows,since)=>rows.find(q=>q.at>=since)
  for(const since of [80,90,92,95,96,97,98,110,undefined])
    assert.deepEqual(fired(interrupts(s,'Leo',since),since),fired(interrupts(s,'Leo'),since),'since '+since)
  assert.equal(interrupts(s,'Leo',95).length,2,'both rows come along when one is new')
  assert.deepEqual(interrupts(s,'Leo',98),[])
})

test('a remembered event name follows every change of its row',()=>{
  const s=createWorld(),m=s.minds.Leo;s.time=100
  const row={at:99,what:'a knock',from:{x:1,y:1,z:2}};m.heard=[row]
  const id=()=>interrupts(s,'Leo')[0].id,seen=new Set([id()])
  assert.ok(seen.has(id()))
  for(const change of [{at:99.5},{what:'a bell'},{from:{x:1,y:1,z:3}},{from:null},{from:0},{from:false},{from:''}]){
    Object.assign(row,change);const now=id()
    assert.ok(!seen.has(now),JSON.stringify(change));seen.add(now)
    m.heard=[{...row}];assert.equal(id(),now,'a fresh copy has the same name');m.heard=[row]
  }
})

test('without a window a changed block is looked at once, and a packet hides none from physics',async()=>{
  const s=createWorld(),ph=await initPhysics(s),step=()=>stepPhysics(s,1/60),has=k=>!!ph.get('#cell'+k)
  step()
  for(let i=0;i<200;i++)put(s,30+i%50,i/50|0,0,['stone',0])
  step();assert.ok(has('30,0,0')&&has('79,3,0'))
  assert.equal(index(s).changed.size,200,'the windows still get every change')
  let reads=0
  const cells=s.grid.cells,k='30,0,0',c=cells[k]
  Object.defineProperty(cells,k,{configurable:true,enumerable:true,get(){reads++;return c}})
  for(let i=0;i<50;i++)step()
  assert.equal(reads,0,'an old change was read '+reads+' times')
  touch(s,k);step();assert.ok(reads>0)
  Object.defineProperty(cells,k,{configurable:true,enumerable:true,writable:true,value:c})
  // The packet empties the shared list before the next physics step.
  put(s,30,0,0,null);put(s,31,0,5,['stone',0]);index(s).changed.clear();step()
  assert.ok(!has('30,0,0')&&has('31,0,5'))
  s.grid.cells={'40,0,4':['stone',0]};step()
  assert.ok(has('40,0,4')&&!has('31,0,5'))
  ph.dispose()
})

test('the text of a public packet is the same, letter by letter',()=>{
  const s=createWorld(),odd=[1/3,-1e-9,-0,NaN,Infinity,1e305,12345.67891,'0.123456',null,undefined,true,[1/7,[2/7]],{x:1/9,y:NaN}]
  const same=(kind,packet)=>{
    const old=publicView(kind,packet),before=serializeSnapshot(old)
    assert.equal(JSON.stringify(publicView(kind,packet,true)),before)
    assert.deepEqual(publicView(kind,packet),old,'the plain view stays exact')
  }
  same('A',{full:true,snap:worldSnapshot(s,{gearFor:t=>t})})
  for(const v of odd){
    const p=s.people.Leo
    same('A',{full:v,blocks:[['1,2,3',[v,v]],v],forms:[{x:v,rot:v}],snap:{time:v,people:{Leo:{...p,x:v,joints:{a:v},hand:{x:v},motor:{left:{keyed:v,axis:{x:v,y:v}}},face:{breathDepth:v,v:{a:v}}}},
      items:{pen1:{x:v}},spin:{a:v},cheers:v,sky:{sun:{az:v}},gear:{a:{damage:v,smoke:{a:v}}},clothPanel:{pos:[v,v]},events:[{id:v,kind:'thanks',text:v}],voiceCut:{Leo:v}}})
    same('S',{host:{worldSpeed:v,seatPose:{op:'sit',at:v},hud:{n:v,near:[{x:v}]}}})
    same('H',{error:v,note:v});same('preferences',{crewWidth:v,graphics:{detail:v}});same('signal',{kind:'note',at:v})
  }
})
