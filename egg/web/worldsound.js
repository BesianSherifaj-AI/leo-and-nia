// Audio observes snapshots. Nothing here initiates a resident action.
import {land,ponds,campfire,plot} from './places.js'
import {sourcePosition} from './takes.js'
import {createAnimalSound} from './animalsound.js'

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const inside=p=>Math.hypot(p.x,p.z)<land.shell&&(p.y||0)<8
const distance=(a,b)=>Math.hypot(a.x-b.x,(a.y||0)-(b.y||0),a.z-b.z)
const center={x:0,y:1.6,z:0},door={x:0,z:6.88}
const kitchen={x:3.2,z:5.2}
const modes={
  glass:[1170,1940,3250,.57,4900],metal:[650,1070,2610,.39,3700],
  stone:[174,430,1250,.105,2100],wood:[127,286,687,.16,1190],
  plastic:[260,592,1480,.11,2200],fabric:[82,137,190,.066,800],
  grass:[69,124,210,.09,2580],sand:[90,155,240,.089,4200],
  water:[154,330,470,.09,1900],snow:[84,150,217,.09,1050]
}
export function family(spec){
  const value=String(spec?.sound||spec?.base||spec?.material||spec?.kind||spec||'').toLowerCase()
  if(/glass|ice|crystal|ceramic|porcelain/.test(value))return 'glass'
  if(/metal|steel|alum|copper|iron|brass|gold|silver|bronze|tin/.test(value))return 'metal'
  if(/stone|concrete|brick|rock|slate|marble|granite|tile|cement/.test(value))return 'stone'
  if(/wood|bamboo|plank|oak|walnut|pine|birch|cedar/.test(value))return 'wood'
  if(/sand|grit|dirt|gravel|soil/.test(value))return 'sand'
  if(/fabric|cloth|rug|wool|linen|leather|rubber|foam|cotton/.test(value))return 'fabric'
  if(/leaf|leaves|grass|nature|brush/.test(value))return 'grass'
  if(/water|wet/.test(value))return 'water'
  if(/snow/.test(value))return 'snow'
  return 'plastic'
}
export function floorAt(s,p){
  const key=[Math.floor(2*p.x),Math.floor(2*((p.y||0)-.04)),Math.floor(2*p.z)].join(',')
  const cell=s.grid?.cells?.[key]||s.blocks?.[key]
  if(cell){
    const kind=cell[0],type=s.grid?.types?.[kind]||s.types?.[kind]
    return family(s.materials?.[kind]||type?.material||type?.base||kind)
  }
  const r=Math.hypot(p.x,p.z)
  if(r<land.shell)return Math.abs(p.x-plot.x)<plot.half&&Math.abs(p.z-plot.z)<plot.half?'fabric':'wood'
  for(const pond of ponds)if(Math.hypot(p.x-pond.x,p.z-pond.z)<pond.r)return 'water'
  if(s.sky?.weather==='snow')return 'snow'
  if(Math.abs(p.x)<3.4&&p.z<12&&p.z>6)return 'wood'
  return r<9?'stone':Math.abs(p.x)<2&&p.z>26?'sand':'grass'
}
export function perspective(p,ear=center,right,open=false){
  const d=distance(p,ear)
  const glass=inside(ear)!==inside(p)
  const leak=open&&Math.hypot(ear.x,ear.z-6.88)<3
  const pan=((p.x-ear.x)*(right?.[0]??1)+(p.z-ear.z)*(right?.[2]??0))/Math.max(d,1.3)
  return {pan:clamp(.85*pan,-.86,.86),gain:(glass?leak?.69:.41:1)/(1+.16*Math.max(0,d-1.4)),
    hz:glass?leak?5400:1450:Math.max(3700,18500-370*d)}
}
export function wildlife(hour,weather){
  if(weather==='rain'||weather==='storm'||weather==='snow')return ''
  return hour<5||hour>=19?'crickets':hour<10||hour>16?'songbird':'finch'
}
export function heat(state){
  return ({raw:.14,heating:.2,'still hard':.48,'done just right':.78,boiling:.94,overcooked:1,burnt:1.2})[state]??.6
}

