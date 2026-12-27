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
  function transition(i){
    const [at,id]=events[i],prev=events[i-1],span=at-(prev?.[0]??0)
    // Some stops last just 35 ms. Keep a full 30 Hz frame inside the seal.
    // The halfway point of a blend is earlier by half its lead, so limit
    // that lead on short syllables too. Hold L/TH contact to the midpoint.
    const from=prev?.[1]
    const early=from===21?Math.min(.036,span*.38,Math.max(0,span-.034)):
      Math.min(from===0 ? .028 : .066,span*(from===14||from===17 ? .50 : .69),Math.max(.012,2*(span-.034)))
    const late=id===21?0:Math.min(.014,((events[i+1]?.[0]??end)-at)*.26)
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

export function createVoice(key,level,context,bus){
  let ducked=false
  function duck(on){
    const ac=context()
    if(!ac||ducked===on)return
    ducked=on
    if(bus.duck)return bus.duck(on)
    for(const k of ['piano','music','effects']){
      const param=bus[k]?.gain
      if(!param)continue
      param.cancelScheduledValues(ac.currentTime)
      change(param,level[k]*(on?(k==='effects'?.78:.68):1),ac.currentTime,on?.04:.19)
    }
  }
  const lanes=[lane(),lane()]
  function speech(s){
    const rows=[s.caption,s.caption?.other].filter(Boolean)
    for(const l of lanes)if(!rows.some(row=>row.who===l.who))l.update(s,null)
    for(const row of rows){
      const l=lanes.find(l=>l.who===row.who)||lanes.find(l=>!l.who)
      l?.update(s,row)
    }
    duck(lanes.some(l=>l.playing))
  }
  return {speech,mouth:(name,camera)=>lanes.find(l=>l.who===name)?.mouth(name,camera)??null,
    captions:rows=>lanes.map(l=>l.audibleCaption(rows)).filter(Boolean)}
  function lane(){
    let current,room
    function stop(v){
      const ac=context()
      for(const p of v.parts)if(p.src){
        const t=ac.currentTime
        p.amp.gain.cancelScheduledValues(t)
        change(p.amp.gain,0,t,.003)
        p.src.stop(t+.016);p.src=null
      }
      v.origin=null
    }
    async function fetchPart(v,p,type){
      try{
        const url='/voice/'+encodeURIComponent(p.key)+'.'+type+'?k='+encodeURIComponent(key),signal=v.abort.signal
        let res=await fetch(url,{signal})
        for(let i=0;i<2&&res.status===503&&v===current;i++){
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
          if(signal.aborted||v!==current)return
          res=await fetch(url,{signal})
        }
        if(!res.ok||v!==current)return
        if(type==='json'){
          const timeline=await res.json()
          if(v!==current)return
          p.timeline=timeline
          if(timeline.next&&v.parts.length<384&&!v.parts.some(x=>x.key===timeline.next)){
            const next={key:timeline.next,at:p.at+timeline.seconds,prev:p}
            v.parts.push(next)
            next.metadata=fetchPart(v,next,'json')
            if(v.enabled&&next.at<=v.elapsed+3)loadAudio(v,next)
          }
        }else{
          const buffer=await context().decodeAudioData(await res.arrayBuffer())
          if(v!==current)return
          // Only legacy SAPI needs playback normalization. A late JSON response must
          // never turn a deliberately quiet whisper back up.
          if(!p.timeline)await p.metadata
          p.gain=p.timeline?.source?1:await trimGain(buffer)
          p.buffer=buffer
          if(v===current&&v.enabled)queue(v,context())
        }
      }catch{} // Losing a window, a cached clip or the server must not interrupt the world.
    }
    function loadAudio(v,p){
      if(p.loading||!p.key)return
      p.loading=true;fetchPart(v,p,'wav')
    }
    function schedule(v,p,ac){
      if(!p.buffer||p.src)return
      const first=v.origin==null
      if(first)v.origin=ac.currentTime-(v.elapsed<.1?0:v.elapsed)
      // Rebase a stalled stream at the missing sample. Never skip a delayed consonant.
      const late=!first&&p.prev?.src&&ac.currentTime>v.origin+p.at+.002
      if(late)v.origin=ac.currentTime-p.at
      const when=Math.max(ac.currentTime,v.origin+p.at)
      const offset=when===ac.currentTime&&p.at===0&&Math.abs((when-v.origin)-v.elapsed)<1e-6?v.elapsed:
        Math.max(0,when-v.origin-p.at)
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
      p.src=src;p.amp=amp;p.finished=false
      src.onended=()=>{if(p.src===src)p.finished=true}
      src.start(when,offset)
    }
    function queue(v,ac){
      for(const p of v.parts){
        if(p.at>v.elapsed+3)break
        if(v.origin==null&&p.at+(p.timeline?.seconds??Infinity)<=v.elapsed)continue
        loadAudio(v,p)
        if(!p.buffer)break
        schedule(v,p,ac)
      }
    }
    function update(s,row){
      const ac=context()
      if(current&&(current.key!==row?.key||current.id!==row?.id||current.who!==row?.who||current.session!==s.session)){
        current.abort.abort();stop(current);current=null
      }
      if(!row||(!row.key&&!row.timeline))return
      if(!current){
        const first={key:row.key,at:0,timeline:row.timeline}
        current={key:row.key,id:row.id,who:row.who,session:s.session,abort:new AbortController(),parts:[first],origin:null}
        if(!row.timeline)first.metadata=fetchPart(current,first,'json')
      }
      const v=current,last=v.parts.at(-1)
      v.person=s.people?.[v.who];v.elapsed=row.elapsed??(s.time-row.at)
      if(row.phone){
        const receiver=s.people?.[row.phone]||v.person
        if(receiver)v.person={...receiver,voicePhone:true}
      }
      if(row.timeline)v.parts[0].timeline=row.timeline
      const heard=v.origin==null?v.elapsed:outputTime(ac)-v.origin
      v.expired=(!last.timeline?.next&&heard>=last.at+(last.timeline?.seconds??last.buffer?.duration??Infinity))||
        (row.elapsed==null&&s.time>=row.until)
      v.enabled=!v.expired&&!s.paused&&ac?.state==='running'&&level.master>0&&level.voice>0&&v.elapsed>=0
      if(!v.enabled){
        if(v.origin!=null)stop(v)
        return
      }
      if(v.origin!=null&&Math.abs(ac.currentTime-v.origin-v.elapsed)>.18&&
         !v.parts.some(p=>p.timeline?.next&&!p.src||!p.buffer))stop(v)
      queue(v,ac)
    }
    function mouth(name,camera){
      const v=current
      if(!v||v.who!==name||v.expired)return null
      if(camera)room?.place(v.person,camera)
      const time=v.origin==null?v.elapsed:outputTime(context())-v.origin
      for(let i=v.parts.length-1;i>=0;i--){
        const p=v.parts[i]
        if(p.at<=time)return mouthAt(p.timeline,time-p.at,p.buffer)
      }
      return null
    }
    function audibleCaption(rows){
      const v=current,ac=context()
      if(!v?.enabled||v.origin==null||ac?.state!=='running'||level.master<=0||level.voice<=0)return ''
      const row=rows.find(r=>r?.id===v.id&&r?.who===v.who)
      if(!row)return ''
      const time=outputTime(ac)-v.origin
      if(!v.parts.some(p=>p.src&&time>=p.at&&time<p.at+p.buffer.duration&&p.timeline?.source!=='pause'))return ''
      return row.text&&row.words?.length?piece(row.text,time,row.seconds,row.words):row.part||row.text
    }
    return {update,mouth,audibleCaption,get who(){return current?.who},get playing(){
      return current?.enabled&&current.parts.some(p=>p.src&&!p.finished&&p.at<=current.elapsed+.04&&p.timeline?.source!=='pause')
    }}
  }
}
