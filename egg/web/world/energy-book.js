// Electrical boundary only. One runDevices sample lasts 100 ms. Pass each
// sample to step for changing loads. Longer observations assume constant power.
export const dtMax=.1
const fields=['sourceJ','loadJ','lossJ','storedJ','errorJ']
const zeros=()=>({sourceJ:0,loadJ:0,lossJ:0,storedJ:0,errorJ:0})
function finite(n){
  if(!Number.isFinite(n))throw RangeError('Expected a finite electrical measurement')
  return n
}
function positiveOrZero(n){
  if(finite(n)<0)throw RangeError('Negative electrical measurement')
  return n
}
function charges(values){
  return Object.fromEntries(Object.entries(values).map(([id,n])=>[id,positiveOrZero(n)]))
}
function close(t){
  for(const k of fields)finite(t[k])
  t.errorJ=finite(t.sourceJ-t.loadJ-t.lossJ-t.storedJ)
  return t
}

// Source includes discharged cell energy. Stored means cell gain only.
// Supply watts are potential output, heater watts are thermal output. Neither
// is extra electrical energy. Terminal volts * amps measures actual transfer.
// No joule-valued heat loss is published. Residuals stay visible as errorJ.
export function book(device,dt){
  positiveOrZero(dt)
  const {signals,chargeJ={},beforeChargeJ}=device
  const after=charges(chargeJ),before=beforeChargeJ===undefined?null:charges(beforeChargeJ)
  const result=zeros()
  let sourceW=0,loadW=0,storedW=0
  for(const [id,q] of Object.entries(signals)){
    for(const key of ['plus','minus','amps','watts','chargeJ','chargingA','availableA']){
      if(Object.hasOwn(q,key)&&!(key==='minus'&&q.minus===null))finite(q[key])
    }
    const amps=positiveOrZero(q.amps??0)
    if(Object.hasOwn(after,id)||Object.hasOwn(q,'chargeJ')){
      if(before){
        if(!Object.hasOwn(after,id))throw RangeError('Missing cell charge')
        continue
      }
      // A lone snapshot cannot measure a charge delta. Use the existing
      // circuits.js 6 V discharge and 0.54 J per charging amp per sample.
      sourceW+=6*amps
      storedW+=.54/dtMax*positiveOrZero(q.chargingA??0)
    }else if(q.plus!==undefined&&q.minus!==null){
      const watts=finite((q.plus-(q.minus??0))*amps)
      if(Object.hasOwn(q,'availableA'))sourceW+=watts
      else loadW+=watts
    }
  }
  if(before){
    for(const id of new Set([...Object.keys(before),...Object.keys(after)])){
      if(!Object.hasOwn(before,id)||!Object.hasOwn(after,id))throw RangeError('Missing cell baseline')
      const gain=after[id]-before[id]
      if(dt===0&&gain!==0)throw RangeError('Charge changed in zero time')
      if(gain>0)result.storedJ+=gain
      else result.sourceJ-=gain
    }
  }
  // Equal substeps with identical signals can be summed analytically.
  // Never split or repeat a measured charge difference.
  const n=Math.max(1,Math.ceil(dt/dtMax))
  if(!Number.isSafeInteger(n))throw RangeError('Electrical sample too long')
  const h=dt/n
  result.sourceJ+=sourceW*h*n
  result.loadJ+=loadW*h*n
  result.storedJ+=storedW*h*n
  return close(result)
}

// Seed chargeJ with the cell readings immediately before the first sample.
// The caller owns this serializable account, never the device being observed.
export function create({chargeJ={}}={}){
  return {chargeJ:charges(chargeJ),totals:zeros()}
}
export function step(state,view,dt){
  const delta=book({...view,beforeChargeJ:state.chargeJ},dt)
  const totals=zeros()
  for(const k of fields)totals[k]=finite(state.totals[k])+delta[k]
  return {chargeJ:charges(view.chargeJ??{}),totals:close(totals)}
}
export function read(state){
  return {...state.totals}
}
