import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as chem from '../web/world/chem.js'
import * as heat from '../web/world/heat.js'
import {materialSI} from '../web/world/materials-si.js'
import {waterDensity} from '../web/world/water.js'

const {create,step,read,mix,vent,L_FUS_J_KG,L_VAP_J_KG,RUST_PER_IRON}=chem
const close=(got,want,tolerance)=>assert.ok(Math.abs(got-want)<=tolerance,got+' vs '+want)
const cell=(tempC,more={})=>({id:'pot',tempC,...more})
const one=(tempC,more)=>create({cells:[cell(tempC,more)]})
const family=c=>c.iceKg+c.waterKg+c.steamKg
const pot=state=>read(state,{id:'pot'})
// Joules paid by somebody else, such as a burner.
const warm=(state,heatInJ,dt=.1)=>step(state,{tempC:{pot:pot(state).tempC},heatInJ:{pot:heatInJ}},dt)
function closed({books:b}){
  const moved=Math.max(1,b.enthalpyInJ+b.enthalpyOutJ)
  close(b.enthalpyStoredJ,b.enthalpyInJ-b.enthalpyOutJ,1e-9*moved)
  close(b.massStoredKg,b.massInKg-b.massOutKg,1e-12)
}

test('constants come from the files that already own them, latent heats from the textbook',()=>{
  assert.equal(chem.CP_WATER,materialSI('water').specificHeatJkgK)
  assert.equal(chem.CP_ICE,materialSI('ice').specificHeatJkgK)
  assert.equal(chem.CP_IRON,materialSI('iron').specificHeatJkgK)
  assert.equal(chem.RHO_IRON,materialSI('iron').density)
  assert.equal(chem.RHO_WATER,waterDensity)
  assert.equal(chem.DT_MAX,heat.dtMax)
  close(L_FUS_J_KG,333400,200)
  close(L_VAP_J_KG,2256e3,1000)
  close(RUST_PER_IRON,1.4297,1e-4)
})

test('melting 1 kg of ice takes 333.4 kJ and holds 0 C until the last of it is gone',()=>{
  const ice=one(0,{iceKg:1})
  const half=warm(ice,.5*L_FUS_J_KG),c=pot(half.state)
  close(c.iceKg,.5,1e-9);close(c.waterKg,.5,1e-9);close(c.tempC,0,1e-9);closed(half)
  const done=pot(warm(half.state,.5*L_FUS_J_KG).state)
  close(done.iceKg,0,1e-9);close(done.tempC,0,1e-9);close(family(done),1,1e-12)
  close(pot(warm(one(0,{waterKg:1}),4180).state).tempC,1,1e-6)
  const through=pot(warm(ice,L_FUS_J_KG+4180).state)
  close(through.tempC,1,1e-6);assert.equal(through.iceKg,0)
  close(pot(warm(one(-10,{iceKg:1}),21000).state).tempC,0,1e-9)
})

test('freezing gives the same heat back',()=>{
  const start=one(5,{waterKg:1}),r=warm(start,-(5*4180+L_FUS_J_KG+2100*3))
  close(pot(r.state).tempC,-3,1e-6);close(pot(r.state).iceKg,1,1e-12);closed(r)
  const back=pot(warm(r.state,5*4180+L_FUS_J_KG+2100*3).state)
  close(back.tempC,5,1e-6);close(back.waterKg,1,1e-12)
})

test('boiling 1 kg of water away from 20 C takes about 2.59 MJ, and steam condenses back',()=>{
  const start=one(20,{waterKg:1}),need=80*4180+2256400
  close(need,2.59e6,1e4)
  const little=pot(warm(start,80*4180+.1*L_VAP_J_KG).state)
  close(little.steamKg,.1,1e-9);close(little.tempC,100,1e-9);close(family(little),1,1e-12)
  const r=warm(start,need),all=pot(r.state)
  close(all.steamKg,1,1e-9);close(all.tempC,100,1e-6);closed(r)
  close(pot(warm(r.state,chem.CP_STEAM*10).state).tempC,110,1e-6)
  const back=pot(warm(r.state,-need).state)
  close(back.waterKg,1,1e-12);close(back.tempC,20,1e-6)
})

