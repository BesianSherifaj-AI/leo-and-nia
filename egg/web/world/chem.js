// Lumped chemistry cells in SI: water that freezes, melts, boils and condenses, dissolved salt,
// a cooking progress number and rust on wet iron. Pure; chem-live.js runs the pot on it.
//
// Who owns what. This file owns the phase, salt, iron and rust masses, cookAlpha and the
// enthalpy of a cell. A cell stores enthalpyJ, never a temperature: tempC is always derived.
//   heat.js           body temperatures. view.tempC is read before its tick, and that NEXT tick
//                     must apply heatSources exactly, over the same dt. One cell per body.
//   water.js, fluid.js  tank litres, rain and evaporation below boiling. waterRemovedKg is water
//                     they took from their litres; step takes it from the cell, so never do both.
//   materials-si.js   specific heats and densities of water, ice and iron.
//   machinePlant.js   d.celsius and wet(). wetFraction is an input here.
//   senses.js cook()  taste and raw, done or burnt. chem-live.js turns cookAlpha into its seconds.
//   material-data.js  how rust looks.
//
// Approximations: one temperature per cell, constant specific heats, plateaus at 0 and 100 C
// whatever the air pressure or salt, unlimited oxygen, no reaction heat from rust or cooking.
// Oxygen that joins the rust brings heat at CP_IRON, because rust is counted at CP_IRON.
// Every formula is exact over dt while the view is constant (the cooking integral to about
// 1e-11), so dt is never split. The one coupling left out within a step is the heat capacity
// of the oxygen that joins the rust.
// Later home: s.worldSim={version:1,chem:{cells:[...]}}.
import {dtMax} from './heat.js'
import {materialSI} from './materials-si.js'
import {waterDensity} from './water.js'

const iron=materialSI('iron'),ice=materialSI('ice')
export const T_MELT_C=0,T_BOIL_C=100
export const P_ATM_PA=101325 // standard atmosphere, exact
export const L_FUS_J_KG=333427 // IAPWS R10-06(2009), ice Ih at normal pressure, +-200 J/kg
export const L_VAP_J_KG=2256400 // NISTIR 5078 (IAPWS-95) saturation table at 100 C
export const CP_WATER=materialSI('water').specificHeatJkgK
export const CP_ICE=ice.specificHeatJkgK
export const CP_STEAM=1996 // ESTIMATE, mean from 100 to 200 C at 0.1 MPa: enthalpy rises about 199.7 kJ/kg there (from memory, unchecked)
export const CP_IRON=iron.specificHeatJkgK // group ESTIMATE, also used for rust
export const CP_SALT=864 // NIST WebBook, solid NaCl at 298 K: 50.50 J/(mol K) / 58.443 g/mol; ESTIMATE once dissolved
export const RHO_WATER=waterDensity,RHO_IRON=iron.density,RHO_ICE=ice.density
export const M_FE=.055845,M_FE2O3=.15969 // kg/mol, rounded standard atomic weights
export const RUST_PER_IRON=M_FE2O3/(2*M_FE) // 4 Fe + 3 O2 -> 2 Fe2O3; real rust also holds water
export const R_GAS=8.314462618 // J/(mol K), SI
export const COOK_ON_C=60 // ESTIMATE, teaching gate
export const COOK_EA_J_MOL=1e5 // ESTIMATE, inside the wide range reported for browning
export const COOK_K_100=1/60 // ESTIMATE, 1/s at 100 C
export const COOK_A=COOK_K_100*Math.exp(COOK_EA_J_MOL/(R_GAS*373.15))
export const RUST_UM_YEAR_WET=12 // ESTIMATE inside ISO 9223:2012 steel category C2, 1.3 to 25 um/a; a first-year rate, real rust slows over decades
export const SECONDS_PER_YEAR=31557600 // Julian year
export const DT_MAX=dtMax

const absoluteZeroC=-273.15
const masses=['iceKg','waterKg','steamKg','saltKg','ironKg','rustKg']
const known=new Set([...masses,'id','areaM2','cookAlpha','tempC','enthalpyJ'])
const within=(n,min,max,name)=>{
  if(!Number.isFinite(n)||n<min||n>max)throw RangeError('Invalid '+name)
  return n
}
const finite=(n,name)=>within(n,-Infinity,Infinity,name)
const atLeast=(n,min,name)=>within(n,min,Infinity,name)
const record=(o,name)=>{
  if(o===null||typeof o!=='object'||Array.isArray(o))throw TypeError('Expected '+name)
  return o
}
const sum=c=>masses.reduce((kg,k)=>kg+c[k],0)

