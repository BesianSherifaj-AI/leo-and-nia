// One motor unit per side. Gains are fractions of the fitted head targets,
// not distances. The same motor can be recruited by a familiar cue or by name.
import {msg} from './lang.js'
const sides=['Left','Right']
const unit=x=>Number.isFinite(x)?Math.min(1,Math.max(0,x)):0
const muscle=(label,source,speed,shapes,delay=.025)=>({
  side:'both',plain:label.english,label,source,speed,release:speed*.58,shapes,delay
})
export const faceMuscles={
  frontalisInner:muscle(msg('lift inner brow'),null,39,{browInnerUp:1},0),
  frontalisOuter:muscle(msg('lift outer brow'),'browOuterUp',35,{browOuterUp:1},.004),
  corrugator:muscle(msg('draw brow inward'),'browDown',37,{browDown:1},0),
  procerus:muscle(msg('crease nose bridge'),null,32,{browDown:.52,browKnit:.44,noseWrinkle:.28},.006),
  orbicularisOculiLid:muscle(msg('shut eyelid'),'eyeBlink',105,{eyeBlink:1},0),
  orbicularisOculiRing:muscle(msg('squeeze eye ring'),'eyeCorner',43,{eyeCorner:1,cheekSquint:.28},.012),
  levatorPalpebrae:muscle(msg('lift eyelid'),'eyeWide',58,{eyeWide:1},.005),
  nasalis:muscle(msg('flare nostril'),'noseSneer',37,{noseSneer:1,nostril:1},.011),
  levatorLabii:muscle(msg('lift upper lip'),'mouthUpperUp',38,{mouthUpperUp:1,noseWrinkle:.16}),
  zygomaticusMajor:muscle(msg('lift smile corner'),'mouthSmile',22,{mouthSmile:1,cheekSquint:.18,mouthDimple:.12},.036),
  zygomaticusMinor:muscle(msg('lift cheek pad'),null,34,{mouthUpperUp:.48,cheekSquint:.62,mouthSmile:.18}),
  risorius:muscle(msg('stretch corner'),'mouthStretch',34,{mouthStretch:1,mouthDimple:.24}),
  orbicularisOrisPress:muscle(msg('press lip'),'mouthPress',47,{mouthPress:1}),
  orbicularisOrisPucker:muscle(msg('pucker lip'),'mouthPucker',38,{mouthPucker:1,lipProtrude:1}),
  orbicularisOrisTighten:muscle(msg('tighten lip'),null,41,{mouthCornerTighten:.94,mouthPress:.24}),
  depressorAnguliOris:muscle(msg('lower mouth corner'),'mouthFrown',21,{mouthFrown:1},.042),
  depressorLabii:muscle(msg('lower bottom lip'),'mouthLowerDown',38,{mouthLowerDown:1}),
  mentalis:muscle(msg('raise chin pad'),null,32,{chinRaise:1,mouthShrugLower:.24}),
  masseter:muscle(msg('clench jaw'),null,34,{jawClench:1,mouthPress:.21}),
  temporalis:muscle(msg('brace temple'),null,28,{temple:1,jawClench:.66}),
  platysma:muscle(msg('tense neck'),null,27,{neckTension:1,mouthLowerDown:.31,mouthFrown:.2}),
  tongue:muscle(msg('extend tongue'),'tongueOut',55,{tongueOut:1,tongueSide:1},.012),
  // The pharyngeal lift is available on request only.
  swallow:muscle(msg('swallow'),null,24,{throat:1},0)
}

const central=new Set(['mouthPucker','tongueOut','mouthShrugLower'])
const names=new Map(),units=[]
const norm=s=>String(s).toLowerCase().replace(/[ _-]/g,'')
for(const [name,m] of Object.entries(faceMuscles)){
  names.set(norm(m.plain),name)
  names.set(norm(name),name)

  for(const side of sides){
    const source=m.source&&(central.has(m.source)?m.source:m.source+side)
    units.push({...m,key:'m_'+name+side,name,side,source,
      outputs:Object.entries(m.shapes).map(([k,g])=>[central.has(k)?k:k+side,g,central.has(k)])})
  }
}
export const muscleChannels=new Map()
for(const [name,m] of Object.entries(faceMuscles)){
  const keys=sides.map(side=>'m_'+name+side)
  for(const word of [name,m.plain,name.replace(/[A-Z]/g,c=>' '+c.toLowerCase())]){
    muscleChannels.set(word,keys)
    sides.forEach((s,i)=>muscleChannels.set(s.toLowerCase()+' '+word,[keys[i]]))
  }
}

function oppose(v,a,b,ratio=1){
  const common=Math.min(unit(v[a]),unit(v[b]))*ratio
  if(common){v[a]-=common;v[b]-=common}
}
function share(v,keys,max){
  let sum=0
  for(const key of keys)sum+=unit(v[key])
  if(sum>max)for(const key of keys)if(v[key])v[key]*=max/sum
}

