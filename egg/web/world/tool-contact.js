// One complete hammer stroke in wood-local metres, or a signed driver rotation.
import {headPosition,strike,turn} from './fastening.js'

const vector=v=>Array.isArray(v)&&v.length===3&&[v[0],v[1],v[2]].every(Number.isFinite)

export function swing(n,seq,from,to,seconds,massKg){
  if(!vector(from)||!vector(to)||!Number.isFinite(seconds)||seconds<=0)
    throw RangeError('Invalid hammer sweep')
  const head=headPosition(n)
  const distance=p=>head.reduce((sum,x,i)=>sum+(p[i]-x)*n.axis[i],0)
  const start=distance(from),end=distance(to)
  const delta=to.map((x,i)=>x-from[i])
  const velocityMps=delta.map(x=>x/seconds)
  if(![start,end,end-start,...velocityMps].every(Number.isFinite))
    throw RangeError('Invalid hammer motion')
  // A near miss must not use the contact tolerance of strike. A zero impulse
  // consumes this sequence without allowing another sample to score.
  if(start>0||end<0||end<=start)
    return strike(n,{seq,point:from,velocityMps:[0,0,0],massKg})
  const t=-start/(end-start)
  const point=from.map((x,i)=>x+t*delta[i])
  return strike(n,{seq,point,velocityMps,massKg})
}

export function drive(s,seq,point,axis,tip,radians){
  if(!Number.isFinite(radians))throw RangeError('Invalid driver rotation')
  return turn(s,{seq,point,axis,tip,turns:radians/(2*Math.PI)})
}