// Enthalpy is 0 for everything at 0 C with the water liquid. Five stretches lie between four
// marks: ice, melting, liquid, boiling, steam. Salt, iron and rust only add sensible heat.
function curve(c){
  const kg=c.iceKg+c.waterKg+c.steamKg
  const dry=c.saltKg*CP_SALT+(c.ironKg+c.rustKg)*CP_IRON
  const boil=(dry+kg*CP_WATER)*T_BOIL_C
  return {kg,heat:[dry+kg*CP_ICE,0,dry+kg*CP_WATER,0,dry+kg*CP_STEAM],
    marks:[-kg*L_FUS_J_KG,0,boil,boil+kg*L_VAP_J_KG]}
}
function tempOf({heat,marks},h){
  if(!heat[0])return null
  if(h<marks[0])return T_MELT_C+(h-marks[0])/heat[0]
  if(h<=marks[1])return T_MELT_C
  if(h<marks[2])return Math.min(T_BOIL_C,h/heat[2])
  return h<=marks[3]?T_BOIL_C:T_BOIL_C+(h-marks[3])/heat[4]
}
// Phase masses follow from enthalpy alone.
function settle(c){
  const line=curve(c),{kg,marks}=line,h=finite(c.enthalpyJ,'enthalpyJ')
  const tempC=tempOf(line,h)
  if(tempC===null){if(h)throw RangeError('An empty cell holds no heat')}
  else atLeast(tempC,absoluteZeroC,'cell tempC')
  const share=(a,b)=>Math.max(0,Math.min(1,(h-a)/(b-a)))
  if(kg>0){
    const iceKg=kg*(1-share(marks[0],marks[1])),steamKg=kg*share(marks[2],marks[3])
    Object.assign(c,{iceKg,waterKg:kg-iceKg-steamKg,steamKg})
  }
  return c
}

function makeCell(input){
  for(const k of Object.keys(record(input,'a cell')))if(!known.has(k))throw RangeError('Unknown cell field '+k)
  if(typeof input.id!=='string'||!input.id)throw RangeError('Invalid cell id')
  const c={id:input.id}
  for(const k of masses)c[k]=atLeast(input[k]??0,0,k)
  c.areaM2=atLeast(input.areaM2??0,0,'areaM2')
  if(input.cookAlpha!==undefined)c.cookAlpha=within(input.cookAlpha,0,1,'cookAlpha')
  const {tempC:t,enthalpyJ}=input
  if(t===undefined){c.enthalpyJ=finite(enthalpyJ,'tempC or enthalpyJ');return settle(c)}
  atLeast(t,absoluteZeroC,'tempC')
  if(c.saltKg&&!(c.iceKg+c.waterKg+c.steamKg)&&(t===T_MELT_C||t===T_BOIL_C))throw RangeError('Salt alone has no melting or boiling point of water')
  if(c.iceKg&&t>T_MELT_C||c.waterKg&&(t<T_MELT_C||t>T_BOIL_C)||c.steamKg&&t<T_BOIL_C)throw RangeError('Phases do not exist at this tempC')
  c.enthalpyJ=(c.saltKg*CP_SALT+(c.ironKg+c.rustKg)*CP_IRON+c.waterKg*CP_WATER)*t+
    c.iceKg*(CP_ICE*t-L_FUS_J_KG)+
    c.steamKg*(CP_WATER*T_BOIL_C+L_VAP_J_KG+CP_STEAM*(t-T_BOIL_C))
  if(enthalpyJ!==undefined&&!(Math.abs(enthalpyJ-c.enthalpyJ)<=1e-9*Math.max(1,Math.abs(c.enthalpyJ))))throw RangeError('tempC and enthalpyJ disagree')
  return settle(c)
}

// A cell takes its phase masses with either tempC or enthalpyJ. cookAlpha is present only on food.
export function create({cells=[],joins=[]}={}){
  if(joins.length)throw RangeError('Cells join only through mix')
  cells=cells.map(makeCell)
  if(new Set(cells.map(c=>c.id)).size<cells.length)throw RangeError('Duplicate cell id')
  return {cells}
}
export function read(state,{id,total}={}){
  if(total)return {massKg:state.cells.reduce((n,c)=>n+sum(c),0),enthalpyJ:state.cells.reduce((n,c)=>n+c.enthalpyJ,0)}
  const c=state.cells.find(x=>x.id===id)
  return c&&{...c,tempC:tempOf(curve(c),c.enthalpyJ),massKg:sum(c)}
}

