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
  const to=(v,side)=>!v||p.motor?.[side]?.busy||(side==='right'?p.held||p.lower:p.heldLeft||p.brace)?v:
    {...v,x:p.x+(v.x-p.x)*k,y:p.y+(v.y-p.y)*k+rise,z:p.z+(v.z-p.z)*k}
  return {...p,size:k,crouch:(p.crouch||0)-rise/k,hand:to(p.hand,'right'),left:to(p.left,'left'),
    elbows:p.elbows&&{left:to(p.elbows.left,'left'),right:to(p.elbows.right,'right')}}
}
// Resolve appearance locally so old saves and joining viewers agree. Leave
// named sliders from the host intact and give additional residents a seed.
export function residentLook(name,look){
  if(name==='Leo'||name==='Nia'||look.face!=null)return look
  let seed=17
  for(const ch of name)seed=Math.imul(seed^ch.codePointAt(0),16777619)
  const face=Array.from({length:12},()=>{
    seed=Math.imul(seed,1664525)+1013904223|0
    return (seed>>>0)/4294967296
  })
  return {...look,face}
}
export function createBodies(scene,{quality='high',prepare}={}){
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
    o.pending=loadHuman(who,look,{quality}).then(async body=>{
      if(o.gone||o.ticket!==ticket)return body.dispose()
      if(o.look!==look)body.setLook(o.look)
      try{
        const motion=createMotion(body),soft=createSoft(body,{firm:body.who==='leo'}),face=createFace(body,{name})
        // Soft tissue installs shader hooks. Compile the finished material.
        await prepare?.(body.root)
        body.wear?.setPreparation(prepare)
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
      const size=avatar.size||1,info={t,dt,alive,s,name,mouth:mouth||null}
      let q=bodyPose(p,size)
      const g=q.face?.gaze,at=g?.peer&&this.eyes(g.peer,o.body.root.position.clone())
      if(at)q={...q,face:{...q.face,gaze:{...g,point:at}}}
      o.body.root.scale.setScalar(size);o.motion.update(q,info);o.face.update(q,info);o.soft.update(dt,q,info);o.body.update(dt,q,info)
    },
    // After the camera is placed: who is in the picture, how much detail, and never one's own head in front of one's eyes.
    view(name,avatar,camera,{head,many}){
      const o=all.get(name);if(!o?.real)return
      o.body.root.visible=avatar.root.visible;o.body.setHead?.(head)
      const range=camera.position.distanceTo(o.body.root.position)
      o.body.setDetail(many>4||range>8?'far':range>3.8?'mid':'near')
    },
    hide(name){const o=all.get(name);if(o?.body)o.body.root.visible=false},
    dispose(){for(const n of [...all.keys()])drop(n)}}
}