test('vented steam leaves with its mass and enthalpy accounted for',()=>{
  const boiling=warm(one(100,{waterKg:1}),.25*L_VAP_J_KG).state.cells[0]
  const all=vent(boiling),part=vent(boiling,.1)
  close(all.steamKg,.25,1e-9);close(family(all.cell),.75,1e-12)
  close(all.enthalpyJ,.25*(418000+L_VAP_J_KG),1e-3)
  close(all.cell.enthalpyJ+all.enthalpyJ,boiling.enthalpyJ,1e-6)
  close(all.cell.waterKg,.75,1e-9);assert.equal(read({cells:[all.cell]},{id:'pot'}).tempC,100)
  close(part.cell.steamKg,.15,1e-9)
  assert.throws(()=>vent(boiling,.3),RangeError)
  const empty=vent(create({cells:[cell(120,{steamKg:1})]}).cells[0]).cell
  assert.equal(family(empty),0);assert.equal(pot({cells:[empty]}).tempC,null)
})

test('mixing adds mass and enthalpy, never averages temperature over ice',()=>{
  const joined=(a,b)=>{
    const [x,y]=create({cells:[{id:'a',...a},{id:'b',...b}]}).cells,m=mix(x,y)
    close(m.enthalpyJ,x.enthalpyJ+y.enthalpyJ,1e-6)
    return read({cells:[m]},{id:'a'})
  }
  close(joined({tempC:80,waterKg:1},{tempC:20,waterKg:1}).tempC,50,1e-9)
  close(joined({tempC:80,waterKg:3},{tempC:20,waterKg:1}).tempC,65,1e-9)
  const cold=joined({tempC:0,iceKg:1},{tempC:80,waterKg:1})
  close(cold.tempC,(80*4180-L_FUS_J_KG)/8360,1e-9);assert.ok(cold.tempC<40)
  const slush=joined({tempC:0,iceKg:1},{tempC:20,waterKg:1})
  assert.equal(slush.tempC,0);close(slush.waterKg,1+20*4180/L_FUS_J_KG,1e-9);close(family(slush),2,1e-12)
  const salted=joined({tempC:20,waterKg:1,saltKg:.01},{tempC:20,waterKg:1})
  close(salted.saltKg,.01,1e-15);close(family(salted),2,1e-15);close(salted.tempC,20,1e-9)
  close(joined({tempC:20,waterKg:1,cookAlpha:.2},{tempC:20,waterKg:1,cookAlpha:.6}).cookAlpha,.4,1e-12)
  assert.throws(()=>joined({tempC:20,waterKg:1,cookAlpha:.2},{tempC:20,waterKg:1}),RangeError)
})

test('a heat body drives the cell only through a stated conductance and pays for it next tick',()=>{
  const view={tempC:{pot:10},conductanceWK:{pot:50}},ice=one(0,{iceKg:1})
  const r=step(ice,view,1)
  close(r.heatJ.pot,500,1e-9);close(pot(r.state).waterKg,500/L_FUS_J_KG,1e-12);assert.equal(r.tempC.pot,0)
  assert.deepEqual(r.heatSources.map(s=>s.id),['pot']);close(r.heatSources[0].powerW,-500,1e-9);closed(r)
  // Long contact ends at the body temperature and never passes it.
  for(const tempC of [-30,10,100,150]){
    const end=step(ice,{tempC:{pot:tempC},conductanceWK:{pot:50}},1e7)
    close(end.tempC.pot,tempC,1e-6);closed(end)
  }
  // Newton cooling of plain water.
  const cool=step(one(80,{waterKg:1}),{tempC:{pot:20},conductanceWK:{pot:10}},100)
  close(cool.tempC.pot,20+60*Math.exp(-1000/4180),1e-9);assert.ok(cool.heatSources[0].powerW>0)
  const alone=step(ice,{tempC:{pot:10}},1)
  assert.equal(alone.heatJ.pot,0);assert.deepEqual(alone.heatSources,[])
})