function slide(param,value,t,lag=.08){
  if(param.lastTarget===value)return
  param.lastTarget=value
  param.setTargetAtTime(value,t,lag)
}

// A shared spatial bus per continuous source. Cross the glass with one filter
// per bus, leaving every keyboard voice free of its own distance filter.
export function spatial(ac,out){
  const tone=ac.createBiquadFilter(),pan=ac.createStereoPanner(),gain=ac.createGain()
  tone.type='lowpass';tone.frequency.value=Math.min(19000,ac.sampleRate*.46);tone.Q.value=-2
  tone.connect(pan);pan.connect(gain);gain.connect(out)
  let first=true
  function update(view,level=1,lag=.08){
    if(first){
      first=false;pan.pan.value=view.pan;gain.gain.value=view.gain*level
      tone.frequency.value=Math.min(view.hz,ac.sampleRate*.46)
    }
    const t=ac.currentTime
    slide(pan.pan,view.pan,t,lag);slide(tone.frequency,Math.min(view.hz,ac.sampleRate*.46),t,lag)
    slide(gain.gain,view.gain*level,t,lag)
  }
  return {input:tone,update,dispose(){tone.disconnect();pan.disconnect();gain.disconnect()}}
}

// A bicycle rolls without an engine, also with somebody on it.
export const hasEngine=item=>item.vehicle?item.vehicle!=='bicycle':
  !!(item.kind==='car'||item.rider||item.big&&item.parts?.some(q=>q.moves==='roll'||q.kind==='wheel'))
