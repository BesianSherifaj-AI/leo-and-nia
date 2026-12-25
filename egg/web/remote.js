// A window onto the Egg. It sends input, receives snapshots and draws between them,
// so motion stays smooth at any frame rate. It never runs the simulation.
const angle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t
function blend(a,b,t,key){
  if(typeof b==='number'&&typeof a==='number')return key==='yaw'?angle(a,b,t):a+(b-a)*t
  if(!b||!a||typeof b!=='object'||typeof a!=='object'||Array.isArray(b))return b
  const out={}
  for(const k in b)out[k]=k==='action'||k==='lower'||k==='gait'?b[k]:blend(a[k],b[k],t,k)
  return out
}
const jumped=(a,b)=>!a||!b||Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)>.9
export function between(a,b,t){
  const mix=(from,to)=>Object.fromEntries(Object.entries(to).map(([k,v])=>[k,jumped(from[k],v)?v:blend(from[k],v,t)]))
  return {time:a.time+(b.time-a.time)*t,people:mix(a.people,b.people),items:mix(a.items,b.items)}
}

export function connect(key,{ready,change,error,closed,state}){
  const c={s:{},h:{},live:false,role:'',send}
  let socket,seen=false,stop=false,frames=[],lead=null,wait=700,until=0
  function send(...args){
    if(socket?.readyState===1&&seen)socket.send(JSON.stringify(args))
    else error?.('Not connected right now.')
  }
  function receive(packet){
    if(packet.closed){stop=true;c.live=false;closed?.();return}
    if(packet.error){error?.(packet.error);return}
    if(packet.host){Object.assign(c.h,packet.host);if(seen)change?.('host',packet.host);return}
    const {snap}=packet
    if(!snap||!seen&&!packet.full)return
    until=performance.now()+12000
    if(packet.full){c.s={};frames=[];lead=null}
    // Progress updates leave the cells of a running build out.
    if(snap.plot&&!snap.plot.cells)snap.plot.cells=c.s.plot?.cells||[]
    Object.assign(c.s,snap)
    if(packet.ink)c.s.lines=c.s.lines.concat(packet.ink)
    frames.push({time:snap.time,people:snap.people,items:snap.items});if(frames.length>14)frames.shift()
    const now=performance.now()/1000,fresh=now-snap.time
    // Follow the fastest packets slowly. A pause or a reload sets a new base at once.
    lead=lead===null||Math.abs(fresh-lead)>.6?fresh:fresh<lead?lead+(fresh-lead)*.3:lead+(fresh-lead)*.01
    if(!seen){seen=true;c.live=true;state?.('live');ready?.(c)}
    else if(packet.full){c.live=true;state?.('live');change?.('full',snap)}
    if(snap.minds)change?.('slow',snap)
  }
  async function open(){
    if(stop)return
    try{
      const response=await fetch('/api/connect',{method:'POST',headers:{'X-Room-Key':key,'Content-Type':'application/json'},body:'{}'})
      if(response.status===403){state?.('denied');wait=6000;throw Error('denied')}
      const {url,role}=await response.json();c.role=role
      socket=new WebSocket(url)
      socket.onopen=()=>{socket.send(key);until=performance.now()+25000;wait=700}
      socket.onmessage=e=>receive(JSON.parse(e.data))
      socket.onclose=retry
    }catch{retry()}
  }
  function retry(){
    if(stop)return
    c.live=false;state?.('waiting')
    setTimeout(open,wait);wait=Math.min(8000,wait*1.6)
  }
  setInterval(()=>{if(!stop&&socket?.readyState===1&&performance.now()>until){until=performance.now()+20000;socket.close()}},2000)
  // State for the current animation frame, about three packets behind.
  c.view=()=>{
    if(frames.length<2)return c.s
    const t=performance.now()/1000-lead-.085
    let i=frames.length-1
    while(i>0&&frames[i].time>t)i--
    const a=frames[i],b=frames[i+1]
    if(!b||b.time<=a.time)return {...c.s,...a}
    return {...c.s,...between(a,b,Math.max(0,Math.min(1,(t-a.time)/(b.time-a.time))))}
  }
  c.api=async(path,data={})=>{
    const response=await fetch('/api/'+path,{method:'POST',headers:{'X-Room-Key':key,'Content-Type':'application/json'},body:JSON.stringify(data)})
    const result=await response.json()
    if(!response.ok)throw Error(result.error||'The local server did not answer.')
    return result
  }
  open()
  return c
}
