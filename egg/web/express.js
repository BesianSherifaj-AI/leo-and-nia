import {solidAt} from './grid.js'
import {roomFurniture,trees,boardSpots,treeHidden} from './places.js'
import {stepComplexion} from './complexion.js'
import {createFaceMuscles,faceMuscles,muscleChannels} from './facemuscle.js'
import {h as half} from './item-spec.js'
import {relaxedFingers} from './limits.js'
import {armsSeen} from './bodynow.js'

// The worker and renderer use the same anatomical limits and direction conventions.
const rad=Math.PI/180, clamp=(x,limit)=>Math.max(-limit,Math.min(limit,x))
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const eyeOf=(p,size=p.size||1)=>({x:p.x,y:(p.y??0)+(1.6-(p.crouch??0))*size,z:p.z})
const eyes=(s,n)=>{
  const p=s.people[n],size=s.cast?.[n]?.look?.size||1,at=eyeOf(p,size)
  at.y+=(1-size)*(p.sitProgress||0)*((p.seatContact?.y??.5)-(p.y??0))
  return at
}

// cues.follow owns the named point. Keep the offset separate so following
// someone a second time never adds another mouth-height correction.
export function gazePoint(p){
  const g=p.face?.gaze
  return g?.point??g
}

function trackFeature(s,p){
  const g=p.face?.gaze
  if(!g?.feature||!g.of)return
  const q=s.people[g.who]
  if(!q||q.away){delete g.point;return}
  const at=eyes(s,g.who),size=s.cast?.[g.who]?.look?.size||1
  const {headYaw:y,headPitch:a}=gazeAngles(q,at)
  // Revision 13 eyes sit 116–126 mm forward of the root, teeth ~67 mm
  // below them. Aim just in front of the incisors for the lips.
  const mouth=g.feature==='mouth', roll=(q.face?.head?.tilt||0)*rad
  const down=mouth ? .067*size : 0, reach=(mouth ? .146 : .121)*size
  const side=-down*Math.sin(roll), drop=down*Math.cos(roll)
  const forward=reach*Math.cos(a)+drop*Math.sin(a)
  g.point={x:at.x+forward*Math.sin(y)+side*Math.cos(y),
    y:at.y+reach*Math.sin(a)-drop*Math.cos(a),
    z:at.z-forward*Math.cos(y)+side*Math.sin(y)}
}

function featureTarget(s,n,look,feature){
  if(!look.of||!['eyes','mouth'].includes(feature))return look
  const name=look.of.toLowerCase()
  let who=Object.keys(s.people).find(k=>k!==n&&k.toLowerCase()===name)
  if(/^(you|host|viewer|camera|audience|everyone|chat)$/.test(name))who='You'
  if(!who){
    // Resolve a pronoun only when the original resolver located this person.
    const matches=Object.keys(s.people).filter(k=>k!==n&&!s.people[k].away&&
      Math.hypot(s.people[k].x-look.x,s.people[k].z-look.z)<.001)
    if(matches.length===1)who=matches[0]
  }
  return who?{...look,feature,who}:look
}

export function gazeAngles(p,eye=eyeOf(p)){
  const j=p.joints||{}, head=p.face?.head||{}, goal=gazePoint(p)
  const yaw=(p.yaw||0)+(j.torsoYaw||0)*rad, pitch=(p.pitch||0)+(j.torsoPitch||0)*rad
  let aim=goal
  if(goal?.x!=null){
    const dx=goal.x-eye.x, dy=goal.y-eye.y, dz=goal.z-eye.z, flat=Math.hypot(dx,dz)
    aim=flat||dy?{yaw:flat?Math.atan2(dx,-dz):yaw,pitch:Math.atan2(dy,flat)}:null
  }
  const turn=aim?.yaw!=null?wrap(aim.yaw-yaw)*.68:(j.headYaw||0)*rad
  const nod=aim?.pitch!=null?(aim.pitch-pitch)*.68:(j.headPitch||0)*rad
  const headYaw=wrap(yaw+clamp(turn+(head.turn||0)*rad,75*rad))
  const headPitch=clamp(pitch+clamp(nod+(head.nod||0)*rad,50*rad),1.55)
  const side=aim?wrap(aim.yaw-headYaw):(j.eyeYaw||0)*rad
  const up=aim?aim.pitch-headPitch:(j.eyePitch||0)*rad
  return {yaw:wrap(headYaw+clamp(side,28*rad)),pitch:clamp(headPitch+clamp(up,25*rad),1.55),
    headYaw,headPitch}
}

