const studioModels = {
  "leo": {
    "body": "Leo",
    "sha256": "d12c658ad8a9df0e1c6814cc903bf00feb9043aef62a61a3fbc666fee6d2741c",
    "parts": {
      "Studio outfit": {
        "vertices": 16112,
        "triangles": 30736
      },
      "Face and hands": {
        "vertices": 572860,
        "triangles": 1144924
      },
      "Features": {
        "vertices": 61322,
        "triangles": 121498
      },
      "Hair": {
        "vertices": 67020,
        "triangles": 115200
      }
    },
    "bytes": 50489468,
    "version": "v4"
  },
  "nia": {
    "body": "Nia",
    "sha256": "99d834f62b39f504de8aa42904c3f8b83ca6f69e57c5094932efa9ca8df7af65",
    "parts": {
      "Studio outfit": {
        "vertices": 16112,
        "triangles": 30736
      },
      "Face and hands": {
        "vertices": 800707,
        "triangles": 1600623
      },
      "Features": {
        "vertices": 70281,
        "triangles": 138256
      },
      "Hair": {
        "vertices": 76545,
        "triangles": 131832
      }
    },
    "bytes": 68911276,
    "version": "v4"
  }
}
// The realistic bodies inside a scene. The simple figures of scene.js stay underneath: they carry the
// name, the eyes, the shadow spot and the mouse, and they show up again when real bodies are off or not loaded.
import {loadHuman} from './human.js'
import {createMotion} from './motion.js'
import {createSoft} from './soft.js'
import {createFace} from './face.js'
import {itemWidth,itemDepth} from './item-spec.js'
import {looks,bodyOf,usesIntegratedRig,residentLook} from './cast.js'
import {unsupportedLook,statureOf,statureRange} from './integrated-rig.js'

