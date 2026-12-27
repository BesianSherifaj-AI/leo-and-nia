// A window onto the Egg. It sends input, receives snapshots and draws between them,
// so motion stays smooth at any frame rate. It never runs the simulation.
const angle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t
function blend(a,b,t,key){
  if(typeof b==='number'&&typeof a==='number')return key==='yaw'?angle(a,b,t):a+(b-a)*t
  if(!b||!a||typeof b!=='object'||typeof a!=='object'||Array.isArray(b))return b
  const out={}
  for(const k in b)out[k]=k==='action'||k==='lower'?b[k]:blend(a[k],b[k],t,k)
  return out
}
const jumped=(a,b)=>!a||!b||Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)>.9
export function between(a,b,t){
  const mix=(from,to)=>Object.fromEntries(Object.entries(to||{}).map(([k,v])=>[k,jumped(from?.[k],v)&&v.x!==undefined?v:blend(from?.[k],v,t)]))
  const caption=a.caption?.id===b.caption?.id&&a.caption?.key===b.caption?.key?blend(a.caption,b.caption,t):b.caption
  return {time:a.time+(b.time-a.time)*t,caption,people:mix(a.people,b.people),items:mix(a.items,b.items),gear:mix(a.gear,b.gear)}
}
const moving=snap=>({time:snap.time,caption:snap.caption,people:snap.people,items:snap.items,gear:snap.gear})

export function connect(key,{ready,change,error,note,closed,state}){
  const c={s:{},h:{},connection:0,live:false,role:'',send}
  let socket,seen=false,stop=false,frames=[],lead=null,wait=700,until=0
  function send(...args){
    if(socket?.readyState===1&&seen){socket.send(JSON.stringify(args));return true}
    error?.('Not connected right now.')
    return false
  }
  // Blocks arrive once as a whole and then cell by cell. `news` tells the renderer what to redraw.
  function blocks(packet){
    const {snap}=packet
    if(snap.blocks){c.s.blocks=snap.blocks;c.s.news={all:true,n:(c.s.news?.n||0)+1,list:[]};delete snap.blocks}
    if(packet.blocks){
      const cells=c.s.blocks??={}
      for(const [k,v] of packet.blocks)if(v)cells[k]=v;else delete cells[k]
      const old=c.s.news||{n:0,list:[]}
      c.s.news={all:old.all&&!old.done,n:old.n+1,list:old.done?packet.blocks.map(b=>b[0]):[...old.list,...packet.blocks.map(b=>b[0])]}
    }
  }
  function receive(packet){
    if(packet.closed){stop=true;c.live=false;closed?.();return}
    if(packet.error){error?.(packet.error);return}
    if(packet.ran){change?.('ran',packet.ran);return}
    if(packet.note){(note||error)?.(packet.note);return}
    if(packet.host){Object.assign(c.h,packet.host);if(seen)change?.('host',packet.host);return}
    const {snap}=packet
    if(!snap||!seen&&!packet.full)return
    until=performance.now()+12000
    if(packet.full){c.s={news:c.s.news};frames=[];lead=null}
    // Progress updates leave the cells of a running build out.
    if(snap.plot&&!snap.plot.cells)snap.plot.cells=c.s.plot?.cells||[]
    blocks(packet)
    if(packet.forms){const [add,drop]=packet.forms,gone=new Set([...drop,...add.map(f=>f.id)]);c.s.forms=(c.s.forms||[]).filter(f=>!gone.has(f.id)).concat(add);c.s.formRev=(c.s.formRev||0)+1}
    if(snap.shots){c.s.shots=[...(c.s.shots||[]),...snap.shots].slice(-60);delete snap.shots}
    Object.assign(c.s,snap)
    const sheets=c.s.sheets??={wall:[],garden:[]}
    for(const [id,lines] of Object.entries(packet.sheets||{}))sheets[id]=lines
    for(const [id,lines] of Object.entries(packet.inks||{}))sheets[id]=sheets[id].concat(lines)
    for(const [id,[start,tail]] of Object.entries(packet.inkTail||{}))sheets[id]=sheets[id].slice(0,start).concat(tail)
    c.s.lines=sheets.wall
    frames.push(moving(snap));if(frames.length>14)frames.shift()
    const now=performance.now()/1000,fresh=now-snap.time
    // Follow the fastest packets slowly. A pause, a reload or a new speed of time sets a new base at once.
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
      const {url,role,trouble}=await response.json();c.role=role
      // The line is fine, but the world itself is starting again. The host may know why.
      if(trouble)state?.('waiting',trouble)
      socket=new WebSocket(url)
      socket.onopen=()=>{c.connection++;socket.send(key);until=performance.now()+25000;wait=700}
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
    if(frames.length<2||c.s.paused)return c.s
    // With time running faster than the clock, the newest frame is the honest one.
    const speed=(frames.at(-1).time-frames[0].time)/Math.max(1,frames.length-1)
    const t=performance.now()/1000-lead-Math.max(.085,speed*2.4)
    let i=frames.length-1
    while(i>0&&frames[i].time>t)i--
    const a=frames[i],b=frames[i+1]
    if(!b||b.time<=a.time)return {...c.s,...a}
    return {...c.s,...between(a,b,Math.max(0,Math.min(1,(t-a.time)/(b.time-a.time))))}
  }
  // A recording goes out as it is, everything else as JSON.
  c.api=async(path,data={},signal)=>{
    if(data instanceof Blob){const names=Object.keys(c.s.minds||{}).join(),r=await fetch('/api/'+path+'?names='+encodeURIComponent(names)+(c.speech?'&lang='+c.speech:''),{method:'POST',headers:{'X-Room-Key':key,'Content-Type':'application/octet-stream'},body:data}),q=await r.json();if(!r.ok)throw Error(q.error||'The local server did not answer.');return q}
    const response=await fetch('/api/'+path,{method:'POST',headers:{'X-Room-Key':key,'Content-Type':'application/json'},body:JSON.stringify(data),signal})
    const result=await response.json()
    if(!response.ok)throw Error(result.error||'The local server did not answer.')
    return result
  }
  open()
  return c
}
