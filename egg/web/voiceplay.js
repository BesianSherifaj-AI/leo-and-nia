import {land} from './places.js'
import {piece} from './lines.js'

// English SAPI 0..21. For L (14) the tongue rises behind the incisors.
// Borrow part of the dental shape to bring it forward, further for TH (17).
const poses=[
  {},{aa:.38},{aa:.55,oh:.095},{oh:.53,ou:.23,aa:.06},{E:.41},{RR:.41,E:.12},{ih:.52,E:.07},{ou:.84},
  {oh:.56,ou:.34},{aa:.41,ou:.21},{oh:.52,ih:.14},{aa:.40,ih:.18},{aa:.15},{RR:.44},
  {nn:.70,TH:.41},{SS:.57},{CH:.64,ou:.08},{TH:.97},{FF:1},{DD:.49},{kk:.44},{PP:1}
]
const smooth=x=>x*x*(3-2*x)
function energy(buffer,time){
  if(!buffer)return .45
  const data=buffer.getChannelData(0),i=Math.round(time*buffer.sampleRate),r=Math.round(.016*buffer.sampleRate)
  let sum=0
  const end=Math.min(data.length,i+r)
  for(let j=Math.max(0,i-r);j<end;j++)sum+=data[j]*data[j]
  // Keep some range for stressed vowels instead of flattening loud peaks.
  const rms=Math.sqrt(sum/(2*r))
  return Math.min(1,8*rms/(1+5*rms))
}

// All times are seconds into this particular clip. Sample absolutely so
// dropped frames, scrubbing and a late join don't change the lip trajectory.
export function mouthAt(timeline,time,buffer){
  const end=timeline?.seconds??buffer?.duration,events=timeline?.phones?.length?timeline.phones:timeline?.shapes
  if(!(time>=0&&time<end))return null
  if(!events?.length)return buffer?{shapes:{jawOpen:.13*energy(buffer,time)}}:null
  let lo=0,hi=events.length
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(events[mid][0]<=time)lo=mid+1
    else hi=mid
  }
  // Neighbouring sounds meet slightly before the acoustic change. A seal
  // for p/b/m reaches full closure by onset and lasts past its midpoint.
  function blend(i,budget=4){
    const [at,id]=events[i],prev=events[i-1],span=at-(prev?.[0]??0)
    // Some stops last just 35 ms. Keep a full 30 Hz frame inside the seal.
    // The halfway point of a blend is earlier by half its lead, so limit
    // that lead on short syllables too. Hold lip rounding and tongue
    // contact to the midpoint before anticipating the next sound.
    const from=prev?.[1]
    const hold=from===7||from===8||from===14||from===17
    let early=from===21?Math.min(.036,span*.38,Math.max(0,span-.034)):
      Math.min(from===0 ? .028 : .066,span*(hold ? .50 : .69),Math.max(.012,2*(span-.034)))
    const next=(events[i+1]?.[0]??end)-at
    let late=id===21?0:Math.min(.014,next*.26)
    // A very short gesture can borrow time from its incoming blend.
    // Protect full seals. If that delays the next sound, preserve the
    // same display interval there too. No earlier edge matters beyond
    // 34 ms + half of the longest incoming and outgoing blends.
    if(id&&id!==21&&next<.034&&from!==21)
      late=Math.min(late,Math.max(0,early-(.034-next)))
    if(from&&from!==21&&prev[1]!==events[i-2]?.[1]&&span<.074&&budget){
      const incoming=blend(i-1,budget-1)
      const gap=.034-span+(incoming.late-incoming.early)/2
      early=Math.min(early,Math.max(id===21 ? .006 : 0,late-2*gap))
    }
    return {early,late}
  }
  function transition(i){
    const [at]=events[i],{early,late}=blend(i)
    if(time>=at+late)return 1
    if(time<=at-early)return 0
    return smooth((time-at+early)/(early+late))
  }
  let i=lo-1
  if(lo<events.length&&transition(lo)>0)i=lo
  if(i<0)return null
  const mix=transition(i),shapes={}
  let jaw=0
  const rms=buffer?energy(buffer,time+.009):null
  function add(event,w){
    const id=event?.[1]
    if(!id||!w||!poses[id])return
    const volume=rms??event[4]??.45,stress=event[3]||0
    const force=id<=12&&event[4]!=null ? .88+.23*volume+.037*stress : 1
    for(const k in poses[id]){
      const key='viseme_'+k
      shapes[key]=(shapes[key]||0)+Math.min(1,poses[id][k]*force)*w
    }
    if(id===7)shapes.viseme_oh=(shapes.viseme_oh||0)+.08*w
    // The visemes already move the jaw. Keep the extra travel small for
    // consonants so the tongue can still meet the teeth.
    if(id!==21&&id!==18)jaw+=volume*w*(id<4 ? .099 : id<=12 ? .062 : .018)
  }
  add(events[i-1],1-mix)
  add(events[i],mix)
  if(jaw||shapes.viseme_aa)shapes.jawOpen=jaw
  return Object.keys(shapes).length?{shapes}:null
}

