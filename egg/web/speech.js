// The worker keeps the full recording timings. Viewers get a clip key and a
// real-time playhead, even when the host changes the speed of the world.
import {mouthAt} from './sound.js'
import {piece} from './lines.js'
import {pace as worldPace} from './stagebeat.js'

export function createSpeech(s,api){
  const clips=new Map()
  let current,pace
  function speak(row,tone){
    if(s.settings.voice===false)return
    const id=s.session.slice(0,8)+'-'+row.id,v=s.cast[row.who]?.voice||{}
    return api('speak',{id,who:row.who,text:row.text,name:v.name,rate:v.rate,pitch:v.pitch,tone}).then(result=>{
      // A late or unavailable recording must not begin halfway through a silent caption.
      if(result.ok&&result.timeline&&s.lines2?.includes(row)){
        row.key=id
        clips.set(id,result.timeline)
      }
      return result
    })
  }
  function step(dt,simulated=dt){
    const c=s.caption,speed=worldPace(s)
    if(c!==current){
      current=c
      for(const key of clips.keys())if(c?.key!==key&&!s.lines2?.some(q=>q.key===key))clips.delete(key)
    }
    if(c&&s.time<=c.until){
      if(pace&&speed!==pace||dt!==simulated){
        const previous=c.until
        c.until=s.time+((previous-s.time)/(pace||speed)-(dt-simulated))*speed
        const p=s.people[c.who]
        if(p?.quiet===previous)p.quiet=c.until
      }
      c.elapsed=(c.elapsed||0)+dt
    }
    pace=speed
  }
  function caption(){
    if(!s.caption)return null
    const {id,key,who,text,ask,at,until,elapsed}=s.caption
    const clip=clips.get(key),speed=worldPace(s)
    return {id,key,who,text,ask,at,until,elapsed,part:piece(text,elapsed||0,clip?.seconds||(until-at)/speed-.9,clip?.words)}
  }
  function mouth(n){
    const c=s.caption
    return c?.who===n?mouthAt(clips.get(c.key),c.elapsed):null
  }
  return {speak,step,caption,mouth,reset(){clips.clear();current=pace=undefined}}
}
