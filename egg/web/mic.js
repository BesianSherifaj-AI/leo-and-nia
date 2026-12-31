import {createLiveMic,reduceLiveMic} from './livemic.js'
import {msg} from './lang.js'
import {createPlaybackEcho} from './micecho.js'
import {judge} from './micguard.js'
import {stopPrefix} from './spoken.js'
import {createRoomCheck} from './microom.js'

// The record button: speak, and the words arrive as text. The sound goes to the local server only.
const audio={echoCancellation:true,noiseSuppression:true,channelCount:1}
// Studio lowers its own playback (sound.quiet). Leave echo removal off there to avoid
// clipping the first words while the browser adapts to the room on each new recording.
const heldAudio={...audio,echoCancellation:false}
const release=stream=>stream?.getTracks().forEach(t=>t.stop())
function explain(e){
  if(e.name==='NotAllowedError')return msg('The window may not use the microphone. Allow it in the address bar or in Windows settings.')
  if(e.name==='NotFoundError')return msg('There is no microphone.')
  return e.message||'The microphone stopped.'
}

// Recording must be exclusive, including before getUserMedia resolves. Live windows
// already arbitrate among themselves with egg-listen. Their shared lock prevents
// any recorder in another tab from picking up the same words. Never queue a press.
let owner,releasing
function reserveMic(interrupt){
  // V has already paused its own live mic. A separate phone recorder must turn
  // it off, including pending recognition, before accepting private speech.
  if(!interrupt)owner?.interrupt?.()
  if(owner)return {ready:false,release(){}}
  const ticket=owner={interrupt,ready:true,release(){
    if(owner!==ticket)return
    owner=null
    ticket.free?.()
    releasing=ticket.finished
  }}
  const locks=globalThis.navigator?.locks
  if(locks?.request){
    let answer
    ticket.ready=new Promise(resolve=>{answer=resolve})
    // A Web Lock is released asynchronously, including during a local V handoff.
    ticket.finished=Promise.resolve(releasing).then(()=>{
      if(owner!==ticket)return answer(false)
      return locks.request('egg-microphone',{mode:interrupt?'shared':'exclusive',ifAvailable:true},lock=>{
        if(!lock||owner!==ticket)return answer(false)
        return new Promise(free=>{ticket.free=free;answer(true)})
      })
    }).catch(()=>answer(false))
  }
  return ticket
}

export function createMic({api,button,done,fail,state,mark,pauseLive,echoCancellation=false}){
  let active=null,opening=null,queue=[],writing=false,closing=0
  const currentState=()=>active?(active.started?'on':'opening'):opening?'opening':writing||closing||queue.length?'writing':'off'
  function update(){
    // An older recorder can finish while the next Studio press awaits ownership.
    if(pauseLive&&opening&&!opening.admitted)return
    state(currentState())
  }
  function releaseRecording(recording){if(!recording.released){recording.released=true;release(recording.stream);recording.ticket.release()}}
  async function start(){
    if(active||opening||(!mark&&(writing||closing)))return
    const request={mark:mark?.()}
    opening=request
    // Keep the destination at keydown. Studio announces speaking only once it
    // owns the microphone, immediately before permission and local warm-up.
    if(pauseLive)pauseLive()
    else update()
    let stream,recording
    try{
      const ticket=request.ticket=reserveMic()
      const granted=ticket.ready===true||await ticket.ready
      if(opening!==request)return
      if(!granted){
        ticket.release();opening=null;update()
        fail(msg('Another window is listening now.'))
        return
      }
      if(pauseLive){request.admitted=true;update()}
      api('listening').catch(()=>{})
      if(!navigator.mediaDevices?.getUserMedia)throw Error('The microphone is unavailable in this window.')
      // Separate windows cannot lower Stage playback while recording.
      stream=await navigator.mediaDevices.getUserMedia({audio:echoCancellation?audio:heldAudio})
      if(opening!==request){release(stream);return}
      recording={stream,ticket,chunks:[],mark:request.mark,started:false,recorder:null,timer:0}
      const recorder=recording.recorder=new MediaRecorder(stream)
      recorder.ondataavailable=e=>{if(e.data.size)recording.chunks.push(e.data)}
      const started=()=>{if(active!==recording||recording.started)return;recording.started=true;recording.timer=setTimeout(()=>{if(active===recording)stop(false)},60000);update()}
      recorder.onstart=started
      if(typeof recorder.addEventListener==='function')recorder.addEventListener('start',started,{once:true})
      recorder.onstop=()=>finish(recording)
      const failed=e=>{
        if(active!==recording)return
        recording.failed=true;clearTimeout(recording.timer);active=null;releaseRecording(recording);fail(explain(e.error||e));update()
      }
      recorder.onerror=failed
      if(typeof recorder.addEventListener==='function')recorder.addEventListener('error',failed,{once:true})
      active=recording;opening=null
      recorder.start(250)
    }catch(e){
      const current=opening===request||active===recording
      if(recording){clearTimeout(recording.timer);if(active===recording)active=null;releaseRecording(recording)}
      else {release(stream);request.ticket?.release()}
      if(current){if(opening===request)opening=null;update();fail(explain(e))}
    }
  }
  function stop(explicit=true){
    if(opening){opening.ticket?.release();opening=null;update();fail(msg('You let go before the microphone was open. Hold V until it says Listening.'));return}
    const recording=active
    if(!recording)return update()
    recording.explicit=explicit
    clearTimeout(recording.timer)
    // The place is free at once: V pressed again right away opens the next recording while this one still ends.
    if(recording.recorder.state==='recording'){
      active=null;recording.closing=true;closing++
      try{recording.recorder.stop()}
      catch(e){
        recording.failed=true
        finish(recording)
        fail(explain(e))
      }
      releaseRecording(recording)
    }
    update()
  }
  async function finish(recording){
    if(recording.finished)return
    recording.finished=true
    clearTimeout(recording.timer)
    if(active===recording)active=null
    if(recording.closing){recording.closing=false;closing--}
    releaseRecording(recording)
    if(recording.failed){update();return}
    if(!recording.started){fail(msg('You let go before the microphone was open. Hold V until it says Listening.'));update();return}
    queue.push(recording);update();drain()
  }
  async function drain(){
    if(writing||!queue.length)return
    writing=true;update()
    const recording=queue.shift()
    try{
      const sound=new Blob(recording.chunks,{type:recording.recorder.mimeType})
      const r=await api('listen',sound)
      if(r.text)done(r.text,r,mark?recording.mark:!!recording.explicit,!!recording.explicit)
      else fail(msg('I could not make that out. Nothing was sent.'))
    }catch(e){fail(e.message||explain(e))}
    finally{writing=false;update();drain()}
  }
  button.onclick=()=>active||opening?stop():start()
  return {start,stop,get on(){return !!active||!!opening}}
}

