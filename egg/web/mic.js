import {createLiveMic,reduceLiveMic} from './livemic.js'
import {msg} from './lang.js'
import {createPlaybackEcho} from './micecho.js'

// The record button: speak, and the words arrive as text. The sound goes to the local server only.
const audio={echoCancellation:true,noiseSuppression:true,channelCount:1}
const release=stream=>stream?.getTracks().forEach(t=>t.stop())
function explain(e){
  if(e.name==='NotAllowedError')return msg('The window may not use the microphone. Allow it in the address bar or in Windows settings.')
  if(e.name==='NotFoundError')return msg('There is no microphone.')
  return e.message||'The microphone stopped.'
}

export function createMic({api,button,done,fail,state}){
  let recorder=null,stream=null,chunks=[],timer=0,wanted=false,opening=false,writing=false
  async function start(){
    if(recorder||writing)return
    wanted=true
    if(opening)return
    opening=true
    state('opening')
    try{
      api('listening').catch(()=>{})
      if(!navigator.mediaDevices?.getUserMedia)throw Error('The microphone is unavailable in this window.')
      stream=await navigator.mediaDevices.getUserMedia({audio})
      if(!wanted){
        release(stream)
        stream=null
        state('off')
        return
      }
      chunks=[]
      recorder=new MediaRecorder(stream)
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      recorder.onstop=finish
      recorder.start(250)
      timer=setTimeout(stop,60000)
      state('on')
    }catch(e){
      wanted=false
      recorder=null
      release(stream)
      stream=null
      state('off')
      fail(explain(e))
    }
    finally{opening=false}
  }
  function stop(){
    wanted=false
    clearTimeout(timer)
    if(recorder?.state==='recording')recorder.stop()
  }
  async function finish(){
    const sound=new Blob(chunks,{type:recorder.mimeType})
    recorder=null
    chunks=[]
    release(stream)
    stream=null
    writing=true
    state('writing')
    try{
      const r=await api('listen',sound)
      if(r.text)done(r.text,r)
      else fail(msg('I heard no words. Try again a little closer to the microphone.'))
    }catch(e){fail(e.message)}
    finally{
      writing=false
      state('off')
    }
  }
  button.onclick=()=>recorder||wanted?stop():start()
  return {start,stop,get on(){return !!recorder||wanted}}
}

const frameMs=256,hopMs=128,maxQuietMs=2*frameMs
const clausePauseMs=400
const roomWords=['apple','orange','block','ball','pen','eraser','spray','cube']

