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

test('water another file took leaves once, with its own heat, and both books say so',()=>{
  const gone=(tempC,more,kg)=>step(one(tempC,more),{tempC:{pot:tempC},waterRemovedKg:{pot:kg}},.1)
  for(const [tempC,more] of [[100,{waterKg:1}],[20,{waterKg:1}],[0,{iceKg:.5,waterKg:.5}],[100,{waterKg:.6,steamKg:.4,saltKg:.02}]]){
    const r=gone(tempC,more,.1),c=pot(r.state)
    close(c.waterKg,more.waterKg-.1,1e-12);close(c.iceKg,more.iceKg??0,1e-12);close(c.steamKg,more.steamKg??0,1e-12)
    close(c.tempC,tempC,1e-9);closed(r)
    close(r.books.massOutKg,.1,1e-15);close(r.books.enthalpyOutJ,.1*4180*tempC,1e-9)
    assert.equal(r.heatJ.pot,0);assert.deepEqual(r.heatSources,[])
  }
  const empty=pot(gone(37,{waterKg:.3},.3).state)
  assert.equal(empty.massKg,0);assert.equal(empty.enthalpyJ,0)
  // Only liquid can be taken, never more than is there, and not in no time.
  for(const [tempC,more] of [[20,{waterKg:.05}],[-5,{iceKg:1}],[120,{steamKg:1}]])assert.throws(()=>gone(tempC,more,.1),RangeError)
  assert.throws(()=>step(one(20,{waterKg:1}),{tempC:{pot:20},waterRemovedKg:{pot:.1}},0),RangeError)
  // It goes at the start of the step, so a split step takes it in the first part.
  const start=one(20,{waterKg:1}),view={tempC:{pot:90},conductanceWK:{pot:40}},take={...view,waterRemovedKg:{pot:.1}}
  let state=step(start,take,1).state
  for(let i=1;i<10;i++)state=step(state,view,1).state
  const whole=pot(step(start,take,10).state)
  close(pot(state).enthalpyJ,whole.enthalpyJ,1e-6);close(pot(state).waterKg,.9,1e-12);close(whole.waterKg,.9,1e-12)
})

test('a small heat body never pays more heat than it holds',()=>{
  // One tick of both files: chemistry first, its bill in the heat tick that follows.
  const tick=(state,tempC,heatCapacityJK,k,dt)=>{
    const r=step(state,{tempC:{pot:tempC},heatCapacityJK:{pot:heatCapacityJK},conductanceWK:{pot:k}},dt)
    const h=heat.step(heat.create({bodies:[{id:'pot',heatCapacityJK,tempC}],sources:r.heatSources}),null,dt)
    const moved=Math.max(1,Math.abs(r.heatJ.pot))
    close(-h.storedJ,r.heatJ.pot,1e-6*moved);closed(r)
    return {state:r.state,tempC:heat.read(h.state,'pot').tempC,heatJ:r.heatJ.pot}
  }
  const cold=one(20,{waterKg:1}),r=tick(cold,80,1,100,.1),middle=(80+20*4180)/4181
  close(r.tempC,middle+(80-middle)*Math.exp(-10*4181/4180),1e-9)
  // However good the contact, both end at the shared temperature and pass no mark on the way.
  for(const k of [100,1e9]){
    const end=tick(cold,80,1,k,1e4)
    close(end.tempC,middle,1e-8);close(pot(end.state).tempC,middle,1e-9)
  }
  const slush=tick(one(0,{iceKg:1}),50,100,20,1e4)
  close(slush.tempC,0,1e-9);close(pot(slush.state).waterKg,5000/L_FUS_J_KG,1e-9)
  // The other way round: a hot cell cannot overheat a small body.
  const hot=tick(one(100,{waterKg:.01,steamKg:.01}),0,100,50,1e4)
  close(hot.tempC,pot(hot.state).tempC,1e-8);assert.ok(hot.tempC<=100)
  // One step equals many when the body temperature is carried along.
  for(const [first,tempC] of [[one(-20,{iceKg:.01,cookAlpha:0}),600],[one(110,{steamKg:.01,cookAlpha:0}),-60]]){
    const whole=tick(first,tempC,90,2,200)
    let part={state:first,tempC}
    for(let i=0;i<400;i++)part=tick(part.state,part.tempC,90,2,.5)
    const a=pot(whole.state),b=pot(part.state)
    for(const key of ['iceKg','waterKg','steamKg','cookAlpha'])close(b[key],a[key],1e-9)
    close(b.tempC,a.tempC,1e-6);close(part.tempC,whole.tempC,1e-6)
  }
  const both=heatCapacityJK=>step(cold,{tempC:{pot:80},heatCapacityJK:{pot:heatCapacityJK},conductanceWK:{pot:1}},1)
  for(const n of [0,-1,NaN,Infinity])assert.throws(()=>both(n),RangeError)
  // A burner under a pan heats the pan in heat.js, not the cell past it.
  assert.throws(()=>step(cold,{tempC:{pot:80},heatCapacityJK:{pot:9},conductanceWK:{pot:1},heatInJ:{pot:5}},1),RangeError)
})

