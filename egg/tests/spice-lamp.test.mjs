import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {checkAssembly,device,runDevices,setControl} from '../web/circuits.js'
import {deskSpot} from '../web/deskstations.js'
import {createWorld} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {createLinuxDesktop} from '../web/linuxdesktop.js'
import {controlReading,makerInput} from '../web/makerInput.js'
import {sheet,lines} from '../web/sheet.js'
import {apply,control,gear,init,sheetRequest} from '../web/workshop.js'

// Pass the Python helper's JSON straight to the engine. Replay KiCad and ngspice offline.
const [[solved,closed440],[build,bring,switches],kicad]=JSON.parse(execFileSync(process.platform==='win32'?'py':'python3',
  ['-B','-c','import json, test_indicator as t; print(json.dumps([t.replay(), t.desk_steps(), t.replay_kicad()]))'],
  {cwd:new URL('./',import.meta.url),encoding:'utf8'}))
const hash=file=>createHash('sha256').update(readFileSync(new URL('./fixtures/'+file,import.meta.url))).digest('hex')
const netlistHash=hash('spice/led.cir')
const close=(a,b)=>assert.ok(Math.abs(a-b)<2e-12,a+' vs '+b)
function rig(extra=''){
  const ops=sheet(lines('add b battery; add sw switch on b top; add lp lamp on b right; power b sw lp; wire sw.out lp.in'+extra))
  const {parts,links,faults}=checkAssembly({parts:ops.filter(q=>q.op==='add'),links:ops.filter(q=>q.op==='connect')})
  assert.deepEqual(faults,[])
  const t={v:2,id:'m',parts,links,done:parts.length}
  const s={things:[t]},d=device(s,t.id)
  d.indicator={battery:'b',switch:'sw',lamp:'lp',netlistHash,rOhm:220,ratedA:.02,result:structuredClone(solved)}
  return {s,t,d}
}
function tick(s,value){
  assert.ok(setControl(s,'m','sw',value).ok)
  return runDevices(s,.1).signals.m
}
function dark(q){
  assert.equal(q.lp.lit,0)
  assert.equal(q.lp.lumens,0)
}

function desk(t,who,design=build,{path='/drive/world/out.json',result=solved}={}){
  const s=createWorld(),pc=who.toLowerCase(),p=s.people[who]
  Object.assign(p,deskSpot(pc,s),{seated:'computer',seatAnchor:{pc,desk:true}})
  const made=apply(s,who,sheetRequest(s,who,design).workshop)
  assert.ok(made.job,made.text)
  const lamp=spawnThing(s,made.job.thing,{x:0,z:0},0,who)
  p.held=lamp.id
  const desktop=createLinuxDesktop(s,{api:async(route,request)=>{
    assert.equal(route,'resident-pc')
    assert.deepEqual(request,{op:'bring',path,place:'indicator',guest:false,pc})
    return {ok:true,indicator:structuredClone(result)}
  }})
  t.after(()=>desktop.close())
  async function bind(options={}){
    const {ok}=await desktop.run(who,[{...bring,...options}])
    const [{told}]=desktop.takeRows(who)
    return {ok,told}
  }
  return {s,p,lamp,bind}
}

test('the catalogue sheets and Linux bring bind the held lamp for either resident and survive reload',async t=>{
  for(const who of ['Leo','Nia']){
    const {s,lamp,bind}=desk(t,who)
    const rev=s.work.rev
    const {ok,told}=await bind()
    assert.ok(ok,told)
    assert.equal(s.work.rev,rev+1)
    assert.match(told,/Bound t1\.lp to ngspice at 220 ohms/)
    dark(runDevices(s,.1).signals[lamp.id])
    assert.equal(switches.length,2)
    for(const [i,[line,feedback]] of switches.entries()){
      const {action}=makerInput(s,who,sheetRequest(s,who,line))
      assert.ok(control(s,who,action.thing,action.part,action.value).ok)
      const q=runDevices(s,.1).signals[lamp.id],point=i===0?solved.closed:solved.open
      assert.equal(q.lp.amps,point.ledA)
      assert.equal(q.b.amps,point.supplyA)
      const reading=controlReading(s,lamp.id)
      assert.ok(reading.includes(feedback),reading)
    }
    const copy=JSON.parse(JSON.stringify(s))
    init(copy)
    assert.ok(control(copy,who,lamp.id,'sw',1).ok)
    assert.equal(runDevices(copy,.1).signals[lamp.id].lp.lit,solved.closed.ledA/.02)
  }
})

test('bringing the KiCad solve binds the exported netlist and R1 to the held lamp',async t=>{
  const path='/drive/world/indicator-kicad/out.json'
  const {s,lamp,bind}=desk(t,'Nia',build,{path,result:kicad})
  const {ok,told}=await bind({path})
  assert.ok(ok,told)
  const binding=s.work.devices[lamp.id].indicator
  assert.equal(binding.netlistHash,hash('kicad/indicator.cir'))
  assert.equal(binding.rOhm,220)
  dark(runDevices(s,.1).signals[lamp.id])
  assert.ok(control(s,'Nia',lamp.id,'sw',1).ok)
  const q=runDevices(s,.1).signals[lamp.id]
  assert.equal(q.lp.amps,1.827876e-2)
  close(q.lp.lit,q.lp.amps/.02)
})

