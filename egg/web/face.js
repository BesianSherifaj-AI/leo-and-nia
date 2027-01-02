import {Euler,Quaternion,Vector3} from './vendor/three.module.min.js'
import {gazeAngles,gazePoint} from './express.js'
import {createComplexion} from './complexion.js'
import {createTissue} from './facetissue.js'

const rad=Math.PI/180, wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const limit=(x,b)=>Math.max(-b,Math.min(b,x)), unit=x=>Math.max(0,Math.min(1,x||0))
const ease=x=>{x=unit(x);return x*x*(3-2*x)}
const distance=(a,b)=>Math.acos(limit(Math.sin(a.pitch)*Math.sin(b.pitch)+
  Math.cos(a.pitch)*Math.cos(b.pitch)*Math.cos(a.yaw-b.yaw),1))

// Exact critically damped response. Keep the velocity through a change of target.
function follow(angular=true){
  let x,v=0,previous
  return (target,rate,dt)=>{
    // A frozen frame may still receive a new explicit pose. Otherwise keep
    // even a half-completed transition exactly where the clock stopped.
    if(dt===null&&Math.abs(target-previous)<1e-10)return x
    previous=target
    if(x==null||dt==null){v=0;return x=target}
    const d=angular?wrap(x-target):x-target, k=v+rate*d, decay=Math.exp(-rate*dt)
    v=(v-rate*k*dt)*decay
    x=target+(d+k*dt)*decay
    if(Math.abs(x-target)+Math.abs(v)<1e-7){v=0;x=target}
    return x
  }
}

function aimBones(body){
  const {neck_01:neck,head,eye_l,eye_r}=body.bones
  const anglesBySide={}
  if(!neck||!head)return ()=>anglesBySide
  // Remove each bone's bind axes, including the loader's half-turn. The posed
  // spine is already turned by motion, so solve only the remaining rotation.
  const rootInv=body.root.getWorldQuaternion(new Quaternion()).invert()
  const bind=b=>b.getWorldQuaternion(new Quaternion()).premultiply(rootInv).normalize()
  const spineInv=bind(neck.parent).invert(),neckRest=bind(neck),headRest=bind(head)
  const headInv=headRest.clone().invert(), neckInv=neckRest.clone().invert()
  const eyes=[eye_l,eye_r].filter(Boolean).map(b=>{
    const eye={b,rest:bind(b),yaw:follow(),pitch:follow(),position:new Vector3()}
    anglesBySide[b===eye_l?'Left':'Right']=eye
    return eye
  })
  const yaw=follow(),pitch=follow(), angles=new Euler(0,0,0,'YXZ')
  const parent=new Quaternion(),neckQ=new Quaternion(),headQ=new Quaternion(),eyeQ=new Quaternion()
  const direction=new Vector3(),centre=new Vector3(),target=new Vector3(),focus=follow(false)
  let trailing=0,was
  return (p,aim,dt,dx,dy,life)=>{
    const f=p.face||{},j=p.joints||{},goal=gazePoint(p)
    // Engine joints and voluntary head offsets arrive eased from the worker.
    // A new look (and the return from it) needs its own eye and head timing.
    trailing=goal ? .65 : Math.max(0,trailing-(dt||0))
    const base=(p.yaw||0)+(j.torsoYaw||0)*rad,level=(p.pitch||0)+(j.torsoPitch||0)*rad
    // No neck turns this fast. A pose that was dropped between two pictures
    // is let go at the speed of a head.
    const side=(j.headYaw||0)*rad,up=(j.headPitch||0)*rad
    if(was&&dt>0&&Math.hypot(side-was.side,up-was.up)>.05+7*dt)trailing=Math.max(trailing,.5)
    was={side,up}
    const move=trailing?dt:undefined
    const turn=base+limit(yaw(wrap(aim.headYaw-base),16,move),75*rad)
    const nod=level+limit(pitch(aim.headPitch-level,16,move),50*rad)
    // The eyes stay on their point while the head drifts.
    headQ.setFromEuler(angles.set(nod+(life?.nod||0),-turn-(life?.turn||0),-(f.head?.tilt||0)*rad-(life?.tilt||0)))
    neck.parent.getWorldQuaternion(parent)
    neckQ.copy(parent).multiply(spineInv).slerp(headQ,.36)
    neck.quaternion.copy(parent).invert().multiply(neckQ).multiply(neckRest)
    head.quaternion.copy(neckInv).multiply(neckQ.invert()).multiply(headQ).multiply(headRest)
    head.updateWorldMatrix(true,false)
    headQ.invert()
    direction.set(0,0,-1).applyEuler(angles.set(aim.pitch,-aim.yaw,0))
    centre.set(0,0,0)
    for(const eye of eyes)centre.add(eye.position.copy(eye.b.position).applyMatrix4(head.matrixWorld))
    centre.multiplyScalar(1/(eyes.length||1))
    // Keep the line of sight when changing focus. Ease inverse distance so
    // infinity is zero and convergence is slower than a change of direction.
    let depth=Infinity
    if(goal?.x!=null){
      target.copy(goal).sub(centre)
      if(target.dot(direction)>0){
        depth=target.length()
        direction.copy(target).normalize()
      }
    }
    if(f.focus>0)depth=f.focus
    const inverse=focus(1/Math.max(.15,depth),23,dt)
    for(const eye of eyes){
      target.subVectors(centre,eye.position).multiplyScalar(inverse).add(direction)
      const y=eye.yaw(Math.atan2(target.x,-target.z),83,move)
      const a=eye.pitch(Math.atan2(target.y,Math.hypot(target.x,target.z)),83,move)
      target.set(0,0,-1).applyEuler(angles.set(a,-y,0)).applyQuaternion(headQ)
      eye.side=limit(Math.atan2(target.x,-target.z),28*rad)
      eye.up=limit(Math.atan2(target.y,Math.hypot(target.x,target.z)),25*rad)
      eyeQ.setFromEuler(angles.set(limit(eye.up+dy,25*rad),-limit(eye.side+dx,28*rad),0))
      eye.turn=(eye.turn||new Quaternion()).copy(eyeQ)
      eye.b.quaternion.copy(headInv).multiply(eyeQ).multiply(eye.rest)
    }
    return anglesBySide
  }
}

