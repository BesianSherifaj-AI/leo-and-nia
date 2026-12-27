// The same attack, tuning and mix feed the speakers and the offline bounce.
// A note tuple is [start, MIDI, duration, velocity, instrument, voice, options].
import {recording,sampler} from './sampler.js'
import {channelId} from './performance.js'
import {instruments as names} from './notes.js'

const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const finite=(x,fallback)=>Number.isFinite(x)?x:fallback
const pause=()=>new Promise(resolve=>setTimeout(resolve,0))
const waves=['sine','triangle','square','sawtooth']
const words={
  attack:{instant:.002,fast:.012,soft:.09,slow:.4},
  brightness:{dark:.14,warm:.33,bright:.85},
  wobble:{none:0,light:.2,gentle:.25,deep:.9},
  echo:{none:0,dry:0,light:.22,short:.25,long:.75,wet:.9}
}
export function patch(input={}){
  if(typeof input==='string')input={wave:input}
  const out={wave:'triangle',attack:.018,brightness:.55,wobble:0,echo:0}
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Give a wave name or sound controls.')
  for(const [key,v] of Object.entries(input)){
    if(!Object.hasOwn(out,key))throw Error('Unknown sound control '+key+'.')
    const value=typeof v==='string'?v.trim().toLowerCase():v
    if(key==='wave'){
      out.wave=value==='saw'?'sawtooth':value
      if(!waves.includes(out.wave))throw Error('Wave can be '+waves.join(', ')+'.')
      continue
    }
    const n=typeof value==='string'&&value?(words[key][value]??Number(value)):value
    const max=key==='attack'?2:1
    if(!Number.isFinite(n)||n<0||n>max)throw Error(key+' must be 0 to '+max+' or '+Object.keys(words[key]).join(', ')+'.')
    out[key]=n
  }
  return out
}

export const sectionPan={flute:.17,violin:-.21,cello:.15,clarinet:-.12,trumpet:.13,sax:-.14,strings:-.09}
const pan={...sectionPan,piano:-.045,guitar:.23,bass:0,marimba:.34,accordion:-.32,drums:-.1,clap:.16,voice:.02,synth:.12}
// Keep identical physical notes recognisable on replay, with small differences
// between successive attacks. No pitch, chord or rhythm is supplied here.
export function performanceOf([start,midi,,velocity=.6,instrument='piano',voice='1']){
  const seed=Math.round(start*1000)+midi*7919+String(voice).charCodeAt(0)*37
  const n=Math.sin(finite(seed,0)*12.9898)*43758.5453,u=n-Math.floor(n)
  return {delay:u*(instrument==='drums'?.002:.005),v:clamp(velocity*(1+.042*Math.sin(n)),0,1)}
}

function noise(ac,seconds,seed){
  const b=ac.createBuffer(1,Math.ceil(ac.sampleRate*seconds),ac.sampleRate),d=b.getChannelData(0)
  for(let i=0;i<d.length;i++){
    seed=Math.imul(seed,1664525)+1013904223|0
    d[i]=seed/2147483648
  }
  return b
}
export function roomSend(ac,out){
  const ir=ac.createBuffer(2,Math.floor(ac.sampleRate*.67),ac.sampleRate)
  for(let c=0;c<2;c++){
    const d=ir.getChannelData(c),n=noise(ac,.67,380+c).getChannelData(0)
    let smooth=0
    for(let i=Math.floor(.013*ac.sampleRate);i<d.length;i++){
      smooth=.64*smooth+.36*n[i]
      const tail=1-i/d.length
      d[i]=smooth*tail*tail*tail*tail
    }
    // Two early wall reflections before the diffuse tail.
    d[Math.round((.018+c*.003)*ac.sampleRate)]+=6
    d[Math.round((.034-c*.004)*ac.sampleRate)]-=4
  }
  const room=ac.createConvolver(),wet=ac.createGain()
  room.buffer=ir;wet.gain.value=.17
  room.connect(wet);wet.connect(out)
  return room
}
export function limiter(ac){
  const limit=ac.createDynamicsCompressor()
  for(const [name,value] of Object.entries({threshold:-10,knee:8,ratio:16,attack:.002,release:.15})){
    if(limit[name])limit[name].value=value
  }
  limit.connect(ac.destination)
  return limit
}

