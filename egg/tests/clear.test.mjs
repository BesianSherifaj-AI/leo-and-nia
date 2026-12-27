// What they are told must be true and must say how to go on. Cases from a live evening.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {resolve} from '../web/cues.js'
import {lines,sheet} from '../web/sheet.js'
import {untouched} from '../web/workshop.js'
import {runDevices,setControl} from '../web/circuits.js'
import {limits} from '../web/own.js'
import {darkness,scene as look} from '../web/agent.js'

const nod={at:'start',moves:[{part:'nod',amount:.5}],look:[],right:[{at:[.1,.2,.3]}],left:[],seconds:1}
function rig(answers){
  const s=createWorld(),calls=[];s.people.You.away=true;s.settings={auto:true}
  for(const m of Object.values(s.minds))m.initiative=true
  s.minds.Nia.initiative=false
  const brain=async(kind,c)=>{calls.push([kind,c]);const a=answers[kind];if(!a)throw Error('no answer for '+kind);return typeof a==='function'?a(c,calls.filter(r=>r[0]===kind).length):a}
  const life=createLife(s,{brain,ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak(){},random:()=>.5})
  return {s,life,calls,async run(seconds,until){for(let t=0;t<seconds;t+=.05){tick(s,.05);life.step();await null;if(until?.())return}}}
}

test('a full hand is named, the rest of the gesture goes on, and nothing is called missing',()=>{
  const s=createWorld();s.people.Leo.held='pen'
  const r=resolve(s,'Leo',[nod,nod])
  assert.deepEqual([r.busy,r.missed],[['right'],[]]);assert.equal(r.cues[0].right.length,0);assert.equal(r.cues[0].moves.length,1)
})
test('they read that the hand is fine and what it holds, once per line',async()=>{
  const {s,run}=rig({choose:(c,k)=>k===1?{do:'nothing',minutes:0,say:'Hello.',express:[nod,nod]}:{mode:'pass'}})
  s.people.Leo.held='pen';await run(6,()=>s.minds.Leo.story.some(r=>/hand is fine/.test(r)))
  const told=s.minds.Leo.story.filter(r=>/hand/.test(r))
  assert.equal(told.length,1,JSON.stringify(s.minds.Leo.story));assert.match(told[0],/right hand is fine, it holds the pen/)
  assert.doesNotMatch(s.minds.Leo.story.join(' '),/could not find/)
})
test('putting something down is a choice of its own, only while a hand is full',async()=>{
  let offered
  const {s,run}=rig({choose:(c,k)=>{if(k===1){offered=c.options;return {do:'put down apple'}}return {mode:'pass'}}})
  s.people.Leo.held='apple';await run(20,()=>offered&&!s.people.Leo.held)
  assert.ok(offered.includes('put down apple'),JSON.stringify(offered));assert.equal(s.people.Leo.held,null)
  const empty=rig({choose:c=>{offered=c.options;return {mode:'pass'}}});offered=null;await empty.run(6,()=>offered)
  assert.ok(offered&&!offered.some(o=>o.startsWith('put down')))
})
test('a design sheet explains its own spelling where people get it wrong',()=>{
  const bad=text=>{try{sheet(lines(text))}catch(e){return e.message}return ''}
  assert.match(bad('new assembly Shelf; frame base .3 .02 .2; add lamp1 lamp on bottom'),/bottom is a face, it comes after the part/)
  assert.match(bad('new assembly Shelf; add a plank'),/pieces are frames: frame ID W H D/)
  assert.match(bad('new assembly Shelf; add a wire'),/Wires are no parts: wire PART\.PIN PART\.PIN/)
  assert.doesNotMatch(bad('new assembly Shelf; add a dragon'),/frames:|no parts:/)
})
test('a new machine tells that its lever was not moved yet, and moving it lights the lamp',()=>{
  const {ops}={ops:sheet(lines('new assembly Chain; frame frame .2 .025 .28; add bat battery on frame top 0 .08; add lamp lamp on frame top 0 0; add lever lever on frame top 0 -.08; power bat lamp lever; wire lever.out lamp.in'))}
  const list=ops.ops||ops,parts=list.filter(o=>o.op==='add').map(({op,...p})=>p),links=list.filter(o=>o.op==='connect').map(({a,b})=>({a,b}))
  const s=createWorld(),t={v:2,id:'t1',name:'Chain',what:'',size:'table',parts,links,does:[],by:'Leo',at:0,on:false,done:parts.length,big:0,x:0,y:0,z:0,yaw:0,speedMps:0}
  s.things=[t];s.thingRev=(s.thingRev||0)+1
  assert.match(untouched(t),/lever is still at 0 until moved\. To try it: set t1\.lever 1 here in the workshop, or own steps, control, thing t1, part lever, value 1/)
  assert.equal(untouched({...t,parts:parts.filter(p=>p.kind!=='lever')}),'')
  const lit=()=>{for(let i=0;i<30;i++){s.time+=.1;runDevices(s,.1)}return s.work.devices.t1.signals.lamp.lit}
  assert.equal(lit(),0);assert.equal(darkness(t,'lamp',s.work.devices.t1.signals.lamp),'it has power, lever.out gives 0')
  assert.match(darkness({...t,links:[]},'lamp',{powered:true}),/no wire to lamp\.in/);assert.equal(darkness(t,'lamp',{powered:false}),'no power')
  assert.ok(setControl(s,'t1','lever',1).ok);assert.ok(lit()>.5)
})
test('a lever across the room is walked to and pulled',async()=>{
  const row=sheet(lines('new assembly Chain; frame frame .2 .025 .28; add bat battery on frame top 0 .08; add lamp lamp on frame top 0 0; add lever lever on frame top 0 -.08; power bat lamp lever; wire lever.out lamp.in'))
  const list=row.ops||row,parts=list.filter(o=>o.op==='add').map(({op,...p})=>p),links=list.filter(o=>o.op==='connect').map(({a,b})=>({a,b}))
  const {s,life,run}=rig({hear:{kind:'order',reply:'',task:'pull it',when:'now',steps:[{do:'control',thing:'t1',part:'lever',value:1}],finished:true}})
  s.settings.auto=false
  s.things=[{v:2,id:'t1',name:'Chain',what:'',size:'table',parts,links,does:[],by:'Nia',at:0,on:false,done:parts.length,big:0,x:2,y:0,z:0,yaw:0,speedMps:0}];s.thingRev=(s.thingRev||0)+1
  s.items.t1={x:2,y:.2,z:0,vx:0,vy:0,vz:0}
  // Nobody sees through the back of the head. The maker still knows the lever, a stranger does not.
  const input=(who,yaw)=>{s.people[who].yaw=yaw;return look(s,who,true).controls.find(c=>c.thing==='t1')}
  const turns=[0,1,2,3,4,5,6].map(a=>[input('Nia',a),input('Leo',a)]),hidden=turns.filter(([,q])=>!q)
  assert.ok(hidden.length&&turns.every(([q])=>q),JSON.stringify(turns));assert.ok(turns.some(([q])=>q.at===undefined))
  life.hear('Leo','Room','pull the lever','Leo');await run(40,()=>['done','failed'].includes(s.minds.Leo.tasks[0]?.status))
  assert.equal(s.minds.Leo.tasks[0].status,'done',s.minds.Leo.tasks[0].result);assert.equal(s.work.devices.t1.controls.lever,1)
})
test('there is room to finish a design',()=>{assert.ok(limits.computer>=24&&limits.task>=20)})
