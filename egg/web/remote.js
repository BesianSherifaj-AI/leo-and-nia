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

export function appendFrame(frames,snap,base){
  frames.push(moving(snap))
  if(frames.length>14)frames.shift()
  if(base&&frames.length&&frames[0].time>base.time){
    // Keep one displayed pose when the bounded ring drops its interpolation bridge.
    frames[0]=moving(base)
    if(frames[1])frames.bridgeUntil=frames[1].time
  }
}

// A truncated burst still needs to bridge the displayed pose to its first retained frame.
function bridgeBetween(a,b,t){
  const out=between(a,b,t)
  for(const section of ['people','items','gear'])for(const [id,next] of Object.entries(b[section]||{})){
    if(a[section]?.[id]?.x!==undefined&&next?.x!==undefined)out[section][id]=blend(a[section][id],next,t)
  }
  return out
}

export function selectFrame(frames,time,current,previous){
  if(!frames.length)return current
  if(frames.bridgeUntil!=null&&time>=frames.bridgeUntil)delete frames.bridgeUntil
  const first=frames[0]
  if(previous&&previous.time<first.time){
    if(time<=previous.time)return {...current,...moving(previous)}
    if(time<first.time){
      const t=(time-previous.time)/(first.time-previous.time)
      return {...current,...(frames.bridgeUntil===first.time?bridgeBetween(previous,first,t):between(previous,first,t))}
    }
  }
  let i=frames.length-1
  while(i>0&&frames[i].time>time)i--
  const a=frames[i],b=frames[i+1]
  if(!b||b.time<=a.time)return {...current,...a}
  if(frames.bridgeUntil===b.time){
    if(previous&&time<=previous.time)return {...current,...moving(previous)}
    const from=previous&&previous.time>a.time?previous:a
    const t=(time-from.time)/(b.time-from.time)
    return {...current,...bridgeBetween(from,b,Math.max(0,Math.min(1,t)))}
  }
  return {...current,...between(a,b,Math.max(0,Math.min(1,(time-a.time)/(b.time-a.time))))}
}

export function createPresentationClock(delay=.085){
  let lastPacket=-Infinity,lastReceive=0,presented=null,lastRead=0,rate=1,samples=[]
  const reset=()=>{lastPacket=-Infinity;lastReceive=0;presented=null;lastRead=0;rate=1;samples=[]}
  return {
    reset,
    rebase(world,wall){
      const kept=presented===null||world>=presented-.5
      if(!kept)reset()
      if(Number.isFinite(world)&&Number.isFinite(wall)){lastPacket=world;lastReceive=wall;samples=[]}
      return kept
    },
    receive(world,wall,paused=false){
      if(!Number.isFinite(world)||!Number.isFinite(wall)||world<lastPacket)return
      const elapsed=Math.max(0,wall-lastReceive),delta=world-lastPacket
      if(paused)samples=[]
      else if(elapsed>.2)samples=[]
      else if(lastPacket>-Infinity&&elapsed>=.008&&delta>0){
        samples.push([delta,elapsed]);if(samples.length>4)samples.shift()
        const total=samples.reduce((a,b)=>[a[0]+b[0],a[1]+b[1]],[0,0])
        rate=Math.max(.1,Math.min(20,total[0]/total[1]))
      }
      lastPacket=world;lastReceive=wall
    },
    at(wall,wait=delay,latest=lastPacket){
      if(lastPacket===-Infinity||!Number.isFinite(wall))return null
      const ceiling=Number.isFinite(latest)?latest:lastPacket
      const target=Math.min(lastPacket+Math.max(0,wall-lastReceive)*rate-wait,ceiling)
      if(presented===null)presented=target
      else if(target>presented){
        const elapsed=Math.max(0,wall-lastRead),ahead=target-presented
        presented+=Math.min(ahead,elapsed*rate*(1+Math.min(.14,ahead*.18)))
        presented=Math.min(presented,ceiling)
      }
      lastRead=wall
      return presented
    }
  }
}

