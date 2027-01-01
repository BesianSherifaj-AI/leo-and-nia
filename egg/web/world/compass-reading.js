import {compassDeg} from './magnet.js'

const finiteVector=v=>Number.isFinite(v?.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
const positive=n=>Number.isFinite(n)&&n>0

// A positive moment follows northAxis, from south to north in world coordinates.
// A coil's axis is labelled for positive current. Its solved signal.amps gives polarity
// and strength; the game's powered flag and steel pull are separate from coil current.
function momentStrength(calibration,signal){
  if(calibration.kind==='permanent')return positive(calibration.momentAm2)?calibration.momentAm2:NaN
  if(calibration.kind!=='coil'||!Number.isSafeInteger(calibration.turns)||calibration.turns<=0||
    !positive(calibration.areaM2)||!Number.isFinite(signal?.amps))return NaN
  return signal.amps===0?0:calibration.turns*calibration.areaM2*signal.amps
}

// Read from a complete snapshot of {position, calibration, signal?} sources after circuit solving.
// Each calibration supplies a northAxis and minDistanceM for the dipole's valid sampling region,
// plus either a permanent momentAm2 or the coil's turns and areaM2. Positions are in metres.
// Returns clockwise degrees from world north, or null when the needle cannot settle reliably.
export function readCompassDeg(point,sources){
  if(!finiteVector(point)||!Array.isArray(sources))return null
  const dipoles=[]
  for(const source of sources){
    const {position,calibration,signal}=source??{}
    const axis=calibration?.northAxis
    if(!finiteVector(position)||!finiteVector(axis)||!positive(calibration.minDistanceM))return null
    const axisLength=Math.hypot(axis.x,axis.y,axis.z),strength=momentStrength(calibration,signal)
    if(!positive(axisLength)||!Number.isFinite(strength))return null
    if(strength===0){
      if(calibration.kind==='coil'&&signal.amps===0)continue
      return null
    }
    const distance=Math.hypot(point.x-position.x,point.y-position.y,point.z-position.z)
    if(!Number.isFinite(distance)||distance<=calibration.minDistanceM)return null
    const momentAm2={
      x:(axis.x/axisLength)*strength,
      y:(axis.y/axisLength)*strength,
      z:(axis.z/axisLength)*strength
    }
    dipoles.push({position,momentAm2})
  }
  try{
    const reading=compassDeg(point,dipoles)
    return Number.isFinite(reading)?reading:null
  }catch(error){
    if(error instanceof RangeError)return null
    throw error
  }
}
