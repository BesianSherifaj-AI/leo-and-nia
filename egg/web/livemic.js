const MAX_SEGMENTS = 32

function delayValue(value){
  if(value===null||value==='never')return null
  const n=Number(value)
  if(!Number.isFinite(n))return 3000
  return Math.max(1000,Math.min(10000,Math.round(n)))
}

function routeKey(route){
  if(typeof route==='string')return route
  if(route===undefined)return undefined
  return JSON.stringify([route?.recipient??null,!!(route?.private??route?.privateMode)])
}

function words(value){
  const spaced=String(value??'').normalize('NFKC').toLowerCase()
    .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu,' $& ')
  return spaced.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu)||[]
}

export function isEchoMatch(text,captions){
  const heard=words(text)
  const said=words(Array.isArray(captions)?captions.join(' '):captions)
  if(!heard.length||heard.length>said.length)return false
  for(let i=0;i<=said.length-heard.length;i++){
    if(heard.every((word,j)=>word===said[i+j]))return true
  }
  return false
}

function previewOf(segments){
  return segments.map(segment=>segment.done?segment.text:segment.partial).filter(Boolean).join(' ')
}

function result(state,extra={}){
  return {state,preview:previewOf(state.segments),previewPartial:state.segments.some(segment=>!segment.done),...extra}
}

function invalidate(state,nextRoute=state.routeKey){
  return {...state,generation:state.generation+1,routeKey:nextRoute,segments:[],pending:null,lastSpeechAt:null}
}

function syncRoute(state,event){
  if(!Object.prototype.hasOwnProperty.call(event,'route'))return state
  const nextRoute=routeKey(event.route)
  return nextRoute===state.routeKey?state:invalidate(state,nextRoute)
}

function sameSegment(segment,token){
  return !!segment&&!!token&&segment.id===token.id&&segment.generation===token.generation
}

function appendLimited(value,text,maxLength){
  if(!text)return {value,full:false}
  const limit=Number.isFinite(maxLength)&&maxLength>=0?Math.floor(maxLength):Infinity
  if(value.length>=limit)return {value,full:true}
  const addition=!value||/\s$/u.test(value)||/^\s/u.test(text)?text:' '+text
  if(value.length+addition.length<=limit)return {value:value+addition,full:false}
  let room=limit-value.length
  let kept=''
  for(const character of addition){
    if(character.length>room)break
    kept+=character
    room-=character.length
  }
  return {value:value+kept,full:true}
}

function flushCompleted(segments){
  const text=[]
  let finalAt=null
  let count=0
  for(const segment of segments){
    if(!segment.done)break
    count++
    if(segment.text){
      text.push(segment.text)
      finalAt=finalAt===null?segment.endedAt:Math.max(finalAt,segment.endedAt)
    }
  }
  return {text,finalAt,segments:segments.slice(count)}
}

export function createLiveMic({delayMs=3000,route}={}){
  return {
    enabled:false,
    delayMs:delayValue(delayMs),
    generation:0,
    nextSegment:1,
    routeKey:routeKey(route),
    segments:[],
    pending:null,
    lastSpeechAt:null
  }
}

