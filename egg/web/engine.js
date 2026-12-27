import {feelIt,eyePoint} from './senses.js'
import {resolveArena,siteAt} from './arenaSite.js'
import {initPhones} from './messages.js'
import {recoverSaved} from './recovery.js'
import {releaseTracking,stanceInConversation} from './motion/conversation.js'
import {playHands} from './motion/keys.js'
import {pushItem} from './motion/push.js'
import {travel,ease5} from './gait.js'
import {blocksWalker} from './vehicle.js'
import {stepFeet} from './stride.js'
import {solveHands,restPalm} from './hands.js'
import {balance,resolvePairs,stepTouch,requestRise} from './touch.js'
import * as moves from './moves.js'
import {jumpStart,jumpResult} from './movementReport.js'
import {jointLimits,constrainJoints,jointTarget,minDuration} from './limits.js'
export {jointLimits,createStage,hold,release,reviewMove,readMove,moveInfo,setPosture} from './moves.js'
export {applyImpulse} from './touch.js'
import {kindOf,h,width,depth,itemHeight,itemWidth,itemDepth} from './item-spec.js'
import {madeObstacle} from './imports.js'
import {massKg,materialBounce,carryPace,liftFacts,teamHandLiftFacts,sharedLiftMembers} from './weight.js'
export {kindOf}
import {build} from './creative.js'
import {wipePath,drawPath,boardOffset} from './board.js'
import {activity,activityOps,activityStep,seatedOps,freshLife,freshMood,upgrade as upgradeLife,lifeStep,inPlot} from './activities.js'
import {roomSolids,roomTops,pots,plot,homes,hoop,stations,land,trees,pond,campfire,boardSpots,inside,surfaces,tops,treeHidden,treeAt,arenaSite,nearbyTrees,tarn} from './places.js'
import {padContact} from './arenaSport.js'
import {arenaCommand,arenaObstacle,sportPose} from './arena.js'
import {openOps,openStep,open,openTick,indoor,extraItems} from './open.js'
import {muscleAction,observeMuscles} from './muscles.js'
import {freshCast} from './cast.js'
import {upgradeVoices} from './voicesettings.js'
import {surfaceBelow,noRoom,floorAt,solidAt,index as gridIndex,onLadder} from './grid.js'
import {slope,near as formsNear,formAt} from './forms.js'
import {owns,support} from './mechanics.js'
import {deskSeat} from './deskpose.js'
import {pcForStation,planNiaDesk,stationForPC} from './deskstations.js'
import * as workshop from './workshop.js'
import {wayIn} from './siteSurvey.js'
import {workDelta,worldSpeed} from './pace.js'
import {upgradeMind} from './keep.js'
import {clockStamp} from './clock.js'
import {beforeTogether,afterTogether} from './together.js'
import {animalHeld,initAnimals,stepAnimals} from './animals.js'
import {upgradePowers,stepPowers,spend,refusal} from './powers.js'
export function upgrade(s){
  recoverSaved(s)
  s.madeAssets??={}
  s.madeRev??=Object.keys(s.madeAssets).length
  upgradeVoices(s.cast)
  upgradeLife(s)
  upgradePowers(s)
  s.settings??={}
  s.settings.eyes=['small','normal','large'].includes(s.settings.eyes)?s.settings.eyes:'normal'
  for(const m of Object.values(s.minds||{})){upgradeMind(m);if(m.reviewPending){m.reviewPending=false;delete m.reviewPendingDay;m.reviewAttemptDay=''}m.pace??='auto'}
  workshop.init(s)
  initPhones(s)
  initAnimals(s)
  moves.initMoves(s)
  resolveArena(s)
  s.pcs ??= {}
  for(const pc of ['leo','nia']){
    s.pcs[pc] ??= {}
    s.pcs[pc].input ??= 'egg'
    delete s.pcs[pc].gesture
  }
  for(const p of Object.values(s.people||{}))if(p.seatAnchor?.desk)p.seatAnchor.pc??='leo'
  s.pcs.nia.layout??=planNiaDesk(s)
  return s
}
// Simulation state is plain data. No renderer, language parser or model is needed for physics.
export const ops=['lie','catch','approach','look','turn','tilt','walk','sidestep','jump','crouch','raise','salute','wave','take','drop','place','throw','push','give','accept','stow','retrieve','swap','draw','erase','spray','pose','gaze','sit','stand','wipe','search','hold','rest','build','move','posture','muscle',...activityOps,...openOps]
const pi=Math.PI, rad=pi/180, clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const pos=(x,y,z)=>({x,y,z}), dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z), gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y)
const mix=(a,b,f)=>pos(...['x','y','z'].map(k=>a[k]+(b[k]-a[k])*clamp(f,0,1)))
const angle=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z), round=v=>Math.round(v*100)/100
const coords=a=>pos(round(a.x),round(a.y),round(a.z))
const flat=(s,id)=>roomTops(s)[id]||surfaces[id]
const board={x:0,z:-4.435,rx:2.16,rz:.185,top:2.82}
const slots=['held','heldLeft','belt','pocket']
const itemMass=(s,id)=>massKg(id,s.items?.[id]||s.things?.find(t=>t.id===id))
// A navigation landmark, never an object label in the eye image.
const center=pos(0,1.55,0)
export const centerTolerance=.4
const fixtures={table:pos(3.45,.78,1.05),tray:pos(0,.72,-3.96),board:pos(0,1.65,-4.25),bench:pos(-3,.5,-1.5),door:pos(0,1,6.95),wall:pos(6.25,1.2,-2.85),floor:pos(0,0,0),
  piano:pos(-5.3,1,.9),garden:pos(4.3,.5,3.4),game:pos(.9,.76,3.1),lamp:pos(-5.05,1.6,-2.75),telescope:pos(5.6,1.2,-.75),
  hoop:pos(hoop.x,hoop.y,hoop.z),gallery:pos(-4.7,1.78,-4.7),rug:pos(plot.x,.02,plot.z)}