export function createWorld(ac,out,music,noise,random=Math.random){
  // Voice-only contexts can omit spatial filters.
  if(!ac.createBiquadFilter)return {input:music,update(){},move(){},shot:()=>false,inside:()=>true}
  let ear=center,right,open,session,previous,environment=0,call=0,drip=0,pop=0,clap=0,lap=0,simmer=0,owl=0,animalHeard=0
  const feet=new Map(),falling=new Map(),beds=new Map(),wanted=new Set(),budget={at:0,left:16}
  const range=(a,b)=>a+(b-a)*random()
  const view=p=>perspective(p,ear,right,open)
  const track=spatial(ac,music)
  const input=ac.createGain()
  input.connect(track.input)
  const animalAudio=createAnimalSound(ac,out)
  let harmonics
  function smallSpeaker(on){
    if(!on&&!harmonics)return
    if(!harmonics){
      // Quiet upper harmonics carry the pitch of low notes on a small
      // transducer. The original bass still goes through the dry path.
      const bass=ac.createBiquadFilter(),drive=ac.createWaveShaper(),upper=ac.createBiquadFilter()
      bass.type='lowpass';bass.frequency.value=155
      drive.curve=Float32Array.from({length:1025},(_,i)=>Math.tanh((i-512)*.032))
      upper.type='highpass';upper.frequency.value=205
      harmonics=ac.createGain();harmonics.gain.value=0
      input.connect(bass);bass.connect(drive);drive.connect(upper);upper.connect(harmonics);harmonics.connect(track.input)
    }
    slide(harmonics.gain,on?.064:0,ac.currentTime,.04)
  }
  function move(camera){
    if(camera?.position){ear=camera.position;right=camera.matrixWorld?.elements}
  }
  function playBuffer(buffer,p,offset){
    if(offset>=buffer.duration||distance(p,ear)>34)return
    const output=spatial(ac,out),source=ac.createBufferSource()
    source.buffer=buffer;source.connect(output.input);output.update(view(p),.55)
    source.onended=()=>{source.disconnect();output.dispose?.()}
    source.start(0,offset)
    return source
  }
  // Short attacks are grouped before panning. A budget prevents construction
  // bursts or a large crowd from spawning an audio graph per particle.
  function point(p,amount,spread=0){
    const t=ac.currentTime,d=distance(p,ear)
    if(d>34||!Number.isFinite(d)||!amount)return
    if(t-budget.at>.075){budget.at=t;budget.left=12}
    if(budget.left--<=0)return
    const v=view(p),pan=ac.createStereoPanner(),gain=ac.createGain()
    gain.gain.value=amount*v.gain;pan.pan.value=v.pan*(1-spread)
    pan.connect(gain);gain.connect(out)
    let input=pan
    if(v.hz<=12500){
      input=ac.createBiquadFilter()
      input.type='lowpass';input.frequency.value=v.hz;input.Q.value=-2;input.connect(pan)
    }
    return {input,active:0,dispose(){
      if(input!==pan)input.disconnect()
      pan.disconnect();gain.disconnect()
    }}
  }
  function grain(to,hz,level,duration,delay=0,end=hz,noisy=false,rise=.002){
    if(!to)return
    const t=ac.currentTime+delay,g=ac.createGain(),src=noisy?ac.createBufferSource():ac.createOscillator()
    let signal=src
    if(noisy){
      signal=ac.createBiquadFilter();signal.type='bandpass';signal.Q.value=.69
      src.buffer=noise;src.loop=true;src.connect(signal)
    }
    signal.frequency.setValueAtTime(hz,t)
    if(end!==hz)signal.frequency.exponentialRampToValueAtTime(end,t+duration*.83)
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level,t+rise)
    g.gain.exponentialRampToValueAtTime(.00001,t+duration)
    signal.connect(g);g.connect(to.input)
    to.active++
    src.onended=()=>{
      src.disconnect();if(signal!==src)signal.disconnect();g.disconnect()
      if(--to.active===0)to.dispose()
    }
    if(noisy)src.start(t,random()*noise.duration);else src.start(t)
    src.stop(t+duration+.002)
  }
  function impact(p,spec,force=1,shoe=null){
    const k=family(spec),[a,b,c,tail,hz]=modes[k]
    const soft=/sock|bare|slipper|felt/i.test(shoe),hard=/heel|boot|dress|leather/i.test(shoe)
    const foot=shoe!==null,rough=['grass','sand','water','snow','fabric'].includes(k)
    const to=point(p,clamp(force,.08,2)*(foot?soft?.18:hard?.55:.35:.72))
    if(!to)return
    const ratio=range(.95,1.05)*(foot?.76:1),d=foot?Math.min(.21,tail):tail
    grain(to,a*ratio,rough?.034:.104,d,0,a*ratio*(foot?.75:.996))
    if(!rough){
      grain(to,b*ratio,.045,d*.89)
      grain(to,c*ratio,hard?.045:.021,d*.62)
    }
    const h=hz*(soft?.53:hard?1.32:1)
    grain(to,h,rough?.32:.22,rough?.21:.066,0,h*.61,true)
    if(foot||rough)grain(to,h*.87,.16,.14,range(.046,.098),h*.45,true,.009)
    if(foot)grain(to,range(810,1350),.082,.28,.014,490,true,.034)
    if(k==='water')grain(to,range(290,510),.046,.11,.024,820)
  }
  function shot(q){
    const k=q.kind
    if(['place','dig','drop','strike','hit','impact','break','step'].includes(k)){
      impact(q,q.material||q.family||q.value,q.force??q.value?.force??(k==='place'?.65:1),k==='step'?q.shoe||'shoe':null)
      return true
    }
    if(['water','splash','fire','crowd','cheer','clap'].includes(k)){
      // The audience fills a stand. A single point would throw the whole
      // reaction into one ear as the listener passes the arena.
      const audience=k==='crowd'||k==='cheer'
      const to=audience?point(q,.61,.48):point(q,1)
      if(k==='clap')for(let i=0;i<3;i++)grain(to,range(1200,3300),.6,.07,i*.01,980,true)
      else if(audience)crowd(to)
      else if(k==='fire')grain(to,3300,.24,.42,0,600,true)
      else{
        grain(to,2150,.47,.51,0,640,true,.009)
        for(let i=0;i<5;i++){
          const root=range(310,790)
          grain(to,root,.042,.09,range(.02,.21),root*1.65)
        }
      }
      return true
    }
    return false
  }
  function crowd(to){
    grain(to,720,.42,2.4,0,980,true,.21);grain(to,1400,.27,2,.08,680,true,.26)
    for(let i=0;i<9;i++)grain(to,range(900,3100),range(.09,.29),.12,range(.04,1.47),1050,true)
  }
  function rustle(s,now){
    let near=false
    for(const [n,p] of Object.entries(s.people||{})){
      if(p.away)continue
      if(!s.locked&&Math.abs(p.x)<1.3&&Math.abs(p.z-6.88)<1.7)near=true
      for(const side of ['left','right']){
        const foot=p.feet?.[side],id=n+'/'+side
        if(!foot)continue
        const old=feet.get(id),loaded=foot.support>.55
        if(old&&!old.loaded&&loaded&&now-old.at>.13&&!p.ride&&!p.asleep){
          const shoe=p.shoes||p.look?.shoes||s.cast?.[n]?.look?.shoes||p.outfit||'shoes'
          impact(foot,floorAt(s,foot),clamp(.62+(p.speed||0)*.2,.45,1.4),shoe)
          if(s.sky?.weather==='rain'&&!inside(foot))grain(point(foot,.2),2100,.3,.23,.02,710,true)
          old.at=now
        }
        feet.set(id,{loaded,at:old?.at??-2})
      }
    }
    if(open!==undefined&&open!==near){
      const to=point(door,.31)
      grain(to,1250,.29,.08,near?0:.37,430,true)
      grain(to,near?180:218,.024,.45,.03,near?250:114,false,.043)
      grain(to,190,.11,.115,near?.02:.41,92)
      // The two leaves travel in opposite directions.
      for(const side of [-1,1]){
        const hinge=point({...door,x:side*1.4},.38)
        grain(hinge,side<0?1490:1730,.16,.23,side<0?.04:.1,480,true,.038)
      }
    }
    open=near
    for(const [id,p] of Object.entries(s.items||{})){
      const prev=falling.get(id),y=p.y||0
      if(prev&&!p.hidden&&now>prev.at){
        const v=(y-prev.y)/(now-prev.at)
        if(prev.v<-.9&&v>-.1&&y<prev.top-.14&&y<.53){
          const thing=s.things?.find(t=>t.id===id)
          impact(p,thing?.material||thing?.parts?.[0]?.material||p.material||floorAt(s,p),Math.min(1.4,-prev.v*.3))
        }
        falling.set(id,{at:now,y,v,top:v<-.1?Math.max(prev.top,y):y})
      }else if(!prev)falling.set(id,{at:now,y,v:0,top:y})
    }
    for(const id of falling.keys())if(!s.items?.[id])falling.delete(id)
  }
  function bed(id,p,hz,level,kind='bandpass',lag=.4,spread=null){
    if(!level||!Number.isFinite(hz)||!Number.isFinite(p.x)||!Number.isFinite(p.z)||distance(ear,p)>38)return
    wanted.add(id)
    let b=beds.get(id)
    if(!b){
      const motor=kind==='motor'||kind==='car'
      const src=motor?ac.createOscillator():ac.createBufferSource(),bus=spatial(ac,out),t=ac.currentTime
      let shape=src
      if(motor){
        src.type=kind==='car'?'triangle':'sine'
        src.frequency.value=hz
      }else{
        src.buffer=noise;src.loop=true;src.playbackRate.value=range(.76,1.22)
        shape=ac.createBiquadFilter();shape.type=kind;shape.Q.value=.48;shape.frequency.value=hz;src.connect(shape)
      }
      const gate=ac.createGain();gate.gain.value=0;gate.gain.setTargetAtTime(1,t,lag)
      shape.connect(gate);gate.connect(bus.input)
      if(motor)src.start();else src.start(t,random()*noise.duration)
      beds.set(id,b={src,bus,gate,shape})
    }
    slide(b.shape.frequency,hz,ac.currentTime,lag)
    const location=view(p)
    if(spread!==null&&id!=='doorway'){
      // Weather surrounds the listener. A distant point source exaggerates
      // cuts across the shell, especially after camera pans.
      location.pan=spread
      location.gain=inside(ear)?open?.72:.53:.92
      location.hz=inside(ear)?open?6500:3100:16400
    }
    if(id==='doorway')location.pan=spread
    b.bus.update(location,level,lag)
  }
  function sweep(immediate=false){
    for(const [id,b] of beds)if(immediate||!wanted.has(id)){
      b.gate.gain.setTargetAtTime(0,ac.currentTime,immediate?.01:.09)
      b.src.stop(ac.currentTime+(immediate?.07:.6));beds.delete(id)
    }
  }
  function machines(s){
    let remaining=3
    for(const item of s.things||[]){
      const g=s.gear?.[item.id]||item,p=Number.isFinite(g.x)?g:s.items?.[item.id]||item
      if(!(g.on??item.on)||!Number.isFinite(p.x)||!Number.isFinite(p.z)||distance(ear,p)>30)continue
      const speed=Math.abs(g.v||item.speedMps||0),parts=item.parts||[]
      const car=hasEngine(item)
      const rpm=Math.max(0,...Object.values(g.readings||{}).map(r=>Math.abs(r?.radSec||0)*9.55))
      if(!car&&!rpm&&!parts.some(q=>['fan','propeller','motor','pump'].includes(q.kind)||q.moves==='spin'))continue
      const pitch=car?44+speed*8:74+(rpm||item.speed*60||180)*.28
      bed(item.id+'/motor',p,clamp(pitch,38,970),car?.017:.018,car?'car':'motor',.08)
      bed(item.id+'/air',p,clamp(pitch*3.4,240,2400),car?.032+.004*Math.min(speed,12):.06,'bandpass',.15)
      if(!--remaining)break
    }
  }
  function environmentAt(s,t){
    wanted.clear()
    const hour=s.sky?.hour??12,weather=s.sky?.weather,wet=weather==='rain'||weather==='storm'
    const wind=clamp(Number(s.sky?.wind)||.36,.05,1.5)
    const sky=ear
    bed('wind',sky,200+60*Math.sin(t*.28),(.019+.031*wind)*range(.8,1.2)*(weather==='snow'?.45:1),'lowpass',1.6,-.12)
    if(open)bed('doorway',door,920,.041,'bandpass',.32,.57)
    bed('leaves',sky,1450+285*Math.sin(t*.56),wind*range(.014,.035),'bandpass',.8,.18)
    if(wet){
      // Independent offsets and rates preserve stereo detail without pulling
      // the entire canopy to either side.
      const shower=.032+.011*Math.sin(t*1.65)+.005*Math.sin(t*3.81)
      bed('rainL',sky,2670,shower,'bandpass',.63,-.61)
      bed('rainR',sky,2550,shower,'bandpass',.63,.61)
      if(t>drip){
        drip=t+range(.065,.41)
        const to=point(inside(ear)?{x:range(-4,4),z:range(-4,4),y:4}:{x:ear.x+range(-2,2),z:ear.z+range(-1,1),y:ear.y},.24)
        // Offsets use the sample clock, independent of visual frame cadence.
        const strength=range(.62,1.7),offset=range(.003,.16)
        grain(to,range(3450,5700),.43*strength,.083,offset,1730,true)
        grain(to,range(980,1760),.082*strength,.073,offset+.002,920)
        if(random()<.47)grain(to,range(2400,3900),.24,.07,offset+range(.033,.11),1290,true)
      }
    }
    for(const pond of ponds)if(distance(pond,ear)<pond.r+6.8){
      bed('pond',pond,620+80*Math.sin(t*1.63),.038,'bandpass',.8)
      if(t>lap){
        lap=t+range(.84,3.7)
        const angle=range(0,Math.PI*2),r=pond.r-.4,bank={x:pond.x+r*Math.sin(angle),z:pond.z+r*Math.cos(angle)}
        const to=point(bank,.76)
        grain(to,405,.11,.81,0,1110,true,.125)
        grain(to,1980,.095,.53,.19,440,true,.06)
        grain(to,380,.013,.14,.11,720)
        if(random()<.38)grain(to,3400,.084,1.2,.26,1760,true,.17)
      }
    }
    // The original hearth burns continuously. Respect switchable fires too.
    const fire=(s.campfire==null||s.campfire.lit===true)&&distance(ear,campfire)<10
    if(fire)bed('flame',campfire,415,.025+.009*Math.sin(t*2.3))
    if(s.pot&&distance(ear,kitchen)<10){
      const energy=heat(s.pot.state)
      bed('pot',kitchen,940+1170*energy,.025+.042*energy)
      if(t>simmer){
        simmer=t+range(.25,.85)/energy
        const to=point(kitchen,.6)
        grain(to,2780,.13,.095,0,1120,true)
        if(energy>.35)grain(to,range(260,410),.024,.087,.03,620)
      }
    }
    if(t>owl&&hour>=19&&hour<23&&!wet&&weather!=='snow'){
      owl=t+range(84,245)
      const to=point({x:ear.x-13,z:ear.z+8,y:5},.53)
      for(const dt of [0,.67]){
        grain(to,399,.022,dt?.56:.32,dt,335,false,.083)
        grain(to,798,.004,.36,dt,676,false,.072)
      }
    }
    if(fire&&t>pop){
      pop=t+range(.42,2.8)
      grain(point(campfire,.8),range(1700,4200),.31,.073,0,820,true)
    }
    if(t>call){
      const k=wildlife(hour,weather),night=k==='crickets',side=random()<.5?-1:1
      call=t+range(night?6:12,night?19:42)
      if(k){
        const p={x:ear.x+side*range(6,14),z:ear.z+range(-12,12),y:night?.25:4}
        if(inside(p))p.x=side*9
        const to=point(p,night?.38:.61),root=night?range(3600,4350):range(1590,2850)
        for(let i=0;i<(night?7:k==='songbird'?4:2);i++){
          const a=night?root:root*range(.83,1.14),dt=i*(night?.084:.19)
          grain(to,a,night?.014:.033,night?.062:.17,dt,night?a*.995:a*range(1.07,1.44),false,.021)
          if(!night)grain(to,a*2,.006,.132,dt,a*2.28,false,.018)
        }
      }
    }
    const arena=s.arena
    if(arena?.active&&(arena.crowd||arena.spectators?.length)){
      const p=arena.center||arena
      bed('arena',p,770,.084,'bandpass',.9)
      if(arena.score?.at&&clap!==arena.score.at){if(clap)crowd(point(p,.6,.48));clap=arena.score.at}
    }
    machines(s);sweep()
  }
  function update(s){
    const t=ac.currentTime,reset=s.paused||s.session!==session||previous===undefined||s.time<previous
    if(reset){
      sweep(true);feet.clear();falling.clear();open=undefined;environment=0
      session=s.session;call=t+range(2,14);owl=t+range(10,62);previous=s.time
      animalHeard=Math.max(0,...(s.wildlife?.events||[]).map(e=>e.id||0))
      if(s.paused)return
    }
    if(!reset&&s.wildlife?.enabled)for(const event of s.wildlife.events||[])if(event.id>animalHeard){animalAudio.play(event,view(event));animalHeard=event.id}
    if(previous!==s.time||reset)rustle(s,s.time)
    previous=s.time
    if(t>=environment){
      environment=t+.115
      const tune=s.tune&&!s.tune.over?s.tune:null,source=sourcePosition(s,tune)
      const scene=source&&Number.isFinite(source.x)?view(source):{pan:0,gain:1,hz:19000}
      smallSpeaker(tune?.device==='phone')
      if(tune?.device==='phone')scene.hz=Math.min(scene.hz,5300)
      if(tune?.device==='radio')scene.hz=Math.min(scene.hz,8200)
      track.update(scene,tune?.device==='phone'?.68:1)
      environmentAt(s,t)
    }
  }
  return {move,update,shot,impact,playBuffer,input,inside:()=>inside(ear),count:()=>beds.size}
}