// Well mixed: masses and enthalpies add, temperature follows. Two foods count as equal portions.
export function mix(cellA,cellB){
  const a=makeCell(cellA),b=makeCell(cellB),c={id:a.id}
  for(const k of [...masses,'areaM2','enthalpyJ'])c[k]=a[k]+b[k]
  if((a.cookAlpha===undefined)!==(b.cookAlpha===undefined))throw RangeError('Food mixes only with food')
  if(a.cookAlpha!==undefined)c.cookAlpha=(a.cookAlpha+b.cookAlpha)/2
  return makeCell(c)
}
// An open vessel: steam leaves with its own enthalpy, all of it unless steamKg says less.
export function vent(from,steamKg){
  const c=makeCell(from),tempC=tempOf(curve(c),c.enthalpyJ)
  steamKg=within(steamKg??c.steamKg,0,c.steamKg,'steamKg')
  if(!steamKg)return {cell:c,steamKg:0,enthalpyJ:0}
  const enthalpyJ=steamKg*(CP_WATER*T_BOIL_C+L_VAP_J_KG+CP_STEAM*(tempC-T_BOIL_C))
  const left={...c,steamKg:c.steamKg-steamKg,enthalpyJ:c.enthalpyJ-enthalpyJ}
  if(!sum(left))left.enthalpyJ=0
  return {cell:settle(left),steamKg,enthalpyJ}
}

const cookRate=tempC=>COOK_A*Math.exp(-COOK_EA_J_MOL/(R_GAS*(tempC-absoluteZeroC)))
// Integral of f from a to b by three-point Gauss, halved until both halves agree with the whole.
// settleS is the time constant of f: the early part is always looked at on that scale.
function integral(f,a,b,settleS,depth=48){
  const gauss=(a,b)=>{
    const m=(a+b)/2,r=(b-a)/2,d=r*Math.sqrt(.6)
    return r*(5*f(m-d)+8*f(m)+5*f(m+d))/9
  }
  const m=(a+b)/2,whole=gauss(a,b),halves=gauss(a,m)+gauss(m,b)
  if(!depth||b-a<=settleS+a&&!(Math.abs(halves-whole)>1e-11*halves))return halves
  return integral(f,a,m,settleS,depth-1)+integral(f,m,b,settleS,depth-1)
}

// dH/dt = conductance*(body - cell) + powerW, solved stretch by stretch along the curve. The
// body cools by what it gives, unless bodyJK is Infinity. Within a stretch the heat flow decays
// at one constant pace, or stays constant at pace 0. Also returns the cooking dose of the path.
function exchange(c,bodyC,conductanceWK,powerW,bodyJK,dt){
  const line=curve(c),{heat,marks}=line,start=c.enthalpyJ
  let h=start,dose=0,left=dt
  if(!heat[0]){
    if(powerW)throw RangeError('An empty cell holds no heat')
    return {h,dose}
  }
  const flow=()=>finite(conductanceWK*(bodyC-(h-start)/bodyJK-tempOf(line,h))+powerW,'heat flow')
  const up=flow()>0
  for(let i=0;left>0&&i<=marks.length;i++){
    const watts=flow(),t=tempOf(line,h)
    if(!watts||watts>0!==up)break
    const at=up?marks.findIndex(m=>h<m):marks.findLastIndex(m=>h>m)
    const C=heat[at<0?(up?4:0):up?at:at+1]
    const pace=conductanceWK*((C&&1/C)+1/bodyJK)
    const secondsTo=joules=>{
      if(!pace)return joules/watts
      const share=joules*pace/watts
      return share<1?-Math.log1p(-share)/pace:Infinity
    }
    const joulesAt=s=>pace?watts/pace*-Math.expm1(-pace*s):watts*s
    const seconds=at<0?Infinity:secondsTo(marks[at]-h),s=Math.min(left,seconds)
    if(c.cookAlpha!==undefined){
      const tempAt=s=>C?t+joulesAt(s)/C:t
      const gate=()=>Math.min(s,secondsTo((COOK_ON_C-t)*C))
      const from=t>=COOK_ON_C?0:tempAt(s)>=COOK_ON_C?gate():s
      const to=tempAt(s)>=COOK_ON_C?s:t>=COOK_ON_C?gate():s
      if(to>from)dose+=integral(s=>cookRate(tempAt(s)),from,to,C&&pace?1/pace:Infinity)
    }
    if(seconds>left)return {h:h+joulesAt(left),dose}
    h=marks[at]
    left-=seconds
  }
  // Nothing flows any more.
  const t=tempOf(line,h)
  if(c.cookAlpha!==undefined&&t>=COOK_ON_C)dose+=cookRate(t)*left
  return {h,dose}
}