// Choose the nearest recorded key and touch. Never wait for a download at
// note-on. An unmatched or too-short recording leaves synthesis in charge.
export function sampleFor(bank,name,midi,v,length){
  let best,distance=Infinity
  for(const row of bank){
    const delta=midi-row.midi
    if(row.instrument!==name||Math.abs(delta)>(name==='drums'?0:4))continue
    if(!row.loop&&row.buffer.duration/2**(delta/12)<length&&name!=='drums'&&name!=='clap')continue
    const score=Math.abs(delta)+Math.abs(v-row.velocity)*7
    if(score<distance){best=row;distance=score}
  }
  return best
}
// The live, effects and background buses share one decoded bank.
const contexts=new WeakMap()
export function instruments(ac,destination){
  if(!contexts.has(ac)){
    contexts.set(ac,{hiss:noise(ac,.52,8323),bank:sampler(ac),waveforms:new Map()})
  }
  const {hiss,bank,waveforms}=contexts.get(ac)
  const channels=new Map(),held=new Map()
  let levels={}
  const volume=(map,key)=>clamp(finite(map[key],finite(map[key.split('/')[0]],1)),0,1)
  function channel(name){
    if(channels.has(name))return channels.get(name)
    const bus=ac.createGain()
    bus.gain.value=volume(levels,name);bus.connect(destination)
    channels.set(name,bus)
    return bus
  }
  function mix(next={}){
    for(const [name,bus] of channels){
      const level=volume(next,name)
      if(level!==volume(levels,name))bus.gain.setTargetAtTime(level,ac.currentTime,.012)
    }
    levels={...next}
  }
  function echo(bus){
    if(bus.echo)return bus.echo
    const delay=ac.createDelay(),again=ac.createGain()
    delay.delayTime.value=.27;again.gain.value=.36
    delay.connect(again);again.connect(delay);delay.connect(bus)
    return bus.echo=delay
  }
  // A reed, the glottal source and strings have different spectra. Cache
  // pitched formants by key. String harmonics share a wave but not a filter.
  function spectrum(name,hz){
    const key=name==='voice'||name==='accordion'?name+':'+Math.round(12*Math.log2(hz/440)):name
    if(waveforms.has(key))return waveforms.get(key)
    const real=new Float32Array(32),imag=new Float32Array(32)
    for(let k=1;k<32;k++){
      const f=hz*k,formant=(center,width)=>Math.exp(-(((f-center)/width)**2))
      if(name==='voice')imag[k]=(.17+2.8*formant(720,155)+1.8*formant(1150,160)+formant(2480,290))/k
      else if(name==='accordion')imag[k]=(k%2?1:.67)*(1+1.2*formant(1700,650))/k
      else if(name==='guitar'||name==='bass')imag[k]=Math.sin(k*(name==='bass'?.58:.36))/k**1.32
      else imag[k]=Math.sin(k*.40)/k**1.65
    }
    const wave=ac.createPeriodicWave(real,imag)
    waveforms.set(key,wave);return wave
  }
  function rowFor(note){
    return recording(note[4]||'piano',note[1],performanceOf(note).v,note[0])
  }
  const prepare=note=>bank.request(rowFor(note))
  // A cold key can use the look-ahead window. Never let a late decode
  // play a second attack or outlive a cancelled transport.
  function play(note,when,live=false){
    const row=rowFor(note)
    const buffer=bank.request(row)
    if(!buffer?.then)return strike(note,when,live,row,buffer)
    let sound,cancelled=false
    const pending={at:when,end:when+note[2]+(note[6]?.pedal||0)+.5,stop(...args){
      cancelled=true;clearTimeout(timer);sound?.stop(...args)
    }}
    function start(b){
      if(cancelled||sound)return
      clearTimeout(timer)
      sound=strike(note,when,live,row,b)
      if(sound)pending.end=sound.end
    }
    const timer=setTimeout(()=>start(),Math.max(live?24:8,(when-ac.currentTime)*1000-6))
    buffer.then(start)
    return pending
  }
  function strike(note,when,live,row,buffer){
    const [,midi,len,,instrument='piano',,opts={}]=note
    if(!Number.isFinite(midi)||midi<0||midi>127||!Number.isFinite(len)||len<=0)return
    const name=names.includes(instrument)?instrument:'piano'
    const {delay,v}=performanceOf(note)
    if(!(v>0))return
    const t=Math.max(ac.currentTime,when)+(live?0:delay),f=440*2**((midi-69)/12)
    const hold=Math.max(.018,len+Math.max(0,finite(opts?.pedal,0)))
    const bus=channel(channelId(note)),gate=ac.createGain()
    const position=clamp(finite(opts?.pan,pan[name]??0)+(name==='piano'?(midi-64)*.004:0),-1,1)
    const stereo=position?ac.createStereoPanner():gate
    if(position){stereo.pan.value=position;gate.connect(stereo)}
    stereo.connect(bus)
    const sources=[]
    let release=.14,lastSound=t
    function source(s,to,end,at=t,offset=0){
      s.connect(to);if(offset)s.start(at,offset);else s.start(at);s.stop(end);sources.push(s)
      lastSound=Math.max(lastSound,end)
    }
    function envelope(peak,attack,decay,span=hold,at=t,to=gate){
      const g=ac.createGain(),a=Math.min(span*.95,attack),end=at+span
      if(a<attack)peak*=a/attack
      g.gain.setValueAtTime(0,at)
      g.gain.linearRampToValueAtTime(peak,at+a)
      if(decay===Infinity)g.gain.setValueAtTime(peak,end)
      else g.gain.exponentialRampToValueAtTime(Math.max(.000001,peak*Math.exp(-(span-a)/decay)),end)
      g.gain.exponentialRampToValueAtTime(.000001,end+release)
      g.connect(to)
      return g
    }
    function osc(hz,type,to,end,glide=0){
      const o=ac.createOscillator()
      if(typeof type==='string')o.type=type
      else o.setPeriodicWave(type)
      if(glide){
        o.frequency.setValueAtTime(hz*glide,t)
        o.frequency.exponentialRampToValueAtTime(hz,t+.046)
      }else o.frequency.value=hz
      source(o,to,t+end+release+.005)
      return o
    }
    function mode(hz,amp,decay,span,glide=0,attack=.002){
      if(hz<ac.sampleRate*.47)osc(hz,'sine',envelope(amp*v,attack,decay,span),span,glide)
    }
    function breath(hz,amp,span,q=.8,offset=0,type='bandpass'){
      const filter=ac.createBiquadFilter(),s=ac.createBufferSource()
      s.buffer=hiss;s.loop=true;filter.type=type;filter.frequency.value=hz;filter.Q.value=q
      filter.connect(envelope(amp*v,.001,span*.19,span,t+offset))
      source(s,filter,t+offset+span+.003,t+offset)
    }
    function lowpass(hz,tail,seconds,to){
      const filter=ac.createBiquadFilter()
      filter.type='lowpass';filter.Q.value=-2
      filter.frequency.setValueAtTime(Math.min(hz,ac.sampleRate*.46),t)
      filter.frequency.exponentialRampToValueAtTime(Math.min(tail,ac.sampleRate*.46),t+seconds)
      filter.connect(to);return filter
    }
    if(buffer){
      const src=ac.createBufferSource(),kit=name==='drums'||name==='clap'
      src.buffer=buffer
      const rate=kit?1:2**((midi-row.midi-(row.cents||0)/100)/12)
      src.playbackRate.value=rate
      if(row.loop){src.loop=true;[src.loopStart,src.loopEnd]=row.loop}
      release=kit?.06:name==='piano'?clamp(.59*(440/f)**.23,.34,.88):row.loop?(['strings','violin','cello'].includes(name)?.51:.35):.22
      const hat=kit&&[42,44,46,49].includes(midi)
      const span=hat?Math.min(.78,buffer.duration):kit?buffer.duration:hold
      const gain=envelope((hat?.33:kit?.49:.39)*(position||buffer.numberOfChannels===2?1:Math.SQRT1_2)*v**(kit?1.94:name==='piano'?.88:1.16),kit?.0007:.001+.003*(1-v),Infinity,span)
      // Ease in the upper partials between recorded touches. The fainter
      // tail of a hammer strike darkens faster than a sustained bow.
      const cut=name==='piano'?Math.max(f*2.55,1850+12100*v**3.3):Math.max(f*2.7,930+16200*v**2.1)
      let to=kit||v>.9?gain:lowpass(cut,cut*(row.loop?.95:.76),.25,gain)
      if(name==='piano'&&row.velocity>.8){
        const hammer=ac.createBiquadFilter()
        hammer.type='highshelf';hammer.frequency.value=1850
        hammer.gain.setValueAtTime(2.7*v,t)
        hammer.gain.setTargetAtTime(0,t+.04,.17)
        hammer.connect(to);to=hammer
      }
      let offset=(opts?.seek||0)*rate
      if(row.loop&&offset>src.loopEnd)offset=src.loopStart+(offset-src.loopStart)%(src.loopEnd-src.loopStart)
      source(src,to,t+span+release,t,offset)
    }else if(name==='drums'||name==='clap'){
      release=.045
      if(name==='clap'||midi===39){
        for(const offset of [0,.009,.023])breath(1450,.63,offset===.023?.15:.035,.85,offset)
      }else if(midi===35||midi===36){
        mode(51,.43,.125,.59,3.7);mode(95,.16,.051,.24,2);breath(2400,.14,.025)
      }else if(midi===38||midi===40){
        mode(185,.36,.055,.3,1.36);mode(331,.16,.036,.18);breath(3200,.52,.27,.55)
      }else if([42,44,46,49,51].includes(midi)){
        const span=midi===49?1.8:midi===51?1.15:midi===46?.72:.095
        breath(6600,.28,span,1.1,0,'highpass')
        for(const h of [4057,5842,6723,10351])mode(h,.032,span*.15,span)
      }else{
        const root=100*2**((midi-41)/12)
        mode(root,.35,.16,.68,1.19);mode(root*1.59,.14,.078,.38);breath(990,.14,.048)
      }
    }else if(name==='synth'){
      const p=patch(opts?.patch),attack=Math.max(.002,p.attack)
      release=.23
      const amp=envelope(.21*v,attack,Infinity,hold)
      const cutoff=f*(1.4+16*p.brightness)
      const tone=osc(f,p.wave,lowpass(cutoff,cutoff*.72,.28,amp),hold)
      if(p.wobble){
        const depth=ac.createGain()
        depth.gain.value=40*p.wobble;depth.connect(tone.detune)
        osc(5.2,'sine',depth,hold)
      }
      if(p.echo){
        const send=ac.createGain()
        send.gain.value=.6*p.echo;stereo.connect(send);send.connect(echo(bus))
      }
    }else if(name==='marimba'){
      release=.28
      const decay=.33*(260/f)**.42
      mode(f,.26,decay,hold);mode(f*4.01,.125*v,.066,Math.min(.32,hold))
      mode(f*9.78,.045*v,.025,Math.min(.16,hold));breath(2400,.055,.039)
    }else if(name==='voice'||name==='accordion'){
      release=.17
      const vocal=name==='voice',wave=spectrum(name,f)
      const amp=envelope(.24*v,vocal?.065:.032,Infinity,hold)
      const main=osc(f,wave,amp,hold),vibrato=ac.createGain()
      vibrato.gain.setValueAtTime(0,t);vibrato.gain.linearRampToValueAtTime(vocal?19:4,t+.27)
      vibrato.connect(main.detune);osc(vocal?5.3:4.1,'sine',vibrato,hold)
      if(!vocal)osc(f*1.005,wave,envelope(.115*v,.047,Infinity,hold),hold)
      breath(vocal?1820:3500,.041,.12)
    }else{
      const piano=name==='piano',bass=name==='bass',wave=spectrum(name,f)
      release=piano?.16:bass?.085:.12
      const decay=(bass?1.12:piano?1.52:.79)*(220/f)**.38
      const amp=envelope((bass?.32:piano?.23:.27)*v,.003,decay,hold)
      const filter=lowpass(f*(3+8*v)+700,f*(1.6+1.5*v),piano?.55:.26,amp)
      osc(f,wave,filter,hold)
      if(piano){
        // A second string beats slowly with the first. The stiff, stretched
        // upper partials die away before the body of the sound.
        if(midi>=40)osc(f*1.0014,wave,envelope(.082*v,.006,decay*.81,hold),hold)
        mode(f*2.002,.07*v,decay*.44,hold);mode(f*3.007,.042*v,decay*.21,hold)
        mode(f*5.031,.048*v*v,.085,Math.min(.3,hold))
        breath(950+f,.067*v,.058,.7)
      }else{
        mode(f*2.001,.084,.26,hold)
        if(!bass)mode(f*4.006,.065*v,.115,Math.min(.36,hold))
        // Short body modes and the pick transient survive a muted string.
        mode(bass?79:104,.041,.036,.15);mode(bass?136:204,.023,.035,.16)
        breath(bass?720:2450,.066,.055,1)
      }
    }
    return {at:t,end:lastSound,stop(at=ac.currentTime,seconds=.012){
      const start=Math.max(ac.currentTime,at)
      gate.gain.cancelScheduledValues(start);gate.gain.setTargetAtTime(0,start,seconds/5)
      for(const s of sources)s.stop(start+seconds)
    }}
  }
  function live(midi,velocity,name='piano',options={}){
    const id=name+':'+midi
    held.get(id)?.stop(ac.currentTime,velocity?.03:name==='piano'?.24:.1);held.delete(id)
    if(velocity>0){
      const v=velocity>1?velocity/127:velocity
      const sound=play([ac.currentTime,midi,60,v,name,'host',options],ac.currentTime,true)
      if(sound)held.set(id,sound)
    }
  }
  function silence(){for(const s of held.values())s.stop();held.clear()}
  return {play,live,silence,mix,prepare,stats:bank.stats}
}