// Keep bilateral controls on the same individual channels as their one-sided forms.
const paired=[
  ['brows up','brow up','browOuterUp'],['brows down','brow down','browDown'],
  ['inner brows up','inner brow up','browInnerUp'],
  ['eyes wide','eye wide','eyeWide'],['squint','squint','eyeSquint'],
  ['lower lids up','lower lid up','lowerLid'],['eye corners tightened','eye corner tightened','eyeCorner'],
  ['heavy lids','heavy lid','eyeHeavy'],['chin tightened','chin tightened','chinRaise'],
  ['mouth corners tightened','mouth corner tightened','mouthCornerTighten'],
  ['eyes closed','eye closed','eyeBlink'],['cheeks up','cheek up','cheekSquint'],['cheeks sucked','cheek sucked','cheekSquint'],
  ['mouth corners up','mouth corner up','mouthSmile'],['mouth corners down','mouth corner down','mouthFrown'],
  ['lips pressed','lips pressed','mouthPress'],['nose wrinkled','nose wrinkled','noseSneer'],
  ['mouth stretched','mouth stretched','mouthStretch'],['dimples','dimple','mouthDimple'],
  ['upper lip up','upper lip up','mouthUpperUp'],['lower lip down','lower lip down','mouthLowerDown'],
  ['brows knitted','brow knitted','browKnit'],['lower lids lifted','lower lid lifted','eyeSmile'],
  ['upper lids raised','upper lid raised','eyeStartle'],['nose creases','nose crease','noseWrinkle'],
  ['laughing cheeks','laughing cheek','mouthLaugh'],['corners drooped','corner drooped','mouthSorrow']
]
// Accept alternate names without reporting one visible movement twice.
const aliases=[
  ['inner brow lifts','inner brow lift','browInnerUp'],
  ['corners tightened','corner tightened','mouthCornerTighten'],
  ['chin lifts','chin lift','chinRaise']
]
const single={
  'lips pushed out':'mouthPucker','lips rounded':'mouthFunnel',
  'mouth closed':'mouthClose','cheeks puffed':'cheekPuff','tongue out':'tongueOut',
  'jaw open':'jawOpen','jaw left':'jawLeft','jaw right':'jawRight','jaw forward':'jawForward',
  'mouth left':'mouthLeft','mouth right':'mouthRight','upper lip rolled in':'mouthRollUpper',
  'lower lip rolled in':'mouthRollLower','upper lip raised':'mouthShrugUpper','lower lip raised':'mouthShrugLower'
}
const parts=new Map(Object.entries(single).map(([word,key])=>[word,[key]]))
for(const [word,keys] of muscleChannels)parts.set(word,keys)
for(const [both,one,key] of [...paired,...aliases]){
  parts.set(both,[key+'Left',key+'Right'])
  parts.set(one,parts.get(both))
  parts.set('left '+one,[key+'Left'])
  parts.set('right '+one,[key+'Right'])
}

const facePresets={
  smile:{'mouth corners up':.65,'cheeks up':.26},
  frown:{'mouth corners down':.68,'inner brows up':.28,'brows down':.20},
  surprise:{'brows up':.72,'inner brows up':.48,'eyes wide':.68,'jaw open':.52},
  doubt:{'right brow up':.66,'left squint':.34,'left lips pressed':.32,tilt:9},
  wink:{'right eye closed':1,'right mouth corner up':.36},
  pout:{'lips pushed out':.69,'lower lip raised':.52,'mouth corners down':.23}
}
const handShapes={
  fist:[.90,1,1,1,1],point:[.70,0,1,1,1],open:[0,0,0,0,0],
  'thumbs up':[0,1,1,1,1],peace:[.76,0,0,1,1],pinch:[.59,.54,.10,.13,.18],
  'count 1':[.70,0,1,1,1],'count 2':[.76,0,0,1,1],'count 3':[.72,0,0,0,1],
  'count 4':[.65,0,0,0,0],'count 5':[0,0,0,0,0]
}
const shapeAliases={'open hand':'open','thumb up':'thumbs up'}
const palmFor={point:'down','thumbs up':'in',beckon:'up'}
const handSpread={fist:0,point:.10,open:.62,'thumbs up':.55,peace:.68,pinch:.08,'count 1':.10,'count 2':.68,
  'count 3':.53,'count 4':.52,'count 5':.62,beckon:.12}

// UTF-16 intervals match the plain caption offsets published by voice.py.
function wordTimes(voice){
  const text=voice.text||'', events=voice.timeline?.words||[]
  const length=voice.timeline?.seconds??Math.max(0,voice.until-voice.at)
  const spans=[...text.matchAll(/[^\p{White_Space}\u001c-\u001f]+/gu)].filter(m=>/[\p{L}\p{N}]/u.test(m[0]))
  const times=spans.map(m=>events.find(([,at,len])=>at<m.index+m[0].length&&at+len>m.index)?.[0])
  const estimated=new Set()
  // Some voices omit a word event. Interpolate only the gap between known anchors.
  for(let i=0;i<times.length;i++)if(times[i]==null){
    estimated.add(i+1)
    let j=i+1
    while(j<times.length&&times[j]==null)j++
    const before=times[i-1]??0, after=times[j]??length, from=spans[i-1]?.index??0
    times[i]=before+(after-before)*(spans[i].index-from)/Math.max(1,(spans[j]?.index??text.length)-from)
  }
  return {times,estimated}
}

// A later clause can arrive after the caption and its first gestures have begun.
export function retime(s,caption,timeline){
  const row=s.expressions?.[caption.who]?.row
  if(!row||row.key!==caption.key||row.id!==caption.id)return
  const {times,estimated}=wordTimes({text:caption.text,timeline})
  for(const e of row.pending)if(Number.isInteger(e.cue.at)){
    const i=e.cue.at
    e.at=(timeline.next&&estimated.has(i)?timeline.seconds+4:times[i-1])+(e.cue.after||0)
  }
  row.pending.sort((a,b)=>a.at-b.at)
}

const ease=.16, sides=['right','left'], axes=['turn','nod','tilt']
const skin=['blush','pale','sweat','tears','watery','pupil']
const controls=['lids','blink','breath','breathDepth','breathRate','gaze','steady','focus',...skin]
const extraParts=['relax','release lids','release gaze','laugh','lean','bend',...axes,...controls.filter(k=>k!=='gaze')]
const partNames=[...Object.keys(facePresets),...extraParts,...paired.map(([both])=>both),...Object.keys(single),
  ...Object.values(faceMuscles).map(m=>m.plain)]
const knownPart=part=>parts.has(part)||Object.hasOwn(facePresets,part)||extraParts.includes(part)
const missingPart=part=>'no such part: '+part+'; parts are '+partNames.join(', ')+' (left/right variants for paired parts)'
export const expressionChoices='steps do express: moves [{part, amount?}] combine smile, frown, surprise, doubt, wink, pout or raw parts. Face 0–1; head/lean in degrees. '+
  'right/left: fist, point, open, thumbs up, peace, pinch, count 1–5, beckon, release, or {shape, at:[right,up,forward], palm, fingers:[thumb,index,middle,ring,pinky], spread}. '+
  'At is in metres from the chest; omit it to keep the arm free. Curls and spread: 0–1. look: {at:name}, {turn,pitch} in radians, or release. '+
  'seconds defaults to 1.5 (wink 0.4); 0 holds static cues. Wave: body right_arm or left_arm "wave".'
