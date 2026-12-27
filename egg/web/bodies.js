// The realistic bodies inside a scene. The simple figures of scene.js stay underneath: they carry the
// name, the eyes, the shadow spot and the mouse, and they show up again when real bodies are off or not loaded.
import {loadHuman} from './human.js'
import {createMotion} from './motion.js'
import {createSoft} from './soft.js'
import {createFace} from './face.js'

const women=new Set(['bun','long','bob','curly'])
export const bodyOf=(name,look)=>look.body==='man'?'leo':look.body==='woman'?'nia':name==='Leo'?'leo':name==='Nia'?'nia':women.has(look.style)?'nia':'leo'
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
// Resolve appearance locally so old saves and joining viewers agree. Leave
// named sliders from the host intact and give additional residents a seed.
export function residentLook(name,look){
  if(name==='Leo'||name==='Nia')return look
  let seed=17
  for(const ch of name)seed=Math.imul(seed^ch.codePointAt(0),16777619)
  const face=Array.from({length:12},()=>{
    seed=Math.imul(seed,1664525)+1013904223|0
    return (seed>>>0)/4294967296
  })
  // A body is an instance property. Name-based defaults survive reconnects
  // and never overwrite a choice made in the studio.
  const build=look.build??(face[2]*1.62-.64)
  return {...look,face:look.face??face,build}
}
export function residentSize(who,look,size=1){
  const height=who==='leo'?1.80:1.68
  const metres=Number(look.height)||height*size
  return Math.min(1.95,Math.max(1.55,metres))/height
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
export function createBodies(scene,{quality='high',prepare,parallelWear=false}={}){
  const all=new Map()
  function drop(name){
    const o=all.get(name);if(!o)return
    if(o.real)dress(o,o.on,false)
    o.gone=true;o.body?.dispose();all.delete(name)
  }
  function wear(name,look){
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
    const ticket={}
    o.ticket=ticket;o.who=who;all.set(name,o)
    if(o.body?.who===who){
      o.body.setLook(look)
      return o.pending=Promise.resolve()
    }
    o.pending=loadHuman(who,look,{quality,deferWear:parallelWear}).then(async body=>{
      if(o.gone||o.ticket!==ticket)return body.dispose()
      if(o.look!==look)body.setLook(o.look)
      try{
        const motion=createMotion(body,{defer:true}),soft=createSoft(body,{firm:body.who==='leo'}),face=createFace(body,{name})
        // Soft tissue installs shader hooks. Compile the finished material.
        body.wear?.setPreparation(prepare)
        // The wardrobe stages new meshes independently. Link skin while
        // those files are arriving, then reveal only the complete outfit.
        await Promise.all([prepare?.(body.root),body.wear?.ready])
        if(o.gone||o.ticket!==ticket)return body.dispose()
        if(o.look!==look)body.setLook(o.look)
        const old=o.body
        body.root.visible=!!old?.root.visible
        body.root.traverse(m=>{m.userData.name=name})
        scene.add(body.root)
        Object.assign(o,{body,motion,soft,face})
        old?.dispose()
      }catch(error){body.dispose();throw error}
    }).catch(e=>{
      if(o.gone||o.ticket!==ticket)return
      o.who=o.body?.who
      console.warn('Keeping the current figure for '+name+': '+e.message)
    })
    return o.pending
  }
  // Which of the two figures is drawn. The camera only sees layer 0, the mouse finds both.
  function dress(o,avatar,real){
    if(o.real===real&&o.on===avatar)return
    o.real=real;o.on=avatar;avatar.root.traverse(m=>m.layers.set(real?1:0));o.body&&(o.body.root.visible=real)
  }
  return {wear,drop,
    ready:name=>!!all.get(name)?.real,
    eyes(name,at){
      const o=all.get(name);if(!o?.real)return false
      const {eye_l,eye_r}=o.body.bones
      if(!eye_l||!eye_r)return false
      eye_l.getWorldPosition(at)
      return at.lerp(eye_r.getWorldPosition(at.clone()),.5)
    },
    update(name,p,avatar,{on,t,dt,alive,s,mouth}){
      const o=all.get(name);if(!o)return
      dress(o,avatar,!!(on&&o.body));if(!o.real)return
      const size=residentSize(o.body.who,o.look,avatar.size||1)
      // Stagger distant idle rigs. A step, working grip, new stance, sound
      // or camera cut always receives the current frame.
      const idle=o.distant&&alive&&dt>0&&!p.action&&!p.held&&!p.heldLeft&&!mouth&&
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
      const g=q.face?.gaze,at=g?.peer&&this.eyes(g.peer,o.body.root.position.clone())
      if(at)q={...q,face:{...q.face,gaze:{...g,point:at}}}
      o.body.root.scale.setScalar(size)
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
    view(name,avatar,camera,{head,many}){
      const o=all.get(name);if(!o?.real)return
      o.body.root.visible=avatar.root.visible;o.body.setHead?.(head)
      const range=camera.position.distanceTo(o.body.root.position)
      o.distant=many>8&&range>6.5
      o.body.setDetail(many>8||range>8?'far':many>4||range>3.6?'mid':'near')
    },
    hide(name){const o=all.get(name);if(o?.body)o.body.root.visible=false},
    dispose(){for(const n of [...all.keys()])drop(n)}}
}