function timing(name){
  let seed=73
  for(const c of name)seed=Math.imul(seed,31)+c.charCodeAt(0)
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}

// Each tiny correction lasts a few frames, followed by slow drift. Both
// eyes make the same movement around the one fixation the resident chose.
function fixation(name){
  const random=timing(name+' eyes'),offset={x:0,y:0}
  let age=0,span=.35,fromX=0,fromY=0,x=0,y=0
  return (dt,active)=>{
    if(!active){
      age=0;span=.35;fromX=fromY=x=y=offset.x=offset.y=0
    }else if(dt>0){
      age+=dt
      if(age>=span){
        age=Math.min(.05,age-span)
        span=.33+.92*random()
        fromX=offset.x;fromY=offset.y
        const a=2*Math.PI*random(),r=(.085+.105*random())*rad
        x=r*Math.cos(a);y=.68*r*Math.sin(a)
      }
      const s=ease(age/.028),drift=1-.28*ease((age-.028)/(span-.028))
      offset.x=fromX+(x*drift-fromX)*s
      offset.y=fromY+(y*drift-fromY)*s
    }
    return offset
  }
}

function eyelids(name,available){
  const random=timing(name),correct=fixation(name)
  const interval=()=>2.4+3.4*random()
  let wait=interval(),age=1,close=.065,open=.14,previous,anchor,talking=false
  const lids=follow(false)
  return (p,aim,dt,speech,steer,v,life)=>{
    const f=p.face||{},left=unit(v.eyeBlinkLeft),right=unit(v.eyeBlinkRight)
    // A wink or a held lid is deliberate. A pair of drooping lids can
    // still blink and come back to the same partial closure.
    const auto=!p.asleep&&f.blink!==false&&f.lids==null&&Math.abs(left-right)<.045&&left<.98
    const change=previous?distance(aim,previous):0
    if(dt>0&&auto){
      age+=dt
      wait-=dt*(speech?1.55:1)
      if(talking&&!speech&&age>1.6&&wait<1.1)wait=Math.min(wait,.08)
      // An engine gaze can span many small snapshots. Measure the excursion
      // since the last fixation, ignoring slow turns and wraparound at ±π.
      if(!previous||change<.4*dt)anchor=aim
      const jump=distance(aim,anchor)>26*rad
      if(jump)anchor=aim
      if(wait<=0||jump&&age>.85){
        age=0;wait=interval();close=.055+.022*random();open=.115+.065*random()
      }
    }else{
      anchor=aim
      if(!auto)age=1
    }
    previous=aim
    talking=speech
    const micro=correct(dt,auto&&!f.steady&&!(dt>0&&change>.8*dt))
    const eyes=steer(p,aim,dt,micro.x,micro.y,life)
    const held=lids(f.lids??0,f.lids?75:44,dt)
    for(const side of ['Left','Right']){
      const eye=eyes[side],followEye=eye&&f.lids==null
      const up=followEye&&Math.abs(eye.up)>1e-6?eye.up/(25*rad):0
      const inward=followEye&&Math.abs(eye.side)>1e-6?eye.side*(side==='Left'?1:-1)/(28*rad):0
      const t=age-(side==='Left' ? .004 : 0)
      const blink=auto?ease(t/close)*(1-ease((t-close-.026)/open)):0
      const track=Math.max(held,v['eyeBlink'+side]||0,unit(-up)*.16)
      const shut=p.asleep?1:track+(1-track)*blink
      v['eyeBlink'+side]=shut
      // The GLBs share a lid and cheek surface. Keep the sum bounded as
      // the chosen contractions recruit a different proportion of each.
      const lift=unit(v['lowerLid'+side]),corner=unit(v['eyeCorner'+side])
      const add=(key,amount)=>{
        const k=key+side
        if(amount>0)v[k]=1-(1-unit(v[k]))*(1-unit(amount))
      }
      const detailed=available?.has('eyeSmile'+side)
      const recruit=detailed ? .53*corner+.13*lift : 0
      add('cheekSquint',(detailed?0:.52*corner)+.10*unit(f.pulse))
      if(recruit){
        // The newer outer-eye contraction also raises the cheek. Reuse
        // that part of the lift and return it to the cheek during a blink.
        const cheek='cheekSquint'+side
        v[cheek]=unit(v[cheek])*(1-recruit)+shut*recruit
        if(shut<1)add('eyeSmile',recruit)
      }
      const room=1-.55*unit((v['cheekSquint'+side]||0)+recruit*(1-shut))
      add('eyeSquint',room*((detailed ? .58 : .72)*lift+(detailed ? .06 : .18)*corner+.07*unit(f.pulse)))
      add('eyeLookUp',.68*unit(up)+.12*lift)
      add('eyeLookDown',.63*unit(-up))
      add('eyeLookIn',.68*unit(inward))
      add('eyeLookOut',.68*unit(-inward)+(detailed?0:.24*corner))
      if(detailed){
        // Sampled vertical travel at the central lid in both portrait rigs
        // (mm). Reserve clearance for the cheek already carried by the lips.
        const pad=2.1*unit(v['mouthSmile'+side])+3.5*unit(v['mouthLaugh'+side])
        const sum=4.95*unit(v['eyeSquint'+side])+3*unit(v['eyeSmile'+side])+
          3.6*unit(v['cheekSquint'+side])+4.8*unit(v['eyeHeavy'+side])
        const limit=Math.max(1.23,6.35-1.73*pad-1.35*unit(v['noseWrinkle'+side]))
        if(sum>limit)for(const k of ['eyeSquint','eyeSmile','cheekSquint','eyeHeavy'])if(v[k+side])v[k+side]*=limit/sum
      }
      delete v['lowerLid'+side];delete v['eyeCorner'+side]
      // human.js multiplies look, squint and wide by (1 - blink) already.
      const wide=unit(v['eyeWide'+side])
      const raise=available?.has('eyeStartle'+side)&&shut<1 ? .24*wide : 0
      add('eyeStartle',raise)
      v['eyeWide'+side]=shut>=1?0:Math.max(wide-raise,unit(up)*.15)
      if(shut>=1&&v['eyeSquint'+side])v['eyeSquint'+side]=0
    }
  }
}