const expressionResults=new WeakMap()
export function expressionResult(p, lines){
  if(lines){if(lines.length)expressionResults.set(p,lines.join('\n'));else expressionResults.delete(p)}
  return expressionResults.get(p)
}

// The schema bounds the number and magnitude of all raw controls.
export function expressionStep(step){
  const moves=[], partsMissing=new Set(), unknown=[], tail=[]
  const seconds=step.seconds??(step.moves?.some(m=>m.part==='wink')?.4:1.5)
  const cue={at:'start',direct:true,seconds,moves}
  for(const move of step.moves||[]){
    const part=move.part.trim().replace(/\s+/g,' ')
    if(!knownPart(part)){partsMissing.add(part||'(empty)');continue}
    const fallback=['blink','breath','steady','lids','laugh'].includes(part)||parts.has(part)||Object.hasOwn(facePresets,part)?1:0
    const limit=axes.includes(part)||part==='lean'||part==='bend'?75:part==='focus'?75:1
    moves.push({part,amount:Math.max(-limit,Math.min(limit,move.amount??fallback))})
  }
  if(partsMissing.size)unknown.push(missingPart([...partsMissing].join(', ')))
  const look=step.look
  if(look==='release'||look?.at?.trim()||look?.turn!=null||look?.pitch!=null)
    cue.look=[look==='release'?look:look.at?.trim()?{at:look.at.trim()}:{turn:look.turn??0,pitch:look.pitch??0}]
  for(const side of sides){
    const value=step[side]
    if(value==null)continue
    const hand=typeof value==='string'?{shape:value}:value
    const given=hand.shape?.trim().toLowerCase(),name=Object.hasOwn(shapeAliases,given)?shapeAliases[given]:given
    if(name==='release'){cue[side]=['release'];continue}
    if(given&&!Object.hasOwn(handShapes,name)&&name!=='beckon'){
      unknown.push('no such hand shape: '+given+'; shapes are '+Object.keys(handShapes).join(', ')+', beckon, release; wave uses body')
      continue
    }
    if(!name&&!hand.at&&!hand.fingers&&hand.spread==null&&hand.palm==null)continue
    const pose={independent:true,at:hand.at,palm:hand.palm??(hand.at&&Object.hasOwn(palmFor,name)?palmFor[name]:undefined),
      fingers:hand.fingers??(name&&Object.hasOwn(handShapes,name)?handShapes[name]:undefined),spread:hand.spread??handSpread[name]}
    cue[side]=[pose]
    if(name==='beckon'&&!hand.fingers){
      const time=Math.max(.65,Math.min(2,seconds||1.5))
      const sign=side==='right'?1:-1
      pose.at??=[.23*sign,.03,.37]
      pose.palm??='up'
      pose.fingers=handShapes.point
      cue[side]=[]
      for(const [fraction,fingers] of [[0,handShapes.point],[.27,[.70,.86,1,1,1]],[.52,handShapes.point],[.77,[.70,.86,1,1,1]]]){
        const after=fraction*time
        tail.push({at:'start',after,seconds:time-after,handCycle:side,[side]:[{...pose,fingers}]})
      }
    }
  }
  const active=moves.length||cue.look?.length||cue.left?.length||cue.right?.length
  if(!active&&!tail.length&&!unknown.length)unknown.push('express needs moves, look, right or left')
  return {express:[...(active?[cue]:[]),...tail],expressionErrors:[...new Set(unknown)]}
}
const destination=(p,key)=>sides.includes(key)?p.gesture:axes.includes(key)?p.face.head:
  controls.includes(key)||key==='laugh'?p.face:p.face.v
const mix=(a,b,t)=>a+(b-a)*t
const maxFaceKeys=32, maxSavedFaces=8, maxPending=128

// Store the resident's voluntary channels, never a line of speech, the
// object they were watching, a reflex or the face they saw on somebody else.
const recordable=new Set([...parts.values()].flat().concat(axes,skin,['lids','laugh','browInnerUp','breathDepth','breathRate']))
function chosen(p,track){
  const values={}
  for(const key of recordable){
    const c=track.channels[key],v=c?c.stack.at(-1).value:destination(p,key)[key]
    if(Number.isFinite(v)&&(v!==0||skin.includes(key)||key==='lids'))values[key]=v
  }
  return values
}

function recordChanges(track,at,values,fade=ease){
  const rec=track.recording
  if(!rec)return
  if(rec.full){rec.overflow=Math.min(9999,(rec.overflow||0)+1);return}
  const t=Math.max(0,Math.round((at-rec.start)*1000)/1000)
  // Two muscles can start together but finish at different speeds. Keep
  // separate keys in authored order with an optional easing time in seconds.
  let frame=rec.keys.at(-1)
  if(frame?.t!==t||(frame.values.ease??ease)!==fade)frame=null
  if(!frame){
    if(rec.keys.length>=maxFaceKeys){rec.full=true;rec.overflow=1;return}
    rec.keys.push(frame={t,values:fade===ease?{}:{ease:fade}})
  }
  Object.assign(frame.values,values)
}

function putFace(m,key,clip){
  const list=m[key]??[]
  if(list.length>=maxSavedFaces)return {error:`Saved face limit reached (${maxSavedFaces}/${maxSavedFaces}).`}
  const version=list.some(f=>f.name===clip.name)
  list.unshift(clip)
  m[key]=list
  return {version}
}

