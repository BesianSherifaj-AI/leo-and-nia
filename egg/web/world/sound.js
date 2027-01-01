// Sound level at a point in dB SPL, and the Doppler shift. A reading only: who hears what in the
// world is still decided by engine.js, life.js and senses.js. Nothing here is saved or played.
// Left out: echoes, air absorption, pitch, masking by louder sounds and sound bending round a wall.
import {wallsBetween} from './phonenet.js'

// Invented teaching defaults, not measurements.
export const INVENTED=Object.freeze({
  wallLossDb:25,         // invented: loss per wall, whatever its material or thickness
  hearingThresholdDb:20, // invented: the quietest level that counts as heard
  silenceDb:-100,        // invented: lowest level reported, so that silence stays a number
  reachM:1000            // invented: a limit on work, as in phonenet.js
})
export const PHYSICS=Object.freeze({
  referencePa:20e-6,     // 0 dB SPL in air, ISO 1683
  atmospherePa:101325,   // standard atmosphere, ISO 2533
  speedAt0CMps:331.3,    // dry air at 0 °C, common textbook line 331.3 + 0.606 T
  speedPerCMps:.606,     // slope of the same line
  coldestC:-90,          // about the coldest and hottest air measured on Earth; the line
  hottestC:60            // stays within 2.1 % of the square-root law between them
})
// A sine wave cannot swing further than down to vacuum.
const loudestDb=20*Math.log10(PHYSICS.atmospherePa/Math.SQRT2/PHYSICS.referencePa)

function vector(q,name){
  const v=[q?.x,q?.y??0,q?.z]
  if(!v.every(Number.isFinite))throw new RangeError('Invalid '+name)
  return v
}

// Sources: {x, y, z, dbAt1m}, free-field level at one metre. `perSource` keeps their order.
export function levelAt(s,listener,sources){
  const ear=vector(listener,'listener'),c=INVENTED
  const raw=[],perSource=sources.map(q=>{
    const p=vector(q,'sound source'),distanceM=Math.hypot(p[0]-ear[0],p[1]-ear[1],p[2]-ear[2])
    if(!Number.isFinite(q.dbAt1m)||q.dbAt1m>loudestDb)throw new RangeError('Invalid source level')
    if(!(distanceM<=c.reachM))throw new RangeError('Sound source too far away')
    const walls=wallsBetween(s.grid,q,listener)
    const db=q.dbAt1m-20*Math.log10(Math.max(1,distanceM))-c.wallLossDb*walls
    raw.push(db)
    return {dbSpl:Math.max(c.silenceDb,db),distanceM,walls}
  })
  // Energies add, not pressures: the sources are not in step. Taken relative to the loudest.
  const top=raw.reduce((a,b)=>Math.max(a,b),-Infinity)
  const sum=raw.reduce((a,db)=>a+10**((db-top)/10),0)
  const dbSpl=raw.length?Math.max(c.silenceDb,top+10*Math.log10(sum)):c.silenceDb
  return {dbSpl,perSource,audible:dbSpl>=c.hearingThresholdDb}
}

export function soundSpeedMps(tempC){
  const c=PHYSICS
  if(!Number.isFinite(tempC)||tempC<c.coldestC||tempC>c.hottestC)throw new RangeError('Invalid air temperature')
  return c.speedAt0CMps+c.speedPerCMps*tempC
}

// Velocities in m/s against still air, `direction` from the source to the listener, any length.
export function dopplerHz(sourceHz,sourceVelocity,listenerVelocity,direction,tempC=20){
  const speed=soundSpeedMps(tempC)
  const from=vector(sourceVelocity,'source velocity'),to=vector(listenerVelocity,'listener velocity')
  const way=vector(direction,'direction'),length=Math.hypot(...way)
  if(!Number.isFinite(sourceHz)||sourceHz<=0)throw new RangeError('Invalid frequency')
  if(!(length>0&&length<Infinity))throw new RangeError('Invalid direction')
  if(!(Math.hypot(...from)<speed&&Math.hypot(...to)<speed))throw new RangeError('Only below the speed of sound')
  const along=v=>v.reduce((sum,x,i)=>sum+x*(way[i]/length),0)
  const hz=sourceHz*((speed-along(to))/(speed-along(from)))
  if(!Number.isFinite(hz)||hz<0)throw new RangeError('Too close to the speed of sound')
  return hz
}