// Newer rigs split some broad pulls into distinct muscle groups. Share
// their load instead of doubling the displacement on the same vertices.
const studioPulls=Object.entries({
  lowerLid:['eyeSquint',.62],eyeCorner:['eyeSquint',.64],eyeSmile:['eyeSquint',.72],
  eyeStartle:['eyeWide',.78],browKnit:['browDown',.66],noseWrinkle:['noseSneer',.66],
  mouthLaugh:['mouthSmile',.82],mouthSorrow:['mouthFrown',.78]
})
function detail(v,f,available,sample){
  if(v.browInnerUpLeft!=null||v.browInnerUpRight!=null){
    const left=Math.max(unit(v.browInnerUpLeft),unit(v.browInnerUp))
    const right=Math.max(unit(v.browInnerUpRight),unit(v.browInnerUp))
    if(available?.has('browInnerUpLeft')&&available.has('browInnerUpRight')){
      v.browInnerUpLeft=left;v.browInnerUpRight=right
      delete v.browInnerUp
    }else{
      v.browInnerUp=(left+right)*.5
      delete v.browInnerUpLeft;delete v.browInnerUpRight
    }
  }
  for(const side of ['Left','Right']){
    const heavy='eyeHeavy'+side,chin='chinRaise'+side,tight='mouthCornerTighten'+side
    // The older rigs only have a full lid closure and a central lip raise.
    if(v[heavy]&&!available?.has(heavy)){
      const blink='eyeBlink'+side
      v[blink]=1-(1-unit(v[blink]))*(1-.56*unit(v[heavy]))
      delete v[heavy]
    }
    if(v[chin]&&!available?.has(chin)){
      v.mouthShrugLower=Math.max(unit(v.mouthShrugLower),.58*unit(v[chin]))
      delete v[chin]
    }
    if(v[tight]&&!available?.has(tight)){
      const dimple='mouthDimple'+side
      v[dimple]=Math.max(unit(v[dimple]),unit(v[tight]))
      delete v[tight]
    }
    const frown='mouthFrown'+side,sorrow='mouthSorrow'+side
    if(v[frown]&&available?.has(sorrow)){
      v[sorrow]=Math.max(unit(v[sorrow]),.76*v[frown])
      v[frown]*=.3
    }
    const down='browDown'+side,knit='browKnit'+side
    if(v[down]&&available?.has(knit)){
      v[knit]=Math.max(unit(v[knit]),.52*v[down])
      v[down]*=.84
    }
    const nose='noseSneer'+side,wrinkle='noseWrinkle'+side
    if(v[nose]&&available?.has(wrinkle)){
      v[wrinkle]=Math.max(unit(v[wrinkle]),.62*v[nose])
      v[nose]*=.43
    }
    const laugh='mouthLaugh'+side,smile='mouthSmile'+side
    if(f?.laugh&&available?.has(laugh)){
      const pull=(.12*unit(f.laugh)+.09*unit(f.pulse))*(1-unit(v.mouthClose))*(1-unit(sample?.viseme_PP))
      v[laugh]=Math.max(unit(v[laugh]),pull)
      if(v[smile])v[smile]*=1-pull
    }
    if(available)for(const [source,[fallback,gain]] of studioPulls){
      const from=source+side,to=fallback+side
      if(v[from]&&!available.has(from)&&available.has(to))v[to]=Math.max(unit(v[to]),gain*unit(v[from]))
    }
  }
}