function activeLayers(track){
  const layers=new Set()
  for(const [key,c] of Object.entries(track.channels||{}))if(recordable.has(key))for(const a of c.stack||[])if(a.end!=null)
    layers.add(a.layer==null?'old:'+a.end:'layer:'+a.layer)
  for(const e of [...(track.pending||[]),...(track.row?.pending||[])])if(e.cue.layer!=null)layers.add('layer:'+e.cue.layer)
  return layers
}

function nextLayer(track){
  track.layerId=(track.layerId||0)+1
  return track.layerId
}

function enqueue(track,events,front=false){
  const free=Math.max(0,maxPending-track.pending.length),accepted=events.slice(0,free)
  if(front)track.pending.unshift(...accepted)
  else track.pending.push(...accepted)
  return events.length-accepted.length
}

function queueNote(s,n,missed){
  if(missed&&s.minds?.[n])s.minds[n].faceNote=`Face queue full (${maxPending}/${maxPending}); ${missed} cue(s) skipped.`
}

function rememberFace(s,n,track,cue){
  const m=s.minds?.[n]
  if(!m)return
  if(cue.record){
    if(track.recording){m.faceNote='Already recording a face. End it first.';return}
    track.recording={name:cue.record,start:track.time,keys:[]}
    recordChanges(track,track.time,chosen(s.people[n],track))
    m.faceNote='Recording face “'+cue.record+'”.'
  }
  if(cue.save||cue.end){
    const rec=track.recording?{...track.recording,name:cue.save||track.recording.name}:
      cue.end?null:{name:cue.save,keys:[{t:0,values:chosen(s.people[n],track)}]}
    if(!rec){m.faceNote='No face recording to end.';return}
    if(cue.end){
      // An empty final key preserves the duration of a deliberately held pose.
      const t=Math.round((track.time-rec.start)*1000)/1000
      if(t>rec.keys.at(-1).t){
        if(rec.keys.length>=maxFaceKeys){rec.full=true;rec.durationOmitted=true}
        else rec.keys.push({t,values:{}})
      }
    }
    if(rec.keys.length>maxFaceKeys){m.faceNote=`Over ${maxFaceKeys} changes. The recording was not saved.`;return}
    const result=putFace(m,'faces',{name:rec.name,by:n,keys:rec.keys.sort((a,b)=>a.t-b.t)})
    if(result.error){m.faceNote=result.error;return}
    if(track.recording)delete track.recording
    m.faceNote=(result.version?'Saved a new version of '+rec.name+'; earlier versions kept.':'Saved face '+rec.name+' privately.')+
      (rec.overflow?' First '+maxFaceKeys+' changes kept; '+rec.overflow+' later changes omitted.':rec.durationOmitted?' Final hold duration omitted at the change limit.':'')
  }
  if(cue.share){
    const clip=m.faces?.find(f=>f.name===cue.share)
    if(!clip){m.faceNote='No saved face “'+cue.share+'” of your own.';return}
    // Sharing publishes a copy. Later edits stay private until shared again.
    const result=putFace(m,'sharedFaces',{...clip,keys:clip.keys.map(k=>({t:k.t,values:{...k.values}}))})
    if(result.error){m.faceNote=result.error;return}
    m.faceNote=result.version?'Shared new version of '+cue.share+'; earlier versions kept.':'Shared face '+cue.share+'.'
  }
}

function sharedWith(s,n){
  const seen=new Set(),faces=[]
  for(const [by,m] of Object.entries(s.minds||{}))if(by!==n)for(const face of m.sharedFaces||[]){
    const key=by+'\0'+face.name
    if(seen.has(key))continue
    seen.add(key);faces.push(face)
  }
  return faces
}

function recall(s,n,track,cue,turn){
  const m=s.minds?.[n]
  if(!m)return
  const by=cue.by?.toLowerCase(), matches=f=>f.name===cue.use&&(!by||f.by.toLowerCase()===by)
  const own=m.faces?.find(matches)
  const list=own?[own]:sharedWith(s,n).filter(matches)
  if(list.length!==1){
    m.faceNote=list.length?'More than one “'+cue.use+'”. Specify the author.':'No available face “'+cue.use+'”.'
    return
  }
  const clip=list[0],frames=clip.keys,span=frames.at(-1).t
  const length=span+(Object.keys(frames.at(-1).values).length?ease:0)
  const seconds=cue.natural?Math.max(cue.seconds,length):cue.seconds
  const speed=seconds&&span&&!cue.natural?seconds/length:1
  if(seconds&&activeLayers(track).size>=3){
    m.faceNote='Three quick face layers are already active; the saved face was not played.'
    return
  }
  const layer=seconds?nextLayer(track):null
  const strength=cue.strength??1
  const events=frames.flatMap(({t,values},i)=>{
    const targets={}
    for(const [key,v] of Object.entries(values)){
      if(recordable.has(key)&&(v===null||Number.isFinite(v)))targets[key]=v==null?null:v*strength
    }
    if(i&&!Object.keys(targets).length)return []
    const fade=cue.ease??(values.ease>0?values.ease*speed:undefined)
    return {turn,at:track.time+t*speed,cue:{moves:[],targets,replace:i===0,ease:fade,...(layer?{layer}:{}),
      seconds:seconds?Math.max(.001,seconds-t*speed):0}}
  })
  const missed=enqueue(track,events,true)
  track.pending.sort((a,b)=>a.at-b.at||a.turn-b.turn)
  m.faceNote=missed?`Used ${clip.name}; ${missed} later frame(s) skipped because the face queue is full.`:
    'Used \u201c'+clip.name+'\u201d by '+clip.by+'.'
}

