import {createLiveMic,reduceLiveMic} from './livemic.js'

// The record button: speak, and the words arrive as text. The sound goes to the local server only.
const audio={echoCancellation:true,noiseSuppression:true,channelCount:1}
const release=stream=>stream?.getTracks().forEach(t=>t.stop())
function explain(e){
  if(e.name==='NotAllowedError')return 'The window may not use the microphone. Allow it in the address bar or in Windows settings.'
  if(e.name==='NotFoundError')return 'There is no microphone.'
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
      else fail('I heard no words. Try again a little closer to the microphone.')
    }catch(e){fail(e.message)}
    finally{
      writing=false
      state('off')
    }
  }
  button.onclick=()=>recorder||wanted?stop():start()
  return {start,stop,get on(){return !!recorder||wanted}}
}

// One activity request and one recognition request at a time. Audio lives only
// in these bounded buffers and the server request bodies.
export function createLiveCapture({request,caption,onSpeech,onWords,onQuiet,state,fail}){
  const maxFrames=48,maxQueued=6,maxFinals=3
  let session=null,generation=0,abort=new AbortController()
  let incoming=[],previous=null,active=null,finals=[],detecting=false,reading=false,untilQuiet=0
  const pcm=frames=>new Blob(frames.map(f=>f.pcm),{type:'application/octet-stream'})

  function reset(finishUtterance=false){
    untilQuiet=finishUtterance&&(active||detecting||untilQuiet)?2:0
    abort.abort()
    abort=new AbortController()
    generation++
    incoming=[]
    previous=null
    active=null
    finals=[]
    detecting=false
    reading=false
    session?.node?.port.postMessage(generation)
  }
  function stop(){
    const old=session
    session=null
    reset()
    if(!old)return
    old.events.abort()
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
    state('opening')
    try{
      if(!navigator.mediaDevices?.getUserMedia||typeof AudioWorkletNode!=='function')
        throw Error('The live microphone is unavailable in this window.')
      const ac=next.context=new AudioContext({sampleRate:16000})
      ac.resume().catch(()=>{})
      const stream=await navigator.mediaDevices.getUserMedia({audio})
      if(session!==next){
        release(stream)
        return
      }
      next.stream=stream
      await ac.audioWorklet.addModule('/mic-pcm.js')
      if(session!==next)return
      next.source=ac.createMediaStreamSource(stream)
      next.node=new AudioWorkletNode(ac,'mic-pcm',{channelCount:1,channelCountMode:'explicit',outputChannelCount:[1]})
      next.node.port.postMessage(generation)
      next.node.port.onmessage=({data})=>{
        if(session!==next||data.generation!==generation)return
        if(incoming.length>=maxQueued)return error(Error('Live microphone activity checks fell behind.'))
        incoming.push({pcm:data.pcm,at:performance.now(),caption:caption()})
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
      const result=await request('activity',pcm(previous?[previous,frame]:[frame]),abort.signal)
      if(epoch!==generation)return
      const speech=result.speech===true
      if(untilQuiet){
        untilQuiet=speech?2:untilQuiet-1
        previous=null
        return
      }
      if(speech&&!active){
        const token=onSpeech(frame.at)
        if(epoch!==generation)return
        if(token!=null)active={token,frames:previous?[previous]:[],quiet:0,partialAt:0}
      }
      previous=frame
      if(active){
        active.frames.push(frame)
        if(speech)active.last=frame.at
        active.quiet=speech?0:active.quiet+1
        if(active.quiet>=2||active.frames.length>=maxFrames){
          if(finals.length>=maxFinals)throw Error('Live microphone transcription fell behind.')
          finals.push(active)
          if(!active.quiet)previous=null
          active=null
        }
      }
      read()
    }catch(e){if(epoch===generation)error(e)}
    finally{
      if(epoch===generation){
        detecting=false
        if(incoming.length)check()
        else onQuiet()
      }
    }
  }
  async function read(){
    if(reading)return
    const final=finals.length>0
    const segment=final?finals.shift():active
    if(!segment||!final&&(segment.quiet||segment.frames.length<3||segment.frames.length-segment.partialAt<2))return
    const epoch=generation,frames=segment.frames.slice()
    const captions=[...new Set(frames.flatMap(f=>f.caption))]
    segment.partialAt=frames.length
    reading=true
    try{
      const result=await request(final?'final':'partial',pcm(frames),abort.signal)
      if(epoch===generation&&(final||active===segment))onWords(segment.token,result.text||'',captions,final,segment.last)
    }catch(e){if(epoch===generation)error(e)}
    finally{
      if(epoch===generation){
        reading=false
        read()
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
  let timer,retry,afterComposition,events,held=false,connected=false,composing=false,waiting=[]
  const ready=()=>prefs.liveMic&&!document.hidden&&connected&&!held
  const capture=createLiveCapture({
    async request(phase,body,signal){
      const query=new URLSearchParams({phase})
      if(prefs.speech)query.set('lang',prefs.speech)
      const limit=new AbortController()
      const timeout=setTimeout(()=>limit.abort(new DOMException('The local speech server timed out.','TimeoutError')),
        phase==='activity'?3500:15000)
      try{
        const r=await fetch('/api/listen-live?'+query,{method:'POST',mode:'same-origin',redirect:'error',
          headers:{'X-Room-Key':key,'Content-Type':'application/octet-stream'},body,
          signal:AbortSignal.any([signal,limit.signal])})
        const q=await r.json().catch(()=>null)
        signal.throwIfAborted()
        limit.signal.throwIfAborted()
        if(!r.ok||!q)throw Object.assign(Error(q?.error||'The local speech server did not answer.'),{status:r.status})
        return q
      }finally{clearTimeout(timeout)}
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
      button.title=value==='opening'?'Opening the microphone. Click once in this window if it stays paused.':
        value==='on'?'Live microphone is listening.':'Transcribe while you speak.'
      if(value==='on')room()?.api('listening').catch(()=>{})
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
    const result=apply(final?'final':'partial',{segment,text:speech,captions,composer:value,endedAt,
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