const opening=/^(jaw(Open|Forward|Left|Right)|tongueOut|noseWrinkle|mouth(Laugh|LowerDown|UpperUp|Stretch|Funnel|Pucker|Shrug)|viseme_(?!PP|sil))/
function articulate(v,sample){
  if(!sample)return
  // The soundtrack is already coarticulated. Only duck the competing
  // voluntary muscles, leaving smile corners and the sampled timing intact.
  const closed=unit(sample.viseme_PP),release=1-ease(closed/.98)
  const tongue=unit((sample.viseme_TH||0)+(sample.viseme_nn||0))
  const speaking=ease(Math.max(tongue,sample.viseme_aa||0,sample.viseme_E||0,
    sample.viseme_ih||0,sample.viseme_oh||0,sample.viseme_ou||0)/.38)
  // Keep some of a chosen jaw opening between vowels. A raised tongue
  // needs a smaller gap, and the seal below always takes precedence.
  if(v.jawOpen)v.jawOpen*=1-speaking*(.57+.26*ease(tongue/.32))
  if(v.mouthClose)v.mouthClose*=1-.92*speaking
  const rounded=unit((sample.viseme_oh||0)+(sample.viseme_ou||0))
  const demand=Math.max(speaking,unit(sample.viseme_FF),unit(sample.viseme_SS),unit(sample.viseme_CH))
  for(const side of ['Left','Right']){
    for(const k of ['mouthPress','mouthLaugh','mouthUpperUp','mouthLowerDown','chinRaise']){
      if(v[k+side])v[k+side]*=1-.91*demand
    }
    if(v['mouthStretch'+side])v['mouthStretch'+side]*=1-rounded
  }
  for(const k of ['mouthPucker','mouthFunnel','tongueOut','mouthRollUpper','mouthRollLower']){
    if(v[k])v[k]*=1-Math.max(demand,closed)
  }
  if(closed)for(const key in v)if(opening.test(key))v[key]*=release
  for(const key in sample){
    if(key!=='jawOpen'&&!key.startsWith('viseme_'))continue
    if(closed>=.98&&opening.test(key))continue
    v[key]=Math.max(v[key]||0,sample[key])
  }
  // Round vowels can be shorter than one video frame. Soften only the
  // excess protrusion at the peak, with no temporal filter or delayed seal.
  if(v.viseme_ou>.54)v.viseme_ou=.54+.48*(v.viseme_ou-.54)
  const vowel=Math.max(unit(v.viseme_E),unit(v.viseme_ih))
  if(vowel&&!tongue&&!closed)v.jawOpen=Math.max(unit(v.jawOpen),.142*vowel)
}

