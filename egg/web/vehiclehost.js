import {Vector3} from './vendor/three.module.min.js'
import {models,relative} from './vehicle.js'
import {localize,msg} from './lang.js'
const commands={KeyB:'honk',KeyL:'lights',KeyI:'wipers',KeyJ:'left',KeyK:'right',KeyU:'cancel',KeyO:'boot',KeyP:'repair'}
let mode=0,next=0,was=false,last='',buttons=[],active,previous=0,angle=0,height=2.2,distance=5,stick=[0,0]
function garage(room){
  const d=document.createElement('dialog'),form=document.createElement('form')
  d.append(form);form.method='dialog'
  const title=document.createElement('h2');localize(title,msg('Vehicles and roads'));form.append(title)
  function input(label,type,initial){
    const l=document.createElement('label'),e=document.createElement(type==='select'?'select':'input')
    if(type==='select')for(const v of initial){
      const roadLabels={custom:'Custom',street:'Street',path:'Path',parking:'Parking',crossing:'Crossing',lamp:'Lamp',sign:'Sign',circuit:'Circuit',ring:'Ring'}
      e.add(new Option(roadLabels[v]?msg(roadLabels[v]):v,v))
    }
    else{e.type=type;e.value=initial}
    l.append(localize(document.createTextNode(''),msg(label)),' ',e);form.append(l,document.createElement('br'));return e
  }
  const road=['street','path','parking','crossing','lamp','sign','circuit','ring']
  const kind=input('Place','select',[...Object.keys(models),'custom',...road]),x=input('X','number',0),z=input('Z','number',40)
  const ex=input('End X','number',0),ez=input('End Z','number',46)
  const body=input('Solid name','text',''),assembly=input('Assembly name','text',''),kg=input('Body mass in kg','number',100)
  const update=()=>{
    for(const field of [body,assembly,kg])field.parentElement.hidden=kind.value!=='custom'
    ex.disabled=ez.disabled=!['street','path'].includes(kind.value)
    if(kind.value==='boat'){x.value=17;z.value=10}
    if(kind.value==='circuit'){x.value=-19;z.value=4}
  }
  kind.onchange=update;update()
  const submit=document.createElement('button'),close=document.createElement('button')
  localize(submit,msg('Place'));localize(close,msg('Close'));close.type='button';close.onclick=()=>d.close()
  form.append(submit,close)
  form.onsubmit=()=>{
    const p={kind:kind.value,x:x.valueAsNumber,z:z.valueAsNumber}
    if(p.kind==='custom')Object.assign(p,{body:body.value,assembly:assembly.value,bodyKg:kg.valueAsNumber})
    if(road.includes(p.kind))room.send('road',{...p,points:[[p.x,p.z],...(!ex.disabled?[[ex.valueAsNumber,ez.valueAsNumber]]:[])]})
    else room.send('garage',p)
  }
  document.exitPointerLock?.();document.body.append(d);d.onclose=()=>d.remove();d.showModal()
}
export function carKey(e,room,toast){
  if(e.repeat)return false
  if(e.code==='KeyG'){garage(room);return true}
  const t=room.s.things?.find(t=>t.vehicle&&t.id===room.s.people?.You?.ride)
  if(!t)return false
  if(e.code==='KeyC'){mode=(mode+1)%3;toast([msg('Chase camera'),msg('Driver view'),msg('Free orbit · Q/E, Page Up/Down, −/+')][mode]);return true}
  if(e.code==='KeyX'){room.send('body','off');return true}
  if(commands[e.code]){room.send('car',commands[e.code]);return true}
  return false
}
export function carFrame(s,room,scene,lens,toast,now,held){
  const id=s.people.You?.ride,t=id&&s.things?.find(t=>t.vehicle&&t.id===id),q=t&&s.gear?.[id]
  if(!q||!room.h.inside){active=null;was=false;return lens}
  const h=Math.min(.1,(now-previous)/1000);previous=now
  if(active!==id){active=id;mode=0;angle=q.yaw;toast(msg('Drive with WASD or gamepad. C camera, X exit, B horn, L lights, I wipers, J/K signals, U cancel, O boot, P repair.'))}
  if(q.warning!==last){last=q.warning;if(last)toast(msg('Braking for {reason}',{reason:last}))}
  if(now>=next){
    next=now+55
    const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected)
    stick=[pad?.axes[2]||0,pad?.axes[3]||0]
    const turn=pad?.axes[0]||0,power=(pad?.buttons[7]?.value||0)-(pad?.buttons[6]?.value||0)
    const on=Math.abs(turn)>.13||Math.abs(power)>.05
    if(on||was)room.send('keys',[...held],on?[power,turn]:null)
    was=on
    const hits=pad?.buttons.map(b=>b.pressed)||[]
    if(hits[0]&&!buttons[0])room.send('car','honk')
    if(hits[3]&&!buttons[3])mode=(mode+1)%3
    if(hits[1]&&!buttons[1])room.send('body','off')
    buttons=hits
  }
  if(mode===1)return 'Walk'
  if(mode===2){
    const axis=(a,b)=>Number(held.has(a))-Number(held.has(b))
    angle+=(axis('KeyE','KeyQ')+(Math.abs(stick[0])>.13?stick[0]:0))*h*1.8
    height=Math.max(.25,Math.min(8,height+(axis('PageUp','PageDown')-(Math.abs(stick[1])>.13?stick[1]:0))*h*3))
    distance=Math.max(1.4,Math.min(16,distance+axis('Minus','Equal')*h*4))
    scene.setShot({pos:new Vector3(q.x-Math.sin(angle)*distance,height,q.z+Math.cos(angle)*distance),
      target:new Vector3(q.x,.81,q.z),fov:48,focus:0})
    return 'Live'
  }
  const pos=relative(q,0,t.big*.67+3.3),at=relative(q,0,-2.3)
  scene.setShot({pos:new Vector3(pos.x,2.46,pos.z),target:new Vector3(at.x,.94,at.z),fov:52,focus:0})
  return 'Live'
}
