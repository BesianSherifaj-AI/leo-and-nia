// The worker keeps the full recording timings. Viewers get a clip key and a
// real-time playhead, even when the host changes the speed of the world.
import {mouthAt} from './voiceplay.js'
import {retime} from './express.js'
import {piece} from './lines.js'
import {pace as worldPace} from './stagebeat.js'
import {togetherWord,watchesWords} from './together.js'
import {voiceRequest} from './voicesettings.js'

export function createSpeech(s,api,voiceStatus=()=>{},deadline=20000){
  const clips=new Map()
  let current,pace
  function findLive(test){for(let row=s.caption;row;row=row.other)if(test(row))return row}
  async function request(data,alive,retries){
    const controller=new AbortController(),{signal}=controller
    let timer
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{reject(Error());controller.abort()},deadline)})
    const send=data=>Promise.race([api('speak',data,signal),timeout])
    try{
      let reply=await send(data),id=data.id||data.continuation
      for(let i=0;i<retries&&reply?.pending&&alive();i++){
        id=reply.retry||id
        reply=await send({continuation:id})
      }
      return {reply,id}
    }finally{clearTimeout(timer)}
  }
  async function follow(id,clip){
    const seen=new Set()
    while(clip.next&&clips.get(id)===clip&&!seen.has(clip.next)&&seen.size<383){
      seen.add(clip.next)
      const {reply}=await request({continuation:clip.next},()=>clips.get(id)===clip,2)
      if(clips.get(id)!==clip)return
      const part=reply?.timeline
      if(reply?.ok===false||!Number.isFinite(part?.seconds)||part.seconds<=0)throw Error()
      for(const k of ['words','spoken','shapes','phones']){
        if(!part[k])continue
        const events=clip[k]??=[]
        for(const [at,...detail] of part[k])events.push([at+clip.seconds,...detail])
      }
      clip.seconds+=part.seconds
      clip.next=part?.next
      const c=findLive(row=>row.key===id)
      if(c?.key===id)retime(s,c,clip)
    }
    if(clip.next&&clips.get(id)===clip)throw Error()
  }
  function speak(row,tone){
    if(s.settings.voice===false)return
    if(tone?.some(t=>t?.overlap===1))row.overlap=true
    const id=s.session.slice(0,8)+'-'+row.id
    // A line of a shared game is shown at once, so it waits in the caption instead of the queue.
    // While it waits for its turn a slow voice may still arrive. Giving up earlier leaves the line silent.
    const alive=()=>!row.silent&&s.lines2?.includes(row)||!!row.moment&&s.time<=row.until&&!!findLive(c=>c===row)
    return request(voiceRequest(s.cast[row.who],{id,who:row.who,text:row.text,tone}),alive,8).then(({reply:result,id})=>{
      // A late or unavailable recording must not begin halfway through a silent caption.
      const timed=row.moment&&s.time<=row.until&&findLive(c=>c===row)
      if(!result?.ok||!Number.isFinite(result.timeline?.seconds)||result.timeline.seconds<=0)throw Error()
      if(alive()){
        row.key=id
        if(timed){
          row.audioDelay=row.elapsed
          row.elapsed=0
          row.until=s.time+(result.timeline.seconds+.2)*worldPace(s)
          s.people[row.who].quiet=row.until
        }
        clips.set(id,result.timeline)
        if(result.timeline.next){
          result.timeline.stream=true
          const clip=result.timeline
          follow(id,clip).catch(()=>{
            if(clips.get(id)!==clip)return
            clip.next=undefined;clip.interrupted=true
            voiceStatus('interrupted',row.id)
          })
        }
      }
      return result
    })
  }
  function advance(c,dt,simulated,speed){
    if(c&&s.time<=c.until){
      const clip=clips.get(c.key)
      const previous=c.elapsed||0
      if(Number.isFinite(c.stop)){
        // The speaker ends at this sentence, whatever is left of the recording.
        const old=c.until
        c.until=s.time+(c.stop-previous-(dt-simulated))*speed
        if(s.people[c.who]?.quiet===old)s.people[c.who].quiet=c.until
      }else if(clip?.stream){
        const previous=c.until,remaining=clip.seconds-(c.elapsed||0)
        // A stalled world must not end a recording that is still arriving.
        const left=clip.next?Math.max(.5+dt-simulated,remaining+.2):remaining+.2
        c.until=s.time+(left-(dt-simulated))*speed
        if(s.people[c.who]?.quiet===previous)s.people[c.who].quiet=c.until
      }else if(pace&&speed!==pace||dt!==simulated){
        const previous=c.until
        c.until=s.time+((previous-s.time)/(pace||speed)-(dt-simulated))*speed
        const p=s.people[c.who]
        if(p?.quiet===previous)p.quiet=c.until
      }
      c.elapsed=(c.elapsed||0)+dt
      if(clip?.next)c.elapsed=Math.min(c.elapsed,clip.seconds)
      if(clip?.words?.length&&watchesWords(s,c.who)){
        let i=c.spokenWords||0
        while(i<clip.words.length&&clip.words[i][0]<=c.elapsed){
          const [at,offset,length]=clip.words[i++]
          if(at>=previous)togetherWord(s,c.who,c.text.slice(offset,offset+length))
        }
        c.spokenWords=i
      }
    }
  }
  function step(dt,simulated=dt){
    const c=s.caption,speed=worldPace(s)
    advance(c,dt,simulated,speed)
    if(c?.moment||c?.other?.moment){
      let prev=c
      for(let row=c.other;row;row=row.other){
        advance(row,dt,simulated,speed)
        if(s.time>row.until||!s.people[row.who]){
          if(s.people[row.who])s.people[row.who].speaking=false
          prev.other=row.other
        }else prev=row
      }
      if(s.time>c.until||!s.people[c.who]){
        if(s.people[c.who])s.people[c.who].speaking=false
        s.caption=c.other||null
      }
    }else if(c?.other){
      advance(c.other,dt,simulated,speed)
      const ended=s.time>c.until||!s.people[c.who]
      if(ended||s.time>c.other.until||!s.people[c.other.who]){
        const done=ended?c:c.other
        if(s.people[done.who])s.people[done.who].speaking=false
        if(ended)s.caption=c.other
        delete c.other
        current=undefined
      }
    }
    if(s.caption!==current||s.caption?.moment){
      current=s.caption
      for(const key of clips.keys())if(!findLive(row=>row.key===key)&&!s.lines2?.some(q=>q.key===key))clips.delete(key)
    }
    pace=speed
  }
  function caption(c=s.caption){
    if(!c)return null
    const {id,key,who,text,ask,at,until,elapsed,clock,audioDelay}=c
    const clip=clips.get(key),speed=worldPace(s)
    const word=clip?.words?.findLast(w=>w[0]<=elapsed)
    const seconds=clip?.seconds||Math.max(.1,(until-at)/speed-.9)
    // The film crew cuts between words. It needs the measured times of this recording.
    const row={id,key,who,text,ask,at,until,elapsed,seconds,words:clip?.words,word:word?.slice(1),part:piece(text,elapsed||0,seconds,clip?.words)}
    if(clock)row.clock=clock
    if(audioDelay!==undefined)row.audioDelay=audioDelay
    if(Number.isFinite(c.stop))row.stop=c.stop
    if(c.other)row.other=caption(c.other)
    if(c.phone)row.phone=c.phone
    return row
  }
  function mouth(n){
    const c=findLive(row=>row.who===n)
    return c?mouthAt(clips.get(c.key),c.elapsed):null
  }
  return {speak,step,caption,mouth,reset(){clips.clear();current=pace=undefined}}
}