export function outputTime(ac){
  const stamp=ac.getOutputTimestamp?.()
  if(stamp?.performanceTime>0){
    const now=stamp.contextTime+(performance.now()-stamp.performanceTime)/1000
    return Math.min(ac.currentTime,now)
  }
  return ac.currentTime-(ac.outputLatency||0)-(ac.baseLatency||0)
}


// Right vector of the actual studio or stream camera, including orbit and cuts.
export function acoustics(person,listener,right){
  if(!person||!listener)return {pan:0,gain:1,hz:19000,wet:0}
  const dx=person.x-listener.x,dz=person.z-listener.z,dy=(person.y||0)+1.55-(listener.y||0)
  const distance=Math.hypot(dx,dy,dz)
  const inside=p=>Math.hypot(p.x,p.z)<land.shell
  const glass=inside(person)!==inside(listener)
  const across=dx*(right?.[0]??1)+dz*(right?.[2]??0)
  const back=Math.max(0,(dx*(right?.[8]||0)+dy*(right?.[9]||0)+dz*(right?.[10]||0))/Math.max(.1,distance))
  const car=!!(person.vehicle||person.inCar),phone=!!person.voicePhone
  const gain=(glass?.68:1)*(1-.13*back)/Math.sqrt(1+.16*Math.max(0,distance-1.4))
  return {pan:.84*across/Math.max(1.2,distance),gain:gain*(phone?.82:car?.79:1),
    hz:Math.min(phone?3550:car?4650:19000,glass?3150:Math.max(6700,19000-distance*430-10900*back)),
    low:phone?310:car?110:65,wet:phone?0:car?.072:inside(person)&&inside(listener)?.115:0}
}

function change(param,value,t,seconds=.035){
  if(param.setTargetAtTime)param.setTargetAtTime(value,t,seconds)
  else param.value=value
}

function channel(ac,bus){
  const pan=ac.createStereoPanner(),dry=ac.createGain()
  const tone=ac.createBiquadFilter?.(),low=ac.createBiquadFilter?.(),wet=ac.createGain()
  const ceiling=Math.min(19000,ac.sampleRate*.47)
  if(tone){tone.type='lowpass';tone.Q.value=.36;tone.frequency.value=ceiling;tone.connect(pan)}
  if(low){low.type='highpass';low.Q.value=.7;low.frequency.value=65;low.connect(tone)}
  pan.connect(dry);dry.connect(bus.voice)
  // Two quiet, differently delayed reflections. No persistent feedback when a window mutes.
  if(ac.createDelay)for(const [delay,level] of [[.023,.76],[.049,.46],[.081,.23]]){
    const echo=ac.createDelay(.1),amount=ac.createGain()
    echo.delayTime.value=delay;amount.gain.value=level
    dry.connect(echo);echo.connect(amount);amount.connect(wet)
  }
  wet.gain.value=0;wet.connect(bus.voice)
  let last
  function place(person,camera){
    const state=acoustics(person,camera?.position,camera?.matrixWorld?.elements)
    if(last&&Math.abs(last.pan-state.pan)<.01&&Math.abs(last.gain-state.gain)<.005&&
      Math.abs(last.hz-state.hz)<100&&last.wet===state.wet&&last.low===state.low)return
    const t=ac.currentTime
    // Start the first sample at the listener's position. Smooth subsequent camera motion.
    const set=(param,value)=>{if(last)change(param,value,t);else param.value=value}
    set(pan.pan,state.pan);set(dry.gain,state.gain);set(wet.gain,state.wet)
    if(tone)set(tone.frequency,Math.min(ceiling,state.hz))
    if(low)set(low.frequency,state.low||65)
    last=state
  }
  return {input:low||tone||pan,place}
}