// Calibrate to the sound reaching the listener, not the head of the audio queue.
// Keep any sustained notes common to two edits when another player joins.
export function transport(ac,rack){
  let previous,index=0,warm=0,active=[]
  return function schedule(s,speed=1,output=ac.currentTime){
    const song=s.tune,now=ac.currentTime
    const elapsed=s.time-(song?.at??0)
    const playing=!!song&&!song.over&&!s.paused&&elapsed<(song.length??Infinity)
    const levels={...song?.levels,...s.musicLevels}
    rack.mix(levels)
    if(!playing){
      if(previous&&(s.paused||!song||elapsed<song.length-.02))for(const a of active)a.sound.stop()
      previous=null;active=[]
      return false
    }
    const lag=clamp(now-output+.006,0,.13)
    const changed=!previous||previous.session!==s.session||previous.id!==song.id||previous.at!==song.at
    const drift=previous?Math.abs((elapsed-previous.elapsed)/speed-(now-previous.now)):0
    const reset=changed||speed!==previous.speed||drift>.095
    let old=[]
    active=active.filter(a=>a.sound.end>now)
    if(reset){
      index=warm=0
      old=active;active=[]
    }
    const continuation=old.length&&previous.at===song.at&&previous.session===s.session&&speed===previous.speed&&drift<.095
    previous={session:s.session,id:song.id,at:song.at,elapsed,now,speed}
    const notes=song.notes
    if(rack.prepare){
      let budget=12
      while(warm<notes.length&&notes[warm][0]<elapsed+speed*1.25&&budget--){
        const q=notes[warm++]
        if(q[0]+q[2]>=elapsed)rack.prepare(q)
      }
    }
    while(index<notes.length&&notes[index][0]<elapsed+(.13+lag)*speed){
      const note=notes[index++],[start,midi,dur,v,name,voice,opts]=note
      const late=(elapsed-start)/speed
      const pedal=opts?.pedal??0
      if(continuation&&old.length){
        const match=old.findIndex(a=>a.note[0]===start&&JSON.stringify(a.note)===JSON.stringify(note))
        if(match>=0){active.push(old.splice(match,1)[0]);continue}
      }
      if(late>.06&&(name==='drums'||name==='clap'||(dur+pedal)/speed-late<.045))continue
      const elapsedNote=Math.max(0,late),length=Math.max(.018,dur/speed-elapsedNote)
      const options={...opts,seek:((opts?.seek||0)/speed)+(late>.06?elapsedNote:0),pedal:Math.max(0,(dur+pedal)/speed-elapsedNote-length)}
      const sound=rack.play([start,midi,length,v,name,voice,options],Math.max(now,now-late-lag))
      if(sound)active.push({sound,note})
    }
    for(const a of old)a.sound.stop()
    return true
  }
}

