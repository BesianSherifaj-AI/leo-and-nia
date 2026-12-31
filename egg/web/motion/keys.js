// The score owns timing, instrument geometry and fingering. This is the only
// place that converts a contact into a wrist, knuckles and independent pads.
import {playingFingers,placement,worldPoint,layouts} from '../fingering.js'
import {typingKey,keyPosition,seatedKeySkin,typingStroke} from '../deskkeys.js'
import {deskPoint,eggDesk,nearbyPC,seatPC} from '../deskstations.js'
import {ease5} from '../gait.js'

const unit=t=>Math.max(0,Math.min(1,t)),sides=['left','right']
const flat={x:0,y:-1,z:0},digits=['thumb','index','middle','ring','pinky']
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t})
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const letters=[' ','45rtfgvb67yuhjnm','3edc8ik,','2wsx9ol.','1qaz0p;/']
function keyboard(s,n,a,t,pc,egg,linux){
  if(linux)return typingKey(s,pc)
  if(a.keyClock){
    const elapsed=s.time-a.keyClock.at
    return elapsed<-.17?null:typingStroke(s,pc,a.keyClock,Math.max(0,elapsed*a.keyClock.rate))
  }
  if(egg.desk?.doc?.typing&&(!egg.desk.by||egg.desk.by===n))return typingKey(s,pc)
  if(egg.monitor?.key&&egg.desk?.by===n)return typingKey(s,pc)
  const text=a.script||a.text
  if(!text)return null
  const rate=Math.min(9,text.length/Math.max(.2,(a.seconds||2)-.38))
  const index=(t-.32)*rate
  if(index<0||index>=text.length)return null
  const key=keyPosition(text[Math.floor(index)],pc,s)
  if(key){key.depth=.0035*Math.sin(Math.PI*(index%1));key.y-=key.depth}
  return key
}
function fingerFor(key){
  if(key==='Space')return 1
  const i=letters.findIndex(row=>row.includes(key.toLowerCase()))
  return i<0?5:i+1
}
function keyboardPlan(s,n,a,t,pc,egg,seated){
  if(a?.op!=='type')return null
  const queued=egg.desk?.by===n?egg.desk.doc?.typing:null
  const text=queued?.text??a.script??a.text
  if(!text)return null
  const rate=queued?.rate??Math.min(9,text.length/Math.max(.2,(a.seconds||2)-.38))
  const progress=queued?(s.time-(queued.at??(seated?egg.desk.at:undefined)))*rate:(t-.32)*rate
  const next=Math.max(0,Math.floor(progress)+1),lead=(next-progress)/rate
  if(!(lead>0&&lead<.125)||next>=text.length)return null
  const point=keyPosition(text[next],pc,s)
  if(seated&&point&&'6yhn'.includes(point.key.toLowerCase()))point.hand='right'
  return point?{point,hand:point.hand,finger:fingerFor(point.key),weight:ease5(unit((.125-lead)/.09))}:null
}
const forward=p=>({x:Math.sin(p.yaw),y:0,z:-Math.cos(p.yaw)})
const across=(a,f,r,y,d)=>({x:a.x-f.z*r+f.x*d,y:a.y+y,z:a.z+f.x*r+f.z*d})
const offsets=[.052,.024,0,-.022,-.041]
const reach=[.053,.089,.108,.086,.066]
const homeRows=(pc,s)=>({left:['f','d','s','a'].map(k=>keyPosition(k,pc,s)),right:['j','k','l',';'].map(k=>keyPosition(k,pc,s))})
const homes={leo:homeRows('leo'),nia:homeRows('nia')},byLayout=new WeakMap()
function homeFor(s,pc){
  const layout=pc==='nia'?s.pcs?.nia?.layout:null
  if(!layout)return homes[pc]
  if(!byLayout.has(layout))byLayout.set(layout,homeRows(pc,s))
  return byLayout.get(layout)
}
function keysGoal(rows,sign,f,scale,desk){
  // Plan one palm for the chord. A held key owns its finger until release.
  const active=rows.filter(q=>q.down>0),layer=active.length?active:rows.filter(q=>q.t===rows[0].t)
  const out={x:0,y:0,z:0}
  let total=0
  for(const q of layer){
    const i=q.finger-1,w=.1+q.down
    const d=layer.length>1?.068:reach[i]+(desk&&i>0?.007:0)
    const rise=desk?.037:layer.length>1?.040:i===2?.056:.045
    // A chord settles all of its fingers around one wrist position.
    const level=desk?0:(layer.length>1?.062:.045)*(1-q.down)
    const at=across(q.point,f,sign*offsets[i]*scale,rise*scale-level+.008*(1-q.down),-d*scale)
    for(const k of ['x','y','z'])out[k]+=w*at[k]
    total+=w
  }
  for(const k of ['x','y','z'])out[k]/=total
  return out
}
function perform(s,n,side,state,rows,dt,entry,kind,desk,mouse,pc,preview){
  const p=s.people[n],m=p.motor[side],right=side==='right',sign=right?1:-1,slot=right?'hand':'left'
  if(!m||p[right?'held':'heldLeft']||p.brace)return
  const look=s.cast?.[n]?.look,small=look?.body?look.body==='woman':n==='Nia'
  const scale=(look?.size||1)*(small?.887:1),at=desk?null:placement(s,kind,n)
  const keys=kind==='piano'||kind==='synth'
  const home=desk&&homeFor(s,pc)[side]
  const standing=desk&&!p.seated&&(p.action?.standing||p.motor.instrument==='keyboard')
  const seated=desk&&p.seated==='computer'&&seatPC(p)===pc
  const f=keys?{x:-Math.sin(at[3]),y:0,z:-Math.cos(at[3])}:forward(p)
  const q=rows.find(r=>r.down>0)||rows[0]
  const stick=kind==='marimba'||kind==='drums',strings=kind==='bass'||kind==='guitar'
  p[slot]??=across({x:p.x,y:p.y||0,z:p.z},f,sign*.21,.85,.04)
  const start=state[side]??={origin:{...p[slot]},last:{...p[slot]}}
  let goal=start.last,normal=flat,axis=f
  if(desk||keys){
    if(q){
      goal=keysGoal(rows,sign,f,scale,desk)
      if(preview&&!mouse&&!seated)goal=mix(goal,keysGoal([{...preview,down:0}],sign,f,scale,true),.86*preview.weight)
    }else if(desk){
      const rest=across(home[1],f,0,.038*scale,-.101*scale)
      goal=preview?mix(rest,keysGoal([{...preview,down:0}],sign,f,scale,true),preview.weight):rest
    }
    else if(!start.hover||s.time>=start.until)goal=worldPoint([sign*.128,kind==='piano'?.836:.92,kind==='piano'?.34:.20],at)
    else goal=start.hover
    // The fingers point along the forearm, slightly inwards at the home row.
    const lateral=(goal.x-p.x)*(-f.z)+(goal.z-p.z)*f.x
    const angle=Math.max(-.48,Math.min(.48,(lateral-sign*.171)*2.55))
    const c=Math.cos(angle),sn=Math.sin(angle)
    if(desk||!q||rows.length===1&&q.finger===3)
      axis={x:f.x*c-f.z*sn,y:0,z:f.z*c+f.x*sn}
    else if(rows.length>1){
      const turn=angle*.42
      axis={x:f.x*Math.cos(turn)-f.z*Math.sin(turn),y:0,z:f.z*Math.cos(turn)+f.x*Math.sin(turn)}
    }
    if(kind==='piano'&&rows.length>1&&small)goal=across(goal,f,sign*.009,0,0)
    if(desk&&!(mouse&&right)){
      // Keep the palm behind its fingers along the *turned* wrist axis.
      // Without this lateral offset the index fingers meet in the middle.
      goal=across(goal,f,-sn*.083*scale,0,(1-c)*.083*scale)
      const rest=across(home[1],f,0,.038*scale,-.101*scale)
      if(!seated)goal=mix(rest,goal,.58)
      else if(q){
        goal.y+=q.point.seated?.0115*q.down-(small?.010:.003):-.004
        const cap=keyPosition('1',pc,s)
        const row=q.point.seated?Math.abs(q.point.x-cap.x):Infinity
        // Keep the other fingertips over the board when reaching its far rows.
        const reachBack=row<.002?(small?.027:.018):small&&row<.021?.006:0
        const reachIn=small&&q.point.seated?.007:row>.055&&row<.06?(q.finger===3?.033:q.finger===2?.018:0):row>.035&&row<.04&&q.finger===3?.010:0
        if(reachBack||reachIn)goal=across(goal,f,0,0,reachIn-reachBack)
        // Raise the shorter hand gently after a stroke and drop it in time for the next one.
        const rise=small&&row>=.002&&q.point.preparing?.007:0,last=start.rise||0
        goal.y+=start.rise=Math.max(last-.21*dt,Math.min(last+.1*dt,rise))
        // Give the idle fingers clearance while the broader hand reaches the number row.
        if(!small&&row<.002&&(q.finger===3||q.finger===4))goal.y+=.004
      }
      const slope=standing?.16:seated&&!small&&q?.finger===5&&q.point.x>home[0].x+.03?-.185:-.07
      normal={x:-f.x*slope,y:-1,z:-f.z*slope}
    }
    if(mouse&&right){
      // Crown and switches of the exported mouse in the computer frame.
      goal=deskPoint(pc,-5.73+.124*scale,.814,-1.392,s)
      axis={x:-1,y:0,z:-.016}
      normal={x:standing?-.13:-.24,y:-1,z:0}
    }
  }else if(strings||kind==='accordion'){
    const local=kind==='accordion'?(right?[.211,.71,.15]:[-.21,.76,.11]):right?[.05,0,.065]:[-.30,0,.065]
    const a=q?.point||worldPoint(local,at)
    normal={x:-f.x,y:0,z:-f.z}
    if(kind==='accordion'){
      // Reach in from the outside edges so the forearms clear the bellows.
      axis=across({x:0,y:0,z:0},f,sign*-.95,-.31,0)
      goal=across(a,f,sign*.062,.013,.031)
    }else{
      // Come around the lower edge of the neck with the forearm, keeping
      // the wrist on the player's side of the frets. Pick across the strings.
      const zero={x:0,y:0,z:0}
      normal=across(zero,f,right?-.19:-.51,right?-.19:.50,right?-.96:-.68)
      axis=across(zero,f,right?-.80:-.67,right?-.54:.26,right?.26:.70)
      const lift=q?1-q.down:0
      goal=across(a,f,right?.041:.057,(right?.041:-.045)-.037*lift,(right?.041:-.04)+.008*lift)
      // Preview can expire a tick before the live pluck enters the
      // window. Keep the prepared wrist without pressing a string early.
      if(kind==='guitar'){
        if(q)start.next=q.t
        else if(start.next>s.time-s.tune.at)goal=start.last
      }
    }
  }else if(stick){
    // Keep the stick above the last pad between notes. A brief gap in
    // the score lookahead must not send it towards a default drum.
    const now=s.time-s.tune.at
    const ready=start.tip||worldPoint([sign*.17,kind==='drums'?.82:1.02,.14],at)
    if(q&&q.t!==start.hit){
      start.hit=q.t;start.from=ready;start.on=now
      start.pad={...q.point,y:q.point.y-.045*(1-q.down)}
    }
    let tip=ready,lift=1
    if(start.pad){
      const t=now-start.hit
      lift=ease5(unit(Math.abs(t)/(t<0?.108:.12)))
      const next={...start.pad,y:start.pad.y+.045*lift}
      const progress=unit((now-start.on+dt)/Math.max(dt,start.hit-start.on))
      tip=mix(start.from,next,ease5(progress))
    }
    start.tip=tip
    const drum=kind==='drums',length=drum?.28:.29
    // Let a raised cymbal take the stick tip above the wrist. Point the
    // shaft out from the shoulder instead of abducting the whole arm.
    const h=.07+.021*lift-(drum?.16*unit((tip.y-p.y-.71)/.39):0)
    const lateral=(tip.z-p.z)*f.x-(tip.x-p.x)*f.z-sign*.19
    const r=drum?Math.max(-.135,Math.min(.135,lateral*.53)):0
    const d=Math.sqrt(length*length-h*h-r*r)
    normal=across({x:0,y:0,z:0},f,-.69*sign,-.72,0)
    axis=across({x:0,y:0,z:0},f,-.14*sign+r/length,.134-h*.72,.98)
    goal=across(tip,f,-r,h,-d)
    m.stick={...tip,instrument:kind}
  }else if(q){
    goal=q.point;normal={x:sign*f.z,y:0,z:-sign*f.x};axis={x:0,y:1,z:0}
  }
  if(q&&keys){start.until=s.time+.055;start.hover={...goal,y:goal.y+.009}}
  const speed=stick?5.8:strings?3.4:keys?1.57:seated?.92:2.6
  const distance=gap(goal,start.last)
  // The first scored drum can replace the ready position halfway through
  // lift-off. Carry the wrist through the transfer with the stick.
  start.last=entry<1&&!stick?goal:mix(start.last,goal,Math.min(1,dt*speed/Math.max(.00001,distance)))
  p[slot]=mix(start.origin,start.last,entry)
  p[slot].y+=.046*Math.sin(Math.PI*entry)
  if(stick){
    // During a transfer the tip must travel with the hand. Do not telescope
    // a stick to reach a new bar before the forearm has caught up.
    for(const k of ['x','y','z'])m.stick[k]+=p[slot][k]-goal[k]
  }
  m.keyed=entry;m.axis=axis;m.keyNormal=normal;m.pads={}
  if(seated&&!mouse)m.seatedKeys=true
  if(keys&&q)m.musicAim=axis
  m.fingers=stick?{thumb:.76,index:.58,middle:.72,ring:.78,pinky:.80}:
    {thumb:.21,index:.27,middle:.29,ring:.33,pinky:.37}
  if(strings){
    // Only a sounding string owns a fingertip. Fold the unused fingers
    // around the neck and let the picking index open on release.
    m.fingers=right?{thumb:.46,index:.33+.21*(q?.down||0),middle:.56,ring:.65,pinky:.68}:
      {thumb:.65,index:.48,middle:.51,ring:.54,pinky:.56}
  }
  if(stick||kind==='clap')return
  if(mouse&&right){
    const weight=unit(1-gap(p[slot],goal)/.035)
    m.pads.index={...deskPoint(pc,-5.726,.801,-1.378,s),weight}
    m.pads.middle={...deskPoint(pc,-5.731,.801,-1.403,s),weight}
    m.hover={thumb:{...deskPoint(pc,-5.674,.783,-1.351,s),weight:.53*weight},
      ring:{...deskPoint(pc,-5.716,.787,-1.427,s),weight},pinky:{...deskPoint(pc,-5.69,.778,-1.438,s),weight}}
    return
  }
  for(const r of rows){
    const digit=digits[r.finger-1]
    if(keys&&digit&&r.t>s.time-s.tune.at&&r.down===0){
      // Shape the approaching finger above its own key. The note still
      // owns the depression and only an actual press appears in pads.
      const lead=r.t-(s.time-s.tune.at)
      m.hover??={}
      const u=ease5(unit((.15-lead)/.13))
      m.hover[digit]??={...r.point,y:r.point.y-(r.finger===1?.045:.043)*u,weight:entry*u}
    }
    if(!digit||r.down<=0||m.pads[digit])continue
    const point=r.point
    // The finger is already just above the cap. Carry the hover offset
    // through the press so a partial attack cannot reset it to a fist.
    const attack=keys&&r.t>s.time-s.tune.at
    // On the shorter rig the loaded skin pad sits above its distal marker.
    const skin=point.seated?seatedKeySkin(s,n):small&&kind==='piano'&&rows.length>1&&digit==='thumb'?.002:0
    m.pads[digit]={x:point.x,y:point.y-skin-(attack?(r.finger===1?.045:.043)*(1-r.down):0),z:point.z,weight:desk?entry:r.down*entry,...(attack?{pressWeight:entry}:{})}
  }
  if(desk&&!m.pads.thumb){
    const space=keyPosition(' ',pc,s)
    space.z-=sign*.024;space.y+=seated?.014:.006
    if(seated){
      const rear=keyPosition('j',pc,s).x-space.x
      space.x+=Math.max(rear,Math.min(0,p[slot].x-.040-space.x))*(small?.65:.45)-(small?.005:.020)
      if(small)space.y+=.001
      if(q?.finger>1){
        const homeKey=home[q.finger-2]
        const near=q.point.x>homeKey.x+.028,slide=q.point.z-homeKey.z
        const wide=near&&!small&&Math.abs(slide)>.07,maxShift=wide?.077:.045
        space.z+=Math.max(-maxShift,Math.min(maxShift,slide))
        if(near)space.x-=wide?.006:small?.018:.025
        if(wide)space.y-=.004
      }
    }
    m.hover={thumb:{x:space.x,y:space.y,z:space.z,weight:seated?entry:.86*entry*unit((.119-gap(space,p[slot]))/.038)}}
  }
  if(desk){
    // Rest without depressing a key. Only the actual input goes in pads.
    m.hover??={}
    const active=q?.finger>1?q:seated&&preview?.finger>1?preview:null
    const origin=active&&home[active.finger-2]
    const shift=origin?Math.max(-.038,Math.min(.038,active.point.z-origin.z)):0
    const row=seated&&origin?Math.max(-.013,Math.min(.013,active.point.x-origin.x))*.55:0
    // The broader hand needs extra clearance at the middle knuckle on the far row.
    const far=!small&&seated&&origin&&active.point.x<origin.x-.03
    for(let i=0;i<4;i++){
      const digit=digits[i+1],cap=home[i]
      if(m.pads[digit])continue
      const z=cap.z+(far&&i===2?shift*.55:shift)
      const inner=home[0].z+sign*.023,outer=home[3].z-sign*.008
      const lift=far?(i===1?.013:i===2?.002:0):0
      m.hover[digit]={x:cap.x+(i===3?.009:far&&i===2?.011:0)+row,y:cap.y+(seated?.013:.0015)+lift,
        z:seated?Math.max(Math.min(inner,outer),Math.min(Math.max(inner,outer),z)):z,weight:entry}
    }
    if(preview){
      const digit=digits[preview.finger-1],point=preview.point
      if(!m.pads[digit]&&(!seated||!q))m.hover[digit]={x:point.x,y:point.y+(seated?.009:.002),z:point.z,weight:entry*preview.weight}
    }
    if(seated&&q?.point.preparing){
      const {x,y,z}=q.point
      m.hover[digits[q.finger-1]]={x:x+(q.finger===1?-.004:0),y:y+.009,z,weight:entry,pressWeight:entry}
    }
  }
}
function clear(h){
  if(h?.keyed==null)return
  delete h.pads;delete h.hover;delete h.keyed;delete h.axis;delete h.keyNormal
  delete h.fingers;delete h.stick;delete h.musicAim;delete h.seatedKeys
}
export function releaseKeys(p){
  const m=p.motor
  if(!m)return
  clear(m.left);clear(m.right)
  delete m.instrument;delete m.pedal
  if(p.gait)delete p.gait.keysPose
}
// Follow the played contact, with the eyes arriving ahead of the neck.
// Leave authored head channels and a chosen gaze entirely in charge.
function focusOnKeys(p,g,kind,notes,dt){
  const j=p.joints??={}
  let focus=g.keyFocus
  if(focus&&Object.keys(focus).some(k=>j[k]!==focus[k])){
    for(const k in focus)if(j[k]===focus[k])delete j[k]
    delete g.keyFocus;focus=null
  }
  if(!kind||p.face?.gaze){
    if(focus)for(const k in focus)delete j[k]
    delete g.keyFocus
    return
  }
  const strings=kind==='guitar'||kind==='bass'
  const aim=notes.find(q=>q.hand===(strings?'left':'right'))||notes.find(q=>q.hand!=='foot')
  if(!aim?.point)return
  if(!focus){
    if(['headYaw','headPitch','eyePitch','eyeYaw'].some(k=>j[k]!=null))return
    focus=g.keyFocus={headYaw:0,headPitch:0,eyeYaw:0,eyePitch:0}
  }
  const {x,y,z}=aim.point,dx=x-p.x,dz=z-p.z
  const direct=dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw)
  if(direct<.04)return
  const clamp=(x,a)=>Math.max(-a,Math.min(a,x))
  const yaw=clamp(Math.atan2(dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw),direct)*57.296,49)
  const eye=p.y+1.63-p.crouch-(p.motor.drop||0)
  const pitch=clamp((Math.atan2(y-eye,Math.hypot(dx,dz))-p.pitch)*57.296,63)
  const track=(key,want,rate)=>{
    const delta=(want-focus[key])*(1-Math.exp(-rate*dt))
    j[key]=focus[key]+=clamp(delta,dt*rate*15)
  }
  track('headPitch',pitch*.64,5)
  track('headYaw',yaw*.49,4)
  track('eyePitch',clamp(pitch-focus.headPitch,22),14)
  track('eyeYaw',clamp(yaw-focus.headYaw,25),14)
}
export function playHands(s,n,dt){
  const p=s.people[n],tune=s.tune
  let a=p.action
  const m=p.motor??={left:{},right:{}}
  const g=p.gait??={x:p.x,y:p.y,z:p.z,yaw:p.yaw,next:'left'}
  clear(m.left);clear(m.right)
  // Live app input can arrive while seated between type actions. Only the
  // operator of this desk follows it. A still pointer is not a fresh action.
  const at=seatPC(p)||(!p.seated&&!p.ground&&Math.sin(p.yaw)<-.85&&nearbyPC(p,.24,s))
  const pc=at||a?.pc||'leo',atDesk=!!at
  const egg=atDesk||a?.op==='type'?eggDesk(s,pc):null
  const row=egg&&s.pcs?.[pc],linux=row?.input==='linux'
  const gesture=linux&&row.gesture,pcActive=gesture?.by===n&&s.time>=gesture.at&&s.time<gesture.until
  if(atDesk&&(pcActive||!linux&&egg?.desk?.by===n)&&(!a||a.op==='idle')&&!p.away&&!p.asleep){
    const cursor=!linux&&egg.monitor?.mouse,k=!linux&&egg.monitor?.key
    const input=g.input??={on:0,t:0,until:0}
    const moved=cursor&&(cursor.down||input.cursor&&(cursor.x!==input.cursor.x||cursor.y!==input.cursor.y))
    if(cursor)input.cursor={x:cursor.x,y:cursor.y}
    if(moved||k&&k.until>s.time){
      if(input.until<=s.time)input.on=s.time
      input.until=s.time+.52
      if(moved)input.pointer=s.time+.48
    }
    if(pcActive){input.on=gesture.at;input.until=gesture.until;input.pointer=gesture.mouse?gesture.until:0}
    input.t=s.time
    if(s.time<input.until)a=input
  }else if(g.input)delete g.input
  const desk=(a?.op==='type'&&a.on!=null)||(!!a&&a===g.input)
  const live=tune&&!tune.over&&!tune.studio&&(tune.by===n||tune.players?.includes(n))
    &&(!a||a.op==='idle'||a.op==='perform')&&!p.away&&!p.asleep
  if(!live&&g.keyFocus)focusOnKeys(p,g,null,null,dt)
  if(!desk&&!live){
    delete g.keysPose;delete m.instrument;delete m.pedal
    return
  }
  const id=desk?pc:tune.id??tune.at
  if(g.keysPose?.id!==id||desk&&a.t===a.on)g.keysPose={id,since:s.time}
  const state=g.keysPose
  state.at=s.time
  const t=desk?a.t-a.on:s.time-tune.at
  const notes=desk?[]:playingFingers(s,n)
  if(!desk&&(!notes.length||state.kind==='drums')&&tune.notes?.length){
    // Start crossing the neck or keyboard before a distant first contact.
    // Sampling the same score ahead preserves its voice and finger choices.
    const ahead=playingFingers({tune,time:s.time+.105,people:s.people,instruments:s.instruments},n)
    for(const q of ahead)if(q.t>t+.115&&q.down===0&&!notes.some(v=>v.hand===q.hand&&(v.t!==q.t||q.role!=='key')))notes.push(q)
  }
  if(!desk&&!state.kind){
    const first=tune.notes?.find(e=>!e[6]?.studio&&!e[6]?.count&&(e[6]?.by||tune.by)===n)
    if(first){
      state.kind=first[4]||'piano'
      state.attack=Math.max(dt,Math.min(.28,first[0]-t+dt))
    }
  }
  const kind=desk?'desk':notes[0]?.instrument||state.kind
  if(!desk&&(!layouts[kind]||kind==='voice')){
    if(g.keyFocus)focusOnKeys(p,g,null,null,dt)
    delete m.instrument;delete m.pedal;return
  }
  state.kind=kind
  if(!desk)focusOnKeys(p,g,kind,notes,dt)
  // Only a typing action can borrow the desk chair. Following a live key
  // or pointer between standing commands must leave the feet planted.
  m.instrument=desk&&a===g.input&&!p.seated?'keyboard':kind
  const entry=ease5(unit((s.time-state.since+dt)/(desk?.31:state.attack||.28)))
  let mouse=false,preview=null
  if(desk){
    const k=keyboard(s,n,a,t,pc,egg,linux)
    const cursor=egg.monitor?.mouse
    if(linux)mouse=pcActive&&gesture.mouse
    else if(cursor&&egg.desk?.by===n){
      if(a.pointer>s.time)state.mouseUntil=a.pointer-a.on
      if(cursor.down||state.cursor&&(cursor.x!==state.cursor.x||cursor.y!==state.cursor.y))state.mouseUntil=t+.48
      state.cursor={x:cursor.x,y:cursor.y}
      mouse=!k&&t<state.mouseUntil
    }
    if(k)notes.push({point:k,down:unit(k.depth/.0035),finger:k.seated&&k.key==='0'&&!seatedKeySkin(s,n)?4:fingerFor(k.key),hand:k.hand})
    preview=!linux&&!a.keyClock&&!egg.desk?.doc?.typing?.seated&&keyboardPlan(s,n,a,t,pc,egg,p.seated==='computer'&&seatPC(p)===pc)
    if(k&&(!a.lastKey||Math.abs(a.lastKey.z-k.z)>.145))a.checkKeys=t
    if(k)a.lastKey=k
    const down=a.checkKeys!=null?unit(1-(t-a.checkKeys)/.47):0
    a.neck??=p.pitch
    a.neck+=Math.max(-dt*2,Math.min(dt*2,-.23-.46*down-a.neck))
    if(!p.face?.gaze)p.pitch=a.neck
  }
  if(kind==='piano'){
    state.pedals??=tune.notes.filter(e=>e[6]?.pedal&&!e[6].studio&&!e[6].count&&(e[4]||'piano')==='piano')
      .map(e=>[e[0]+e[2],e[0]+e[2]+e[6].pedal])
    const pedal=state.pedals.some(([start,end])=>t>=start&&t<end)
    m.pedal=worldPoint([.076,.078-(pedal?.009:0),.113],placement(s,kind,n))
  }else if(kind==='drums')m.pedal=notes.find(q=>q.hand==='foot')?.point||null
  else delete m.pedal
  for(const side of sides)perform(s,n,side,state,notes.filter(q=>q.hand===side),dt,entry,kind,desk,mouse,pc,
    preview?.hand===side?preview:null)
}
