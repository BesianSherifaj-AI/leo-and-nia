// Sound for one window. Speech retains a separate bus and its own clock.
import {strike} from './material-impact.js'
import {instruments,limiter,roomSend,transport} from './instruments.js'
import {createWorld} from './worldsound.js'
import {compose} from './music.js'
import {createBeat,pace} from './stagebeat.js'
import {loadMade} from './imports.js'

import {createVoice,outputTime} from './voiceplay.js'
export {mouthAt} from './voiceplay.js'

// The input window monitors immediately. Other windows hear the worker's key events.
export const studioSource=String(performance.timeOrigin)
let studio
export function studioLive(midi,velocity,instrument='piano',options={}){
  if(!studio&&!velocity)return
  return (studio??createSound('')).live(midi,velocity,instrument,options)
}

export function createSound(key,levels={},floor){
  const beat=createBeat()
  let keySerial=0,keySession
  const level={master:.9,voice:1,piano:.75,effects:.6,music:0,...levels}
  let ac,out,ending,heardBy,low=false,bus={},started=false,rack,schedule,backRack,effectRack,last={},seen=null,heard=null,back=null,noise,world,roomLevel,duck
  function start(){
    if(started){ac.resume().catch(()=>{});return}
    try{setup();started=true}catch{
      ac?.close().catch(()=>{})
      ac=out=ending=rack=schedule=noise=world=roomLevel=duck=null
      for(const k of Object.keys(bus))delete bus[k]
    }
  }
  function setup(){
    ac=new AudioContext({latencyHint:'interactive'})
    const limit=ending=limiter(ac)
    out=ac.createGain();out.connect(limit)
    duck=ac.createGain();duck.connect(out)
    const ducks=new Set()
    bus.duck=(on,channel)=>{
      const before=ducks.size>0
      if(on)ducks.add(channel)
      else ducks.delete(channel)
      const after=ducks.size>0
      if(before!==after)duck.gain.setTargetAtTime(after?.36:1,ac.currentTime,after?.018:.28)
    }
    for(const k of ['voice','piano','effects','music']){
      bus[k]=ac.createGain();bus[k].connect(k==='voice'?out:duck)
    }
    const room=roomSend(ac,duck)
    roomLevel=ac.createGain();roomLevel.connect(room)
    for(const k of ['piano','effects','music'])bus[k].connect(roomLevel)
    noise=ac.createBuffer(1,ac.sampleRate*3,ac.sampleRate);const d=noise.getChannelData(0);let b=0
    for(let i=0;i<d.length;i++){
      b=.97*b+.03*(Math.random()*2-1)
      d[i]=(b*4+(Math.random()*2-1)*.39)*Math.min(1,i/80,(d.length-i)/80)
    }
    world=createWorld(ac,bus.effects,bus.piano,noise)
    rack=instruments(ac,world.input);schedule=transport(ac,rack)
    apply()
  }
  function apply(){
    if(!ac)return
    out.gain.setTargetAtTime(level.master*(low?.1:1),ac.currentTime,low?.03:.05)
    for(const k of ['voice','piano','effects','music'])bus[k].gain.setTargetAtTime(level[k],ac.currentTime,.08)
  }
  function live(midi,velocity,instrument='piano',options={}){
    if(velocity&&(!started||ac.state!=='running'))start()
    rack?.live(midi,velocity,instrument,options)
  }
  function note(at,midi,length,velocity,to,soft=false){
    const player=to===bus.music?(backRack??=instruments(ac,to)):(effectRack??=instruments(ac,to))
    const options=typeof midi==='object'?midi:{midi}
    return player.play([at,options.midi,options.length??length,options.velocity??velocity,
      options.instrument??(soft?'marimba':'piano'),'effect',options],at)
  }
  function detachOnEnd(source,...owned){
    source.onended=()=>{source.disconnect();for(const node of owned)node.disconnect()}
  }
  function hush(freq,q,length,gain,type='bandpass',slide=0){
    const src=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain(),t=ac.currentTime
    src.buffer=noise;src.loop=true;f.type=type;f.frequency.setValueAtTime(freq,t);if(slide)f.frequency.exponentialRampToValueAtTime(slide,t+length)
    f.Q.value=q;g.gain.setValueAtTime(gain,t);g.gain.exponentialRampToValueAtTime(.0001,t+length)
    src.connect(f);f.connect(g);g.connect(bus.effects);detachOnEnd(src,f,g);src.start(t,Math.random());src.stop(t+length+.02)
  }
  const click=()=>{for(let i=0;i<3;i++){const t=ac.currentTime+i*.05,o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.setValueAtTime(420+Math.random()*260,t);o.frequency.exponentialRampToValueAtTime(150,t+.05)
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.22,t+.003);g.gain.exponentialRampToValueAtTime(.0001,t+.07);o.connect(g);g.connect(bus.effects);detachOnEnd(o,g);o.start(t);o.stop(t+.09)}}
  // Short synthesised sounds for everything that happens on the land.
  function tap(freq,to,length,gain,type='sine'){const t=ac.currentTime,o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(to,t+length);g.gain.setValueAtTime(gain,t);g.gain.exponentialRampToValueAtTime(.0001,t+length);o.connect(g);g.connect(bus.effects);detachOnEnd(o,g);o.start(t);o.stop(t+length+.02)}
  const effects={
    phone:v=>{tap(142,92,.17,.17,'triangle');tap(1100,1420,v===2?.52:.17,.09)},
    material:d=>strike(ac,bus.effects,d),
    note:v=>note(ac.currentTime+.01,v&&typeof v==='object'?v:54+(Number(v)||12),.35,.6,bus.effects),pop:()=>{tap(520,130,.09,.4,'triangle');hush(1800,1,.05,.3)},bubble:()=>tap(420,980,.11,.1),splash:()=>hush(1500,.5,.35,.12),
    burst:()=>{tap(150,38,.7,.5);hush(900,.4,1.5,.5,'lowpass',180);setTimeout(()=>hush(5200,.5,.8,.14),160)},cheer:()=>{chime([72,76,79,84],.08);hush(1300,.4,1.6,.16,'bandpass',900)},clap:()=>hush(1700,.8,.09,.9),
    kick:()=>{tap(170,60,.12,.6);hush(700,1,.05,.3)},thump:()=>{tap(120,70,.11,.4,'square');hush(500,1,.06,.2)},boing:()=>tap(160,520,.24,.24)
  }
  const chime=(notes,gap=.11)=>notes.forEach((m,i)=>note(ac.currentTime+.02+i*gap,m,.3,.5,bus.effects,true))
  const voice=createVoice(key,level,()=>ac,bus,()=>!!floor&&!floor.mine())
  function mouth(name,camera){world?.move(camera);return voice.mouth(name,camera)}
  const phoneNotes=createVoice(key,level,()=>ac,bus,()=>!!floor&&!floor.mine(),'phone')
  // Call once per animation frame with the current state.
  let lastTone=-1
  let madeEvent,madeLoad,madeVoice
  const horns=new Map()
  function update(s){
    floor?.want(!!ac&&ac.state==='running'&&level.master>0&&level.voice>0)
    voice.speech(s)
    const noteClip=s.phoneClip
    phoneNotes.speech(s,noteClip?{...noteClip,key:noteClip.id,until:noteClip.at+60}:null)
    if(s.session!==keySession)horns.clear()
    else for(const id of horns.keys())if(!Object.hasOwn(s.gear||{},id))horns.delete(id)
    if(!started||ac.state!=='running'||!s.people)return
    const made=s.madeSoundEvent
    if(made&&madeEvent!==s.session+'/'+made.id){
      madeEvent=s.session+'/'+made.id;madeLoad?.abort();madeVoice?.stop();madeVoice=null
      const lag=s.time-made.at
      if(lag>=0&&lag<made.asset.duration){
        const loading=madeLoad=new AbortController(),startedAt=ac.currentTime
        loadMade(made.asset,{headers:{'X-Room-Key':key},signal:loading.signal}).then(r=>r.arrayBuffer())
          .then(bytes=>ac.decodeAudioData(bytes)).then(buffer=>{
            if(!loading.signal.aborted&&buffer.duration<=30.01){
              const eventKey=madeEvent
              madeVoice=world.playBuffer?.(buffer,made,lag+ac.currentTime-startedAt)
              if(madeVoice)madeVoice.addEventListener('ended',()=>{if(madeEvent===eventKey)madeVoice=null},{once:true})
            }
          }).catch(()=>{})
      }
    }
    const cue=s.arena?.match?.cue
    if(cue&&cue.at!==last.arena&&Math.abs(s.time-cue.at)<.45){
      last.arena=cue.at
      if(cue.sound==='entrance')chime([50,57,62,65,64,69],.215)
      if(cue.sound==='gong')for(const [hz,gain] of [[196,.16],[297,.094],[472,.065],[716,.037],[1164,.02]])tap(hz,hz*.984,2.6,gain)
      if(cue.sound==='pad'||cue.sound==='point')hush(195,1.2,.14,.29)
    }
    world.update(s)
    const reflect=world.inside()?1:.1
    if(roomLevel.target!==reflect){roomLevel.gain.setTargetAtTime(reflect,ac.currentTime,.15);roomLevel.target=reflect}
    for(const [id,t] of Object.entries(s.gear||{}))if(t.horn!=null&&t.horn!==horns.get(id)&&Math.abs(s.time-t.horn)<.4){
      horns.set(id,t.horn);for(const f of [377,471])tap(f,f*.986,.42,.054,'sawtooth')
    }
    for(const [at,hz,d] of s.monitor?.tones||[])if(!s.paused&&at>lastTone&&Math.abs(s.time-at)<.4){tap(hz,hz,d,.085);lastTone=at}
    const now=ac.currentTime,playing=schedule(s,pace(s),outputTime(ac))
    if(s.session!==keySession){keySession=s.session;keySerial=0;seen=heard=null;rack.silence()}
    if(s.paused)rack.silence()
    const eventsIn=s.musicKeys
    if(eventsIn?.length&&eventsIn.at(-1).id>keySerial){
      for(const e of eventsIn)if(e.id>keySerial){
        keySerial=e.id
        if(e.source!==studioSource&&(!e.velocity||!s.paused&&Math.abs(s.time-e.at)<.6))rack.live(e.midi,e.velocity,e.instrument)
      }
    }
    // Optional background music. New each time, and silent while someone plays.
    if(level.music>0&&!playing&&!beat(s,ac,bus.music)&&!s.paused){
      if(!back||back.done<now-4)back={notes:compose(s.sky?.hour>19||s.sky?.hour<6?'dreamy':'calm').notes,at:now+.4,i:0,done:Infinity}
      while(back.i<back.notes.length&&back.at+back.notes[back.i][0]*1.15<now+.25){const [a,midi,len,vel]=back.notes[back.i++];note(Math.max(now,back.at+a*1.15),midi-(midi>66?0:0),len*1.6,vel*.6,bus.music,true)}
      if(back.i>=back.notes.length&&back.done===Infinity)back.done=now+3
    }else back=null
    const events=s.events||[],newest=events.at(-1)?.id||0
    if(seen===null){seen=newest;heard=s.shots?.at(-1)?.id||0;last={done:s.plot?.done,score:s.score?.at};return}
    for(const e of events)if(!s.paused&&e.id>seen){
      if(e.kind==='world')chime([67,71,74,79])
      if(e.kind==='gallery')chime([72,76],.14)
      if(e.kind==='thanks')chime([76,79,83,88],.09)
      if(e.kind==='poll')chime([69,74],.12)
    }
    seen=newest
    const shots=s.shots||[],latest=shots.at(-1)?.id||0
    for(const q of shots.filter(q=>q.id>heard).slice(-8))if(!s.paused&&!world.shot(q))effects[q.kind]?.(q.value)
    heard=Math.max(heard,latest)
    if(s.paused)return
    if(s.plot?.done!==last.done){if(s.plot?.done>(last.done||0))click();last.done=s.plot?.done}
    if(s.score?.at!==last.score){last.score=s.score?.at;hush(5200,.9,.34,.5,'bandpass',1800)}
    for(const [n,p] of Object.entries(s.people)){
      const op=p.action?.op;if(op===last[n])continue;last[n]=op
      if(op==='highfive')setTimeout(()=>hush(1700,.8,.09,1),760)
      if(op==='water')hush(2600,.6,1.6,.13)
    }

  }
  // Everything this window plays, for the open microphone that has to know its own sound. Made only when asked for.
  function monitorOutput(){
    if(!started)return null
    if(!heardBy){heardBy=ac.createMediaStreamDestination();ending.connect(heardBy)}
    return heardBy.stream
  }
  // While he holds the key and speaks, the loudspeakers go down so that only his voice reaches the microphone.
  function quiet(on){if(low!==!!on){low=!!on;apply()}}
  return studio={start,update,quiet,mouth,live,tap:monitorOutput,captions:s=>[...voice.captions([s.caption,s.caption?.other]),...phoneNotes.captions([s.phoneClip])],
    allOff(){rack?.silence()},set(k,v){level[k]=v;apply()},get running(){return ac?.state==='running'},level}
}