// Raw speech is sampled after this solve. Never filter the acoustic playhead.
export function balance(v){
  oppose(v,'mouthLeft','mouthRight')
  oppose(v,'jawLeft','jawRight')
  share(v,['mouthPucker','mouthFunnel'],1)
  const round=Math.max(unit(v.mouthPucker),unit(v.mouthFunnel))
  const closed=Math.max(unit(v.mouthClose),unit(v.jawClenchLeft),unit(v.jawClenchRight))
  const clench=Math.max(unit(v.jawClenchLeft),unit(v.jawClenchRight))
  if(v.jawOpen)v.jawOpen*=1-clench
  // Lower incisors sit behind the uppers at rest. Let the jaw clear the
  // bite before it slides along the arch. A held seal limits that slide.
  share(v,['jawForward','jawLeft','jawRight'],1)
  let slide=0
  for(const k of ['jawForward','jawLeft','jawRight'])if(v[k]){
    v[k]*=1-closed
    slide+=v[k]
  }
  if(slide>.24)v.jawOpen=Math.max(unit(v.jawOpen),.085*(slide-.24))
  if(v.tongueOut){
    v.tongueOut*=1-closed
    v.jawOpen=Math.max(unit(v.jawOpen),.36*v.tongueOut)
  }
  for(const s of sides){
    oppose(v,'mouthSmile'+s,'mouthFrown'+s)
    oppose(v,'browOuterUp'+s,'browDown'+s,.75)
    oppose(v,'eyeWide'+s,'eyeBlink'+s,.84)
    oppose(v,'chinRaise'+s,'mouthLowerDown'+s)
    const press=unit(v['mouthPress'+s])
    for(const k of ['mouthUpperUp','mouthLowerDown','mouthLaugh']){
      if(v[k+s])v[k+s]*=1-Math.max(press,unit(v.mouthClose))
    }
    for(const k of ['mouthStretch','mouthSmile','mouthDimple']){
      if(v[k+s])v[k+s]*=1-.84*round
    }
    share(v,['mouthSmile'+s,'mouthLaugh'+s,'mouthStretch'+s,'mouthDimple'+s],1.48)
    share(v,['mouthSmile'+s,'mouthLaugh'+s],1.04)
    share(v,['eyeHeavy'+s,'eyeSquint'+s,'eyeSmile'+s],1.16)
    share(v,['noseWrinkle'+s,'noseSneer'+s,'mouthUpperUp'+s],1.76)
  }
  return v
}

const legacy=new Set(units.map(m=>m.source).filter(Boolean))
// Smaller satellite pulls follow the prime mover with their own inertia.
const secondary=['jawOpen','mouthFunnel','cheekPuff','mouthShrugLower','mouthShrugUpper',
  ...sides.flatMap(s=>['lowerLid','eyeHeavy','cheekSquint','mouthLaugh','eyeSquint'].map(k=>k+s))]
export function createFaceMuscles(seed=''){
  const shapes={},drives={},satellite={},state=units.map((m,i)=>({m,x:0,v:0,wait:0,fatigue:0,phase:i*2.43}))
  let clock=0
  for(const c of String(seed))clock=(clock*17+c.charCodeAt(0))%97
  const lag=clock%2?'Right':'Left'
  function set(name,side,v){
    const n=names.get(norm(name)),s=String(side||'both').toLowerCase()
    if(!n||!['left','right','l','r','both'].includes(s)||!Number.isFinite(v))return false
    for(const suffix of sides)if(s==='both'||s[0]===suffix[0].toLowerCase())drives['m_'+n+suffix]=unit(v)
    return true
  }
  function relax(){for(const k in drives)delete drives[k]}
  function update(dt,raw=drives){
    dt=Number.isFinite(dt)?Math.max(0,dt):0
    clock+=dt
    for(const k in shapes)delete shapes[k]
    for(const k in raw)if(!k.startsWith('m_')&&!legacy.has(k)&&raw[k])shapes[k]=unit(raw[k])
    for(const key of secondary){
      const x=satellite[key]||0,to=shapes[key]||0
      if(!x&&!to)continue
      const rate=to<x?11:key==='jawOpen'?15:key.startsWith('eye')?27:18
      const y=to+(x-to)*Math.exp(-dt*rate)
      satellite[key]=shapes[key]=Math.abs(y-to)<.0006?to:y
    }
    for(const u of state){
      const m=u.m,target=Math.max(unit(raw[m.key]),m.source?unit(raw[m.source]):0)
      if(!target&&!u.x&&!u.v&&!u.fatigue){u.active=false;continue}
      if(target&&!u.x&&!u.v&&!u.active)u.wait=m.delay+(m.side===lag?.009:0)
      u.active=!!target
      if(!target)u.wait=0
      const h=Math.max(0,dt-u.wait)
      u.wait=Math.max(0,u.wait-dt)
      // Exact damped spring under a constant load. Carry velocity through
      // retargeting. A slightly underdamped onset settles more slowly on release.
      const rate=target>=u.x?m.speed:m.release
      const d=u.x-target,a=.78*rate,b=.626*rate,t=b*h
      const e=Math.exp(-a*h),c=e*Math.cos(t),s=e*Math.sin(t)/b
      const x=target+d*c+(u.v+a*d)*s
      u.v=u.v*c-(a*u.v+rate*rate*d)*s
      u.x=unit(x)
      if(x<0||x>1||Math.abs(u.x-target)+Math.abs(u.v)<.0001){u.x=target;u.v=0}
      u.fatigue+=(u.x*u.x-u.fatigue)*(1-Math.exp(-h/(target?11:4)))
      if(u.fatigue<1e-5)u.fatigue=0
      if(!u.x)continue
      const tone=.0035*Math.sin(clock*11.6+u.phase)+.002*Math.sin(clock*19.2-u.phase)
      // A sustained lid seal must remain a seal.
      const force=m.source?.startsWith('eyeBlink')?u.x:unit(u.x*(1-.067*u.fatigue+tone))
      for(const [key,g,midline] of m.outputs){
        const w=g*force
        shapes[key]=midline?(shapes[key]||0)+w*.5:Math.max(shapes[key]||0,w)
      }
    }
    return balance(shapes)
  }
  return {set,relax,update,shapes}
}