export function faceMemory(s,n){
  const m=s.minds?.[n]
  if(!m)return ''
  const own=[...new Set(m.faces?.map(f=>f.name))].slice(0,maxSavedFaces), shared=sharedWith(s,n).slice(0,12).map(f=>f.name+' from '+f.by)
  return [m.faceNote,own?.length?'Own faces: '+own.join(', '):'',shared.length?'Shared faces: '+shared.join(', '):'']
    .filter(Boolean).join(' ')
}

function render(p,key,c,now){
  const target=destination(p,key), value=c.stack.at(-1).value
  const f=Math.max(0,Math.min(1,(now-c.at)/c.duration)), t=f*f*(3-2*f)
  if(f===1||controls.includes(key))target[key]=value
  else if(sides.includes(key)){
    // The engine owns reach and contact. Snapshots cannot interpolate finger arrays.
    const hand=value||c.from
    target[key]=hand?.independent?value:hand?{...hand,spread:mix(c.from?.spread??0,value?.spread??0,t),
      fingers:hand.fingers?.map((_,i)=>mix(c.from?.fingers?.[i]??0,value?.fingers?.[i]??0,t))}:null
  }else target[key]=mix(c.from,value,t)
}

function advance(p,track,now){
  for(const [key,c] of Object.entries(track.channels)){
    // Cross boundaries in order even when a single slow frame spans several releases.
    while(c.stack.at(-1).end!=null&&c.stack.at(-1).end<=now){
      const end=c.stack.at(-1).end
      render(p,key,c,end)
      c.stack=c.stack.filter(a=>a.end==null||a.end>end)
      c.from=destination(p,key)[key]; c.at=end; c.duration=c.release||ease
      if(track.recording&&recordable.has(key))recordChanges(track,end,{[key]:c.stack.at(-1).value},c.duration)
    }
    render(p,key,c,now)
    if(c.stack.length===1&&now>=c.at+c.duration)delete track.channels[key]
  }
  track.time=now
}

function apply(s,n,p,track,{cue,turn}){
  if(cue.use)recall(s,n,track,cue,turn)
  const moves=(cue.moves||[]).flatMap(move=>Object.hasOwn(facePresets,move.part)?
    Object.entries(facePresets[move.part]).map(([part,gain])=>({part,amount:gain*Math.max(0,Math.min(1,move.amount??1))})):move)
  const at=track.time, relax=moves.some(m=>m.part==='relax')
  const seconds=relax?0:cue.seconds, fade=cue.ease>0?cue.ease:ease
  const changes=new Map()
  function set(key,value){
    changes.set(key,value)
  }
  if(relax){
    // Drop old holds, including unfinished beats, but keep choices after this
    // release in the same utterance. Ease the muscles and hands back to rest.
    track.channels={}
    track.pending=track.pending.filter(e=>e.turn>=turn)
    if(track.row?.turn<turn)track.row=null
    for(const key of ['lids','gaze',...sides])set(key,null)
    set('blink',true);set('breath',true)
    if(p.lean){p.lean.wait=0;p.lean.left=0}
  }
  if(relax||cue.replace){
    for(const key of Object.keys(p.face.v))set(key,0)
    for(const key of axes)set(key,0)
    if(p.face.laugh||track.channels.laugh)set('laugh',0)
    for(const key of ['lids',...skin,'breathDepth','breathRate'])if(p.face[key]!=null)set(key,null)
    if(relax){set('steady',false);set('focus',null)}
  }
  if(cue.targets)for(const [key,value] of Object.entries(cue.targets))if(recordable.has(key))set(key,value)
  // Activate the torso on the same word boundary as the face and hands.
  if(cue.lean)p.lean={...cue.lean,left:cue.seconds||null,wait:0}
  for(const {part,amount} of moves){
    if(parts.has(part))for(const key of parts.get(part))set(key,amount)
    else if(part==='release lids')set('lids',null)
    else if(part==='release gaze')set('gaze',null)
    else if(part==='blink'||part==='breath'||part==='steady')set(part,!!amount)
    else if(part==='focus'||skin.includes(part)||part==='breathDepth'||part==='breathRate')set(part,amount<0?null:amount)
    else if(part==='lids'||part==='laugh'||axes.includes(part))set(part,amount)
    else if(!knownPart(part))expressionResult(p,[missingPart(part)])
  }
  for(const slot of ['look',...sides])if(cue[slot]?.length){
    const value=cue[slot][0]
    if(slot!=='look'&&track.pending.length)
      track.pending=track.pending.filter(e=>e.turn>=turn||e.cue.handCycle!==slot)
    set(slot==='look'?'gaze':slot,value==='release'?null:slot==='look'?featureTarget(s,n,value,cue.feature):
      value.independent&&cue.owner?{...value,owner:true,started:s.time}:value)
  }
  const faceKeys=[...changes.keys()].filter(key=>recordable.has(key))
  let refused=false,layer=cue.layer
  if(seconds>0&&faceKeys.length&&!layer){
    if(activeLayers(track).size>=3){
      for(const key of faceKeys)changes.delete(key)
      refused=true
    }else layer=nextLayer(track)
  }
  for(const [key,value] of changes){
    if(skin.includes(key))p.face.skinEase=cue.ease||0
    const target=destination(p,key),from=target[key]===undefined?(controls.includes(key)||sides.includes(key)?null:0):target[key]
    const time=cue.direct&&value===null&&['gaze','lids',...sides].includes(key)?0:seconds
    const stack=time?(track.channels[key]?.stack||[{value:from}]):[]
    stack.push(time?{value,end:at+time,...(recordable.has(key)&&layer?{layer}:{})}:{value})
    const duration=time?Math.min(fade,time*(cue.ease ? .95 : .5)):fade
    const c=track.channels[key]={at,from,duration,release:fade,stack}
    render(p,key,c,at)
    if(track.recording&&recordable.has(key))recordChanges(track,at,{[key]:value},duration)
  }
  if(cue.record||cue.save||cue.end||cue.share)rememberFace(s,n,track,cue)
  if(refused){
    const result='Three quick face layers are already active; this face movement was not added.'
    if(s.minds?.[n])s.minds[n].faceNote=result
    expressionResult(p,[expressionResult(p),result].filter(Boolean))
  }
}

