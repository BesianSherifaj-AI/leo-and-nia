// What leaves the hopper is what the printer head prints.
import test from 'node:test'
import assert from 'node:assert/strict'
import {checkAssembly,device,runDevices,setControl} from '../web/circuits.js'
import {sheet,lines} from '../web/sheet.js'
function world(text,expected=[]){
  const data={size:'big',parts:[],links:[]}
  for(const q of sheet(lines(text))){
    if(q.op==='add')data.parts.push({...q})
    else if(q.op==='connect')data.links.push({a:q.a,b:q.b})
  }
  const {parts,links,faults}=checkAssembly(data)
  assert.deepEqual(faults.map(f=>f.part+' '+f.code),expected)
  const s={time:0,people:{},items:{},sky:{hour:12},grid:{cells:{},shots:[]},things:[{v:2,id:'m',x:-16,y:0,z:4,yaw:0,size:'big',done:parts.length,parts,links}]}
  device(s,'m').chargeJ.b=1e6
  return s
}
function run(s,seconds){
  for(let i=0;i<Math.round(seconds*10);i++){s.time+=.1;runDevices(s,.1)}
  return device(s,'m')
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' is not '+b)
test('the hopper loses exactly what the head prints',()=>{
  const d=run(world('add b battery;add h hopper;add p printerHead;power b h p'),5)
  near(d.signals.p.printedG,1.6)
  near(240-d.grams.h,d.signals.p.printedG)
  near(d.signals.h.grams,d.grams.h)
})
test('two heads on one hopper share its stock',()=>{
  const d=run(world('add b battery;add h hopper;add p printerHead;add q printerHead;power b h p q'),5)
  assert.ok(d.signals.q.printedG>0)
  near(240-d.grams.h,d.signals.p.printedG+d.signals.q.printedG)
})
test('a hopper keeps its grams while no powered head draws',()=>{
  near(run(world('add b battery;add h hopper;add p printerHead;power b h',['p open']),2).grams.h,240)
  near(run(world('add b battery;add h hopper;power b h'),2).grams.h,240)
})
test('a switched hopper feeds only while it is on, and an almost empty one prints its rest',()=>{
  const s=world('add b battery;add h hopper;add p printerHead;add k switch;power b h p k;connect k to h')
  setControl(s,'m','k',0);near(run(s,2).grams.h,240)
  setControl(s,'m','k',1);const d=run(s,2),printed=d.signals.p.printedG
  assert.ok(printed>0);near(240-d.grams.h,printed)
  d.grams.h=.1
  run(s,3);near(d.grams.h,0);near(d.signals.p.printedG-printed,.1);assert.ok(d.grams.h>=0)
  assert.ok(d.faults.some(f=>f.code==='feed'))
})
