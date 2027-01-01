// Magnetic fields to measure and teach with. Nothing here moves anything and nothing is saved.
// The pull of a powered magnet on steel belongs to mechanics.js alone: 12 N, falling with distance
// squared. Do not apply dipoleForceN beside it, or the same magnet would pull twice.
// SI units. Vectors are {x,y,z} with north at -Z and east at +X. A moment points from the magnet's
// south pole to its north pole, and for a coil it is turns x amps x area.
const mu0=4e-7*Math.PI,degrees=180/Math.PI
// Invented limits. Close to a magnet the point formulas grow without end, so the arrow is shortened
// to these lengths and keeps its direction. Two tesla is about where steel saturates.
export const maxFluxTesla=2,maxForceN=100
// A teaching value: the whole earth field, laid flat. Below minCompassT a needle does not settle.
export const earthFluxTesla=50e-6,minCompassT=1e-6

const finite=(n,name)=>{
  if(!Number.isFinite(n))throw RangeError('Invalid '+name)
  return n
}
const vector=(a,name)=>({x:finite(a?.x,name+' x'),y:finite(a?.y,name+' y'),z:finite(a?.z,name+' z')})
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z
const scale=(a,n)=>({x:a.x*n,y:a.y*n,z:a.z*n})
const sum=(...all)=>all.reduce((a,b)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z}))
function split(a,name){
  const given=vector(a,name),length=finite(Math.hypot(given.x,given.y,given.z),name+' length')
  return {length,unit:length?scale(given,1/length):given}
}
function apart(offset){
  const r=split(offset,'offset')
  if(!r.length)throw RangeError('Offset must not be zero')
  return r
}
// strength may have overflowed to Infinity. The direction is always finite.
function bounded(direction,strength,max){
  const length=Math.hypot(direction.x,direction.y,direction.z)
  if(!length||!strength)return {x:0,y:0,z:0}
  return scale(direction,Math.min(strength,max/length))
}

// Field inside a long coil, signed like the current. A core multiplies it by muR up to maxFluxTesla.
export function solenoidT(turnsPerM,amps,muR=1){
  if(finite(turnsPerM,'turnsPerM')<0)throw RangeError('Invalid turnsPerM')
  if(finite(muR,'muR')<=0)throw RangeError('Invalid muR')
  const flux=turnsPerM*finite(amps,'amps')*muR*mu0
  return Math.max(-maxFluxTesla,Math.min(maxFluxTesla,flux))
}

// Field of a small magnet at offset metres from its centre.
export function dipoleFieldT(momentAm2,offset){
  const m=split(momentAm2,'moment'),r=apart(offset),d=r.length
  const shape=sum(scale(r.unit,3*dot(m.unit,r.unit)),scale(m.unit,-1))
  return bounded(shape,m.length/d/d/d*(mu0/(4*Math.PI)),maxFluxTesla)
}

// Force on the second magnet, with offset running from the first to the second. A reading only.
export function dipoleForceN(m1,m2,offset){
  const a=split(m1,'first moment'),b=split(m2,'second moment'),r=apart(offset),d=r.length
  const along=dot(a.unit,r.unit),across=dot(b.unit,r.unit)
  const shape=sum(scale(b.unit,along),scale(a.unit,across),
    scale(r.unit,dot(a.unit,b.unit)-5*along*across))
  return bounded(shape,(a.length/d/d)*(b.length/d/d)*(3*mu0/(4*Math.PI)),maxForceN)
}

// Earth field and every magnet together at a point. sources is a list of {position, momentAm2}.
export function fluxTesla(point,sources){
  const p=vector(point,'point')
  if(!Array.isArray(sources))throw RangeError('Invalid magnet sources')
  let total={x:0,y:0,z:-earthFluxTesla}
  for(const source of sources){
    const q=vector(source?.position,'magnet position')
    total=sum(total,dipoleFieldT(source.momentAm2,{x:p.x-q.x,y:p.y-q.y,z:p.z-q.z}))
  }
  return bounded(total,1,maxFluxTesla)
}

// Where a level needle points, in degrees clockwise from north, from 0 up to 360.
// null means that the horizontal field is too weak to turn it.
export function compassDeg(point,sources){
  const flux=fluxTesla(point,sources)
  if(Math.hypot(flux.x,flux.z)<minCompassT)return null
  return (Math.atan2(flux.x,-flux.z)*degrees+360)%360
}