// Public control ranges are degrees. World positions and sole contacts are metres.
const sides=['left','right'],digits=['Thumb','Index','Middle','Ring','Pinky']
// A side is independent of the object target. Legacy actions omit it.
export function gripSide(a){
  if(a.hand===undefined)return 'right'
  if(!sides.includes(a.hand))throw Error('Choose left or right for '+a.op+'.')
  return a.hand
}
const grips={
  right:{slot:'held',point:'hand',label:'Right'},
  left:{slot:'heldLeft',point:'left',label:'Left'}
}
function gazeAngles(p){
  const j=p.joints||{}
  return {yaw:wrap(p.yaw+((j.torsoYaw||0)+(j.headYaw||0)+(j.eyeYaw||0))*rad),
    pitch:clamp(p.pitch+((j.torsoPitch||0)+(j.headPitch||0)+(j.eyePitch||0))*rad,-1.55,1.55)}
}
export function body(x,z,yaw){
  return {...pos(x,0,z),yaw,pitch:-.045,crouch:0,walk:0,vy:0,held:null,heldLeft:null,belt:null,pocket:null,
    hand:pos(x,1,z),left:pos(x,1,z),action:null,queue:[],offer:null,touch:'',speaking:false,joints:{},seated:null,seatContact:null,sitProgress:0,air:false}
}
// A fresh staging session waits for requests even after the explicit model load.
export const mind=()=>({map:{},heard:[],practice:[],corrections:[],guidance:'',requests:{},episodes:{Room:[],direct:[]},initiative:false,vision:true,hearing:true,assist:true,pace:'auto',rev:0})
export function createWorld(options={}){
  const s={version:1,time:0,serial:0,session:crypto.randomUUID(),cast:freshCast(),people:{Leo:body(-1.35,.15,1.31),Nia:body(1.35,.15,-1.31),You:body(0,5.6,0)},
    items:Object.fromEntries(Object.entries(homes).map(([id,v])=>[id,pos(...v)])),
    minds:{Leo:mind(),Nia:mind()},skills:{Leo:{},Nia:{}},lines:[],paint:[],chat:[],drafts:{Room:'',Leo:'',Nia:''},notes:[]}
  if(options===true||options?.practiceRoom){
    s.practiceRoom=true
    s.people={Leo:body(0,0,0)}
    s.minds={Leo:mind()};s.items={};s.skills={Leo:{}}
    s.drafts={Room:'',Leo:''}
  }
  s.landVersion=2
  s.arenaSite=s.practiceRoom?null:siteAt(arenaSite.x,arenaSite.z)
  upgrade(s)
  for(const n in s.people)snapPose(s,n)
  sense(s)
  return s
}
// Everything a new resident needs, for cast.js.
export const housing=s=>({body,halt,mind:()=>({...mind(),mood:freshMood(),recent:[],tasks:[],book:[]}),free:at=>{
  const from=at&&Number.isFinite(at.x)&&Number.isFinite(at.z)?at:{x:.4,z:1.2}
  for(let i=0;i<260;i++){const r=.42*Math.sqrt(i),a=i*2.4,x=from.x+r*Math.sin(a),z=from.z+r*Math.cos(a);if(!blocked(s,'You',x,z,0)&&!Object.values(s.people).some(q=>!q.away&&Math.hypot(q.x-x,q.z-z)<.62))return {x,z,yaw:Math.atan2(-x,z)}}
  throw Error('There is no free spot to stand there.')
}})
function local(p,right,up,forward){
  return pos(p.x+Math.cos(p.yaw)*right+Math.sin(p.yaw)*forward,p.y+up-p.crouch,p.z+Math.sin(p.yaw)*right-Math.cos(p.yaw)*forward)
}
function offset(origin,yaw,r,u,f){
  return pos(origin.x+Math.cos(yaw)*r+Math.sin(yaw)*f,origin.y+u,origin.z+Math.sin(yaw)*r-Math.cos(yaw)*f)
}
const ease=x=>x*x*(3-2*x)
function arms(p){
  const j=p.joints||{}
  const yaw=p.yaw+(j.torsoYaw||0)*rad,pitch=(j.torsoPitch||0)*rad
  delete p.elbows
  for(const side of sides){
    const sign=side==='left'?-1:1
    if(side==='right'&&p.offer)continue
    if(!j[side+'Shoulder']&&!j[side+'ShoulderOut']&&!j[side+'Elbow']&&!pitch&&!j.torsoYaw)continue
    const shoulder=offset(p,yaw,.21*sign+(p.motor?.shift||0),1.415-p.crouch+.49*(Math.cos(pitch)-1),-.49*Math.sin(pitch))
    const lift=(j[side+'Shoulder']||0)*rad-pitch,out=(j[side+'ShoulderOut']||0)*rad
    const reach=(from,l,a)=>offset(from,yaw,sign*l*Math.sin(out)*Math.cos(a),-l*Math.cos(out)*Math.cos(a),l*Math.sin(a))
    const elbow=reach(shoulder,.29,lift)
    const hand=reach(elbow,.29,lift+(j[side+'Elbow']||0)*rad)
    p.elbows??={};p.elbows[side]=elbow
    p[side==='left'?'left':'hand']=hand
  }
}
function rest(p){
  if(p.brace==='left'){
    delete p.elbows
    brace(p,carryPoint(p))
    return
  }
  if(!p.offer)p.hand=p.held?local(p,.31,1.05,.36):restPalm(p,1)
  p.left=p.heldLeft?local(p,-.31,1.05,.36):restPalm(p,-1)
  arms(p)
  if(!p.offer&&/^phone\d+$/.test(p.held))p.hand=local(p,.13,1.37,.36)
  if(/^phone\d+$/.test(p.heldLeft))p.left=local(p,-.13,1.37,.36)
}
// Rebase a spawn or teleport without advancing a clock or taking an action.
export function snapPose(s,n){
  const p=s.people[n]
  delete p.gait;delete p.motor
  rest(p);moves.resolveGoals(p);stepFeet(s,n,0);solveHands(s,n,0);attach(s,p)
}
export function owner(s,id){return Object.keys(s.people).find(n=>slots.some(k=>s.people[n][k]===id))||null}
function sharedTake(s,n,id){
  const old=sharedLiftMembers(s,id)
  if(old.length>1&&old.includes(n))return old
  const partner=Object.entries(s.people).find(([who,q])=>who!==n&&!q.away&&
    [q.action,...(q.queue||[])].some(a=>a?.op==='take'&&a.target===id))?.[0]
  if(!partner)return []
  s.sharedLifts??={};s.sharedLifts[id]=[n,partner]
  return s.sharedLifts[id]
}
function cancelSharedLift(s,id){
  const members=sharedLiftMembers(s,id)
  if(members.length<2)return
  for(const n of members){
    const p=s.people[n];if(!p)continue
    if(p.held===id)p.held=null
    if(p.heldLeft===id)p.heldLeft=null
    if(p.brace==='left')delete p.brace
  }
  const b=s.items?.[id];if(b){b.vx=0;b.vy=0;b.vz=0}
  delete s.sharedLifts[id]
}
function attach(s,p){
  const grip=p.brace==='left'?mix(p.hand,p.left,.5):p.hand
  for(const [k,loc] of [['held',grip],['heldLeft',p.left],['belt',local(p,-.23,.93,0)],['pocket',local(p,.20,.78,0)]])
    if(p[k]&&!sharedLiftMembers(s,p[k]).length) Object.assign(s.items[p[k]],loc,{vx:0,vy:0,vz:0})
  for(const id of new Set([p.held,p.heldLeft].filter(Boolean))){
    const members=sharedLiftMembers(s,id).filter(n=>s.people[n]?.held===id||s.people[n]?.heldLeft===id)
    if(members.length){const points=members.map(n=>{const q=s.people[n];return q.brace==='left'?mix(q.hand,q.left,.5):q.held===id?q.hand:q.left})
      const at=points.reduce((a,b)=>({x:a.x+b.x/points.length,y:a.y+b.y/points.length,z:a.z+b.z/points.length}),{x:0,y:0,z:0})
      Object.assign(s.items[id],at,{vx:0,vy:0,vz:0})}
  }
}
function noise(s,who,where,what,radius=8){
  for(const n of Object.keys(s.minds)){
    const p=s.people[n], m=s.minds[n]
    if(who!==n&&m.hearing&&dist(p,where)<radius){
      m.heard.push({at:round(s.time),what,from:coords(where),level:Math.min(1,(radius-dist(p,where))/8)})
      m.heard=m.heard.slice(-6)
    }
  }
}
function append(s,channel,from,text){
  if(channel!=='Room'&&!s.minds[channel]||!text.trim())throw Error('Check channel and message.')
  const msg={id:s.session+'-'+(++s.serial),channel,from,text:text.slice(0,1800),at:round(s.time),clock:clockStamp(s),date:new Date().toISOString()}
  s.chat.push(msg)
  if(s.chat.length>900)s.chat.splice(0,100)
  return msg
}
export function send(s,channel,text){
  const msg=append(s,channel,'You',text)
  for(const name of Object.keys(s.minds))if(channel==='Room'||name===channel){
    const m=s.minds[name]
    m.rev++
    for(const req of Object.values(m.requests))if(['active','waiting','thinking','executing'].includes(req.status))req.status='interrupted'
    m.requests[channel]={...msg,status:'waiting',turns:0}
    m.current=channel
    // A completed offer is a held posture. A question or an instruction to
    // the recipient must not retract it. Stop or a new body action still can.
    const body=s.people[name]
    if(body.offer&&!body.action)body.queue=[]
    else halt(s,name)
  }
  return msg
}
export function say(s,name,channel,text){
  if(!s.minds[name]||!(channel===name||channel==='Room'))throw Error('Invalid speaker.')
  return append(s,channel,name,text)
}
// An activity may stop at any moment. Never leave a bent torso or a sleeping face behind.
function relax(s,p,a){
  if(a?.op==='cook'&&a.began!=null&&s.pot&&s.people[s.pot.by]===p){s.pot=null;s.heavy++}
  if(a?.lead){delete p.joints.eyeYaw;delete p.joints.headYaw}
  if(a&&openOps.includes(a.op)){p.joints={};p.offer=null;if(!p.seated&&!p.sitProgress)p.crouch=a.op==='take'?(a.bend||0):p.ground?.62:0;return}
  if(!a||!activityOps.includes(a.op))return
  if(a.op==='perform'&&s.tune)s.tune.over=true
  p.asleep=false;p.joints={}
  if(!p.seated&&!p.sitProgress)p.crouch=p.ground?.62:0
}
export function halt(s,name){
  const p=s.people[name];if(!p)return
  for(const id of Object.keys(s.sharedLifts||{}))if(sharedLiftMembers(s,id).includes(name))cancelSharedLift(s,id)
  if(p.action?.op==='move'&&p.action.state)moves.completeMove(s,name,p,p.action,'Interrupted')
  p.queue=[];p.walk=0;relax(s,p,p.action);p.action=null;p.offer=null;delete p.lower
  moves.resolveGoals(p);rest(p);attach(s,p)
}
export function reset(s,kind){
  if(kind==='Everything'||kind==='Environment')delete s.arena
  const fresh=createWorld({practiceRoom:s.practiceRoom})
  // Whoever lives here stays, with the same looks and voice.
  const crew=Object.keys(s.minds).filter(n=>!fresh.minds[n]),home=housing(s)
  const again=()=>{for(const n of crew){const spot=home.free({x:0,z:12});s.people[n]=body(spot.x,spot.z,spot.yaw);snapPose(s,n)}}
  if(kind==='Everything'){
    const cast=s.cast;Object.assign(s,fresh);s.cast=cast
    for(const n of crew){s.minds[n]=home.mind();s.skills[n]={};s.drafts[n]='';s.hoops[n]={shots:0,made:0,run:0};s.game.score[n]=0}
    again();workshop.reset(s,kind);return
  }
  if(kind==='Environment'){
    for(const d of Object.values(s.phones||{}))Object.assign(d,{pocket:d.owner,on:false,torch:false,charge:false})
    s.calls=[];s.phoneRev++;s.mailRev=(s.mailRev||0)+1
    for(const key of ['people','items','lines','paint','plot','game','sky','tune'])s[key]=fresh[key]
    again();s.boards=fresh.boards;s.soccer=fresh.soccer;for(const t of s.things){t.rider=null;if(!t.big)s.items[t.id]??={...pos(t.x,t.y+(t.half?.[1]??.12),t.z),...(t.half?{half:t.half,kg:t.kg}:{})}}
    s.boardTitle=null;s.heavy++
    for(const n of Object.keys(s.minds)){let m=s.minds[n];m.map={};m.heard=[];m.rev++; for(const r of Object.values(m.requests))if(['waiting','active','thinking','executing'].includes(r.status))r.status='interrupted'}
    for(const m of Object.values(s.minds))delete m.fixation
    sense(s)
  }else if(kind==='Minds'){
    for(const p of Object.values(s.people))if(p.face?.gaze?.byEyes)p.face.gaze=null
    for(const n of Object.keys(s.minds)){halt(s,n);fresh.minds[n]??=home.mind();fresh.drafts[n]??='';for(const k of ['heat','guidance','initiative','vision','assist','hearing','persona'])fresh.minds[n][k]=s.minds[n][k]}
    for(const key of ['session','minds','chat','drafts','notes'])s[key]=fresh[key]
  }else if(kind==='Creations'){
    for(const n in s.people){
      const p=s.people[n]
      if(p.action?.op==='move')halt(s,n)
      else p.queue=p.queue.filter(a=>a.op!=='move')
    }
    s.moves=[];s.moveTrials={};s.moveLessons=[]
    for(const key of ['plot','world','modelLibrary','history','gallery','garden','basket','notes2','grid','album'])s[key]=fresh[key]
    for(const n of Object.keys(s.hoops))s.hoops[n]={shots:0,made:0,run:0}
    for(const t of s.things){delete s.items[t.id];for(const p of Object.values(s.people)){for(const k of slots)if(p[k]===t.id)p[k]=null;if(p.ride===t.id)p.ride=null}}
    s.things=[];s.thingRev=(s.thingRev||0)+1
    s.heavy++
  }else if(kind==='Skills'){
    s.skills=Object.fromEntries(Object.keys(s.minds).map(n=>[n,{}]))
    for(const n of Object.keys(s.minds))s.minds[n].practice=[]
  }else throw Error('Unknown reset')
  workshop.reset(s,kind)
}
function rayNear(eye,dx,dy,dz,length2,point,radius){
  const t=(point.x-eye.x)*dx+(point.y-eye.y)*dy+(point.z-eye.z)*dz
  if(t<=0||t>=length2)return false
  const f=t/length2
  return Math.hypot(eye.x+dx*f-point.x,eye.z+dz*f-point.z,eye.y+dy*f-point.y)<radius
}
function visible(view,id,b,people,items){
  const {n,p,eye,sy,cy,sp,cp}=view,dx=b.x-eye.x,dy=b.y-eye.y,dz=b.z-eye.z
  const ahead=dx*sy-dz*cy,right=dx*cy+dz*sy
  const depth=ahead*cp+dy*sp,up=dy*cp-ahead*sp
  if(depth<.08||Math.abs(right)>depth*.98||Math.abs(up)>depth*.7)return false
  const length2=dx**2+dy**2+dz**2
  if(rayNear(eye,dx,dy,dz,length2,p.hand,.075)||rayNear(eye,dx,dy,dz,length2,p.left,.075))return false
  for(const [who,points] of people)if(who!==n&&who!==id){
    for(const point of points)if(rayNear(eye,dx,dy,dz,length2,point,.2))return false
  }
  for(const [other,q,radius] of items)if(other!==id&&rayNear(eye,dx,dy,dz,length2,q,radius))return false
  if(eye.z>-3.72&&b.z<-3.73&&b.y<.68&&Math.abs(b.x)<2.2)return false
  return true
}
export function sense(s){
  // All eyes in this pass see the same positions and occluders.
  const cast=Object.entries(s.people),pockets=new Set(cast.map(([,p])=>p.pocket))
  const people=cast.filter(([,p])=>!p.away).map(([n,p])=>[n,[.45,.9,1.24,1.57].map(y=>pos(p.x,p.y+y-p.crouch,p.z))])
  const items=Object.entries(s.items).map(([id,q])=>[id,q,itemHeight(id,q)*.87])
  const targets=Object.entries({...s.items,...(s.practiceRoom?{}:fixtures),...s.people}).filter(([id])=>!s.people[id]?.away&&!(s.items[id]&&pockets.has(id)))
  const at=round(s.time)
  for(const n of Object.keys(s.minds)){
    const m=s.minds[n],p=s.people[n];m.seen={}
    const {yaw,pitch}=gazeAngles(p)
    const view={n,p,eye:eyePoint(s,n),sy:Math.sin(yaw),cy:Math.cos(yaw),sp:Math.sin(pitch),cp:Math.cos(pitch)}
    for(const [id,t] of targets){
      if(id===n)continue
      const b=s.people[id]?pos(t.x,t.y+1.18-t.crouch,t.z):t
      if(visible(view,id,b,people,items)||(s.people[id]&&visible(view,id,pos(t.x,t.y+1.55-t.crouch,t.z),people,items))){
        const obs={...coords(b),at}
        if(s.items[id])obs.carriedBy=owner(s,id)
        m.seen[id]=obs;m.map[id]=obs
      }
    }
    for(const [id,t] of Object.entries(m.map))if(s.time-t.at>180)delete m.map[id]
    for(const k of slots)if(p[k])m.map[p[k]]={...coords(s.items[p[k]]),at,carriedBy:n}
  }
}
// Never serialize a whole resident or a whole room to a language model.
export function pinCorrection(s,n,id){
  if(!s.minds[n])throw Error('Unknown resident')
  const row=s.chat.find(msg=>msg.id===id&&msg.from==='You'&&(msg.channel===n||msg.channel==='Room'))
  if(!row||!id.startsWith(s.session+'-'))throw Error('No matching message from this room')
  const list=s.minds[n].corrections??=[]
  const i=list.findIndex(x=>x.id===id)
  if(i>=0)list.splice(i,1)
  else{
    if(list.length>=8)throw Error('Unpin an older correction first.')
    list.push({id,channel:row.channel,text:row.text.slice(0,360)})
  }
}
export function context(s,n,channel){
  if(!s.minds[n]||!['Room',n].includes(channel))throw Error('Channel not accessible')
  sense(s)
  const p=s.people[n],m=s.minds[n],req=m.requests[channel],personal=channel===n
  const recent=s.chat.filter(x=>x.channel===channel).slice(-12)
  if(personal){
    if(req&&!recent.some(x=>x.id===req.id))recent.unshift(req)
    recent.push(...s.chat.filter(x=>x.channel==='Room').slice(-3))
    recent.sort((a,b)=>a.at-b.at)
  }
  const corrections=(m.corrections||[]).filter(r=>r.channel===channel||r.channel==='Room').map(r=>r.text)
  const history=recent.map(({channel,from,text,at})=>({channel,from,text:text.slice(0,460),at}))
  const gaze=gazeAngles(p)
  return {name:n,channel,creative:!!s.creative,...(s.practiceRoom?{practiceRoom:true}:{}),...(corrections.length?{userCorrections:corrections}:{}),seconds:round(s.time),self:{...coords(p),heading:round(p.yaw/rad),pitch:round(p.pitch/rad),right:p.held,offeringTo:p.offer,left:p.heldLeft,belt:p.belt,pocket:p.pocket,touch:p.touch,crouch:round(p.crouch),busy:p.action?.op||null,
      seated:p.seated||null,seatContact:p.seatContact?coords(p.seatContact):null,joints:{...p.joints},lastTransfer:p.lastTransfer,
      gaze:{heading:round(gaze.yaw/rad),pitch:round(gaze.pitch/rad)},feet:p.feet?{left:coords(p.feet.left),right:coords(p.feet.right)}:undefined},
    ...(s.moveTrials?.[n]||s.moves?.length||s.moveLessons?.length||p.posture?{movement:moves.moveInfo(s,n)}:{}),
    offers:Object.entries(s.people).filter(([,q])=>q.offer===n&&q.held&&dist(q,p)<1.65).map(([from,q])=>({from,item:q.held})),
    visibleNow:m.assist?m.seen:undefined,lastSeen:m.assist?Object.fromEntries(Object.entries(m.map).filter(([k])=>!m.seen[k]).map(([k,v])=>[k,{...coords(v),at:v.at}])):undefined,
    sounds:m.heard.filter(x=>s.time-x.at<12),practice:m.practice.slice(-5),guidance:m.guidance,
    history,prior:m.episodes[personal?'direct':'Room'].slice(-3),
    request:req&&['waiting','thinking','active'].includes(req.status)?{text:req.text,turn:req.turns,at:req.at}:null}
}
export function enqueue(s,name,actions){
  const p=s.people[name]
  if(!p||!Array.isArray(actions))throw Error('Bad actions')
  if(actions.length>24)throw Error('Too many actions')
  const batch=[]
  for(const a of actions){
    if(!a||!ops.includes(a.op))throw Error('Unknown motor operation')
    if(a.op==='muscle'){batch.push(muscleAction(a));continue}
    if(moves.isScore(a)){batch.push(moves.moveAction(a));continue}
    if(openOps.includes(a.op)){
      const step=openStep(s,a)
      // Keep the input out of public animation snapshots. Only the selected key is visible.
      if(a.op==='type'&&typeof a.text==='string')step.script=a.text.slice(0,4096)
      batch.push(step);continue
    }
    // Everything that needs the room starts with the way back through the door.
    if(!s.practiceRoom&&indoor(a)&&![...p.queue,...batch].some(q=>q.op==='go')&&!inside(p))batch.push(openStep(s,{op:'go',to:{x:0,z:4.7},near:.6}))
    const pc=pcForStation(a.target),desk=pc&&stationForPC(pc)
    if(activityOps.includes(a.op)){batch.push(activityStep(a.op==='station'&&desk?{...a,target:desk}:a));continue}
    if(a.op==='approach'&&desk&&!s.practiceRoom){batch.push(activityStep({op:'station',target:desk}));continue}
    if(a.op==='approach'&&stations[String(a.target).toLowerCase()]&&!s.practiceRoom){
      batch.push(activityStep({op:'station',target:String(a.target).toLowerCase()}));continue
    }
    const target=String(a.target||'').trim().toLowerCase().replace(/^(middle|centre)$/,'center')
    const handed=a.op==='take'||a.op==='drop'
    if(a.op==='drop'&&sides.includes(target))throw Error('Use hand for Drop, not target.')
    if(!handed&&a.hand!==undefined)throw Error('Hand selection is only available for take and drop.')
    const hand=handed?gripSide(a):undefined
    if(a.op==='raise'&&(!sides.includes(target)||!Number.isFinite(a.amount)||a.amount<.6||a.amount>1.97))
      throw Error('Raise needs left or right and a height from 0.60 to 1.97 m.')
    const valid=Array.isArray(a.points)&&a.points.length>0&&a.points.length<=192&&a.points.every(t=>
      Array.isArray(t)&&t.length===2&&t.every(v=>Number.isFinite(v)&&v>=0&&v<=1))
    if(a.op==='pose'&&(!Object.hasOwn(jointLimits,a.joint)||!Number.isFinite(a.amount)))throw Error('Pose requires a valid joint and degree amount')
    // Only the explicit wipe operation can clear the entire board.
    batch.push({op:a.op,...(a.phoneId?{phoneId:a.phoneId}:{}),...(a.op==='pose'?{joint:a.joint}:{}),...(a.op==='jump'&&a.how==='high'?{how:'high'}:{}),target:desk||[...Object.keys(s.people),...Object.keys(s.items),...Object.keys(s.practiceRoom?{floor:1,wall:1}:{...fixtures,...tops}),'center','left','right','belt','pocket'].find(x=>x.toLowerCase()===target)||'',
      ...(handed?{hand}:{}),...(a.op==='take'&&target==='cube'&&a.hand===undefined?{both:true}:{}),
      ...(a.op==='draw'&&a.strokes?.shape?{strokes:a.strokes}:{}),
      amount:clamp(Number(a.amount)||0,-360,360),points:valid?a.points.map(t=>t.slice()):[],
      color:/^#[a-f0-9]{6}$/i.test(a.color)?a.color:'#2365b4',...(a.op==='draw'&&Number.isFinite(a.width)?{width:clamp(a.width,.002,.09)}:{}),
      ...(a.board&&s.boards?.[a.board]?{board:a.board}:{}),...(a.style?{style:String(a.style).slice(0,10)}:{})})
  }
  if(batch[0]?.op==='arena'&&['quit','timeout'].includes(batch[0].command)&&s.arena?.match?.players.includes(name))halt(s,name)
  p.queue.push(...batch)
}
function finish(s,n,ok,why){
  const p=s.people[n],a=p.action,m=s.minds[n]
  if((a.op==='take'&&!ok||a.op==='drop'&&ok)&&sharedLiftMembers(s,a.target).includes(n))cancelSharedLift(s,a.target)
  if(ok&&['draw','erase','wipe','spray','lay','write','cook','type','make'].includes(a.op)){
    const verb={draw:'drawn',erase:'erased',wipe:'wiped',spray:'sprayed',lay:'laid',write:'written',cook:'cooked',type:'typed',make:'made'}[a.op]
    why+=(why?'; ':'')+verb+' in '+Math.max(.1,a.realElapsed||0).toFixed(1)+' real s'
  }
  if(a.op==='move'&&a.state)why=moves.completeMove(s,n,p,a,why).text
  if(!ok&&['take','push','place'].includes(a.op))p.crouch=a.bend
  p.touch=why;p.walk=0;relax(s,p,a);p.action=null
  if(!ok)p.queue=[]
  rest(p);attach(s,p)
  // An override reports to the host, never to the resident's practice log.
  if(a.stage&&typeof a.stage==='object'){Object.assign(a.stage,{ok,why});return}
  // Whoever stands in the way feels that somebody wants to pass. Moving aside or not is up to them.
  const way=!ok&&/^Blocked by ([^.;,]+)/.exec(why||'')?.[1]
  if(way&&way!==n&&s.minds?.[way])feelIt(s,way,n+' wanted to get past you and could not. You stand in the way')
  if(!m)return
  const row={at:round(s.time),op:a.op,target:a.target,ok,result:why,...(a.joint?{joint:a.joint}:{}),
    ...(a.searched?{scanned:true}:{}),...(a.release?{item:a.release.item,support:a.release.confirmed||null}:{}),
    ...(a.hand?{hand:a.hand,right:p.held,left:p.heldLeft}:{}),
    ...(a.reach?{reach:a.reach}:{}),
    ...(a.raise?{raise:a.raise}:{}),
    ...(['pose','gaze','walk','turn','tilt','sidestep','crouch','raise'].includes(a.op)?{amount:a.amount}:{})}
  const r=m.requests[m.current]
  if(r&&['active','executing'].includes(r.status)){
    r.measured=row
    ;(r.outcomes??=[]).push(row)
    if(r.outcomes.length>96)r.outcomes.shift()
  }
  m.result=row;m.results=(m.results||0)+1
  m.practice.push(row);if(m.practice.length>100)m.practice.shift()
  const counter=s.skills[n][a.op]??={ok:0,fail:0};counter[ok?'ok':'fail']++
}
// Work at a board happens in the board's own frame, as if it hung at the usual place.
let frame=null
const toWorld=(b,x,z)=>({x:b.x+x*Math.cos(b.yaw)-(z+4.1)*Math.sin(b.yaw),z:b.z+x*Math.sin(b.yaw)+(z+4.1)*Math.cos(b.yaw)})
const toBoard=(b,x,z)=>({x:(x-b.x)*Math.cos(b.yaw)+(z-b.z)*Math.sin(b.yaw),z:-(x-b.x)*Math.sin(b.yaw)+(z-b.z)*Math.cos(b.yaw)-4.1})
export const standAt=(b,u=.5)=>({...toWorld(b,(u-.5)*4-.2,-3.36),yaw:b.yaw})
function onBoard(p,a,b,work){
  const turn=(f,q)=>q&&Object.assign(q,f(b,q.x,q.z)),all=f=>{for(const q of new Set([p,p.hand,p.left,a.origin,...Object.values(p.elbows||{})]))turn(f,q)}
  all(toBoard);p.yaw=wrap(p.yaw-b.yaw);frame=b
  try{work()}finally{
    frame=null;all(toWorld);p.yaw=wrap(p.yaw+b.yaw)
    if(p.lower?.origin&&p.lower.origin!==p.hand&&!p.lower.turned){turn(toWorld,p.lower.origin);p.lower.turned=true}
  }
}
const sheet=(s,a)=>a.board&&a.board!=='wall'?s.boards[a.board]:s
function blocked(s,n,x,z,y,ghost){
  if(frame)({x,z}=toWorld(frame,x,z))
  const ring=s.stageControls?.people?.[n]?.keep
  if(ring&&Math.hypot(x-ring.x,z-ring.z)>ring.radius+1e-7)return 'the host’s stage boundary'
  const made=madeObstacle(s,n,x,z,y)
  if(made)return made
  const r=Math.hypot(x,z)
  if(s.practiceRoom){if(r>5.27)return 'shell'}
  else if(r>land.inner){
    const way=Math.abs(x)<land.rail&&z>0
    if(!s.open){if(!way||r>9.1)return 'shell'}
    else if(s.locked&&way&&z>6.3&&z<7.25&&!(s.people[n]?.z>6.3&&s.people[n]?.z<7.25&&Math.abs(s.people[n].x)<1.8))return 'the locked door'
    else{
      if(r<land.shell&&!way)return 'shell'
      if(way&&z>6.6&&z<7.2&&Math.abs(x)>.84&&Math.abs(x)>=Math.abs(s.people[n]?.x??0))return 'door frame'
      if(z>6.9&&z<land.gate&&Math.abs(x)>land.rail&&Math.abs(x)<land.rail+.45)return 'railing'
      if(r>land.edge)return 'the end of the land'
    }
    if(r>land.shell||z>6.9)return outdoors(s,n,x,z,y,ghost)
  }
  if(!s.practiceRoom&&z< -3.46&&z> -4.9&&Math.abs(x)<2.43)return 'tray'
  const table=surfaces.table
  if(!s.practiceRoom&&table&&Math.abs(x-table.x)<table.rx+.26&&Math.abs(z-table.z)<table.rz+.26&&y<table.top-.01)return 'table'
  if(!s.practiceRoom&&Math.abs(x+3)<1.2&&Math.abs(z+1.5)<.63&&y<.49)return 'bench'
  if(!s.practiceRoom){
    // Someone already inside a new footprint may always walk out of it.
    const me=s.people[n]
    const solids=roomSolids(s)
    for(const id in solids){
      const t=solids[id],within=q=>t.round?Math.hypot(q.x-t.x,q.z-t.z)<t.rx+.24:Math.abs(q.x-t.x)<t.rx+.24&&Math.abs(q.z-t.z)<t.rz+.24
      if(within({x,z})&&!within(me))return id
    }
    for(const [px,pz] of pots)if(Math.hypot(x-px,z-pz)<.55&&Math.hypot(me.x-px,me.z-pz)>=.55)return 'plant'
    if(s.plot&&inPlot({x,z},.2)&&!inPlot(me,.2))return 'build'
  }
  if(!ghost)for(const [who,q] of Object.entries(s.people))if(who!==n&&!q.away&&!q.ride&&Math.hypot(q.x-x,q.z-z)<.58&&!passing(s,s.people[n],q))return who
  if(s.items.cube&&dist(s.items.cube,{x,z})<.51&&y<.5&&!owner(s,'cube'))return 'cube'
  return ''
}
// Two people who have been in each other's way for a while squeeze past.
const passing=(s,me,q)=>me&&(me.pass>s.time||Math.hypot(q.x-me.x,q.z-me.z)<.5)
function outdoors(s,n,x,z,y,ghost){
  if(arenaObstacle(s,x,z)&&!arenaObstacle(s,s.people[n]?.x,s.people[n]?.z))return 'arena stands'
  if(treeAt(s,x,z))return 'a tree'
  if(Math.hypot(x-pond.x,z-pond.z)<pond.r||Math.hypot(x-tarn.x,z-tarn.z)<tarn.r)return 'the pond'
  if(Math.hypot(x-campfire.x,z-campfire.z)<.62)return 'the campfire'
  for(const b of boardSpots){
    if(b.id==='wall')continue
    const q=toBoard(b,x,z);if(q.z< -3.5&&q.z> -4.75&&Math.abs(q.x)<2.4)return b.name
  }
  for(const t of s.things||[])if(t.big&&t.id!==s.people[n]?.ride&&blocksWalker(t,x,z,s.people[n]))return t.name
  if(noRoom(s,x,z,y||0))return 'blocks'
  if(!ghost)for(const [who,q] of Object.entries(s.people))if(who!==n&&!q.away&&!q.ride&&Math.abs(q.y-(y||0))<1.6&&Math.hypot(q.x-x,q.z-z)<.52&&!passing(s,s.people[n],q))return who
  return ''
}
export function move(s,n,dx,dz){
  const p=s.people[n],steps=Math.ceil(Math.hypot(dx,dz)/.08)
  if(p.fall){p.touch='Get up before moving';return false}
  if(p.seated||p.sitProgress){p.touch='Stand before moving';return false}
  if(!Number.isFinite(steps)||steps>300)return false
  for(let i=1;i<=steps;i++){
    const x=p.x+dx*i/steps,z=p.z+dz*i/steps
    const obstacle=blocked(s,n,x,z,p.y)||p.brace&&cubeBlock(s,n,carryPoint({...p,x,z}))
    if(obstacle){p.touch='Blocked by '+obstacle;return false}
  }
  if(p.offer){p.offer=null;p.touch='Offer withdrawn'}
  p.x+=dx;p.z+=dz;p.walk+=Math.hypot(dx,dz)*5.6
  if(!frame&&!s.practiceRoom&&!p.air&&!inside(p)){const up=floorAt(s,p.x,p.z,p.y);if(up>p.y)p.y=up}
  rest(p);attach(s,p);return true
}
function locate(s,n,id){
  if(id==='center')return center
  if(id==='floor'){
    const p=s.people[n],position=local(p,0,0,.75)
    position.y=0
    return position
  }
  if(s.practiceRoom)return id==='wall'?fixtures.wall:null
  const known=s.minds[n]?.map[id]
  // People can walk away. Keep older positions as search hints only.
  if(s.people[id]&&s.minds[n]&&(!known||s.time-known.at>2))return null
  const top=roomTops(s)[id]
  return fixtures[id]||known||top&&{x:top.x,y:top.top,z:top.z}||(!s.minds[n]&&(s.items[id]||s.people[id]))
}
// Only plan when the straight path is obstructed. The plan stores waypoints,
 // never references to live bodies. Recheck movement against other people each tick.
