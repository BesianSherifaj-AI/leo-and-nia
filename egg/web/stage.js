// Host inputs live in the worker. Only the library and Keep survive a restart.
import {enqueue,halt,jointLimits,move,snapPose} from './engine.js'
import {danceMoves} from './activities.js'
import {dances,emotes} from './places.js'
import {noRoom,floorAt} from './grid.js'

const ring={x:0,z:9.18,radius:1.18},names=['Leo','Nia'],sides=['left','right']
const parts=['leftHand','rightHand','leftFoot','rightFoot','head']
const motors=['walk','sidestep','turn','tilt','crouch','raise','pose','gaze','hold','salute','wave','rest','jump','dance','emote','body']
export const stageMoves=[...new Set(['wave','salute','dance','spin','jump',...danceMoves,...dances,...emotes,'rest'])]
const on=p=>!!p&&!p.away&&Math.hypot(p.x,p.z-ring.z)<=ring.radius+1e-6
const valid=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),rad=Math.PI/180
const require=(v,msg)=>{if(!v)throw Error(msg)}
const label=v=>{
  require(typeof v==='string'&&v.trim()&&v.length<=40&&!/[\u0000-\u001f\u007f]/.test(v),'Use a name of 1–40 characters.')
  return v.trim()
}
const find=(list,name)=>list.find(x=>x.name===name)
const sideOf=part=>part.startsWith('left')?'left':'right'
const palm=side=>side==='left'?'left':'hand'
const swap=side=>side==='left'?'right':'left'
const human=part=>part.replace(/(Hand|Foot)/,v=>' '+v.toLowerCase())

// Presets are only reached through an explicit host command. Never parse a wish here.
function preset(move){
  require(stageMoves.includes(move),'Choose a stage move.')
  if(['wave','salute','rest','jump'].includes(move))return {op:move}
  if(danceMoves.includes(move))return {op:'dance',moves:[{move,tenths:move==='spin'?20:13}]}
  if(emotes.includes(move))return {op:'emote',target:move}
  return {op:'dance',target:move==='dance'?'groove':move,amount:5}
}
function motor(step){
  const {op,amount,target,joint,moves,frames}=step
  require(motors.includes(op),'Choose a physical stage move.')
  if(op==='body'){
    require(Array.isArray(frames)&&frames.length&&frames.length<=24,'A movement takes 1–24 frames.')
    return {op,frames:frames.map(f=>{
      require(f&&typeof f==='object'&&!Array.isArray(f),'Choose a body frame.')
      const frame={joints:{}}
      for(const [key,value] of Object.entries(f.joints||{})){
        require(Object.hasOwn(jointLimits,key)&&valid(value,...jointLimits[key]),'Check joint names and limits.')
        frame.joints[key]=value
      }
      for(const [key,lo,hi] of [['time',.1,6],['turn',-360,360],['crouch',0,.8],['step',-1.5,1.5],['side',-1.5,1.5]]){
        if(f[key]===undefined)continue
        require(valid(f[key],lo,hi),'Check body frame '+key+'.')
        frame[key]=f[key]
      }
      if(f.jump===true)frame.jump=true
      return frame
    })}
  }
  if(op==='dance'&&moves!==undefined){
    require(Array.isArray(moves)&&moves.length&&moves.length<=12,'A dance takes 1–12 moves.')
    return {op,moves:moves.map(m=>{
      require(danceMoves.includes(m?.move)&&valid(m.tenths,3,30),'Check dance move and duration.')
      return {move:m.move,tenths:m.tenths}
    })}
  }
  const a={op}
  if(op==='pose'){
    require(Object.hasOwn(jointLimits,joint)&&typeof joint==='string','Choose a known joint.')
    a.joint=joint
  }
  const bounds={turn:[-360,360],walk:[-8,8],sidestep:[-8,8],tilt:[-90,90],gaze:[-103,103],
    pose:jointLimits[joint],hold:[.05,10],raise:[.6,1.97],crouch:[0,.8],dance:[3,20]}[op]
  if(bounds){
    require(valid(amount,...bounds)&&(!['walk','sidestep'].includes(op)||amount!==0),'Check the amount for '+op+'.')
    a.amount=amount
  }
  if(op==='dance'||op==='emote'||op==='raise'||target!=null&&['salute','wave'].includes(op)){
    require((op==='dance'?dances:op==='emote'?emotes:sides).includes(target),'Choose a target for '+op+'.')
    a.target=target
  }
  return a
}

