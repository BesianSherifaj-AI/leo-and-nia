import {typingKey,keyPosition} from '../deskkeys.js'
import {ease5} from '../gait.js'

const unit=t=>Math.max(0,Math.min(1,t)),sides=['left','right']
const flat={x:0,y:-1,z:0},digits=['thumb','index','middle','ring','pinky']
const point=q=>Number.isFinite(q?.x)&&Number.isFinite(q.y)&&Number.isFinite(q.z)
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t})
const letters=[' ','45rtfgvb67yuhjnm','3edc8ik,','2wsx9ol.','1qaz0p;/']
const map=[0,.5,1,1.5,2,3,3.5,4,4.5,5,5.5,6]
// Old keyboard in decor.js. Black and white keys have different depths.
export function pianoKey(midi,down=true){
  if(!Number.isInteger(midi)||midi<36||midi>83)return null
  const i=7*Math.floor((midi-36)/12)+map[midi%12],black=i%1!==0
  return {x:-5.45+(black?.15:.21),y:(black?.96:.94)-(down?.016:0),z:1.64-(i+.5)*1.48/28}
}
function keyboard(s,n,a,t){
  if(s.desk?.doc?.typing&&(!s.desk.by||s.desk.by===n)){
    const key=typingKey(s)
    if(key)return key
    return null
  }
  const text=a.script||a.text
  if(!text)return null
  const rate=Math.min(9,text.length/Math.max(.2,(a.seconds||2)-.38))
  const index=(t-.32)*rate
  if(index<0||index>=text.length)return null
  const key=keyPosition(text[Math.floor(index)])
  if(key){key.depth=.0035*Math.sin(Math.PI*(index%1));key.y-=key.depth}
  return key
}
function fingerFor(key){
  if(key==='Space')return 'thumb'
  const i=letters.findIndex(row=>row.includes(key.toLowerCase()))
  return i<0?'pinky':digits[i]
}
const tipOffsets={thumb:[.054,.046,.037],index:[.026,.090,.044],middle:[0,.100,.048],ring:[-.019,.082,.043],pinky:[-.037,.062,.034]}
// A hand tracks the next note before its attack. Retain a sounding note
// over a merely anticipated one, and never invent a pitch or a keystroke.
function music(a,now){
  const pair={left:[],right:[]},source=a.playing?.notes||a.notes||[]
  for(const e of source){
    const legacy=Array.isArray(e),t=legacy?e[0]:e.at,d=legacy?e[2]:e.duration
    if(!Number.isFinite(t)||!Number.isFinite(d)||now<t-.32||now>t+d+.075)continue
    const pos=legacy?pianoKey(e[1],now>=t&&now<t+d):e.position
    if(!point(pos))continue
    const side=legacy?(e[1]<60?'left':'right'):e.hand
    if(!sides.includes(side))continue
    const layer=pair[side],attack=ease5(unit((now-t+.095)/.095)),release=ease5(unit((t+d+.075-now)/.075))
    const press=attack*release
    const lane=legacy?Math.round((e[1]-(side==='left'?53:67))*(side==='left'?-1:1)*.52)+2:1
    let finger=digits.includes(e.finger)?e.finger:digits[Math.max(1,Math.min(4,lane))]
    if(layer.some(o=>o.finger===finger&&o.press>0&&Math.abs(o.at-t)<.045))finger=digits.find(k=>!layer.some(o=>o.finger===k))||finger
    layer.push({pos,press,finger,at:t,end:t+d,normal:e.normal,grip:e.grip})
  }
  for(const side of sides){
    const layer=pair[side]
    layer.sort((a,b)=>a.at-b.at)
    // Release a distant key early enough to cross to the next attack.
    for(let i=0;i<layer.length-1;i++){
      const cur=layer[i],next=layer[i+1]
      if(next.at-cur.at<.045)continue
      const gap=Math.hypot(cur.pos.x-next.pos.x,cur.pos.y-next.pos.y,cur.pos.z-next.pos.z)
      const leave=next.at-Math.min(.26,.047+gap/1.95)
      cur.press*=ease5(unit((leave+.04-now)/.065))
      if(now>=leave)cur.done=true
    }
    layer.sort((a,b)=>Number(!!a.done)-Number(!!b.done)||b.press-a.press||a.at-b.at)
  }
  return pair
}
function palmAt(p,sign,k){
  if(k.grip)return k.pos
  const [across,front,up]=tipOffsets[k.finger],c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  return {x:k.pos.x+sign*across*c-front*s,y:k.pos.y+up+.009*(1-k.press),z:k.pos.z+sign*across*s+front*c}
}
function strokes(p,a,side,k,origin,dt,entry){
  const sign=side==='right'?1:-1,slot=sign===1?'hand':'left',motor=p.motor[side]
  if(!motor||p[sign===1?'held':'heldLeft']||p.brace)return
  const layer=k[side],active=layer[0],keys=a.keysPose??={}
  const desk=a.op==='type'
  const custom=a.playing?.instrument&&a.playing.instrument!=='piano'
  const home=custom?(keys[side]?.last||origin):desk?{x:-5.61,y:.85,z:-1.15-sign*.068}:{x:-5.144,y:1.006,z:.9-sign*.152}
  const state=keys[side]??={from:{...origin},last:home}
  const goal=active?palmAt(p,sign,active):home
  const dist=Math.hypot(goal.x-state.last.x,goal.y-state.last.y,goal.z-state.last.z)
  state.last=mix(state.last,goal,Math.min(1,dt*(active?2.15:.51)/Math.max(.00001,dist)))
  p[slot]=mix(state.from,state.last,entry)
  p[slot].y+=.078*Math.sin(Math.PI*entry)
  const kind=a.playing?.instrument
  const stick=active?.grip||kind==='mallets'||kind==='drums'||kind==='accordion'
  motor.keyed=entry
  motor.axis={x:Math.sin(p.yaw),y:0,z:-Math.cos(p.yaw)}
  motor.keyNormal=point(active?.normal)?active.normal:flat
  motor.fingers=stick?{thumb:.79,index:.63,middle:.76,ring:.77,pinky:.8}:
    {thumb:.30,index:.19,middle:.23,ring:.27,pinky:.31}
  motor.pads={}
  if(stick)return
  for(const note of layer){
    if(note.done||note.press<=0||motor.pads[note.finger])continue
    motor.fingers[note.finger]+=.15*note.press
    motor.pads[note.finger]={x:note.pos.x,y:note.pos.y,z:note.pos.z,weight:entry*note.press}
  }
}
export function playHands(s,n,dt){
  const p=s.people[n],a=p.action,m=p.motor
  for(const side of sides){
    const h=m[side]
    if(h?.keyed!=null){
      delete h.pads;delete h.keyed;delete h.axis;delete h.keyNormal;delete h.fingers
    }
  }
  const desk=a?.op==='type'&&a.on!=null
  if(!desk&&!(a?.op==='perform'&&(a.started||a.playing)))return
  // The score's own fingering places the hands until both share one controller.
  if(!desk&&!a.playing&&(s.tune?.players?.includes(n)||s.tune?.by===n)&&!s.tune.over)return
  const t=desk?a.t-a.on:a.playing?.time??a.t
  const entry=ease5(unit((desk?t:a.t)/.32))
  const keys=desk?{left:[],right:[]}:music(a,t)
  if(desk){
    const k=keyboard(s,n,a,t)
    if(k)keys[k.hand].push({pos:k,press:unit(k.depth/.0035),finger:fingerFor(k.key)})
    // Look down to locate a newly reached key group and return to the display.
    const across=k&&a.lastKey?Math.abs(a.lastKey.z-k.z):0
    if(k&&(!a.lastKey||across>.145))a.checkKeys=t
    if(k)a.lastKey=k
    const down=a.checkKeys!=null?unit(1-(t-a.checkKeys)/.47):0
    a.neck??=p.pitch
    a.neck+=Math.max(-dt*2,Math.min(dt*2,-.26-.48*down-a.neck))
    if(!p.face?.gaze)p.pitch=a.neck
  }
  for(const side of sides)strokes(p,a,side,keys,side==='left'?p.left:p.hand,dt,entry)
}
