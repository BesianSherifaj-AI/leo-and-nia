import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {gear,hostWork} from '../web/workshop.js'
import {diagnostics,dispose,ready} from '../web/mechanics.js'
import {batches,carData,remoteData,firmware} from './rig.js'

// Only the answers come from the test. The resident must reach the desk, type,
// collect both builds and connect the cable within range of the computer.
function standIn(){
  const radio=batches('Radio',remoteData())
  const shell=[{op:'new',kind:'solid',name:'Shell'},
    {op:'box',id:'slab',at:[0,0,0],size:[.22,.02,.12]},
    {op:'ball',id:'hole',at:[0,0,0],size:[.04,.04,.04]},
    {op:'cut',id:'plate',a:'slab',b:'hole'},{op:'save',name:'Shell'}]
  // Assembly tools become available on the turn after leaving the solid editor.
  const startRadio=radio[0].splice(0,1)
  radio[1].push({op:'use',ref:'Shell',id:'grip',at:[0,-.02,0],size:[.22,.02,.12]},
    {op:'connect',links:[['case.mount','grip.mount']]})
  // Fabrication now leaves the computer open. This driver chooses to carry
  // each finished object away before starting the next desk session.
  const edits=[shell,startRadio,...radio,null,...batches('Cart',carData()),null,[{op:'list',what:'devices'}],
    view=>{
      const id=view.summary.match(/\b(t\d+) Cart by Leo\b/)?.[1]
      assert.ok(id,'Built cart missing from the device list')
      return [{op:'program',file:'go',text:firmware},{op:'transfer',file:'go',via:id+'.usb',target:id+'.u'}]
    }]
  const desk={do:'start',activity:'computer',together:'alone'}
  const stick=y=>c=>{
    const input=c.controls.find(q=>q.kind==='joystick'&&q.name==='Radio')
    assert.ok(input,'No joystick within reach')
    return [{do:'control',thing:input.thing,part:input.part,value:{x:0,y}},{do:'wait',seconds:y?3:2}]
  }
  const plan=[[desk],[{do:'put on',where:'floor'},desk],[{do:'go',to:'computer',run:false},{do:'drop'},desk],
    [{do:'turn',degrees:180}],[{do:'take',what:'Cart'},{do:'take',what:'Radio'},{do:'go',to:'field',run:true}],
    [{do:'put on',where:'floor'}],[{do:'walk',forward:-3,right:0}],stick(1),stick(0),[]]
  return async(kind,c)=>{
    if(kind==='memo')return {keep:''}
    assert.equal(c.name,'Leo')
    if(kind==='code'){
      assert.doesNotMatch(c.feedback,/Workshop error/)
      const edit=edits.shift()
      if(!edit)return {do:'leave'}
      const ops=typeof edit==='function'?edit(c.workshop):edit
      for(const q of ops)assert.ok(c.workshop.choices.includes(q.op),q.op)
      return {do:'workshop',workshop:{rev:c.workshop.rev,ops}}
    }
    assert.equal(kind,'act')
    const turn=plan.shift(),steps=typeof turn==='function'?turn(c):turn
    for(const q of steps)if(q.do==='take')assert.ok(c.small.includes(q.what),'Cannot see '+q.what)
    return {steps,then:steps.length?'keep going':'finished'}
  }
}

function checkPins(remote,car,y){
  const {joy,tx}=remote.signals,{rx,u,ml,mr}=car.signals
  for(const q of [joy,tx,rx,u,ml,mr])assert.ok(q.powered)
  assert.equal(tx.channel,7)
  assert.equal(rx.channel,tx.channel)
  assert.deepEqual([joy.y,tx.in,rx.out,u.in,u.out,ml.in],[y,y,y,y,y,y])
  assert.equal(u.out2,y?-1:0)
  assert.equal(mr.in,u.out2)
}

test('a resident builds, programs and drives a radio cart through the world loop',async t=>{
  const s=createWorld(),p=s.people.Leo,m=s.minds.Leo
  t.after(()=>dispose(s))
  s.settings={auto:false}
  const life=createLife(s,{brain:standIn(),ready:()=>true,model:()=>({ready:true,sees:false,room:48000}),
    engaged:()=>false,changed(){}})
  const task=life.order('Leo',{text:'Try a radio cart'})
  let loaded=false,rest,start,travel
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
  for(let i=0;i<3600&&task.status==='active';i++){
    tick(s,.05);life.step()
    await new Promise(resolve=>setImmediate(resolve))
    assert.ok(!m.error,m.error)
    // Wait for the worker's lazy import once it has been triggered by a real build.
    if(!loaded&&diagnostics(s).imports){await ready(s);loaded=true}
    const [remote,cart]=s.things
    if(!cart||p.heldLeft!==remote.id||p.held||p.action?.op==='place')continue
    const radio=gear(s,remote.id),car=gear(s,cart.id)
    if(!rest){
      assert.equal(car.physics,'running')
      checkPins(radio,car,0)
      rest=car
    }
    if(!start&&radio.controls.joy?.y===1){
      assert.ok(distance(rest,car)<.02,'Cart moved before the joystick was pressed')
      start={x:car.x,z:car.z,frame:i}
    }
    if(start&&i===start.frame+60){
      checkPins(radio,car,1)
      const {ml,mr,bl,br,rl,rr}=car.readings
      assert.ok(ml.radSec>15&&mr.radSec< -15)
      assert.ok(bl.radSec>15&&br.radSec< -15&&Math.abs(rl.radSec)>15&&Math.abs(rr.radSec)>15)
      assert.ok(rl.contact||rr.contact,'Driven tyres missed the ground')
      travel=distance(start,car)
      assert.ok(travel>1&&car.v>.8,'Cart failed to drive')
      t.diagnostic('3 s on the joystick, '+travel.toFixed(3)+' m at '+car.v.toFixed(2)+' m/s')
    }
  }
  assert.equal(task.status,'done',m.lastFail||m.result?.result)
  assert.ok(travel,'No powered run')
  const physical=m.practice.filter(q=>['make','drive','control'].includes(q.op))
  assert.deepEqual(physical.map(q=>q.op),['make','make','control','control'])
  assert.ok(physical.every(q=>q.ok))
  const [remote,cart]=s.things
  const placement=m.practice.filter(q=>q.op==='place').at(-1)
  assert.ok(placement?.ok,placement?.result)
  assert.match(placement.result,/Settled on floor/)
  for(const thing of [remote,cart]){
    assert.equal(thing.done,thing.parts.length)
    assert.equal(thing.by,'Leo')
    assert.deepEqual(thing.does,[])
  }
  const shell=hostWork(s).library.find(a=>a.name==='Shell'&&a.by==='Leo')
  assert.equal(shell?.kind,'solid')
  assert.equal(remote.parts.find(q=>q.id==='grip').ref,shell.ref)
  assert.equal(s.work.devices[cart.id].firmware.u.text,firmware)
  const radio=gear(s,remote.id),car=gear(s,cart.id)
  assert.equal(radio.controls.joy.y,0)
  checkPins(radio,car,0)
  assert.ok(Math.abs(car.v)<.05,'Cart did not slow down after release')
})