const point=(x=0,y=0,z=0)=>({x,y,z})
const add=(a,b,k=1)=>point(a.x+k*b.x,a.y+k*b.y,a.z+k*b.z)
const sub=(a,b)=>add(a,b,-1)
const len=a=>Math.hypot(a.x,a.y,a.z)
const unit=a=>add(point(),a,1/(len(a)||1))
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z
// The local right/up/forward basis is its own inverse.
function turn(q,yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  return point(q.x*c+q.z*s,q.y,q.x*s-q.z*c)
}
const local=(p,q)=>turn(sub(q,p),p.yaw)
const world=(p,q)=>add(p,turn(q,p.yaw))
const poseKeys=['joints','pitch','crouch','feet','motor','hand','left','knees','elbows']
const transient=p=>Object.fromEntries(poseKeys.map(k=>[k,p[k]]))
// Body coordinates only. Faces, eye aim, speech, thoughts and possessions never enter a pose.
function capture(p,reflect=false){
  const sign=reflect?-1:1
  const flip=q=>({...q,x:q.x*sign}),at=q=>flip(local(p,q))
  const frame={pitch:p.pitch,crouch:p.crouch,joints:{},feet:{},knees:{},elbows:{},motor:{}}
  for(const [k,v] of Object.entries(p.joints||{})){
    if(!Object.hasOwn(jointLimits,k)||k.startsWith('eye'))continue
    const key=reflect?k.replace(/^(left|right)/,swap):k
    frame.joints[key]=k.endsWith('Yaw')?sign*v:v
  }
  for(const k of ['turn','shift','lean','drop','drive','close'])frame.motor[k]=(p.motor?.[k]||0)*(['turn','shift'].includes(k)?sign:1)
  for(const side of sides){
    const src=reflect?swap(side):side,f=p.feet[src],h=p.motor?.[src]
    frame[palm(side)]=at(p[palm(src)])
    frame.feet[side]={...f,...at(f),yaw:sign*wrap(f.yaw-p.yaw)}
    for(const k of ['knees','elbows'])if(p[k]?.[src])frame[k][side]=at(p[k][src])
    if(h)frame.motor[side]={curl:{...h.curl},spread:h.spread,...(h.normal?{normal:flip(turn(h.normal,p.yaw))}:{})}
  }
  return frame
}
function applyPose(p,frame){
  const j=p.joints||{},motor=p.motor
  p.crouch=frame.crouch;p.pitch=frame.pitch;p.joints={...frame.joints}
  for(const k of ['eyeYaw','eyePitch'])if(k in j)p.joints[k]=j[k]
  p.motor={...motor,...frame.motor};p.feet={};p.knees={};p.elbows={}
  for(const side of sides){
    const foot=frame.feet[side],hand=frame.motor[side]
    p.feet[side]={...foot,...world(p,foot),yaw:wrap(p.yaw+foot.yaw)}
    for(const k of ['knees','elbows'])if(frame[k][side])p[k][side]=world(p,frame[k][side])
    p[palm(side)]=world(p,frame[palm(side)])
    if(hand)p.motor[side]={...motor[side],...hand,curl:{...hand.curl},...(hand.normal?{normal:turn(hand.normal,p.yaw)}:{})}
  }
}