export {bodyOf,residentLook}
export const lifelike=s=>!s.practiceRoom&&(s.show?.bodies??s.settings?.bodies??'real')!=='simple'
// The approved integrated rigs have fixed facial geometry. The detailed Studio body moves its face.
const moving=new Map()
export const fixedFace=(s,name)=>!moving.get(name)?.studioFace&&lifelike(s)&&usesIntegratedRig(name,s.cast?.[name]?.look||looks[name]||looks.You)
// Everything a hand, foot or knee reaches is a point in the world. A smaller or taller person reaches it
// exactly while touching something, and otherwise moves like their own size.
export function bodyPose(p,k){
  if(k===1)return p
  // The floor, seat and any working grip stay at their actual world coordinates.
  const seat=(p.sitProgress||0)*((p.seatContact?.y??.5)-p.y),rise=seat*(1-k)
  const to=(v,side)=>{
    const motor=p.motor?.[side]
    if(!v||(side==='right'?p.held||p.lower:p.heldLeft||p.brace))return v
    // A resting palm keeps its size through the transfer onto the thigh.
    const supported=p.sitProgress&&motor?.support
    if(motor?.busy&&!supported)return v
    const free=supported?1-p.sitProgress:1
    if(!free)return v
    const size=1+(k-1)*free
    return {...v,x:p.x+(v.x-p.x)*size,y:p.y+(v.y-p.y)*size+rise*free,z:p.z+(v.z-p.z)*size}
  }
  return {...p,size:k,crouch:(p.crouch||0)-rise/k,hand:to(p.hand,'right'),left:to(p.left,'left'),
    elbows:p.elbows&&{left:to(p.elbows.left,'left'),right:to(p.elbows.right,'right')}}
}
export function residentSize(who,look,size=1){
  const height=who==='leo'?1.80:1.68
  const metres=Number(look.height)||height*size
  return Math.min(statureRange[1],Math.max(statureRange[0],metres))/height
}
const looseCurl=Object.freeze({thumb:.068,index:.057,middle:.1,ring:.153,pinky:.199})
export function looseHands(p){
  // Keep a pose hint below every intentional input, including individual fingers.
  let motor=p.motor
  for(const side of ['left','right']){
    const m=motor?.[side]
    const curl=m?.curl
    // The motor also reports its neutral spread as a proportional five-finger
    // curl. Only this idle pattern can yield to the fitted hand.
    const free=curl&&curl.middle>0&&m.busy===false&&!m.load&&!m.effort&&
      Math.abs(curl.middle*.76-curl.index)<.001&&Math.abs(curl.middle*1.48-curl.pinky)<.001
    if(m?.busy||curl&&!free||m?.fingers||m?.contact||m?.keyed||m?.support||p.held||p.heldLeft||
       p.motor?.instrument||p.gesture?.[side]||p.goals?.[side]||p.brace||p.joints&&
       Object.keys(p.joints).some(k=>k.startsWith(side)))continue
    if(motor===p.motor)motor={...motor}
    motor[side]={...m,curl:looseCurl,spread:m?.spread??.115}
  }
  return motor===p.motor?p:{...p,motor}
}
// How far each drawn hand follows its solved place: fully while it holds, touches or points,
// not at all in a loose hang. Ease between the two in a quarter of a second.
export function handReach(last,p,dt){
  const next={}
  for(const side of ['left','right']){
    const m=p.motor?.[side]
    const on=!!(m?.busy||m?.keyed||m?.pads||m?.nib||p.gesture?.[side]||p.goals?.[side]||p.brace===side||
      (side==='right'?p.held||p.lower||p.offer:p.heldLeft))
    const was=last?.[side]??+on
    next[side]=on?Math.min(1,was+dt*4):Math.max(0,was-dt*4)
  }
  return next
}
// A wrapped grip closes around the thing in front of the palm, not inside the hand.
// An upturned palm already lifts its thing with gripHeight. A tool at the board, and anything held
// between two hands or by two people, already lies where its contact was solved.
export function palmOffset(p,side,id,item){
  const motor=p?.motor?.[side],n=motor?.normal
  if(!n||motor.nib||motor.pressing||p.brace||p.sharedGrip?.id===id||p.lower?.bend!=null||
    ['draw','erase','wipe'].includes(p.action?.op))return null
  // The palm point lies in the bones. The skin is about 15 mm in front of it.
  const size=/^pen/.test(id)?.007:Math.min(itemWidth(id,item)??.01,itemDepth(id,item)??.01,.06)
  const reach=.015+Math.max(0,size-(motor.gripHeight||0))
  return {x:n.x*reach,y:n.y*reach,z:n.z*reach}
}
// The engine moves a thing by its hand point. Ease what the drawn palm adds when a grip starts,
// ends or changes, so nothing jumps sideways in one frame. The state lives with the drawn thing.
export function easePalm(state,key,target,dt){
  const o=state||{key,u:1,from:{x:0,y:0,z:0},x:0,y:0,z:0}
  if(o.key!==key){o.key=key;o.u=0;for(const c of ['x','y','z'])o.from[c]=o[c]}
  else if(!key&&o.u===1)return o
  o.u=Math.min(1,o.u+dt*5)
  const u=o.u*o.u*(3-2*o.u)
  for(const c of ['x','y','z'])o[c]=o.from[c]*(1-u)+(target?.[c]||0)*u
  return o
}
// Leo and Nia are shown by their approved file or not at all. Ask canShow before a look is stored:
// it changes nothing and names every piece the approved file cannot show.
const approved=(name,look)=>(name==='Leo'||name==='Nia')&&bodyOf(name,look||{})===name.toLowerCase()
export function canShow(name,look={}){
  if(name!=='Leo'&&name!=='Nia')return {integrated:false,ok:true,unsupported:[]}
  const unsupported=unsupportedLook(look,looks[name],statureOf(name))
  if(!approved(name,look))unsupported.unshift('body '+look.body)
  return {integrated:true,ok:!unsupported.length,unsupported}
}
export const bodyDetail=(range,many,stepBody)=>stepBody?'near':many>8||range>8?'far':many>4||range>3.6?'mid':'near'
export function createBodies(scene,{quality='high',prepare,parallelWear=false,studioHeaders,loadLimit=45000,onLoad}={}){
  const all=new Map()
  function drop(name){
    const o=all.get(name);if(!o)return
    if(o.real)dress(o,o.on,false,approved(name,o.look))
    o.detail?.abort()
    o.clearNotice?.()
    if(moving.get(name)===o.body)moving.delete(name)
    o.gone=true;o.body?.dispose();all.delete(name)
  }
  // What became of the last request for Leo or Nia. wear() resolves with it and never rejects.
  function report(name){
    const o=all.get(name)
    if(!o||!approved(name,o.look))return null
    const unsupported=o.body?.wear?.unsupported||canShow(name,o.look).unsupported
    return {name,loaded:!!o.body,ok:!!o.body&&!o.failure&&!unsupported.length,error:o.failure||null,unsupported}
  }
  function wear(name,look){
    const pending=request(name,look)
    return approved(name,look)?Promise.resolve(pending).then(()=>report(name)):pending
  }
  function request(name,look){
    look=residentLook(name,look)
    const who=bodyOf(name,look),o=all.get(name)||{}
    o.look=look
    o.phase??=all.size%3
    o.size=null
    if(o.who===who){
      if(o.body?.who===who)o.body.setLook(look)
      return o.pending
    }
    // Keep the current resident live while the replacement compiles.
    o.detail?.abort()
    const ticket={}
    o.ticket=ticket;o.who=who;o.failure=null;all.set(name,o)
    if(o.body?.who===who){
      o.body.setLook(look)
      return o.pending=Promise.resolve()
    }
    const headers=approved(name,look)&&studioHeaders?.()
    const spec=headers&&studioModels[who]
    const notify=error=>onLoad?.(name,error,()=>{if(!o.gone&&o.ticket===ticket)return wear(name,o.look)})
    o.clearNotice?.()
    o.clearNotice=spec?()=>onLoad?.(name):null
    if(spec)notify()
    o.pending=loadHuman(who,look,{controlsOnly:!!spec,quality,deferWear:parallelWear,integrated:usesIntegratedRig(name,look)}).then(async body=>{
      if(o.gone||o.ticket!==ticket)return body.dispose()
      if(o.look!==look)body.setLook(o.look)
      try{
        const motion=createMotion(body,{defer:true}),soft=createSoft(body,{firm:body.who==='leo'}),face=createFace(body,{name})
        // Soft tissue installs shader hooks. Compile the finished material.
        body.wear?.setPreparation(prepare)
        if(spec){
          const ctl=o.detail=new AbortController()
          let timer
          try{
            const run=async()=>{
              const [m,{studioPrepare}]=await Promise.all([import('./__ln_preview.mjs'),import('./__ln_polish5.mjs')])
              if(ctl.signal.aborted)return
              await m.attach(body,studioPrepare(prepare,spec,body.hairDye),spec,ctl.signal,headers)
            }
            await Promise.race([run(),new Promise((_,reject)=>{
              ctl.signal.addEventListener('abort',()=>reject(Error('Studio load cancelled or timed out')),{once:true})
              timer=setTimeout(()=>ctl.abort(),loadLimit)
            })])
          }finally{
            clearTimeout(timer)
            if(o.detail===ctl)o.detail=null
          }
        }else await Promise.all([prepare?.(body.root),body.wear?.ready])
        if(o.gone||o.ticket!==ticket)return body.dispose()
        if(o.look!==look)body.setLook(o.look)
        const old=o.body
        body.root.visible=!!old?.root.visible
        body.root.traverse(m=>{m.userData.name=name})
        scene.add(body.root)
        Object.assign(o,{body,motion,soft,face})
        if(moving.get(name)===old)moving.delete(name)
        old?.dispose()
        if(spec){
          moving.set(name,body)
          onLoad?.(name)
          body.invalid=()=>{
            if(o.gone||o.body!==body)return
            body.dispose()
            if(moving.get(name)===body)moving.delete(name)
            o.body=o.who=null
            o.real=false
            o.failure=Error('Studio pose invalid')
            notify(o.failure)
          }
        }
      }catch(error){body.dispose();throw error}
    }).catch(e=>{
      if(o.gone||o.ticket!==ticket)return
      o.who=o.body?.who
      if(approved(name,o.look)){
        o.failure=Object.assign(Error('Approved body of '+name+' did not load: '+e.message,{cause:e}),{name:'BodyLoadError',resident:name})
        if(spec)notify(o.failure)
        console.error(o.failure.message+'. No stand-in is shown')
        return
      }
      console.warn('Keeping the current figure for '+name+': '+e.message)
    })
    return o.pending
  }
  // Which of the two figures is drawn. The camera only sees layer 0, the mouse finds both.
  // `hidden` keeps the simple figure out of the picture while an approved body is missing.
  function dress(o,avatar,real,hidden=false){
    if(o.real===real&&o.on===avatar&&o.hidden===hidden)return
    o.real=real;o.on=avatar;o.hidden=hidden;avatar.root.traverse(m=>m.layers.set(real||hidden?1:0));o.body&&(o.body.root.visible=real)
  }
  return {wear,drop,report,canShow,
    ready:(name,complete=false)=>!!all.get(name)?.real&&(!complete||!all.get(name).detail),
    drawnRoot(name, fallback){
      const o=all.get(name)
      return o?.real ? o.body.root : o?.hidden ? null : fallback
    },
    headPose(name){
      const o=all.get(name),bone=o?.real&&o.body.bones.head
      if(!bone)return null
      const m=bone.matrixWorld.elements,scale=o.size||1
      return {x:m[12],y:m[13]+.21*scale,z:m[14],size:.24*scale}
    },
    eyes(name,at){
      const o=all.get(name);if(!o?.real)return false
      const {eye_l,eye_r}=o.body.bones
      if(!eye_l||!eye_r)return false
      eye_l.getWorldPosition(at)
      return at.lerp(eye_r.getWorldPosition(at.clone()),.5)
    },
    handGap(name,side){
      const o=all.get(name)
      return o?.real&&o.body.handGap?.[side]||null
    },
    shotPoints(name){
      const o=all.get(name);if(!o?.real)return null
      const points=['head','spine_03','pelvis','hand_l','hand_r'].map(k=>o.body.bones[k])
      return points.every(Boolean)?points.map(b=>b.getWorldPosition(b.position.clone())):null
    },
    update(name,p,avatar,{on,waiting,t,dt,alive,s,mouth}){
      let o=all.get(name)
      // The scene asks for a body some frames after it draws the resident.
      if(!o&&approved(name))all.set(name,o={phase:all.size%3})
      if(!o)return
      const shown=o.body
      dress(o,avatar,!!(on&&shown),!!(waiting||on&&!shown)&&approved(name,o.look));if(!o.real)return
      const size=residentSize(o.body.who,o.look,avatar.size||1)
      const preview=p.jointPreview||o.preview
      o.preview=p.jointPreview
      // Stagger distant idle rigs. A step, working grip, new stance, sound
      // or camera cut always receives the current frame.
      const idle=o.distant&&alive&&dt>0&&!preview&&!p.action&&!p.held&&!p.heldLeft&&!mouth&&
        !p.motor?.left?.busy&&!p.motor?.right?.busy&&!p.motor?.drive&&
        p.x===o.x&&p.z===o.z&&p.y===o.y&&p.yaw===o.yaw&&size===o.size
      if(idle&&Math.floor(t*60+o.phase)%3&&o.elapsed+dt<.05){
        o.elapsed+=dt
        o.body.reuseIdle(true)
        return
      }
      o.body.reuseIdle(false)
      dt+=o.elapsed||0
      o.elapsed=0;o.x=p.x;o.y=p.y;o.z=p.z;o.yaw=p.yaw;o.size=size
      const info={t,dt,alive,s,name,mouth:mouth||null}
      let q=looseHands(bodyPose(p,size))
      if(o.body.stand)q=o.body.stand(q,info)
      const g=q.face?.gaze,at=g?.peer&&this.eyes(g.peer,o.body.root.position.clone())
      if(at)q={...q,face:{...q.face,gaze:{...g,point:at}}}
      o.body.root.scale.setScalar(size)
      o.body.handReach=handReach(o.body.handReach,q,dt)
      o.motion.update(q,info)
      // Moving feet and working hands need a full-rate solve. Small secondary
      // motions on the far mesh can share a slower, staggered clock.
      const auxiliary=(o.deferred||0)+dt
      if(o.distant&&alive&&!mouth&&!p.held&&!p.heldLeft&&
         !p.motor?.left?.busy&&!p.motor?.right?.busy&&Math.floor(t*60+o.phase)%3&&auxiliary<.05){
        o.deferred=auxiliary
        o.body.settle?.(q);o.motion.finish(q,info)
        return
      }
      o.deferred=0;info.dt=auxiliary
      o.face.update(q,info);o.body.settle?.(q);o.motion.finish(q,info)
      o.soft.update(auxiliary,q,info);o.body.update(auxiliary,q,info)
    },
    // After the camera is placed: who is in the picture, how much detail, and never one's own head in front of one's eyes.
    view(name,avatar,camera,{head,many,stepBody}){
      const o=all.get(name);if(!o?.real)return
      o.body.root.visible=avatar.root.visible;o.body.setHead?.(head,camera)
      const range=camera.position.distanceTo(o.body.root.position)
      o.distant=many>8&&range>6.5
      o.body.setDetail(bodyDetail(range,many,stepBody))
    },
    hide(name){const o=all.get(name);if(o?.body)o.body.root.visible=false},
    dispose(){for(const n of [...all.keys()])drop(n)}}
}
