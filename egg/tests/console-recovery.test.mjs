import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld, enqueue, tick, upgrade} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {editThings, restoreThing} from '../web/place.js'
import {consoleLink, installConsoleRig} from '../web/world/console-world.js'
import {button, plug, setPower} from '../web/world/console-link.js'

const copy = s => JSON.parse(JSON.stringify(s))
function fixture() {
  const s = createWorld()
  const roles = ['supply','tv','console','controller','powerLead1','powerLead2','controllerCable','videoCable']
  const devices = Object.fromEntries(roles.map((role,i) => {
    const part = {supply:{kind:'voltmeter',id:'out'}, tv:{kind:'screen',id:'glass'}}[role]
    const design = part ? {v:2,name:role,parts:[part],links:[]} : {name:role,parts:[{shape:'box',size:[1,1,1]}]}
    const thing = spawnThing(s, design, {x:13+i*.14,y:.35,z:19})
    return [role,thing.id]
  }))
  const rig = installConsoleRig(s,'den',{devices,sourcePart:'out',screenPart:'glass'})
  for (const [c,a,port,b,socket] of [
    ['powerLead1','supply','1','console','power'],['powerLead2','supply','2','tv','power'],
    ['videoCable','tv','video','console','video'],['controllerCable','controller','out','console','pad']
  ]) {
    assert.ok(plug(rig,devices[c],0,devices[a],port))
    assert.ok(plug(rig,devices[c],1,devices[b],socket))
  }
  for(const role of ['supply','tv','console']) assert.ok(setPower(rig,devices[role],true))
  assert.ok(button(rig,devices.controller,'Nia','right',true))
  return {s,devices,rig}
}

test('owner can restore each binned console prop after restarting with the same wiring and game', () => {
  for (const role of ['controller','supply','tv','videoCable','powerLead1','powerLead2','controllerCable','console']) {
    const {s,devices,rig}=fixture(), id=devices[role], cables=copy(rig.kit.cables), game=copy(rig.kit.game)
    assert.ok(editThings(s,'You',[{id,what:'remove'}]).ok)
    tick(s,.02)
    const loaded=upgrade(copy(s)), recovered=consoleLink(loaded,'den')
    assert.ok(recovered,role)
    assert.equal(recovered.ready,false)
    assert.equal(loaded.items[id],undefined)
    tick(loaded,.02)
    const result=restoreThing(loaded,'You',id)
    assert.equal(result.ok,true,result.text)
    tick(loaded,.02)
    assert.ok(recovered.ready,role)
    assert.deepEqual(recovered.kit.cables,cables)
    assert.deepEqual(recovered.kit.game,game)
  }
})

test('missing props without a matching current bin entry still invalidate the binding', () => {
  const {s,devices}=fixture()
  assert.ok(editThings(s,'You',[{id:devices.supply,what:'remove'}]).ok)
  for (const corrupt of [
    w=>{w.bin=[]}, w=>{w.bin[0].until=0}, w=>{w.bin[0].data.obj.id='other'},
    w=>{w.bin[0].data.form=true}, w=>{delete w.bin[0].data.item}, w=>{w.bin[0].data.obj.parts[0].kind='bogus'}
  ]) {
    const w=copy(s);corrupt(w)
    assert.equal(consoleLink(upgrade(w),'den'),null)
  }
})

test('truncated active reaches and null queued steps report failure without completing the action', () => {
  for (const op of ['console-contact','take','queue']) {
    const {s,rig,devices}=fixture(), p=s.people.Nia
    const event={op:'power',deviceId:devices.console,on:false}
    if(op==='queue') p.queue=[null,{op:'take',target:devices.controller}]
    else {
      enqueue(s,'Nia',[op==='take'?{op,target:devices.controller}:{op,rig:'den',event}])
      p.action={...p.queue.shift(),t:.2,start:{x:p.x,y:p.y,z:p.z},bend:p.crouch,yaw:p.yaw,pitch:p.pitch}
    }
    const w=upgrade(copy(s))
    for(let i=0;i<100;i++)tick(w,.02)
    const failure=w.minds.Nia.practice.at(-1)
    assert.equal(failure?.ok,false,op)
    assert.match(failure.result,/invalid saved/i)
    assert.equal(w.people.Nia.held,null)
    assert.equal(w.people.Nia.action,null)
    assert.deepEqual(w.people.Nia.queue,[])
    assert.equal(consoleLink(w,'den').kit.console,rig.kit.console)
  }
})
