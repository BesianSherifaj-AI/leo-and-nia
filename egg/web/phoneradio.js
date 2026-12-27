// Standard two-axis transmitter. Receivers still enforce power, range and
// interference. Stop transmitting when the remote is put down.
export function phoneSignals(s){
  const signals=[]
  for(const d of Object.values(s.phones||{})){
    const at=s.items[d.id],p=s.people[d.owner]
    if(!d.tx||!d.battery||!at||!p||p.held!==d.id&&p.heldLeft!==d.id)continue
    signals.push({channel:d.tx.channel,q:{in:d.tx.a,in2:d.tx.b},rangeM:12,at})
  }
  return signals
}
export function transmit(d,arg){
  if(arg==='off'){delete d.tx;return {ok:true,text:'Radio off.'}}
  const [channel,a,b=0,...extra]=arg.split(/\s+/).map(Number)
  if(!Number.isInteger(channel)||channel<1||channel>99||![a,b].every(v=>Math.abs(v)<=1)||extra.length)
    return {ok:false,text:'Use radio channel (1–99) and one or two values from -1 to 1, or radio off.'}
  d.tx={channel,a,b}
  return {ok:true,text:'Transmitting · channel '+channel+' · '+a+', '+b+'. Range up to 12 m. Use radio off to stop.'}
}