test('bringing JSON cannot target a remote machine, a non-lamp or a switch powered only by signal',async t=>{
  const {s,p,lamp,bind}=desk(t,'Leo')
  assert.match((await bind({place:'floor'})).told,/built lamp/)
  assert.match((await bind({place:'t1.sw'})).told,/needs a lamp/)
  p.held=null
  assert.match((await bind()).told,/hold the device/)
  assert.equal(s.work.devices[lamp.id]?.indicator,undefined)
  const other=desk(t,'Nia',build.replace('power b sw lp','power b lp'))
  assert.match((await other.bind()).told,/needs both poles/)
  other.lamp.links=other.lamp.links.filter(l=>!l.b.endsWith('.plus'))
  assert.match((await other.bind()).told,/needs both poles/)
  assert.equal(other.s.work.devices[other.lamp.id]?.indicator,undefined)
})

test('off, on, off selects D1 immediately and debits only V1, including open leakage',()=>{
  const {s,d}=rig()
  let joules=10800
  for(const value of [0,1,0]){
    const q=tick(s,value)
    assert.deepEqual(d.faults,[])
    assert.equal(q.lp.in,value)
    assert.equal(q.lp.amps,value?1.827876e-2:4.7285e-8)
    const supply=value?1.82157e-2:4.7285e-8
    close(q.b.amps,supply)
    close(joules-d.chargeJ.b,6*supply*.1)
    joules=d.chargeJ.b
    if(value){
      close(q.lp.lit,1.827876e-2/.02)
      close(q.lp.lumens,85*q.lp.lit)
    }else dark(q)
  }
})

test('doubling R1 nearly halves the light on the same cached machine',()=>{
  const {s,d}=rig()
  const full=tick(s,1).lp.lumens
  d.indicator.rOhm=440
  // Only closed was recorded at 440 ohms. The unused open point is a test stub.
  d.indicator.result={...solved,rOhm:440,closed:closed440,open:{ledA:0,supplyA:0,n1V:0,n2V:0}}
  const q=tick(s,1)
  assert.deepEqual(d.faults,[])
  assert.equal(q.lp.amps,9.292654e-3)
  close(q.b.amps,9.24951e-3)
  close(q.lp.lumens,85*9.292654e-3/.02)
  assert.ok(q.lp.lumens<.55*full)
  d.indicator.ratedA=.005
  assert.equal(tick(s,1).lp.lit,1)
})

test('a bad or stale solve extinguishes a lit lamp and reports why in Workshop',()=>{
  for(const [change,why] of [
    [b=>delete b.result,/missing/i],
    [b=>b.result.error='batch failed',/failed/i],
    [b=>b.netlistHash='0'.repeat(64),/stale/i],
    [b=>b.rOhm=440,/stale/i],
    [b=>delete b.result.open,/open/i],
    [b=>b.result.open.n1V=NaN,/open/i],
    [b=>b.result.closed.ledA=Infinity,/closed/i],
    [b=>b.result.closed.supplyA=null,/closed/i],
    [b=>b.ratedA=0,/rated/i]
  ]){
    const {s,d}=rig()
    assert.ok(tick(s,1).lp.lit>0)
    const before=d.chargeJ.b
    change(d.indicator)
    const q=tick(s,1)
    dark(q)
    assert.equal(q.lp.amps,0)
    assert.equal(d.chargeJ.b,before)
    assert.match(gear(s,'m').faults.find(f=>f.part==='lp'&&f.code==='spice').text,why)
  }
})

test('power and control wires determine the binding, independently of mounts',()=>{
  const {s,t,d}=rig()
  const original=t.links
  t.links=original.filter(l=>!l.a.endsWith('.mount'))
  assert.ok(tick(s,1).lp.lit>0)
  for(const links of [
    original.filter(l=>l.b!=='sw.plus'&&l.b!=='sw.minus'), // ordinary switch would take power over its signal cable
    original.filter(l=>l.b!=='lp.minus'),
    original.map(l=>l.a==='sw.out'?{...l,a:'b.plus'}:l),
    original.map(l=>l.b==='lp.plus'?{...l,b:'lp.minus'}:l.b==='lp.minus'?{...l,b:'lp.plus'}:l)
  ]){
    t.links=links
    const q=tick(s,1)
    dark(q)
    assert.equal(q.lp.amps,0)
    assert.ok(d.faults.some(f=>f.part==='lp'&&f.code==='spice'&&f.text.includes('wire')))
  }
  t.links=original
  assert.ok(tick(s,1).lp.lit>0)
  d.chargeJ.b=0
  const empty=tick(s,1)
  dark(empty)
  assert.equal(empty.lp.amps,0)
  assert.ok(d.faults.some(f=>f.code==='empty'))
})

test('a live switch on a different cell cannot close the indicator circuit',()=>{
  const {s,t,d}=rig('; add aux battery')
  t.links=t.links.map(l=>['sw.plus','sw.minus'].includes(l.b)?{...l,a:l.a.replace('b.','aux.')}:l)
  assert.deepEqual(checkAssembly(t).faults,[]) // legal Workshop wiring, different from the netlist
  const q=tick(s,1)
  assert.equal(q.sw.out,1)
  assert.ok(q.lp.powered)
  dark(q)
  assert.equal(q.b.amps,0)
  assert.ok(d.faults.some(f=>f.code==='spice'&&f.text.includes('battery b')))
})

test('an ordinary lamp keeps its input delay and rated draw alongside the indicator or alone',()=>{
  const {s,d}=rig('; add plain lamp; power b plain; wire sw.out plain.in')
  assert.equal(tick(s,1).plain.lit,0)
  const both=tick(s,1)
  assert.equal(both.plain.lit,1)
  assert.equal(both.plain.amps,.15)
  close(both.b.amps,.15+1.82157e-2)
  delete d.indicator
  const ordinary=tick(s,1)
  assert.equal(ordinary.lp.lit,1)
  assert.equal(ordinary.lp.lumens,85)
  assert.equal(ordinary.lp.amps,.15)
  close(ordinary.b.amps,.15*2+.002)
})
