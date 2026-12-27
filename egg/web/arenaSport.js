import {siteOf} from './places.js'
import {highGuard,guardContact,gloveSpace,guardDepth} from './motion/guard.js'
// Only the submitted combination and its optional one-shot condition can initiate a technique.
import {sightLine,eyePoint} from './senses.js'
import {applyImpulse,requestRise} from './touch.js'
import {distance,ok,fail,point,notice,sparring} from './arenaMatch.js'
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v))
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const hands=['left','hand'],actions={boxing:['jab','cross','hook'],wrestling:['push'],fencing:['thrust','sweep'],duel:[]}
const defense=['rest','feint','duck','left','right','back','hold']
const easing=t=>t*t*(3-2*t)
export function plan(s,m,i,args){
  const [stance,range,guard,tempo,sequence,when,test,reaction]=args
  const moves=sequence?.split(',')||[],legal=[...defense,...actions[m.game]]
  if(!['orthodox','southpaw'].includes(stance)||!(+range>=.6&&+range<=3)||!['high','body','open'].includes(guard)||!(+tempo>=40&&+tempo<=150)||!moves.length||moves.length>8||!moves.every(t=>legal.includes(t)))return fail('Plan: orthodox/southpaw, range 0.6–3 m, high/body/open, 40–150 bpm, up to 8 comma-separated moves: '+legal.join(', ')+'.')
  if(args.length!==5&&(args.length!==8||when!=='if'||!['open','near','tired','attack'].includes(test)||!legal.includes(reaction)))return fail('Optional rule: if open/near/tired/attack MOVE.')
  const f=m.fighters[i]
  Object.assign(f,{stance,range:+range,guard,tempo:+tempo,moves,test:test||'',reaction:reaction||'',t:0,index:0,hit:false,previous:null,tech:''})
  return ok('Your '+moves.join(', ')+' plan is set. Stop or replace it at any time.')
}
function offset(p,r,y,d){
  const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw)
  return {x:p.x+r*cs+d*sn,y:p.y+y-p.crouch,z:p.z+r*sn-d*cs}
}
function zones(p){
  return [[offset(p,0,1.30,0),.207,'chest'],[offset(p,0,1.065,0),.177,'body'],[offset(p,0,1.59,.025),.153,'headgear']]
}
function open(p){
  return hands.every(k=>p[k].y<p.y+1.02-p.crouch||distance(p[k],p)<.13)
}
function reaction(s,m,i,d,f,q){
  if(!f.test)return false
  if(f.test==='tired')return f.fatigue>.55
  if(!sightLine(s,m.players[i]).sees(eyePoint(s,m.players[1-i]),m.players[1-i]))return false
  if(f.test==='near')return d<1
  return f.test==='open'?open(q):hands.some(k=>distance(q[k],q)>.42&&q[k].y>q.y+1)
}
export function fighter(){
  return {moves:[],t:0,index:0,fatigue:0,breath:0,tension:0,guard:'open',tech:'',blade:0}
}
export function stopPlan(f){
  f.moves=[];f.test='';f.tech='';f.guard='open';f.blade=0;f.previous=null;f.t=0
}
const eligible=p=>p&&!p.fall&&!p.ground&&!p.seated&&!p.ride&&!p.air&&!p.held&&!p.heldLeft&&!p.asleep&&!p.away
// Run before the shared hand IK, so reach limits and the other person's skin still win.
export function sportPose(s,n,p,dt,k){
  const m=s.arena?.match
  if(!m?.fighters||m.phase!=='play')return
  const i=m.players.indexOf(n)
  if(i<0)return
  const f=m.fighters[i],other=m.players[1-i],q=s.people[other]
  if(p.fall?.phase==='down'&&p.fall.cause==='push'&&(p.fall.time+=dt)>.58)requestRise(p)
  if(!eligible(p)||!eligible(q)||p.action||p.goals||distance(p,siteOf(s))>4.25||distance(q,siteOf(s))>4.25){
    if(f.tech&&eligible(p)&&!p.action)p.crouch=0
    stopPlan(f);return
  }
  if(m.prep?.seat===i){
    const {u,w,time}=m.prep,t=easing(clamp((time-.22)/.28))
    const a=Math.atan2(u,-w)-p.yaw
    p.yaw+=clamp(Math.atan2(Math.sin(a),Math.cos(a)),-dt*6,dt*6)
    p.motor.lean+=.115*t
    p.goals={right:{...offset(p,.235*(1-t),.948+.25*t,.11+.39*t),palm:'up',ease:.12,fingers:[.52,.5,.55,.54,.58]}}
    return
  }
  const d=distance(p,q)
  const high=m.game==='boxing'&&f.guard==='high'
  if(!f.tech&&f.index<f.moves.length){
    f.tech=f.moves[f.index++];f.t=0;f.hit=false;f.previous=null;f.limit=1;f.approach=0
    if(high)f.startFlex=p.crouch
    if(reaction(s,m,i,d,f,q)){f.tech=f.reaction;f.test=''}
  }
  if(!f.tech)return
  const tech=f.tech,rest=tech==='rest',t=clamp(f.t*f.tempo/60)
  const beat=easing(clamp((t-.13)/.37))*easing(clamp((1-t)/.39))
  const lead=f.stance==='southpaw'?1:-1,side=tech==='cross'?-lead:lead
  const attack=actions[m.game].includes(tech)
  const a=Math.atan2(q.x-p.x,p.z-q.z),turn=Math.atan2(Math.sin(a-p.yaw),Math.cos(a-p.yaw))
  p.yaw+=clamp(turn,-dt*5,dt*5)
  let advance=rest||tech==='hold'?0:clamp((d-f.range)*5,-1.15,1.45)
  if(tech==='back')advance=-1.45*beat
  const step=tech==='left'?-1.3*beat:tech==='right'?1.3*beat:0
  if(step||advance)k.move(s,n,dt*(advance*Math.sin(a)+step*Math.cos(a)),dt*(step*Math.sin(a)-advance*Math.cos(a)))
  const guarding=high&&!rest
  // Settle from the current knee bend, including a replacement plan.
  // Rise before release so the torso doesn't yank both palms upward.
  let flex=guarding?guardDepth:.045
  if(high){
    flex+=((f.startFlex??flex)-flex)*(1-easing(clamp(f.t/.2)))
    if(f.index===f.moves.length)flex*=easing(clamp((60/f.tempo-f.t)/.2))
  }
  p.crouch=flex+(m.game==='fencing'?.038:0)+(tech==='duck'?.29*beat:0)
  const recoil=f.hit?easing(clamp((s.time-f.last.at)/.16)):0
  const pulse=attack?beat*(1-recoil):tech==='feint'?.48*beat:0
  // The motor pose is recomputed by stride each tick. Leave saved joint wishes untouched.
  p.motor.lean+=(m.game==='fencing'?.145:.105)*pulse
  if(!guarding)p.motor.advance=(p.motor.advance||0)+.044*pulse
  p.motor.turn=(p.motor.turn||0)-side*(tech==='cross'?.31:.18)*pulse
  const incoming=m.fighters[1-i].last
  if(incoming&&!incoming.blocked){
    const age=clamp((s.time-incoming.at)/.36)
    p.motor.lean-=Math.sin(age*pi)*Math.min(.105,incoming.force*.00085)
  }
  const weight=clamp(1-.42*f.fatigue-.17*f.breath)
  f.blade=m.game==='fencing'?.55:0;f.side=side<0?'left':'hand'
  f.extending=attack&&t>.125&&t<.62
  f.effort=rest?0:clamp(.2+.27*Math.abs(advance)+.23*Math.abs(step)+pulse*.67*f.tempo/80)
  const goals={}
  const guard=guarding&&highGuard(s,n,lead,pulse,dt)
  for(const sign of [-1,1]){
    const use=sign===side||tech==='push'
    const u=use?Math.min(f.limit,pulse)*(.88+.12*weight):0
    const low=rest||f.guard==='open'
    const h=low?(f.blade?1.01:.97):f.guard==='body'?1.25:f.blade?1.26:1.49
    let r=sign*(low?.25:.13),v=low?(f.blade?.22:.18):f.blade?.17:.253
    if(tech==='hook'||tech==='sweep')r+=sign*.20*Math.sin(pi*t*2)*beat
    const reach=.585
    const target=guard?offset(p,r*.41,1.225,reach):offset(p,r*(1-(tech==='push'?.18:.59)*u),h+(1.225-h)*u,v+(reach-v)*u)
    if(guard)guard(goals,sign,target,u)
    // Stop the padding at the first surface, even while the arm is still extending.
    const blade=use?f.blade:0
    const end=tip(target,p.yaw,blade)
    for(const [zone,radius] of [...zones(q),...[q.hand,q.left].map(v=>[v,.102])]){
      const length=gap(end,zone),diff=radius+(blade?.06:tech==='push'?.057:.105)-length
      if(diff<=0||length<.0001)continue
      for(const axis of ['x','y','z']){
        const delta=(end[axis]-zone[axis])*diff/length
        target[axis]+=delta;end[axis]+=delta
      }
    }
    goals[sign<0?'left':'right']={...target,palm:tech==='push'?'forward':'in',ease:.13,fingers:Array(5).fill(tech==='push'?.2:.94)}
  }
  p.goals=goals
  f.t+=dt*(.76+.24*weight)
}
const pi=Math.PI
export function tip(h,yaw,blade){return {x:h.x+Math.sin(yaw)*blade,y:h.y,z:h.z-Math.cos(yaw)*blade}}
function sweep(a,b,c){
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z
  const t=clamp(((c.x-a.x)*x+(c.y-a.y)*y+(c.z-a.z)*z)/(x*x+y*y+z*z||1))
  return gap({x:a.x+x*t,y:a.y+y*t,z:a.z+z*t},c)
}
function contact(s,m,i,dt,k){
  const n=m.players[i],o=m.players[1-i],f=m.fighters[i],p=s.people[n],q=s.people[o]
  if(!f.tech||!eligible(p)||!eligible(q))return
  const b=tip(p[f.side],p.yaw,f.blade),a=f.previous
  f.previous=b
  if(!a||!f.extending||f.hit)return
  const d=distance(p,q)||1,dx=(q.x-p.x)/d,dz=(q.z-p.z)/d
  const speed=((b.x-a.x)*dx+(b.z-a.z)*dz)/dt
  if(speed<.08)return
  f.approach=Math.max(speed,(f.approach||0)*.9)
  const pad=f.blade?.06:f.tech==='push'?.057:.105
  const hit=[[q.hand,.102,'glove'],[q.left,.102,'glove'],...zones(q)].find(([v,r,part])=>
    sweep(a,b,v)<=(part==='glove'&&m.game==='boxing'?gloveSpace+1e-6:r+pad+.008))
  if(!hit)return
  if(f.tech==='push'&&gap(p[f.side==='left'?'hand':'left'],hit[0])>hit[1]+.089)return
  f.hit=true;f.limit=clamp((distance(p,b)-f.blade-.18)/.39)
  const place=hit[2],blocked=place==='glove'||place==='headgear'
  const force=Math.round(Math.min(390,Math.max(speed,f.approach||0)*82)*(1-.42*f.fatigue))
  const push=f.tech==='push'
  const impulse=(push?Math.min(145,force*.64+21):force*.104)*(blocked?.33:1)
  f.last={at:s.time,place,force,blocked,tech:f.tech,speed,impulse}
  if(!blocked||place==='glove')applyImpulse(s,o,{x:dx*impulse,z:dz*impulse})
  if(push&&!blocked){
    const shove=Math.min(.18,impulse*.0018)
    m.fighters[1-i].drift={x:dx*shove,z:dz*shove}
  }
  const why=f.tech+' · '+place+' · '+force+' N estimated'
  if(!blocked&&!push&&force>=18)point(s,m,i,force>=145&&place==='chest'?2:1,why)
  else notice(s,m,n+' '+why+(blocked?' · protected':''),'pad')
}
// The IK solver bounds the bare palm. The thicker glove has its own contact surface.
export function padContact(s,n){
  const m=s.arena?.match,i=m?.players.indexOf(n)??-1
  if(i<0||m.phase!=='play'||!m.fighters)return
  const p=s.people[n],q=s.people[m.players[1-i]],f=m.fighters[i]
  if(!eligible(p)||!eligible(q))return
  if(!f.tech){
    if(m.game==='boxing'&&(p.motor.left.returning||p.motor.right.returning))guardContact(s,n,m.players[1-i])
    return
  }
  for(const key of hands){
    const blade=f.side===key?f.blade:0,h=p[key],end=tip(h,p.yaw,blade)
    for(const [v,r] of [...zones(q),[q.hand,.10],[q.left,.10]]){
      const d=gap(end,v),over=r+(blade?.06:f.tech==='push'?.057:.105)-d
      if(over<=0||d<.0001)continue
      for(const k of ['x','y','z']){
        const u=(end[k]-v[k])/d
        h[k]+=over*u;end[k]+=over*u
      }
    }
  }
  if(m.game==='boxing')guardContact(s,n,m.players[1-i])
}
export function sportTick(s,m,dt,k){
  if(!sparring.includes(m.game)||!m.fighters)return
  for(const [i,f] of m.fighters.entries()){
    const n=m.players[i],p=s.people[n]
    const load=m.phase==='play'&&f.tech?f.effort||0:0
    f.fatigue=clamp(f.fatigue+dt*(load*load*.12-(1-load)*.017))
    f.breath=clamp(f.breath+dt*(load*.51-.11-f.breath*.16))
    f.tension+=(load-f.tension)*Math.min(1,dt*5)
    if(m.phase!=='play')continue
    if(f.drift){
      const v=f.drift,u=Math.min(1,dt*11)
      k.move(s,n,v.x*u,v.z*u);v.x*=1-u;v.z*=1-u
      if(Math.hypot(v.x,v.z)<.002)delete f.drift
    }
    contact(s,m,i,dt,k)
    if(f.tech&&f.t*f.tempo>=60){
      f.tech='';f.previous=null
      if(f.index>=f.moves.length){stopPlan(f);if(!p.fall)p.crouch=0}
    }
  }
}