function wavHeader(frames,rate){
  const view=new DataView(new ArrayBuffer(44))
  const label=(pos,s)=>{for(let i=0;i<s.length;i++)view.setUint8(pos+i,s.charCodeAt(i))}
  label(0,'RIFF');view.setUint32(4,36+frames*4,true);label(8,'WAVEfmt ')
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,2,true)
  view.setUint32(24,rate,true);view.setUint32(28,rate*4,true)
  view.setUint16(32,4,true);view.setUint16(34,16,true)
  label(36,'data');view.setUint32(40,frames*4,true)
  return view.buffer
}
export async function renderWav(notes,levels={}){
  if(Array.isArray(notes))notes=notes.filter(n=>!n[6]?.count)
  if(!Array.isArray(notes)||!notes.length)throw Error('There are no notes to export.')
  const rate=44100
  let seconds=0
  for(const [at,midi,duration,velocity=.6,,,opts] of notes){
    const pedal=opts?.pedal??0
    if(![at,midi,duration,velocity,pedal].every(Number.isFinite)||at<0||duration<=0||pedal<0||midi<0||midi>127)
      throw Error('Check note timing, pitch and velocity before exporting.')
    seconds=Math.max(seconds,at+duration+pedal)
  }
  if(!(seconds>0&&seconds<=600.001)||notes.length>4096)throw Error('Export up to ten minutes or 4096 notes at a time.')
  const ac=new OfflineAudioContext(2,Math.ceil(rate*(seconds+2.5)),rate)
  const limit=limiter(ac),bus=ac.createGain()
  bus.connect(limit);bus.connect(roomSend(ac,limit))
  const rack=instruments(ac,bus)
  rack.mix(levels)
  let slice=performance.now()
  for(let i=0;i<notes.length;i++){
    if(i%8===0){
      await Promise.all(notes.slice(i,i+8).map(rack.prepare))
      if(rack.stats().failed.length)throw Error('Sample load failed. Please retry the WAV export.')
    }
    rack.play(notes[i],notes[i][0])
    if(performance.now()-slice>5){await pause();slice=performance.now()}
  }
  const audio=await ac.startRendering(),left=audio.getChannelData(0),right=audio.getChannelData(1)
  const chunks=[wavHeader(audio.length,rate)]
  for(let i=0;i<audio.length;){
    const end=Math.min(audio.length,i+262144)
    const data=new DataView(new ArrayBuffer((end-i)*4))
    for(let j=0;i<end;i++,j+=4){
      data.setInt16(j,Math.round(clamp(left[i],-1,1)*32767),true)
      data.setInt16(j+2,Math.round(clamp(right[i],-1,1)*32767),true)
    }
    chunks.push(data.buffer)
    if(i<audio.length)await pause()
  }
  return new Blob(chunks,{type:'audio/wav'})
}
