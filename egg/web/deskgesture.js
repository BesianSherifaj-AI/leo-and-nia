// Text belongs to the live operator. Only timing and pointer mode reach a save.
const presses=new WeakMap()

export function gestureKey(s,pc){
  const g=s.pcs?.[pc]?.gesture
  if(!g||g.mouse||s.time<g.at||s.time>=g.until)return null
  return presses.get(g)?.[Math.floor((s.time-g.at)*g.rate)]||s.pcCaps?.[pc]||null
}

export function gesture(s,pc,by,step){
  const mouse=['click','move','down','up','drag','scroll'].includes(step.op)
  const text={type:step.text,key:step.keys,run:step.command,search:step.words,open:step.what}[step.op]
  if(!mouse&&!text)return
  const pace=Number(s.minds?.[by]?.pace)
  const rate=8*(pace>0?Math.min(3,Math.max(.25,pace)):1)
  const keys=step.op==='key'?[text.split('+').at(-1)]:Array.from(text||'').slice(0,Math.ceil(rate*1.5))
  const seconds=mouse?Math.min(1.5,Math.max(.45,step.seconds||0)):Math.min(1.5,Math.max(.4,keys.length/rate))
  const g={by,at:s.time,until:s.time+seconds,mouse,rate,count:keys.length}
  presses.set(g,keys)
  s.pcs[pc].gesture=g
  return g
}