// Exact critically damped spring. Retargets keep velocity, even on a slow host connection.
function spring(g,goal,dt){
  const w=22,e=Math.exp(-w*dt),d=sub(g.point,goal),a=add(g.velocity,d,w)
  g.point=add(goal,add(d,a,dt),e)
  g.velocity=add(point(),add(g.velocity,a,-w*dt),e)
  return g.point
}
function gripPoint(p,part){
  if(part==='head')return point(p.joints?.headYaw||0,p.joints?.headPitch||0)
  const side=sideOf(part)
  return part.endsWith('Hand')?p[palm(side)]:p.feet[side]
}
// Project a dragged endpoint to its two-link reach and solve the pole on the bend circle.
function pull(p,g,dt){
  const arm=g.part.endsWith('Hand'),side=sideOf(g.part),sign=side==='left'?-1:1
  const goal=g.returning?gripPoint(p,g.part):add(g.start,g.offset)
  if(g.part==='head'){
    if(!g.returning){
      const v=turn(g.offset,p.yaw)
      goal.x=g.start.x+v.x*150;goal.y=g.start.y+v.y*120-v.z*65
    }
    const x=clamp(goal.x,...jointLimits.headYaw),y=clamp(goal.y,...jointLimits.headPitch)
    const q=spring(g,point(x,y),dt)
    p.joints={...p.joints,headYaw:clamp(q.x,...jointLimits.headYaw),headPitch:clamp(q.y,...jointLimits.headPitch)}
    return x!==goal.x||y!==goal.y?'Neck limit':''
  }
  const m=p.motor,j=p.joints||{},length=arm?.29:.403
  const pitch=(j.torsoPitch||0)*rad-(m.lean||0),twist=(j.torsoYaw||0)*rad+(m.turn||0)
  const socket=arm?turn(point(sign*.21,.925+.49*Math.cos(pitch),-.49*Math.sin(pitch)),twist):point(sign*.103,.91)
  // turn() reflects the forward axis. The torso frame here is still local.
  if(arm)socket.z*=-1
  socket.x+=m.shift||0;socket.y-=p.crouch+(m.drop||0)
  const offset=arm?0:.104,aim=local(p,goal)
  aim.y+=offset
  const safe=q=>{
    q.y=Math.max(q.y,offset)
    if(arm){
      const near=Math.abs(q.z-socket.z)<.19&&q.y<socket.y+.4
      if(near)q.x=sign*Math.max(.25,sign*q.x)
      q.z=Math.max(q.z,socket.z-.32)
    }else{
      q.x=sign*clamp(sign*q.x,.055,.57)
      q.y=Math.min(q.y,socket.y+.1)
      q.z=clamp(q.z,-.45,.73)
    }
    const v=sub(q,socket),d=len(v),axis=d>1e-6?unit(v):point(0,-1)
    const end=add(socket,axis,clamp(d,arm?.18:.31,2*length))
    end.y=Math.max(offset,end.y)
    return end
  }
  const target=safe({...aim}),wanted=world(p,add(target,point(0,-offset)))
  const q=safe(add(local(p,spring(g,wanted,dt)),point(0,offset)))
  const axis=unit(sub(q,socket)),d=len(sub(q,socket))
  const pole=arm?point(.64*sign,-.98,-.7):point(sign*.1,0,1)
  const bend=unit(add(pole,axis,-dot(pole,axis)))
  const hinge=add(add(socket,axis,d*.5),bend,Math.sqrt(Math.max(0,length**2-d*d/4)))
  const k=arm?'elbows':'knees'
  p[k]={...p[k],[side]:world(p,hinge)}
  const end=world(p,add(q,point(0,-offset)))
  if(arm)p[palm(side)]=end
  else p.feet={...p.feet,[side]:{...p.feet[side],...end,support:end.y<=p.y+.002?1:0,roll:0,pivot:0}}
  return len(sub(aim,target))>.002?(arm?'Arm reach or body contact':'Leg reach or floor'):''
}

