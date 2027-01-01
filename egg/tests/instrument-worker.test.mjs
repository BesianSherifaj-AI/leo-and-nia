import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {runDevices} from '../web/circuits.js'
import {gadgets,spawnThing} from '../web/kits.js'
import {worker} from './fixtures/astra-worker.mjs'

test('the worker replies to one Director meter request privately and saves only a valid binding',async t=>{
  const initial=createWorld()
  const meter=spawnThing(initial,gadgets['environment meter'],{x:13,y:0,z:16})
  const lamp=spawnThing(initial,{v:2,name:'Field lamp',parts:[
    {id:'cell',kind:'battery',at:[-.1,0,0]},{id:'bulb',kind:'bulb',at:[.1,0,0]}
  ],links:[{a:'cell.plus',b:'bulb.plus'},{a:'cell.minus',b:'bulb.minus'}]},{x:14,y:0,z:16})
  const w=await worker(t,{state:initial,saveReply:row=>({ok:true,json:async()=>({revision:row.revision+1})})})
  const s=await w.boot()
  await w.send('attach')
  await w.send('pause',true)
  runDevices(s,.1)
  await w.send('save')
  const coldSaves=w.saves.length
  const request={readerItem:meter.id,lamp:{thing:lamp.id,part:'bulb'}}
  const send=async(...args)=>{
    const from=w.packets.length
    await w.send(...args)
    return w.packets.slice(from).map(packet=>[packet[0],JSON.parse(packet.slice(1))])
  }

  assert.deepEqual(await send('thing','instrument choices','z'.repeat(36)),[])
  const nonce=crypto.randomUUID()
  assert.deepEqual(await send('thing','instrument choices',nonce+'\n'),[])
  assert.deepEqual(await send('thing','instrument choices',nonce,'extra'),[])
  assert.deepEqual(await send('thing','instrument choices',nonce),[['D',{instrumentChoices:{nonce,choices:{
    readers:[{id:meter.id,name:meter.name}],lamps:[{thing:lamp.id,part:'bulb',name:lamp.name}]
  }}}]])
  const bad=await send('thing','meter-install',{...request,lamp:{thing:'missing',part:'bulb'}})
  assert.equal(bad.length,1)
  assert.equal(bad[0][0],'D')
  assert.match(bad[0][1].note,/available, finished prop/)
  assert.equal(s.worldSim?.environmentMeter,undefined)
  await w.tick(16000)
  assert.equal(w.saves.length,coldSaves)

  const deliveryId=crypto.randomUUID()
  const bypass=await send('deliver',deliveryId,{Leo:s.minds.Leo.residentId},['thing','meter-install',request])
  assert.deepEqual(bypass,[['H',{receipt:deliveryId,ok:false}]])
  assert.equal(s.worldSim?.environmentMeter,undefined)
  await w.send('save')
  const beforeInstall=w.saves.length
  assert.deepEqual(await send('thing','meter-install',request),[['D',{note:'Installed the meter for Field lamp (bulb).'}]])
  assert.deepEqual(s.worldSim.environmentMeter,{version:1,...request})
  await w.tick(16000)
  assert.equal(w.saves.length,beforeInstall+1)
  assert.deepEqual(w.saves.at(-1).state.worldSim.environmentMeter,{version:1,...request})
})