// Somebody may already stand right in front of it. A step to the side still reaches the tray.
function trayPoint(s,n,goal){
  const z=-3.445
  for(const dx of [0,.16,-.16,.26,-.26,.34,-.34])if(!blocked(s,n,goal.x+dx,z,s.people[n].y))return {x:goal.x+dx,z}
  return {x:goal.x,z}
}
function route(s,n,goal,near){
  const p=s.people[n],step=.16,span=181,offset=90
  const cell=(i,j)=>(i+offset)*span+j+offset
  const clear=(from,to)=>{
    const count=Math.ceil(dist(from,to)/.022)
    for(let i=1;i<=count;i++){
      const f=i/count
      if(blocked(s,n,from.x+(to.x-from.x)*f,from.z+(to.z-from.z)*f,p.y))return false
    }
    return true
  }
  const open=[{x:p.x,z:p.z,i:0,j:0}],visited=new Set([cell(0,0)])
  // Breadth first over eight directions gives deterministic bounded work even
  // with no route, while clearance tests prevent diagonal corner cutting.
  const dirs=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[1,-1],[-1,-1],[-1,1]]
  for(let k=0;k<open.length&&k<6400;k++){
    const here=open[k],d=dist(here,goal)
    if(d<=near||(near<.15&&d<step*1.6&&clear(here,goal))){
      const chain=near<.15?[{x:goal.x,z:goal.z}]:[]
      for(let r=here;r.parent;r=r.parent)chain.push({x:r.x,z:r.z})
      if(!chain.length)return []
      const path=[]
      let from=p
      while(chain.length){
        const next=chain.findIndex(t=>clear(from,t))
        if(next<0)return []
        from=chain[next];path.push(from);chain.length=next
      }
      return path
    }
    for(const [di,dj] of dirs){
      const i=here.i+di,j=here.j+dj,key=cell(i,j)
      if(visited.has(key))continue
      const t={i,j,x:p.x+i*step,z:p.z+j*step,parent:here}
      if(!clear(here,t))continue
      visited.add(key);open.push(t)
    }
  }
  return []
}
// For a surface interaction the usable goal is a free edge, not its centre.
function reachPoint(s,n,t,item){
  const p=s.people[n],candidates=[]
  for(const sign of [-1,1])for(const axis of ['x','z']){
    const across=axis==='x'?'z':'x'
    // Try adjacent free stances too when a person occupies the nearest edge.
    for(const shift of [0,-.18,.18,-.36,.36,-.54,.54]){
      const spot={[axis]:t[axis]+sign*(t['r'+axis]+.275),[across]:item[across]+shift,y:p.y}
      if(dist(spot,item)<=.79&&pickupReach(spot,item).ok&&!blocked(s,n,spot.x,spot.z,p.y))candidates.push(spot)
    }
  }
  return candidates.sort((a,b)=>dist(p,a)-dist(p,b))[0]
}
function edgeGoal(s,n,t){
  const p=s.people[n],candidates=[]
  for(const sign of [-1,1])for(const axis of ['x','z']){
    const across=axis==='x'?'z':'x',rx=t['r'+across]
    for(const v of [clamp(p[across]-t[across],-rx,rx),-rx*.75,0,rx*.75]){
      const spot={[axis]:t[axis]+sign*(t['r'+axis]+.42),[across]:t[across]+v}
      if(!blocked(s,n,spot.x,spot.z,p.y))candidates.push(spot)
    }
  }
  return candidates.sort((a,b)=>dist(p,a)-dist(p,b))[0]
}
function steer(s,n,p,a,goal,near,dt){
  if(a.path&&dist(a.planned,goal)>.26)delete a.path
  while(a.path?.length&&dist(p,a.path[0])<.0001)a.path.shift()
  const turn=a.path?.[0]||goal,d=dist(p,turn)
  if(!a.path?.length&&dist(p,goal)<=near+.006)return true
  const dyaw=wrap(angle(p,turn)-p.yaw)
  p.yaw=wrap(p.yaw+clamp(dyaw,-dt*4,dt*4));rest(p)
  if(Math.abs(dyaw)>.07)return
  const remaining=Math.max(0,d-(turn===goal?near:0))
  const pace=1.55*carryPace(s,n)
  a.paceNow=Math.min(pace,(a.paceNow||0)+dt*6,Math.sqrt(10*remaining))
  const step=Math.min(dt*a.paceNow,remaining)
  const sx=(turn.x-p.x)*step/d,sz=(turn.z-p.z)*step/d
  if(move(s,n,sx,sz))return
  // A planned path may graze a corner by a millimetre. Slide past it instead of replanning forever.
  if(a.path?.length&&!s.people[p.touch.slice(11)]&&(a.slid=(a.slid||0)+1)<40){
    const wide=Math.abs(sx)>Math.abs(sz),q=step*.8
    if(wide?move(s,n,0,Math.sign(sz||1)*q)||move(s,n,sx,0):move(s,n,Math.sign(sx||1)*q,0)||move(s,n,0,sz))return
  }
  if((a.replans??=0)>=5)return false
  a.replans++;a.planned={x:goal.x,z:goal.z};a.path=route(s,n,goal,near)
  if(!a.path.length)return false
  p.touch='Routing around '+p.touch.replace('Blocked by ','')
}
function search(s,n,p,a,id,dt){
  if(!id||id===n)return false
  const m=s.minds[n]
  if(!m)return false
  const scan=a.scan??={phase:0,arc:0}
  if(m.seen[id]&&s.time-m.seen[id].at<.18){
    a.searched=true
    delete a.scan;delete a.path;delete a.edge;a.replans=0
    return true
  }
  if(scan.goal){
    const arrived=steer(s,n,p,scan,scan.goal,.14,dt)
    if(arrived!==undefined){delete scan.goal;delete scan.path;scan.arc=0}
    return
  }
  if(scan.arc<pi*2+.25){
    scan.arc+=dt*2.7
    const pitch=s.people[id]?[ -.13,-.36,.02 ][scan.phase]:(scan.phase?-.86:-.28)
    p.pitch+=clamp(pitch-p.pitch,-dt*3,dt*3)
    p.yaw=wrap(p.yaw+dt*2.7);rest(p)
    return
  }
  if(++scan.phase>2)return false
  // Change viewpoint before the next scan. Only remembered positions influence
  // the target. Unseen or pocketed props are never used as a location oracle.
  const base=m.map[id],bearing=base?angle(p,base):p.yaw
  for(const delta of (scan.phase===1?[1.57,-1.57,0,3.14]:[-1.57,0,1.57,3.14])){
    const candidate=offset(p,bearing+delta,0,0,scan.phase===1?1.35:2.1)
    if(dist(candidate,p)>.7&&!blocked(s,n,candidate.x,candidate.z,p.y)){
      scan.goal=candidate;break
    }
  }
  scan.arc=0
}
function clearSeat(s,n,x){
  const z=surfaces.bench.z+.18
  // Reserve both hip and foot space, and check loose objects on the seat.
  for(const [who,p] of Object.entries(s.people)){
    if(who===n)continue
    const slot=p.action?.seat||p.seatAnchor
    if(slot&&Math.abs(slot.x-x)<.595)return false
    if(Math.hypot(p.x-x,p.z-z)<.595||Math.hypot(p.x-x,p.z-(z+.48))<.58)return false
  }
  return !Object.entries(s.items).some(([id,t])=>!owner(s,id)&&
    Math.abs(t.x-x)<itemWidth(id,t)+.24&&Math.abs(t.z-z)<itemDepth(id,t)+.24&&t.y+itemHeight(id,t)>=.48&&t.y-itemHeight(id,t)<.98)
}
function seatMotion(s,n,p,a,dt,end){
  if(a.op==='sit'&&pcForStation(a.target)||p.seatAnchor?.desk)return deskSeat(s,n,p,a,dt,end,rest)
  const want=a.op==='sit',bench=surfaces.bench
  if(want&&(s.practiceRoom||a.target&&a.target!=='bench'))return end(false,'No supported seat here')
  if(want&&p.seated&&p.seatContact)return end(true,'Already seated on bench')
  if(!want&&!p.sitProgress){
    p.crouch=a.bend*(1-ease(clamp(a.t/.5,0,1)));rest(p)
    if(a.t>=.5)end(true,'Standing')
    return
  }
  if(want&&!p.sitProgress){
    if(p.air||p.vy)return end(false,'Stand on the ground before sitting')
    if(!a.seat){
      const candidates=[0,-.64,.64].map(dx=>pos(bench.x+dx,0,bench.z+.665))
        .filter(t=>clearSeat(s,n,t.x)&&!blocked(s,n,t.x,t.z,0)).sort((x,y)=>dist(p,x)-dist(p,y))
      if(!candidates.length)return end(false,'No open seat with foot clearance')
      a.seat=candidates[0]
    }
    if(!clearSeat(s,n,a.seat.x))return end(false,'Seat occupied')
    const arrived=steer(s,n,p,a,a.seat,.008,dt)
    if(arrived===false)return end(false,'Seat approach blocked')
    if(!arrived)return
    const dy=wrap(pi-p.yaw)
    p.yaw=wrap(p.yaw+clamp(dy,-dt*3.5,dt*3.5))
    p.pitch+=clamp(-.06-p.pitch,-dt*3,dt*3)
    p.crouch=Math.max(0,p.crouch-dt*1.5);rest(p)
    if(Math.abs(dy)>.001||p.gait?.swing||p.crouch>.001)return
    p.seatAnchor=pos(p.x,0,p.z)
  }
  const spot=p.seatAnchor
  if(!spot)return end(false,'No measured seating anchor')
  if(!want&&blocked(s,n,spot.x,spot.z,0))return end(false,'Standing space blocked')
  if(want&&!clearSeat(s,n,spot.x))return end(false,'Seat no longer clear')
  a.startBend??=p.sitProgress
  const t=clamp((a.transfer=(a.transfer||0)+dt)/.88,0,1)
  p.sitProgress=a.startBend+((want?1:0)-a.startBend)*ease(t)
  p.z=spot.z-.485*p.sitProgress;p.x=spot.x;p.yaw=pi
  p.crouch=(.91-(bench.top+.10))*p.sitProgress
  p.seated=null;p.seatContact=null
  rest(p)
  if(t<1)return
  if(!want){delete p.seatAnchor;return end(true,'Standing on both feet')}
  const contact=pos(p.x,p.y+.91-p.crouch-.10,p.z)
  if(Math.abs(contact.y-bench.top)>.001||Math.abs(contact.x-bench.x)+.22>bench.rx||
    Math.abs(contact.z-bench.z)+.15>bench.rz)return end(false,'Seat support missed')
  p.seated='bench';p.seatContact=contact
  end(true,s.cast?.[n]?.look?.size<1?'Seated on bench with feet off the floor':'Seated on bench with hip support and planted feet')
}
function turnTo(p,b){if(dist(p,b)>.001)p.yaw=angle(p,b)}
function validHand(p,b,bend=p.crouch){return Math.hypot(dist(p,b),p.y+1.24-bend-b.y)<1.01}
// Test the same stance that Take will actually use at contact. This is a
// geometric check only. Ownership, speed and contact are separate motor gates.
export function pickupReach(p,b){
  const bend=clamp(1.02-b.y,0,.8),distance=dist(p,b)
  const ok=distance<=.82&&b.y<=2.15&&validHand(p,b,bend)
  return {ok,bend,distance,from:coords(p),position:coords(b)}
}
export function ungrip(s,p,slot='held'){
  const item=s.items[p[slot]];p[slot]=null
  if(slot==='held'){p.offer=null;delete p.brace}
  return item
}
// A release needs actual free space on a reachable portion of the surface.
// Keep the candidate stable while the arm moves, then recheck for interference.
export function surfaceForItem(id,b,s){
  const half=itemHeight(id,b)
  if(!b||!half)return null
  for(const [name,t] of Object.entries({...surfaces,...roomTops(s)})){
    if(Math.abs(b.x-t.x)<=t.rx&&Math.abs(b.z-t.z)<=t.rz&&Math.abs(b.y-half-t.top)<.015)return name
  }
  return Math.abs(b.y-half)<.015?'floor':null
}
export function restingSurface(s,id){
  const b=s.items[id]
  if(!b||owner(s,id)||Math.hypot(b.vx||0,b.vy||0,b.vz||0)>.035)return null
  return id[0]==='t'&&owns(s,id)?support(s,id):surfaceForItem(id,b,s)
}
function clearFloor(s,p,item,t){
  if(p.y>.01)return false
  const carried=s.items[item],w=itemWidth(item,carried),d=itemDepth(item,carried),radius=Math.max(w,d),r=Math.hypot(t.x,t.z)
  if(r>6.98-radius){
    if(s.practiceRoom||r<land.shell+radius||r>land.edge-radius)return false
    const who=Object.keys(s.people).find(n=>s.people[n]===p)
    if(!who||blocked(s,who,t.x,t.z,0,true))return false
  }
  if(Object.values(s.people).some(q=>dist(q,t)<.25+radius))return false
  for(const box of [...Object.values(surfaces),...(s.practiceRoom?[]:Object.values(roomSolids(s))),board]){
    if(Math.abs(t.x-box.x)<box.rx+w+.03&&Math.abs(t.z-box.z)<box.rz+d+.03)return false
  }
  return freeSpace(s,item,t)
}
function freeSpace(s,item,t){
  const a=s.items[item]
  return !Object.entries(s.items).some(([id,b])=>id!==item&&!b.hidden&&
    Math.abs(t.x-b.x)<itemWidth(item,a)+itemWidth(id,b)+.008&&Math.abs(t.z-b.z)<itemDepth(item,a)+itemDepth(id,b)+.008&&
    Math.abs(t.y-b.y)<itemHeight(item,a)+itemHeight(id,b))
}
// The prop solver keeps boxes axis aligned. At a turn, slide both contact
// points along the faces without moving the centre or changing ownership.
function brace(p,b){
  const r=width.cube/Math.max(Math.abs(Math.cos(p.yaw)),Math.abs(Math.sin(p.yaw)))
  p.hand=offset(b,p.yaw,r,0,0);p.left=offset(b,p.yaw,-r,0,0)
}
function carryPoint(p){
  const low=clamp(p.crouch/.78,0,1)
  return local(p,0,1.14-.10*low,.51+.03*low)
}
function cubeBlock(s,n,t){
  const r=width.cube
  if(t.y<r-.001)return 'floor'
  for(const [id,b] of [...Object.entries(surfaces),...Object.entries(roomSolids(s)),...Object.entries(roomTops(s)),['board',board]]){
    if(t.y-r<b.top-.001&&Math.abs(t.x-b.x)<b.rx+r&&Math.abs(t.z-b.z)<b.rz+r)return id
  }
  for(const [other,q] of Object.entries(s.people)){
    if(other===n||q.away||t.y-r>q.y+1.76-q.crouch||t.y+r<q.y)continue
    if(Math.hypot(Math.max(0,Math.abs(t.x-q.x)-r),Math.max(0,Math.abs(t.z-q.z)-r))<.216)return other
  }
  if(!freeSpace(s,'cube',t))return 'another item'
  if(!inside(t)){
    for(const y of [t.y-r+.001,t.y,t.y+r])if(noRoomFor(s,t.x,y,t.z,r))return 'blocks'
  }else if(Math.hypot(t.x,t.z)>land.inner&&!(Math.abs(t.x)<land.rail-r&&t.z>0))return 'shell'
  return ''
}
function takeCube(s,n,p,a,b,dt,end){
  const fail=why=>end(false,why)
  const capacity=liftFacts(s,n,'cube',{both:true})
  if(!capacity.canLift)return fail(capacity.text)
  if(!a.both||p.heldLeft||p.held&&!p.brace)return fail('The cube needs both hands free. Take it without choosing a side.')
  if(a.lift){
    const t=clamp((a.t-a.lift)/.74,0,1)
    p.crouch=.78*(1-ease(t));rest(p)
    if(t===1)end(true,'Both hands hold the cube.')
    return
  }
  if(!b||owner(s,'cube')||p.air||Math.abs(b.y-p.y-h.cube)>.01)return fail('Need a loose cube on level ground.')
  if(Math.hypot(b.vx||0,b.vy||0,b.vz||0)>.12)return fail('Cube moving too fast to grip.')
  if(!a.face){
    if(dist(p,b)>.82)return fail('Approach the cube first.')
    a.face=[0,pi/2,pi,-pi/2].map(yaw=>({...offset(b,yaw,0,0,-.54),yaw}))
      .filter(q=>!blocked(s,n,q.x,q.z,p.y)).sort((q,r)=>dist(p,q)-dist(p,r))[0]
    if(!a.face)return fail('No clear face of the cube.')
    a.centre={...b}
  }
  if(gap(b,a.centre)>.01)return fail('The cube moved away.')
  if(!a.reachAt){
    const arrived=steer(s,n,p,a,a.face,.001,dt)
    if(arrived===false)return fail('No clear approach to a cube face.')
    if(!arrived)return
    const turn=wrap(a.face.yaw-p.yaw)
    p.yaw=wrap(p.yaw+clamp(turn,-dt*4,dt*4));rest(p)
    if(Math.abs(turn)>.001)return
    a.reachAt=a.t;a.right={...p.hand};a.left={...p.left}
  }
  const t=clamp((a.t-a.reachAt)/.76,0,1),u=ease(t)
  p.crouch=a.bend+(.78-a.bend)*u;delete p.elbows
  brace(p,b)
  // Approach outside the corners, then close the palms on opposite faces.
  const arc=.123*Math.sin(pi*u)
  p.hand=offset(mix(a.right,p.hand,u),p.yaw,arc,0,0)
  p.left=offset(mix(a.left,p.left,u),p.yaw,-arc,0,0)
  if(t<1)return
  for(let i=0;i<=12;i++){
    const obstacle=cubeBlock(s,n,carryPoint({...p,crouch:.78*(1-i/12)}))
    if(obstacle)return fail('Cannot lift the cube past '+obstacle+'.')
  }
  if(gap(mix(p.hand,p.left,.5),b)>.005||!validHand(p,p.hand)||!validHand(p,p.left))return fail('Missed the cube.')
  p.held='cube';p.brace='left';a.lift=a.t
  noise(s,n,b,'picked up cube',2)
}
function placePoint(s,p,id){
  const box=flat(s,id),item=p.held,a=s.items[item],half=itemHeight(item,a)
  if(id==='floor'){
    // A floor placement lowers the hand to clear ground. Dropping vertically
    // beside the whiteboard can instead deposit the object on the tray.
    for(const degrees of [0,25,-25,50,-50,75,-75,105,-105,135,-135,180]){
      for(const reach of [.57,.46,.66]){
        const t=offset(p,p.yaw+degrees*rad,0,half,reach)
        if(clearFloor(s,p,item,t))return t
      }
    }
    return
  }
  if(!box)return
  const rx=box.rx-itemWidth(item,a)-.01,rz=box.rz-itemDepth(item,a)-.01
  if(a?.half&&(rx<0||rz<0))return
  const center=pos(clamp(p.x,box.x-rx,box.x+rx),box.top+half,clamp(p.z,box.z-rz,box.z+rz))
  let best,d=.9
  // Search from the nearest usable point, so a filled tray does not overlap the pen.
  for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++){
    const t=pos(center.x+i*.09,center.y,center.z+j*.09)
    if(Math.abs(t.x-box.x)>rx+1e-6||Math.abs(t.z-box.z)>rz+1e-6)continue
    const next=dist(p,t)
    if(next<d&&freeSpace(s,item,t)){d=next;best=t}
  }
  return best
}
function completeGrip(p,a,end,why,point='hand'){
  // Resume from measured contact rather than teleporting from the ground or a giver.
  if(!a.lift){a.lift={at:a.t,hand:{...p[point]},bend:p.crouch,pitch:p.pitch};return}
  const t=clamp((a.t-a.lift.at)/(.46+.63*a.lift.bend),0,1),u=ease5(t)
  p.crouch=a.lift.bend*(1-u)
  if(a.op==='take'&&Number.isFinite(a.lift.pitch))p.pitch=a.lift.pitch+(a.pitch-a.lift.pitch)*u
  rest(p)
  p[point]=mix(a.lift.hand,p[point],u)
  p[point].y+=.09*Math.sin(pi*u)+.053*a.lift.bend*Math.sin(2*pi*u)
  if(p.elbows&&t<1)delete p.elbows[point==='left'?'left':'right']
  if(t===1)end(true,why)
}
function paintStroke(s,a,u,v){
  u=Math.round(u*1e4)/1e4;v=Math.round(v*1e4)/1e4
  const from=a.prev||[u,v]
  if(a.op!=='wipe')sheet(s,a).lines.push([...from,u,v,a.op==='erase'?'#ffffff':a.color,a.op==='erase'?.058:a.op==='spray'?.035:a.width||.006,...(a.style?[a.style]:[])])
  a.prev=[u,v]
}

