import test from 'node:test'
import assert from 'node:assert/strict'
import {runDevices} from '../web/circuits.js'
import {createWorld,upgrade} from '../web/engine.js'
import {checkForm} from '../web/forms.js'
import {spawnThing} from '../web/kits.js'
import {apply,hostWork} from '../web/workshop.js'
import {workshopHelp} from '../web/workshopHelp.js'
import {worker} from './fixtures/astra-worker.mjs'

const design={v:2,name:'Rain tank',size:'table',parts:[
  {id:'water',kind:'tank',params:{fill:0}},
  {id:'base',kind:'frame',at:[.2,0,0]}
],links:[]}
const sheet=text=>({op:'sheet',text})
const opening=(thing,value)=>sheet('tank opening '+thing.id+'.water '+value)
const level=(s,t)=>s.work.devices[t.id].litres.water

test('the host Workshop opens outdoor and sheltered tanks and saves and closes the opening',async t=>{
  const initial=createWorld()
  Object.assign(initial.sky,{hour:12,rate:0,sync:false,weather:'rain'})
  const outside=spawnThing(initial,design,{x:15.25,y:.3,z:19.25})
  const roofed=spawnThing(initial,design,{x:17.25,y:.3,z:19.25})
  initial.forms.push(checkForm({shape:'box',x:17.25,y:1.25,z:19.25,w:.5,h:.04,d:.5}))
  const r=await worker(t,{state:initial,saveReply:row=>({ok:true,json:async()=>({revision:row.revision+1})})})
  const s=await r.boot()
  await r.send('attach')
  const command=async op=>{
    const since=r.packets.length
    await r.send('workshop',{rev:hostWork(s).rev,ops:[op]})
    return r.packets.slice(since).filter(p=>/^[DH]/.test(p)).map(p=>JSON.parse(p.slice(1)).note).filter(Boolean).at(-1)
  }

  let note=await command({op:'list',what:'pins'})
  assert.match(note,/tank opening THING\.PART 1/)
  assert.match(note,/tank opening THING\.PART 0/)
  assert.match(workshopHelp('help tank'),/tank opening THING\.PART 1/)
  note=await command(opening(outside,.5))
  assert.equal(note,'Opened '+outside.id+'.water to 50% for rain.')
  assert.equal(s.work.devices[outside.id].tankOpenings.water,.5)
  assert.match(await command(opening(roofed,1)),/^Opened /)
  runDevices(s,.1)
  assert.ok(level(s,outside)>0)
  assert.equal(level(s,roofed),0)

  await r.send('save')
  const saved=r.saves.at(-1).state
  assert.equal(saved.work.devices[outside.id].tankOpenings.water,.5)
  const loaded=upgrade(JSON.parse(JSON.stringify(saved)))
  assert.equal(level(loaded,outside),level(s,outside))
  runDevices(loaded,.1)
  assert.ok(level(loaded,outside)>level(s,outside))
  assert.equal(level(loaded,roofed),0)

  note=await command(opening(outside,0))
  assert.equal(note,'Closed '+outside.id+'.water to rain.')
  const closed=level(s,outside)
  runDevices(s,.1)
  assert.equal(level(s,outside),closed)
  await r.send('save')
  const closedSave=r.saves.at(-1).state
  assert.equal(closedSave.work.devices[outside.id].tankOpenings.water,undefined)
  const closedReload=upgrade(JSON.parse(JSON.stringify(closedSave)))
  runDevices(closedReload,.1)
  assert.equal(level(closedReload,outside),closed)

  assert.match(await command(sheet('tank opening t999.water 1')),/No placed built machine t999\./)
  assert.match(await command(sheet('tank opening '+outside.id+'.base 1')),/No tank t1\.base\./)
  assert.match(await command(opening(outside,1.4)),/Use a tank opening from 0 .* to 1/)
  assert.equal(s.work.devices[outside.id].tankOpenings.water,undefined)
})

test('the tank command is host-only and never changes the normal control or draft paths',()=>{
  const s=createWorld(),t=spawnThing(s,design,{x:0,z:0})
  const request=(who,ops)=>apply(s,who,{rev:s.work.drafts[who]?.rev||0,ops})
  const attempt=request('Nia',[{op:'tank-opening',thing:t.id,part:'water',value:1}])
  assert.equal(attempt.ok,false)
  assert.match(attempt.text,/Only the host can set a tank opening/)
  const control=request('You',[{op:'control',thing:t.id,part:'water',value:1}])
  assert.equal(control.ok,false)
  assert.match(control.text,/is not a built control/)
  const batch=request('You',[sheet('tank opening '+t.id+'.water 1; new assembly Other')])
  assert.equal(batch.ok,false)
  assert.match(batch.text,/Use the tank opening command on its own/)
  assert.equal(s.work.devices[t.id]?.tankOpenings,undefined)
  assert.equal(hostWork(s).rev,0)

  const lever=spawnThing(s,{...design,name:'Lever',parts:[{id:'lever',kind:'lever'}]},{x:1,z:0})
  const move=request('You',[{op:'control',thing:lever.id,part:'lever',value:.5}])
  assert.equal(move.ok,true)
  assert.equal(s.work.devices[lever.id].controls.lever,.5)
  const stale=apply(s,'You',{rev:0,ops:[opening(t,1)]})
  assert.equal(stale.ok,false)
  assert.match(stale.text,/Draft revision 0 is stale/)
  assert.equal(s.work.devices[t.id]?.tankOpenings,undefined)
})