// Old Windows clips contain raw PCM. Integrate K-weighted power once, in short slices.
export async function trimGain(buffer){
  const data=buffer.getChannelData(0),sr=buffer.sampleRate
  const high=Math.tan(Math.PI*1681.97445/sr),h2=high*high,z=high/.707175,v=10**(.2),m=v**.499667
  const low=Math.tan(Math.PI*38.13547/sr),l2=low*low,q=low/.500327
  const a=1+z+h2,b=1+q+l2
  const c0=(v+m*z+h2)/a,c1=2*(h2-v)/a,c2=(v-m*z+h2)/a,c3=2*(h2-1)/a,c4=(1-z+h2)/a
  const d1=2*(l2-1)/b,d2=(1-q+l2)/b
  const stride=Math.round(sr/10),blocks=[]
  let x1=0,x2=0,y1=0,y2=0,w1=0,w2=0,sum=0,peak=0
  for(let i=0;i<data.length;i++){
    const x=data[i],y=c0*x+c1*x1+c2*x2-c3*y1-c4*y2,w=y-2*y1+y2-d1*w1-d2*w2
    x2=x1;x1=x;y2=y1;y1=y;w2=w1;w1=w
    sum+=w*w;peak=Math.max(peak,Math.abs(x))
    if((i+1)%stride===0){blocks.push(sum/stride);sum=0}
    if((i&65535)===65535)await new Promise(resolve=>setTimeout(resolve,0))
  }
  const windows=[]
  for(let i=3;i<blocks.length;i++){
    const level=(blocks[i-3]+blocks[i-2]+blocks[i-1]+blocks[i])/4
    if(level>1.18e-7)windows.push(level)
  }
  if(!windows.length)return 1
  const mean=x=>x.reduce((a,b)=>a+b,0)/x.length
  const gate=mean(windows)/10
  return Math.min(6,.97/peak,Math.sqrt(10**((-16+.691)/10)/mean(windows.filter(v=>v>=gate))))
}

