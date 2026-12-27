// Keep machine and phone permissions in their owning services.
import {cell} from './grid.js'
import {profile} from './deskstate.js'
import {pathFor,find,store} from './deskdrive.js'
const services={}
export function connectComputer(api){Object.assign(services,api)}
export function cameras(s,by){
  const feeds=services.cameras?.(s,by)||s.cameras||[]
  return Object.values(feeds).filter(f=>f?.public===true&&typeof f.src==='string'&&
    /^data:image\/(jpeg|png|webp);base64,/.test(f.src)&&f.src.length<=180000).slice(0,4)
    .map(f=>({title:String(f.title||f.name||f.id).slice(0,60),src:f.src,at:f.at,live:true}))
}
export function sendMessage(s,by,to,text){
  if(!services.send)throw Error('Phone service not connected.')
  if(!text?.trim()||text.length>500||to!=='You'&&!Object.hasOwn(s.people||{},to))throw Error('Choose a resident or You and give 1–500 characters.')
  const result=services.send(s,by,[to],text)
  if(result?.ok===false)throw Error(result.text)
  return result?.text||'Sent to '+to+'.'
}
export function signals(s){
  return Object.entries(s.grid?.radio||{}).slice(0,60).map(([k,v])=>[k,String(v).slice(0,70)])
}
export function computerAPI(s,by,r,api){
  const p=profile(s,by),draw=api.screen
  let lastMessage=-Infinity,lastRadio=-Infinity,lastWrite=-Infinity,held=false
  function name(v){
    if(typeof v!=='string'||!v.trim()||v.length>24||['__proto__','constructor','prototype'].includes(v))throw Error('Choose a channel of 1–24 characters.')
    return v
  }
  return {
    ...draw,tone:api.sound.tone,key:api.key,mouse:api.mouse,
    window:([title,w=640,h=360])=>{
      draw.size([w,h]);r.q.window=String(title).slice(0,42)
      draw.rect([0,0,w,34,'#25483e'],{});draw.text([15,7,r.q.window,'white',18],{})
    },
    button:([x,y,w,h,label])=>{
      if(!(w>=20&&h>=12))throw Error('Use a button width of 20 or more and height of 12 or more.')
      const m=r.mouse,over=m.x>=x&&m.x<x+w&&m.y>=y&&m.y<y+h
      draw.rect([x,y,w,h,over?'#f1c583':'#94dbba'],{})
      draw.text([x+7,y+4,String(label).slice(0,45),'#13251f',Math.max(9,Math.min(24,h-9))],{})
      if(over&&r.click&&!held){held=true;return true}
      if(!m.down&&!r.click)held=false
      return false
    },
    read:([path])=>{
      const f=find(p,pathFor(p,String(path)))
      if(!f||f.type==='folder')throw Error('Document missing.')
      return f.text
    },
    write:([path,value])=>{
      if(s.time-lastWrite<.5)throw Error('Wait half a second between writes.')
      store(p,pathFor(p,String(path)),'text',String(value),s.time,true);lastWrite=s.time
    },
    files:()=>p.files.map(f=>'/'+f.path),
    block:([x,y,z])=>{
      if(!s.grid||![x,y,z].every(v=>Number.isInteger(v)&&Math.abs(v)<100000))throw Error('Use whole block coordinates.')
      return cell(s,x,y,z)?.[0]||'air'
    },
    machines:()=>(s.things||[]).filter(t=>t.done===t.parts?.length).map(t=>t.id),
    signal:([id,part,port])=>{
      const ports=s.work?.devices?.[id]?.signals?.[part]
      if(!ports||!Object.hasOwn(ports,port))throw Error('No signal on this machine, part and port.')
      return ports[port]
    },
    control:([id,part,value])=>{
      if(!services.control)throw Error('Machine controls not connected.')
      const result=services.control(s,by,id,part,value)
      if(!result?.ok)throw Error(result?.text||'Machine declined the control.')
      return result.text
    },
    radio:([channel,value])=>{
      const k=name(channel)
      if(!s.grid)throw Error('Radio unavailable.')
      const channels=s.grid.radio??={}
      if(value===undefined)return Object.hasOwn(channels,k)?channels[k]:0
      if(s.time-lastRadio<.05)throw Error('Allow 0.05 seconds between radio transmissions.')
      if(!Number.isFinite(value)&&typeof value!=='boolean'&&!(typeof value==='string'&&value.length<=100))throw Error('Send a number, a boolean or up to 100 letters.')
      if(!Object.hasOwn(channels,k)&&Object.keys(channels).length>=60)throw Error('All 60 radio channels are in use.')
      channels[k]=value;lastRadio=s.time;return value
    },
    message:([to,text])=>{
      if(s.time-lastMessage<2)throw Error('Wait two seconds between messages.')
      const result=sendMessage(s,by,to,text);lastMessage=s.time;return result
    },
    inbox:()=>inbox(s,by).map(m=>m.from+' · '+m.text)
  }
}
export function inbox(s,by){return (s.messages||[]).filter(m=>m.from===by||m.to?.includes(by)).slice(-12)}