const libraryAction=a=>a.op==='move'&&['review','keep','teach','learn'].includes(a.cmd)
const whileSeated=new Set(['sit','stand','gaze','wave','salute','raise','pose','hold','rest','tilt','look','type','point','body','fire','face','move','posture','muscle',...seatedOps])
function act(s,n,p,dt){
  if(!p.action&&p.queue.length){
    // From the desk chair the body gets up by itself for a step that needs its legs, as it does from the floor.
    if(p.seatAnchor?.desk&&p.sitProgress&&!whileSeated.has(p.queue[0].op))p.queue.unshift({op:'stand',target:'',amount:0,points:[]})
    if(p.offer&&p.queue[0].op!=='handover'&&!libraryAction(p.queue[0])){p.offer=null;p.touch='Offer withdrawn'}
    delete p.lower
    if(['turn','walk','sidestep','jump','approach','sit','search','look','give'].includes(p.queue[0].op)&&p.joints){
      for(const side of sides)for(const key of ['Hip','Knee','Ankle'])delete p.joints[side+key]
    }
    if(['look','approach','search','give'].includes(p.queue[0].op)&&!p.sitProgress&&p.joints){
      for(const key of ['headYaw','headPitch','eyeYaw','eyePitch','torsoYaw','torsoPitch'])delete p.joints[key]
    }
    if(activityOps.includes(p.queue[0].op)&&!p.sitProgress)p.joints={}
    const next=p.queue.shift(),point=grips[next.hand||'right'].point
    p.action={...next,t:0,start:coords(p),yaw:p.yaw,pitch:p.pitch,bend:p.crouch,origin:{...p[point]}}
  }
  const a=p.action
  if(!a||!dt)return
  const {op,target:id,amount}=a, b=s.items[id],q=s.people[id],goal=id==='floor'?(a.destination??=locate(s,n,id)):locate(s,n,id)
  const grip=grips[a.hand||'right']
  const end=(ok,why)=>finish(s,n,ok,why), fail=why=>end(false,why)
  if(['draw','erase','wipe','spray','lay','write','cook','type','make'].includes(op))a.realElapsed=(a.realElapsed||0)+dt/Math.max(.05,worldSpeed(s))
  a.t+=dt
  if(op==='muscle')return // Complete after measuring this tick's solved pose and loads.
  const f=clamp(a.t/.55,0,1)
  if(a.t>(a.walkAllowance||0)+(a.limit||(op==='wipe'?60:op==='nap'?70:openOps.includes(op)?90:24)))return fail(a.scan?'Search timed out for '+id:'Movement timed out')
  if(op==='arena'){const r=arenaCommand(s,n,a.command);return end(r.ok,r.text)}
  if(a.rising){if(!p.fall)end(true,'Back on my feet');return}
  if(libraryAction(a))return moves.advanceMove(s,n,p,a,dt,kit,end)
  if(p.fall){
    if(op!=='stand'&&op!=='getup')return fail('On the ground. Get up before moving')
    a.rising=requestRise(p)
    return
  }
  if(p.recline&&op!=='getup'&&!['lie','hold','gaze','look','tilt'].includes(op))
    return fail('Get up before moving')
  if(op==='move'||op==='posture')return moves.advanceMove(s,n,p,a,dt,kit,end)
  if(s.practiceRoom&&!['pose','turn','gaze','tilt','walk','sidestep','jump','crouch','raise','salute','wave','look','approach','rest','hold','stand'].includes(op))
    return fail('No props or other bodies in the practice room')
  if(q?.away)return fail(id+' is not in the room')
  if((p.seated||p.sitProgress)&&(!whileSeated.has(op)||op==='type'&&p.seated!=='computer'))
    return fail('Stand before moving or interacting')
  if(p.brace&&!['walk','sidestep','turn','tilt','gaze','hold','drop','stand'].includes(op)&&!(op==='take'&&a.lift))
    return fail('Both hands support the cube. Drop it first.')
  if(op==='lie'||op==='getup'&&p.recline){
    if(p.held||p.heldLeft||p.ride||p.air||p.vy)return fail('Need the floor and free hands')
    if(op==='lie'&&(!p.ground||p.crouch<.61))return fail('Sit down on the ground first')
    if(a.fromLie==null){
      if(op==='lie')for(const d of [-.88,-.47,.44,.87]){
        const q=local(p,0,0,d)
        if(blocked(s,n,q.x,q.z,p.y))return fail('Need clear floor space to lie down')
      }
      a.fromLie=p.recline||0
      if(op==='lie'&&!a.fromLie)p.beforeLie=p.pitch
    }
    const t=clamp(a.t/1.26,0,1)
    p.recline=a.fromLie+((op==='lie'?1:0)-a.fromLie)*ease5(t)
    const base=p.beforeLie??-.045
    // Tuck the chin as the forearms take weight. The head is the last
    // link to settle, and the first to lift on the reverse transfer.
    p.pitch=base+(1.45-base)*p.recline*(.32+.68*p.recline)
    p.crouch=.62;p.ground=true;rest(p)
    if(t===1){
      if(op==='lie')return end(true,'Lying on the floor')
      delete p.recline;delete p.beforeLie;a.t=0
    }
    return
  }
  if(openOps.includes(op))return open(s,n,p,a,dt,end,kit)
  if(p.ride)return fail('Get off first')
  if(activityOps.includes(op))return activity(s,n,p,a,dt,end,kit)
  if(op==='build'){
    const result=build(s,n,id,amount)
    return end(result.ok,result.message)
  }
  if(op==='sit'||op==='stand')return seatMotion(s,n,p,a,dt,end)
  if(op==='hold'){
    if(a.t>=clamp(amount,.05,10))end(true,'Held position')
    return
  }
  if(op==='rest'){
    const j=p.joints??={}
    a.from??={...j}
    for(const key of Object.keys(j))j[key]=a.from[key]*(1-ease(f))
    if(!p.seated&&!p.sitProgress)p.crouch=a.bend*(1-ease(f))
    rest(p)
    if(f===1){p.joints={};end(true,'Returned to neutral')}
    return
  }
  if(op==='pose'){
    if((p.seated||p.sitProgress)&&/(Hip|Knee)$/.test(a.joint))return fail('Stand before leg practice')
    const j=p.joints??={},key=a.joint
    const side=key.startsWith('left')?'left':'right',other=side==='left'?'right':'left'
    if((key.endsWith('Knee')||key.endsWith('Hip'))&&amount&&(j[other+'Hip']||j[other+'Knee']))
      return fail('Keep a supporting leg. Lower the '+other+' leg first.')
    const goal=jointTarget(j,key,amount),start=a.from??=(j[key]||0)
    const t=clamp(a.t/Math.max(.22,Math.abs(goal-start)/170,minDuration(key,goal-start)),0,1)
    j[key]=start+(goal-start)*ease(t)
    if(key.endsWith('Hand'))for(const finger of digits)j[side+finger]=j[key]
    rest(p)
    if(t===1){
      const blocked=/(Shoulder|Elbow)/.test(key)?p.motor?.[side]?.blocked:/Hip|Knee/.test(key)?p.motor?.[side]?.legBlock:null
      if(blocked){j[key]=start;return fail('My '+side+' side was blocked by '+blocked+'.')}
      a.amount=goal
      end(true,key+' at '+round(goal)+'°'+(goal===amount?'':' (joint limit)'))
    }
    return
  }
  if(op==='gaze'||(p.sitProgress&&op==='look')){
    if(id&&!goal)return fail('No observed position for '+id+'. '+(p.sitProgress?'Stand and search.':'Use search to scan for the target.'))
    const j=p.joints??={}
    if(!a.axes){
      const yaw=goal?wrap(angle(p,goal)-p.yaw)/rad-(j.torsoYaw||0):amount
      const pitch=goal?(Math.atan2(goal.y-(p.y+1.6-p.crouch),dist(p,goal))-p.pitch)/rad-(j.torsoPitch||0):0
      const eyeYaw=clamp(yaw*.32,-28,28),eyePitch=clamp(pitch*.32,-25,25)
      a.axes={eyeYaw,eyePitch,headYaw:clamp(yaw-eyeYaw,-75,75),headPitch:clamp(pitch-eyePitch,-50,50)}
      a.from={...j}
    }
    for(const [key,goal] of Object.entries(a.axes)){
      const start=a.from[key]||0
      j[key]=start+(goal-start)*ease(clamp(a.t/(key.startsWith('eye')?.14:.52),0,1))
    }
    if(a.t>=.52)end(true,'Gaze heading '+round(gazeAngles(p).yaw/rad)+'°')
    return
  }
  if(op==='walk'||op==='sidestep'){
    if(!amount)return fail('Supply a nonzero distance in metres')
    const to=p.yaw+(op==='sidestep'?pi/2:0),left=Math.abs(amount)-(a.travel||0)
    a.pace??=(op==='sidestep'?1.02:amount<0?1.15:1.55)*carryPace(s,n)
    const d=Math.max(0,travel(a,a.t)-(a.travel||0))
    if(left<1e-7)return end(true,'Moved '+round(a.travel||0)+' m')
    if(!move(s,n,Math.sin(to)*d*Math.sign(amount),-Math.cos(to)*d*Math.sign(amount)))return fail(p.touch+(p.touch==='Blocked by blocks'?'.'+wayIn(s,p):''))
    a.travel=(a.travel||0)+d;return
  }
  if(op==='turn'||op==='tilt'){
    const duration=Math.max(.32,Math.abs(amount)/139+.14)
    const progress=ease(clamp((a.t-(op==='turn'?.085:0))/duration,0,1))
    if(op==='turn'){
      // Turn the eyes and head into an ordered turn, unless either has
      // a resident-specified orientation. Withdraw only our own offsets.
      const j=p.joints??={}
      a.lead??=j.eyeYaw==null&&j.headYaw==null&&!p.face?.gaze
      if(a.lead){
        const head=ease(clamp((a.t-.047)/Math.max(.25,duration-.067),0,1))
        const eye=ease(clamp(a.t/Math.max(.18,duration-.14),0,1))
        j.headYaw=clamp((head-progress)*amount,-31,31)
        j.eyeYaw=clamp((eye-head)*amount,-21,21)
      }
      const yaw=wrap(a.yaw+amount*rad*progress)
      if(p.brace&&cubeBlock(s,n,carryPoint({...p,yaw})))return fail('Not enough room to turn with the cube.')
      p.yaw=yaw
    }
    else p.pitch=clamp(a.pitch+amount*rad*progress,-1.42,1.34)
    rest(p)
    if(progress===1)end(true,'Turned to '+round((op==='turn'?p.yaw:p.pitch)/rad)+'°')
    return
  }
  if(op==='jump'){
    if(!a.started){
      if(!a.paid){const cost=spend(s,n,a.how==='high'?'highJump':'jump');if(!cost.ok)return fail(refusal(cost));a.paid=true}
      // Compress and extend while grounded. Leave the ballistic arc unchanged.
      const t=clamp(a.t/.178,0,1)
      p.crouch=a.bend+Math.min(.134,.8-a.bend)*Math.sin(pi*t)**2
      rest(p)
      if(t===1){p.crouch=a.bend;jumpStart(s,p,a);p.vy=a.how==='high'?6.85:3.95;a.started=true}
    }else{
      const landed=jumpResult(s,p,a)
      if(!p.vy&&!p.motor?.landing)end(true,landed||'Landed')
    }
    return
  }
  if(op==='crouch'){p.crouch=a.bend+(clamp(amount,0,.8)-a.bend)*f;rest(p);if(f===1)end(true,'Height changed');return}
  if(op==='raise'){
    // Anatomical sides, independent of viewer orientation. A saved queue
    // from an earlier version must not fall back to the occupied right hand.
    if(!sides.includes(id)||!Number.isFinite(amount)||amount<.6||amount>1.97)
      return fail('Raise requires an explicit side and valid height.')
    const left=id==='left',key=left?'left':'hand',sign=left?-1:1
    const height=hand=>round(hand.y-p.y)
    const r=a.raise??={side:id,held:left?p.heldLeft:p.held,otherHeld:left?p.held:p.heldLeft,
      initial:height(p[key]),leftPeak:height(p.left),rightPeak:height(p.hand),requested:amount,
      targetHeight:round(amount-p.crouch),overheadHeight:round(1.9-p.crouch)}
    a.startHand??={...p[key]}
    // Keep an overhead reach close to the shoulder. Do not drive the
    // opposite arm or its grip, even if it is currently carrying a prop.
    const high=clamp((amount-1.6)/.34,0,1)
    const target=local(p,sign*(.39-.12*high),amount,.25-.19*high)
    const progress=ease5(clamp(Math.min(a.t/.52,(1.9-a.t)/.49),0,1))
    if(p.elbows)delete p.elbows[id]
    p[key]=mix(a.startHand,target,progress)
    if(high)p[key]=offset(p[key],p.yaw,0,0,1.15*high*progress*(1-progress))
    r.leftPeak=Math.max(r.leftPeak,height(p.left))
    r.rightPeak=Math.max(r.rightPeak,height(p.hand))
    if(a.t>=.48&&a.t<=1.48)r.reached=height(p[key])
    if(a.t>=1.9){
      const ok=Number.isFinite(r.reached)&&Math.abs(r.reached-r.targetHeight)<=.015
      r.overhead=ok&&r.reached>=r.overheadHeight
      const grip=r.held?'holding '+r.held:'empty'
      end(ok,ok?id+' hand reached '+r.reached.toFixed(2)+' m ('+grip+'), then returned.':'Unconfirmed '+id+' hand height.')
    }
    return
  }
  if(['wave','salute'].includes(op)){
    const k=id==='left'?'left':'hand',sgn=k==='left'?-1:1
    const target=op==='salute'?local(p,sgn*.176,1.58,.169):local(p,sgn*(.42+(op==='wave'?Math.sin(a.t*14)*.15:0)),1.75,.28)
    a.waveFrom??={...p[k]}
    const u=ease(clamp(Math.min(a.t,1.5-a.t)/.62,0,1))
    p[k]=offset(mix(a.waveFrom,target,u),p.yaw,sgn*.072*Math.sin(pi*u),0,.212*Math.sin(pi*u))
    if(a.t>1.5)end(true,op+' completed with '+(sgn<0?'left':'right')+' hand')
    return
  }
  // A resident choosing give can acquire and approach a moving recipient.
  // Never steer toward a hidden body's actual coordinates. The player still
  // controls their own travel. No motor here accepts for the other person.
  const offerApproach=op==='give'&&s.minds[n]&&!a.extending
  if(offerApproach&&(!q||q===p||!p.held))return fail(!p.held?'Right hand empty':'Choose another person')
  if(op==='approach'||op==='look'||op==='search'||offerApproach){
    if(!id||id===n)return fail('Choose another visible target')
    if(op==='approach'&&b&&owner(s,id)===n)return fail('You already carry the '+id+'. Check hands, belt and pocket.')
    if(!goal||a.scan||op==='search'&&s.minds[n]){
      if(!fixtures[id]){
        const located=search(s,n,p,a,id,dt)
        if(located===false)return fail('Could not locate '+id+' after a bounded scan')
        if(!located||!goal)return
      }
    }
    if(!goal)return fail('No location for '+id)
    if(op==='approach'||offerApproach){
      let point=goal,near=id==='center'?centerTolerance-.02:q?1.09:id==='wall'?.82:id==='rug'?plot.half+.5:.62
      // Route to observed positions. Invalidate an old edge when the remembered
      // item moves. Never navigate to an unseen item's real coordinates.
      const surface=b?surfaceForItem(id,goal,s):null
      if(b&&a.edgeItem&&dist(a.edgeItem,goal)>.035){
        delete a.edge;delete a.path;delete a.edgeItem
      }
      if(id==='board'||id==='tray'||surface==='tray'){
        point=a.edge??=surface==='tray'?trayPoint(s,n,goal):{x:clamp(p.x,-1.82,1.82),z:-3.34}
        near=surface==='tray'?.015:.07
      }else if(id==='bench'||id==='table'){
        point=a.edge??=edgeGoal(s,n,surfaces[id])
        if(!point)return fail('No clear edge of '+id)
        near=.055
      }else if(surface==='table'||surface==='bench'||roomTops(s)[surface]){
        const position=a.edge??=reachPoint(s,n,roomSolids(s)[surface]||surfaces[surface],goal)
        if(position){point=position;near=.015}
        else near=.8
      }
      if(b&&a.edge&&!a.edgeItem)a.edgeItem={x:goal.x,z:goal.z}
      const arrived=steer(s,n,p,a,point,near,dt)
      if(arrived===false){
        if(q&&s.minds[n]&&!s.minds[n].seen[id]&&!a.reacquired){
          a.reacquired=true;a.scan={phase:0,arc:0};delete a.path;return
        }
        return fail(p.touch+'; no clear path to '+id)
      }
      if(!arrived)return
      if(id==='center'){
        const error=dist(p,center)
        if(error>centerTolerance||Math.abs(p.y)>.03)return fail('Center not reached on the floor')
        return end(true,'Reached room center within '+round(error)+' m')
      }
    }
    const d=dist(p,goal),faceBoard=op==='approach'&&(id==='board'||id==='tray')
    const yaw=faceBoard?0:d>.02?angle(p,goal):p.yaw
    const incline=faceBoard?(id==='board'?0:-.89):clamp(Math.atan2(goal.y-(p.y+1.6-p.crouch),d),-1.42,1.34)
    const dyaw=wrap(yaw-p.yaw)
    p.yaw=wrap(p.yaw+clamp(dyaw,-dt*4,dt*4));p.pitch+=clamp(incline-p.pitch,-dt*3,dt*3)
    rest(p)
    if(Math.abs(dyaw)>.055||Math.abs(incline-p.pitch)>.03)return
    if(s.minds[n]&&(q||b&&owner(s,id)!==n)){
      sense(s)
      if(!s.minds[n].seen[id]){
        if(a.reacquired)return fail('Lost sight of '+id)
        a.reacquired=true;a.scan={phase:0,arc:0};delete a.edge;return
      }
      if(q&&(op==='approach'||offerApproach)&&dist(p,s.minds[n].seen[id])>1.12)return
    }
    if(offerApproach){
      a.extending=true;a.origin={...p.hand};a.extendAt=a.t
      return
    }
    if(op==='approach'&&b&&id!=='cube'){
      if(owner(s,id))return fail('The '+id+' is already carried or stored. No loose item to approach.')
      const check=a.reach=pickupReach(p,b)
      const metres=check.distance.toFixed(3)+' m horizontally'
      if(!check.ok){
        // One correction using the just-refreshed observation. Reaching a
        // route endpoint is insufficient evidence for reaching the object.
        if(!a.correctedReach){
          a.correctedReach=true;delete a.reach
          delete a.edge;delete a.path;delete a.edgeItem
          return
        }
        return fail('Stopped near '+id+' at '+metres+'. Outside pickup reach. Try a different edge.')
      }
      const free=[!p.held&&'right',!p.heldLeft&&'left'].filter(Boolean).join(' and ')
      return end(true,'Reached '+id+' at '+metres+'. Within pickup range. '+
        (free?'Free hand(s) · '+free+'.':'Both hands occupied.')+(a.searched?' Located by scanning.':''))
    }
    if(op==='approach'&&id==='cube')return end(true,'Reached cube. Push, or take with both hands free.')
    end(true,(op==='approach'?'Reached ':'Faced ')+id+(a.searched?' after scanning':''))
    return
  }
  if(op==='catch'){
    if(!b||!['ball','football','orange','apple'].includes(kindOf(id)))return fail('Name a catchable object')
    if(p.held||owner(s,id)||b.hidden)return fail('Need a free hand and a loose object')
    if(a.t>clamp(amount||2,.35,5))return fail('Missed '+id)
    // Track the incoming position under gravity. Possession changes only
    // at measured contact, never at the predicted interception point.
    const speed=Math.hypot(b.vx||0,b.vy||0,b.vz||0)
    if(speed<.15&&b.y<=itemHeight(id,b)+.02)return fail('Use Take for a stationary object')
    const lead=clamp((dist(p,b)-.48)/Math.max(.2,speed),0,.19)
    const aim=pos(b.x+(b.vx||0)*lead,b.y+(b.vy||0)*lead-4.905*lead*lead,b.z+(b.vz||0)*lead)
    const shoulder=local(p,.21,1.415,0)
    const target=mix(shoulder,aim,.572/Math.max(.001,gap(shoulder,aim)))
    p.hand=mix(p.hand,target,dt*2.7/Math.max(.001,gap(p.hand,target)))
    if(gap(p.hand,b)<=.033&&gap(shoulder,b)<.61&&speed<9){
      p.held=id;p.hand=pos(b.x,b.y,b.z)
      const origin={...p.hand}
      end(true,'Caught '+id);p.lower={origin,at:s.time};p.hand=origin
    }
    return
  }
  if(op==='take'){
    if(id==='cube')return takeCube(s,n,p,a,b,dt,end)
    if(!b)return fail('Not graspable')
    if(b.half&&Math.max(...b.half)>.47)return fail('This import is '+(2*Math.max(...b.half)).toFixed(2)+' m across. One hand can carry up to 0.94 m.')
    const team=sharedTake(s,n,id)
    const assessment=team.length>1?teamHandLiftFacts(s,team,id):liftFacts(s,n,id,{both:!!a.both})
    if(!assessment.canLift)return fail(assessment.text)
    if(a.both)return fail('Only the cube has a two-hand grip.')
    if(b.hidden)return fail('The '+id+' has been eaten. A new one grows soon.')
    const {slot,point,label}=grip
    const lift=()=>completeGrip(p,a,end,label+' hand holds '+id,point)
    if(a.lift)return p[slot]===id?lift():fail(label+' grip lost during lift.')
    if(p[slot]===id)return end(true,label+' hand already holds '+id)
    if(p[slot])return fail(label+' hand occupied by '+p[slot]+'. Choose a free hand.')
    if(owner(s,id)&&!team.includes(n))return fail('The '+id+' is already carried or stored.')
    const check=a.reach=pickupReach(p,b)
    if(!check.ok)return fail('Outside pickup reach at '+check.distance.toFixed(3)+' m horizontally. Approach '+id+' again.')
    if(team.length>1){
      const partner=team.find(who=>who!==n),q=s.people[partner],reach=q&&pickupReach(q,b)
      if(!reach?.ok)return fail('Partner '+partner+' is outside pickup reach at '+Number(reach?.distance||0).toFixed(3)+' m horizontally.')
    }
    const duration=.55+.78*Math.max(0,check.bend-a.bend)
    const t=clamp(a.t/duration,0,1)
    a.gripProgress=ease5(clamp((t-.07)/.93,0,1))
    p.crouch=a.bend+(check.bend-a.bend)*ease(t)
    if(!p.face?.gaze)p.pitch=a.pitch+(clamp(Math.atan2(b.y-p.y-1.6+p.crouch,check.distance),-1.2,.85)-a.pitch)*ease5(clamp(t/.48,0,1))
    const dyaw=wrap(angle(p,b)-a.yaw)
    p.yaw=wrap(a.yaw+dyaw*ease(clamp(t/.72,0,1)))
    rest(p)
    p[point]=mix(a.origin,b,a.gripProgress)
    p[point].y+=(.044+.092*check.bend)*Math.sin(pi*a.gripProgress)
    if(p.elbows)delete p.elbows[a.hand]
    if(t===1){
      if(!validHand(p,b)||gap(p[point],b)>.015)return fail(label+' hand missed contact')
      if(Math.hypot(b.vx||0,b.vz||0,b.vy||0)>1.3)return fail('Item moving too fast to grip')
      p[slot]=id;p.touch=label+' hand gripped '+id;noise(s,n,b,'picked up '+id,2)
      lift()
    }
    return
  }
  if(op==='swap'){
    // Cross by separate arcs. The items meet their destination grips before
    // slot ownership changes and remain attached if the action is interrupted.
    a.left??={...p.left}
    p.hand=mix(a.origin,local(p,-.31,p.held?1.05:.9,p.held?.36:.12),f)
    p.left=mix(a.left,local(p,.31,p.heldLeft?1.05:.9,p.heldLeft?.36:.12),f)
    p.hand.y+=.2*Math.sin(pi*f);p.left.y-=.18*Math.sin(pi*f)
    if(f===1){[p.held,p.heldLeft]=[p.heldLeft,p.held];p.offer=null;end(true,'Swapped hands')}
    return
  }
  if(op==='stow'||op==='retrieve'){
    const k=id==='belt'?'belt':'pocket', [from,to]=op==='stow'?['held',k]:[k,'held']
    const done=op+' '+(p[from]||p[to])
    if(a.lift)return completeGrip(p,a,end,done)
    if(!p[from]||p[to])return fail('Source empty or destination full')
    p.hand=mix(a.origin,k==='belt'?local(p,-.23,.93,0):local(p,.2,.78,0),f)
    if(f===1){
      p[to]=p[from];p[from]=p.offer=null
      if(op==='retrieve')return completeGrip(p,a,end,done)
      end(true,done)
    }
    return
  }
  if(op==='accept'){
    const lift=()=>completeGrip(p,a,end,'Received '+p.held)
    if(a.lift)return lift()
    if(p.held)return fail('Right hand occupied by '+p.held+'. Free it before accepting.')
    if(!q||q.offer!==n||!q.held||dist(p,q)>1.65)return fail('No reachable offer from '+(id||'the giver'))
    turnTo(p,q)
    const item=s.items[q.held]
    // Only move our arm. The giver must still be holding out the same item.
    a.expected??=q.held
    if(q.held!==a.expected||!validHand(q,item)||!validHand(p,item)||gap(q.hand,item)>.03)
      return fail('Offer no longer in reach')
    p.hand=mix(a.origin,item,f)
    if(f===1&&gap(p.hand,item)<.015){
      p.held=q.held;ungrip(s,q);q.touch='Passed '+p.held+' to '+n
      const pass={from:id,to:n,item:p.held,at:round(s.time)}
      p.lastTransfer=q.lastTransfer=pass
      q.lower={origin:{...q.hand},at:s.time};p.touch='Gripped '+p.held
      lift()
    }
    return
  }
  if(op==='push')return pushItem(s,n,p,a,b,dt,kit,end)
  if(a.release){
    const r=a.release,now=restingSurface(s,r.item)
    const released=r.item==='cube'?'Released cube from both hands.':'Released '+r.item+' from '+(a.hand||'right')+' hand.'
    if(now!==r.support){r.support=now;r.since=s.time}
    if(now&&s.time-r.since>=.25){
      const hit=op==='drop'||id===now
      r.confirmed=now
      return end(hit,released+' Settled on '+now+(hit?'.':'. Requested '+id+'.'))
    }
    if(s.time-r.at>=4||owner(s,r.item))return end(op==='drop',released+' Resting surface unconfirmed.')
    return
  }
  if(p.brace&&op==='drop'){
    if(f===1){
      const cube=ungrip(s,p)
      Object.assign(cube,mix(p.hand,p.left,.5),{vx:0,vy:0,vz:0})
      a.release={item:'cube',at:s.time};p.touch='Released cube from both hands.'
    }
    return
  }
  if(a.phoneId&&p[grip.slot]!==a.phoneId)return fail('Phone no longer in hand.')
  if(!p[grip.slot])return fail(grip.label+' hand empty')
  if(op==='give'){
    if(!q||q===p||dist(p,q)>1.65)return fail('Recipient out of reach')
    turnTo(p,q)
    const mid=mix(local(p,0,1.12,0),local(q,0,1.12,0),.5)
    if(!validHand(p,mid)||!validHand(q,mid))return fail('No shared hand reach')
    const reach=ease5(clamp((a.t-(a.extendAt||0))/.55,0,1))
    p.hand=mix(a.origin,mid,reach)
    if(reach===1){p.offer=id;end(true,'Offering '+p.held+' to '+id+'. Waiting for acceptance.');noise(s,n,p,'offer for '+id,2.2)}
    return
  }
  if(op==='place'||op==='drop'||op==='throw'){
    const item=p[grip.slot]
    if(op==='throw'){
      const cocked=local(p,.36,1.45,-.14)
      const swing=clamp((f-.52)/.48,0,1)
      p.hand=f<.52?mix(a.origin,cocked,ease5(f/.52)):mix(cocked,local(p,.12,1.4,.6),swing*swing)
      p.hand.y+=.074*Math.sin(pi*swing)
    }
    if(op==='place'){
      const t=a.place??=placePoint(s,p,id)
      if(!t)return fail(id==='floor'?'No clear floor within reach. Move away from furniture.':flat(s,id)&&dist(p,flat(s,id))<1.3?'There is no free space left there for this':'No clear reach. Approach a free edge of '+(id||'the requested surface')+'.')
      const yaw=wrap(angle(p,t)-a.yaw)
      p.yaw=wrap(a.yaw+ease(f)*yaw)
      p.crouch=a.bend+(clamp(1.02-t.y,0,.8)-a.bend)*f;rest(p)
      p.hand=mix(a.origin,t,f)
      p.hand.y+=.08*Math.sin(f*pi)
      if(f===1&&(!validHand(p,t)||!(id==='floor'?clearFloor(s,p,item,t):freeSpace(s,item,t))))return fail('Placement blocked')
    }
    if(f===1){
      const thing=ungrip(s,p,grip.slot);Object.assign(thing,p[grip.point])
      if(op==='throw'){const speed=clamp(amount||4,1,9);thing.vx=Math.sin(p.yaw)*speed;thing.vz=-Math.cos(p.yaw)*speed;thing.vy=2.9}
      const origin=p.hand,bend=p.crouch
      p.crouch=a.bend
      if(op==='throw'){
        end(true,'Released '+item)
        p.lower={origin,at:s.time,follow:true};p.hand=origin
      }
      else{
        Object.assign(thing,{vx:0,vy:0,vz:0})
        a.release={item,at:s.time}
        p.touch='Released '+item+' from '+(a.hand||'right')+' hand. Checking support.'
        rest(p)
      }
      if(op!=='drop'){
        p.lower={origin,at:s.time}
        if(op==='place'){
          Object.assign(p.lower,{bend,returnBend:a.bend})
          p.crouch=bend
        }
        p.hand=origin
      }
    }
    return
  }
  if(!['draw','erase','spray','wipe'].includes(op))return fail('Unsupported motor request')
  if(kindOf(p.held||'')!==({draw:'pen',erase:'eraser',wipe:'eraser',spray:'spray'})[op])return fail('Wrong tool in right hand')
  if(op==='spray'&&id!=='board'){
    const d=Math.hypot(p.x,p.z),t=b||fixtures[id]
    let v
    if(id==='wall'&&d>5.45&&!(p.z>0&&Math.abs(p.x)<1.2)&&!(p.z<0&&Math.abs(p.x)<2.1)){const x=p.x/d,z=p.z/d;v=[x*6.93,1.3,z*6.93,-x,0,-z]}
    else if(id==='floor') {const c=local(p,0,0,.58);v=[c.x,.011,c.z,0,1,0]}
    else if(t&&dist(p,t)<1.75&&(b||['bench','tray','table'].includes(id)))v=[t.x,t.y+(itemHeight(id,b)||0)+.01,t.z,0,1,0]
    else return fail('No spray surface within reach')
    const [x,y,z,nx,ny,nz]=v;turnTo(p,{x,z});p.hand=local(p,.18,1.1,.6)
    if(f===1){
      s.paint.push({x,y,z,nx,ny,nz,r:.19,color:a.color,item:b?id:null})
      if(b?.half){const t=s.things.find(t=>t.id===id&&t.made);if(t){t.madePaint=a.color;s.thingRev=(s.thingRev||0)+1}}
      end(true,'Sprayed '+id)
    }
    return
  }
  const stand=a.board&&boardSpots.find(b=>b.id===a.board)
  if(stand&&stand.id!=='wall')return onBoard(p,a,stand,()=>ink(s,n,p,a,dt,end))
  ink(s,n,p,a,dt,end)
}
function ink(s,n,p,a,dt,end){
  const {op,target:id}=a,fail=why=>end(false,why),page=sheet(s,a)
  // Board contact follows a short arm chain. Let backlog pacing speed up strokes,
  // while keeping each solved hand step inside the rig's reachable envelope.
  const pace=dt?Math.min(1.25,workDelta(s,n,dt)/dt):1,handDt=dt*pace,walkDt=dt*Math.min(2,pace)
  if(op==='draw'&&a.strokes)return drawPath(s,n,p,a,page,dt,end,{move,steer,mix},Math.min(1,pace))
  // Another artist at the same board gets a moment to step aside.
  const shift2=dx=>{dx=clamp(dx,-walkDt*1.25,walkDt*1.25);if(Math.abs(dx)<.001||move(s,n,dx,0)){a.waited=0;return true}return s.people[p.touch.replace('Blocked by ','')]&&(a.waited=(a.waited||0)+dt)<7?null:false}
  if(op==='wipe'&&!a.reserved){
    if(id&&id!=='board')return fail('Wipe is for the board')
    if(p.z> -2.85||Math.abs(p.x)>2.75)return fail('Approach board first')
    const path=wipePath(page.lines)
    if(!path)return fail('Board has marks outside reach')
    if(!path.length){page.lines=[];return end(true,'Board already clear')}
    a.points=path
  }
  if(!a.points.length)return fail('Supply normalized stroke points')
  if(!a.reserved){
    if(a.points.some(([,v])=>2.65-v*2>2.08))
      return fail('Path includes a mark above reach. Use v from 0.29 to 0.93. No marks changed.')
    // Reserve enough slots for every segment before touching the board. Avoid
    // partial strokes at the cap, including when two bodies try to draw at once.
    if(op==='wipe'&&Object.values(s.people).some(o=>o!==p&&o.action?.reserved&&(o.action.board||'wall')===(a.board||'wall')))return fail('Board already in use')
    const limit=a.points.reduce((sum,[u,v],i)=>!i?1:
      sum+Math.max(1,Math.ceil(Math.hypot(4*(u-a.points[i-1][0]),2*(v-a.points[i-1][1]))/.05)),0)
    // Erasure is stored as white strokes. Keep a bounded reserve so the pen
    // cannot consume every available segment and strand the eraser.
    a.capacity=op==='erase'?6512:6000
    if(op!=='wipe'&&page.lines.length+limit>a.capacity)return fail('Too little board space for this path. Use a shorter path or request a whole-board wipe.')
    a.reserved=true
  }
  if(p.z> -2.85||Math.abs(p.x)>2.75)return fail('Approach board first')
  const [u,v]=a.points[a.index||0]
  const mark=pos((u-.5)*4,2.65-v*2,-4.10)
  const writing=op==='draw'
  if(mark.y>2.08)return fail('Mark above reach. Use v between 0.29 and 0.93.')
  function closeStroke(){
    const origin=p.hand,bend=p.crouch
    if(op==='wipe')page.lines=[]
    end(true,op==='wipe'?'Board wiped by contact, 0 marks remain':'Board contact recorded, '+a.index+' points')
    p.lower={origin,bend,at:s.time,writing:op==='draw'};p.hand=origin
    noise(s,n,p,op+' on board',4)
  }
  function paintTo(u,v,reached,sampled){
    if(sampled){
      paintStroke(s,a,(p.hand.x/4)+.5,(2.65-p.hand.y)/2)
      a.paintSteps=(a.paintSteps||0)+1
    }
    if(reached){
      if(Math.hypot(4*(a.prev[0]-u),2*(a.prev[1]-v))>1e-5)paintStroke(s,a,u,v)
      a.paintFrom=[u,v];a.paintSteps=0
    }
  }
  if(a.prev){
    // Keep the tip in contact along the actual path, including between distant waypoints.
    const from=p.hand,rate=1.35+Math.min(a.width||0,.03)*32
    // The pen can run faster than a lateral step. Pace the high part of
    // a line to the foot transfer before the shoulder reaches its limit.
    const speed=writing?Math.min(rate,1.12-.55*clamp((Math.max(from.y,mark.y)-1.55)/.28,0,1)):rate
    let next=mix(from,mark,handDt*speed/Math.max(.001,gap(from,mark))),sampled=false
    if(a.paintFrom){
      const start=pos((a.paintFrom[0]-.5)*4,2.65-a.paintFrom[1]*2,-4.10),length=gap(start,mark)
      const sampleDistance=((a.paintSteps||0)+1)*.05
      if(sampleDistance<length-.001&&gap(start,next)>=sampleDistance){
        next=mix(start,mark,sampleDistance/length);sampled=true
      }
    }
    // Small strokes pivot at the wrist. Step only as the working
    // envelope approaches its edge, without moving the pen off its line.
    const dx=next.x-(writing?boardOffset(s,n,next.y):.20)-p.x
    const room=writing?.045-.035*clamp((next.y-1.57)/.27,0,1):.078-.063*clamp((next.y-1.59)/.33,0,1)
    const moved=Math.abs(dx)<room||shift2(dx-Math.sign(dx)*room)
    if(!moved)return moved===null?undefined:fail(p.touch)
    p.hand=next;p.crouch=clamp(1.05-next.y,0,.66);p.pitch=Math.atan2(next.y-(1.6-p.crouch),.86)
    if(op!=='wipe'&&page.lines.length>=a.capacity)return fail('Board stroke storage full')
    const reached=gap(next,mark)<.001
    paintTo(u,v,reached,sampled)
    if(reached)a.index++
    if(a.index===a.points.length)closeStroke()
    return
  }
  const from=p.hand,centre=mark.x-(writing?boardOffset(s,n,mark.y):.20)
  const targetX=Math.abs(centre-p.x)<(writing?.025:.095)?p.x:centre,shift=clamp(targetX-p.x,-walkDt*1.25,walkDt*1.25)
  if(Math.abs(shift)>.001){const moved=shift2(shift);if(!moved)return moved===null?undefined:fail(p.touch)}
  // Keep the writing foot close to the tray, clear of the 3.46 m collider.
  const look=s.cast?.[n]?.look
  const height=look?.height||((look?.body?look.body==='woman':n==='Nia')?1.68:1.8)*(look?.size||1)
  const stance=writing?3.455:3.39+clamp((1.80-height)*.55,0,.065)
  if(p.z> -stance&&!move(s,n,0,-Math.min(walkDt,stance+p.z)))return fail(p.touch)
  p.yaw=0;p.crouch+=clamp(clamp(1.05-mark.y,0,.66)-p.crouch,-dt*2,dt*2)
  p.pitch=Math.atan2(mark.y-(1.6-p.crouch),.86)
  const walking=Math.abs(targetX-p.x)>.04||p.z> -stance+.01
  const dest=walking?local(p,.24,writing?1.36:1.15,.4):mark
  if(writing)a.reachTime=walking?0:Math.min(.12,(a.reachTime||0)+handDt)
  // Brake before the tip touches the board. The first stroke may run
  // in the opposite direction to the approach.
  const distance=gap(from,dest)
  const speed=writing?Math.min(a.t*17,walking?2.5:2.5*ease(a.reachTime/.12),Math.sqrt(26*distance)):2.5
  p.hand=mix(from,dest,handDt*speed/Math.max(.001,distance))
  if(walking)return
  p.walk=0
  if(gap(p.hand,mark)>.001)return
  if(op!=='wipe'&&page.lines.length>=a.capacity)return fail('Board stroke storage full')
  paintStroke(s,a,u,v);a.paintFrom=[u,v];a.paintSteps=0;a.index=(a.index||0)+1
  if(a.index===a.points.length)closeStroke()
}
// A bounded substep prevents a fast throw crossing a thin contact in one frame.
// This is a tabletop model: solid fixture footprints, no simulated spin.
const bounce=(id,item)=>materialBounce(item?.material)??(id==='ball'?.64:id==='football'?.58:id==='cube'?.09:.17)
function surfaceContact(b,id,box){
  const x=b.x-box.x,z=b.z-box.z,dx=box.rx+itemWidth(id,b)-Math.abs(x),dz=box.rz+itemDepth(id,b)-Math.abs(z)
  if(dx<=0||dz<=0)return 0
  if(b.y-itemHeight(id,b)>=box.top-1e-6)return Math.abs(x)<=box.rx&&Math.abs(z)<=box.rz?box.top:0
  const k=dx<dz?'x':'z',v='v'+k,sign=Math.sign(k==='x'?x:z)||1
  b[k]+=sign*Math.min(dx,dz)
  if(b[v]*sign<0)b[v]*=-bounce(id,b)
  return 0
}
function bounds(b,id,px,pz,wide,locked){
  const r=Math.hypot(b.x,b.z),radius=7.01-itemWidth(id,b)
  if(wide&&(pz>9.1&&b.z>7||Math.hypot(px,pz)>land.shell-.1&&!(Math.abs(px)<1.8&&pz>0&&pz<9.2))){
    // Outside. The Egg is round and hard, and the land ends in a hedge.
    const nx=b.x/r,nz=b.z/r,wall=land.shell+itemWidth(id,b),door=!locked&&Math.abs(b.x)<1.5&&b.z>0
    if(r<wall&&!door){const v=b.vx*nx+b.vz*nz;b.x=nx*wall;b.z=nz*wall;if(v<0){b.vx-=v*(1+bounce(id,b))*nx;b.vz-=v*(1+bounce(id,b))*nz}}
    if(r>land.edge-.5){const v=b.vx*nx+b.vz*nz;b.x=nx*(land.edge-.5);b.z=nz*(land.edge-.5);if(v>0){b.vx-=v*1.4*nx;b.vz-=v*1.4*nz}}
    return
  }
  if(r<=radius)return
  if(b.z>0&&Math.abs(b.x)<1.8){
    // Keep the doorway open. Outside, the path ends at the walking limit.
    const edge=1.78-itemWidth(id,b),end=9.1-itemDepth(id,b)
    if(Math.abs(b.x)>edge){
      const side=Math.sign(b.x);b.x=side*edge
      if(b.vx*side>0)b.vx*=-bounce(id,b)
    }
    if(b.z>end&&!wide){b.z=end;if(b.vz>0)b.vz*=-bounce(id,b)}
    return
  }
  const nx=b.x/r,nz=b.z/r,impulse=Math.max(0,b.vx*nx+b.vz*nz)*(1+bounce(id,b))
  b.x=nx*radius;b.z=nz*radius;b.vx-=impulse*nx;b.vz-=impulse*nz
}
// A thin backboard behind the ring.
const out=Math.hypot(hoop.x,hoop.z),ox=hoop.x/out,oz=hoop.z/out,face=out+.33
function backboard(b,id,px,pz){
  if(b.y<hoop.y-.12||b.y>hoop.y+.95)return
  const now=b.x*ox+b.z*oz+itemWidth(id,b),was=px*ox+pz*oz+itemWidth(id,b),side=b.x*-oz+b.z*ox
  if(now<=face||was>face+.02||Math.abs(side)>.62)return
  const speed=b.vx*ox+b.vz*oz
  b.x-=(now-face)*ox;b.z-=(now-face)*oz
  if(speed>0){b.vx-=speed*1.5*ox;b.vz-=speed*1.5*oz}
}
// Goals, trees and blocks outside stop a ball.
function outdoorContact(s,b,id,px,pz){
  const w=itemWidth(id,b)
  for(const i of nearbyTrees(b.x,b.z)){
    const t=trees[i],dx=b.x-t.x,dz=b.z-t.z
    if(Math.abs(dx)>.4||Math.abs(dz)>.4||b.y>2.4||treeHidden(s,i))continue
    const d=Math.hypot(dx,dz)||.01,r=.16+w
    if(d<r){const nx=dx/d,nz=dz/d,v=b.vx*nx+b.vz*nz;b.x=t.x+nx*r;b.z=t.z+nz*r;if(v<0){b.vx-=1.5*v*nx;b.vz-=1.5*v*nz}}
  }
  const lean=formsNear(s,b.x,b.z).length
  if((gridIndex(s).map.size||lean)&&noRoomFor(s,b.x,b.y+(lean?.06:0),b.z,lean?w*.8:w)){
    if(!noRoomFor(s,px,b.y,b.z,w)){b.x=px;b.vx*=-bounce(id,b)}
    else if(!noRoomFor(s,b.x,b.y,pz,w)){b.z=pz;b.vz*=-bounce(id,b)}
    else{b.x=px;b.z=pz;b.vx*=-.4;b.vz*=-.4}
  }
}
const noRoomFor=(s,x,y,z,w)=>solidAt(s,x+w,y,z)||solidAt(s,x-w,y,z)||solidAt(s,x,y,z+w)||solidAt(s,x,y,z-w)
function bodyContact(s,b,id,events){
  if(Math.hypot(b.vx,b.vz,b.vy)<.1)return
  for(const name in s.people){
    const p=s.people[name]
    // A shot leaves through the shooter's own hands.
    if(p.away||p.action?.op==='shoot')continue
    if(b.y-itemHeight(id,b)>p.y+1.76-p.crouch||b.y+itemHeight(id,b)<p.y)continue
    if(p.action?.op==='kick'||p.action?.op==='dribble')continue
    const r=.216+itemWidth(id,b),d=dist(p,b)
    if(d>=r)continue
    const nx=d?(b.x-p.x)/d:1,nz=d?(b.z-p.z)/d:0,speed=-(b.vx*nx+b.vz*nz)
    b.x=p.x+r*nx;b.z=p.z+r*nz
    if(speed<=0)continue
    const impulse=speed*(1+bounce(id,b)*.65)
    b.vx+=impulse*nx;b.vz+=impulse*nz
    const reaction=-impulse*itemMass(s,id)
    events.push({name,part:'body',other:id,impulseNs:pos(reaction*nx,0,reaction*nz)})
    if(speed>.6){p.touch=id+' contact';noise(s,null,b,id+' impact',4)}
  }
}
function propContact(s,i,a,j,b){
  const dx=itemWidth(i,a)+itemWidth(j,b)-Math.abs(a.x-b.x)
  if(dx<=1e-7)return
  const dz=itemDepth(i,a)+itemDepth(j,b)-Math.abs(a.z-b.z)
  if(dz<=1e-7)return
  const dy=itemHeight(i,a)+itemHeight(j,b)-Math.abs(a.y-b.y)
  if(dy<=1e-7)return
  const axis=dy<dx&&dy<dz?'y':dx<dz?'x':'z',v='v'+axis
  const sign=Math.sign(a[axis]-b[axis])||1
  // The lower prop acts as support for a resting stack. Lateral impacts
  // and airborne collisions use unequal masses and retain tangential motion.
  const support=axis==='y'&&(sign>0?b:a).vy===0
  const mi=itemMass(s,i),mj=itemMass(s,j),ratio=support?(sign>0?1:0):mj/(mi+mj)
  const correction=Math.min(dx,dy,dz)*sign
  a[axis]+=ratio*correction;b[axis]-=(1-ratio)*correction
  const speed=sign*(b[v]-a[v])
  if(speed<=0)return
  const impulse=sign*speed*(1+(speed>.55?Math.sqrt(bounce(i,a)*bounce(j,b)):0))
  a[v]+=ratio*impulse;b[v]-=(1-ratio)*impulse
  if(speed>.8)noise(s,null,a,i+' hit '+j,5)
}
// The board in the garden has a tray as well.
const outerTray=(b,id)=>{for(const t of boardSpots)if(t.id!=='wall'&&Math.abs(b.x-t.x)<2.4&&Math.abs(b.z-t.z)<2.4){const q=toBoard(t,b.x,b.z);if(Math.abs(q.x)<2&&Math.abs(q.z+3.97)<.24&&b.y-itemHeight(id,b)>=surfaces.tray.top-.02)return surfaces.tray.top}return 0}
// While something is being built, loose props bounce off the rug instead of vanishing inside it.
const rug={x:plot.x,z:plot.z,rx:plot.half,rz:plot.half,top:3}
function physics(s,dt,events){
  const loose=Object.entries(s.items).filter(([id,b])=>!(id[0]==='t'&&owns(s,id))&&!animalHeld(s,id)&&!owner(s,id)&&!b.hidden&&!(b.fixed>s.time))
  let steps=1
  for(const [,b] of loose){
    b.vx??=0;b.vz??=0;b.vy??=0
    steps=Math.max(steps,Math.min(6,Math.ceil(Math.hypot(b.vx,b.vz,b.vy)*dt/.045)))
  }
  dt/=steps
  for(let k=0;k<steps;k++){
    for(const [id,b] of loose){
      const px=b.x,pz=b.z
      b.x+=b.vx*dt;b.z+=b.vz*dt
      bounds(b,id,px,pz,s.open&&!s.practiceRoom&&(!s.locked||Math.hypot(px,pz)>land.shell-.1),s.locked)
      const wild=!s.practiceRoom&&!inside(b)
      if(wild)outdoorContact(s,b,id,px,pz)
      let floor=wild?Math.max(outerTray(b,id),floorAt(s,b.x,b.z,Math.max(0,b.y-itemHeight(id,b)-.3),true)):Math.max(surfaceContact(b,id,surfaces.tray),surfaceContact(b,id,surfaces.bench),surfaces.table?surfaceContact(b,id,surfaces.table):0,surfaceContact(b,id,board))
      if(!s.practiceRoom){
        const solids=roomSolids(s),tops=roomTops(s)
        for(const key in solids)floor=Math.max(floor,surfaceContact(b,id,solids[key]))
        for(const key in tops)floor=Math.max(floor,surfaceContact(b,id,tops[key]))
        if(s.plot)surfaceContact(b,id,rug)
        backboard(b,id,px,pz)
      }
      floor+=itemHeight(id,b)
      b.vy-=9.81*dt;b.y+=b.vy*dt
      if(b.y<=floor){
        b.y=floor
        if(b.vy< -1)noise(s,null,b,id+' impact',6)
        const surface=wild&&surfaceBelow(s,b.x,floor-itemHeight(id,b),b.z)
        b.vy=b.vy< -1?-b.vy*(surface?.bouncy||(surface?.soft?.1:bounce(id,b))):0
        const drag=Math.exp(-dt*(surface?.slick?.08:surface?.soft?8:id==='football'?.95:id==='ball'?1.65:id==='cube'?4.5:3))
        b.vx*=drag;b.vz*=drag
        // On a slope it rolls, the steeper the faster. Boxes and pens stay where they are until it gets steep.
        const lean=wild&&s.forms?.length&&slope(s,b.x,b.z,b.y-itemHeight(id,b));if(lean&&(['ball','football','orange','apple'].includes(id)||Math.hypot(...lean)>.7)){b.vx-=lean[0]*6.6*dt;b.vz-=lean[1]*6.6*dt}
        if(Math.hypot(b.vx,b.vz)<.006)b.vx=b.vz=0
      }
      bodyContact(s,b,id,events)
    }
    for(let i=0;i<loose.length;i++)for(let j=0;j<i;j++)
      propContact(s,loose[i][0],loose[i][1],loose[j][0],loose[j][1])
  }
  for(const dot of s.paint)if(dot.item){const t=s.items[dot.item];if(t)Object.assign(dot,pos(t.x,t.y+itemHeight(dot.item,t)+.01,t.z))}
}
// Everything an activity may use. It cannot bypass collision or invent a grip.
const kit={rest,mix,local,steer,move,blocked,owner,ungrip,noise,surface:surfaceForItem,attach,sheet,standAt,arms,limits:jointLimits,workDelta,
  random(s){s.rng=(Math.imul(s.rng||20261,1664525)+1013904223)>>>0;return s.rng/4294967296}}
