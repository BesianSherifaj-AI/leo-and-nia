// Sound for a window: the piano in the room, both voices and quiet room effects.
// Everything is synthesised or spoken locally, so a stream has no music claims.
import {compose} from './music.js'
import {createBeat} from './stagebeat.js'

// English SAPI 0..21. For L (14) the tongue rises behind the incisors.
// Borrow part of the dental shape to bring it forward, further for TH (17).
const poses=[
  {},{aa:.38},{aa:.53},{oh:.61,aa:.10},{E:.41},{RR:.41,E:.12},{ih:.42},{ou:.87},
  {oh:.60,ou:.29},{aa:.41,ou:.21},{oh:.52,ih:.14},{aa:.40,ih:.18},{aa:.15},{RR:.44},
  {nn:.70,TH:.41},{SS:.43},{CH:.51},{TH:.97},{FF:.96},{DD:.39},{kk:.35},{PP:1}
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
  const end=timeline?.seconds??buffer?.duration,events=timeline?.shapes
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
      Math.min(.066,span*(from===14||from===17 ? .50 : .69),Math.max(.012,2*(span-.034)))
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
  function add(id,w){
    if(!id||!w||!poses[id])return
    for(const k in poses[id]){
      const key='viseme_'+k
      shapes[key]=(shapes[key]||0)+poses[id][k]*w
    }
    // The visemes already move the jaw. Keep the extra travel small for
    // consonants so the tongue can still meet the teeth.
    if(id!==21)jaw+=w*(id<4 ? .09 : id<=12 ? .058 : .024)
  }
  add(events[i-1]?.[1],1-mix)
  add(events[i][1],mix)
  if(jaw)shapes.jawOpen=jaw*energy(buffer,time+.016)
  return Object.keys(shapes).length?{shapes}:null
}

function outputTime(ac){
  const stamp=ac.getOutputTimestamp?.()
  if(stamp?.performanceTime>0){
    const now=stamp.contextTime+(performance.now()-stamp.performanceTime)/1000
    return Math.min(ac.currentTime,now)
  }
  return ac.currentTime-(ac.outputLatency||0)-(ac.baseLatency||0)
}

