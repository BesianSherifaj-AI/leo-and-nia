// Lumped chemistry cells in SI: water that freezes, melts, boils and condenses, dissolved salt,
// a cooking progress number and rust on wet iron. Pure; nothing calls it yet.
//
// Who owns what. This file owns the phase, salt, iron and rust masses, cookAlpha and the
// enthalpy of a cell. A cell stores enthalpyJ, never a temperature: tempC is always derived.
//   heat.js           body temperatures. view.tempC is read, heatSources go to its NEXT tick.
//   water.js, fluid.js  tank litres, rain and evaporation below boiling. waterRemovedKg is water
//                     they already took; pass the cell net of it, it is not taken twice.
//   materials-si.js   specific heats and densities of water, ice and iron.
//   machinePlant.js   d.celsius and wet(). wetFraction is an input here.
//   senses.js cook()  taste and raw, done or burnt. Nothing reads cookAlpha yet.
//   material-data.js  how rust looks.
//
// Approximations: one temperature per cell, constant specific heats, plateaus at 0 and 100 C
// whatever the air pressure or salt, unlimited oxygen, no reaction heat from rust or cooking.
// Every formula is exact over dt while the view is constant, so dt is never split. The one
// coupling left out within a step is the heat capacity of the oxygen that joins the rust.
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
export const CP_STEAM=1996 // mean from 100 to 200 C at 0.1 MPa, NISTIR 5078 gives about 1997
export const CP_IRON=iron.specificHeatJkgK // group ESTIMATE, also used for rust
export const CP_SALT=880 // ESTIMATE, solid NaCl near room temperature
export const RHO_WATER=waterDensity,RHO_IRON=iron.density,RHO_ICE=ice.density
export const M_FE=.055845,M_FE2O3=.15969 // kg/mol, rounded standard atomic weights
export const RUST_PER_IRON=M_FE2O3/(2*M_FE) // 4 Fe + 3 O2 -> 2 Fe2O3; real rust also holds water
export const R_GAS=8.314462618 // J/(mol K), SI
export const COOK_ON_C=60 // ESTIMATE, teaching gate
export const COOK_EA_J_MOL=1e5 // ESTIMATE, inside the wide range reported for browning
export const COOK_K_100=1/60 // ESTIMATE, 1/s at 100 C
export const COOK_A=COOK_K_100*Math.exp(COOK_EA_J_MOL/(R_GAS*373.15))
export const RUST_UM_YEAR_WET=12 // ESTIMATE inside ISO 9223:2012 steel category C2, 1.3 to 25 um/a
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

// dH/dt = conductance*(bathC - tempC) + powerW, solved stretch by stretch along the curve.
// Constant power only shifts the temperature the cell is heading for.
function exchange(c,bathC,conductanceWK,powerW,dt){
  const line=curve(c),{heat,marks}=line
  let h=c.enthalpyJ
  if(!conductanceWK)return h+powerW*dt
  if(!heat[0]){
    if(powerW)throw RangeError('An empty cell holds no heat')
    return h
  }
  const goalC=finite(bathC+powerW/conductanceWK,'driving temperature')
  const up=goalC>tempOf(line,h)
  for(let left=dt,i=0;left>0&&i<=marks.length;i++){
    const t=tempOf(line,h),gap=goalC-t
    if(!gap)break
    const at=up?marks.findIndex(m=>h<m):marks.findLastIndex(m=>h>m)
    const part=at<0?(up?4:0):up?at:at+1,mark=marks[at]
    const edgeC=at<0?(up?Infinity:-Infinity):tempOf(line,mark)
    const C=heat[part]
    let seconds=Infinity
    if(!C)seconds=(mark-h)/(conductanceWK*gap)
    else if(up?goalC>edgeC:goalC<edgeC)seconds=-C/conductanceWK*Math.log((goalC-edgeC)/gap)
    if(seconds>left)return h+(C?C*gap*-Math.expm1(-conductanceWK*left/C):conductanceWK*gap*left)
    h=mark
    left-=seconds
  }
  return h
}

// view, each a record by cell id: tempC of the heat body (required, also sets the cooking rate),
// conductanceWK between body and cell (default 0: no exchange), heatInJ already paid for by
// somebody else over this dt, wetFraction 0..1, waterRemovedKg.
// heatJ is what the cell took from its heat body, and heatSources charges the body for it.
export function step(state,view,dt){
  atLeast(dt,0,'dt')
  if(!Number.isSafeInteger(Math.ceil(dt/DT_MAX)))throw RangeError('Chemistry step is too long')
  const next=create(state),ids=new Set(next.cells.map(c=>c.id))
  const temps=record(record(view,'a view').tempC,'view.tempC')
  const inputs={}
  for(const k of ['conductanceWK','heatInJ','wetFraction','waterRemovedKg']){
    inputs[k]=record(view[k]??{},'view.'+k)
    for(const [id,n] of Object.entries(inputs[k])){
      if(!ids.has(id))throw RangeError('Unknown cell in view.'+k)
      within(n,k==='heatInJ'?-Infinity:0,k==='wetFraction'?1:Infinity,k)
    }
  }
  const tempC={},heatJ={},heatSources=[]
  const books={massInKg:0,massOutKg:0,massStoredKg:0,enthalpyInJ:0,enthalpyOutJ:0,enthalpyStoredJ:0}
  const pay=joules=>{if(joules>=0)books.enthalpyInJ+=joules;else books.enthalpyOutJ-=joules}
  for(const c of next.cells){
    const {id}=c,bodyC=atLeast(temps[id],absoluteZeroC,'view.tempC of '+id)
    const heatInJ=inputs.heatInJ[id]??0,before=c.enthalpyJ,beforeKg=sum(c)
    if(dt===0&&heatInJ)throw RangeError('Heat needs a duration')
    heatJ[id]=0
    if(dt>0){
      const k=inputs.conductanceWK[id]??0
      c.enthalpyJ=finite(exchange(c,bodyC,k,heatInJ/dt,dt),'enthalpyJ')
      if(k)heatJ[id]=c.enthalpyJ-before-heatInJ
      if(heatJ[id])heatSources.push({id,powerW:finite(-heatJ[id]/dt,'powerW')})
      pay(heatInJ);pay(heatJ[id])
      settle(c)
      if(c.cookAlpha!==undefined&&bodyC>=COOK_ON_C){
        const rate=COOK_A*Math.exp(-COOK_EA_J_MOL/(R_GAS*(bodyC-absoluteZeroC)))
        c.cookAlpha=1-(1-c.cookAlpha)*Math.exp(-rate*dt)
      }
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
