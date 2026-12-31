// Worker side of the existing authenticated local connection. Do not add
// endpoints or put the mailbox in a public snapshot.
import {host,names,mailbox,mark,send,call,callLine,callOf,inHand,initPhones,ok,fail,changed} from './messages.js'
import {connectPhone} from './phoneworld.js'
import {phoneDisplays,screenImage} from './phonescreen.js'
import {voiceRequest} from './voicesettings.js'

export function hostPhone(s){
  const c=callOf(s,host)
  return {names:names(s).slice(1),owners:Object.fromEntries(Object.entries(s.minds).map(([n,m])=>[n,m.residentId])),messages:mailbox(s,host),call:c?{...c,lines:c.live.includes(host)?c.lines:[]}:null}
}
export function hostInput(s,speak){
  // Runtime caps each command at 12k characters. A cancelled upload expires
  // and has no effect on mail or receipts.
  const chunks=new Map()
  return function input(r={}){
    initPhones(s)
    const {action,to,text,id}=r
    // The phone roster and the main scene can arrive in different frames.
    if(r.owners&&Object.entries(r.owners).some(([n,owner])=>!owner||s.minds[n]?.residentId!==owner))
      return fail('That resident has left.')
    if(action==='part'){
      for(const [k,v] of chunks)if(s.time-v.at>60)chunks.delete(k)
      if(typeof id!=='string'||id.length>48||typeof text!=='string'||text.length>9000||!Number.isInteger(r.index))return fail('Invalid picture part.')
      if(!r.index&&chunks.size<4)chunks.set(id,{parts:[],at:s.time})
      const u=chunks.get(id)
      if(!u||r.index!==u.parts.length||r.index>=20)return fail('Upload interrupted.')
      u.parts.push(text);return ok('')
    }
    if(action==='send'){
      const u=id&&chunks.get(id)
      if(id&&(!u||u.parts.length!==r.count))return fail('Picture incomplete. Select it again.')
      if(id)chunks.delete(id)
      send(s,host,to,text,u?.parts.join(''),!!r.voice)
      return ok('Sent.')
    }
    if(action==='read'&&Array.isArray(r.ids)){mark(s,host,r.ids.slice(0,600));return ok('')}
    if(action==='play'){
      const m=mailbox(s,host).find(m=>m.id===id&&m.voice)
      if(!m)return fail('No voice note.')
      speak(m,host,r.reply);return ok('')
    }
    if(action==='talk'){
      const c=callOf(s,host)
      if(r.live&&(r.live.join()!==c?.live.join()||r.at!==c?.at))return fail('Nobody has answered yet.')
      if(typeof text!=='string'||!text.trim()||text.length>400)return fail('Use a short line.')
      return callLine(s,host,text)?ok(''):fail('Nobody has answered yet.')
    }
    if(['call','accept','reject','hang'].includes(action))return call(s,host,action,to)
    return fail('Unknown phone input.')
  }
}
export function phoneBridge(s,{eyes,drawing,api,post}){
  initPhones(s)
  const speak=async(m,listener,reply)=>{
    // A separate Phone window names itself and gets its own answer. The Director keeps his.
    const window=listener===host&&/^[0-9a-f-]{36}$/i.test(reply||'')
    const id='note-'+crypto.randomUUID()
    try{
      let r=await api('speak',voiceRequest(s.cast?.[m.from],{id,who:m.from,text:m.text}))
      if(r.pending)r=await api('speak',{continuation:r.retry||id})
      if(!r.ok)throw Error('Voice unavailable.')
      if(window)post('M',{ownerPhone:{clip:id,reply}})
      else if(listener===host)post('D',{host:{phoneClip:id}})
      else {s.phoneClip={id,at:s.time,who:listener};changed(s)}
    }catch{if(window)post('M',{ownerPhone:{failed:true,reply}});else post('H',{note:'Voice note audio unavailable. The text is saved.'})}
  }
  connectPhone(s,{camera:(n,kind,arg)=>kind==='drawing'?drawing(arg):eyes(n,{phone:kind}),speak})
  // These providers are installed by their owners at integration.
  for(const file of ['place','plans'])import('./'+file+'.js').then(m=>{
    connectPhone(s,{[file]:m})
  }).catch(()=>{})
  const receive=hostInput(s,speak)
  return {input:r=>{
    const out=receive(r)
    if(!out.ok)post('D',{note:out.text})
    return out.ok
  },view:()=>hostPhone(s),displays:()=>phoneDisplays(s),
  crop(n,context){
    if(!context.phone)return
    const d=inHand(s,n)
    if(!d)return
    const display=phoneDisplays(s)[d.id]
    context.image=display?.image||screenImage(display)||context.image
  }}
}