// view, each a record by cell id: tempC of the heat body (required),
// conductanceWK between body and cell (default 0: no exchange), heatCapacityJK of that body
// (left out: a bath that never changes, such as the air; give it for every body of heat.js, or a
// small one is charged more than it holds), heatInJ already paid for by somebody else over this
// dt (a burner under a finite body heats that body in heat.js instead), wetFraction 0..1,
// waterRemovedKg of liquid, which leaves at the start of the step with its sensible heat only.
// heatJ is what the cell took from its heat body, and heatSources charges the body for it.
// Steam stays in the cell, as under a lid. An open pan calls vent after every step and adds what
// vent returns to massOutKg and enthalpyOutJ.
export function step(state,view,dt){
  atLeast(dt,0,'dt')
  if(!Number.isSafeInteger(Math.ceil(dt/DT_MAX)))throw RangeError('Chemistry step is too long')
  const next=create(state),ids=new Set(next.cells.map(c=>c.id))
  const temps=record(record(view,'a view').tempC,'view.tempC')
  const inputs={}
  for(const k of ['conductanceWK','heatCapacityJK','heatInJ','wetFraction','waterRemovedKg']){
    inputs[k]=record(view[k]??{},'view.'+k)
    for(const [id,n] of Object.entries(inputs[k])){
      if(!ids.has(id))throw RangeError('Unknown cell in view.'+k)
      within(n,k==='heatInJ'?-Infinity:k==='heatCapacityJK'?Number.MIN_VALUE:0,k==='wetFraction'?1:Infinity,k)
    }
  }
  const tempC={},heatJ={},heatSources=[]
  const books={massInKg:0,massOutKg:0,massStoredKg:0,enthalpyInJ:0,enthalpyOutJ:0,enthalpyStoredJ:0}
  const pay=joules=>{if(joules>=0)books.enthalpyInJ+=joules;else books.enthalpyOutJ-=joules}
  for(const c of next.cells){
    const {id}=c,bodyC=atLeast(temps[id],absoluteZeroC,'view.tempC of '+id)
    const heatInJ=inputs.heatInJ[id]??0,before=c.enthalpyJ,beforeKg=sum(c)
    const removedKg=within(inputs.waterRemovedKg[id]??0,0,c.waterKg,'waterRemovedKg of '+id)
    if(dt===0&&(heatInJ||removedKg))throw RangeError('Heat and removed water need a duration')
    heatJ[id]=0
    if(dt>0){
      const k=inputs.conductanceWK[id]??0
      const bodyJK=inputs.heatCapacityJK[id]??Infinity
      if(k&&heatInJ&&bodyJK<Infinity)throw RangeError('Give heatInJ to the heat body, not past it')
      if(removedKg){
        const tookJ=removedKg*CP_WATER*tempOf(curve(c),before)
        c.waterKg-=removedKg;c.enthalpyJ=sum(c)?before-tookJ:0
        books.massOutKg+=removedKg;books.enthalpyOutJ+=tookJ
        settle(c)
      }
      const held=c.enthalpyJ,{h,dose}=exchange(c,bodyC,k,heatInJ/dt,bodyJK,dt)
      c.enthalpyJ=finite(h,'enthalpyJ')
      if(k)heatJ[id]=h-held-heatInJ
      if(heatJ[id])heatSources.push({id,powerW:finite(-heatJ[id]/dt,'powerW')})
      pay(heatInJ);pay(heatJ[id])
      settle(c)
      if(dose)c.cookAlpha=1-(1-c.cookAlpha)*Math.exp(-dose)
      const depthM=RUST_UM_YEAR_WET*1e-6*(inputs.wetFraction[id]??0)*(dt/SECONDS_PER_YEAR)
      const lossKg=Math.min(c.ironKg,depthM*c.areaM2*RHO_IRON)
      if(lossKg>0){
        // Oxygen joins at the temperature of the cell, so rusting alone does not change it.
        const oxygenKg=lossKg*(RUST_PER_IRON-1),broughtJ=oxygenKg*CP_IRON*tempOf(curve(c),c.enthalpyJ)
        c.ironKg-=lossKg;c.rustKg+=lossKg*RUST_PER_IRON;c.enthalpyJ+=broughtJ
        books.massInKg+=oxygenKg;pay(broughtJ)
        settle(c)
      }
    }
    tempC[id]=tempOf(curve(c),c.enthalpyJ)
    books.massStoredKg+=sum(c)-beforeKg
    books.enthalpyStoredJ+=c.enthalpyJ-before
  }
  for(const n of Object.values(books))finite(n,'chemistry book')
  return {state:next,tempC,heatJ,heatSources,massKg:read(next,{total:true}).massKg,books}
}
