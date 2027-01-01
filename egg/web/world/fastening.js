// Standalone prototype. Positions in metres in the wood's local frame.
// The axis points from head to tip. Resistance is a tunable mean force,
// not a measured material property. The caller supplies actual contact events.
const vector=v=>v?.length===3&&Array.isArray(v)&&[v[0],v[1],v[2]].every(Number.isFinite)
const positive=x=>Number.isFinite(x)&&x>0
const named=x=>typeof x==='string'&&x.trim().length>0
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]

export function seat({nailId,woodId,point,axis,lengthM,headRadiusM,resistanceN}){
  if(!named(nailId)||!named(woodId)||nailId===woodId||!vector(point)||!vector(axis)
    ||![lengthM,headRadiusM,resistanceN].every(positive))throw RangeError('Invalid seating')
  const norm=Math.hypot(...axis)
  if(!positive(norm))throw RangeError('Invalid axis')
  return {nailId,woodId,point:[...point],axis:axis.map(x=>x/norm),lengthM,headRadiusM,
    resistanceN,depthM:0,lastStrike:0}
}

export function headPosition(n){
  return n.point.map((v,i)=>v-(n.lengthM-n.depthM)*n.axis[i])
}

// One increasing sequence per nail across both residents, one number per swing.
// Even a miss consumes the number so repeated contact samples cannot score later.
export function strike(n,{seq,point,velocityMps,massKg}){
  if(n.screwId!==undefined)throw RangeError('Screw needs a driver')
  if(!Number.isSafeInteger(seq)||seq<1||!vector(point)||!vector(velocityMps)||!positive(massKg))
    throw RangeError('Invalid strike')
  if(seq<=n.lastStrike)return n
  const next={...n,lastStrike:seq}
  const head=headPosition(n)
  const offset=point.map((v,i)=>v-head[i])
  const axial=dot(velocityMps,n.axis)
  const speed=Math.hypot(...velocityMps)
  if(!Number.isFinite(speed)||!Number.isFinite(axial))throw RangeError('Invalid speed')
  // Contact on head disc within 0.5 mm of plane, inward within 30 degrees.
  if(Math.abs(dot(offset,n.axis))>.0005||Math.hypot(...offset)>n.headRadiusM
    ||axial<=0||axial<speed*Math.cos(Math.PI/6))return next
  const energyJ=.5*massKg*axial*axial
  if(!Number.isFinite(energyJ))throw RangeError('Invalid strike energy')
  next.depthM=Math.min(n.lengthM,n.depthM+energyJ/n.resistanceN)
  return next
}

// Right-handed screw, positive turns drive in. The driver points toward the tip.
export function seatScrew({screwId,woodId,point,axis,lengthM,pitchM,tip}){
  if(!named(screwId)||!named(woodId)||screwId===woodId||!named(tip)||!vector(point)
    ||!vector(axis)||!positive(lengthM)||!positive(pitchM))throw RangeError('Invalid screw')
  const norm=Math.hypot(...axis)
  if(!positive(norm))throw RangeError('Invalid axis')
  return {screwId,woodId,point:[...point],axis:axis.map(x=>x/norm),lengthM,pitchM,tip,depthM:0,lastTurn:0}
}

export function turn(s,{seq,point,axis,tip,turns}){
  if(!named(s.screwId)||!Number.isSafeInteger(seq)||seq<1||!vector(point)||!vector(axis)
    ||!named(tip)||!Number.isFinite(turns))throw RangeError('Invalid turn')
  const norm=Math.hypot(...axis)
  if(!positive(norm))throw RangeError('Invalid driver axis')
  if(seq<=s.lastTurn)return s
  const next={...s,lastTurn:seq}
  const head=headPosition(s)
  // Prototype tolerances: 1 mm centering, 10 degrees driver tilt.
  if(tip!==s.tip||Math.hypot(...point.map((v,i)=>v-head[i]))>.001
    ||dot(axis.map(x=>x/norm),s.axis)<Math.cos(Math.PI/18))return next
  next.depthM=Math.max(0,Math.min(s.lengthM,s.depthM+turns*s.pitchM))
  return next
}
