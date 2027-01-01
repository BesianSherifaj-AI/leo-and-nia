import test from 'node:test'
import assert from 'node:assert/strict'
import {checkAssembly,device,runDevices,setControl} from '../web/circuits.js'
import {lines,sheet} from '../web/sheet.js'
import {readEnergy} from '../web/world/energy-live.js'

function build(id,commands,x){
  const data={size:'big',parts:[],links:[]}
  for(const line of sheet(lines('add b battery;'+commands))){
    if(line.op==='add')data.parts.push(line)
    else if(line.op==='connect')data.links.push({a:line.a,b:line.b})
    else assert.fail(line.op)
  }
  const {parts,links}=checkAssembly(data)
  return {v:2,id,x,y:0,z:4,yaw:0,size:'big',done:parts.length,parts,links}
}
const steady='add l lamp;power b l;wire b.plus l.in'
function world(things){
  return {time:0,people:{},items:{},sky:{hour:12},grid:{cells:{},shots:[]},things}
}
function advance(s,dt,sensors){
  s.time+=dt
  runDevices(s,dt,sensors)
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b)

test('changing loads count every committed sample exactly once for all frame partitions',()=>{
  for(const frames of [[.1,.1,.1,.07],[.016,.017,.033,.034,.04,.06,.05,.05,.07],[.37]]){
    const s=world([build('switched','add sw button;add l lamp;power b sw l;wire sw.out l.in',-16),build('steady',steady,-12)])
    for(const t of s.things)device(s,t.id).chargeJ.b=1000
    assert.ok(setControl(s,'switched','sw',1).ok)
    for(const dt of frames)advance(s,dt)
    const a=device(s,'switched'),b=device(s,'steady')
    near(readEnergy(a).loadJ,.1836)
    near(readEnergy(b).loadJ,.27)
    for(const d of [a,b]){
      near(readEnergy(d).sourceJ,1000-d.chargeJ.b)
      near(readEnergy(d).errorJ,0)
    }
    const last=a.energyJ
    advance(s,.02)
    assert.equal(a.energyJ,last)
    advance(s,.01)
    near(readEnergy(a).loadJ+readEnergy(b).loadJ,.6348)
  }
})

test('old saves start at zero, JSON reload continues the account, replacing a cell adds no fictitious energy',()=>{
  let s=world([build('m',steady,-16)])
  assert.deepEqual(readEnergy(device(s,'m')),{sourceJ:0,loadJ:0,storedJ:0,lossJ:0,errorJ:0})
  assert.equal(device(s,'m').energyJ,undefined)
  advance(s,.1)
  near(readEnergy(device(s,'m')).sourceJ,.09)
  s=JSON.parse(JSON.stringify(s))
  advance(s,.1)
  const d=device(s,'m')
  near(readEnergy(d).sourceJ,.18)
  delete d.chargeJ.b
  advance(s,.1)
  near(readEnergy(d).sourceJ,.27)
  near(readEnergy(d).storedJ,0)
  s.items.m={hidden:true}
  advance(s,.5)
  near(readEnergy(d).loadJ,.27)
})

test('real solar charging and short circuit keep the measured energy residual',()=>{
  const s=world([build('charge','add sun solar;power sun b',-16),build('short','wire b.plus b.minus',-12)])
  for(const t of s.things)device(s,t.id).chargeJ.b=1000
  advance(s,.1,{charge:{sun:{light:1}}})
  const charged=readEnergy(device(s,'charge')),short=readEnergy(device(s,'short'))
  near(charged.sourceJ,.378)
  near(charged.storedJ,.3402)
  near(charged.errorJ,.0378)
  near(short.sourceJ,5.4)
  near(short.errorJ,5.4)
  near(short.lossJ,0)
})
