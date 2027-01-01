// A teaching model of a phone link. Every number here is invented for the game. None is measured radio,
// none describes a real 5G network, and every result says so with synthetic:true.
// It reports a link and delivers nothing: messages and calls arrive as before.
import {radioListen} from '../radio.js'

// Invented teaching defaults.
export const INVENTED=Object.freeze({
  rangeM:300,       // invented: the last distance with a link
  wallLossDb:8,     // invented: loss per wall, whatever its thickness
  baseDelayMs:4,    // invented: delay of a perfect link
  maxDelayMs:200,   // invented: a link that would need more is dropped
  nearM:1,          // invented: no distance loss up to here
  delayMsPerDb:2,   // invented: extra delay for each dB lost
  maxBars:4         // invented: bars of a perfect link
})
// A limit on work, not on radio: the count samples every quarter metre.
const countLimitM=1000

function distance(tx,rx){
  const ends=[tx?.x,tx?.y??0,tx?.z,rx?.x,rx?.y??0,rx?.z]
  const d=ends.every(Number.isFinite)?Math.hypot(ends[3]-ends[0],ends[4]-ends[1],ends[5]-ends[2]):NaN
  if(!Number.isFinite(d))throw new RangeError('Invalid phone position')
  return d
}

// The count comes from radio.js itself, so both always agree. The endless range keeps its short-range
// loss from hiding the count. `grid` is the block grid of the world.
export function wallsBetween(grid,tx,rx){
  if(distance(tx,rx)>countLimitM)throw new RangeError('Phones too far apart to count walls')
  return radioListen({grid},rx,1,Infinity,[{at:tx,channel:1,rangeM:Infinity,q:{}}]).walls
}

export function link({tx,rx,walls}={}){
  const d=distance(tx,rx),c=INVENTED
  if(!Number.isSafeInteger(walls)||walls<0)throw new RangeError('Invalid wall count')
  const lossDb=20*Math.log10(Math.max(d,c.nearM)/c.nearM)+c.wallLossDb*walls
  const wanted=c.baseDelayMs+c.delayMsPerDb*lossDb
  const inRange=d<=c.rangeM&&wanted<=c.maxDelayMs
  const quality=1-(wanted-c.baseDelayMs)/(c.maxDelayMs-c.baseDelayMs)
  return {
    inRange,
    lossDb,
    delayMs:inRange?wanted:c.maxDelayMs,
    bars:inRange?Math.max(1,Math.ceil(c.maxBars*quality)):0,
    synthetic:true
  }
}