// Activity, partials and corrections each have one request in flight.
export function createLiveCapture({request,warm,caption,onSpeech,onWords,onQuiet,state,fail,onIssue=()=>{}}){
  const maxClauseMs=12288,maxQueued=12,maxFinals=3
  let session=null,generation=0,abort=new AbortController()
  let incoming=[],recent=[],previous=null,active=null,finals=[],untilQuiet=0
  let detecting=false,partialReading=null,finalReading=false,partialRetryAt=0
  const pcm=frames=>new Blob(frames.map(f=>f.pcm),{type:'application/octet-stream'})

  function reset(finishUtterance=false){
    untilQuiet=finishUtterance&&(active||detecting||untilQuiet)?maxQuietMs:0
    abort.abort()
    abort=new AbortController()
    generation++
    incoming=[]
    recent=[]
    previous=null
    active=null
    finals=[]
    detecting=false
    partialReading=null
    finalReading=false
    session?.node?.port.postMessage(generation)
  }
  function stop(){
    const old=session
    session=null
    reset()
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
  function error(e){
    stop()
    fail(explain(e),e)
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
      const permission=navigator.mediaDevices.getUserMedia({audio}).then(stream=>{
        if(session===next)next.stream=stream
        else release(stream)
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
        if(incoming.length>=maxQueued)return error(Error('Live microphone activity checks fell behind.'))
        const lag=Number.isFinite(data.end)&&Number.isFinite(ac.currentTime)?Math.max(0,ac.currentTime-data.end)*1000:0
        const at=performance.now()-lag
        const ms=data.pcm.byteLength===4096?hopMs:frameMs
        incoming.push({pcm:data.pcm,at,ms,caption:caption(),echo:next.echo.frame(at)})
        check()
      }
      next.node.onprocessorerror=()=>error(Error('The live microphone audio processor stopped.'))
      for(const track of stream.getAudioTracks())track.addEventListener('ended',()=>{if(session===next)error(Error('The microphone was disconnected.'))},{once:true,signal:next.events.signal})
      next.source.connect(next.node)
      next.node.connect(ac.destination)
      const running=()=>{if(session===next&&ac.state==='running')state('on')}
      ac.onstatechange=running
      running()
      await ac.resume()
    }catch(e){if(session===next)error(e)}
  }
  async function check(){
    if(detecting||!incoming.length)return
    const epoch=generation,frame=incoming.shift()
    detecting=true
    try{
      const short=frame.ms===hopMs
      if(recent.length===(short?maxQueued:maxQueued/2))recent.shift()
      recent.push(frame)
      // Each echo reference covers 256 ms, aligned to the end of its PCM pair.
      const block=short?recent.slice(recent.length%2):recent
      const reference=short?block.filter((_,i)=>i%2===1):block
      const echo=session?.echo.header(reference.map(f=>f.echo))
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
          active={token,frames:lead,quiet:0,partialAt:0}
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
            onIssue('Corrections fell behind. Available live words were kept.')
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
        if(incoming.length)check()
        else onQuiet()
      }
    }
  }
  function captions(segment){
    return segment.overlap?[]:[...new Set(segment.frames.flatMap(f=>f.caption))]
  }

  function finish(segment,text=segment.partial||''){
    segment.done=true
    onWords(segment.token,text,captions(segment),true,segment.last)
  }

  async function readPartial(){
    const segment=active
    if(partialReading||!segment||segment.quiet||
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
      if(active===segment)onWords(segment.token,segment.partial||'',captions(segment),false,segment.last)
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
    const segment=finals.shift(),epoch=generation
    finalReading=true
    try{
      const result=await request('final',pcm(segment.frames),abort.signal,{hint:segment.language})
      if(epoch===generation&&result.text)finish(segment,result.text)
    }catch(e){
      if(epoch===generation)onIssue(explain(e))
    }
    finally{
      if(epoch===generation){
        finalReading=false
        // Keep the partial when correction is unavailable or returns no words.
        if(!segment.done){
          if(partialReading===segment&&!segment.partial)segment.fallback=true
          else finish(segment)
        }
        if(epoch===generation)refine()
        onQuiet()
      }
    }
  }
  return {start,stop,reset,
    resume(){
      const ac=session?.context
      if(ac?.state==='suspended')ac.resume().catch(()=>{})
    },
    get checking(){return detecting||incoming.length>0}
  }
}

export function bindLiveMic({key,room,box,button,preview,countdown,form,route,prefs,save,refresh,caption,notify}){
  let draft=createLiveMic({delayMs:prefs.liveMicDelay,route:route()})
  let timer,retry,afterComposition,events,held=false,connected=false,composing=false,waiting=[],lastIssue
  const ready=()=>prefs.liveMic&&!document.hidden&&connected&&!held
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
  const capture=createLiveCapture({
    async warm(signal){
      const status=await local('listening',{'Content-Type':'application/json'},JSON.stringify({live:true}),signal,60000)
      if(!status.vad)throw Object.assign(Error('Voice activity detection is still starting.'),{status:503})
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
      return local('listen-live?'+query,headers,body,signal,phase==='activity'?3500:15000)
    },
    onIssue(message){
      const now=performance.now()
      if(lastIssue?.message===message&&now-lastIssue.at<30000)return
      lastIssue={message,at:now}
      notify(message)
    },
    caption,
    onSpeech(){
      if(route()!==draft.routeKey){
        apply('route-change')
        return
      }
      return apply('speech-start').segment
    },
    onWords:words,
    onQuiet(){if(draft.pending&&!draft.segments.length)settle()},
    state(value){
      button.dataset.state=value
      button.title=value==='opening'?'Preparing local speech recognition and opening the microphone.':
        value==='on'?'Live microphone is listening.':'Transcribe while you speak.'
    },
    fail(message,e){
      apply('disconnect')
      notify(message)
      if(e instanceof TypeError||e.name==='TimeoutError'||e.status>=500)retry=setTimeout(sync,2000)
      else set(false)
    }
  })
  function words(segment,speech,captions,final,endedAt){
    // Replacing the input value during IME composition can drop uncommitted text.
    if(final&&(composing||afterComposition)){
      if(waiting.length<16)waiting.push([segment,speech,captions,final,endedAt])
      else {
        apply('escape')
        notify('Live dictation fell behind while text was being composed.')
      }
      return
    }
    const {value,selectionStart,selectionEnd,selectionDirection,maxLength}=box
    const result=apply(final?'final':'partial',{segment,text:speech,captions,composer:value,endedAt,realSpeech:final,
      selectionStart,selectionEnd,selectionDirection,maxLength})
    if(result.changed){
      const scroll=box.scrollLeft
      box.value=result.value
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
    const previous=draft.generation
    const result=reduceLiveMic(draft,{type,route:route(),now:performance.now(),...extra})
    draft=result.state
    if(draft.generation!==previous){
      waiting=[]
      clearTimeout(afterComposition)
      afterComposition=null
      capture.reset(['route-change','explicit-send','escape'].includes(type))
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
  function settle(){
    if(ready()&&!capture.checking&&apply('settle',{focused:document.activeElement===box}).send)form.requestSubmit()
    schedule()
  }
  function sync(){
    clearTimeout(retry)
    if(ready())capture.start()
    else capture.stop()
  }
  function set(on){
    prefs.liveMic=!!on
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
      document.addEventListener('pointerdown',capture.resume,{signal})
      document.addEventListener('keydown',capture.resume,{signal})
      box.addEventListener('input',mirror,{signal})
      box.addEventListener('scroll',mirror,{signal})
      box.addEventListener('compositionstart',()=>{
        composing=true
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
      composing=false
    }
    apply(on?'enable':'disable')
    sync()
    save()
    refresh()
  }
  button.onclick=()=>set(!prefs.liveMic)
  if(prefs.liveMic)set(true)
  return {set,
    delay(value){
      prefs.liveMicDelay=value
      apply('set-delay',{delayMs:value})
      save()
    },
    connection(on){
      connected=on
      if(!on&&prefs.liveMic)apply('disconnect')
      sync()
    },
    pushToTalk(on){
      if(held===on)return
      held=on
      if(on&&prefs.liveMic)apply('restart')
      sync()
    },
    destination(){if(prefs.liveMic)apply('route-change')},
    sent(){if(prefs.liveMic)apply('explicit-send')},
    escape(){
      if(!draft.pending&&!draft.segments.length)return false
      apply('escape')
      return true
    }
  }
}