export function createStage(s,life,notify=()=>{},now=()=>performance.now()/1000){
  const book=s.stageControls??={people:{},poses:[],routines:[]}
  const controls={}
  for(const n of names){
    const saved=book.people[n]??={}
    if(saved.keep)saved.keep={...ring}
    // A save can land between two ticks. Undo an expired host overlay before
    // the first picture, including a frozen joint that would otherwise stick.
    if(saved.restore&&s.people[n]){
      const {joints,crouch,pitch}=saved.restore
      Object.assign(s.people[n],{joints,crouch,pitch})
      snapPose(s,n)
    }
    delete saved.restore
    controls[n]={saved,limit:''}
  }
  const available=n=>!!(s.people[n]&&s.minds[n])
  const targets=(who,release=false)=>{
    require(who==='both'||names.includes(who),'Choose Leo, Nia or both.')
    const list=who==='both'?names:[who]
    if(!release)for(const n of list)require(available(n),n+' is not here.')
    return list
  }
  const holding=c=>!!(c.drive||c.grab&&!c.grab.returning||c.frozen||c.mirror||c.run)
  const active=()=>names.some(n=>{
    const c=controls[n]
    return c.saved.keep||c.grab||holding(c)
  })
  function status(n){
    const p=s.people[n],c=controls[n],keep=!!c.saved.keep
    const grab=c.grab&&!c.grab.returning?c.grab.part:''
    return {on:on(p),keep,frozen:!!c.frozen,mirror:c.mirror?.name||'',pull:grab,
      override:keep||holding(c),move:c.run?.title||(c.drive?'Moving':''),limit:c.limit}
  }
  function describe(n){
    if(!names.includes(n)||!available(n))return ''
    const q=status(n),words=[]
    if(q.keep)words.push('The host has enabled Keep here. You cannot leave this stage until the host releases you.')
    if(q.frozen)words.push('The host is holding your body in a pose.')
    if(q.pull)words.push('The host is pulling your '+human(q.pull)+'.')
    if(q.mirror)words.push('The host is mirroring '+q.mirror+' through your body.')
    if(q.move)words.push('The host is directing your movement ('+q.move+').')
    if(q.limit)words.push(q.limit+'.')
    return (q.on?'You are on the terrace stage. ':'')+words.join(' ')+(q.override?' Your thoughts, feelings and words are yours.':'')
  }
  function note(n,text){if(available(n))notify(n,text)}
  function uncover(n){
    const c=controls[n],p=s.people[n]
    if(c.base&&p===c.person)Object.assign(p,c.base)
    c.base=null
    if(!c.run)delete c.saved.restore
  }
  function cover(n){
    const c=controls[n],p=c.person=s.people[n]
    c.base=transient(p)
    c.saved.restore=c.run?.start||{joints:p.joints,crouch:p.crouch,pitch:p.pitch}
  }
  function stop(n,release=false){
    const c=controls[n],p=s.people[n]
    uncover(n)
    if(p&&(c.drive||c.mirror||c.run))p.walk=0
    if(c.run?.start&&p===c.person){
      Object.assign(p,c.run.start)
      snapPose(s,n)
    }
    c.drive=c.grab=c.frozen=c.mirror=c.run=null;c.limit=''
    delete c.saved.restore
    if(release)delete c.saved.keep
  }
  function disconnect(){
    for(const n of names){
      const c=controls[n]
      if(c.drive||c.grab){stop(n);note(n,'The host controller disconnected and let go.')}
    }
  }
  // Reserve the marks as a pair, so swapping sides never displaces a bystander.
  function positions(list){
    const others=Object.entries(s.people).filter(([k,q])=>!list.includes(k)&&!q.away).map(([,q])=>q)
    const marks={}
    for(const n of list){
      const x0=n==='Leo'?-.59:.59
      for(let i=0;i<64;i++){
        const a=i*2.4,r=.21*Math.sqrt(i),x=x0+r*Math.sin(a),z=ring.z+r*Math.cos(a)
        if(!on({x,z})||noRoom(s,x,z,0)||floorAt(s,x,z,0)>.01)continue
        if(others.some(q=>Math.hypot(x-q.x,z-q.z)<.6)||s.things.some(q=>q.big&&Math.hypot(x-q.x,z-q.z)<q.big*.42+.22))continue
        others.push(marks[n]={x,z});break
      }
      require(marks[n],'Clear a little space on the stage first.')
    }
    return marks
  }
  function bring(n,at){
    stop(n)
    const p=s.people[n]
    halt(s,n)
    for(const t of s.things)if(t.rider===n)t.rider=null
    Object.assign(p,at,{y:0,yaw:Math.PI,pitch:-.08,crouch:0,joints:{},vy:0,air:false,ground:false,
      ride:null,seated:null,seatAnchor:null,seatContact:null,sitProgress:0,away:false,asleep:false})
    snapPose(s,n)
    if(s.minds[n].doing){s.minds[n].doing.sent=undefined;s.minds[n].doing.here=false}
    note(n,'The host moved you to the terrace stage.')
  }
  function steps(raw){
    require(Array.isArray(raw)&&raw.length&&raw.length<=24,'Choose 1–24 steps.')
    let frames=0
    return raw.map(a=>{
      require(a&&typeof a==='object'&&!Array.isArray(a),'Choose a movement or saved pose.')
      if(a.pose!=null){
        const pose=label(a.pose),seconds=a.seconds??1
        require(find(book.poses,pose),'Choose a saved pose.')
        require(valid(seconds,.1,10),'Hold a pose for 0.1–10 seconds.')
        return {pose,seconds}
      }
      const k=motor(a.move!==undefined?preset(a.move):a)
      frames+=k.frames?.length||0
      require(frames<=48,'Use at most 48 body frames per routine.')
      return k
    })
  }
  function library(op,data,list){
    const name=label(data.name),pose=op.endsWith('Pose'),rows=pose?book.poses:book.routines
    const old=find(rows,name)
    if(op.startsWith('delete')){
      require(old,'Choose a saved entry.')
      if(pose)require(!book.routines.some(r=>r.steps.some(a=>a.pose===name)),'A saved routine still uses this pose.')
      rows.splice(rows.indexOf(old),1);return
    }
    require(old||rows.length<32,'Remove an older entry first. The limit is 32.')
    const row=pose?{name,frames:Object.fromEntries(list.map(n=>[n,capture(s.people[n])]))}:{name,steps:steps(data.steps)}
    if(old)rows[rows.indexOf(old)]=row
    else rows.push(row)
  }
  const fromPose=(row,n)=>row.frames[n]||Object.values(row.frames)[0]
  function run(n,items,title){
    stop(n)
    const c=controls[n],p=c.person=s.people[n]
    // Use the normal engine compiler without putting host commands into the resident's queue.
    const scratch={...p,queue:[]},view={...s,people:{...s.people,[n]:scratch}}
    const plan=items.map(a=>{
      if(a.pose)return {frame:fromPose(find(book.poses,a.pose),n),time:a.seconds}
      enqueue(view,n,[a])
      const action=scratch.queue.pop()
      action.stage={}
      return {action}
    })
    c.run={plan,title,start:{joints:{...p.joints},crouch:p.crouch,pitch:p.pitch}}
    c.saved.restore=c.run.start
    note(n,'The host started a physical override ('+title+').')
  }
  function command(op,data={}){
    require(data&&typeof data==='object'&&!Array.isArray(data),'Choose stage controls.')
    const list=targets(data.who,op==='release')
    const {x,y,z,part,turn:spin}=data
    if(['savePose','saveRoutine','deletePose','deleteRoutine'].includes(op))return library(op,data,list)
    if(op==='bring'||op==='keep'){
      const need=list.filter(n=>op==='bring'||!on(s.people[n])),marks=positions(need)
      for(const n of list){
        if(marks[n])bring(n,marks[n])
        if(op==='keep'&&!controls[n].saved.keep){
          controls[n].saved.keep={...ring}
          note(n,'The host enabled Keep here. You cannot leave the stage until released.')
        }
      }
      return
    }
    if(op==='move'||op==='routine'){
      const items=steps(op==='routine'?find(book.routines,label(data.name))?.steps:data.steps??[{move:data.move}])
      const title=op==='routine'?'Routine':items.length>1?'Sequence':data.move||data.steps?.[0]?.move||items[0].op||'Saved pose'
      for(const n of list)run(n,items,title)
      return
    }
    let row
    if(op==='pose'){row=find(book.poses,label(data.name));require(row,'Choose a saved pose.')}
    if(op==='mirror'){
      require(list.length===1,'Choose just the follower.')
      const leader=names.find(n=>n!==list[0])
      require(available(leader)&&!s.people[leader].away&&!controls[leader].mirror,'Choose a present partner who is not mirroring.')
    }
    if(op==='drive')require([x,z,spin].every(v=>valid(v,-1.000001,1.000001)),'Use drive axes between -1 and 1.')
    if(op==='pull'){
      require(parts.includes(part)&&[x,y,z].every(v=>valid(v,-4,4)),'Choose a limb and a finite pull offset within 4 metres.')
      for(const n of list)if(part.endsWith('Hand')){
        const p=s.people[n]
        require(!p.brace&&!(part==='leftHand'?p.heldLeft:p.held),'Free the '+human(part)+' first.')
      }
    }
    for(const n of list){
      const c=controls[n],p=s.people[n]
      switch(op){
        case 'release':case 'thaw':{
          const change=holding(c)||op==='release'&&c.saved.keep
          stop(n,op==='release')
          if(change)note(n,c.saved.keep?'The host stopped directing your body. Keep here is still on.':'The host released all stage controls on your body.')
          break
        }
        case 'drive':
          if(!x&&!z&&!spin){if(c.drive){stop(n);note(n,'The host stopped moving you.')}break}
          if(!c.drive){stop(n);note(n,'The host is moving or turning your body.')}
          c.drive={x,z,spin,until:now()+.35}
          break
        case 'pull':
          if(c.grab?.part!==part||c.grab.returning){
            stop(n)
            const start={...gripPoint(p,part)}
            c.grab={part,start,point:start,velocity:point()}
            note(n,'The host is pulling your '+human(part)+'. Your voice and thoughts are free.')
          }
          c.grab.offset=point(x,y,z);c.grab.until=now()+.85
          break
        case 'drop':
          if(c.grab&&!c.grab.returning){
            c.grab.returning=true;c.grab.remaining=.38;c.limit=''
            note(n,'The host let go of your '+human(c.grab.part)+'.')
          }
          break
        case 'freeze':case 'pose':{
          const frame=row?fromPose(row,n):capture(p)
          stop(n);c.frozen=frame
          note(n,'The host is holding your body in a pose. Your expression and voice are free.')
          break
        }
        case 'mirror':{
          const name=names.find(k=>k!==n),q=s.people[name]
          stop(n);c.mirror={name,x:q.x,z:q.z}
          note(n,'The host is using your body to mirror '+name+'. Your expression and voice are free.')
          break
        }
        default:throw Error('Unknown stage control.')
      }
    }
  }

  // Only park a motor during a whole-body override. The ordinary motor, its
  // queue and the resident's thinking loop keep running during a limb grab.
  function before(dt){
    const t=now()
    for(const n of names){
      const c=controls[n],p=s.people[n]
      uncover(n)
      if(!available(n)){stop(n,true);continue}
      if(c.drive?.until<t){stop(n);note(n,'The host movement control ended.')}
      if(c.grab?.until<t&&!c.grab.returning)command('drop',{who:n})
      if(c.mirror&&(!available(c.mirror.name)||s.people[c.mirror.name].away)){
        stop(n);note(n,'Your partner is gone. Mirroring stopped.')
      }
      if(!c.frozen&&!c.mirror&&!c.drive&&!c.run)continue
      c.person=p
      c.park={action:p.action,queue:p.queue,lower:p.lower,offer:p.offer}
      p.action=null;p.queue=[];p.lower=null;p.offer=null
      if(c.drive||c.mirror){
        let dx,dz
        if(c.drive){
          const {x,z,spin}=c.drive,d=dt*1.45/Math.max(1,Math.hypot(x,z))
          dx=x*d;dz=z*d;p.yaw=wrap(p.yaw+spin*dt*2.6)
        }else{
          const a=c.mirror,q=s.people[a.name]
          dx=a.x-q.x;dz=q.z-a.z;a.x=q.x;a.z=q.z
          // Match a step, never copy a teleport through the walls.
          const f=Math.min(1,dt*4/Math.max(.00001,Math.hypot(dx,dz)))
          dx*=f;dz*=f;p.yaw=wrap(-q.yaw)
        }
        c.limit=move(s,n,dx,dz)?'':p.touch||'Movement blocked'
      }
      const task=c.run?.plan[0]
      if(task?.action){
        if(task.running)p.action=task.running
        else p.queue=[task.action]
        // These two legacy motors award a mood bonus on completion. A host
        // performance gives no evidence of what the resident feels.
        if(['dance','emote'].includes(task.action.op))task.mood={...s.minds[n].mood}
      }
    }
  }
  // Engine hook after body IK, before attachments, contacts, senses and gravity on props.
  function resolve(dt){
    for(const n of names){
      const c=controls[n],p=s.people[n]
      if(!available(n))continue
      const task=c.run?.plan[0]
      if(c.park){
        if(task?.action){
          task.running=p.action
          const result=task.action.stage
          if(result.ok!==undefined){
            if(task.mood)Object.assign(s.minds[n].mood,task.mood)
            if(!result.ok)c.failure=result.why||'Movement failed'
            c.run.plan.shift()
          }
        }
        Object.assign(p,c.park);c.park=null
      }
      if(c.mirror||!c.grab&&!c.frozen&&!task?.frame)continue
      cover(n)
      if(c.grab){
        const limit=pull(p,c.grab,dt)
        if(!c.grab.returning)c.limit=limit
      }else{
        applyPose(p,c.frozen||task.frame)
        if(task?.frame&&(task.time-=dt)<=1e-6)c.run.plan.shift()
      }
    }
    // Resolve the leader first even when the follower precedes them in the cast.
    for(const n of names){
      const c=controls[n]
      if(!c.mirror)continue
      const p=s.people[n],q=s.people[c.mirror.name]
      // Follow the same ballistic arc over the common terrace floor.
      if(on(p)&&on(q)&&!p.ride&&!q.ride&&!p.seated&&!q.seated&&q.y<1.4){
        p.y=q.y;p.vy=q.vy;p.air=q.air
      }
      p.yaw=wrap(-q.yaw)
      cover(n);applyPose(p,capture(q,true))
    }
  }
  function step(dt){
    for(const n of names){
      const p=s.people[n],c=controls[n]
      if(!available(n))continue
      // The worker calls step in finally, even if a simulation extension failed.
      if(c.park){Object.assign(p,c.park);c.park=null;stop(n)}
      if(c.run&&(c.failure||!c.run.plan.length)){
        const why=c.failure
        stop(n);c.failure=null
        if(why){c.limit=why;note(n,'The host move stopped. '+why)}
        else note(n,'The host move ended.')
      }
      if(c.grab?.returning&&(c.grab.remaining-=dt)<=0)stop(n)
      // Walking and route planning check the ring in engine.blocked. This
      // also catches a vehicle, a portal or a second host window teleport.
      if(c.saved.keep&&(!on(p)||p.ride)){
        const d=Math.max(.001,Math.hypot(p.x,p.z-ring.z)),r=Math.min(1,(ring.radius-.01)/d)
        bring(n,{x:p.x*r,z:ring.z+(p.z-ring.z)*r})
        c.limit='The host’s Keep here boundary stopped this movement'
        note(n,c.limit+'.')
      }
    }
  }
  const host=()=>({poses:book.poses.map(r=>r.name),routines:book.routines.map(r=>r.name)})
  const summary=()=>({people:Object.fromEntries(names.filter(available).map(n=>[n,status(n)]))})
  return {command,active,before,resolve,step,disconnect,public:summary,host,describe}
}