export function createSound(key,levels={}){
  const beat=createBeat()
  const level={master:.9,voice:1,piano:.75,effects:.6,music:0,...levels}
  let ac,out,bus={},started=false,tuneId=0,cursor=0,last={},voice=null,seen=null,heard=null,back=null,noise
  function start(){
    if(started){ac.resume();return}
    started=true
    ac=new AudioContext({latencyHint:'playback'})
    const limit=ac.createDynamicsCompressor();limit.threshold.value=-10;limit.ratio.value=8;limit.connect(ac.destination)
    out=ac.createGain();out.connect(limit)
    for(const k of ['voice','piano','effects','music']){bus[k]=ac.createGain();bus[k].connect(out)}
    // A small wooden room: short, warm and mostly dry.
    const n=ac.sampleRate*1.3,ir=ac.createBuffer(2,n,ac.sampleRate)
    for(let ch=0;ch<2;ch++){const d=ir.getChannelData(ch);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*(1-i/n)**3.4}
    const room=ac.createConvolver(),wet=ac.createGain();room.buffer=ir;wet.gain.value=.16;room.connect(wet);wet.connect(out)
    for(const k of ['piano','effects','music'])bus[k].connect(room)
    noise=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate);const d=noise.getChannelData(0);let b=0
    for(let i=0;i<d.length;i++){b=.97*b+.03*(Math.random()*2-1);d[i]=b*7+(Math.random()*2-1)*.12}
    apply()
  }
  function apply(){
    if(!ac)return
    out.gain.setTargetAtTime(level.master,ac.currentTime,.05)
    for(const k in bus)bus[k].gain.setTargetAtTime(level[k],ac.currentTime,.08)
  }
  // Struck-string sound: a few partials, each fading faster than the one below.
  function note(at,midi,length,velocity,to=bus.piano,soft=false){
    const f=440*2**((midi-69)/12),hold=Math.max(.12,length),ring=Math.min(3.2,1.1+hold*1.1)*(midi>76?.7:1)
    const g=ac.createGain(),tone=ac.createBiquadFilter();tone.type='lowpass';tone.frequency.value=Math.min(9000,f*(soft?3:5)+velocity*2200)
    g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(velocity*(soft?.16:.26),at+(soft?.03:.004))
    g.gain.exponentialRampToValueAtTime(velocity*.07+.0002,at+hold);g.gain.exponentialRampToValueAtTime(.0001,at+hold+ring*.5)
    g.connect(tone);tone.connect(to)
    for(const [k,v,type] of soft?[[1,1,'sine'],[2,.18,'sine']]:[[1,1,'triangle'],[2.002,.34,'sine'],[3.006,.13,'sine']]){
      const o=ac.createOscillator(),p=ac.createGain();o.type=type;o.frequency.value=f*k;p.gain.value=v
      o.connect(p);p.connect(g);o.start(at);o.stop(at+hold+ring*.5+.05)
    }
  }
  function hush(freq,q,length,gain,type='bandpass',slide=0){
    const src=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain(),t=ac.currentTime
    src.buffer=noise;src.loop=true;f.type=type;f.frequency.setValueAtTime(freq,t);if(slide)f.frequency.exponentialRampToValueAtTime(slide,t+length)
    f.Q.value=q;g.gain.setValueAtTime(gain,t);g.gain.exponentialRampToValueAtTime(.0001,t+length)
    src.connect(f);f.connect(g);g.connect(bus.effects);src.start(t,Math.random());src.stop(t+length+.02)
  }
  const click=()=>{for(let i=0;i<3;i++){const t=ac.currentTime+i*.05,o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.setValueAtTime(420+Math.random()*260,t);o.frequency.exponentialRampToValueAtTime(150,t+.05)
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.22,t+.003);g.gain.exponentialRampToValueAtTime(.0001,t+.07);o.connect(g);g.connect(bus.effects);o.start(t);o.stop(t+.09)}}
  // Short synthesised sounds for everything that happens on the land.
  function tap(freq,to,length,gain,type='sine'){const t=ac.currentTime,o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(to,t+length);g.gain.setValueAtTime(gain,t);g.gain.exponentialRampToValueAtTime(.0001,t+length);o.connect(g);g.connect(bus.effects);o.start(t);o.stop(t+length+.02)}
  const effects={
    note:v=>note(ac.currentTime+.01,54+(Number(v)||12),.35,.6,bus.effects),pop:()=>{tap(520,130,.09,.4,'triangle');hush(1800,1,.05,.3)},bubble:()=>tap(420,980,.11,.1),splash:()=>hush(1500,.5,.35,.12),
    burst:()=>{tap(150,38,.7,.5);hush(900,.4,1.5,.5,'lowpass',180);setTimeout(()=>hush(5200,.5,.8,.14),160)},cheer:()=>{chime([72,76,79,84],.08);hush(1300,.4,1.6,.16,'bandpass',900)},clap:()=>hush(1700,.8,.09,.9),
    kick:()=>{tap(170,60,.12,.6);hush(700,1,.05,.3)},place:family=>{
      if(family==='glass'||family==='metal'){tap(family==='glass'?1490:950,740,.18,.13);hush(3600,2,.04,.11)}
      else if(['stone','brick','concrete'].includes(family)){tap(155,62,.11,.28);hush(1250,1,.1,.21)}
      else if(family==='fabric'||family==='nature')hush(850,.7,.14,.14)
      else tap(330+Math.random()*120,170,.07,.22,'triangle')
    },dig:family=>hush(family==='metal'?2800:family==='wood'?1100:700,.8,.11,.4),thump:()=>{tap(120,70,.11,.4,'square');hush(500,1,.06,.2)},boing:()=>tap(160,520,.24,.24)
  }
  const chime=(notes,gap=.11)=>notes.forEach((m,i)=>note(ac.currentTime+.02+i*gap,m,.3,.5,bus.effects,true))
  async function load(v,type){
    try{
      const res=await fetch('/voice/'+encodeURIComponent(v.key)+'.'+type+'?k='+encodeURIComponent(key),{signal:v.abort.signal})
      if(!res.ok||v!==voice)return
      if(type==='json')v.timeline=await res.json()
      else v.buffer=await ac.decodeAudioData(await res.arrayBuffer())
    }catch{} // An evicted clip must not interrupt the room.
  }
  function stopVoice(){
    if(!voice?.src)return
    voice.src.stop();voice.src=null
    for(const k of ['piano','music']){
      bus[k].gain.cancelScheduledValues(ac.currentTime)
      bus[k].gain.setTargetAtTime(level[k],ac.currentTime,.08)
    }
  }
  function speech(s){
    const row=s.caption
    if(voice&&(voice.key!==row?.key||voice.id!==row?.id||voice.who!==row?.who||voice.session!==s.session)){
      voice.abort.abort();stopVoice();voice=null
    }
    if(!row||(!row.key&&!row.timeline))return
    const elapsed=row.elapsed??(s.time-row.at)
    if(!voice){
      voice={key:row.key,id:row.id,who:row.who,session:s.session,abort:new AbortController()}
      if(!row.timeline)load(voice,'json')
    }
    const v=voice
    if(row.timeline)v.timeline=row.timeline
    v.elapsed=elapsed
    v.expired=elapsed>=(v.timeline?.seconds??v.buffer?.duration??Infinity)||
      (row.elapsed==null&&s.time>=row.until)
    if(v.expired||s.paused||ac?.state!=='running'||level.master<=0||level.voice<=0){
      stopVoice();return
    }
    if(!v.loading&&v.key){v.loading=true;load(v,'wav')}
    if(!v.buffer||v.src||v.done||!(elapsed>=0&&elapsed<v.buffer.duration))return
    const src=ac.createBufferSource(),pan=ac.createStereoPanner()
    src.buffer=v.buffer;pan.pan.value=v.who==='Leo'?-.22:v.who==='Nia'?.22:([...v.who].reduce((n,c)=>n+c.charCodeAt(0),0)%9-4)/14
    src.connect(pan);pan.connect(bus.voice)
    const t=ac.currentTime
    v.src=src;v.start=t-elapsed
    src.onended=()=>{if(v.src===src){v.src=null;v.done=true}}
    src.start(t,elapsed)
    for(const k of ['piano','music']){
      bus[k].gain.cancelScheduledValues(t);bus[k].gain.setTargetAtTime(level[k]*.35,t,.12)
      bus[k].gain.setTargetAtTime(level[k],t+v.buffer.duration-elapsed,.5)
    }
  }
  function mouth(name){
    if(!voice||voice.who!==name||voice.expired)return null
    const v=voice,time=v.src?outputTime(ac)-v.start:v.elapsed
    return mouthAt(v.timeline,time,v.buffer)
  }
  function rain(on){
    if(on&&!last.rain){
      const src=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain();src.buffer=noise;src.loop=true;f.type='lowpass';f.frequency.value=1500
      g.gain.value=0;g.gain.setTargetAtTime(.11,ac.currentTime,1.5);src.connect(f);f.connect(g);g.connect(bus.effects);src.start();last.rain={src,g}
    }else if(!on&&last.rain){const r=last.rain;last.rain=null;r.g.gain.setTargetAtTime(0,ac.currentTime,1);r.src.stop(ac.currentTime+5)}
  }
  // Call once per animation frame with the current state.
  function update(s){
    speech(s)
    if(!started||ac.state!=='running'||!s.people)return
    const now=ac.currentTime,t=s.tune
    if(t&&!t.over&&s.time<t.at+t.length&&!s.paused){
      if(tuneId!==t.id){tuneId=t.id;cursor=t.notes.findIndex(k=>k[0]+t.at>=s.time-.05);if(cursor<0)cursor=t.notes.length}
      while(cursor<t.notes.length&&t.at+t.notes[cursor][0]<s.time+.18){
        const [a,midi,len,vel=.6]=t.notes[cursor++];note(Math.max(now,now+t.at+a-s.time),midi,len,vel)
      }
    }
    // Optional background music. New each time, and silent while someone plays.
    const playing=t&&!t.over&&s.time<t.at+t.length
    if(level.music>0&&!playing&&!beat(s,ac,bus.music)&&!s.paused){
      if(!back||back.done<now-4)back={notes:compose(s.sky?.hour>19||s.sky?.hour<6?'dreamy':'calm').notes,at:now+.4,i:0,done:Infinity}
      while(back.i<back.notes.length&&back.at+back.notes[back.i][0]*1.15<now+.25){const [a,midi,len,vel]=back.notes[back.i++];note(Math.max(now,back.at+a*1.15),midi-(midi>66?0:0),len*1.6,vel*.6,bus.music,true)}
      if(back.i>=back.notes.length&&back.done===Infinity)back.done=now+3
    }else back=null
    const events=s.events||[],newest=events.at(-1)?.id||0
    if(seen===null){seen=newest;last={done:s.plot?.done,score:s.score?.at};return}
    for(const e of events)if(e.id>seen){
      if(e.kind==='world')chime([67,71,74,79])
      if(e.kind==='gallery')chime([72,76],.14)
      if(e.kind==='thanks')chime([76,79,83,88],.09)
      if(e.kind==='poll')chime([69,74],.12)
    }
    seen=newest
    const shots=s.shots||[],latest=shots.at(-1)?.id||0
    if(heard===null)heard=latest
    for(const q of shots.filter(q=>q.id>heard).slice(-6))effects[q.kind]?.(q.value)
    heard=Math.max(heard,latest)
    if(s.plot?.done!==last.done){if(s.plot?.done>(last.done||0))click();last.done=s.plot?.done}
    if(s.score?.at!==last.score){last.score=s.score?.at;hush(5200,.9,.34,.5,'bandpass',1800)}
    for(const [n,p] of Object.entries(s.people)){
      const op=p.action?.op;if(op===last[n])continue;last[n]=op
      if(op==='highfive')setTimeout(()=>hush(1700,.8,.09,1),760)
      if(op==='water')hush(2600,.6,1.6,.13)
    }
    rain(s.sky?.weather==='rain')
  }
  return {start,update,mouth,set(k,v){level[k]=v;apply()},get running(){return ac?.state==='running'},level}
}