export function connect(key,{ready,change,error,note,closed,state,studio,redraw}){
  const c={s:{},h:{},connection:0,live:false,role:'',send,dispose}
  let socket,engineId,seen=false,stop=false,shown=false,frames=[],lastView=null,wait=700,until=0,retryTimer
  const opening=new AbortController()
  const clock=createPresentationClock()
  studio?.then(()=>{shown=true;if(c.live)send('studio',true)})
  let saveId
  function send(...args){
    if(args[0]==='save')args.push(saveId=crypto.randomUUID())
    if(socket?.readyState===1&&c.live){socket.send(JSON.stringify(args));return true}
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
    if(packet.closed){dispose();closed?.();return}
    if(packet.error){error?.(packet.error);return}
    if(packet.ran){change?.('ran',packet.ran);return}
    if(packet.note){if(!packet.saveId||packet.saveId===saveId)(note||error)?.(packet.note);return}
    if(packet.host){Object.assign(c.h,packet.host);if(seen)change?.('host',packet.host);return}
    const {snap}=packet
    if(!snap||!c.live&&!packet.full)return
    until=performance.now()+12000
    // Never bridge a frozen edit or a replacement engine to an old pose.
    const replaced=packet.full&&seen&&engineId!==packet.engineId
    if(replaced||('paused' in snap&&!!snap.paused!==!!c.s.paused)){
      frames=[];lastView=null;clock.reset()
    }
    if(replaced)c.h={}
    if(packet.full){
      c.s={news:c.s.news}
      if(seen&&lastView&&snap.time>=lastView.time&&clock.rebase(snap.time,performance.now()/1000))frames=[moving(lastView)]
      else{frames=[];clock.reset()}
    }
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
    appendFrame(frames,snap,lastView)
    clock.receive(snap.time,performance.now()/1000,c.s.paused)
    if(packet.full){
      // The server keeps viewer sockets open while replacing an engine.
      const attached=!c.live||engineId!==packet.engineId
      engineId=packet.engineId
      c.live=true
      if(studio&&attached)send('studio',shown)
      state?.('live')
      if(!seen){seen=true;ready?.(c)}
      else change?.('full',snap)
    }
    if(snap.minds)change?.('slow',snap)
    if(c.s.paused)redraw?.()
  }
  async function open(){
    if(stop)return
    try{
      const response=await fetch('/api/connect',{method:'POST',headers:{'X-Room-Key':key,'Content-Type':'application/json'},body:'{}',signal:opening.signal})
      if(stop)return
      if(response.status===403){wait=6000;return retry('denied')}
      const {url,role,trouble}=await response.json()
      if(stop)return
      c.role=role
      // The line is fine, but the world itself is starting again. The host may know why.
      if(trouble)state?.('waiting',trouble)
      socket=new WebSocket(url)
      socket.onopen=()=>{c.connection++;socket.send(key);until=performance.now()+25000;wait=700}
      socket.onmessage=e=>receive(JSON.parse(e.data))
      socket.onclose=()=>retry()
    }catch{retry()}
  }
  function retry(reason='waiting'){
    if(stop)return
    c.live=false;state?.(reason)
    retryTimer=setTimeout(open,wait);wait=Math.min(8000,wait*1.6)
  }
  const watch=setInterval(()=>{if(socket?.readyState===1&&performance.now()>until){until=performance.now()+20000;socket.close()}},2000)
  function pageHide(e){if(!e.persisted)dispose()}
  globalThis.addEventListener?.('pagehide',pageHide)
  function dispose(){
    if(stop)return
    stop=true;c.live=false
    opening.abort()
    clearInterval(watch);clearTimeout(retryTimer)
    globalThis.removeEventListener?.('pagehide',pageHide)
    if(socket){
      socket.onopen=socket.onmessage=socket.onclose=null
      socket.close();socket=null
    }
  }
  // State for the current animation frame, about three packets behind.
  c.view=()=>{
    if(frames.length<2||c.s.paused){lastView=c.s;return c.s}
    // Keep the buffer delay proportional to measured simulation time between packets.
    const speed=(frames.at(-1).time-frames[0].time)/Math.max(1,frames.length-1)
    const t=clock.at(performance.now()/1000,Math.max(.085,speed*2.4),frames.at(-1).time)
    if(t===null){lastView=c.s;return c.s}
    lastView=selectFrame(frames,t,c.s,lastView)
    return lastView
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
