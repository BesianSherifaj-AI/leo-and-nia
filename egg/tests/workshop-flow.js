// Isolated synthetic worker page. No connection to a room, server API, save or model.
import * as work from '../web/workshop.js'
import {ready,diagnostics} from '../web/mechanics.js'
import {spawnThing} from '../web/kits.js'
import {createWorld,owner} from '../web/engine.js'
import {batches,carData,remoteData,firmware} from './rig.js'

const metrics=window.metrics={},assert=(v,message)=>{if(!v)throw Error(message)}
async function check(){
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,{x:-5.22,y:0,z:-1.15,hand:{x:-5.4,y:.9,z:-1.15}})
  work.init(s)
  function edit(ops,who='Leo'){
    const r=work.apply(s,who,{rev:s.work.drafts[who]?.rev||0,ops})
    assert(r.ok,r.text);return r
  }
  function build(name,data){
    let job
    for(const batch of batches(name,data))job=edit(batch).job
    return spawnThing(s,job.thing,{x:-5.3,z:-1.15},0,'Leo')
  }
  const remote=build('Radio',remoteData()),car=build('Bench cart',carData())
  assert(diagnostics(s).imports===0,'Loaded physics for an edit')
  p.held=remote.id;p.heldLeft=car.id
  const tick=frames=>{for(let i=0;i<frames;i++){s.time+=1/60;work.step(s,1/60,{owner})}}
  tick(6)
  await ready(s)
  metrics.rapier=diagnostics(s).version
  assert(metrics.rapier==='0.21.0','No Rapier after load')
  edit([{op:'program',file:'go',text:firmware},{op:'transfer',file:'go',via:car.id+'.usb',target:car.id+'.u'}])
  Object.assign(s.items[car.id],{x:-16,y:.06,z:4})
  tick(2);p.heldLeft=null
  const ui=[],room={s:{things:s.things,items:s.items,gear:{}},h:{work:work.hostWork(s)},
    send(kind,...args){
      assert(kind==='control','Unrequested command '+kind)
      const result=work.control(s,'You',...args)
      assert(result.ok,result.text)
    }}
  const panel=work.hostPanel({bind:f=>ui.push(f)},room)
  document.querySelector('main').append(panel)
  ui.forEach(f=>f())
  const pad=panel.querySelector('canvas'),r=pad.getBoundingClientRect()
  const press=()=>pad.dispatchEvent(new PointerEvent('pointerdown',{button:0,pointerId:5,clientX:r.left+r.width/2,clientY:r.top}))
  const controls=()=>work.gear(s,remote.id).controls
  press();assert(controls().joy.y===1,'Joystick did not move')
  window.dispatchEvent(new Event('blur'));assert(controls().joy.y===0,'Blur did not release')
  pad.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight'}))
  assert(controls().joy.x===1,'Key down did not move')
  pad.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}))
  assert(controls().joy.x===0,'Key up did not release')
  press();tick(180)
  const g=work.gear(s,car.id)
  metrics.metres=+(4-car.z).toFixed(3);metrics.chip=g.signals.u.out
  assert(metrics.metres>1&&metrics.chip===1,'No powered motion')
  edit([{op:'inspect',thing:car.id},{op:'look',mode:'pins',focus:'u.out'}])
  s.minds.Leo.vision=false
  const blind=work.context(s,'Leo',true)
  assert(!blind.image&&blind.summary.includes('out=1'),'Vision-off facts')
  s.minds.Leo.vision=true
  const seen=work.context(s,'Leo',true)
  assert(seen.summary===blind.summary&&seen.image.startsWith('data:image/jpeg'),'Vision facts differ')
  pad.dispatchEvent(new PointerEvent('pointerup',{pointerId:5}));tick(48)
  assert(controls().joy.y===0&&work.gear(s,car.id).signals.u.out===0,'Stale powered output')
  assert(work.control(s,'Leo',remote.id,'joy',{x:0,y:.5}).ok,'Resident grip')
  tick(42)
  const img=document.getElementById('desk'),held=work.context(s,'Leo',true)
  assert(held.summary.includes('out=0.5'),'Hand did not reach chip')
  img.src=held.image;await img.decode()
  metrics.crop=[img.naturalWidth,img.naturalHeight]
  room.s.gear[remote.id]=work.gear(s,remote.id);ui.forEach(f=>f())
  metrics.returned=true
  metrics.hostAndHand=controls().joy.y===.5
  metrics.ok=true
}
check().catch(e=>{metrics.error=e.message;document.body.textContent=e.stack}).finally(()=>parent.postMessage(metrics,location.origin))
