// Cooking that an order interrupted, in the running world: the pot cools while it waits and goes on from there.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {CP_WATER} from '../web/world/chem.js'

const pause=()=>new Promise(r=>setImmediate(r))
const open=s=>createLife(s,{brain:async kind=>kind==='cook'?{put:['potato','water'],seconds:36,dish:'soup',then:'take it along'}:kind==='act'?{steps:[],then:'finished'}:{mode:'pass'},
  ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
async function interrupted(seconds,reload){
  let s=createWorld(),life
  s.settings={...s.settings,auto:false,manner:'order',voice:false};s.pantry.potato=1;s.minds.Leo.pace=1
  life=open(s)
  const run=async done=>{for(let i=0;i<40000;i++){if(done())return;tick(s,.05);life.step(.05);await pause()}assert.fail('never happened')}
  const soup=()=>s.minds.Leo.tasks.find(r=>r.text==='Cook soup.'),q=()=>s.people.Leo.action
  life.order('Leo',{text:'Cook soup.',steps:[{do:'start',activity:'cook'}],fin:true})
  await run(()=>s.pot&&q()?.workElapsed>=20)
  const before=structuredClone(s.pot),left=s.time
  life.order('Leo',{text:'Wait.',steps:[{do:'wait',seconds}],fin:true})
  await run(()=>!s.pot)
  if(reload){s=JSON.parse(JSON.stringify(s));upgrade(s);life=open(s)}
  await run(()=>s.pot&&s.pot.parts.includes('potato'))
  const waited=s.time-left,after=structuredClone(s.pot),back=s.time
  await run(()=>soup().status==='done')
  return {before,after,waited,finish:s.time-back,dish:s.things.find(t=>t.food).food.state}
}
for(const reload of [false,true])test('the pot goes on from the temperature it cooled to'+(reload?', across a save':''),async t=>{
  const r=await interrupted(60,reload),{before,after}=r
  const want=21.5+(before.body.tempC-21.5)*Math.exp(-(.3*3680/175)*r.waited/(before.body.heatCapacityJK+before.waterKg*CP_WATER))
  t.diagnostic(JSON.stringify({aside:before.body.tempC,waited:r.waited,back:after.body.tempC,finish:r.finish,dish:r.dish}))
  assert.ok(r.waited>=60);assert.ok(before.body.tempC>99.999)
  assert.ok(Math.abs(after.body.tempC-want)<.5,after.body.tempC+' vs '+want)
  assert.ok(Math.abs(after.waterKg-before.waterKg)<.002);assert.equal(r.dish,'done just right')
})