test('the heat book next door closes on the reported source, and both books agree',()=>{
  const r=step(one(0,{iceKg:1}),{tempC:{pot:60},conductanceWK:{pot:20}},.1)
  const pan=heat.create({bodies:[{id:'pot',heatCapacityJK:500,tempC:60}],sources:r.heatSources})
  const h=heat.step(pan,null,.1),moved=h.inJ+h.outJ
  assert.ok(moved>0)
  close(h.storedJ,h.inJ-h.outJ,1e-6*moved);close(h.storedJ,-r.heatJ.pot,1e-6*moved)
})

test('cooking moves only above its gate and follows the teaching rate',()=>{
  const food=tempC=>one(tempC,{waterKg:1,cookAlpha:0})
  const at=(tempC,dt)=>pot(step(food(tempC),{tempC:{pot:tempC}},dt).state).cookAlpha
  assert.equal(at(20,3600),0);assert.equal(at(59.99,3600),0)
  close(at(100,60),1-Math.exp(-1),1e-9)
  assert.ok(at(60,60)>0&&at(60,60)<at(80,60)&&at(80,60)<at(100,60))
  assert.ok(at(100,1e6)<=1)
  assert.equal(Object.hasOwn(pot(step(one(100,{waterKg:1}),{tempC:{pot:100}},60).state),'cookAlpha'),false)
})

test('iron rusts only when wet, by the stated estimate, with oxygen as the only mass gained',()=>{
  const iron=one(20,{ironKg:1,areaM2:.01}),day=86400
  const go=(wet,dt=day)=>step(iron,{tempC:{pot:20},...(wet===undefined?{}:{wetFraction:{pot:wet}})},dt)
  assert.equal(pot(go().state).ironKg,1);assert.equal(pot(go(0).state).rustKg,0)
  const r=go(1),c=pot(r.state),loss=12e-6*.01*7870*(day/31557600)
  close(1-c.ironKg,loss,1e-12);close(c.rustKg,loss*RUST_PER_IRON,1e-12)
  close(r.books.massInKg,loss*(RUST_PER_IRON-1),1e-12);closed(r);close(c.tempC,20,1e-9)
  close(1-pot(go(.5).state).ironKg,loss/2,1e-12)
  const gone=pot(go(1,31557600*1e5).state)
  assert.equal(gone.ironKg,0);close(gone.rustKg,RUST_PER_IRON,1e-12)
})

test('water another file already removed is not removed again',()=>{
  const r=step(one(100,{waterKg:1}),{tempC:{pot:100},waterRemovedKg:{pot:.1}},.1)
  close(family(pot(r.state)),1,1e-12);assert.equal(r.books.massOutKg,0)
})

test('one long step equals many short ones, through every change of phase',()=>{
  const start=one(-20,{iceKg:.01,ironKg:.05,saltKg:.0001,areaM2:.01,cookAlpha:0})
  const view={tempC:{pot:180},conductanceWK:{pot:2},heatInJ:{pot:0},wetFraction:{pot:.7}}
  for(const total of [1,20,60,200,400]){
    const whole=step(start,{...view,heatInJ:{pot:300}},total),n=total*10
    let state=start,heatJ=0
    for(let i=0;i<n;i++){
      const r=step(state,{...view,heatInJ:{pot:300/n}},total/n)
      state=r.state;heatJ+=r.heatJ.pot
    }
    const a=pot(whole.state),b=pot(state)
    for(const k of ['iceKg','waterKg','steamKg','ironKg','rustKg','cookAlpha'])close(b[k],a[k],1e-9)
    close(b.tempC,a.tempC,1e-6);closed(whole)
    // Oxygen joining the rust changes the heat capacity by parts in a billion.
    close(heatJ,whole.heatJ.pot,1e-8*Math.abs(whole.heatJ.pot))
  }
})