export function createVoice(key,level,context,bus,quiet=()=>false,duckChannel='speech'){
  const maxLag=1.2 // seconds a ready line may wait for an older one
  let ducked=false
  let session,since=Infinity
  function duck(on){
    const ac=context()
    if(!ac||ducked===on)return
    ducked=on
    if(bus.duck)return bus.duck(on,duckChannel)
    for(const k of ['piano','music','effects']){
      const param=bus[k]?.gain
      if(!param)continue
      param.cancelScheduledValues(ac.currentTime)
      change(param,level[k]*(on?(k==='effects'?.78:.68):1),ac.currentTime,on?.04:.19)
    }
  }
  const lanes=[]
  let serial=0
  function speech(s,caption=s.caption){
    if(session!==s.session){session=s.session;since=s.time}
    else since=Math.min(since,s.time)
    if(!caption&&!lanes.length)return
    const rows=[caption,caption?.other].filter(row=>row&&!cut(row.who,row.id,s))
    for(const l of lanes)if(l.current&&cut(l.current.who,l.current.id,s))l.drop()
    for(const l of lanes)if(l.current&&!rows.some(row=>matches(l.current,row,s)))l.leave(s,rows)
    for(const row of rows){
      if(!row.key&&!row.timeline)continue
      let l=lanes.find(l=>l.current&&matches(l.current,row,s))
      if(!l){
        l=lanes.find(l=>!l.current)
        if(!l&&lanes.length<8){l=lane();lanes.push(l)}
        if(!l){
          l=lanes.filter(l=>l.current?.tail&&l.current.origin==null)
            .sort((a,b)=>a.current.order-b.current.order)[0]
          if(l)l.drop()
        }
      }
      if(l)l.take(s,row)
    }
    for(const l of lanes)l.step(s)
    duck(lanes.some(l=>l.sounding()))
  }
  return {speech,mouth(name,camera){
      const own=lanes.filter(l=>l.current?.who===name&&!l.current.done)
      const l=own.filter(l=>l.sounding()).sort((a,b)=>a.current.order-b.current.order)[0]||own.sort((a,b)=>b.current.order-a.current.order)[0]
      return l?l.mouth(camera):null
    },captions:rows=>lanes.map(l=>l.audibleCaption(rows)).filter(Boolean)}
  function matches(v,row,s){return v.key===row.key&&v.id===row.id&&v.who===row.who&&v.session===s.session}
  function cut(who,id,s){return Number.isInteger(id)&&id<=s.voiceCut?.[who]}
  function lane(){
    let current,room
    // Between start and end the audio clock alone decides. The picture's clock may stall and jump.
    function drop(){
      const v=current
      if(!v)return
      v.abort.abort()
      const ac=context()
      if(ac)stopSources(v,ac)
      v.origin=null
      current=null
    }
    function wanted(v){return current===v&&!v.abort.signal.aborted}
    async function fetchPart(v,p,type){
      try{
        const url='/voice/'+encodeURIComponent(p.key)+'.'+type+'?k='+encodeURIComponent(key),signal=v.abort.signal
        let res=await fetch(url,{signal})
        for(let i=0;i<2&&res.status===503&&wanted(v);i++){
          // A 503 means this part is still being synthesized.
          await new Promise(resolve=>{
            const done=()=>{
              clearTimeout(timer)
              signal.removeEventListener('abort',done)
              resolve()
            }
            const timer=setTimeout(done,150)
            signal.addEventListener('abort',done,{once:true})
          })
          if(signal.aborted||!wanted(v))return
          res=await fetch(url,{signal})
        }
        if(!res.ok||!wanted(v)){if(!res.ok&&!signal.aborted&&wanted(v))p[type+'Failed']=true;return}
        if(type==='json'){
          const timeline=await res.json()
          if(!wanted(v))return
          p.timeline=timeline
          if(timeline.next&&v.parts.length<384&&!v.parts.some(x=>x.key===timeline.next)){
            const next={key:timeline.next,at:p.at+timeline.seconds,prev:p}
            v.parts.push(next)
            next.metadata=fetchPart(v,next,'json')
            if(v.enabled&&next.at<=position(v)+3)loadAudio(v,next)
          }
        }else{
          const buffer=await context().decodeAudioData(await res.arrayBuffer())
          if(!wanted(v))return
          // Only legacy SAPI needs playback normalization. A late JSON response must
          // never turn a deliberately quiet whisper back up.
          if(!p.timeline)await p.metadata
          p.gain=p.timeline?.source?1:await trimGain(buffer)
          p.buffer=buffer
          if(wanted(v)&&v.enabled)queue(v,context())
        }
      }catch{if(wanted(v)){p[type+'Failed']=true;if(v.enabled)queue(v,context())}}
    }
    function loadAudio(v,p){
      if(p.loading||!p.key)return
      p.loading=true;fetchPart(v,p,'wav')
    }
    function schedule(v,p,ac){
      if(!p.buffer||p.src)return
      const first=v.origin==null
      const start=position(v)
      if(first)v.origin=ac.currentTime-start
      // Rebase a stalled stream at the missing sample. Never skip a delayed consonant.
      const late=!first&&p.prev?.src&&ac.currentTime>v.origin+p.at+.002
      if(late)v.origin=ac.currentTime-p.at
      const when=Math.max(ac.currentTime,v.origin+p.at)
      const offset=Math.max(0,when-v.origin-p.at)
      if(offset>=p.buffer.duration)return
      const src=ac.createBufferSource(),amp=ac.createGain()
      room??=channel(ac,bus)
      src.buffer=p.buffer;src.connect(amp);amp.connect(room.input)
      const seamless=p.timeline?.joinIn&&!late&&p.prev?.fade>ac.currentTime
      if(seamless)p.prev.amp.gain.cancelScheduledValues(p.prev.fade)
      amp.gain.value=seamless?p.gain:0
      if(!seamless)change(amp.gain,p.gain,when,.0015)
      p.fade=Math.max(when,when+p.buffer.duration-offset-.005)
      change(amp.gain,0,p.fade,.0012)
      p.src=src;p.amp=amp;p.finished=false;v.started=true
      src.onended=()=>{if(p.src===src)p.finished=true}
      src.start(when,offset)
    }
    function queue(v,ac){
      if(!v.enabled||v.done)return
      const at=position(v)
      for(const p of v.parts){
        if(p.at>at+3)break
        if(v.origin==null&&p.timeline&&p.at+p.timeline.seconds<=at)continue
        loadAudio(v,p)
        if(!p.buffer){if(!p.wavFailed&&!p.jsonFailed)break;continue}
        if(v.origin==null&&olderTail(v)){
          if(v.waited-(v.from||0)>maxLag)giveWay(v,ac)
          if(olderTail(v))continue
        }
        schedule(v,p,ac)
      }
    }
    function olderTail(v){return lanes.some(l=>l.current?.tail&&!l.current.done&&l.current.order<v.order)}
    function giveWay(v,ac){
      for(const l of lanes){
        const old=l.current
        if(!old?.tail||old.order>=v.order)continue
        if(!l.sounding()){
          l.drop()
          continue
        }
        const now=outputTime(ac)-old.origin
        const words=old.parts.flatMap(p=>(p.timeline?.words||[]).map(w=>p.at+w[0])).filter(at=>at>now+1e-6)
        old.endAt??=Math.min(Math.min(...words,Infinity),now+.6)
      }
    }
    function position(v){return v.origin==null?(v.from??(v.elapsed<.5?0:v.elapsed)):context().currentTime-v.origin}
    function take(s,row){
      if(!current)start(s,row)
      const v=current,elapsed=row.elapsed??(s.time-row.at)
      v.person=s.people?.[v.who];v.elapsed=elapsed
      v.row=row;v.until=row.until
      // An interrupted speaker ends at a sentence, by the clock of the recording itself.
      if(Number.isFinite(row.stop))v.endAt=row.stop
      if(row.phone){
        const receiver=s.people?.[row.phone]||v.person
        if(receiver)v.person={...receiver,voicePhone:true}
      }
      if(row.timeline)v.parts[0].timeline=row.timeline
    }
    function start(s,row){
      const elapsed=row.elapsed??(s.time-row.at),first={key:row.key,at:0,timeline:row.timeline}
      // A line that began under the eyes of this window is heard from its first word.
      const watched=Number.isFinite(row.at)&&row.at>=since&&elapsed<5
      current={key:row.key,id:row.id,who:row.who,session:s.session,abort:new AbortController(),parts:[first],origin:null,
        from:elapsed<.5||watched?0:elapsed,elapsed,waited:elapsed,row,until:row.until,order:++serial,enabled:false,done:false}
      if(!row.timeline)first.metadata=fetchPart(current,first,'json')
    }
    function leave(s,rows){
      const v=current
      if(v.tail)return
      // A line that is over by the world's clock is still heard to its end. Stop and a new session cut it.
      const lastFade=Math.max(-Infinity,...v.parts.map(p=>p.fade??-Infinity))
      const ac=context()
      if(v.origin!=null&&ac&&ac.currentTime>lastFade+5){drop();return}
      const latest=Math.max(s.time,...rows.map(r=>Number.isFinite(r.at)?r.at:-Infinity))
      if(v.session===s.session&&Number.isFinite(v.until)&&latest>=v.until-.12){
        v.tail=true;placePerson(v,s);return
      }
      drop()
    }
    function step(s){
      const v=current;if(!v)return
      const ac=context()
      if(v.session!==s.session){drop();return}
      v.paused=s.paused
      if(v.tail)placePerson(v,s)
      const sound=!!ac&&ac.state==='running'&&level.master>0&&level.voice>0&&!quiet()
      const running=sound&&!s.paused
      if(!sound&&v.tail){drop();return}
      if(!running){
        v.waitMark=null
        if(v.origin!=null){v.from=s.paused?ac.currentTime-v.origin:null;stopSources(v,ac);v.origin=null}
        if(v.tail&&s.paused&&v.tailMark!=null){v.tailSpent=(v.tailSpent||0)+ac.currentTime-v.tailMark;v.tailMark=null}
        if(!s.paused&&v.tail){drop();return}
        if(!s.paused&&!v.tail)v.from=null
        v.enabled=false
        return
      }
      if(v.origin==null){
        if(v.waitMark!=null)v.waited+=Math.max(0,ac.currentTime-v.waitMark)
        v.waitMark=ac.currentTime
      }else v.waitMark=null
      if(v.endAt!=null&&v.origin!=null&&outputTime(ac)-v.origin>=v.endAt){
        if(v.tail){drop();return}
        stopSources(v,ac);v.done=true;v.enabled=false;return
      }
      if(v.origin==null&&v.from==null&&!v.done)v.from=v.elapsed<.5?0:v.elapsed
      v.enabled=!v.done&&!(v.row.elapsed==null&&s.time>=v.until&&v.origin==null&&!v.started)
      if(v.done){v.enabled=false;if(v.tail)drop();return}
      if(v.tail){
        if(sounding())v.tailMark=null
        else{
          v.tailMark??=ac.currentTime
          if((v.tailSpent||0)+ac.currentTime-v.tailMark>8){drop();return}
        }
      }else v.tailMark=null
      finish(v,ac)
      if(v.done){v.enabled=false;if(v.tail)drop();return}
      if(v.enabled)queue(v,ac)
    }
    function stopSources(v,ac){
      for(const p of v.parts)if(p.src){
        p.amp.gain.cancelScheduledValues(ac.currentTime)
        change(p.amp.gain,0,ac.currentTime,.003)
        p.src.stop(ac.currentTime+.016);p.src=null
      }
    }
    function placePerson(v,s){
      const person=s.people?.[v.who]||v.person,receiver=s.people?.[v.row?.phone]||person
      v.person=v.row?.phone&&receiver?{...receiver,voicePhone:true}:person
    }
    function sounding(){
      const v=current,ac=context()
      if(!v?.enabled||v.origin==null||!ac||ac.state!=='running'||level.master<=0||level.voice<=0||quiet())return false
      const at=outputTime(ac)-v.origin
      return v.parts.some(p=>p.src&&!p.finished&&p.timeline?.source!=='pause'&&at>=p.at&&at<p.at+p.buffer.duration)
    }
    function finish(v,ac){
      const last=v.parts.at(-1),timelineEnd=last.at+(last.timeline?.seconds??last.buffer?.duration??Infinity)
      const end=last.at+(last.buffer?.duration??last.timeline?.seconds??Infinity)
      const heard=v.origin==null?position(v):outputTime(ac)-v.origin
      const announced=!!last.timeline?.next
      const loading=v.parts.some(p=>p.loading&&!p.buffer&&!p.wavFailed)
      if(!announced&&!loading&&Number.isFinite(end)&&heard>=end)v.done=true
      if(!announced&&!loading&&v.parts.every(p=>p.wavFailed||p.finished||p.jsonFailed&&!p.buffer&&!p.loading))v.done=true
      if(!announced&&!loading&&last.jsonFailed&&!last.buffer&&Number.isFinite(timelineEnd)&&heard>=timelineEnd)v.done=true
    }
    function mouth(camera){
      const v=current
      if(!v||v.done)return null
      const ac=context(),sound=!!ac&&ac.state==='running'&&level.master>0&&level.voice>0&&!quiet()
      if(camera&&sound)room?.place(v.person,camera)
      if(v.origin==null&&sound&&!(v.paused&&v.from!=null))return null
      const time=v.origin==null?(v.paused&&v.from!=null?v.from:v.elapsed):outputTime(ac)-v.origin
      for(let i=v.parts.length-1;i>=0;i--){
        const p=v.parts[i]
        if(p.at<=time)return mouthAt(p.timeline,time-p.at,p.buffer)
      }
      return null
    }
    function audibleCaption(rows){
      const v=current,ac=context()
      if(quiet()){
        if(!v)return ''
        // Heard on this machine all the same, from the window that speaks. The microphone has to know.
        const row=rows.find(r=>r?.key===v.key&&r?.id===v.id&&r?.who===v.who)
        return ac?.state==='running'&&level.master>0&&level.voice>0?row?.part||row?.text||'':''
      }
      if(!v?.enabled||v.origin==null||ac?.state!=='running'||level.master<=0||level.voice<=0)return ''
      const row=rows.find(r=>r?.key===v.key&&r?.id===v.id&&r?.who===v.who)||v.tail&&v.row
      if(!row)return ''
      const time=outputTime(ac)-v.origin
      if(!v.parts.some(p=>p.src&&time>=p.at&&time<p.at+p.buffer.duration&&p.timeline?.source!=='pause'))return ''
      return row.text&&row.words?.length?piece(row.text,time,row.seconds,row.words):row.part||row.text
    }
    return {take,leave,step,mouth,audibleCaption,sounding,drop,get current(){return current}}
  }
}