const frameMs=256,hopMs=128,maxQuietMs=2*frameMs
const clausePauseMs=400
const roomWords=['apple','orange','block','ball','pen','eraser','spray','cube']

// Activity, partials and corrections each have one request in flight.
export function createLiveCapture({request,warm,caption,onSpeech,onWords,onQuiet,state,fail,onIssue=()=>{},early=true,onOpen=()=>{},echoing=()=>true}){
  const maxClauseMs=12288,maxQueued=12,maxFinals=early?3:8
  let session=null,generation=0,abort=new AbortController(),finalAbort=new AbortController(),finalEpoch=0
  let incoming=[],recent=[],previous=null,active=null,finals=[],finalCurrent=null,checkingFrame=null,untilQuiet=0
  let detecting=false,partialReading=null,finalReading=false,partialRetryAt=0,lastLanguage=''
  const pcm=frames=>new Blob(frames.map(f=>f.pcm),{type:'application/octet-stream'})

  function reset(finishUtterance=false,{keep=false}={}){
    const lost=keep?active:null,fallback=keep&&partialReading?.fallback?partialReading:null
    untilQuiet=finishUtterance&&(active||detecting||untilQuiet)?maxQuietMs:0
    abort.abort()
    abort=new AbortController()
    if(!keep){finalAbort.abort();finalAbort=new AbortController();finalEpoch++}
    generation++
    incoming=[]
    checkingFrame=null
    recent=[]
    previous=null
    active=null
    if(!keep){finals=[];finalCurrent=null;finalReading=false}
    detecting=false
    partialReading=null
    session?.node?.port.postMessage(generation)
    if(fallback)finish(fallback)
    if(lost)finish(lost,'')
  }
  function stop(){
    const old=session
    session=null
    const info={removed:old?.removed,voices:old?.echo?.voices?.()||[]}
    for(const segment of [...finals,finalCurrent,active].filter(Boolean))segment.info||=info
    if(partialReading?.fallback){partialReading.info||=info;finish(partialReading)}
    untilQuiet=0
    partialReading=null
    if(active){
      // A quarter second of checked quiet is enough, even after a short word.
      const cut=active.quiet*(active.frames[0]?.ms??frameMs)<250
      if(active.last==null||cut&&active.last-active.from<250){const lost=active;active=null;finish(lost,'')}
      else{
        if(checkingFrame&&!active.frames.includes(checkingFrame))incoming.unshift(checkingFrame)
        let left=400000-active.frames.reduce((bytes,frame)=>bytes+frame.pcm.byteLength,0)
        for(const frame of incoming){
          left-=frame.pcm.byteLength
          if(left<0)break
          active.frames.push(frame)
        }
        active.cut=cut
        finals.push(active)
        active=null
        refine()
      }
    }
    abort.abort();abort=new AbortController();generation++;incoming=[];recent=[];previous=null;detecting=false;checkingFrame=null
    old?.node?.port.postMessage(generation)
    if(!old)return
    old.events.abort()
    old.echo?.close()
    if(old.node){
      old.node.port.onmessage=null
      old.node.port.close()
      old.node.onprocessorerror=null
      old.node.disconnect()
    }
    old.source?.disconnect()
    release(old.stream)
    if(old.context){
      old.context.onstatechange=null
      old.context.close().catch(()=>{})
    }
    state('off')
  }
  function error(e,message=explain(e)){
    stop()
    fail(message,e)
  }
  async function start(){
    if(session)return
    const next=session={events:new AbortController()}
    partialRetryAt=0
    state('opening')
    try{
      if(!navigator.mediaDevices?.getUserMedia||typeof AudioWorkletNode!=='function')
        throw Error('The live microphone is unavailable in this window.')
      const ac=next.context=new AudioContext({sampleRate:16000})
      next.echo=createPlaybackEcho()
      ac.resume().catch(()=>{})
      const ask=echoCancellation=>navigator.mediaDevices.getUserMedia({audio:{...audio,echoCancellation}})
      // A plain "true" may quietly come back as off while another stream is open. "exact" is the real thing.
      const permission=ask({exact:true}).catch(e=>{if(e.name!=='OverconstrainedError'||session!==next)throw e;return ask(true)}).then(stream=>{
        if(session!==next){release(stream);return}
        next.stream=stream
        const ended=()=>{if(session===next)error(Object.assign(Error(),{status:503}),msg('The microphone was disconnected.'))}
        for(const track of stream.getAudioTracks()){
          track.addEventListener('ended',ended,{once:true,signal:next.events.signal})
          if(track.readyState==='ended'){ended();return}
        }
      })
      const prepared=Promise.resolve().then(()=>warm?.(next.events.signal))
      await Promise.all([permission,prepared])
      if(session!==next)return
      const stream=next.stream
      await ac.audioWorklet.addModule('/mic-pcm.js')
      if(session!==next)return
      next.source=ac.createMediaStreamSource(stream)
      next.node=new AudioWorkletNode(ac,'mic-pcm',{
        channelCount:1,channelCountMode:'explicit',outputChannelCount:[1],processorOptions:{samples:2048}
      })
      next.node.port.postMessage(generation)
      next.node.port.onmessage=({data})=>{
        if(session!==next||data.generation!==generation)return
        if(incoming.length>=maxQueued){reset(false,{keep:true});onIssue(msg('I lost a moment of sound. Please say it again.'));return}
        const lag=Number.isFinite(data.end)&&Number.isFinite(ac.currentTime)?Math.max(0,ac.currentTime-data.end)*1000:0
        const at=performance.now()-lag
        const ms=data.pcm.byteLength===4096?hopMs:frameMs
        incoming.push({pcm:data.pcm,at,ms,caption:caption(),echo:next.echo.frame(at)})
        check()
      }
      next.node.onprocessorerror=()=>error(Error('The live microphone audio processor stopped.'))
      next.source.connect(next.node)
      next.node.connect(ac.destination)
      next.removed=removes(stream)
      onOpen({removed:next.removed,opened:true,stream})
      const running=()=>{if(session===next&&ac.state==='running')state('on')}
      ac.onstatechange=running
      running()
      await ac.resume()
    }catch(e){if(session===next)error(e)}
  }
  const removes=stream=>stream?.getAudioTracks()[0]?.getSettings?.().echoCancellation===true
  async function check(){
    if(detecting||!incoming.length)return
    const epoch=generation,frame=incoming.shift()
    detecting=true;checkingFrame=frame
    try{
      const short=frame.ms===hopMs
      if(recent.length===(short?maxQueued:maxQueued/2))recent.shift()
      recent.push(frame)
      // Each echo reference covers 256 ms, aligned to the end of its PCM pair.
      const block=short?recent.slice(recent.length%2):recent
      const reference=short?block.filter((_,i)=>i%2===1):block
      const echo=echoing()&&session?.echo.header(reference.map(f=>f.echo))
      const body=pcm(echo?block:recent.slice(short?-4:-2))
      let result
      // A busy detector has already waited 250 ms. Retry this same packet in order.
      for(let attempt=0;attempt<3;attempt++){
        try{
          result=await request('activity',body,abort.signal,{echo,hop:short?hopMs:undefined})
          break
        }catch(e){
          if(epoch!==generation)return
          if(e.status!==503||attempt===2)throw e
        }
      }
      if(epoch!==generation)return
      const overlap=result.overlap===true||result.echo==='mixed'
      const echoOnly=frame.echoOnly=!overlap&&(result.echo===true||result.echo==='echo')
      const speech=result.speech===true&&!echoOnly
      const end=Number.isFinite(result.speechEndMs)?Math.max(0,Math.min(frame.ms,result.speechEndMs)):frame.ms
      const spokenAt=frame.at-frame.ms+end
      if(untilQuiet){
        untilQuiet=speech?maxQuietMs:Math.max(0,untilQuiet-frame.ms)
        previous=null
        recent=[]
        return
      }
      if(speech&&!active){
        const token=onSpeech(spokenAt)
        if(epoch!==generation)return
        if(token!=null){
          const lead=previous?recent.slice(short?-3:-2,-1).filter(f=>!f.echoOnly):[]
          active={token,frames:lead,quiet:0,partialAt:0,from:frame.at-frame.ms}
        }
      }
      previous=frame
      if(active){
        if(!echoOnly)active.frames.push(frame)
        if(speech){
          active.last=spokenAt
          if(overlap)active.overlap=true
        }
        active.quiet=speech?0:active.quiet+1
        const paused=active.quiet&&(frame.at-active.last>=clausePauseMs||!short&&active.quiet>=2)
        if(paused||active.frames.length*frame.ms>=maxClauseMs){
          const closed=active
          if(!active.quiet)previous=null
          active=null
          if(finals.length>=maxFinals){
            finish(finals.shift())
            onIssue(early?'Corrections fell behind. Available live words were kept.':msg('I could not write that down fast enough. Please say it again.'))
          }
          if(epoch!==generation)return
          finals.push(closed)
          refine()
        }
      }
      readPartial()
    }catch(e){if(epoch===generation)error(e)}
    finally{
      if(epoch===generation){
        detecting=false
        checkingFrame=null
        if(incoming.length)check()
        else onQuiet()
      }
    }
  }
  function captions(segment){
    return [...new Set(segment.frames.flatMap(f=>f.caption))]
  }

  function finish(segment,text=segment.partial||''){
    segment.done=true
    onWords(segment.token,text,captions(segment),true,segment.last,{from:segment.from,removed:segment.info?.removed??session?.removed,voices:segment.info?.voices||session?.echo.voices?.()||[],ms:segment.finalMs,cut:segment.cut,...segment.sure})
  }

  async function readPartial(){
    const segment=active
    if(!early||partialReading||!segment||segment.quiet||
       segment.partialAt&&(segment.frames.length-segment.partialAt)*segment.frames[0].ms<(segment.partial?frameMs:hopMs)||
       performance.now()<partialRetryAt)return
    // Re-reading a long clause for every new syllable makes previews fall behind.
    const epoch=generation,ms=segment.frames[0].ms
    const frames=segment.frames.slice(-2048/ms)
    const offset=(segment.frames.length-frames.length)*ms
    segment.partialAt=segment.frames.length
    partialReading=segment
    try{
      const result=await request('partial',pcm(frames),abort.signal)
      if(epoch!==generation||segment.done)return
      if(result.parts?.length){
        const cut=Math.min(segment.through||0,offset+384)
        const prefix=offset?(segment.parts||[]).filter(([at])=>at<cut):[]
        const tail=result.parts.map(([at,word])=>[at+offset,word])
        segment.parts=prefix.concat(prefix.length?tail.filter(([at])=>at>=cut):tail)
        segment.through=offset+frames.length*ms
        segment.partial=segment.parts.map(([,word])=>word).join(' ')
      }else if(result.text)segment.partial=result.text
      if(result.language==='sq'||result.language==='en')segment.language=result.language
      if(active===segment)onWords(segment.token,segment.partial||'',captions(segment),false,segment.last,{from:segment.from,removed:session?.removed,voices:session?.echo.voices?.()||[]})
    }catch(e){
      if(epoch===generation&&e.status===424)partialRetryAt=performance.now()+30000
    }
    finally{
      if(epoch===generation){
        partialReading=null
        if(segment.fallback&&!segment.done)finish(segment)
        if(epoch===generation)readPartial()
        onQuiet()
      }
    }
  }

  async function refine(){
    if(finalReading||!finals.length)return
    const segment=finalCurrent=finals.shift(),epoch=finalEpoch
    finalReading=true
    try{
      const started=performance.now()
      const result=await request('final',pcm(segment.frames),finalAbort.signal,{hint:early?segment.language:lastLanguage})
      if(epoch===finalEpoch){
        const text=result.text||''
        segment.finalMs=performance.now()-started
        segment.sure={unsure:result.unsure===true,poor:result.poor===true}
        if(['sq','en'].includes(result.language)&&!result.unsure&&text.trim().split(/\s+/u).length>=3)lastLanguage=result.language
        if(text)finish(segment,text)
      }
    }catch(e){
      if(epoch===finalEpoch)onIssue(segment.info?msg('I lost your last sentence. Please say it again.'):explain(e))
    }
    finally{
      if(epoch===finalEpoch){
        finalReading=false;finalCurrent=null
        // Keep the partial when correction is unavailable or returns no words.
        if(!segment.done){
          if(partialReading===segment&&!segment.partial)segment.fallback=true
          else finish(segment)
        }
        if(epoch===finalEpoch)refine()
        onQuiet()
      }
    }
  }
  return {start,stop,reset,
    resume(){
      const ac=session?.context
      if(ac?.state==='suspended')ac.resume().catch(()=>{})
    },
    // Read the settings again after an output device changes.
    check(){if(session?.node){session.removed=removes(session.stream);onOpen({removed:session.removed})}},
    get checking(){return detecting||incoming.length>0},
    get speaking(){return !!active},
    get writing(){return finalReading||finals.length>0}
  }
}