test('state is plain data: reload continues the same, input is not changed',()=>{
  const start=one(0,{iceKg:.4,waterKg:.6,ironKg:.1,areaM2:.02,cookAlpha:.1})
  const view={tempC:{pot:70},conductanceWK:{pot:30},wetFraction:{pot:1}}
  const frozen=JSON.stringify(start),viewText=JSON.stringify(view)
  const a=step(start,view,5),b=step(JSON.parse(frozen),view,5)
  assert.deepEqual(b,a);assert.equal(JSON.stringify(start),frozen);assert.equal(JSON.stringify(view),viewText)
  assert.deepEqual(JSON.parse(JSON.stringify(a.state)),a.state)
  assert.deepEqual(create(a.state),a.state)
  const rest=step(start,view,0)
  assert.deepEqual(rest.state,start);assert.equal(rest.heatJ.pot,0);assert.deepEqual(rest.heatSources,[])
})

test('create recovers phases from enthalpy and read reports totals',()=>{
  const c=pot(create({cells:[{id:'pot',waterKg:2,enthalpyJ:-L_FUS_J_KG}]}))
  close(c.iceKg,1,1e-12);close(c.waterKg,1,1e-12);assert.equal(c.tempC,0)
  const state=create({cells:[cell(20,{waterKg:1}),{id:'b',tempC:30,waterKg:2}]})
  const total=read(state,{total:true})
  close(total.massKg,3,1e-12);close(total.enthalpyJ,4180*80,1e-6)
  assert.equal(read(state,{id:'nobody'}),undefined)
  assert.equal(Object.hasOwn(state.cells[0],'tempC'),false)
})

test('bad input is refused, never turned into a success',()=>{
  const bad=f=>assert.throws(f,e=>e instanceof RangeError||e instanceof TypeError)
  for(const n of [NaN,Infinity,-Infinity,-1]){
    for(const k of ['iceKg','waterKg','steamKg','saltKg','ironKg','rustKg','areaM2','cookAlpha'])bad(()=>one(20,{waterKg:1,[k]:n}))
    const s=one(20,{waterKg:1})
    for(const k of ['conductanceWK','wetFraction','waterRemovedKg'])bad(()=>step(s,{tempC:{pot:20},[k]:{pot:n}},1))
    bad(()=>step(s,{tempC:{pot:20}},n))
  }
  for(const n of [NaN,Infinity,-274]){bad(()=>one(n,{iceKg:1}));bad(()=>step(one(20,{waterKg:1}),{tempC:{pot:n}},1))}
  const s=one(20,{waterKg:1})
  bad(()=>one(20,{waterKg:1,cookAlpha:1.1}));bad(()=>one(20,{waterKg:1,sugarKg:1}))
  bad(()=>create({cells:[cell(20,{waterKg:1}),cell(20,{waterKg:1})]}));bad(()=>create({cells:[{id:'',tempC:1,waterKg:1}]}))
  bad(()=>create({cells:[null]}));bad(()=>create({cells:[cell(20,{waterKg:1})],joins:[{}]}))
  bad(()=>one(20,{iceKg:1}));bad(()=>one(-5,{waterKg:1}));bad(()=>one(50,{steamKg:1}));bad(()=>one(120,{waterKg:1}))
  bad(()=>create({cells:[{id:'pot',waterKg:1}]}));bad(()=>one(20,{waterKg:1,enthalpyJ:5}))
  bad(()=>step(s,{tempC:{}},1));bad(()=>step(s,undefined,1))
  bad(()=>step(s,{tempC:{pot:20},wetFraction:{pot:1.1}},1));bad(()=>step(s,{tempC:{pot:20},heatInJ:{typo:5}},1))
  bad(()=>step(s,{tempC:{pot:20},heatInJ:{pot:NaN}},1));bad(()=>step(s,{tempC:{pot:20},heatInJ:{pot:5}},0))
  bad(()=>step(s,{tempC:{pot:20}},1e300));bad(()=>warm(s,-1e9))
})