export function tick(s,seconds,stage){
  let left=clamp(seconds,0,1)
  while(left>1e-6){
    const dt=Math.min(left,1/60);left-=dt;s.time+=dt
    beforeTogether(s,dt)
    const events=[]
    for(const [n,p] of Object.entries(s.people)){
      const m=p.motor??={}
      releaseTracking(p)
      m.landing=0
      const wild=!s.practiceRoom&&(p.z>6.9||p.y>2||!inside(p))
      if(p.flying){p.vy=0;p.air=true}
      else if(p.ride)p.air=false
      else if(p.y>0||p.vy){
        const bench=!s.practiceRoom&&p.y>=.5&&Math.abs(p.x+3)<1.2&&Math.abs(p.z+1.5)<.63
        const cubeTop=s.items.cube&&!owner(s,'cube')?s.items.cube.y+h.cube:Infinity
        const cube=p.y>=cubeTop&&dist(p,s.items.cube)<.51
        const t=surfaces.table,onTable=!s.practiceRoom&&t&&p.y>=t.top&&Math.abs(p.x-t.x)<t.rx+.26&&Math.abs(p.z-t.z)<t.rz+.26
        const ground=wild?floorAt(s,p.x,p.z,p.y-.3):cube?cubeTop:bench?.5:onTable?t.top:0
        const was=p.vy
        p.vy-=dt*9.81;p.y+=p.vy*dt
        if(p.y<=ground){
          if(was<0||p.air)m.landing=Math.max(0,-p.vy)
          p.y=ground;p.vy=0
        }
        p.air=p.y>ground+.004
        if(!p.air&&was< -7.5)noise(s,n,p,n+' landed hard',6)
        rest(p)
      }else p.air=false
      if(p.offer&&(s.people[p.offer].away||dist(p,s.people[p.offer])>1.65||!validHand(s.people[p.offer],p.hand))){
        p.offer=null;p.touch='Offer withdrawn. Recipient moved out of reach.';rest(p)
      }
      if(p.lower&&!p.fall){
        const board=p.lower.writing||p.lower.nib==='front'
        const t=clamp((s.time-p.lower.at)/(board?.52:.36),0,1)
        if(p.lower.bend!=null)p.crouch=p.lower.bend*(1-t)+(p.lower.returnBend||0)*t
        rest(p)
        // During a chosen series keep the marker up between lines.
        const next=p.queue[0]
        const ready=p.lower.writing&&next?.op==='draw'&&!next.strokes&&next.target==='board'
        p.hand=mix(p.lower.origin,ready?local(p,.24,1.36,.4):p.hand,ease(t))
        if(p.lower.follow)p.hand=offset(p.hand,p.yaw,-.10*Math.sin(pi*t),-.07*Math.sin(pi*t),.10*Math.sin(pi*t))
        if(t===1)delete p.lower
      }
      if(!p.lower&&p.fall?.phase!=='falling')act(s,n,p,dt)
      if(constrainJoints(p))arms(p)
      moves.resolveGoals(p)
      stanceInConversation(s,n,p,dt)
      playHands(s,n,dt)
      stepFeet(s,n,dt,balance(s,n,dt))
      if(p.action?.state?.hands)moves.resolveGoals(p)
      if(s.arena?.match?.fighters)sportPose(s,n,p,dt,kit)
      solveHands(s,n,dt)
      if(s.arena?.match?.fighters)padContact(s,n)
      for(const side of sides)if(m[side].blocked)events.push({name:n,part:side+' '+m[side].part,other:m[side].blocked})
    }
    resolvePairs(s,dt)
    stage?.resolve(dt)
    for(const p of Object.values(s.people))attach(s,p)
    physics(s,dt,events)
    stepTouch(s,dt,events)
    for(const n in s.people){
      const p=s.people[n]
      const effort=!p.away&&observeMuscles(p,dt)
      if(effort)finish(s,n,true,effort)
      if(p.action?.op==='move'&&p.action.state)moves.observeMove(s,n,p,p.action)
      if(p.fall?.phase==='falling'){
        const bend=p.crouch
        delete p.lower
        if(p.action)finish(s,n,false,'Fell after '+p.fall.cause)
        p.crouch=bend
      }
    }
    if(!s.practiceRoom){
      lifeStep(s,dt,kit);openTick(s,dt,kit)
      // Vehicles publish the rider's final position in openTick, after the ordinary walking pass.
      for(const n in s.people)if(s.people[n].ride)stepFeet(s,n,0)
    }
    afterTogether(s,act)
    stepAnimals(s,dt)
    stepPowers(s,dt)
    if(!s.sensed||s.time-s.sensed>.125){sense(s);s.sensed=s.time}
  }
}