// A word that has already sounded can have a beat after the end of the clip.
// Discard unreached words when their caption is replaced or interrupted.
function endVoice(track){
  const row=track.row
  if(!row)return 0
  let missed=0
  for(const e of row.pending)if(e.at-(e.cue.after||0)<=row.elapsed+1e-9){
    if(track.pending.length>=maxPending)missed++
    else track.pending.push({...e,at:track.time+e.at-row.elapsed})
  }
  track.row=null
  return missed
}

function playUntil(s,n,p,track,now){
  track.pending.sort((a,b)=>a.at-b.at||a.turn-b.turn)
  while(track.pending.length&&track.pending[0].at<=now+1e-9){
    const e=track.pending.shift()
    advance(p,track,Math.max(track.time,Math.min(now,e.at)))
    apply(s,n,p,track,e)
  }
  advance(p,track,now)
}

// Start once on activation, after queue retiming. Never use p.speaking as a clock.
export function start(s,n,cues,voice=null){
  const p=s.people[n]
  if(!p||!cues?.length)return
  if(cues[0]==='release')cues=[{at:'start',moves:[{part:'relax'}]}]
  // A previously saved face may have only some of the controls.
  p.face={ease,gaze:null,lids:null,blink:true,breath:true,...p.face,v:p.face?.v||{},
    head:{turn:0,nod:0,tilt:0,...p.face?.head}}
  p.gesture={right:null,left:null,ease,...p.gesture}
  const tracks=s.expressions??={}
  const track=tracks[n]??={time:0,channels:{}}
  track.channels??={}
  track.pending??=[]
  const turn=track.turn=(track.turn||0)+1
  const {times,estimated}=voice?wordTimes(voice):{times:[],estimated:new Set()}, elapsed=voice?.elapsed??0
  let pending=cues.map(cue=>({cue,turn,at:(!voice||cue.at==='start'?0:
    voice.timeline?.next&&estimated.has(cue.at)?voice.timeline.seconds+4:times[cue.at-1])+(cue.after||0)}))
    .filter(row=>Number.isFinite(row.at)).sort((a,b)=>a.at-b.at)
  let missed=Math.max(0,pending.length-maxPending)
  if(missed)pending=pending.slice(0,maxPending)
  if(voice){
    missed+=endVoice(track)
    const due=[]
    while(pending.length&&pending[0].at<=elapsed)due.push({...pending.shift(),at:track.time})
    missed+=enqueue(track,due)
    if(pending.length)track.row={id:voice.id,key:voice.key,bound:!!s.caption,turn,elapsed,pending}
  }else missed+=enqueue(track,pending.map(e=>({...e,at:track.time+e.at})))
  playUntil(s,n,p,track,track.time)
  queueNote(s,n,missed)
  trackFeature(s,p)
  return {estimatedWords:[...estimated].filter(i=>cues.some(c=>c.at===i))}
}

export function stopExpression(s,n){
  const p=s.people[n]
  if(!p?.face&&!s.expressions?.[n])return
  const track=s.expressions?.[n]
  if(track)track.row=null
  start(s,n,['release'])
}

// A chosen laugh exhales in short groups. Move the thorax through the same
// joint used by the engine, before arm solving, so a grip stays in the hand.
function exhale(p,track){
  const f=p.face,j=p.joints??={},last=track.chest
  if(last&&j.torsoPitch===last.written){
    if(last.base==null)delete j.torsoPitch
    else j.torsoPitch=last.base
  }
  delete track.chest
  if(!f.laugh||f.breath===false||p.asleep){
    delete track.exhale
    if(f.pulse)f.pulse=0
    return
  }
  track.exhale??=track.time
  const t=(track.time-track.exhale)%1.58
  const phase=2*Math.PI*(4.9*t-.36*t*t)
  const group=Math.max(0,Math.min(1,(1.28-t)*3.4))
  const pulse=group*f.laugh*(.5-.5*Math.cos(phase))**2
  f.pulse=pulse
  if(p.lean||p.action?.op==='pose'||!pulse)return
  const base=j.torsoPitch,written=Math.max(-45,(base||0)-2.15*pulse)
  track.chest={base,written}
  j.torsoPitch=written
}

// The worker solves contractions once, so all viewers and the other residents
// see the same movement. Keep the voluntary targets separate for recordings.
const motors=new WeakMap()
function contract(p,n,dt){
  const f=p.face
  if(!f?.v)return
  let motor=motors.get(p)
  if(!motor){
    if(!Object.keys(f.v).length)return
    motors.set(p,motor=createFaceMuscles(n))
    // On a saved hold the targets are already engaged. Do not replay the
    // onset just because the new worker has no spring velocities yet.
    if(f.pulls)motor.update(.65,f.v)
  }
  f.pulls={...motor.update(dt,f.v)}
}

// A hand pose from an older save has no end and no track that could give it one.
// Arms do not stay up through a restart, so let such a hand come down.
export function restHands(s){
  for(const [n,p] of Object.entries(s.people||{})){
    if(!p?.gesture)continue
    for(const side of ['left','right'])if(p.gesture[side]&&!s.expressions?.[n]?.channels?.[side])p.gesture[side]=null
  }
}