export function createFace(body,{name=''}={}){
  body.head?.setIdentity?.(name)
  const own=body.shapes&&new Set(body.shapes)
  let available=own,eyes
  const has={has:key=>available.has(key)}
  const aim=aimBones(body),steer=(...a)=>eyes=aim(...a)
  const blink=eyelids(name,own&&has),skin=createComplexion(body)
  const tissue=createTissue(body)
  let last={}
  return {update(p,info){
    // The detailed body arrives later than the base rig and brings its own movements.
    const studio=body.studioFace
    available=studio?.names??own
    const v={...(p.face?.pulls??p.face?.v)},dt=info.alive?Math.max(0,info.dt||0):null
    detail(v,p.face,available,info.mouth?.shapes)
    blink(p,gazeAngles(p),dt,!!(info.mouth||p.speaking),steer,v,info.life)
    if(p.face?.pulse)v.jawOpen=1-(1-unit(v.jawOpen))*(1-.23*unit(p.face.pulse))
    articulate(v,info.mouth?.shapes)
    tissue(v,info)
    for(const key in last)if(!(key in v))body.shape(key,0)
    for(const key in v){
      if(available&&!available.has(key)){delete v[key];continue}
      body.shape(key,unit(v[key]))
    }
    if(studio&&eyes)for(const side of ['Left','Right'])if(eyes[side]?.turn)studio.look(side,eyes[side].turn)
    skin.update(p,info,v)
    body.head?.update?.(info)
    last=v
  }}
}