export function reduceLiveMic(previous,event={}){
  let state=syncRoute(previous,event)

  if(event.type==='enable')return result({...state,enabled:true})
  if(event.type==='disable')return result({...invalidate(state),enabled:false})
  if(event.type==='route-change'){
    const nextRoute=routeKey(event.route)
    const changed=nextRoute!==previous.routeKey
    return result(changed?invalidate(previous,nextRoute):previous,{invalidated:changed})
  }
  // A spoken Stop separates the completed draft from the active recording.
  if(event.type==='cancel-countdown')return result({...state,pending:null,lastSpeechAt:null})
  if(event.type==='explicit-send')return result(invalidate(state),{invalidated:true})
  if(event.type==='escape'||event.type==='hidden'||event.type==='disconnect'||event.type==='restart'){
    return result(invalidate(state),{cancelled:true,invalidated:true})
  }
  if(event.type==='set-delay'){
    const nextDelay=delayValue(event.delayMs)
    const pending=state.pending&&nextDelay!==null?{...state.pending,deadline:state.pending.finalAt+nextDelay}:null
    return result({...state,delayMs:nextDelay,pending})
  }

  if(event.type==='speech-start'){
    if(!state.enabled)return result(state,{ignored:true,reason:'disabled'})
    if(state.segments.length>=MAX_SEGMENTS)return result(state,{ignored:true,reason:'segment-queue-full'})
    const token={id:state.nextSegment,generation:state.generation}
    const segment={...token,routeKey:state.routeKey,partial:'',done:false,text:'',endedAt:null}
    state={...state,nextSegment:state.nextSegment+1,segments:[...state.segments,segment]}
    return result(state,{segment:token})
  }

  if(event.type==='partial'){
    const index=state.segments.findIndex(segment=>sameSegment(segment,event.segment)&&!segment.done)
    if(index<0)return result(state,{ignored:true,reason:'stale-segment'})
    const text=String(event.text??'').trim()
    const echo=isEchoMatch(text,event.captions)
    const segments=state.segments.slice()
    segments[index]={...segments[index],partial:echo?'':text}
    return result({...state,segments},{droppedEcho:echo})
  }

  if(event.type==='final'){
    const index=state.segments.findIndex(segment=>sameSegment(segment,event.segment)&&!segment.done)
    if(index<0)return result(state,{ignored:true,reason:'stale-segment'})
    const raw=String(event.text??'').trim()
    const echo=isEchoMatch(raw,event.captions)
    const now=Number.isFinite(event.now)?event.now:0
    const endedAt=Number.isFinite(event.endedAt)?event.endedAt:now
    const segments=state.segments.slice()
    segments[index]={...segments[index],done:true,text:echo?'':raw,partial:'',endedAt}
    const flushed=flushCompleted(segments)
    let value=String(event.composer??'')
    let full=false
    for(const text of flushed.text){
      const appended=appendLimited(value,text,event.maxLength)
      value=appended.value
      full=full||appended.full
      if(appended.full)break
    }
    // Recognition can be blank even after Silero confirmed real host speech.
    const lastSpeechAt=event.realSpeech&&!echo?Math.max(endedAt,state.lastSpeechAt??endedAt):state.lastSpeechAt
    const finalAt=Math.max(flushed.finalAt??-Infinity,state.pending?.finalAt??-Infinity,lastSpeechAt??-Infinity)
    const pending=!full&&state.delayMs!==null&&(flushed.finalAt!==null||state.pending)?{
      routeKey:state.routeKey,
      generation:state.generation,
      finalAt,
      deadline:finalAt+state.delayMs
    }:null
    const next={...state,segments:flushed.segments,pending,lastSpeechAt}
    return result(next,{
      value,
      changed:value!==String(event.composer??''),
      selectionStart:event.selectionStart,
      selectionEnd:event.selectionEnd,
      selectionDirection:event.selectionDirection,
      appended:flushed.text.join(' '),
      full,
      droppedEcho:echo
    })
  }

  if(event.type==='settle'){
    const pending=state.pending
    if(!pending)return result(state,{remainingMs:null,send:false})
    const currentRoute=Object.prototype.hasOwnProperty.call(event,'route')?routeKey(event.route):state.routeKey
    if(currentRoute!==pending.routeKey||pending.generation!==state.generation){
      return result(invalidate(state,currentRoute),{remainingMs:null,send:false,reason:'stale-route',invalidated:true})
    }
    const now=Number.isFinite(event.now)?event.now:0
    const remainingMs=Math.max(0,pending.deadline-now)
    if(state.segments.length)return result(state,{remainingMs,send:false,reason:'recognizing'})
    if(remainingMs>0)return result(state,{remainingMs,send:false})
    if(event.focused)return result({...state,pending:null},{remainingMs:0,send:false,reason:'focused'})
    return result({...invalidate(state),enabled:state.enabled},{remainingMs:0,send:true,routeKey:currentRoute})
  }

  return result(state,{ignored:true,reason:'unknown-event'})
}