export function step(s,dt){
  if(!(dt>0&&Number.isFinite(dt)))return
  for(const [n,track] of Object.entries(s.expressions||{})){
    const p=s.people[n]
    if(!p?.face||!p.gesture){delete s.expressions[n];continue}
    track.pending??=[]
    track.channels??={}
    const now=track.time+dt, row=track.row
    if(row){
      const caption=s.caption?.other?.who===n?s.caption.other:s.caption
      if(row.bound&&!caption||caption&&((row.id!=null&&caption.id!==row.id)||
          (row.key&&caption.key&&caption.key!==row.key)||(caption.who&&caption.who!==n)))queueNote(s,n,endVoice(track))
      else{
        const elapsed=caption?.elapsed??row.elapsed+dt
        while(row.pending.length&&row.pending[0].at<=elapsed+1e-9){
          const e=row.pending.shift()
          queueNote(s,n,enqueue(track,[{...e,at:now-(elapsed-e.at)}]))
        }
        row.elapsed=elapsed
        if(!row.pending.length)track.row=null
      }
    }
    playUntil(s,n,p,track,now)
    if(p.face.laugh||track.chest||track.exhale!=null)exhale(p,track)
    if(!track.row&&!track.pending.length&&!track.recording&&!p.face.laugh&&!Object.keys(track.channels).length)delete s.expressions[n]
  }
  for(const [n,p] of Object.entries(s.people)){
    if(p.face?.gaze?.feature)trackFeature(s,p)
    contract(p,n,dt)
    stepComplexion(s,p,dt)
  }
}

const measured=p=>p.face?.pulls??p.face?.v
const lids=(p,side)=>p.asleep?1:Math.max(p.face?.lids??0,measured(p)?.['eyeBlink'+side]??0)
const closed=p=>Math.min(lids(p,'Left'),lids(p,'Right'))>=.92
const xyz=q=>q&&[q.x,q.y,q.z].every(Number.isFinite)
const fixed=q=>[q.x,q.y,q.z].map(x=>x.toFixed(2)).join(', ')

function movements(p,threshold,limit=Infinity){
  const v=measured(p)||{}, out=[]
  const add=(name,amount)=>{
    if(amount>=threshold)out.push({name,amount})
  }
  for(const [both,one,key] of observed){
    const amount=side=>key==='eyeBlink'?lids(p,side):v[key+side]||0
    const a=amount('Left'), b=amount('Right')
    if(closed(p)&&['eyeWide','eyeSquint'].includes(key))continue
    if(Math.abs(a-b)<.12&&Math.min(a,b)>=threshold)add(both,(a+b)/2)
    else{add('left '+one,a);add('right '+one,b)}
  }
  for(const [name,key] of Object.entries(single))add(name,v[key])
  if(v.browInnerUp)add('inner brows up',v.browInnerUp) // Bilateral values in earlier saves.
  const surface=p.face?.skin
  if(surface){
    add('cheeks flushed',surface.blush)
    add('skin pale',surface.pale)
    add('sweat visible',surface.sweat)
    add('eyes wet',surface.watery)
    add('tears visible',surface.tears)
  }
  if(p.face?.pulse)add('shoulders moving with breath',p.face.pulse)
  if(out.length>limit)out.sort((a,b)=>b.amount-a.amount)
  return out.slice(0,limit).map(({name,amount})=>name+(amount>=.72?' strongly':amount<.35?' slightly':''))
}
const observed=paired.concat([
  ['nostrils flared','nostril flared','nostril'],['jaw clenched','jaw clenched','jawClench'],
  ['temples bunched','temple bunched','temple'],['neck taut','neck taut','neckTension'],
  ['throat lifted','throat lifted','throat']
])

const handOps=new Set(['take','give','accept','place','throw','push','drop','draw','erase','spray','wipe','stow','retrieve','build'])
const digits=['thumb','index','middle','ring','pinky']
export function expressionState(p){
  if(!p)return ''
  const v=measured(p)||{}
  const smile=Math.min(v.mouthSmileLeft||0,v.mouthSmileRight||0)
  const face=smile>=.12?(smile<.35?'slight smile':'smile'):
    movements(p,.12,2).join(', ')||'at rest'
  const hands=sides.map(side=>{
    const motor=p.motor?.[side],held=side==='right'?p.held:p.heldLeft||(p.brace==='left'&&p.held)
    const curls=digits.map((digit,i)=>motor?.fingers?.[digit]??motor?.fingers?.[i]??motor?.curl?.[digit])
    let state='unmeasured'
    if(held)state='holding '+held
    else if(motor?.pads||motor?.nib)state='in contact motion'
    else if(motor?.hover)state='hovering'
    else if(curls.every(Number.isFinite)){
      const close=target=>target.every((curl,i)=>Math.abs(curl-curls[i])<=.085)
      const match=Object.entries(handShapes).find(([,target])=>close(target))
      const restScale=Math.min(1,curls[0]/relaxedFingers[0])
      const rest=relaxedFingers.every((curl,i)=>Math.abs(curl*restScale-curls[i])<=.065)
      state=match?.[0]||(rest?'relaxed':'curls '+curls.map(x=>x.toFixed(1)).join('/'))
      if(motor?.blocked)state+=', arm blocked'
    }
    return side+' hand: '+state
  })
  return 'your face: '+face+'; '+hands.join('; ')
}
export function selfText(s,n,includeMemory=true){
  const p=s.people[n]
  if(!p)return ''
  const out=movements(p,.03)
  if(p.face?.blink===false)out.push('automatic blinking off')
  if(p.face?.breath===false)out.push('holding breath')
  if(p.face?.steady)out.push('gaze held steady')
  if(p.face?.focus>0)out.push('focus '+p.face.focus+' m')
  if(p.face?.gaze&&!closed(p)){
    const {yaw,pitch}=gazeAngles(p,eyes(s,n))
    out.push('looking at yaw '+yaw.toFixed(2)+', pitch '+pitch.toFixed(2)+' radians')
  }
  for(const key of axes){
    const degrees=Math.round(p.face?.head?.[key]||0)
    if(degrees)out.push('head '+key+' '+degrees+'°')
  }
  for(const side of sides)if(p.gesture?.[side]){
    const right=side==='right', held=right?p.held:p.heldLeft||(p.brace==='left'&&p.held), actual=right?p.hand:p.left, a=p.action
    const motor=p.motor?.[side],busy=motor?.busy||handOps.has(a?.op)&&(a.hand||'right')===side
    const why=held?'holding '+held:busy?a?'working on '+a.op:'already in use':motor?.blocked?'touching '+motor.blocked:''
    out.push(side+' hand'+(why?' gesture blocked, '+why:'')+
      (xyz(actual)?' at world ('+fixed(actual)+') m':why?'':' gesture requested'))
  }
  // Older callers supply a single private observation field. A split prompt
  // can request only the visible posture and fetch faceMemory separately.
  const memory=includeMemory&&faceMemory(s,n)
  return [memory&&'Your face library (private). '+memory,out.join(', ')].filter(Boolean).join(' ')
}

