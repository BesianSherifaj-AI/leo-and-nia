// Key centres in the exported model. The computer holder faces world east.
import {deskPoint,eggDesk,seatPC} from './deskstations.js'
import {gestureKey} from './deskgesture.js'
const keys=[["Esc",-0.1425,0.168],["1",-0.1235,0.168],["2",-0.1045,0.168],["3",-0.0855,0.168],["4",-0.0665,0.168],["5",-0.0475,0.168],["6",-0.0285,0.168],["7",-0.0095,0.168],["8",0.0095,0.168],["9",0.0285,0.168],["0",0.0475,0.168],["-",0.0665,0.168],["=",0.0855,0.168],["Backspace",0.114,0.168],["Del",0.1425,0.168],["Tab",-0.13775,0.187],["q",-0.114,0.187],["w",-0.095,0.187],["e",-0.076,0.187],["r",-0.057,0.187],["t",-0.038,0.187],["y",-0.019,0.187],["u",0,0.187],["i",0.019,0.187],["o",0.038,0.187],["p",0.057,0.187],["[",0.076,0.187],["]",0.095,0.187],["\\",0.11875,0.187],["Home",0.1425,0.187],["Caps",-0.135375,0.206],["a",-0.10925,0.206],["s",-0.09025,0.206],["d",-0.07125,0.206],["f",-0.05225,0.206],["g",-0.03325,0.206],["h",-0.01425,0.206],["j",0.00475,0.206],["k",0.02375,0.206],["l",0.04275,0.206],[";",0.06175,0.206],["'",0.08075,0.206],["Enter",0.111625,0.206],["PgUp",0.1425,0.206],["Shift",-0.130625,0.225],["z",-0.09975,0.225],["x",-0.08075,0.225],["c",-0.06175,0.225],["v",-0.04275,0.225],["b",-0.02375,0.225],["n",-0.00475,0.225],["m",0.01425,0.225],[",",0.03325,0.225],[".",0.05225,0.225],["/",0.07125,0.225],["ShiftR",0.097375,0.225],["Up",0.1235,0.225],["PgDn",0.1425,0.225],["Ctrl",-0.140125,0.244],["Fn",-0.116375,0.244],["Alt",-0.092625,0.244],["Space",-0.021375,0.244],["AltR",0.0475,0.244],["Menu",0.0665,0.244],["CtrlR",0.0855,0.244],["Left",0.1045,0.244],["Down",0.1235,0.244],["Right",0.1425,0.244]]
const aliases={' ':'Space','\n':'Enter','\t':'Tab',ArrowLeft:'Left',ArrowRight:'Right',ArrowUp:'Up',ArrowDown:'Down',Escape:'Esc',Return:'Enter',Delete:'Del',Page_Up:'PgUp',Page_Down:'PgDn'}
export const keyTop=.791
export function keyPosition(key,pc='leo',s){
  const shifted='!@#$%^&*()_+{}|:"<>?'.indexOf(key)
  const cap=Object.hasOwn(aliases,key)?aliases[key]:shifted>=0?"1234567890-=[]\\;',./"[shifted]:String(key)
  const i=keys.findIndex(([c])=>c.toLowerCase()===cap.toLowerCase())
  if(i<0)return null
  const [label,x,z]=keys[i]
  return {name:'key_'+i,key:label,...deskPoint(pc,-5.92+z,keyTop,-1.15-x,s),hand:x<0?'left':'right',depth:0}
}
export const seatedKeyLead=.34,typingLimit=40
const pressAt=.43,releaseAt=.90,strikeAt=(pressAt+releaseAt)/2
export const typingLength=q=>q.key?1:q.text.length
export const typedLength=(q,t)=>Math.max(0,Math.min(typingLength(q),Math.floor(t*q.rate+(q.seated?1-strikeAt:0))))
const smallBody=(s,n)=>s.cast?.[n]?.look?.body?s.cast[n].look.body==='woman':n==='Nia'
export const seatedKeySkin=(s,n)=>smallBody(s,n)?.004:0
export function seatedTyping(s,n,text,key){
  return {text,seated:true,rate:Math.max(smallBody(s,n)?4:5.4,(key?1:text.length)/(typingLimit-seatedKeyLead)),...(key?{key}:{})}
}
export function typingStroke(s,pc,q,progress){
  if(progress<0||progress>=typingLength(q))return null
  const k=keyPosition(q.key??q.text[Math.floor(progress)],pc,s)
  if(!k)return null
  const phase=progress%1
  const stroke=q.seated?Math.max(0,Math.min(1,(phase-pressAt)/(releaseAt-pressAt))):phase
  const attack=Math.sin(Math.PI*stroke)
  k.depth=(q.seated?attack*attack:attack)*.0035
  if(q.seated){
    k.seated=true
    if('6yhn'.includes(k.key.toLowerCase()))k.hand='right'
    k.preparing=phase<=pressAt||phase>=releaseAt
  }
  if(k.preparing)k.depth=0
  k.y-=k.depth
  return k
}
export function seatedTypingSource(s,pc,n){
  const desk=eggDesk(s,pc).desk
  if(!desk||desk.by!==n&&desk.input?.by!==n)return null
  const input=desk.input
  if(input?.seated&&input.by===n&&!input.mouse&&s.time<input.until)return input
  const doc=desk.doc?.typing
  if(doc?.seated&&desk.by===n&&(s.time-desk.at)*doc.rate<typingLength(doc))return {...doc,at:desk.at}
  return null
}
export function typingKey(s,pc='leo',visible=false){
  if(s.pcs?.[pc]?.input==='linux'){
    const name=gestureKey(s,pc),k=name&&keyPosition(name,pc,s)
    if(k){k.depth=.0035;k.y-=k.depth}
    return k||null
  }
  if(visible)for(const [n,p] of Object.entries(s.people||{})){
    if(p.away||p.asleep||seatPC(p)!==pc)continue
    const arms=[p.motor?.left,p.motor?.right].filter(h=>h?.seatedKeys)
    if(!arms.length)continue
    // Scenes can depress the cap from the published fingertip target.
    // The typing source and its text stay in the worker.
    const origin=deskPoint(pc,-5.92,keyTop,-1.15,s),skin=seatedKeySkin(s,n)
    for(const h of arms)for(const pad of Object.values(h.pads||{})){
      const depth=keyTop-skin-pad.y
      if(depth<=.00005||depth>.0036)continue
      const i=keys.findIndex(([,x,z])=>Math.abs(pad.z-origin.z+x)<.0002&&Math.abs(pad.x-origin.x-z)<.0002)
      if(i>=0)return {name:'key_'+i,depth:Math.min(depth,.0035)}
    }
    return null
  }
  const {desk,monitor}=eggDesk(s,pc),input=desk?.input
  const q=input&&s.time<input.until&&!input.mouse?input:desk?.doc?.typing,t=s.time-(q?.at??desk?.at)
  const held=monitor?.key
  if(!q&&(!held||s.time>=held.until))return null
  if(q)return typingStroke(s,pc,q,t*q.rate)
  const k=keyPosition(held.name,pc,s)
  if(k){k.depth=.0035;k.y-=k.depth}
  return k
}