export function bindLiveMic({key,room,box,button,preview,countdown,form,onDraft,onReview,route,prefs,save,refresh,caption,notify,observerEvent,
  names=()=>[],paused=()=>false,sound=()=>null,say=()=>{},show=()=>{},status=()=>{},makeRoom=createRoomCheck,makeCapture=createLiveCapture,
  locks=globalThis.navigator?.locks,now=()=>performance.now()}){
  let draft=createLiveMic({delayMs:prefs.liveMicDelay,route:route()})
  let edited=!!box.value?.trim()
  let timer,retry,afterComposition,events,held=false,connected=false,composing=false,waiting=[],lastIssue
  // At once: a sentence goes to them when it ends, and nothing waits in the field.
  let lastTalk=now(),lastSure=-Infinity,switchedAt=now(),heldAt=null,halts=[],removed=false,listenId=0,lock=null,deviceTimer,idleTimer,stood=false,devices=null,deviceScan=0,roomStream,lastMs,captureState='off',lastStatus,nameWait=null,captionTimes=[]
  // Director edits a private draft. Only the dedicated spoken field can send automatically.
  const immediate=()=>!onDraft&&prefs.liveMicDelay===0
  const ready=()=>prefs.liveMic&&!document.hidden&&connected&&!held&&!paused()
  async function local(path,headers,body,signal,ms){
    const limit=new AbortController()
    const timeout=setTimeout(()=>limit.abort(new DOMException('The local speech server timed out.','TimeoutError')),ms)
    try{
      const r=await fetch('/api/'+path,{method:'POST',mode:'same-origin',redirect:'error',
        headers:{'X-Room-Key':key,...headers},body,signal:AbortSignal.any([signal,limit.signal])})
      const q=await r.json().catch(()=>null)
      signal.throwIfAborted()
      limit.signal.throwIfAborted()
      if(!r.ok||!q)throw Object.assign(Error(q?.error||'The local speech server did not answer.'),{status:r.status})
      return q
    }finally{clearTimeout(timeout)}
  }
  const capture=makeCapture({
    async warm(signal){
      const q=await local('listening',{'Content-Type':'application/json'},JSON.stringify({live:true,lang:prefs.speech||''}),signal,60000)
      if(!q.vad)throw Object.assign(Error('Voice activity detection is still starting.'),{status:503})
    },
    request(phase,body,signal,{echo,hint,hop}={}){
      const query=new URLSearchParams({phase,v:'2'})
      if(prefs.speech)query.set('lang',prefs.speech)
      if(phase==='activity')query.set('timing','1')
      if(hint)query.set('hint',hint)
      if(hop)query.set('hop',hop)
      const headers={'Content-Type':'application/octet-stream'}
      if(echo)headers['X-Listen-Echo']=echo
      if(phase==='final'){
        const items=room()?.s?.items
        const localWords=items&&roomWords.filter(word=>Object.hasOwn(items,word))
        if(localWords?.length)headers['X-Room-Words']=encodeURIComponent(localWords.join(','))
      }
      headers['X-Listen-Id']=String(listenId)
      // The first correction can spend up to 60 seconds loading its local model.
      return local('listen-live?'+query,headers,body,signal,phase==='activity'?3500:phase==='final'?65000:15000)
    },
    onIssue(message){
      const now=performance.now(),id=message.english||message
      if(lastIssue?.id===id&&now-lastIssue.at<(message.english?4000:30000))return
      lastIssue={id,at:now}
      notify(message)
    },
    // What residents say, with the times this window saw it: also lines that another window speaks.
    caption(){
      const texts=caption()||[],at=now()
      for(const value of texts){
        const prior=captionTimes.find(item=>item.text===value&&at-item.last<1500)
        if(prior)prior.last=at
        else captionTimes.push({text:value,first:at,last:at})
      }
      captionTimes=captionTimes.filter(item=>at-item.last<=20000)
      return texts
    },
    onSpeech(){
      const mark=route()
      if(immediate())return {mark}
      if(mark!==draft.routeKey){
        apply('route-change')
        return
      }
      return {...apply('speech-start').segment,mark}
    },
    onWords:words,
    onQuiet(){report();if(draft.pending&&!draft.segments.length)settle()},
    state(value){
      captureState=value
      if(value==='off'){deviceScan++;devices=null;roomStream=null;roomCheck.stop();roomCheck.reset()}
      button.dataset.state=value
      button.title=value==='opening'?'Preparing local speech recognition and opening the microphone.':
        value==='on'?'Live microphone is listening.':'Transcribe while you speak.'
      report()
    },
    fail(message,e){
      apply('disconnect')
      notify(message)
      if(e instanceof TypeError||e.name==='TimeoutError'||e.status>=500)retry=setTimeout(sync,2000)
      else if(e.name!=='NotFoundError')set(false) // A later devicechange can reopen the default input.
    },
    early:false,
    echoing:()=>!roomCheck.state.clear,
    onOpen(info){
      removed=info.removed
      if(info.opened){
        roomStream=info.stream
        roomCheck.start()
        const scan=++deviceScan
        deviceList().then(next=>{if(scan===deviceScan)devices=next})
      }
      report()
    }
  })
  // Measure the audio that reaches recognition using the same device and settings.
  const roomCheck=makeRoom({sound,change:()=>report(),media:()=>({getUserMedia:()=>roomStream.clone()})})
  // His sentence, or the game's own voice? Then to them, to the screen with [Send], or nowhere.
  function heard(segment,speech,endedAt,info){
    if(speech&&info.ms!=null)lastMs=info.ms
    const at=now(),to=endedAt??at,from=info.from??to,mark=segment.mark
    const seen=captionTimes.filter(item=>item.last>=from-16000),clips=info.voices||[]
    const meets=([a,b],[c,d])=>Math.min(b,d)>=Math.max(a,c)
    // A line shown now without a clip of this window comes from another window: its sound was never measured.
    const elsewhere=seen.some(item=>meets([item.first,item.last],[from,to])&&!clips.some(clip=>meets(clip,[item.first,item.last])))
    let text=speech,name=null
    if(speech&&nameWait){
      if(from-nameWait.to<2500){name=nameWait;text=name.text+', '+speech}
      dropName(!name)
    }
    const decision=judge({text,from,to,now:at,names:names(),things:roomWords,delay:roomCheck.state.delay,
      voices:[...clips,...seen.map(item=>[item.first,item.last])],
      said:[...new Set(seen.map(item=>item.text))].join(' '),
      near:seen.filter(item=>item.last>=from-1500).map(item=>item.text).join(' '),lines:seen.filter(item=>item.last>=from-1500).map(item=>item.text),
      clear:roomCheck.state.clear&&!elsewhere,removed:info.removed===true,poor:info.poor===true,talking:!!onDraft||at-lastTalk<75000&&at-lastSure<180000})
    if(decision.echo)roomCheck.reset()
    const told={mark:name?.mark||mark,unsure:info.unsure===true||name?.told.unsure===true,...(decision.like?{like:true}:{})}
    if(['send','join'].includes(decision.do)&&!decision.stop){
      const halted=halts.find(item=>from<item.at&&(!item.who||!decision.named?.length||decision.named.some(n=>item.who.includes(n))))
      if(halted){show(text,msg('You pressed Stop after you said this.'),told);return ''}
      if(paused()){show(text,msg('The game was paused, so this was not sent.'),told);return ''}
      if(info.cut){show(text,msg('The microphone closed before the end of this sentence.'),told);return ''}
    }
    if(!immediate()&&['send','join'].includes(decision.do)){
      // Never append a Stop to a previous order. Only operate on accepted, current
      // speech after the echo, poor quality, pause, cut and lateness checks above.
      const halt=!onDraft&&decision.do==='send'&&segment.generation===draft.generation&&stopPrefix(text,names())
      if(halt){
        const previous=draft.pending?.routeKey??draft.routeKey
        apply('cancel-countdown')
        if(edited||composing||afterComposition)edited=true
        else if(box.value.trim()){
          show(box.value.trim(),msg('You pressed Stop after you said this.'),{mark:previous})
          box.value='';mirror()
        }
        if(draft.delayMs!==null&&(decision.stop||told.unsure)){
          say(halt,told)
          if(decision.stop)return ''
        }
      }
      // The timed text box carries words only. Preserve the whole recording for
      // review, including any original address on a compound Stop.
      if(told.unsure){show(text,msg('I could not make that out well.'),told);return ''}
    }
    // Words without a name keep a talk going for 3 minutes at most, or a phone call would become orders.
    if(decision.do==='send'&&!decision.stop&&!told.unsure){
      lastTalk=at
      if(decision.named?.length)lastSure=at
    }
    if(decision.do==='show')show(text,decision.why,told)
    else if(decision.do==='join'&&immediate())waitForMore(text,to,told)
    else if(decision.do==='send'&&immediate()){
      say(text,told)
    }
    else return decision.do==='send'||decision.do==='join'?text:''
    return ''
  }
  // "Nia," and a breath, then "put your hands up" is one sentence.
  function waitForMore(text,to,told){
    const mine=nameWait={text:text.replace(/[\s\p{P}]+$/u,''),to,mark:told.mark,told}
    const look=()=>{
      if(nameWait!==mine)return
      if(capture.speaking||capture.writing)mine.timer=setTimeout(look,200)
      else dropName(true)
    }
    mine.timer=setTimeout(look,3000)
  }
  function dropName(visible){
    const mine=nameWait
    nameWait=null
    clearTimeout(mine?.timer)
    if(visible&&mine)show(mine.text,msg('Only a name or a thing was heard.'),mine.told)
  }
  function words(segment,speech,captions,final,endedAt,info={}){
    if(final&&!info.judged){
      speech=heard(segment,speech,endedAt,info)
      report()
      if(immediate())return
      captions=[] // already judged
    }
    // Replacing the input value during IME composition can drop uncommitted text.
    if(final&&(composing||afterComposition)){
      if(waiting.length<16)waiting.push([segment,speech,captions,final,endedAt,{judged:true}])
      else {
        apply('escape')
        notify('Live dictation fell behind while text was being composed.')
      }
      return
    }
    const {value,selectionStart,selectionEnd,selectionDirection,maxLength}=box
    if(final&&!immediate()&&segment?.generation!==draft.generation&&speech){show(speech,msg('Press Send.'),{mark:segment.mark});return}
    const result=apply(final?'final':'partial',{segment,text:speech,captions,composer:value,endedAt,realSpeech:final,
      selectionStart,selectionEnd,selectionDirection,maxLength})
    if(result.changed){
      const scroll=box.scrollLeft
      box.value=result.value
      onDraft?.()
      box.setSelectionRange(result.selectionStart,result.selectionEnd,result.selectionDirection)
      box.scrollLeft=scroll
      mirror()
    }
    if(result.full){
      apply('escape')
      notify('The message box is full. Send or edit this draft before dictating more.')
    }
  }
  function mirror(){
    if(preview.hidden)return
    const value=box.value
    preview.firstElementChild.textContent=value+(!value||/\s$/u.test(value)?'':' ')
    preview.scrollLeft=box.scrollLeft
  }
  function apply(type,extra={}){
    const previous=draft.generation,manual=draft.delayMs===null
    const result=reduceLiveMic(draft,{type,route:route(),now:performance.now(),...extra})
    draft=result.state
    // A cancelled or reviewed draft must stay manual even after a new utterance.
    if(!onDraft&&!result.send&&box.value?.trim()&&(draft.generation!==previous||result.reason==='focused'||
        type==='set-delay'&&(manual||draft.delayMs===null)))edited=true
    if(draft.generation!==previous){
      waiting=[]
      clearTimeout(afterComposition)
      afterComposition=null
      // When only the microphone closes, sync() follows and finished sentences are still written down.
      const closes=extra.keep||['restart','hidden','disconnect','disable'].includes(type)
      if(!closes&&(!immediate()||!['route-change','explicit-send'].includes(type)))capture.reset(['route-change','explicit-send','escape'].includes(type))
    }
    if(preview.lastElementChild.textContent!==result.preview)preview.lastElementChild.textContent=result.preview
    preview.hidden=!result.preview
    mirror()
    if(type!=='settle')schedule()
    return result
  }
  function schedule(){
    clearTimeout(timer)
    if(!ready()||!draft.pending||draft.segments.length){
      countdown.hidden=true
      return
    }
    const remaining=Math.max(0,draft.pending.deadline-performance.now())
    countdown.hidden=false
    countdown.style.setProperty('--left',remaining/draft.delayMs)
    timer=setTimeout(settle,Math.min(80,Math.max(16,remaining)))
  }
  // Every device with its place in the system: another default loudspeaker or microphone shows here.
  async function deviceList(){
    try{
      const rows=(await navigator.mediaDevices.enumerateDevices()).map(d=>[d.kind,d.deviceId,d.groupId,d.label].join()).sort()
      return {all:rows.join('\n'),inputs:rows.filter(row=>row.startsWith('audioinput')).join('\n')}
    }catch{return null}
  }
  async function deviceChanged(){
    const scan=++deviceScan
    const next=await deviceList(),before=devices
    if(scan!==deviceScan||!ready())return
    if(captureState==='off'){sync();return}
    if(next&&before&&next.all===before.all)return
    devices=next
    if(!next||!before||next.inputs!==before.inputs){capture.stop();sync()}
    else {roomCheck.reset();capture.check()}
  }
  function report(){
    const state=!prefs.liveMic?'off':paused()?'paused':held?'held':captureState!=='on'?'opening':capture.speaking?'speech':capture.writing||nameWait?'writing':'on'
    const clock=now(),talking=clock-lastTalk<75000&&clock-lastSure<180000
    const next={state,room:roomCheck.state,removed,ms:lastMs,talking,idle:clock-Math.max(switchedAt,lastTalk)>600000}
    const id=JSON.stringify([state,next.room.clear,next.room.found,removed,lastMs,next.idle,talking,prefs.liveMicDelay])
    if(id===lastStatus)return
    lastStatus=id
    status(next)
  }
  function settle(){
    if(ready()&&!capture.checking&&apply('settle',{focused:document.activeElement===box}).send){
      if(onReview)onReview()
      else if(!edited)form.requestSubmit()
    }
    schedule()
  }
  let liveTicket
  function interrupt(){
    const pending=capture.speaking||capture.writing||nameWait
    dropName(false)
    capture.reset()
    set(false)
    if(pending)notify(msg('I lost your last sentence. Please say it again.'))
  }
  function sync(){
    clearTimeout(retry)
    if(!prefs.liveMic||held){
      capture.stop()
      liveTicket?.release()
      liveTicket=null
    }else{
      const ticket=liveTicket??=reserveMic(interrupt)
      function admitted(ok){
        if(ticket!==liveTicket)return
        if(!ok){interrupt();notify(msg('Another window is listening now.'));return}
        if(ready())capture.start()
      }
      if(!ready())capture.stop()
      if(ticket.ready===true)admitted(true)
      else Promise.resolve(ticket.ready).then(admitted)
    }
    report()
  }
  // One window listens. The newest one takes the place, and the server holds the same rule for other browsers.
  function claim(){
    if(!locks?.request)return
    const mine=lock={}
    locks.request('egg-listen',{steal:true},()=>lock===mine?new Promise(resolve=>{mine.free=resolve}):undefined).catch(e=>{
      if(lock!==mine||e.name!=='AbortError')return
      lock=null
      set(false)
      notify(msg('Another window is listening now.'))
    })
  }
  function set(on){
    prefs.liveMic=!!on
    clearInterval(idleTimer)
    if(on){
      switchedAt=now()
      listenId=Math.round(performance.timeOrigin+performance.now())
      idleTimer=setInterval(report,5000)
      if(!lock)claim()
    }else{
      const old=lock
      lock=null
      old?.free?.()
      dropName(true)
    }
    button.setAttribute('aria-checked',String(prefs.liveMic))
    if(on&&!events){
      events=new AbortController()
      const {signal}=events
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden)apply('hidden')
        sync()
      },{signal})
      addEventListener('pagehide',()=>{
        apply('hidden')
        capture.stop()
      },{signal})
      addEventListener('pageshow',sync,{signal})
      const resumeCapture=e=>{if(observerEvent?.(e))return;capture.resume()}
      document.addEventListener('pointerdown',resumeCapture,{signal})
      document.addEventListener('keydown',resumeCapture,{signal})
      navigator.mediaDevices?.addEventListener?.('devicechange',()=>{
        clearTimeout(deviceTimer)
        deviceTimer=setTimeout(deviceChanged,500)
      },{signal})
      box.addEventListener('input',()=>{edited=!!box.value.trim();mirror()},{signal})
      box.addEventListener('scroll',mirror,{signal})
      box.addEventListener('compositionstart',()=>{
        composing=true;edited=true
        clearTimeout(afterComposition)
        afterComposition=null
      },{signal})
      box.addEventListener('compositionend',()=>{
        composing=false
        afterComposition=setTimeout(()=>{
          afterComposition=null
          const pending=waiting
          waiting=[]
          for(const args of pending)words(...args)
        },0)
      },{signal})
    }else if(!on&&events){
      events.abort()
      events=null
      clearTimeout(deviceTimer)
      deviceScan++
      composing=false
    }
    apply(on?'enable':'disable')
    sync()
    save()
    refresh()
  }
  button.onclick=()=>set(!prefs.liveMic)
  report()
  return {set,
    delay(value){
      prefs.liveMicDelay=value
      apply('set-delay',{delayMs:value})
      save()
      report()
    },
    connection(on){
      connected=on
      if(!on&&prefs.liveMic)apply('disconnect')
      sync()
    },
    pushToTalk(on){
      if(held===on)return
      held=on
      if(on)heldAt=now()
      if(on&&prefs.liveMic)apply('restart')
      sync()
    },
    destination(){if(prefs.liveMic)apply('route-change')},
    sent(){edited=false;if(prefs.liveMic)apply('explicit-send')},
    talked(){lastTalk=now();lastSure=lastTalk;report()},
    halted(who,{held=false}={}){
      const at=held&&heldAt!=null?heldAt:now(),list=who===undefined||who==='everyone'?null:Array.isArray(who)?who:[who]
      halts.push({at,who:list});if(halts.length>8)halts.shift()
      dropName(true)
      if(!immediate()&&(draft.pending||draft.segments.length))apply('escape',{keep:true})
    },
    world(){
      const now=!!paused()
      if(now===stood)return
      stood=now
      if(prefs.liveMic){if(now&&!immediate())apply('hidden');sync()}
    },
    escape(){
      if(immediate()){
        if(!prefs.liveMic||!capture.speaking&&!capture.writing&&!nameWait)return false
        dropName(false)
        capture.reset(true)
        report()
        return true
      }
      if(!draft.pending&&!draft.segments.length)return false
      apply('escape')
      return true
    }
  }
}