test('food cooks by its own temperature, not by the pan',()=>{
  const food=tempC=>one(tempC,{waterKg:1,cookAlpha:0}),alpha=r=>pot(r.state).cookAlpha
  const rate=tempC=>chem.COOK_A*Math.exp(-chem.COOK_EA_J_MOL/(chem.R_GAS*(tempC+273.15)))
  assert.equal(alpha(step(food(20),{tempC:{pot:100}},60)),0)
  // Cold food in a hot pan has not begun after a second; hot food in cold air goes on.
  assert.equal(alpha(step(food(20),{tempC:{pot:250},conductanceWK:{pot:10}},1)),0)
  close(alpha(step(food(90),{tempC:{pot:20}},60)),-Math.expm1(-60*rate(90)),1e-9)
  // Water holds the food at 100 C over any pan.
  close(alpha(step(food(100),{tempC:{pot:250},conductanceWK:{pot:10}},60)),-Math.expm1(-1),1e-9)
  // The dose follows the whole path: an independent fine sum over warming, and uneven splits.
  const view={tempC:{pot:95},conductanceWK:{pot:20}},dt=900,n=2e5
  let sum=0
  for(let i=0;i<n;i++){
    const t=95-75*Math.exp(-20/4180*(i+.5)*dt/n)
    if(t>=60)sum+=rate(t)*dt/n
  }
  const whole=alpha(step(food(20),view,dt))
  close(whole,-Math.expm1(-sum),1e-6)
  let state=food(20)
  for(const part of [1,2,3,170,24,300,.5,399.5])state=step(state,view,part).state
  close(pot(state).cookAlpha,whole,1e-9)
  // A short warm-up is not lost in a long wait, heating without a body counts, and so does cooling.
  const quick={tempC:{pot:62},conductanceWK:{pot:4180}},long=alpha(step(food(20),quick,1000))
  state=food(20)
  for(let i=0;i<1000;i++)state=step(state,quick,1).state
  close(long,pot(state).cookAlpha,1e-9)
  for(const [from,heatInJ] of [[20,80*4180+1e5],[100,-80*4180]]){
    const once=alpha(warm(food(from),heatInJ,600))
    state=food(from)
    for(let i=0;i<60;i++)state=warm(state,heatInJ/60,10).state
    assert.ok(once>.01);close(pot(state).cookAlpha,once,1e-9)
  }
})

test('an open pan vents after the step, and the two books together close',()=>{
  const start=one(100,{waterKg:1}),r=warm(start,L_VAP_J_KG),out=vent(r.state.cells[0])
  close(pot(r.state).steamKg,1,1e-9);assert.equal(family(out.cell),0);close(out.steamKg,1,1e-9)
  close(out.enthalpyJ,418000+L_VAP_J_KG,1e-3)
  close(r.books.enthalpyStoredJ-out.enthalpyJ+start.cells[0].enthalpyJ,out.cell.enthalpyJ,1e-3)
  // Nothing is left to heat: no steam at 110 C out of an empty pan.
  assert.throws(()=>step({cells:[out.cell]},{tempC:{pot:100},heatInJ:{pot:chem.CP_STEAM*10}},.1),RangeError)
  const dry=step({cells:[out.cell]},{tempC:{pot:200},conductanceWK:{pot:10}},1)
  assert.equal(dry.tempC.pot,null);assert.equal(dry.heatJ.pot,0)
})

test('salt counts in a mix by its labelled heat capacity',()=>{
  const [a,b]=create({cells:[{id:'a',tempC:80,waterKg:1},{id:'b',tempC:20,waterKg:1,saltKg:.1}]}).cells
  const want=cp=>(80*4180+20*(4180+.1*cp))/(8360+.1*cp),got=read({cells:[mix(a,b)]},{id:'a'}).tempC
  close(got,want(chem.CP_SALT),1e-9);assert.ok(got<50)
  close(want(880)-want(864),-.0057,2e-4)
})

test('solid salt has the heat capacity NIST tabulates',()=>{
  close(chem.CP_SALT,50.5/.058443,1)
})

test('salt alone cannot be asked for at a melting or boiling point of water',()=>{
  for(const tempC of [chem.T_MELT_C,chem.T_BOIL_C])assert.throws(()=>one(tempC,{saltKg:.1}),RangeError)
  close(pot(one(20,{saltKg:.1})).tempC,20,1e-12);close(pot(one(150,{saltKg:.1})).tempC,150,1e-12)
  // Salt left behind by a pan boiled dry is at 100 C by its enthalpy, and stays usable.
  const left=vent(create({cells:[cell(100,{steamKg:1,saltKg:.1})]}).cells[0]).cell
  close(pot(step({cells:[left]},{tempC:{pot:100}},1).state).tempC,100,1e-6)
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
