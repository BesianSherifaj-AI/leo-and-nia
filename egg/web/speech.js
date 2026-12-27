// The worker keeps the full recording timings. Viewers get a clip key and a
// real-time playhead, even when the host changes the speed of the world.
import {mouthAt} from './voiceplay.js'
import {retime} from './express.js'
import {piece} from './lines.js'
import {pace as worldPace} from './stagebeat.js'
import {voiceRequest} from './voicesettings.js'

export function createSpeech(s,api){
  const clips=new Map()
  let current,pace
  async function request(data,alive,retries){
    let reply=await api('speak',data),id=data.id||data.continuation
    for(let i=0;i<retries&&reply?.pending&&alive();i++){
      id=reply.retry||id
      reply=await api('speak',{continuation:id})
    }
    return {reply,id}
  }
  async function follow(id,clip){
    const seen=new Set()
    while(clip.next&&clips.get(id)===clip&&!seen.has(clip.next)&&seen.size<383){
      seen.add(clip.next)
      const {reply}=await request({continuation:clip.next},()=>clips.get(id)===clip,2).catch(()=>({}))
      if(clips.get(id)!==clip)return
      const part=reply?.timeline
      if(part){
        for(const k of ['words','spoken','shapes','phones']){
          if(!part[k])continue
          const events=clip[k]??=[]
          for(const [at,...detail] of part[k])events.push([at+clip.seconds,...detail])
        }
        clip.seconds+=part.seconds
      }
      clip.next=part?.next
      const c=s.caption?.other?.key===id?s.caption.other:s.caption
      if(c?.key===id)retime(s,c,clip)
    }
    clip.next=undefined
  }
  function speak(row,tone){
    if(s.settings.voice===false)return
    if(tone?.some(t=>t?.overlap===1))row.overlap=true
    const id=s.session.slice(0,8)+'-'+row.id
    const alive=()=>s.lines2?.includes(row)
    return request(voiceRequest(s.cast[row.who],{id,who:row.who,text:row.text,tone}),alive,1).then(({reply:result,id})=>{
      // A late or unavailable recording must not begin halfway through a silent caption.
      if(result?.ok&&result.timeline&&alive()){
        row.key=id
        clips.set(id,result.timeline)
        if(result.timeline.next){
          result.timeline.stream=true
          follow(id,result.timeline)
        }
      }
      return result
    })
  }
  function advance(c,dt,simulated,speed){
    if(c&&s.time<=c.until){
      const clip=clips.get(c.key)
      if(clip?.stream){
        const previous=c.until,remaining=clip.seconds-(c.elapsed||0)
        const left=clip.next?Math.max(.5,remaining+.2):remaining+.2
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
    }
  }
  function step(dt,simulated=dt){
    const c=s.caption,speed=worldPace(s)
    advance(c,dt,simulated,speed)
    if(c?.other){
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
    if(s.caption!==current){
      current=s.caption
      for(const key of clips.keys())if(current?.key!==key&&current?.other?.key!==key&&!s.lines2?.some(q=>q.key===key))clips.delete(key)
    }
    pace=speed
  }
  function caption(c=s.caption){
    if(!c)return null
    const {id,key,who,text,ask,at,until,elapsed}=c
    const clip=clips.get(key),speed=worldPace(s)
    const word=clip?.words?.findLast(w=>w[0]<=elapsed)
    const seconds=clip?.seconds||Math.max(.1,(until-at)/speed-.9)
    // The film crew cuts between words. It needs the measured times of this recording.
    const row={id,key,who,text,ask,at,until,elapsed,seconds,words:clip?.words,word:word?.slice(1),part:piece(text,elapsed||0,seconds,clip?.words)}
    if(c.other)row.other=caption(c.other)
    if(c.phone)row.phone=c.phone
    return row
  }
  function mouth(n){
    const c=s.caption?.other?.who===n?s.caption.other:s.caption
    return c?.who===n?mouthAt(clips.get(c.key),c.elapsed):null
  }
  return {speak,step,caption,mouth,reset(){clips.clear();current=pace=undefined}}
}
