// Measure from the actual take-off surface, including a raised floor.
export function trackFlight(s,p,v){
  const f=v.flight
  if(!f)return
  f.height=Math.max(f.height,p.y-f.y)
  if(p.air||p.vy||!f.height)return
  f.seconds=(f.landed??s.time)-f.at
  f.both=!!(p.feet?.left?.support&&p.feet?.right?.support)
  ;(v.report.flights??=[]).push(f)
  delete v.flight
}

export function jumpStart(s,p,a){
  a.report??={}
  a.flight={at:s.time,y:p.y,height:0}
}

export function jumpResult(s,p,a){
  if(a.flight&&p.motor?.landing){
    a.flight.landed=s.time
    return
  }
  trackFlight(s,p,a)
  if(a.report?.flights?.length)return flightText(a.report.flights)
}

function flightText(flights){
  const f=flights.reduce((a,b)=>a.height>b.height?a:b)
  const detail='You jumped '+Math.round(100*f.height)+' cm high, '+f.seconds.toFixed(2)+' s in the air'+
    (f.both?', landed on both feet.':', landed.')
  return (flights.length>1?'You landed '+flights.length+' jumps. Highest jump: ':'')+detail
}

export function movementReport(v,interrupted){
  const r=v.report,flights=r.flights||[],jumps=v.draft.keys.filter(k=>k.values.jump).length
  const fall=r.balance.find(e=>e.state==='lost')
  const missed=r.limits.filter(l=>{
    const match=l.what.match(/ reached (-?[\d.]+) of (-?[\d.]+)$/)
    return !match||Math.abs(Number(match[1])-Number(match[2]))>5
  })
  // Completion and precision are different measurements. A recorded landing
  // is evidence of a jump even if a hand missed its accompanying pose.
  r.ok=!interrupted&&!fall&&(jumps?flights.length===jumps:!missed.length)
  const lines=[]
  if(flights.length){
    lines.push(flightText(flights))
  }else if(r.samples.length){
    lines.push('You moved through '+r.samples.length+' of '+v.draft.keys.length+' poses in “'+r.name+'”.')
  }
  const limits=[interrupted,fall&&'lost balance'+(fall.cause?' after '+fall.cause:''),
    ...missed.map(i=>i.what),...r.limits.map(i=>i.what)]
  for(const what of [...new Set(limits.filter(Boolean))].slice(0,2))lines.push(what+'.')
  r.text=lines.join(' ')
  r.exact=r.ok&&!r.limits.length
}
