import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {apply,context,control,controlPoint,gear,availableControls} from '../web/workshop.js'
import {spawnThing} from '../web/kits.js'
import {ready,diagnostics,dispose} from '../web/mechanics.js'
import {runProgram} from '../web/chips.js'
import {scene,compile} from '../web/agent.js'

function desk(){
  const s=createWorld()
  for(const n of ['Leo','Nia'])Object.assign(s.people[n],{x:-5.22,y:0,z:-1.15})
  return s
}
function edit(s,text,who='Leo',rev=s.work.drafts[who]?.rev||0){
  return apply(s,who,{rev,ops:[{op:'sheet',text}]})
}
const light='new assembly signal hand;add f frame;add b battery on f top -.04 0;add k button on f top .04 -.04;add l lamp on f top .04 .04;wire k.out l.in;power b k l;test;save;build'
test('line corrections have no side effects, never leak and require the same revision',()=>{
  const s=desk(),before=JSON.stringify(s.work)
  const bad=edit(s,light.replace('k.out','k.bad'))
  assert.match(bad.text,/Line 6 .*k.bad.*button.*out/);assert.ok(!bad.ok)
  assert.equal(JSON.stringify(s.work),before)
  assert.match(context(s,'Leo').summary,/6 wire k.bad/)
  assert.doesNotMatch(context(s,'Nia').summary,/k.bad/)
  assert.ok(!edit(s,'revise; 6 wire k.out l.in','Nia').ok)
  const r=edit(s,'revise; 6 wire k.out l.in')
  assert.ok(r.ok,r.text);assert.equal(r.job.thing.parts.length,4);assert.equal(r.job.thing.links.length,8)
  assert.equal(s.things.length,0)
  assert.match(edit(s,'save','Leo',0).text,/stale/)
  assert.ok(!edit(s,'revise; 5').ok)
  assert.equal(Object.keys(s.work.shelf).length,1)
})
test('test prevents a requested build with an open circuit and identifies the load',()=>{
  const s=desk()
  const r=edit(s,light.replace('power b k l','power b k'))
  assert.equal(r.ok,false);assert.match(r.text,/l.plus open/);assert.equal(s.work.next,1)
  assert.ok(edit(s,'revise; 7 power b k l').ok)
  assert.match(edit(s,'mount f f').text,/itself/)
  assert.match(edit(s,'mount f l.in').text,/bare IDs/)
  assert.match(edit(s,'power f l').text,/battery/)
})
test('fit aligns only the specified shafts after rotation and leaves all other wiring explicit',()=>{
  const s=desk(),r=edit(s,'new assembly Rig table; add f frame;add m motor -.1 0 0 yaw 180;mount f m;add w wheel;fit m.shaft w.shaft;test')
  assert.ok(r.ok,r.text)
  const d=s.work.drafts.Leo.data
  assert.equal(d.links.length,2);assert.equal(d.parts.length,3)
  assert.ok(Math.abs(d.parts[2].at[0]+.13)<1e-6)
  assert.ok(r.faults.some(f=>f.port==='in'));assert.ok(r.faults.some(f=>f.port==='plus'))
})
test('test and save a revolved outline, then use the saved reference in a building program',()=>{
  const s=desk()
  const r=edit(s,'new solid Ring;turn wall .01 0 .04 0 .04 .1 .01 .1;test;save')
  assert.ok(r.ok,r.text)
  const program=runProgram(s,'Leo','shape("a1", 4,0,4, 2,1,2)')
  assert.ok(program.ok,program.error)
  assert.equal(program.design.forms[0].ref,'a1')
  assert.match(edit(s,'turn odd 1 2 3 4 5').text,/pairs/)
  assert.match(edit(s,'join a b').text,/3 IDs/)
})
for(const size of ['hand','big'])test(size+' switch requires walking and contact, then springs back',async t=>{
  const s=desk(),p=s.people.Leo
  t.after(()=>dispose(s))
  Object.assign(p,{x:-12,z:4,yaw:Math.PI,pitch:-.45})
  const r=edit(s,light.replace('hand',size).replace('.04 -.04','.04 -.13'),'You')
  assert.ok(r.ok,r.text)
  const device=spawnThing(s,r.job.thing,{x:-12,z:6},0,'Leo')
  const id=device.id
  tick(s,.05);if(diagnostics(s).imports)await ready(s)
  for(let i=0;i<20;i++)tick(s,.05)
  assert.ok(!control(s,'Leo',id,'k',1).ok)
  assert.equal(availableControls(s,'Leo').length,0)
  const input=scene(s,'Leo',{targets:[]}).controls.find(c=>c.thing===id)
  assert.ok(input?.approach)
  enqueue(s,'Leo',compile(s,'Leo',{do:'control',thing:id,part:'k',value:1}).ops)
  let lit=0
  for(let i=0;i<160;i++){
    tick(s,.05)
    if(gear(s,id).controls.k===1&&gear(s,id).signals.l?.lit>0){
      lit++
      const q=controlPoint(s,device,'k')
      assert.ok(Math.hypot(q.x-p.hand.x,q.y-p.hand.y,q.z-p.hand.z)<.16)
    }
  }
  assert.ok(lit>4,p.touch)
  assert.equal(gear(s,id).controls.k,0)
  assert.equal(gear(s,id).signals.l.lit,0)
})
test('a file reaches a powered chip only through the specified physical cable',()=>{
  const s=desk()
  const r=edit(s,'new assembly Board hand;add f frame;add c chip;add u usbCable;add b battery;mount f c b u;wire u.a c.usb;power b c;test;save;build')
  assert.ok(r.ok,r.text)
  const device=spawnThing(s,r.job.thing,{x:-5.3,z:-1.15},0,'Leo')
  for(let i=0;i<6;i++)tick(s,.05)
  const source='program test def tick():|write("out",.5); transfer test '+device.id+'.'
  const bad=edit(s,source+'b '+device.id+'.c')
  assert.ok(!bad.ok)
  assert.equal(s.files?.test,undefined)
  const good=edit(s,source+'u '+device.id+'.c')
  assert.ok(good.ok,good.text)
  for(let i=0;i<6;i++)tick(s,.05)
  assert.equal(gear(s,device.id).signals.c.out,.5)
})
test('diagnostics use source lines and an explicit disconnect can release all links',()=>{
  const s=desk()
  assert.match(edit(s,'new assembly Desk; frame f .2 .1 .25; add l lamp; add j joystick; wire j.x l.mount').text,/Line 5 .*signal out.*mount/)
  assert.match(edit(s,'new assembly Desk hand; frame f .4 .05 .3; test').text,/Line 2 .*span/)
  const r=edit(s,'new assembly small desk .3 .4 .3; frame f .2 .05 .3; add j joystick on f top; add b battery; power b j; test')
  assert.ok(r.ok,r.text)
  assert.ok(edit(s,'disconnect j; test').ok)
  assert.equal(s.work.drafts.Leo.data.links.length,0)
  assert.ok(edit(s,'power b j').ok)
  // Removing a part takes its wires along and names them.
  assert.match(edit(s,'remove j').text,/Removed j with its connections.*j.plus/)
  assert.equal(s.work.drafts.Leo.data.links.length,0)
  assert.equal(s.work.drafts.Leo.data.size,'table')
  assert.equal(s.work.drafts.Leo.name,'small desk')
})
