import {ownerPhone,publicView} from './public-view.js'
import {createSettingsClient} from './settings-client.js'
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
const QUIET=45000,HINT=12000
export function between(a,b,t){
  const mix=(from,to)=>Object.fromEntries(Object.entries(to||{}).map(([k,v])=>[k,jumped(from?.[k],v)&&v.x!==undefined?v:blend(from?.[k],v,t)]))
  const caption=a.caption?.id===b.caption?.id&&a.caption?.key===b.caption?.key?blend(a.caption,b.caption,t):b.caption
  return {time:a.time+(b.time-a.time)*t,caption,people:mix(a.people,b.people),items:mix(a.items,b.items),gear:mix(a.gear,b.gear)}
}
const moving=snap=>({time:snap.time,caption:snap.caption,people:snap.people,items:snap.items,gear:snap.gear})

export function appendFrame(frames,snap,base){
  frames.push(moving(snap))
  if(frames.length>14){frames.shift();delete frames.bridgeUntil}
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

const RATE_GAP=.2,MIN_PACKET=.030
export function createPresentationClock(delay=.085){
  let lastPacket=-Infinity,lastReceive=0,presented=null,lastRead=0,rate=1,samples=[]
  const reset=()=>{lastPacket=-Infinity;lastReceive=0;presented=null;lastRead=0;rate=1;samples=[]}
  return {
    reset,
    rebase(world,wall){
      // A distant full snapshot starts a fresh buffer, even on the same engine.
      const kept=presented===null||(world>=presented-.5&&world-presented<=2*Math.max(1,rate))
      if(!kept)reset()
      if(Number.isFinite(world)&&Number.isFinite(wall)){lastPacket=world;lastReceive=wall;samples=[]}
      return kept
    },
    receive(world,wall,paused=false){
      if(!Number.isFinite(world)||!Number.isFinite(wall)||world<lastPacket)return
      const elapsed=Math.max(0,wall-lastReceive),delta=world-lastPacket
      if(paused)samples=[]
      else if(elapsed>RATE_GAP)samples=[]
      else if(lastPacket>-Infinity&&delta>0&&(elapsed>=.008||samples.length)){
        // A burst may deliver multiple snapshots in the same browser turn.
        // Keep their world time in the preceding interval. Dropping it makes
        // paired packets look like a world running at half speed.
        if(elapsed<.008){
          const tail=samples.at(-1)
          tail[0]+=delta;tail[1]+=elapsed;tail[2]=Math.max(tail[2],delta)
        }else{
          samples.push([delta,elapsed,delta]);if(samples.length>4)samples.shift()
        }
        const total=samples.reduce((a,b)=>[a[0]+b[0],a[1]+b[1]],[0,0])
        // Even several queued batches can drain faster than the worker.
        // worker.js publishes unpaused snapshots at least 30 ms apart.
        // Bound only a merged window by the largest individual world step.
        const batched=samples.some(([world,,step])=>world>step)
        const ceiling=batched?Math.max(...samples.map(s=>s[2]))/MIN_PACKET:20
        rate=Math.max(.1,Math.min(20,ceiling,total[0]/total[1]))
      }
      lastPacket=world;lastReceive=wall
    },
    at(wall,wait=delay,latest=lastPacket,step=0){
      if(lastPacket===-Infinity||!Number.isFinite(wall))return null
      const ceiling=Number.isFinite(latest)?latest:lastPacket
      const target=Math.min(lastPacket+Math.max(0,wall-lastReceive)*rate-wait,ceiling)
      if(presented===null)presented=target
      else if(target>presented){
        const elapsed=Math.max(0,wall-lastRead),ahead=target-presented
        // Repeated render stalls can empty every rate window. Use retained
        // packet spacing at the worker's fastest publish cadence in that case.
        const pace=elapsed>RATE_GAP&&!samples.length?Math.max(rate,Math.min(20,step/MIN_PACKET)):rate
        // After several lost buffers there is no real motion left to replay.
        // Resume at the buffered target, scaling the cutoff for fast worlds.
        if(ahead>Math.max(2,20*wait))presented=target
        else presented+=Math.min(ahead,elapsed*pace*(1+Math.min(.14,ahead*.18)))
        presented=Math.min(presented,ceiling)
      }
      lastRead=wall
      return presented
    }
  }
}

export function connect(key,{ready,change,error,note,closed,state,studio,redraw,feed,snapshot}){
  // The original single-window studio still includes the owner's private controls.
  // An unspecified connection anywhere else gets only the Stage controls.
  feed??=studio&&['/','/index.html'].includes(globalThis.location?.pathname)?'D':'S'
  const c={s:{},h:{},connection:0,live:false,role:'',send,dispose}
  let playbackSession=0
  let socket,engineId,mailed=false,seen=false,stop=false,shown=false,frames=[],lastView=null,wait=700,until=0,retryTimer,lastPicture=0,hinted=false,lastWatch=performance.now()
  const opening=new AbortController()
  const clock=createPresentationClock()
  studio?.then(()=>{shown=true;if(c.live)send('studio',true)})
  let saveId,history,historySerial=0
  const pending=new Map()
  const director=()=>c.role==='host'&&feed==='D'
  const settings=createSettingsClient(transmit,director)
  if(feed==='D')c.settings=settings.api
  function failPending(){
    for(const finish of pending.values())finish(false)
    pending.clear()
    history?.finish(null)
  }
  function transmit(args){
    if(socket?.readyState===1&&c.live&&c.role==='host'){
      try{socket.send(JSON.stringify(args));return true}catch{}
    }
    error?.('Not connected right now.')
    return false
  }
  c.earlierChat=()=>{
    if(!director()||!c.live)return Promise.resolve(null)
    if(history)return history.promise
    const id=String(++historySerial),{promise,resolve}=Promise.withResolvers()
    const finish=value=>{clearTimeout(timeout);history=null;resolve(value)}
    const timeout=setTimeout(()=>finish(null),15000)
    history={id,promise,finish}
    if(!transmit(['chatHistory',id]))finish(null)
    return promise
  }
  // A socket write is not a delivery. Only the executing worker can confirm it.
  function deliverWithId(id,...args){
    const [kind,target,,to]=args
    const names=kind==='phone'?target.to||target.live?.filter(n=>n!=='You')||[]:
      kind==='chat'&&target==='Room'?[to]:[target]
    const owners=Object.fromEntries(names.filter(n=>n&&!['everyone','anyone'].includes(n)).map(n=>[n,c.s.minds?.[n]?.residentId||null]))
    return new Promise(resolve=>{
      const timeout=setTimeout(()=>finish(false),15000)
      function finish(ok){clearTimeout(timeout);pending.delete(id);resolve(ok)}
      pending.set(id,finish)
      if(!transmit(['deliver',id,owners,args]))finish(false)
    })
  }
  const deliver=(...args)=>deliverWithId(crypto.randomUUID(),...args)
  c.deliver=deliver
  c.deliverWithId=deliverWithId
  function send(...args){
    if(args[0]==='thing'&&['instrument choices','meter-install'].includes(args[1])&&!director())return false
    if(args[0]==='save')args.push(saveId=crypto.randomUUID())
    if(args[0]==='editor'&&args[1]?.editor)args[1]={...args[1],session:engineId}
    if(['stop','chat','direct','task'].includes(args[0])){
      if(!c.live||c.role!=='host')return transmit(args)
      deliver(...args).then(ok=>{if(!ok)error?.('Message not sent. Check the text and recipient.')})
      return true
    }
    return transmit(args)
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
    if(Object.hasOwn(packet,'instrumentChoices')){
      if(director()&&c.live)change?.('instrumentChoices',packet.instrumentChoices)
      return
    }
    if(Object.hasOwn(packet,'settings.session')){
      if(director())settings.session(packet['settings.session']?.resumeToken)
      return
    }
    if(Object.hasOwn(packet,'settings.read')||Object.hasOwn(packet,'settings.ack')){
      if(director()){
        const kind=Object.hasOwn(packet,'settings.read')?'settings.read':'settings.ack'
        settings.receive(kind,packet[kind])
      }
      return
    }
    if(Object.hasOwn(packet,'ownerPhone')){
      const mail=c.role==='host'&&feed==='P'&&ownerPhone(packet)?.ownerPhone
      if(mail?.phone){mailed=true;c.h.phone=mail.phone;if(seen)change?.('host',{phone:mail.phone})}
      if(mail?.reply)change?.('phoneNote',mail)
      return
    }
    if(!director()){
      const kind=packet.snap||packet.closed?'A':packet.host?(c.role==='host'?feed:''):'H'
      packet=publicView(kind,packet)
      if(!packet)return
    }
    if(packet.chatHistory){
      const {request,session,rows}=packet.chatHistory
      if(director()&&history&&history.id===request)history.finish(Array.isArray(rows)?{session,rows}:null)
      return
    }
    if(packet.receipt){pending.get(packet.receipt)?.(packet.ok===true);return}
    if(packet.privateScene)Object.assign(c.s,packet.privateScene)
    if(packet.closed){dispose();closed?.();return}
    if(packet.error){error?.(packet.error);return}
    if(packet.consoleInstallChoices){change?.('consoleChoices',packet.consoleInstallChoices);return}
    if(packet.ran){change?.('ran',packet.ran);return}
    if(packet.note){if(!packet.saveId||packet.saveId===saveId)(note||error)?.(packet.note);return}
    if(packet.conversations){
      if(feed==='D'&&c.s.phoneDisplays)Object.assign(c.s.phoneDisplays,packet.conversations)
      return
    }
    if(mailed&&packet.host)delete packet.host.phone // The full mail has already come.
    if(packet.host){Object.assign(c.h,packet.host);if(seen)change?.('host',packet.host);return}
    const {snap}=packet
    if(!snap||!c.live&&!packet.full)return
    lastPicture=performance.now();hinted=false;until=lastPicture+QUIET
    // Never bridge a frozen edit or a replacement engine to an old pose.
    const replaced=packet.full&&seen&&engineId!==packet.engineId
    if(replaced||('paused' in snap&&!!snap.paused!==!!c.s.paused)){
      frames=[];lastView=null;clock.reset()
    }
    if(replaced){failPending();c.h={};mailed=false}
    if(packet.full){
      // Keep repeated frames in the same audio session. A replacement engine or a reset can reuse caption ids.
      if(!seen||replaced||snap.time<c.s.time)playbackSession++
      c.s={news:c.s.news}
      if(seen&&lastView&&snap.time>=lastView.time&&clock.rebase(snap.time,performance.now()/1000))frames=[moving(lastView)]
      else{frames=[];lastView=null;clock.reset()}
    }
    // Progress updates leave the cells of a running build out.
    if(snap.plot&&!snap.plot.cells)snap.plot.cells=c.s.plot?.cells||[]
    blocks(packet)
    if(packet.forms){const [add,drop]=packet.forms,gone=new Set([...drop,...add.map(f=>f.id)]);c.s.forms=(c.s.forms||[]).filter(f=>!gone.has(f.id)).concat(add);c.s.formRev=(c.s.formRev||0)+1}
    if(snap.shots){c.s.shots=[...(c.s.shots||[]),...snap.shots].slice(-60);delete snap.shots}
    Object.assign(c.s,snap)
    c.s.session=playbackSession
    snapshot?.(c.s)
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
      if(attached&&feed==='D')settings.attach(engineId)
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
      if(c.role!==role){
        failPending()
        c.h={};mailed=false;c.s={};frames=[];lastView=null;engineId=null;clock.reset()
      }
      c.role=role
      // The line is fine, but the world itself is starting again. The host may know why.
      if(trouble)state?.('waiting',trouble)
      const line=socket=new WebSocket(url)
      let ended=false
      line.onopen=()=>{if(socket!==line||stop||ended)return;c.connection++;line.send(role==='host'&&feed!=='S'?feed+':'+key:key);lastPicture=performance.now();hinted=false;until=lastPicture+QUIET;wait=700}
      line.onmessage=e=>{if(socket===line&&!stop&&!ended)receive(JSON.parse(e.data))}
      line.onclose=()=>{if(socket===line&&!stop&&!ended){ended=true;retry()}}
    }catch{retry()}
  }
  function retry(reason='waiting'){
    if(stop)return
    c.live=false;failPending();settings.detach();state?.(reason)
    retryTimer=setTimeout(open,wait);wait=Math.min(8000,wait*1.6)
  }
  const watch=setInterval(()=>{
    const now=performance.now()
    if(now-lastWatch>6000){lastWatch=now;until=Math.max(until,now+5000);return}
    lastWatch=now
    if(socket?.readyState===1&&c.live&&studio&&now-lastPicture>=HINT&&!hinted){hinted=true;note?.('The world is busy for a moment. The line and the minds are kept.')}
    if(socket?.readyState===1&&now>until)socket.close(4000,'No picture of the world')
  },2000)
  watch.unref?.()
  function pageHide(e){if(!e.persisted)dispose()}
  globalThis.addEventListener?.('pagehide',pageHide)
  function dispose(){
    if(stop)return
    stop=true;c.live=false;failPending();settings.dispose()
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
    // Skip the displayed bridge pose until it leaves the ring. It can be minutes old.
    const first=frames.bridgeUntil==null?0:1
    const step=(frames.at(-1).time-frames[first].time)/Math.max(1,frames.length-1-first)
    const t=clock.at(performance.now()/1000,Math.max(.085,step*2.4),frames.at(-1).time,step)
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
