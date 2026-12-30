// Reference windows match the server's 16 ms bins and 512 ms delay search.
const binMs=16, leading=32, binsPerFrame=16, maxClips=48
const taps=new WeakMap()

function tapPlayback(env){
  const clips=new Map(), audible=new Map(), voiceWavs=new WeakSet(), voiceBuffers=new WeakSet(), undo=[]
  function wrap(target,key,handler){
    const original=target?.[key]
    if(typeof original!=='function')return
    const wrapped=function(...args){return handler(original,this,args)}
    target[key]=wrapped
    undo.push(()=>{if(target[key]===wrapped)target[key]=original})
  }
  try{
    // The player has no bus tap. Observe only its local WAV response and the buffer
    // it schedules, without replaying it or making a second request.
    wrap(env,'fetch',(original,self,args)=>{
      const pending=original.apply(self,args)
      if(typeof args[0]!=='string'||!/^\/voice\/[^/?#]+\.wav\?/.test(args[0]))return pending
      return pending.then(response=>{
        if(!response.ok)return response
        const read=response.arrayBuffer
        try{
          response.arrayBuffer=async function(){
            const wav=await read.call(this)
            voiceWavs.add(wav)
            return wav
          }
        }catch{} // A frozen response remains usable by the player.
        return response
      })
    })
    wrap(env.BaseAudioContext?.prototype,'decodeAudioData',(original,self,args)=>{
      const voice=voiceWavs.has(args[0])
      const pending=original.apply(self,args)
      if(!voice)return pending
      return pending.then(buffer=>{
        voiceBuffers.add(buffer)
        return buffer
      })
    })
    wrap(env.AudioBufferSourceNode?.prototype,'start',(original,node,args)=>{
      const started=original.apply(node,args)
      const buffer=node.buffer
      if(!voiceBuffers.has(buffer))return started
      const at=Math.max(node.context.currentTime,args[0]||0)
      const offset=args[1]||0
      const end=at+Math.min(buffer.duration-offset,args[2]??Infinity)
      if(clips.size>=maxClips)clips.delete(clips.keys().next().value)
      const now=env.performance.now(),startMs=now+(at-heardAt(node.context,now,now))*1000
      const clip={context:node.context,at,offset,end,buffer,startMs}
      clips.set(node,clip);audible.set(node,{start:startMs,end:startMs+(end-at)*1000})
      while(audible.size>96)audible.delete(audible.keys().next().value)
      return started
    })
    wrap(env.AudioBufferSourceNode?.prototype,'stop',(original,node,args)=>{
      const stopped=original.apply(node,args)
      const clip=clips.get(node)
      if(clip){clip.end=Math.min(clip.end,Math.max(node.context.currentTime,args[0]||0));const span=audible.get(node);if(span)span.end=Math.min(span.end,clip.startMs+(clip.end-clip.at)*1000)}
      return stopped
    })
    wrap(env.HTMLMediaElement?.prototype,'play',(original,el,args)=>{
      let path=''
      try{path=new URL(el.currentSrc||el.src,env.location?.href||'http://localhost').pathname}catch{}
      if(!/^\/voice\/[^/]+\.wav$/.test(path))return original.apply(el,args)
      const key={},span={start:env.performance.now(),end:Infinity}
      audible.set(key,span)
      const done=()=>{span.end=env.performance.now();for(const event of ['pause','ended','error','emptied'])el.removeEventListener(event,done)}
      try{for(const event of ['pause','ended','error','emptied'])el.addEventListener(event,done,{once:true})}catch{}
      try{
        const pending=original.apply(el,args)
        if(pending?.then)pending.catch(done)
        return pending
      }catch(e){done();throw e}
    })
  }catch{
    // Audio keeps working in browsers that don't allow method instrumentation.
    for(const restore of undo.reverse())restore()
    undo.length=0
  }
  return {clips,audible,users:0,close(){
    for(const restore of undo.reverse())restore()
    clips.clear()
  }}
}

function heardAt(context,at,now){
  const stamp=context.getOutputTimestamp?.()
  if(stamp?.performanceTime>0)return stamp.contextTime+(at-stamp.performanceTime)/1000
  return context.currentTime-(context.baseLatency||0)-(context.outputLatency||0)+(at-now)/1000
}

function encode(energy){
  if(energy<1e-10)return 0
  return Math.max(1,Math.min(255,Math.round(255+24*Math.log10(energy))))
}

export function createPlaybackEcho(env=globalThis){
  let tap=taps.get(env)
  if(!tap){tap=tapPlayback(env);taps.set(env,tap)}
  tap.users++
  let closed=false
  return {
    voices(){
      if(closed)return []
      const now=env.performance.now(),out=[]
      for(const [node,span] of tap.audible){if(span.end<now-20000)tap.audible.delete(node);else out.push([span.start,span.end])}
      while(tap.audible.size>96)tap.audible.delete(tap.audible.keys().next().value)
      return out
    },
    frame(at){
      if(closed||!tap.clips.size||!Number.isFinite(at))return null
      const now=env.performance.now(), power=new Float64Array(leading+binsPerFrame)
      for(const [node,clip] of tap.clips){
        const {context,at:start,offset,end,buffer}=clip
        if(context.state!=='running'){tap.clips.delete(node);continue}
        const audioEnd=heardAt(context,at,now)
        const audioStart=audioEnd-power.length*binMs/1000
        if(end<audioStart){tap.clips.delete(node);continue}
        if(start>=audioEnd)continue
        const rate=buffer.sampleRate, samples=rate*binMs/1000
        const left=buffer.getChannelData(0), right=buffer.numberOfChannels>1?buffer.getChannelData(1):null
        const stop=Math.min(buffer.length,Math.round((end-start+offset)*rate))
        for(let bin=0;bin<power.length;bin++){
          const from=(audioStart+bin*binMs/1000-start+offset)*rate
          const first=Math.max(Math.round(offset*rate),Math.round(from))
          const last=Math.min(stop,Math.round(from+samples))
          let sum=0
          if(right){
            for(let i=first;i<last;i++)sum+=(left[i]*left[i]+right[i]*right[i])*.5
          }else{
            for(let i=first;i<last;i++)sum+=left[i]*left[i]
          }
          power[bin]+=sum/samples
        }
      }
      const encoded=Uint8Array.from(power,encode)
      return encoded.some(Boolean)?encoded:null
    },
    header(frames){
      if(!frames.length||frames.length>6)return ''
      const header=new Uint8Array(leading+frames.length*binsPerFrame)
      if(frames[0])header.set(frames[0].subarray(0,leading))
      for(let i=0;i<frames.length;i++){
        if(frames[i])header.set(frames[i].subarray(leading),leading+i*binsPerFrame)
      }
      return header.some(Boolean)?Array.from(header,n=>n.toString(16).padStart(2,'0')).join(''):''
    },
    close(){
      if(closed)return
      closed=true
      if(--tap.users===0){tap.close();taps.delete(env)}
    }
  }
}
