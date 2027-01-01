import test from 'node:test'
import assert from 'node:assert/strict'
import {device,runDevices} from '../web/circuits.js'
import {createWorld,upgrade} from '../web/engine.js'
import {god} from '../web/god.js'
import {gadgets} from '../web/kits.js'
import {lockThing} from '../web/locks.js'
import {instrumentChoices,instrumentCommand} from '../web/instrument-install.js'

const readerDesign=name=>({name,size:'hand',parts:[{shape:'box',size:[1,1,1]}]})
const assembly=(name,kind,id)=>({name,v:2,parts:[
  {id:'supply',kind:'battery',at:[-.09,0,0]}, {id,kind,at:[.03,0,0]}
],links:[{a:'supply.plus',b:id+'.plus'},{a:'supply.minus',b:id+'.minus'}]})

function world(){
  const s=createWorld(),host=god(s,{})
  const spawn=(design,x)=>host.thing('spawn',design,{x,y:0,z:18})
  const compass=spawn('compass',15)
  const meter=spawn(readerDesign('Light meter'),16)
  const coil=spawn('test coil',18)
  const lamp=spawn(assembly('Survey lamp','bulb','bulb'),19)
  const meterRequest={readerItem:meter.id,lamp:{thing:lamp.id,part:'bulb'}}
  return {s,spawn,compass,meter,coil,lamp,meterRequest}
}

const partChoice=(thing,part)=>({thing:thing.id,part,name:thing.name})
const readerChoice=thing=>({id:thing.id,name:thing.name})

test('the owner meter picker uses placed IDs and the installed meter survives reload',()=>{
  const {s,meter,lamp,meterRequest}=world()
  assert.deepEqual(instrumentChoices(s),{
    readers:[readerChoice(meter)],lamps:[]
  })
  assert.equal(instrumentCommand(s,'meter-install',meterRequest).ok,false)
  runDevices(s,.1)
  assert.ok(device(s,lamp.id).signals.bulb.lumens>0)
  assert.deepEqual(instrumentChoices(s).lamps,[partChoice(lamp,'bulb')])

  const expectedCompass=structuredClone(s.worldSim.compass),expectedMeter=structuredClone(meterRequest)
  const result=instrumentCommand(s,'meter-install',meterRequest)
  assert.equal(result.ok,true)
  assert.match(result.text,/Installed the meter for Survey lamp/)
  assert.deepEqual(meterRequest,expectedMeter)
  assert.deepEqual(s.worldSim.compass,expectedCompass)
  assert.deepEqual(s.worldSim.environmentMeter,{version:1,...expectedMeter})
  assert.deepEqual(instrumentChoices(s),{
    readers:[readerChoice(meter)],lamps:[partChoice(lamp,'bulb')]
  })

  const loaded=upgrade(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(loaded.worldSim.compass,s.worldSim.compass)
  assert.deepEqual(loaded.worldSim.environmentMeter,s.worldSim.environmentMeter)
  assert.deepEqual(instrumentChoices(loaded).lamps,[])
  runDevices(loaded,.1)
  assert.deepEqual(instrumentChoices(loaded),instrumentChoices(s))
  device(loaded,lamp.id).chargeJ.supply=0
  runDevices(loaded,.1)
  assert.deepEqual(instrumentChoices(loaded).lamps,[])
  assert.match(instrumentCommand(loaded,'meter-install',meterRequest).text,/powered and lit/)
  assert.deepEqual(loaded.worldSim.environmentMeter,s.worldSim.environmentMeter)
})

test('the picker drops unavailable, locked, ambiguous and reserved things',()=>{
  const {s,meter,lamp,spawn}=world()
  const locked=spawn(readerDesign('Locked prop'),21)
  const active=spawn({...readerDesign('Active prop'),does:['light']},22)
  const laser=spawn(assembly('Laser','laser','laser'),23)
  const console=spawn(readerDesign('Console part'),24)
  runDevices(s,.1)
  assert.ok(s.work.devices[laser.id].signals.laser.powered)
  assert.ok(!instrumentChoices(s).readers.some(row=>row.id===active.id))
  assert.ok(!instrumentChoices(s).lamps.some(row=>row.thing===laser.id))

  assert.ok(lockThing(s,'You',locked.id).ok)
  s.items[lamp.id].hidden=true
  s.things.push({...meter})
  s.worldSim.consoleLinks={rig:{devices:{controller:console.id}}}
  assert.deepEqual(instrumentChoices(s),{readers:[],lamps:[]})
})

test('the meter leaves the real compass and test coil with their existing host path',()=>{
  const {s,compass,coil,meter,lamp,spawn,meterRequest}=world()
  assert.equal(compass.compassPart,'reader')
  assert.equal(coil.compassPart,'coil')
  const design=gadgets['test coil']
  // A coil equipped with a real working lamp is still reserved for the compass.
  const combined=spawn({...design,parts:[...design.parts,{id:'pilot',kind:'bulb',at:[.17,0,0]}],
    links:[...design.links,{a:'cell.plus',b:'pilot.plus'},{a:'cell.minus',b:'pilot.minus'}]},21)
  runDevices(s,.1)
  assert.ok(device(s,combined.id).signals.pilot.lumens>0)
  const compassBefore=structuredClone(s.worldSim.compass)
  assert.deepEqual(instrumentCommand(s,'compass-install',{readerItem:compass.id,coils:compassBefore.coils}),
    {ok:false,text:'Use the meter installation command.'})
  assert.deepEqual(s.worldSim.compass,compassBefore)

  // Preserve the physical markers even if the side binding is missing from a save.
  delete s.worldSim.compass
  assert.deepEqual(instrumentChoices(s),{readers:[readerChoice(meter)],lamps:[partChoice(lamp,'bulb')]})
  assert.match(instrumentCommand(s,'meter-install',{...meterRequest,readerItem:compass.id}).text,/outside the compass/)
  assert.match(instrumentCommand(s,'meter-install',{...meterRequest,lamp:{thing:combined.id,part:'pilot'}}).text,/outside the compass/)
  assert.equal(s.worldSim.environmentMeter,undefined)
})

test('meter commands give plain refusals and leave a binding unchanged on failure',()=>{
  const {s,lamp,meterRequest}=world()
  runDevices(s,.1)
  const missing={...meterRequest,lamp:{thing:'missing',part:'bulb'}}
  assert.match(instrumentCommand(s,'meter-install',missing).text,/available, finished prop/)
  assert.equal(instrumentCommand(s,'unknown',meterRequest).ok,false)
  assert.ok(lockThing(s,'You',lamp.id).ok)
  assert.equal(instrumentCommand(s,'meter-install',meterRequest).text,lamp.id+' is locked by You.')
  assert.ok(lockThing(s,'You',lamp.id,false).ok)
  assert.ok(instrumentCommand(s,'meter-install',meterRequest).ok)
  const installed=structuredClone(s.worldSim)

  assert.equal(instrumentCommand(s,'meter-install',{...meterRequest,lamp:{thing:lamp.id,part:'supply'}}).ok,false)
  assert.deepEqual(s.worldSim,installed)
})
