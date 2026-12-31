const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const smooth=t=>t*t*(3-2*t)

export function paceValue(value){
  if(typeof value==='string'&&value.trim().toLowerCase()==='auto')return 'auto'
  const n=Number(value)
  if(value==null||value===''||!Number.isFinite(n))throw Error('Set hand pace to auto or a number from 1 to 20.')
  return clamp(n,1,20)
}

function baseSpeed(s){
  const speed=Number(s.settings?.speed)||1,stage=s.stage?.active?Number(s.stage.speed)||1:1
  return clamp(speed*stage,.05,40)
}

export function worldSpeed(s){
  return Number.isFinite(s.paceClock?.value)?s.paceClock.value:baseSpeed(s)
}

function speaking(s,n){
  const live=c=>c&&s.people?.[c.who]?.speaking&&Number.isFinite(c.until)&&s.time<=c.until&&(!n||c.who===n)
  return live(s.caption)||live(s.caption?.other)
}

export function speechActive(s){return !!speaking(s)}

export function stepWorldPace(s,dt){
  const active=speechActive(s),base=baseSpeed(s)
  let state=s.paceClock
  if(!state&&!active)return base
  if(!state){
    if(Math.abs(base-1)<1e-8)return base
    state=s.paceClock={value:base,from:base,target:1,elapsed:0,release:.6}
  }
  let motionDt=clamp(Number(dt)||0,0,1),target=1
  if(active)state.release=.6
  else if(state.release>0){
    const held=state.release
    state.release=Math.max(0,held-motionDt)
    if(!state.release){target=base;motionDt=Math.max(0,motionDt-held)}
  }
  else target=base
  if(Math.abs(target-state.target)>1e-8){state.from=state.value;state.target=target;state.elapsed=0}
  if(motionDt>0)state.elapsed=Math.min(.4,state.elapsed+motionDt)
  const t=state.elapsed/.4
  state.value=state.from+(target-state.from)*smooth(t)
  if(target===base&&t>=1){delete s.paceClock;return base}
  return state.value
}

function pointCount(value){
  if(!Array.isArray(value))return 0
  let count=0,seen=0,stack=[value]
  while(stack.length&&seen++<1200&&count<1000){
    const row=stack.pop()
    if(!Array.isArray(row))continue
    if(row.length===2&&row.every(Number.isFinite)){count++;continue}
    for(let i=0;i<row.length&&stack.length<1200;i++)if(Array.isArray(row[i]))stack.push(row[i])
  }
  return count
}

function workSeconds(a){
  if(!a)return 0
  let duration=0
  if(a.op==='draw'||a.op==='erase'||a.op==='wipe'){
    const points=Array.isArray(a.points)?a.points.length:pointCount(a.strokes?.shape)
    duration=.8+Math.max(0,points-(a.index||0))* .15
  }else if(a.op==='lay')duration=1.15
  else if(a.op==='write')duration=3.4
  else if(a.op==='cook')duration=Number(a.seconds)||20
  else if(a.op==='type'){
    const source=String(a.script||a.text||'').slice(0,4096)
    duration=Math.max(Number(a.seconds)||2,source.length/18)
  }else if(a.op==='make')duration=clamp(2+(a.thing?.parts?.length||1)*.55,3,14)
  if(!duration)return 0
  return Math.max(0,duration-(Number(a.workElapsed)||0))
}

export function backlogSeconds(s,n){
  const p=s.people?.[n]
  if(!p)return 0
  let total=workSeconds(p.action),queue=p.queue||[]
  for(let i=0;i<queue.length&&i<256&&total<160;i++)total+=workSeconds(queue[i])
  return Math.min(160,total)
}

export function targetPace(s,n){
  const m=s.minds?.[n]
  if(!m||speaking(s,n))return 1
  if(typeof m.pace==='number'&&Number.isFinite(m.pace))return clamp(m.pace,1,20)
  return clamp(backlogSeconds(s,n)/(Math.max(.05,worldSpeed(s))*8),1,20)
}

export function handPace(s,n,dt){
  const m=s.minds?.[n]
  if(!m)return 1
  const target=targetPace(s,n),mode=speaking(s,n)?'speech':typeof m.pace==='number'?'manual':'auto'
  const realDt=clamp((Number(dt)||0)/Math.max(.05,worldSpeed(s)),0,.25)
  let state=m.paceStep
  if(!state)state=m.paceStep={value:1,target,mode,from:1,elapsed:0}
  if(state.mode!==mode||target===1&&state.target!==1||Math.abs(state.target-target)>.3){
    state.from=state.value;state.target=target;state.mode=mode;state.elapsed=0
  }
  state.elapsed=Math.min(.5,state.elapsed+realDt)
  state.value=state.from+(state.target-state.from)*smooth(state.elapsed/.5)
  return state.value
}

export function workDelta(s,n,dt){return dt*handPace(s,n,dt)}