function clearRay(s,viewer,other,a,b,d){
  // A torso hit in m.seen is insufficient. Trace the actual eye-to-face segment
  // through the worker's current collision world, including the viewer's hands.
  if(!s.grid?.cells||!Array.isArray(s.world)||!s.items)return false
  const dx=b.x-a.x, dy=b.y-a.y, dz=b.z-a.z
  function hit(q,r){
    if(!xyz(q))return false
    const f=((q.x-a.x)*dx+(q.y-a.y)*dy+(q.z-a.z)*dz)/(d*d)
    return f>0&&f<1&&Math.hypot(a.x+dx*f-q.x,a.y+dy*f-q.y,a.z+dz*f-q.z)<r
  }
  for(const [name,p] of Object.entries(s.people))if(!p.away){
    if(hit(p.hand,.075)||hit(p.left,.075))return false
    if(name!==viewer&&name!==other){
      const top=eyes(s,name).y
      for(let y=top;y>=p.y;y-=.27)if(hit({x:p.x,y,z:p.z},.19))return false
    }
  }
  for(const [id,q] of Object.entries(s.items))if(!q.hidden&&hit(q,half[id]??.12))return false
  if(!s.practiceRoom){
    for(const t of s.things||[])if(t.big&&hit(t,t.big*.55))return false
    for(let i=0;i<trees.length;i++){
      const t=trees[i]
      if(!treeHidden(s,i)&&hit({x:t.x,y:(a.y+b.y)/2,z:t.z},.22))return false
    }
  }
  const steps=Math.ceil(d/.025),fixtures=roomFurniture(s)
  for(let i=1;i<steps;i++){
    const f=i/steps,x=a.x+dx*f,y=a.y+dy*f,z=a.z+dz*f
    if(solidAt(s,x,y,z))return false
    if(s.practiceRoom)continue
    for(const q of fixtures)if(y<q.top&&Math.abs(x-q.x)<q.rx&&Math.abs(z-q.z)<q.rz)return false
    if(y>.68&&y<2.82)for(const q of boardSpots){
      const c=Math.cos(q.yaw),u=Math.sin(q.yaw)
      if(Math.abs((x-q.x)*c+(z-q.z)*u)<2.16&&Math.abs(-(x-q.x)*u+(z-q.z)*c+.335)<.185)return false
    }
  }
  return true
}

// The arms of a body in view, as they are. Why they are there is not to be seen.
export function seenArms(q){
  const text=armsSeen(q)
  return text&&', '+text
}

export function seenText(s,viewer,other){
  const p=s.people[viewer], q=s.people[other], mind=s.minds?.[viewer]
  if(!p||!q||p===q||p.away||q.away||!mind||mind.vision===false||closed(p))return ''
  const a=eyes(s,viewer), b=eyes(s,other)
  if(!xyz(a)||!xyz(b)||!Number.isFinite(p.yaw)||!Number.isFinite(q.yaw))return ''
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,d=Math.hypot(dx,dy,dz)
  if(d<.08||d>8)return ''
  const {yaw,pitch}=gazeAngles(p,a), target=gazeAngles(q,b)
  const ahead=dx*Math.sin(yaw)-dz*Math.cos(yaw),right=dx*Math.cos(yaw)+dz*Math.sin(yaw)
  const depth=ahead*Math.cos(pitch)+dy*Math.sin(pitch),up=dy*Math.cos(pitch)-ahead*Math.sin(pitch)
  if(depth<.08||Math.abs(right)>depth*.98||Math.abs(up)>depth*.7)return ''
  const facing=(y,t)=>((dz*Math.cos(y)-dx*Math.sin(y))*Math.cos(t)-dy*Math.sin(t))/d
  const front=facing(target.headYaw,target.headPitch)
  if(front<.5)return ''
  // Night still has ambient fill in decor.js. Fine movement fades before gross movement.
  const h=s.practiceRoom?12:s.sky?.light??s.sky?.hour
  if(!Number.isFinite(h))return ''
  const light=Math.max(.4,Math.min(1,(h-4)/4,(22-h)/4))
  const clarity=light*Math.sqrt(front*depth/d)
  if(d>8*clarity||!clearRay(s,viewer,other,a,b,d))return ''
  // Keep the largest visible changes, including both mouth and eye motion.
  const out=movements(q,.06+.06*d/clarity+.24*(1-clarity),5)
  const alignment=facing(target.yaw,target.pitch)
  const miss=d*Math.sqrt(Math.max(0,1-alignment*alignment))
  if(!closed(q)&&alignment>0&&miss<=.13&&d<4*clarity)out.push('looking at you')
  return out.join(', ')
}
