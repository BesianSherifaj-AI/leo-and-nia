import {restoreConsoleLinks} from './world/console-restore.js'
import {consoleOp,prepareConsoleAction,advanceConsoleAction,consoleHands,observeConsoleAction,stepConsoleWorld} from './world/console-world.js'
import {benchItem,benchStep,followFasteners,isBenchPiece} from './world/bench.js'
import {restoreFasteners} from './world/fastener-store.js'
import {recordHearing} from './mind-details.js'
import {feelIt,eyePoint,sightLine} from './senses.js'
import {resolveArena,siteAt} from './arenaSite.js'
import {initPhones,retireAddresses} from './messages.js'
import {recoverSaved,pruneDrawingOrders} from './recovery.js'
import {releaseTracking,stanceInConversation} from './motion/conversation.js'
import {playHands,releaseKeys} from './motion/keys.js'
import {handshakeAligned,handshakeObstruction} from './motion/partner.js'
import {pianoStool,placement as instrumentPlacement} from './fingering.js'
import {pushItem} from './motion/push.js'
import {travel,ease5,turnPace,walkPaceNow} from './gait.js'
import {blocksWalker} from './vehicle.js'
import {stoppedAtCurb} from './vehicleactions.js'
import {propFloor} from './physics.js'
import {blockVolumeHit,boardSolid,doorPosts,doorSolid,fixtureVolumeHit,furnitureSolids,itemOverlap,stoolSolid} from './world-contact.js'
import {recordSeatPose} from './snapshot.js'
import {deskChange,followFurniture,furnitureTop,onFootprint} from './item-placement.js'
import {restoreCloth,clothAction,clothGoal,stepCloth} from './cloth-panel.js'
import {stepFeet,restoreFootContacts,navigationStep,prepareClimb,closeSteps} from './stride.js'
import {canTryEdge,edgeLoad,tiltedHalf,shareOverlappingTake,takeSharedGrip,poseSharedGrip,releaseSharedGrip,restoreSharedGrips,stepCarry} from './motion/carry.js'
import {solveHands,restPalm} from './hands.js'
import {markWorkProgress} from './work-session.js'
import {balance,resolvePairs,stepTouch,requestRise} from './touch.js'
import {contactOps,contactAction,walkingContact,advanceContact,advanceCarrier,solvePress,observeContact,
  stopContact,steadied,borne,carryMate,carryActive,carryAllows,residentHands} from './resident-contact.js'
import * as moves from './moves.js'
import {jumpStart,jumpResult} from './movementReport.js'
import {minDuration} from './limits.js'
import {jointLimits,constrainJoints,jointTarget} from './joints.js'
export {jointLimits,createStage,hold,release,reviewMove,readMove,moveInfo,setPosture} from './moves.js'
export {applyImpulse} from './touch.js'
import {kindOf,h,width,depth,itemHeight,itemWidth,itemDepth} from './item-spec.js'
import {madeObstacle} from './imports.js'
import {gravity,massFor,materialBounce,carryPace,carryLoadKg,liftFacts,heavyCarryOff,heavySetDownReason} from './weight.js'
export {kindOf}
import {build} from './creative.js'
import {inkOpacity,layers,ownerInk} from './strokes.js'
import {wipePath,drawPath,sampleDrawing,boardOffset,drawingSize,boardSegment,coversOwnerInk} from './board.js'
import {markerHeight,markerReach} from './motion/nib.js'
import {advanceThermal} from './world/thermal-step.js'
import {placeAir,registerLooseHeat,sweepHeat} from './world/thermal-things.js'
import {activity,activityOps,activityStep,seatedOps,freshLife,freshMood,upgrade as upgradeLife,lifeStep,inPlot,beginDrawingInk,clearDrawing,mayWipeDrawing,protectedDrawingReason} from './activities.js'
import {roomSolids,roomTops,pots,plot,homes,hoop,stations,land,trees,pond,campfire,boardSpots,inside,surfaces,tops,treeHidden,treeAt,arenaSite,nearbyTrees,tarn} from './places.js'
import {padContact} from './arenaSport.js'
import {arenaCommand,arenaObstacle,sportPose,restoreHeldCheers} from './arena.js'
import {openOps,openStep,open,openTick,indoor,extraItems} from './open.js'
import {muscleAction,observeMuscles} from './muscles.js'
import {freshCast} from './cast.js'
import {upgradeVoices} from './voicesettings.js'
import {surfaceBelow,roomBlocker,floorAt,solidAt,index as gridIndex,onLadder} from './grid.js'
import {slope,near as formsNear,formAt} from './forms.js'
import {owns,support} from './mechanics.js'
import {deskSeat} from './deskpose.js'
import {pcForStation,planNiaDesk,stationForPC} from './deskstations.js'
import * as workshop from './workshop.js'
import {wayIn} from './siteSurvey.js'
import {workDelta,worldSpeed} from './pace.js'
import {upgradeMind} from './keep.js'
import {clockStamp,mendClock} from './clock.js'
import {beforeTogether,afterTogether} from './together.js'
import {initAnimals,stepAnimals} from './animals.js'
import {upgradePowers,stepPowers,spend,refusal} from './powers.js'
import {stepPhysiology} from './world/physiology-live.js'
import {wearArms,beginArms,stepArms,restoreArms,lowering,landing} from './heldarms.js'
import {msg} from './lang.js' // L12 floor pickup
// Stamps on the world itself that a clock starting again would leave in the future.
// A stamp ahead of the clock never comes due: sight would stop for good.
// JSON writes a number that is not a number as null. Nobody can stand, be met or be seen at such a place.
function restorePlaces(s){
  const lost=v=>v===null||typeof v==='number'&&!Number.isFinite(v)
  for(const [n,p] of Object.entries(s.people)){
    if(lost(p.yaw)){p.yaw=0;delete p.gait;delete p.feet}
    if(![p.x,p.y,p.z].some(lost))continue
    const from=lost(p.x)||lost(p.z)?{Leo:{x:-1.35,z:.15},Nia:{x:1.35,z:.15},You:{x:0,z:5.6}}[n]:p
    const spot=housing(s).free(from)
    if(p.action)finish(s,n,false,'Your place was lost in the save. You stand at a free one.')
    halt(s,n)
    for(const t of s.things||[])if(t.rider===n)t.rider=null
    for(const key of ['feet','lower','elbows','fall'])delete p[key]
    Object.assign(p,{x:spot.x,y:0,z:spot.z,hand:pos(spot.x,1,spot.z),left:pos(spot.x,1,spot.z),ride:null,ground:false,asleep:false,crouch:0,
      seated:null,sitProgress:0,seatAnchor:null,seatContact:null,air:false,vy:0})
    snapPose(s,n)
  }
}
function dropFutureStamps(s){
  if(s.sensed>s.time)delete s.sensed
  if(s.flight?.at>s.time)delete s.flight
  if(s.boxOpen>s.time+1.5)delete s.boxOpen
}
export function upgrade(s){
  // Keep the position of a broken queue entry so its own turn reports the failure.
  for(const p of Object.values(s.people||{})){
    if(Array.isArray(p.queue)&&p.queue.includes(null))p.queue=p.queue.map(step=>step??{op:'invalid-saved-step'})
  }
  // An empty task row says nothing, and every reader of the list expects a row.
  for(const m of Object.values(s.minds||{}))if(Array.isArray(m?.tasks)&&m.tasks.includes(null))m.tasks=m.tasks.filter(row=>row!==null)
  recoverSaved(s)
  mendClock(s)
  restoreFasteners(s)
  dropFutureStamps(s)
  let serial=s.drawSerial||0
  for(const page of [s,...Object.values(s.boards||{}),...(s.album||[]),...(s.gallery||[])])
    for(const l of page.lines||[])if(Number.isSafeInteger(l[7]?.id))serial=Math.max(serial,l[7].id)
  for(const p of Object.values(s.people||{}))if(Number.isSafeInteger(p.action?.paintId))serial=Math.max(serial,p.action.paintId)
  s.drawSerial=serial
  restoreCloth(s)
  for(const p of Object.values(s.people||{})){
    if(p.sharedCube){p.sharedGrip={...p.sharedCube,id:'cube',both:true,r:width.cube,spread:depth.cube*.67};delete p.sharedCube}
    p.poseCut??=1
    restoreArms(p)
    restoreFootContacts(p)
    const a=p.action
    if(a?.prev&&a.index>0&&a.inkPiece==null)a.inkLegStart=a.prev.slice()
  }
  restoreSharedGrips(s)
  s.madeAssets??={}
  s.madeRev??=Object.keys(s.madeAssets).length
  upgradeVoices(s.cast)
  upgradeLife(s)
  pruneDrawingOrders(s)
  restoreHeldCheers(s)
  upgradePowers(s)
  s.settings??={}
  s.settings.eyes=['small','normal','large'].includes(s.settings.eyes)?s.settings.eyes:'normal'
  for(const m of Object.values(s.minds||{})){upgradeMind(m);if(m.reviewPending){m.reviewPending=false;delete m.reviewPendingDay;m.reviewAttemptDay=''}m.pace??='auto'}
  retireAddresses(s)
  // Owner chat from the joined build stored the display clock in prompt history's field.
  for(const row of s.chat)if(row.from==='You'&&Object.hasOwn(row,'clock')){
    row.displayClock??=row.clock;delete row.clock
  }
  for(const [n,m] of Object.entries(s.minds)){
    if(!m.residentId){
      m.residentId=crypto.randomUUID()
      delete m.privateArchiveRecall
      delete m.archiveRecall
    }
    // A legacy note can be waiting for a pen, already queued, or mid-stroke.
    const person=s.people[n]
    function recoverWriting(activity,secret=false){
      const chain=[]
      for(let a=activity;a;a=a.under){chain.push(a);secret||=a.secret}
      if(!secret)return
      for(const a of chain)if(a.kind==='write'){
        const keep=text=>{
          m.book??=[]
          if(text&&!m.book.some(row=>row.secret&&row.text===text))m.book.push({text,at:s.time,secret:true})
        }
        keep(a.text)
        if(person.action?.op==='write'){keep(person.action.text);person.action=null}
        person.queue=(person.queue||[]).filter(op=>{
          if(op.op!=='write')return true
          keep(op.text);return false
        })
        if(a.text){delete a.text;a.step=1}
      }
    }
    recoverWriting(m.doing)
    for(const task of m.tasks||[])recoverWriting(task.state,task.secret)
  }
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
  deskChange(s)
  restoreConsoleLinks(s)
  restorePlaces(s)
  // Only active reaches need a saved motor pose. The queue gets one when it starts.
  for(const [n,p] of Object.entries(s.people)){
    const a=p.action
    if(a?.op!=='take'&&!(a?.op===consoleOp&&a.event))continue
    if([a.origin?.x,a.origin?.y,a.origin?.z,a.start?.x,a.start?.y,a.start?.z,a.t,a.bend].every(Number.isFinite))continue
    p.action={op:a.op,target:a.target,bend:p.crouch,stage:a.stage}
    finish(s,n,false,'Invalid saved motor pose.')
  }
  return s
}
// Simulation state is plain data. No renderer, language parser or model is needed for physics.
export const ops=[consoleOp,'bench-use','lie','catch','approach','look','turn','tilt','walk','sidestep','jump','crouch','raise','salute','wave','take','drop','place','throw','push','give','accept','stow','retrieve','swap','draw','erase','spray','pose','gaze','sit','stand','wipe','search','hold','rest','build','move','posture','muscle',...contactOps,...activityOps,...openOps]
const pi=Math.PI, rad=pi/180, clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const pos=(x,y,z)=>({x,y,z}), dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z), gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y)
const pathDistance=(from,path)=>{let d=0,at=from;for(const q of path||[]){d+=dist(at,q);at=q}return d}
const mix=(a,b,f)=>pos(...['x','y','z'].map(k=>a[k]+(b[k]-a[k])*clamp(f,0,1)))
const angle=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z), round=v=>Math.round(v*100)/100
const coords=a=>pos(round(a.x),round(a.y),round(a.z))
const flat=(s,id)=>roomTops(s)[id]||surfaces[id]
const board=boardSolid
const boardStance=surfaces.tray.z+surfaces.tray.rz+.145
const highBoardStance=boardStance-.20,highGripStance=highBoardStance-.04
const slots=['held','heldLeft','belt','pocket']
const itemMass=massFor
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
export const mind=()=>({residentId:crypto.randomUUID(),map:{},heard:[],practice:[],corrections:[],guidance:'',requests:{},episodes:{Room:[],direct:[]},initiative:false,vision:true,hearing:true,assist:true,pace:'auto',rev:0})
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
function posedArm(p,side,j){
  const yaw=p.yaw+(j.torsoYaw||0)*rad,pitch=(j.torsoPitch||0)*rad
  const sign=side==='left'?-1:1
  const shoulder=offset(p,yaw,.21*sign+(p.motor?.shift||0),1.415-p.crouch+.49*(Math.cos(pitch)-1),-.49*Math.sin(pitch))
  const lift=(j[side+'Shoulder']||0)*rad-pitch,out=(j[side+'ShoulderOut']||0)*rad
  const reach=(from,l,a)=>offset(from,yaw,sign*l*Math.sin(out)*Math.cos(a),-l*Math.cos(out)*Math.cos(a),l*Math.sin(a))
  const elbow=reach(shoulder,.29,lift)
  return {shoulder,elbow,hand:reach(elbow,.29,lift+(j[side+'Elbow']||0)*rad)}
}
function arms(p,who=sides){
  const j=p.joints||{}
  if(who.length===sides.length)delete p.elbows
  for(const side of who){
    if(p.elbows)delete p.elbows[side]
    if(side==='right'&&p.offer)continue
    if(!j[side+'Shoulder']&&!j[side+'ShoulderOut']&&!j[side+'Elbow']&&!j.torsoPitch&&!j.torsoYaw)continue
    const {elbow,hand}=posedArm(p,side,j)
    p.elbows??={};p.elbows[side]=elbow
    p[side==='left'?'left':'hand']=hand
  }
}
function rest(p){
  if(poseSharedGrip(p))return
  if(p.brace==='left'){
    delete p.elbows
    brace(p,carryPoint(p))
    return
  }
  if(!p.offer)p.hand=p.held?local(p,.31,1.05,.36):restPalm(p,1)
  p.left=p.heldLeft?local(p,-.31,1.05,.36):restPalm(p,-1)
  wearArms(p);arms(p)
  if(!p.offer&&/^phone\d+$/.test(p.held))p.hand=local(p,.13,1.37,.36)
  if(/^phone\d+$/.test(p.heldLeft))p.left=local(p,-.13,1.37,.36)
}
// The last degrees of a sinking arm lead to where the hand rests: in the lap, or in front with a thing in it.
function landArms(p,who){
  for(const side of who){
    const near=landing(p,side),sign=side==='left'?-1:1,point=grips[side].point
    if(!near||side==='right'&&p.offer)continue
    const to=p[grips[side].slot]?local(p,.31*sign,1.05,.36):restPalm(p,sign),from=p[point]
    p[point]=mix(from,to,ease(near))
    const elbow=p.elbows?.[side]
    if(elbow)for(const axis of ['x','y','z'])elbow[axis]+=(p[point][axis]-from[axis])/2
  }
}
// Rebase a spawn or teleport without advancing a clock or taking an action.
export function snapPose(s,n){
  const p=s.people[n],before=p.gait
  p.poseCut??=1
  delete p.gait;delete p.motor
  constrainJoints(p)
  rest(p);moves.resolveGoals(p);stepFeet(s,n,0,null,before);solveHands(s,n,0);attach(s,p)
}
export function owner(s,id){return Object.keys(s.people).find(n=>slots.some(k=>s.people[n][k]===id))||null}
function attach(s,p){
  if(!p.held&&!p.heldLeft&&!p.belt&&!p.pocket)return
  for(const k of slots){
    const id=p[k]
    if(!id||id===p.sharedGrip?.id)continue
    const loc=k==='held'?(p.brace==='left'?mix(p.hand,p.left,.5):p.hand):
      k==='heldLeft'?p.left:k==='belt'?local(p,-.23,.93,0):local(p,.20,.78,0)
    const b=s.items[id]
    delete b.handPlaced;b.x=loc.x;b.y=loc.y;b.z=loc.z;b.vx=b.vy=b.vz=0
  }
}
function noise(s,who,where,what,radius=8){
  for(const n of Object.keys(s.minds)){
    const p=s.people[n], m=s.minds[n]
    if(who!==n&&m.hearing&&dist(p,where)<radius){
      recordHearing(m,{at:round(s.time),what,from:coords(where),level:Math.min(1,(radius-dist(p,where))/8)},6)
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
  if(a.op==='perform'&&s.people[s.tune?.by]===p)s.tune.over=true
  p.asleep=false;p.joints={}
  if(a.op==='lay'&&p.crouch>0&&!p.ground){
    p.lower={at:s.time,origin:{...p.hand},bend:p.crouch,building:true}
    return
  }
  if(!p.seated&&!p.sitProgress)p.crouch=p.ground?.62:0
}
function reciprocal(s,n,a){
  const q=a?.op==='greet'&&s.people[a.to],b=q?.action
  return a?.joined!=null&&b?.op==='greet'&&b.to===n&&b.kind===a.kind&&b.joined!=null&&q
}
function leaveAction(s,n,p,a,ok,stopped=false){
  const q=!ok&&reciprocal(s,n,a)
  if(!ok)stoppedAtCurb(s,n,p,a,{rest})
  if(a?.op==='type'||a?.op==='perform')releaseKeys(p)
  if(a?.kind==='handshake'&&p.motor?.right)delete p.motor.right.gripAxis
  if(a?.kind==='shoulder touch')for(const side of ['left','right'])if(p.motor?.[side]){delete p.motor[side].gripAxis;delete p.motor[side].pads}
  // Stand up from a low touch through the legs, as after a build. A fall keeps its own bend.
  const low=a?.contactBend&&!p.fall&&p.crouch-a.bend>.01?{origin:{...p.hand},bend:p.crouch,returnBend:a.bend,at:s.time,building:true}:null
  if(a?.contactBend&&!low)p.crouch=a.bend
  p.walk=0;relax(s,p,a);p.action=null
  if(stopped){p.offer=null;delete p.lower}
  if(low)p.lower=low
  // Preserve the last solved palm for the ordinary hand controller's
  // return. Otherwise rest() would show a one-frame jump on release.
  // A hand that filled up is no longer free to return: it carries.
  const kept=(a?.press?[a.side]:Object.keys(a?.pads||{})).filter(side=>!p[grips[side].slot]&&p.elbows?.[side])
    .map(side=>[side,p[grips[side].point],p.elbows[side]])
  moves.resolveGoals(p);rest(p)
  for(const [side,hand,elbow] of kept){
    p[grips[side].point]=hand
    ;(p.elbows??={})[side]=elbow
    delete p.motor[side].gripAxis
  }
  attach(s,p)
  if(q)finish(s,a.to,false,a.handshakeFailure||n+' ended the '+a.kind,true)
}
export function halt(s,name){
  const p=s.people[name];if(!p)return
  stopContact(s,name)
  if(p.sharedGrip)releaseSharedGrip(s,p)
  if(p.action?.op==='move'&&p.action.state)moves.completeMove(s,name,p,p.action,'Interrupted')
  p.queue=[];leaveAction(s,name,p,p.action,false,true)
}
export function reset(s,kind){
  if(kind==='Skills'){
    s.skills=Object.fromEntries(Object.keys(s.minds).map(n=>[n,{}]))
    return
  }
  if(kind==='Everything'||kind==='Environment')delete s.arena
  const fresh=createWorld({practiceRoom:s.practiceRoom})
  // Whoever lives here stays, with the same looks and voice.
  const crew=Object.keys(s.minds).filter(n=>!fresh.minds[n]),home=housing(s)
  const again=()=>{for(const n of crew){const spot=home.free({x:0,z:12});s.people[n]=body(spot.x,spot.z,spot.yaw);snapPose(s,n)}}
  if(kind==='Everything'){
    const cast=s.cast;Object.assign(s,fresh);s.cast=cast;clearDrawing(s);dropFutureStamps(s)
    for(const n of crew){s.minds[n]=home.mind();s.skills[n]={};s.drafts[n]='';s.hoops[n]={shots:0,made:0,run:0};s.game.score[n]=0}
    again();workshop.reset(s,kind);return
  }
  if(kind==='Environment'){
    for(const d of Object.values(s.phones||{}))Object.assign(d,{pocket:d.owner,on:false,torch:false,charge:false})
    s.calls=[];s.phoneRev++;s.mailRev=(s.mailRev||0)+1
    for(const key of ['people','items','paint','plot','game','sky','weatherCycle','tune','clothPanel'])s[key]=fresh[key]
    again();s.boards=fresh.boards;s.soccer=fresh.soccer;for(const t of s.things){t.rider=null;if(!t.big)s.items[t.id]??={...pos(t.x,t.y+(t.half?.[1]??.12),t.z),...(t.half?{half:t.half,kg:t.kg}:{}),...(isBenchPiece(t)?{y:t.y+benchItem(t).half[1],...benchItem(t)}:{})}}
    clearDrawing(s);s.heavy++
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
// Whether something of this radius can stand in front of any target in view.
// A sight line stays inside the picture, so its cover is at most one radius outside.
function canCover(view,q,radius){
  const {eye,sy,cy,sp,cp}=view,dx=q.x-eye.x,dy=q.y-eye.y,dz=q.z-eye.z
  const ahead=dx*sy-dz*cy,r=radius+1e-6,depth=ahead*cp+dy*sp+r
  return depth>=0&&Math.abs(dx*cy+dz*sy)<=depth*.98+r&&Math.abs(dy*cp-ahead*sp)<=depth*.7+r
}
export function sense(s){
  // All eyes in this pass see the same positions and occluders.
  const cast=Object.entries(s.people),pockets=new Set(cast.map(([,p])=>p.pocket))
  const people=cast.filter(([,p])=>!p.away).map(([n,p])=>[n,[.45,.9,1.24,1.57].map(y=>pos(p.x,p.y+y-p.crouch,p.z))])
  const items=Object.entries(s.items).map(([id,q])=>[id,q,itemHeight(id,q)*.87])
  const carriers=new Map()
  for(const [n,p] of cast)for(const k of slots)if(p[k]&&!carriers.has(p[k]))carriers.set(p[k],n)
  const targets=Object.entries({...s.items,...(s.practiceRoom?{}:fixtures),...s.people}).filter(([id])=>!s.people[id]?.away&&!(s.items[id]&&pockets.has(id)))
  const at=round(s.time)
  for(const n of Object.keys(s.minds)){
    const m=s.minds[n],p=s.people[n];m.seen={}
    const {yaw,pitch}=gazeAngles(p)
    const view={n,p,eye:eyePoint(s,n),sy:Math.sin(yaw),cy:Math.cos(yaw),sp:Math.sin(pitch),cp:Math.cos(pitch)}
    const cover=items.filter(([,q,radius])=>canCover(view,q,radius))
    for(const [id,t] of targets){
      if(id===n)continue
      const b=s.people[id]?pos(t.x,t.y+1.18-t.crouch,t.z):t
      if(visible(view,id,b,people,cover)||(s.people[id]&&visible(view,id,pos(t.x,t.y+1.55-t.crouch,t.z),people,cover))){
        const obs={...coords(b),at}
        if(s.items[id])obs.carriedBy=carriers.get(id)||null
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
  const recent=s.chat.filter(x=>x.channel===channel&&!x.hostFile).slice(-12)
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
    if(a.op===consoleOp){batch.push(prepareConsoleAction(s,a));continue}
    if(a.op==='bench-use'){
      if(typeof a.tool!=='string'||typeof a.target!=='string')throw Error('Missing tool or target')
      batch.push({op:a.op,tool:a.tool,target:a.target,hand:a.hand==='left'?'left':'right',reverse:a.reverse===true});continue
    }
    if(contactOps.includes(a.op)){batch.push(contactAction(s,name,a));continue}
    if(a.op==='muscle'){batch.push(muscleAction(a));continue}
    if(moves.isScore(a)){batch.push(moves.moveAction(a));continue}
    if(a.op==='lean'){
      if(!Number.isFinite(a.amount))throw Error('Lean needs an angle in radians.')
      batch.push({op:'lean',target:'',amount:a.amount});continue
    }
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
    if(a.op==='take'&&a.partner!=null&&(!s.items[target]||target==='cube'&&a.hand!==undefined||a.partner===name||!Object.hasOwn(s.people,a.partner)))
      throw Error('A shared lift needs an item, free grip and another resident.')
    if(a.op==='raise'&&(!sides.includes(target)||!Number.isFinite(a.amount)||a.amount<.6||a.amount>1.97))
      throw Error('Raise needs left or right and a height from 0.60 to 1.97 m.')
    const valid=Array.isArray(a.points)&&a.points.length>0&&a.points.length<=192&&a.points.every(t=>
      Array.isArray(t)&&t.length===2&&t.every(v=>Number.isFinite(v)&&v>=0&&v<=1))
    if(a.op==='pose'&&(!Object.hasOwn(jointLimits,a.joint)||!Number.isFinite(a.amount)))throw Error('Pose requires a valid joint and degree amount')
    // Only the explicit wipe operation can clear the entire board.
    batch.push({op:a.op,...(a.phoneId?{phoneId:a.phoneId}:{}),...(a.op==='pose'?{joint:a.joint}:{}),...(a.op==='jump'&&a.how==='high'?{how:'high'}:{}),target:desk||[...Object.keys(s.people),...Object.keys(s.items),...Object.keys(s.practiceRoom?{floor:1,wall:1}:{...fixtures,...tops}),'center','left','right','belt','pocket'].find(x=>x.toLowerCase()===target)||'',
      ...(handed?{hand}:{}),...(a.op==='take'&&target==='cube'&&a.hand===undefined?{both:true}:{}),
      ...(a.op==='take'&&a.partner!=null?{partner:a.partner}:{}),
      ...(a.op==='draw'&&a.strokes?.shape?{strokes:a.strokes}:{}),
      ...(a.op==='draw'&&Number.isSafeInteger(a.sheetRun)?{sheetRun:a.sheetRun,keepSheet:!!a.keepSheet,...(a.separate?{separate:true}:{}),kept:a.kept,keptBase:a.keptBase}:{}),
      amount:clamp(Number(a.amount)||0,-360,360),points:valid?a.points.map(t=>t.slice()):[],
      color:/^#[a-f0-9]{6}$/i.test(a.color)?a.color:'#2365b4',...(a.op==='draw'&&Number.isFinite(a.width)?{width:clamp(a.width,.002,.09)}:{}),
      ...(a.op==='draw'?{opacity:inkOpacity(a.opacity),layer:layers.includes(a.layer)?a.layer:'main'}:{}),
      ...(a.board&&s.boards?.[a.board]?{board:a.board}:{}),...(a.style?{style:String(a.style).slice(0,10)}:{})})
  }
  if(batch[0]?.op==='arena'&&['quit','timeout'].includes(batch[0].command)&&s.arena?.match?.players.includes(name))halt(s,name)
  p.queue.push(...batch)
}
function finish(s,n,ok,why,keepQueue=false){
  const p=s.people[n],a=p.action,m=s.minds[n]
  if(a.pushed)for(const [item,distance] of Object.entries(a.pushed))
    if(distance>=.001)why+=' '+String(msg('Moved {item} {cm} cm by walking into it.',{item,cm:(distance*100).toFixed(1)}))
  if(a.setDown)why=String(why||'').replace(/[.\s]*$/,'. ')+a.setDown
  if(!ok&&a.op==='take'&&a.target&&!String(why).split(/[^\w-]+/).includes(a.target))why='Taking '+a.target+': '+why
  if(ok&&['draw','erase','wipe','spray','lay','write','cook','type','make'].includes(a.op)){
    const verb={draw:'drawn',erase:'erased',wipe:'wiped',spray:'sprayed',lay:'laid',write:'written',cook:'cooked',type:'typed',make:'made'}[a.op]
    why+=(why?'; ':'')+verb+' in '+Math.max(.1,a.realElapsed||0).toFixed(1)+' real s'
  }
  if(a.op==='move'&&a.state)why=moves.completeMove(s,n,p,a,why).text
  if(a.savedDrawing)why=a.savedDrawing+why
  if(!ok&&['take','push','place'].includes(a.op))p.crouch=a.bend
  p.touch=why;leaveAction(s,n,p,a,ok)
  if(!ok&&!keepQueue)p.queue=[]
  // An override reports to the host, never to the resident's practice log.
  if(a.stage&&typeof a.stage==='object'){Object.assign(a.stage,{ok,why});return}
  if(ok)markWorkProgress(s,n)
  // Whoever stands in the way feels that somebody wants to pass. Moving aside or not is up to them.
  const way=!ok&&/^Blocked by ([^.;,]+)/.exec(why||'')?.[1]
  if(way&&way!==n&&s.minds?.[way])feelIt(s,way,n+' wanted to get past you and could not. You stand in the way')
  if(!m)return
  const row={at:round(s.time),op:a.op,target:a.target,ok,result:why,...(a.joint?{joint:a.joint}:{}),
    ...(a.op==='eat'&&ok&&a.food?{food:a.food}:{}),
    ...(a.op==='give'&&ok&&p.held?{gave:p.held}:{}),
    ...(a.op==='operate'?{machine:a.machine,cmd:a.cmd}:{}),
    ...(a.op==='go'&&ok&&typeof a.to==='string'?{to:a.to,how:a.run||a.runEnded?'run':a.how||'walk'}:{}),
    ...(a.op==='circle'&&ok&&a.orbit?{orbit:a.orbit,laps:Math.floor(a.sum/(2*Math.PI)),run:!!a.run}:{}),
    ...(a.searched?{scanned:true}:{}),...(a.release?{item:a.release.item,support:a.release.confirmed||null}:{}),
    ...(a.hand?{hand:a.hand,right:p.held,left:p.heldLeft}:{}),
    ...(a.reach?{reach:a.reach}:{}),...(!ok&&a.blocker?{blocker:a.blocker}:{}),...(a.pushed?{pushed:a.pushed}:{}),
    ...(a.raise?{raise:a.raise}:{}),...(a.pressResult?{press:a.pressResult}:{}),
    ...(['pose','gaze','walk','turn','tilt','sidestep','crouch','raise'].includes(a.op)?{amount:a.amount}:{})}
  const r=m.requests[m.current]
  if(r&&['active','executing'].includes(r.status)){
    r.measured=row
    ;(r.outcomes??=[]).push(row)
    if(r.outcomes.length>96)r.outcomes.shift()
  }
  // Which listed work this result belongs to, so a checkpoint counts only its own steps.
  {let d=m.doing;while(d?.under)d=d.under;if(d?.row)row.task=d.row}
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
const pianoCollision=new WeakMap()
function pianoZone(zone,x,z,stance){
  const dx=x-zone.x,dz=z-zone.z,lateral=zone.c*dx-zone.sn*dz,depth=zone.sn*dx+zone.c*dz
  if(Math.abs(lateral)<.89&&depth>-.48&&depth<.327)return 'piano'
  const atKeys=stance===2||stance===1&&Math.abs(lateral)<.014&&Math.abs(depth-pianoStool.stand)<.014
  if(Math.abs(lateral)<pianoStool.width*.5+.27&&Math.abs(depth-pianoStool.depth)<pianoStool.halfDepth+(atKeys?.145:.263))return 'piano stool'
  return ''
}
function pianoBlock(s,me,x,z,y,requireClear){
  if(y>=1.273)return ''
  let zone=pianoCollision.get(s)
  if(!zone||zone.time!==s.time){
    const at=instrumentPlacement(s,'piano')
    zone={time:s.time,x:at[0],z:at[2],c:Math.cos(at[3]),sn:Math.sin(at[3]),walkers:new WeakMap()}
    pianoCollision.set(s,zone)
  }
  const a=me.action,stance=a?.pianoExit?2:a?.op==='station'&&a.target?.toLowerCase()==='piano'?(a.pianoSide?2:1):0
  const hit=pianoZone(zone,x,z,stance)
  if(!hit||hit==='piano stool'&&y>=.46)return ''
  if(requireClear)return hit
  let from=zone.walkers.get(me)
  if(!from||from.x!==me.x||from.z!==me.z||from.stance!==stance){
    from={x:me.x,z:me.z,stance,hit:pianoZone(zone,me.x,me.z,stance)}
    zone.walkers.set(me,from)
  }
  if(from.hit!==hit)return hit
  const dx=x-zone.x,dz=z-zone.z,ax=me.x-zone.x,az=me.z-zone.z
  const lateral=zone.c*dx-zone.sn*dz,depth=zone.sn*dx+zone.c*dz
  const oldLateral=zone.c*ax-zone.sn*az,oldDepth=zone.sn*ax+zone.c*az
  const overlap=(u,v)=>hit==='piano'?Math.min(.89-Math.abs(u),v+.48,.327-v):
    Math.min(pianoStool.width*.5+.27-Math.abs(u),pianoStool.halfDepth+.263-Math.abs(v-pianoStool.depth))
  return overlap(lateral,depth)>overlap(oldLateral,oldDepth)+1e-7?hit:''
}
function blocked(s,n,x,z,y,ghost,escaping,requireClear){
  if(frame)({x,z}=toWorld(frame,x,z))
  const ring=s.stageControls?.people?.[n]?.keep
  if(ring&&Math.hypot(x-ring.x,z-ring.z)>ring.radius+1e-7)return 'the host’s stage boundary'
  const made=madeObstacle(s,n,x,z,y)
  if(made)return made
  const r=Math.hypot(x,z)
  if(s.practiceRoom){if(r>5.27)return 'shell'}
  else{
    const me=s.people[n],way=Math.abs(x)<land.rail&&z>0
    if(y<doorSolid.top&&Math.abs(x)<land.rail&&Math.abs(z-doorSolid.z)<.29){
      if(Math.abs(x)>.84&&(requireClear||Math.abs(x)>=Math.abs(me?.x??0)))return 'door frame'
      if(s.locked){
        const old=me.z-doorSolid.z,next=z-doorSolid.z
        if(requireClear||Math.abs(old)>=.29||old*next<=0||Math.abs(next)<Math.abs(old))return 'the locked door'
      }
    }
    if(r>land.inner){
      if(!s.open){if(!way||r>9.1)return 'shell'}
      else{
        if(r<land.shell&&!way)return 'shell'
        if(z>6.9&&z<land.gate&&Math.abs(x)>land.rail&&Math.abs(x)<land.rail+.45)return 'railing'
        if(r>land.edge)return 'the end of the land'
      }
      if(r>land.shell||z>6.9)return outdoors(s,n,x,z,y,ghost,escaping)
    }
    const built=(s.world?.length||s.forms?.length||gridIndex(s).map.size)&&roomBlocker(s,x,z,y)
    if(built)return built
  }
  if(!s.practiceRoom&&z< -3.46&&z> -4.9&&Math.abs(x)<2.43){
    const p=s.people[n]
    // A standing artist can bring their hips to the shallow tray edge.
    // Once there, the ordinary route can move back out again.
    if(frame||!(p?.action?.atTray&&z>=p.action.atTray-1e-7||p?.z>=highBoardStance-.06-1e-7&&z>=p.z-1e-7))return 'tray'
  }
  const table=surfaces.table
  if(!s.practiceRoom&&table&&Math.abs(x-table.x)<table.rx+.26&&Math.abs(z-table.z)<table.rz+.26&&y<table.top-.01)return 'table'
  if(!s.practiceRoom&&Math.abs(x+3)<1.2&&Math.abs(z+1.5)<.63&&y<.49)return 'bench'
  if(!s.practiceRoom){
    // Permit an old overlapping position to escape without walking farther in.
    const me=s.people[n]
    const solids=roomSolids(s)
    const piano=pianoBlock(s,me,x,z,y,requireClear)
    if(piano)return piano
    for(const id in solids){
      if(id==='piano')continue
      const t=solids[id]
      if(y>=t.top)continue
      const overlap=(x,z)=>t.round?t.rx+.24-Math.hypot(x-t.x,z-t.z):
        Math.min(t.rx+.24-Math.abs(x-t.x),t.rz+.24-Math.abs(z-t.z))
      const next=overlap(x,z),old=overlap(me.x,me.z)
      if(next>0&&(requireClear||old<=0||next>old+1e-7))return id
    }
    for(const [px,pz] of pots)if(Math.hypot(x-px,z-pz)<.55&&Math.hypot(me.x-px,me.z-pz)>=.55)return 'plant'
    if(s.plot&&inPlot({x,z},.2)&&!inPlot(me,.2))return 'build'
  }
  const person=!ghost&&residentObstacle(s,n,x,z,y,escaping)
  if(person)return person
  return ''
}
export {blocked as obstacleAt}
function residentObstacle(s,n,x,z,y,escaping){
  const me=s.people[n],from=frame&&me?toWorld(frame,me.x,me.z):me,mate=carryMate(me)
  for(const [who,q] of Object.entries(s.people)){
    // A rider on the way out already holds the place at the door, where the slide ends.
    const at=!q.ride?q:q.action?.op==='off'&&q.action.begin!=null&&q.action.from
    if(who===n||q===mate||q.away||!at||Math.abs(q.y-(y||0))>=1.6)continue
    const gap=Math.hypot(at.x-x,at.z-z)
    if(gap>=.58)continue
    if(!escaping||!from||gap<=dist(at,from)+1e-9||(from.x-at.x)*(x-from.x)+(from.z-at.z)*(z-from.z)< -1e-9)return who
  }
  return ''
}
function outdoors(s,n,x,z,y,ghost,escaping){
  if(arenaObstacle(s,x,z)&&!arenaObstacle(s,s.people[n]?.x,s.people[n]?.z))return 'arena stands'
  if(treeAt(s,x,z))return 'a tree'
  if(Math.hypot(x-pond.x,z-pond.z)<pond.r||Math.hypot(x-tarn.x,z-tarn.z)<tarn.r)return 'the pond'
  if(Math.hypot(x-campfire.x,z-campfire.z)<.62)return 'the campfire'
  for(const b of boardSpots){
    if(b.id==='wall')continue
    const q=toBoard(b,x,z)
    if(q.z< -3.5&&q.z> -4.75&&Math.abs(q.x)<2.4){
      const p=s.people[n],z0=p&&(frame===b?p.z:toBoard(b,p.x,p.z).z)
      if(!(p?.action?.board===b.id&&p.action.atTray&&q.z>=p.action.atTray-1e-7||
        z0>=highGripStance-1e-7&&q.z>=z0-1e-7))return b.name
    }
  }
  for(const t of s.things||[])if(t.big&&t.id!==s.people[n]?.ride&&blocksWalker(t,x,z,s.people[n]))return t.name
  const block=roomBlocker(s,x,z,y||0)
  if(block)return block
  return ghost?'':residentObstacle(s,n,x,z,y,escaping)
}
const bodyRadius=.216,contactGap=.001
// The horizontal body sweep begins above thin items lying flat on the floor.
const bodyClearance=.055
// Walking code reads the name back out of this text, so it stays plain English.
const obstacleText=obstacle=>'Blocked by '+obstacle
const pushResistance=mass=>mass>0&&mass<=16?1/(1+mass*.6):0
function pushBlock(s,id,b,x,z){
  const w=itemWidth(id,b)??.12,h=itemHeight(id,b)??.12,d=itemDepth(id,b)??.12,at=pos(x,b.y,z)
  const room=fixtureVolumeHit(s,x,b.y,z,w,h,d)
  if(room)return room
  if(Math.hypot(x,z)>land.edge-Math.max(w,d))return 'the end of the land'
  return blockVolumeHit(s,x,b.y,z,w,h,d)||itemOverlap(s,id,at)
}
function driveProp(s,id,b,nx,nz,checkOnly=false){
  const resistance=b.fixed>s.time||id[0]==='t'&&owns(s,id)?0:pushResistance(itemMass(s,id))
  if(!resistance)return id
  const obstruction=pushBlock(s,id,b,b.x+nx*.025,b.z+nz*.025)
  if(obstruction)return obstruction
  if(checkOnly)return ''
  const speed=2.1*resistance
  b.vx=nx*speed;b.vz=nz*speed
  return ''
}
function walkingProps(s,p,x,z,span=0){
  const held=new Set(Object.values(s.people).flatMap(q=>slots.map(slot=>q[slot])))
  for(const animal of s.wildlife?.list||[])if(animal.carrying)held.add(animal.carrying)
  const items=[]
  for(const id in s.items){
    const b=s.items[id],w=itemWidth(id,b)??.12,d=itemDepth(id,b)??.12,h=itemHeight(id,b)??.12
    if(b.hidden||held.has(id)||b.y+h<=p.y+bodyClearance||b.y-h>=p.y+1.76-p.crouch||
       Math.abs(b.x-x)>w+bodyRadius+span||Math.abs(b.z-z)>d+bodyRadius+span)continue
    items.push({id,b,w,d})
  }
  return items
}
function bodyOverlap(x,z,{b,w,d}){
  return bodyRadius-Math.hypot(Math.max(0,Math.abs(x-b.x)-w),Math.max(0,Math.abs(z-b.z)-d))
}
function standingObstacle(s,n,x,z,y,ghost){
  return blocked(s,n,x,z,y,ghost,false,true)||walkingProps(s,{...s.people[n],y},x,z).find(t=>bodyOverlap(x,z,t)>contactGap)?.id||''
}
export function move(s,n,dx,dz,dt=1/60){
  const p=s.people[n],steps=Math.ceil(Math.hypot(dx,dz)/.08)
  if(borne(p))return false
  if(p.fall){p.touch='Get up before moving';return false}
  if(p.setDown)return false
  if(p.seated||p.sitProgress){p.touch='Stand before moving';return false}
  if(!Number.isFinite(steps)||steps>300)return false
  const gaitScale=navigationStep(p,dx,dz)
  dx*=gaitScale;dz*=gaitScale
  const carried=carryActive(p)&&carryMate(p)
  const changed=new Map(),span=Math.hypot(dx,dz)
  const start=frame?toWorld(frame,p.x,p.z):p,items=steps?walkingProps(s,p,start.x,start.z,span):[]
  const reject=obstacle=>{
    for(const [b,old] of changed)Object.assign(b,old)
    p.touch=obstacleText(obstacle)
    if(p.action)p.action.blocker=obstacle
    return false
  }
  let previous=start
  for(let i=1;i<=steps;i++){
    const x=p.x+dx*i/steps,z=p.z+dz*i/steps
    const obstacle=blocked(s,n,x,z,p.y,false,true)||p.brace&&cubeBlock(s,n,carryPoint({...p,x,z}))
    if(obstacle){
      const into=frame?toWorld(frame,p.x+dx,p.z+dz):null
      walkingContact(s,n,obstacle,start,into?into.x-start.x:dx,into?into.z-start.z:dz,dt)
      return reject(obstacle)
    }
    if(carried){
      const obstruction=blocked(s,n==='Leo'?'Nia':'Leo',carried.x+dx*i/steps,carried.z+dz*i/steps,carried.y,false,true)
      if(obstruction)return reject(obstruction)
    }
    const next=frame?toWorld(frame,x,z):{x,z}
    for(const row of items){
      const {id,b}=row,overlap=bodyOverlap(next.x,next.z,row)
      if(overlap<=contactGap)continue
      const old=bodyOverlap(previous.x,previous.z,row)
      if(old>contactGap&&overlap<=old+1e-7&&dist(next,b)>dist(previous,b))continue
      const h=Math.hypot(b.x-next.x,b.z-next.z)
      if(h<1e-6||((b.x-next.x)*(next.x-previous.x)+(b.z-next.z)*(next.z-previous.z))<=0)return reject(id)
      if(b.fixed>s.time||id[0]==='t'&&owns(s,id)||!pushResistance(itemMass(s,id)))return reject(id)
      const nx=(b.x-next.x)/h,nz=(b.z-next.z)/h
      // Correct the overlap along the contact normal, then let the loose solver carry momentum.
      let advance=overlap+.002,tx=b.x+nx*advance,tz=b.z+nz*advance
      if(bodyOverlap(next.x,next.z,{...row,b:{x:tx,z:tz}})>0){
        advance+=.035;tx=b.x+nx*advance;tz=b.z+nz*advance
      }
      if(bodyOverlap(next.x,next.z,{...row,b:{x:tx,z:tz}})>0)return reject(id)
      const obstruction=pushBlock(s,id,b,tx,tz)
      if(obstruction)return reject(obstruction)
      if(!changed.has(b))changed.set(b,{x:b.x,z:b.z,vx:b.vx,vz:b.vz})
      const speed=1.3*pushResistance(itemMass(s,id))
      b.x=tx;b.z=tz;b.vx=nx*speed;b.vz=nz*speed
    }
    previous=next
  }
  if(p.action&&changed.size)for(const {id,b} of items){
    const old=changed.get(b)
    if(old){const pushed=p.action.pushed??={};pushed[id]=(pushed[id]||0)+dist(old,b)}
  }
  // An obstacle already passed must not be named by a later failure.
  if(p.action?.blocker)delete p.action.blocker
  if(p.offer){p.offer=null;p.touch='Offer withdrawn'}
  p.x+=dx;p.z+=dz;p.walk+=Math.hypot(dx,dz)*5.6
  if(carried){carried.x+=dx;carried.z+=dz}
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
export function penTray(s,id,item){
  if(kindOf(id)!=='pen'||!item||s.practiceRoom)return null
  const tray=surfaces.tray
  if(Math.abs(item.y-itemHeight(id,item)-tray.top)>.015)return null
  if(surfaceForItem(id,item,s)==='tray')return boardSpots[0]
  return boardSpots.slice(1).find(b=>{
    const q=toBoard(b,item.x,item.z)
    return Math.abs(q.x-tray.x)<=tray.rx&&Math.abs(q.z-tray.z)<=tray.rz
  })
}
function penSpots(p,tray,item){
  let spots
  if(tray){
    const {x}=toBoard(tray,item.x,item.z),front=tray.id==='wall'?-3.445:-3.48
    spots=[0,-.22,.22,-.42,.42,-.62,.62].map(dx=>toWorld(tray,x+dx,front))
  }else{
    const yaw=angle(item,p),r=item.y-p.y<.52?.44:.54
    spots=[0,-.45,.45,-.9,.9,-1.35,1.35].map(offset=>local({...item,yaw:yaw+offset},0,0,r))
  }
  return spots.filter(spot=>pickupReach({...spot,y:p.y},item).ok)
    .sort((a,b)=>dist(a,item)-dist(b,item)||dist(p,a)-dist(p,b))
}
const penTaken=(s,id,who)=>'The '+id+(s.people[who].held===id||s.people[who].heldLeft===id?' is in '+who+'’s hand.':' is with '+who+'.')
// Who has it is told only when that person is in view and it does not lie in a pocket.
function taken(s,n,id,more=''){
  const who=owner(s,id),q=s.people[who],name=s.things?.find(t=>t.id===id)?.name||(id==='ball'?'basketball':id)
  const place=q&&who!==n&&(q.held===id?'right hand':q.heldLeft===id?'left hand':q.belt===id?'belt':'')
  if(place&&sightLine(s,n).sees(eyePoint(s,who),who))return who+(who==='You'?' (your host) have':' has')+' the '+name+' ('+place+').'
  return 'The '+id+' is already carried or stored.'+more
}
function clearPenRoute(a){delete a.path;delete a.walkFailure;a.replans=0;a.slid=0;a.paceNow=0}
// Return true at a free stance, a reason after bounded attempts, or wait.
function reachPen(s,n,p,a,tray,item,dt){
  const access=a.penAccess??={tried:[],missed:[]}
  if(access.item&&dist(access.item,item)>.035){
    delete access.item;delete access.spot;access.blocker='';clearPenRoute(a)
  }
  access.item??={x:item.x,z:item.z}
  if(access.wait){
    a.t-=dt
    access.wait.left-=dt/Math.max(.05,worldSpeed(s))
    if(access.wait.left>0)return
    delete access.wait;access.tried=[];access.blocker=''
  }
  const obstacle=spot=>blocked(s,n,spot.x,spot.z,p.y)
  if(access.spot){
    const stop=obstacle(access.spot),there=stop?false:steer(s,n,p,a,access.spot,.008,dt)
    if(there===false){
      access.blocker=stop||/^Blocked by (.+)/.exec(a.walkFailure||'')?.[1]
      delete access.spot;clearPenRoute(a)
    }else return there
  }
  // The first missed contact is the original stance. Count only further
  // measured reaches against the three, not blocked routes to a stance.
  if(access.missed.length<=3){
    const candidates=penSpots(p,tray,item).filter(spot=>!access.missed.some(q=>dist(q,spot)<.06)&&!access.tried.some(q=>dist(q,spot)<.06))
    const free=candidates.find(spot=>!obstacle(spot))
    if(free){
      access.tried.push(free);access.spot=free
      p.touch='Trying a free stance for '+a.target
      return
    }
    access.blocker=candidates.map(obstacle).find(who=>s.people[who])||access.blocker||candidates.map(obstacle).find(Boolean)
  }
  const who=access.blocker
  if(tray&&s.minds[who]&&access.missed.length<=3&&!access.asked){
    access.asked=true
    const id=++s.serial
    access.wait={id,left:6}
    ;(s.minds[who].asks??=[]).push({from:n,at:s.time,trayWait:id,text:'Could you step aside so I can reach the pen tray?'})
    p.touch='Waiting for '+who+' to clear access to '+a.target
    return
  }
  const where=tray?' at the tray':''
  if(who)return (a.penShortfall?a.penShortfall+' ':'')+(s.people[who]?'Blocked by ':'No clear path past ')+who+'; no clear path to '+a.target+where+'.'
  return a.penShortfall||'No free standing spot within reach of '+a.target+where+'.'
}
// A light thing gives way to a walker. One too heavy to push, or already found stuck, is walked around.
function propInWay(s,n,stuck){
  const p=s.people[n];let fixed
  return (x,z)=>{
    fixed??=(frame?[]:walkingProps(s,p,p.x,p.z,30)).filter(({id,b})=>id===stuck||b.fixed>s.time||id[0]==='t'&&owns(s,id)||!pushResistance(itemMass(s,id)))
      .map(row=>[row,Math.max(contactGap,bodyOverlap(p.x,p.z,row))])
    return fixed.find(([row,start])=>bodyOverlap(x,z,row)>start)?.[0].id||''
  }
}
function route(s,n,goal,near,stuck){
  const p=s.people[n],step=.16,span=181,offset=90
  const heavy=propInWay(s,n,stuck)
  const cell=(i,j)=>(i+offset)*span+j+offset
  const clear=(from,to)=>{
    const count=Math.ceil(dist(from,to)/.022)
    for(let i=1;i<=count;i++){
      const f=i/count
      const x=from.x+(to.x-from.x)*f,z=from.z+(to.z-from.z)*f
      if(blocked(s,n,x,z,p.y)||heavy(x,z))return false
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
  if(!a.path?.length&&dist(p,goal)<=near+.006){
    const hit=standingObstacle(s,n,p.x,p.z,p.y,true)
    if(hit){a.blocker=hit;a.walkFailure=obstacleText(hit);return false}
    return true
  }
  const dyaw=wrap(angle(p,turn)-p.yaw)
  p.yaw=wrap(p.yaw+turnPace(a,dyaw,4,dt));rest(p)
  const remaining=Math.max(0,d-(turn===goal?near:0))
  // The short steps beside the pen tray carry no faster walk than this.
  const pace=(closeSteps(a)?1:1.55)*carryPace(s,n)
  const step=Math.min(dt*walkPaceNow(a,pace,remaining,dyaw,dt),remaining)
  if(!step)return
  const sx=(turn.x-p.x)*step/d,sz=(turn.z-p.z)*step/d
  if(move(s,n,sx,sz,dt))return
  // A planned path may graze a corner by a millimetre. Slide past it instead
  // of replanning forever; people are handled by the ordinary pedestrian
  // dodge below.
  const blockedWho=a.blocker||String(p.touch||'').slice(11)
  if(a.path?.length&&!s.people[blockedWho]&&(a.slid=(a.slid||0)+1)<40){
    const wide=Math.abs(sx)>Math.abs(sz),q=step*.8
    if(wide?move(s,n,0,Math.sign(sz||1)*q)||move(s,n,sx,0):move(s,n,Math.sign(sx||1)*q,0)||move(s,n,0,sz))return
  }
  if((a.replans??=0)>=5){a.walkFailure=p.touch||'No clear route to the destination';return false}
  a.replans++;a.planned={x:goal.x,z:goal.z};a.path=route(s,n,goal,near,a.blocker)
  if(!a.path.length){a.walkFailure=p.touch||'No clear route to the destination';return false}
  a.walkAllowance=Math.max(a.walkAllowance||0,Math.max(0,1.3*pathDistance(p,a.path)/pace-8))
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
  return !seatObject(s,x,z)
}
function seatObject(s,x,z){
  return walkingProps(s,{y:0,crouch:.55},x,z,.48).find(({b,w,d})=>
    Math.abs(b.x-x)<w+.24&&b.z>z-d-.22&&b.z<z+d+.64)?.id||''
}
function seatMotion(s,n,p,a,dt,end){
  if(a.op==='sit'&&pcForStation(a.target)||p.seatAnchor?.desk){
    const hit=walkingProps(s,{...p,crouch:.55},p.x,p.z,.24).find(row=>bodyOverlap(p.x,p.z,row)>contactGap)?.id
    if(hit){a.blocker=hit;return end(false,obstacleText(hit))}
    return deskSeat(s,n,p,a,dt,end,rest)
  }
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
      if(!candidates.length){
        const hit=[0,-.64,.64].map(dx=>seatObject(s,bench.x+dx,bench.z+.18)||standingObstacle(s,n,bench.x+dx,bench.z+.665,0)).find(Boolean)
        if(hit){a.blocker=hit;return end(false,obstacleText(hit))}
        return end(false,'No open seat with foot clearance')
      }
      a.seat=candidates[0]
    }
    const hit=seatObject(s,a.seat.x,bench.z+.18)
    if(hit){a.blocker=hit;return end(false,obstacleText(hit))}
    if(!clearSeat(s,n,a.seat.x))return end(false,'Seat occupied')
    const arrived=steer(s,n,p,a,a.seat,.008,dt)
    if(arrived===false)return end(false,a.walkFailure||'Seat approach blocked')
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
  let foot=a.standAt||spot,stop=!want&&standingObstacle(s,n,foot.x,foot.z,0)
  if(stop&&!s.people[stop]&&!a.transfer){
    const options=[-.58,.58].map(dx=>pos(spot.x+dx,0,spot.z+.1))
    const clear=options.find(q=>Math.abs(q.x-bench.x)<=bench.rx&&
      !standingObstacle(s,n,q.x,q.z,0)&&[.33,.66].every(t=>!residentObstacle(s,n,p.x+(q.x-p.x)*t,p.z+(q.z-p.z)*t,0,true)))
    if(clear){foot=a.standAt=clear;stop='';a.standFrom=pos(p.x,0,p.z)}
  }
  if(stop){
    // Somebody walking past is gone in a moment, and anyone waits for that before getting
    // up. Only a place that stays taken ends the attempt, and it says who or what is there.
    a.held=(a.held||0)+dt
    if(s.people[stop]&&a.held<4)return
    if(s.people[stop])return end(false,'Blocked by '+stop+', who stands where the feet must go')
    a.blocker=stop;return end(false,String(msg('Standing space blocked by {obstacle}',{obstacle:stop})))
  }
  a.held=0
  const hit=want&&seatObject(s,spot.x,bench.z+.18)
  if(hit){a.blocker=hit;return end(false,obstacleText(hit))}
  if(want&&!clearSeat(s,n,spot.x))return end(false,'Seat no longer clear')
  a.startBend??=p.sitProgress
  const t=clamp((a.transfer=(a.transfer||0)+dt)/.88,0,1)
  p.sitProgress=a.startBend+((want?1:0)-a.startBend)*ease(t)
  const blend=ease(t)
  p.z=a.standFrom?a.standFrom.z+(foot.z-a.standFrom.z)*blend:spot.z-.485*p.sitProgress
  p.x=a.standFrom?a.standFrom.x+(foot.x-a.standFrom.x)*blend:spot.x;p.yaw=pi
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
  const relative=b.y-p.y,bend=clamp(1.02-relative,0,.8),distance=dist(p,b)
  const radial=Math.hypot(distance,1.24-bend-relative)
  const limits={horizontal:.82,aboveFeet:2.15,radial:1.01}
  const excess={horizontal:Math.max(0,distance-limits.horizontal),vertical:Math.max(0,relative-limits.aboveFeet),
    radial:Math.max(0,radial-limits.radial)}
  return {ok:distance<=limits.horizontal&&relative<=limits.aboveFeet&&radial<=limits.radial,
    bend,distance,excess,from:coords(p),position:coords(b)}
}
function pickupGap(check){
  return Object.entries(check.excess).filter(([,v])=>v>0)
    .map(([axis,v])=>(v*100).toFixed(1)+' cm beyond '+axis+' reach').join(', ')
}
// L12 floor pickup
function floorGripGap(s,n,p,a,b,bend,at=p){
  // Project the settled crouch on an isolated body using the same feet and arm solvers as Take.
  const point=grips[a.hand||'right'].point,position=pos(b.x,b.y,b.z)
  const probe={...p,x:at.x,z:at.z,yaw:dist(at,b)>.000001?angle(at,b):p.yaw,crouch:bend,
    feet:null,gait:null,elbows:null,motor:{},hand:{...p.hand},left:{...p.left},[point]:position,
    action:{op:'take',hand:a.hand,reach:{position:coords(b)},gripProgress:1}}
  const view={...s,people:{...s.people,[n]:probe}}
  stepFeet(view,n,0);solveHands(view,n,0)
  return gap(probe[point],b)
}
// L12 floor pickup
function floorPickupSpot(s,n,p,a,b,bend,near){
  const step=a.floorStep,{start,tried}=step
  const away=dist(start,b)>.000001?angle(b,start):p.yaw+pi
  // A tight stance beside furniture can leave the hand short of a low grip.
  for(const extra of [0,.12,.18])for(const turn of [0,45,-45,90,-90,135,-135,180]){
    const attempt=extra?extra+':'+turn:turn
    if(tried.includes(attempt))continue
    const target=offset(b,away+turn*rad,0,0,near+extra)
    const dx=target.x-p.x,dz=target.z-p.z,count=Math.ceil(Math.hypot(dx,dz)/.02)
    let clear=true
    for(let i=1;i<=count;i++){
      if(blocked(s,n,p.x+dx*i/count,p.z+dz*i/count,p.y,false,true)){clear=false;break}
    }
    if(clear&&floorGripGap(s,n,p,a,b,bend,target)<=.015)return {...target,attempt}
  }
  return null
}
function confirmedGrip(a,actual,target,limit,fail){
  a.contactAt??=a.t
  if(a.t<=a.contactAt)return false
  const error=gap(actual,target)
  if(error<=limit)return true
  if(a.t-a.contactAt>.3)fail('Hand stopped '+(error*100).toFixed(1)+' cm from the contact point.')
  return false
}
export function ungrip(s,p,slot='held'){
  if(p.sharedGrip&&p[slot]===p.sharedGrip.id)return releaseSharedGrip(s,p)
  const item=s.items[p[slot]];p[slot]=null
  if(slot==='held'){p.offer=null;delete p.brace}
  return item
}
// A release needs actual free space on a reachable portion of the surface.
// Keep the candidate stable while the arm moves, then recheck for interference.
export function surfaceForItem(id,b,s){
  const half=itemHeight(id,b)
  if(!b||!half)return null
  return furnitureTop(s,{x:b.x,y:b.y-half,z:b.z},.015)?.fixture||(Math.abs(b.y-half)<.015?'floor':null)
}
export function restingSurface(s,id){
  const b=s.items[id]
  if(!b||owner(s,id)||Math.hypot(b.vx||0,b.vy||0,b.vz||0)>.035)return null
  if(id[0]==='t'&&owns(s,id))return support(s,id)
  const row=propWork.get(s)?.rows.get(b)
  return row?(Math.abs(b.y-row[7])<1e-6&&row[8]||null):surfaceForItem(id,b,s)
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
  return !itemOverlap(s,item,t,.008)
}
function releaseBlock(s,id,t){
  const b=s.items[id],w=itemWidth(id,b)??.12,h=itemHeight(id,b)??.12,d=itemDepth(id,b)??.12
  return fixtureVolumeHit(s,t.x,t.y,t.z,w,h,d)||blockVolumeHit(s,t.x,t.y,t.z,w,h,d)||itemOverlap(s,id,t)
}
const settingDown=new WeakSet(),holding=new Set(['take','throw','give','accept','handover','swap','stow','retrieve'])
// The load goes down in the hands. The person's action waits, then goes on and its receipt names the set-down.
function beginSetDown(s,n,p,id,floor){
  const b=s.items[id],half=itemHeight(id,b)??.12,why=heavySetDownReason(s,id,p.sharedGrip?massFor(s,id):carryLoadKg(s,n)),a=p.action
  const {hand,left,crouch:bend}=p,low=p.ground||p.seated||p.sitProgress,shared=p.sharedGrip,rise=floor-p.y
  if(holding.has(a?.op)){finish(s,n,false,why);Object.assign(p,{hand,left,crouch:bend})}
  else for(const step of [a,...p.queue])if(step&&(step===a||step.op==='place'||holding.has(step.op)))step.setDown=why
  if(!a&&s.minds[n])feelIt(s,n,why)
  const slot=p.held===id?'held':'heldLeft',at=slot==='held'?p.hand:p.left
  p.offer=null;p.walk=0;p.touch=why
  p.setDown={id,slot,why,t:0,u:0,bend,back:low?bend:0,
    deep:low?bend:shared?clamp(1.02-half,.1,.78):p.brace?clamp(.78-rise/1.13,0,.8):clamp(1.02-half-rise,0,.8),
    ...(shared?{from:shared.low,fold:shared.bend||.78,to:half+rise}:p.brace?{}:{origin:{...at},place:pos(b.x,floor+half,b.z)})}
}
function stepSetDown(s,p,dt){
  const g=p.setDown,b=s.items[g.id],held=b&&p[g.slot]===g.id&&!p.away&&!p.ride&&!p.fall
  if(held){
    g.t=Math.min(1,g.t+dt/1.2);g.u=ease5(g.t)
    p.crouch=g.bend+(g.deep-g.bend)*g.u
    if(p.sharedGrip)Object.assign(p.sharedGrip,{low:g.from+(g.to-g.from)*g.u,bend:g.fold+(g.deep-g.fold)*g.u})
    rest(p)
    if(g.place)p[g.slot==='held'?'hand':'left']=mix(g.origin,g.place,g.u)
    if(g.t<1)return
    ungrip(s,p,g.slot)
  }
  if(b&&!owner(s,g.id)){b.vx=b.vy=b.vz=0;settingDown.add(b)}
  delete p.setDown;p.touch=g.why
  if(!p.away&&!p.ride&&!p.fall)p.lower={origin:{...p.hand},bend:p.crouch,returnBend:g.back,at:s.time,placing:true}
}
function setDownHeavyLoads(s){
  for(const [n,p] of Object.entries(s.people)){
    if(!heavyCarryOff(s,n)||p.setDown||p.away||p.air||p.ride||p.fall)continue
    const slots=['held','heldLeft'].sort((a,b)=>massFor(s,p[b])-massFor(s,p[a]))
    for(const slot of slots){
      const id=p[slot],b=s.items[id]
      if(!b)continue
      const names=b.carriers||[n],partners=names.map(who=>s.people[who])
      if(partners.some(q=>!q||q.away||q.air||q.ride||q.fall||q.lower||q.setDown||['place','drop'].includes(q.action?.op)))continue
      const half=itemHeight(id,b)??.12,w=itemWidth(id,b)??.12,d=itemDepth(id,b)??.12
      const floor=inside(b)?0:propFloor(s,b.x,b.z,b.y-half,.002)
      if(partners.some(q=>Math.abs(q.y-floor)>.04)||!freeSpace(s,id,{x:b.x,y:floor+half,z:b.z}))continue
      if(Object.values(s.people).some(q=>!q.away&&!partners.includes(q)&&q.y<b.y+half&&q.y+1.7>floor&&
        Math.abs(q.x-b.x)<w+.24&&Math.abs(q.z-b.z)<d+.24))continue
      if([[-w,-d],[-w,d],[w,-d],[w,d]].some(([dx,dz])=>blocked(s,n,b.x+dx,b.z+dz,floor,true)))continue
      for(const who of names)beginSetDown(s,who,s.people[who],id,floor)
      break
    }
  }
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
  const fixture=fixtureVolumeHit(s,t.x,t.y,t.z,r,r,r)||blockVolumeHit(s,t.x,t.y,t.z,r,r,r)
  if(fixture)return fixture
  for(const [other,q] of Object.entries(s.people)){
    if(other===n||q.away||t.y-r>q.y+1.76-q.crouch||t.y+r<q.y)continue
    if(Math.hypot(Math.max(0,Math.abs(t.x-q.x)-r),Math.max(0,Math.abs(t.z-q.z)-r))<.216)return other
  }
  return itemOverlap(s,'cube',t,.008)
}
function takeCube(s,n,p,a,b,dt,end){
  const fail=why=>end(false,why)
  if(a.partner)return takeSharedGrip(s,n,p,a,b,dt,kit,end)
  const capacity=liftFacts(s,n,'cube',{both:true})
  if(!a.both||p.heldLeft||p.held&&!p.brace)return fail('The cube needs both hands free. Take it without choosing a side.')
  if(!capacity.canLift&&shareOverlappingTake(s,n,p,a,b,capacity.loadKg))return takeSharedGrip(s,n,p,a,b,dt,kit,end)
  if(capacity.disabled)return fail(capacity.text)
  if(a.edgeLoad){
    const result=edgeLoad(s,n,p,a,b,capacity)
    if(result!==false)return fail((result||capacity.text)+' A shared cube lift uses overlapping takes from opposite sides.')
    return
  }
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
  if(!capacity.canLift){a.edgeLoad=true;return}
  for(let i=0;i<=12;i++){
    const obstacle=cubeBlock(s,n,carryPoint({...p,crouch:.78*(1-i/12)}))
    if(obstacle)return fail('Cannot lift the cube past '+obstacle+'.')
  }
  if(gap(mix(p.hand,p.left,.5),b)>.005||!validHand(p,p.hand)||!validHand(p,p.left))return fail('Missed the cube.')
  p.held='cube';p.brace='left';a.lift=a.t
  noise(s,n,b,'picked up cube',2)
}
function placePoint(s,p,id,item,a){
  const box=flat(s,id),b=s.items[item],half=itemHeight(item,b)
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
  const rx=box.rx-itemWidth(item,b)-.01,rz=box.rz-itemDepth(item,b)-.01
  if(rx<0||rz<0)return
  const center=pos(clamp(p.x,box.x-rx,box.x+rx),box.top+half,clamp(p.z,box.z-rz,box.z+rz))
  let best,d=.9,closest=.9,blocker=''
  // Search from the nearest usable point, so a filled tray does not overlap the pen.
  for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++){
    const t=pos(center.x+i*.09,center.y,center.z+j*.09)
    if(Math.abs(t.x-box.x)>rx+1e-6||Math.abs(t.z-box.z)>rz+1e-6)continue
    const next=dist(p,t)
    if(next>=d)continue
    const hit=releaseBlock(s,item,t)
    if(!hit){d=next;best=t}
    else if(next<closest){closest=next;blocker=hit}
  }
  if(!best&&blocker)a.blocker=blocker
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
function paintStroke(s,n,a,u,v){
  u=Math.round(u*1e4)/1e4;v=Math.round(v*1e4)/1e4
  const from=a.prev||[u,v]
  const page=sheet(s,a)
  if(a.op!=='wipe'&&a.opacity!==0){
    const line=boardSegment(from,[u,v],{color:a.op==='erase'?'#ffffff':a.color,width:a.op==='erase'?.013:a.op==='spray'?.035:a.width||.006,style:a.style,opacity:a.opacity===1?undefined:a.opacity,layer:a.layer==='main'?undefined:a.layer,by:n})
    if(!mayWipeDrawing(s,n)&&coversOwnerInk(page.lines,line))return false
    beginDrawingInk(s,n,a,page);page.lines.push(line)
    if(a.op==='draw'||a.op==='spray')markWorkProgress(s,n)
  }
  a.prev=[u,v];return true
}

const libraryAction=a=>a.op==='move'&&['review','keep','teach','learn'].includes(a.cmd)
const whileSeated=new Set(['sit','stand','gaze','wave','salute','raise','pose','hold','rest','tilt','look','type','point','body','fire','face','move','posture','muscle',...seatedOps])
// Physics runs before the next life step. Consult the current orders before
// each walking substep, including the first frame after a pause or edit.
const walkHolds=new WeakMap(),onFoot=new Set(['station','walk','sidestep','go','approach','follow','circle','resident-push','resident-guide','resident-lift'])
export function setWalkHold(s,waiting){walkHolds.set(s,waiting)}
function act(s,n,p,dt){
  if(!p.action&&p.queue[0]?.op==='invalid-saved-step'){
    p.action={op:'invalid'}
    return finish(s,n,false,'Invalid saved queue entry.')
  }
  const step=p.action||p.queue[0]
  if(step&&s.minds[n]?.orders?.length&&(onFoot.has(step.op)||step.penShortfall&&step.reachAt==null)&&walkHolds.get(s)?.(n)){
    p.walk=0
    if(step.paceNow)step.paceNow=0
    if(step.pads){delete step.pads;step.inContact=false}
    return
  }
  if(!p.action&&p.queue.length){
    // From the desk chair the body gets up by itself for a step that needs its legs, as it does from the floor.
    if(p.seatAnchor?.desk&&p.sitProgress&&!whileSeated.has(p.queue[0].op))p.queue.unshift({op:'stand',target:'',amount:0,points:[]})
    if(sides.some(side=>lowering(p,side)&&['Shoulder','ShoulderOut','Elbow'].some(end=>Math.abs(p.armsHeld[side].now?.[side+end]||0)>6)))return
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
    beginArms(s,n,p,p.action)
  }
  const a=p.action
  if(!a||!dt)return
  const {op,target:id,amount}=a, b=s.items[id],q=s.people[id],goal=id==='floor'?(a.destination??=locate(s,n,id)):locate(s,n,id)
  const grip=grips[a.hand||'right']
  const end=(ok,why)=>finish(s,n,ok,why), fail=why=>end(false,why)
  if(['draw','erase','wipe','spray','lay','write','cook','type','make'].includes(op))a.realElapsed=(a.realElapsed||0)+dt/Math.max(.05,worldSpeed(s))
  a.t+=dt
  if(carryActive(p)&&!carryAllows(a)&&a.op!=='resident-lift')return fail(String(msg('Set your passenger down first.')))
  if(op===consoleOp)return advanceConsoleAction(s,n,p,a,dt,kit,end)
  if(op==='bench-use')return benchStep(s,n,p,a,end)
  if(contactOps.includes(op))return advanceContact(s,n,p,a,dt,kit,end)
  if(op==='muscle')return // Complete after measuring this tick's solved pose and loads.
  const f=clamp(a.t/.55,0,1)
  if(a.t>(a.walkAllowance||0)+(a.limit||(op==='wipe'?60:op==='nap'?70:openOps.includes(op)?90:24))){
    // Name whoever still occupies the destination, never a passer-by from an earlier step.
    const destination=op==='go'&&a.legs?.at(-1)
    const obstacle=destination&&blocked(s,n,destination.x,destination.z,p.y)
    return fail(a.scan?'Search timed out for '+id:a.walkFailure||'Movement timed out'+(obstacle?'. Blocked by '+obstacle:''))
  }
  if(op==='arena'){const r=arenaCommand(s,n,a.command);return end(r.ok,r.text)}
  if(a.rising){if(!p.fall)end(true,'Back on my feet');return}
  if(libraryAction(a))return moves.advanceMove(s,n,p,a,dt,kit,end)
  if(p.fall){
    if(op!=='stand'&&op!=='getup')return fail('On the ground. Get up before moving')
    a.rising=requestRise(p)
    return
  }
  if(p.recline&&op!=='getup'&&!['lie','hold','gaze','look','tilt','nap'].includes(op))
    return fail('Get up before moving')
  if(op==='lean'){
    const goal=clamp(amount,-.58,.78)
    if(goal!==amount)return fail('Requested lean exceeds my posture range by '+(Math.abs(goal-amount)/rad).toFixed(1)+'°.')
    if(!a.requested){a.previousPosture=p.posture;moves.setPosture(s,n,{lean:goal});a.requested=true}
    if(a.t<.55)return
    if(p.motor?.trunkBlock){
      a.blocker=p.motor.trunkBlock;p.posture=a.previousPosture
      return fail(obstacleText(a.blocker))
    }
    return end(true,'Lean set to '+(goal/rad).toFixed(1)+'°.')
  }
  if(op==='move'||op==='posture')return moves.advanceMove(s,n,p,a,dt,kit,end)
  if(s.practiceRoom&&!['pose','turn','gaze','tilt','walk','sidestep','jump','crouch','raise','salute','wave','look','approach','rest','hold','stand','getup'].includes(op))
    return fail('No props or other bodies in the practice room')
  if(q?.away)return fail(id+' is not in the room')
  if((p.seated||p.sitProgress)&&(!whileSeated.has(op)||op==='type'&&p.seated!=='computer'))
    return fail('Stand before moving or interacting')
  if(p.sharedGrip&&['swap','stow','throw','give','place'].includes(op))
    return fail('Sharing '+p.sharedGrip.id+' with a partner. Both grips must release together.')
  if(p.brace&&!['walk','sidestep','turn','tilt','gaze','hold','drop','stand'].includes(op)&&!(op==='take'&&(a.lift||a.teamTakenAt!=null))&&
     !(op==='go'&&!['fly','teleport'].includes(a.how)))
    return fail('Both hands support the cube. Drop it first.')
  if((op==='fire'||op==='drop')&&clothAction(s,n,p,a,end))return
  if(op==='lie'||op==='getup'&&p.recline){
    if(p.held||p.heldLeft||p.ride||p.air||p.vy)return fail('Need the floor and free hands')
    if(op==='lie'&&(!p.ground||p.crouch<.61))return fail('Sit down on the ground first')
    if(a.fromLie==null){
      const items=walkingProps(s,{...p,crouch:1.33},p.x,p.z,1)
      for(const d of [-.88,-.66,-.44,-.22,0,.22,.44,.66,.88]){
        const q=local(p,0,0,d)
        const hit=blocked(s,n,q.x,q.z,p.y,false,false,true)||items.find(row=>bodyOverlap(q.x,q.z,row)>contactGap)?.id
        if(hit){a.blocker=hit;return fail(obstacleText(hit))}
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
  if(op==='getup'){
    // A cancelled sit can leave any bend, including zero. Start right there.
    a.riseFloor??=!!p.ground
    const from=a.riseFrom??=p.crouch||0
    const u=clamp(a.t/.69,0,1)
    p.crouch=from*(1-ease(u));p.ground=false;rest(p)
    if(!from||u===1)end(true,'Standing')
    return
  }
  if(openOps.includes(op)){
    if(op==='climb'&&!a.up&&onLadder(s,p)&&!prepareClimb(p,a,dt))return
    const walking=op==='go'&&a.how!=='fly'&&a.how!=='teleport'
    const printed=op==='make'&&a.plate&&s.items[a.id]
    if(printed&&!p.held&&!p.heldLeft){
      const at={x:printed.x,y:Math.max(printed.y,roomSolids(s).fabricator.top+itemHeight(a.id,printed)),z:printed.z}
      return open(s,n,p,a,dt,(ok,why)=>{
        const lift=ok&&p.held===a.id&&liftFacts(s,n,a.id)
        if(lift&&!lift.canLift){
          ungrip(s,p);Object.assign(printed,at)
          why=why.replace(', it is in my hand now','. The print remains on the printer.')+' '+lift.text
        }
        return end(ok,why)
      },kit)
    }
    return open(s,n,p,a,walking?dt*carryPace(s,n):dt,end,kit)
  }
  if(p.ride)return fail('Get off first')
  if(activityOps.includes(op))return activity(s,n,p,a,dt,end,kit)
  if(op==='build'){
    const result=build(s,n,id,amount)
    return end(result.ok,result.message)
  }
  if(op==='sit'||op==='stand'){
    const progress=p.sitProgress,bend=p.crouch
    seatMotion(s,n,p,a,dt,end)
    if(n==='You'&&(p.sitProgress!==progress||op==='stand'&&p.crouch!==bend))recordSeatPose(p,a)
    return
  }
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
      const blocked=/(Shoulder|Elbow)/.test(key)?p.motor?.[side]?.blocked:/Hip|Knee/.test(key)?p.motor?.[side]?.legBlock:key==='torsoPitch'?p.motor?.trunkBlock:null
      if(blocked){a.blocker=blocked;j[key]=start;return fail(String(msg('My {side} side was blocked by {obstacle}.',{side,obstacle:blocked})))}
      a.amount=goal
      end(true,key+' at '+round(goal)+'°'+(goal===amount?'':' ('+Math.abs(amount-goal).toFixed(1)+' degrees short at the joint limit)'))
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
    if(a.limit==null){
      a.pace??=(op==='sidestep'?1.02:amount<0?1.15:1.55)*carryPace(s,n)
      const seconds=Math.abs(amount)/a.pace
      if(!Number.isFinite(seconds)||seconds<=0)return fail('Invalid walking pace')
      // Include travel's ramp and allow for the tick that confirms arrival.
      a.limit=Math.max(24,seconds+Math.min(.31,seconds)+.1)
    }
    const d=Math.max(0,travel(a,a.t)-(a.travel||0))
    if(left<1e-7){
      const hit=standingObstacle(s,n,p.x,p.z,p.y,true)
      if(hit){a.blocker=hit;return fail(obstacleText(hit))}
      return end(true,'Moved '+round(a.travel||0)+' m')
    }
    if(!move(s,n,Math.sin(to)*d*Math.sign(amount),-Math.cos(to)*d*Math.sign(amount),dt))return fail(p.touch+(p.touch==='Blocked by blocks'?'.'+wayIn(s,p):''))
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
      const hit=p.brace&&cubeBlock(s,n,carryPoint({...p,yaw}))
      if(hit){a.blocker=hit;return fail(obstacleText(hit))}
      p.yaw=yaw
    }
    else p.pitch=clamp(a.pitch+amount*rad*progress,-1.42,1.34)
    rest(p)
    if(progress===1)end(true,'Turned to '+round((op==='turn'?p.yaw:p.pitch)/rad)+'°')
    return
  }
  if(op==='jump'){
    if(!a.started){
      if(!a.paid){
        const power=a.how==='high'?'highJump':'jump'
        // A Stage override is the host moving the body, outside the resident's energy pool.
        if(n==='You'||a.stage){
          if(s.settings?.powers?.[power]===false)return fail(power+' is turned off in host settings.')
        }else{
          const cost=spend(s,n,power)
          if(!cost.ok)return fail(refusal(cost))
        }
        a.paid=true
      }
      // Compress and extend while grounded. Leave the ballistic arc unchanged.
      // In this time the knees can fold 9 cm and straighten again.
      const t=clamp(a.t/.178,0,1)
      a.launch=t
      p.crouch=a.bend+Math.min(.09,.8-a.bend)*Math.sin(pi*t)**2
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
    const height=hand=>hand.y-p.y
    const r=a.raise??={side:id,held:left?p.heldLeft:p.held,otherHeld:left?p.held:p.heldLeft,
      initial:height(p[key]),leftPeak:height(p.left),rightPeak:height(p.hand),requested:amount,
      targetHeight:amount-p.crouch,overheadHeight:1.9-p.crouch}
    a.startHand??={...p[key]}
    // The hand here is still the solved position from the previous tick.
    r.leftPeak=Math.max(r.leftPeak,height(p.left))
    r.rightPeak=Math.max(r.rightPeak,height(p.hand))
    const previous=a.t-dt,measured=height(p[key])
    if(previous>=.72&&previous<=1.22&&(!Number.isFinite(r.reached)||
      Math.abs(measured-r.targetHeight)<Math.abs(r.reached-r.targetHeight)))r.reached=measured
    // Keep an overhead reach close to the shoulder. Do not drive the
    // opposite arm or its grip, even if it is currently carrying a prop.
    const high=clamp((amount-1.6)/.34,0,1)
    const target=local(p,sign*(.39-.12*high),amount,.25-.19*high)
    const progress=ease5(clamp(Math.min(a.t/.72,(1.9-a.t)/.68),0,1))
    if(p.elbows)delete p.elbows[id]
    p[key]=mix(a.startHand,target,progress)
    if(high)p[key]=offset(p[key],p.yaw,0,0,1.15*high*progress*(1-progress))
    if(a.t>=1.9){
      const error=r.targetHeight-(r.reached??measured),ok=Math.abs(error)<=.015
      r.gapCm=Math.abs(error)*100
      r.overhead=ok&&r.reached>=r.overheadHeight
      const grip=r.held?'holding '+r.held:'empty'
      end(ok,id+' hand reached '+(r.reached??measured).toFixed(2)+' m ('+grip+'), '+
        (ok?'then returned.':r.gapCm.toFixed(1)+' cm '+(error>=0?'short of':'above')+' the requested height.'))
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
    if(op==='approach'&&b&&kindOf(id)==='pen'&&s.people[owner(s,id)])return fail(penTaken(s,id,owner(s,id)))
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
      const surface=b?surfaceForItem(id,isBenchPiece(b)?{...goal,half:b.half}:goal,s):null // What was seen is only a position.
      const tray=op==='approach'&&b&&id!=='cube'&&penTray(s,id,goal)
      if(b&&a.edgeItem&&dist(a.edgeItem,goal)>.035){
        delete a.edge;delete a.path;delete a.edgeItem
      }
      if(tray){
        const there=reachPen(s,n,p,a,tray,goal,dt)
        if(typeof there==='string')return fail(there)
        if(!there)return
        point=p;near=.014
      }else if(id==='board'||id==='tray'||surface==='tray'){
        point=a.edge??=surface==='tray'?trayPoint(s,n,goal):{x:clamp(p.x,-1.82,1.82),z:-3.34}
        if(id==='board'&&s.people[residentObstacle(s,n,point.x,point.z,p.y)]&&(a.shifts||0)<2){
          const side=[-.76,.76].map(dx=>({...point,x:point.x+dx})).find(q=>Math.abs(q.x)<=1.82&&!standingObstacle(s,n,q.x,q.z,p.y))
          if(side){a.shifts=(a.shifts||0)+1;point=a.edge=side;delete a.path}
        }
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
      if(owner(s,id))return fail(taken(s,n,id,' No loose item to approach.'))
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
        return fail('Stopped near '+id+' at '+metres+'. Outside pickup reach. '+pickupGap(check)+'.')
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
    const capacity=liftFacts(s,n,id)
    if(!capacity.canLift)return fail(capacity.text)
    const error=gap(p.hand,b)
    a.closest=Math.min(a.closest??Infinity,error)
    if(a.t>clamp(amount||2,.35,5))
      return fail('Missed '+id+'. Closest hand distance '+(a.closest*100).toFixed(1)+' cm.')
    // Track the incoming position under gravity. Possession changes only
    // at measured contact, never at the predicted interception point.
    const speed=Math.hypot(b.vx||0,b.vy||0,b.vz||0)
    if(speed<.15&&b.y<=itemHeight(id,b)+.02)return fail('Use Take for a stationary object')
    const lead=clamp((dist(p,b)-.48)/Math.max(.2,speed),0,.19)
    const aim=pos(b.x+(b.vx||0)*lead,b.y+(b.vy||0)*lead-4.905*lead*lead,b.z+(b.vz||0)*lead)
    const shoulder=local(p,.21,1.415,0)
    const target=mix(shoulder,aim,.572/Math.max(.001,gap(shoulder,aim)))
    p.hand=mix(p.hand,target,dt*2.7/Math.max(.001,gap(p.hand,target)))
    if(error<=.033&&gap(shoulder,b)<.61&&speed<9){
      p.held=id;p.hand=pos(b.x,b.y,b.z)
      const origin={...p.hand}
      end(true,'Caught '+id);p.lower={origin,at:s.time};p.hand=origin
    }
    return
  }
  if(op==='take'){
    if(b?.benchKind==='wood'&&b.fixed>s.time)return fail('Workpiece clamped')
    if(s.fasteners&&Object.hasOwn(s.fasteners,id))return fail('Attached to wood')
    if(id==='cube')return takeCube(s,n,p,a,b,dt,end)
    if(!b)return fail('Not graspable')
    const assessment=liftFacts(s,n,id,{both:!!a.both})
    if(a.partner||shareOverlappingTake(s,n,p,a,b,assessment.loadKg))return takeSharedGrip(s,n,p,a,b,dt,kit,end)
    if(assessment.disabled)return fail(assessment.text)
    if(b.half&&Math.max(...b.half)>.47)return fail('This import is '+(2*Math.max(...b.half)).toFixed(2)+' m across. One hand can carry up to 0.94 m.')
    if(!assessment.canLift&&!canTryEdge(id))return fail(assessment.text)
    if(a.both)return fail('Only the cube has a two-hand grip.')
    if(b.hidden)return fail('The '+id+' has been eaten. A new one grows soon.')
    const {slot,point,label}=grip
    const lift=()=>completeGrip(p,a,end,label+' hand holds '+id,point)
    if(a.lift)return p[slot]===id?lift():fail(label+' grip lost during lift.')
    if(p[slot]===id)return end(true,label+' hand already holds '+id)
    if(p[slot])return fail(label+' hand occupied by '+p[slot]+'. Choose a free hand.')
    if(owner(s,id))return fail(kindOf(id)==='pen'&&s.people[owner(s,id)]?penTaken(s,id,owner(s,id)):taken(s,n,id))
    if(a.edgeLoad){
      const result=edgeLoad(s,n,p,a,b,assessment,dt)
      if(result!==false)fail(result||assessment.text)
      return
    }
    const tray=penTray(s,id,b)
    if(a.penShortfall&&a.reachAt==null){
      const there=reachPen(s,n,p,a,tray,b,dt)
      if(typeof there==='string')return fail(there)
      if(!there)return
      a.origin={...p[point]};a.yaw=p.yaw;a.pitch=p.pitch;p.walk=0
      a.reachAt=a.t;delete a.penAccess.spot
    }
    const retry=why=>{
      if(kindOf(id)!=='pen'||dist(p,b)>1||p.seated||p.sitProgress||p.air||p.ride)return fail(why)
      a.penShortfall=why
      const access=a.penAccess??={tried:[],missed:[]}
      access.missed.push({x:p.x,z:p.z})
      delete a.reachAt;delete a.contactAt;delete a.gripProgress
      clearPenRoute(a);p.crouch=a.bend;rest(p)
    }
    const check=a.reach=pickupReach(p,b)
    if(!check.ok)return retry('Outside pickup reach for '+id+'. '+pickupGap(check)+'. Horizontal distance '+check.distance.toFixed(3)+' m.')
    const height=b.y-p.y,d=check.distance,near=.43+.18*clamp(height,0,.7)
    const floorItem=height>=0&&height<.08&&!p.air&&!p.ride&&!p.ground
    if(a.reachAt==null){
      // L12 floor pickup
      if(!a.floorStep&&a.gripProgress==null&&height<.52&&d>near+.006&&!p.air){
        const step=Math.min(d-near,1.1*dt)/d
        if(move(s,n,(b.x-p.x)*step,(b.z-p.z)*step)){a.stepped=true;return}
      }
      if(!a.floorStep&&floorItem&&floorGripGap(s,n,p,a,b,check.bend)>.015)
        a.floorStep={start:pos(p.x,p.y,p.z),tried:[],at:a.t,fromBend:p.crouch,bend:Math.min(p.crouch,.08)}
      if(a.floorStep){
        const step=a.floorStep
        step.target??=floorPickupSpot(s,n,p,a,b,check.bend,near)
        if(!step.target)return fail(String(msg('No room to reach the floor item.')))
        const rise=step.bend===step.fromBend?1:ease(clamp((a.t-step.at)/.35,0,1))
        p.crouch=step.fromBend+(step.bend-step.fromBend)*rise
        if(rise<1){rest(p);return}
        const left=dist(p,step.target)
        if(left>1e-6){
          const pace=Math.min(left,1.1*dt)/left
          if(!move(s,n,(step.target.x-p.x)*pace,(step.target.z-p.z)*pace)){
            step.tried.push(step.target.attempt??step.target.turn);step.target=null
          }
          return
        }
        a.stepped=true
      }
      a.reachAt=a.gripProgress==null?a.t-dt:0
      if(a.stepped){a.origin={...p[point]};a.yaw=p.yaw;p.walk=0}
    }
    const bend=a.floorStep?.bend??a.bend,duration=.55+.78*Math.max(0,check.bend-bend) // L12 floor pickup
    const t=clamp((a.t-a.reachAt)/duration,0,1)
    a.gripProgress=ease5(clamp((t-.07)/.93,0,1))
    p.crouch=bend+(check.bend-bend)*ease(t)
    if(!p.face?.gaze)p.pitch=a.pitch+(clamp(Math.atan2(b.y-p.y-1.6+p.crouch,check.distance),-1.2,.85)-a.pitch)*ease5(clamp(t/.48,0,1))
    // At an alternate stance let the working shoulder lead toward the pen.
    const lead=a.penShortfall?(a.hand==='left'?.4:-.4):0
    const dyaw=wrap(angle(p,b)+lead-a.yaw)
    p.yaw=wrap(a.yaw+dyaw*ease(clamp(t/.72,0,1)))
    const solved=p[point]
    rest(p)
    p[point]=mix(a.origin,b,a.gripProgress)
    p[point].y+=(.044+.092*check.bend)*Math.sin(pi*a.gripProgress)
    if(p.elbows)delete p.elbows[a.hand]
    if(t===1){
      a.contactAt??=a.t
      // Wait for one solved frame at the final target before confirming ownership.
      if(a.t<=a.contactAt)return
      const error=gap(solved,b)
      if(error>.015){
        if(a.t-a.contactAt>=.24){
          const hand=p.motor?.[a.hand],reason=hand?.blocked?'hand blocked by '+hand.blocked:hand?.reachGap>0?'arm at full reach':'grip contact was not reached'
          retry(label+' hand stopped '+(error*100).toFixed(1)+' cm short of '+id+': '+reason+'.')
        }
        return
      }
      const speed=Math.hypot(b.vx||0,b.vz||0,b.vy||0)
      if(speed>1.3)return fail('Item is moving '+(speed-1.3).toFixed(2)+' m/s above the grip limit.')
      if(!assessment.canLift){a.edgeLoad=true;return}
      p[point]=solved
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
    if(op==='retrieve'){
      const capacity=liftFacts(s,n,p[from])
      if(!capacity.canLift)return fail(capacity.text)
    }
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
    const capacity=liftFacts(s,n,q.held)
    if(!capacity.canLift)return fail(capacity.text)
    turnTo(p,q)
    const item=s.items[q.held]
    // Only move our arm. The giver must still be holding out the same item.
    a.expected??=q.held
    if(q.held!==a.expected||!validHand(q,item)||!validHand(p,item)||gap(q.hand,item)>.03)
      return fail('Offer no longer in reach')
    const solved=p.hand
    p.hand=mix(a.origin,item,f)
    if(f===1&&confirmedGrip(a,solved,item,.015,fail)){
      p.hand=solved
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
    const released=r.item==='cube'?String(msg('Released cube from both hands.')):
      String(msg('Released {item} from {hand} hand.',{item:r.item,hand:a.hand||'right'}))
    if(now!==r.support){r.support=now;r.since=s.time}
    if(now&&s.time-r.since>=.25){
      const hit=op==='drop'||id===now
      r.confirmed=now
      const settled=String(msg('Settled on {surface}.',{surface:now}))
      return end(hit,released+' '+settled+(hit?'':' '+String(msg('Requested {surface}.',{surface:id}))))
    }
    if(s.time-r.at>=4||owner(s,r.item))return end(false,released+' '+String(msg('Resting surface unconfirmed.')))
    return
  }
  if(p.sharedGrip&&op==='drop'&&p.sharedGrip.id===p[grip.slot]){
    if(f===1){
      const item=p.sharedGrip.id,hit=releaseBlock(s,item,s.items[item])
      if(hit){a.blocker=hit;return fail(obstacleText(hit))}
      a.release={item,at:s.time};releaseSharedGrip(s,p)
    }
    return
  }
  if(p.brace&&op==='drop'){
    if(f===1){
      const hit=releaseBlock(s,'cube',mix(p.hand,p.left,.5))
      if(hit){a.blocker=hit;return fail(obstacleText(hit))}
      const shared=releaseSharedGrip(s,p),cube=shared||ungrip(s,p)
      if(!shared)Object.assign(cube,mix(p.hand,p.left,.5),{vx:0,vy:0,vz:0})
      a.release={item:'cube',at:s.time};p.touch=String(msg('Released cube from both hands.'))
    }
    return
  }
  if(a.phoneId&&p[grip.slot]!==a.phoneId)return fail('Phone no longer in hand.')
  if(!p[grip.slot])return fail(grip.label+' hand empty')
  if(op==='give'){
    if(!q||q===p)return fail('No recipient is present')
    const extra=dist(p,q)-1.65
    if(extra>0)return fail('Recipient is '+(extra*100).toFixed(1)+' cm beyond offering range.')
    turnTo(p,q)
    const mid=mix(local(p,0,1.12,0),local(q,0,1.12,0),.5)
    if(!validHand(p,mid)||!validHand(q,mid))return fail('No shared hand reach')
    const reach=ease5(clamp((a.t-(a.extendAt||0))/.55,0,1))
    const solved=p.hand
    p.hand=mix(a.origin,mid,reach)
    if(reach===1&&confirmedGrip(a,solved,mid,.015,fail)){
      p.hand=solved;p.offer=id;end(true,'Offering '+p.held+' to '+id+'. Waiting for acceptance.');noise(s,n,p,'offer for '+id,2.2)
    }
    return
  }
  if(op==='place'||op==='drop'||op==='throw'){
    const item=p[grip.slot]
    let ready=f===1,release
    if(op==='throw'){
      const cocked=local(p,.36,1.45,-.14)
      const swing=clamp((f-.52)/.48,0,1)
      p.hand=f<.52?mix(a.origin,cocked,ease5(f/.52)):mix(cocked,local(p,.12,1.4,.6),swing*swing)
      p.hand.y+=.074*Math.sin(pi*swing)
    }
    if(op==='place'){
      const t=a.place??=placePoint(s,p,id,item,a)
      if(!t)return fail((a.blocker?obstacleText(a.blocker)+'. ':'')+(id==='floor'?'No clear floor within reach. Move away from furniture.':flat(s,id)&&dist(p,flat(s,id))<1.3?'There is no free space left there for this':'No clear reach. Approach a free edge of '+(id||'the requested surface')+'.'))
      const solved=p.hand
      const floor=id==='floor',phase=floor?clamp(a.t/.94,0,1):f,u=floor?ease5(phase):phase
      // Leave a small gap to the floor while the fingers open. Gravity
      // settles the object and the normal support check confirms placement.
      const releasePoint=floor?{...t,y:t.y+.025}:t
      const yaw=wrap(angle(p,t)-a.yaw)
      if(floor)a.gripProgress=u
      p.yaw=wrap(a.yaw+ease(u)*yaw)
      p.crouch=a.bend+(clamp(1.02-t.y+p.y,0,.8)-a.bend)*u;rest(p)
      p.hand=mix(a.origin,releasePoint,u)
      p.hand.y+=.08*Math.sin(u*pi)
      if(phase<1)return
      const setDownFailed=why=>{
        const bend=p.crouch
        fail(why)
        p.crouch=bend;p.hand=solved
        p.lower={origin:solved,bend,returnBend:a.bend,at:s.time,placing:true}
      }
      const hit=releaseBlock(s,item,t)||p.motor?.[a.hand||'right']?.blocked
      if(hit){a.blocker=hit;return setDownFailed(obstacleText(hit))}
      if(!validHand(p,t)||id==='floor'&&!clearFloor(s,p,item,t))return setDownFailed('Placement blocked')
      if(!confirmedGrip(a,solved,releasePoint,.015,setDownFailed))return
      release={...solved,y:Math.max(solved.y,releasePoint.y)}
      p.hand=solved;ready=true
    }
    if(ready){
      release??=p[grip.point]
      const hit=releaseBlock(s,item,release)
      if(hit){a.blocker=hit;return fail(obstacleText(hit))}
      const thing=ungrip(s,p,grip.slot);Object.assign(thing,release)
      if(op==='throw'){const speed=clamp(amount||4,1,9);thing.vx=Math.sin(p.yaw)*speed;thing.vz=-Math.cos(p.yaw)*speed;thing.vy=2.9}
      const origin=p.hand,bend=p.crouch
      if(op==='throw'){
        p.crouch=a.bend
        end(true,'Released '+item)
        p.lower={origin,at:s.time,follow:true};p.hand=origin
      }
      else{
        Object.assign(thing,{vx:0,vy:0,vz:0})
        a.release={item,at:s.time}
        p.touch=String(msg('Released {item} from {hand} hand.',{item,hand:a.hand||'right'}))+' '+String(msg('Checking support.'))
        rest(p)
      }
      if(op!=='drop'){
        p.lower={origin,at:s.time}
        if(op==='place'){
          Object.assign(p.lower,{bend,returnBend:a.bend,placing:true})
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
      // As many dots as a board holds strokes. The oldest goes, so a new order is never refused.
      if(s.paint.length>6000)s.paint.splice(0,s.paint.length-6000)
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
  const handDt=workDelta(s,n,dt),walkDt=Math.min(dt*1.3,handDt)
  if(op==='draw'&&inkOpacity(a.strokes?.opacity??a.opacity)===0)return fail('The stroke has no visible pigment.')
  if(op==='draw'&&a.strokes)return drawPath(s,n,p,a,page,dt,end,{move,steer,mix,highGripStance},handDt)
  // Another artist at the same board gets a moment to step aside.
  const shift2=dx=>{
    // A lateral transfer cannot outrun the trailing shoe. Slow down
    // before the shoe reaches the edge of the stance, on either board.
    const foot=dx<0?p.feet?.right:p.feet?.left
    const x=foot&&(frame?toBoard(frame,foot.x,foot.z).x:foot.x)
    const lag=foot?(p.x-x)*Math.sign(dx):0
    const step=walkDt*(1.25-.88*clamp((lag-.19)/.18,0,1))
    dx=clamp(dx,-step,step)
    if(Math.abs(dx)<.001||move(s,n,dx,0)){a.waited=0;return true}
    return s.people[p.touch.replace('Blocked by ','')]&&(a.waited=(a.waited||0)+dt)<7?null:false
  }
  if(op==='wipe'&&!mayWipeDrawing(s,n)&&page.lines.some(ownerInk))return fail(protectedDrawingReason)
  if(op==='wipe'&&!a.reserved){
    if(id&&id!=='board')return fail('Wipe is for the board')
    if(p.z> -2.85||Math.abs(p.x)>2.75)return fail('Approach board first')
    const path=wipePath(page.lines)
    if(!path)return fail('Board has marks outside reach')
    if(!path.length){clearDrawing(page);s.heavy++;return end(true,'Board already clear')}
    a.points=path
  }
  if(!a.points.length)return fail('Supply normalized stroke points')
  if(!a.reserved){
    // Reserve enough slots for every segment before touching the board. Avoid
    // partial strokes at the cap, including when two bodies try to draw at once.
    if(op==='wipe'&&Object.values(s.people).some(o=>o!==p&&o.action?.reserved&&(o.action.board||'wall')===(a.board||'wall')))return fail('Board already in use')
    const limit=a.points.reduce((sum,[u,v],i)=>!i?1:
      sum+inkPieces(a.points[i-1],[u,v]),0)
    // Erasure is stored as white strokes. Keep a bounded reserve so the pen
    // cannot consume every available segment and strand the eraser.
    a.capacity=op==='erase'?6512:6000
    if(op!=='wipe'&&drawingSize(s,a,page)+limit>a.capacity)return fail('Too little board space for this path. Use a shorter path or request a whole-board wipe.')
    a.reserved=true
  }
  if(p.z> -2.85||Math.abs(p.x)>2.75)return fail('Approach board first')
  const waypoint=a.points[a.index||0]
  let uv=waypoint,lead=waypoint
  if(a.prev&&a.index>0){
    const start=a.inkLegStart||a.points[a.index-1],pieces=inkPieces(start,waypoint)
    const u=Math.min(1,((a.inkPiece||0)+1)/pieces)
    uv=u===1?waypoint:[start[0]+(waypoint[0]-start[0])*u,start[1]+(waypoint[1]-start[1])*u]
    lead=uv
    if(a.lostContact)uv=a.prev
  }
  const mark=pos((uv[0]-.5)*4,2.65-uv[1]*2,-4.10)
  const writing=op==='draw'
  const leadX=(lead[0]-.5)*4,leadY=2.65-lead[1]*2
  const look=s.cast?.[n]?.look
  const height=look?.height||((look?.body?look.body==='woman':n==='Nia')?1.68:1.8)*(look?.size||1)
  const short=clamp((1.8-height)/.12,0,1)
  // Pick the grip before the stroke. Keep a raised marker in the same
  // tripod between adjacent strokes until the hand goes back to rest.
  if(writing&&a.gripUpright==null)
    a.gripUpright=!!p.motor?.right?.nib?.upright||a.points.some(([,v])=>2.65-2*v>1.70+.1*(height-1.74))
  const upright=writing&&a.gripUpright
  const gripLift=upright?.56-.04*short:0
  const oldLift=a.tipLift??gripLift,oldRise=a.toolRise||0
  if(!a.lostContact){
    if(writing){
      if(upright)a.gripShort=short
      const lift=upright?gripLift+(.96-gripLift)*ease(clamp((mark.y-1.82+.16*short)/(.25+.04*short),0,1)):0
      a.tipLift=lift+(oldLift-lift)*Math.exp(-dt*21)
    }
    if(op==='erase')a.toolRise=.085+.058*ease(clamp((mark.y-1.76)/.26,0,1))
    if(op==='wipe')a.toolRise=.085
    if(op==='spray')a.toolRise=.092
  }
  const from=p.hand, lift=a.tipLift||0, rise=a.toolRise||0
  const palm=lift||rise?pos(mark.x,mark.y-markerHeight(lift)-rise,mark.z+markerReach(lift)-.15):mark
  const scale=s.cast?.[n]?.look?.size||1
  const high=clamp((Math.max(leadY,a.prev?from.y:mark.y)-1.67*scale)/(.31*scale),0,1)
  const nearStance=frame?highGripStance:highBoardStance-(upright?.06:0)
  const baseStance=boardStance-(upright?.055*short:0)
  a.atTray=upright||high||p.z<-3.46&&a.prev?baseStance+(nearStance-baseStance)*high:null
  const target=frame?{...palm,...toWorld(frame,palm.x,palm.z)}:palm
  const offer=()=>{
    a.inkTarget=mark;a.inkUV=uv;a.inkWorldTarget=target;a.inkWaypoint=uv===waypoint;a.inkGoalY=mark.y
    a.inkLead=lead===uv?mark:pos(leadX,leadY,-4.10)
  }
  if(a.prev){
    const step=a.atTray?clamp(a.atTray-p.z,-walkDt,walkDt):0
    if(Math.abs(step)>.0001&&!move(s,n,0,step))return fail(p.touch)
    const dx=leadX-boardOffset(s,n,leadY)-p.x
    const room=.052-.04*high
    const moved=Math.abs(dx)<room||shift2(dx-Math.sign(dx)*room)
    if(!moved)return moved===null?undefined:fail(p.touch)
    // Pace the pen to the supporting step when the knees and shoulder are near full reach.
    const rate=(1-.50*high)*(writing?1:1.1)
    const start=lift===oldLift&&rise===oldRise?from:pos(from.x,from.y+markerHeight(oldLift)-markerHeight(lift)+oldRise-rise,from.z+markerReach(lift)-markerReach(oldLift))
    const distance=gap(start,palm),corner=uv===waypoint&&a.index>0
    const travel=Math.min(handDt*rate,dt*(upright?1.10-.4*high:1.38-.68*high),corner?dt*Math.sqrt(18*distance):Infinity)
    p.hand=mix(start,palm,travel/Math.max(.001,distance))
    p.yaw=0;p.crouch+=clamp(clamp(1.05-mark.y,0,.66)-p.crouch,-dt*2,dt*2)
    p.pitch=Math.atan2(mark.y-(1.6-p.crouch),.86)
    offer()
    return
  }
  const centre=mark.x-boardOffset(s,n,mark.y)
  const targetX=Math.abs(centre-p.x)<(writing?.025:.095)?p.x:centre,shift=clamp(targetX-p.x,-walkDt*1.25,walkDt*1.25)
  if(Math.abs(shift)>.001){const moved=shift2(shift);if(!moved)return moved===null?undefined:fail(p.touch)}
  // High marks use a closer standing stance, leaving room in front of the tray.
  const stance=a.atTray??(writing?-3.455:-3.39-clamp((1.80-height)*.55,0,.065))
  const step=clamp(stance-p.z,-walkDt,walkDt)
  if(Math.abs(step)>.0001&&!move(s,n,0,step))return fail(p.touch)
  p.yaw=0
  const walking=Math.abs(targetX-p.x)>.04||Math.abs(p.z-stance)>.01
  // Finish a long sidestep upright. Lower into the target stance over the
  // last part of the approach so the pen does not pass through the shoulder.
  const settling=1-ease(clamp((Math.abs(targetX-p.x)-.04)/.30,0,1))
  p.crouch+=clamp(clamp(1.05-mark.y,0,.66)*settling-p.crouch,-dt*2,dt*2)
  p.pitch+=clamp(Math.atan2(mark.y-(1.6-p.crouch),.86)-p.pitch,-dt*3,dt*3)
  const dest=walking?local(p,.24,writing?1.36:1.15,.4):palm
  if(writing)a.reachTime=walking?0:Math.min(.19,(a.reachTime||0)+dt)
  // Brake before the tip touches the board. The first stroke may run
  // in the opposite direction to the approach.
  const distance=gap(from,dest)
  const speed=writing?Math.min(a.t*12,walking?1.7:1.55*ease(a.reachTime/.19),Math.sqrt(16*distance)):1.7
  p.hand=mix(from,dest,Math.min(handDt*speed,dt*1.7)/Math.max(.001,distance))
  if(walking){a.contactWait=0;delete a.inkWorldTarget;return}
  p.walk=0
  offer()
}
const inkPieces=(a,b)=>Math.max(1,Math.ceil(Math.hypot(4*(b[0]-a[0]),2*(b[1]-a[1]))/.0495))
function sampleInk(s,n,p,a,dt){
  const mark=a.inkTarget
  const stand=a.board&&a.board!=='wall'&&boardSpots.find(b=>b.id===a.board)
  const actual=stand?{...p.hand,...toBoard(stand,p.hand.x,p.hand.z)}:p.hand
  if(a.strokes){
    const page=sheet(s,a)
    return sampleDrawing(s,n,p,a,page,actual,dt,(ok,why)=>finish(s,n,ok,why),line=>{
      if(!mayWipeDrawing(s,n)&&coversOwnerInk(page.lines,line)){finish(s,n,false,protectedDrawingReason);return false}
      beginDrawingInk(s,n,a,page)
    })
  }
  delete a.inkTarget
  const tip=a.tipLift||a.toolRise?pos(actual.x,actual.y+markerHeight(a.tipLift)+(a.toolRise||0),actual.z-markerReach(a.tipLift)+.15):actual
  const tolerance=a.op==='wipe'?.004:.00065
  const miss=gap(tip,mark),reached=miss<tolerance
  const end=(ok,why)=>{
    const origin=p.hand,bend=p.crouch
    finish(s,n,ok,why)
    p.lower={origin,bend,at:s.time,writing:a.op==='draw',board:true,turned:!!stand,tipLift:a.tipLift,gripShort:a.gripShort};p.hand=origin
  }
  const gapCm=100*miss
  a.contactWait=reached||!(p.motor?.right?.reachGap>.002)?0:(a.contactWait||0)+dt
  if(a.contactWait>=.9)return end(false,'Tool is '+gapCm.toFixed(1)+' cm short of this board point.')
  if(a.prev&&!reached&&Math.abs(tip.z-mark.z)>=tolerance){
    a.lostContact=true
    a.retryInkAt??=s.time
    const knot=mark!==a.inkLead?gap(tip,a.inkLead):miss
    if(s.time-a.retryInkAt>=3)return end(false,'Tool is '+(knot*100).toFixed(1)+' cm short of the next board point.')
  }
  if(!reached)return
  a.inkEffect=stand?{...tip,...toWorld(stand,tip.x,tip.z-.15)}:pos(tip.x,tip.y,tip.z-.15)
  if(a.lostContact){a.lostContact=false;return}
  delete a.retryInkAt
  const page=sheet(s,a),[u,v]=a.inkUV
  if(a.op!=='wipe'){
    if(drawingSize(s,a,page)>=a.capacity)return end(false,'Board stroke storage full')
  }
  if((!a.prev||Math.hypot(4*(a.prev[0]-u),2*(a.prev[1]-v))>.00001)&&!paintStroke(s,n,a,u,v))return end(false,protectedDrawingReason)
  if(!a.inkWaypoint){a.inkPiece=(a.inkPiece||0)+1;return}
  a.inkPiece=0
  delete a.inkLegStart
  a.index=(a.index||0)+1
  a.limit=Math.max(a.limit||0,a.t+24)
  if(a.index!==a.points.length)return
  const {op}=a
  if(op==='wipe'){clearDrawing(page);s.heavy++}
  end(true,op==='wipe'?'Board wiped by contact, 0 marks remain':'Board contact recorded, '+a.index+' points')
  noise(s,n,p,op+' on board',4)
}
const bounce=(id,item)=>materialBounce(item?.material)??(id==='ball'?.64:id==='football'?.58:id==='cube'?.09:.17)
function surfaceContact([id,b,w,h,d],box,px,pz){
  const x=b.x-box.x,z=b.z-box.z,rx=box.rx+w,rz=box.rz+d
  if(b.y-h>=box.top-1e-6)return onFootprint(box,b.x,b.z)?box.top:0
  const u=b.x-px,v=b.z-pz
  if(Math.abs(u)+Math.abs(v)>.045){
    // Intersect long moves with the fixture's expanded footprint.
    const ax=px-box.x,az=pz-box.z
    const tx=u?(-Math.sign(u)*rx-ax)/u:Math.abs(ax)<=rx?-Infinity:Infinity
    const tz=v?(-Math.sign(v)*rz-az)/v:Math.abs(az)<=rz?-Infinity:Infinity
    const enter=Math.max(tx,tz),exit=Math.min(u?(Math.sign(u)*rx-ax)/u:Infinity,v?(Math.sign(v)*rz-az)/v:Infinity)
    if(enter>=0&&enter<=1&&enter<=exit){
      b.x=px+u*Math.max(0,enter-1e-6);b.z=pz+v*Math.max(0,enter-1e-6)
      const axis=tx>tz?'vx':'vz';b[axis]*=-bounce(id,b)
      return 0
    }
  }
  const dx=rx-Math.abs(x),dz=rz-Math.abs(z)
  if(dx<=0||dz<=0)return 0
  const k=dx<dz?'x':'z',speed='v'+k,sign=Math.sign(k==='x'?x:z)||1
  b[k]+=sign*Math.min(dx,dz)
  if(b[speed]*sign<0)b[speed]*=-bounce(id,b)
  return 0
}
function bounds([id,b,w,,d],px,pz,wide,locked){
  const r=Math.hypot(b.x,b.z),radius=7.01-w
  if(wide&&(pz>9.1&&b.z>7||Math.hypot(px,pz)>land.shell-.1&&!(Math.abs(px)<1.8&&pz>0&&pz<9.2))){
    // Outside. The Egg is round and hard, and the land ends in a hedge.
    const nx=b.x/r,nz=b.z/r,wall=land.shell+w,door=!locked&&Math.abs(b.x)<1.5&&b.z>0
    if(r<wall&&!door){const v=b.vx*nx+b.vz*nz;b.x=nx*wall;b.z=nz*wall;if(v<0){b.vx-=v*(1+bounce(id,b))*nx;b.vz-=v*(1+bounce(id,b))*nz}}
    if(r>land.edge-.5){const v=b.vx*nx+b.vz*nz;b.x=nx*(land.edge-.5);b.z=nz*(land.edge-.5);if(v>0){b.vx-=v*1.4*nx;b.vz-=v*1.4*nz}}
    return
  }
  if(r<=radius)return
  if(b.z>0&&Math.abs(b.x)<1.8){
    // Keep the doorway open. Outside, the path ends at the walking limit.
    const edge=1.78-w,end=9.1-d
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
function backboard([,b,w],px,pz){
  if(b.y<hoop.y-.12||b.y>hoop.y+.95)return
  const now=b.x*ox+b.z*oz+w,was=px*ox+pz*oz+w,side=b.x*-oz+b.z*ox
  if(now<=face||was>face+.02||Math.abs(side)>.62)return
  const speed=b.vx*ox+b.vz*oz
  b.x-=(now-face)*ox;b.z-=(now-face)*oz
  if(speed>0){b.vx-=speed*1.5*ox;b.vz-=speed*1.5*oz}
}
// Goals, trees and blocks outside stop a ball.
function outdoorContact(s,[id,b,w,half,d],px,pz,terrain){
  if(terrain&&(b.x!==px||b.z!==pz)){
    // A fast prop can cross a whole wall between end samples. Trace its footprint.
    const dx=b.x-px,dz=b.z-pz,length=Math.hypot(dx,dz)
    const steps=Math.min(160,Math.max(1,Math.ceil(length/.032)))
    const blocked=(x,z)=>noRoomFor(s,x,b.y,z,w,d,half,formsNear(s,x,z).length>0)
    for(let i=1;i<=steps;i++){
      const x=px+dx*i/steps,z=pz+dz*i/steps
      if(!blocked(x,z))continue
      const ax=px+dx*(i-1)/steps,az=pz+dz*(i-1)/steps,e=bounce(id,b)
      if(!blocked(ax,z)){b.x=ax;b.z=z;b.vx*=-e}
      else if(!blocked(x,az)){b.x=x;b.z=az;b.vz*=-e}
      else{b.x=ax;b.z=az;b.vx*=-e;b.vz*=-e}
      break
    }
  }
  for(const i of nearbyTrees(b.x,b.z)){
    const t=trees[i],dx=b.x-t.x,dz=b.z-t.z
    if(Math.abs(dx)>.4||Math.abs(dz)>.4||b.y>2.4||treeHidden(s,i))continue
    const d=Math.hypot(dx,dz)||.01,r=.16+w
    if(d<r){const nx=dx/d,nz=dz/d,v=b.vx*nx+b.vz*nz;b.x=t.x+nx*r;b.z=t.z+nz*r;if(v<0){b.vx-=1.5*v*nx;b.vz-=1.5*v*nz}}
  }
}
function noRoomFor(s,x,y,z,w,d,h,inForms){
  const sample=v=>solidAt(s,x+w,v,z)||solidAt(s,x-w,v,z)||solidAt(s,x,v,z+d)||solidAt(s,x,v,z-d)||solidAt(s,x,v,z)
  // A round prop can touch a sloping surface below its middle while rolling across it.
  return sample(y)||sample(y+h-.004)||!inForms&&sample(Math.max(.001,y-h+.004))
}
function bodyContact(s,[id,b,w,half],events){
  if(Math.hypot(b.vx,b.vz,b.vy)<.1)return
  for(const name in s.people){
    const p=s.people[name]
    // A shot leaves through the shooter's own hands.
    if(p.away||p.action?.op==='shoot')continue
    if(b.y-half>p.y+1.76-p.crouch||b.y+half<p.y)continue
    if(p.action?.op==='kick'||p.action?.op==='dribble')continue
    const r=.216+w,d=dist(p,b)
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
function propContact(s,row,other,grounded){
  const [i,a,aw,ah,ad]=row,[j,b,bw,bh,bd]=other
  const dx=aw+bw-Math.abs(a.x-b.x)
  if(dx<=1e-7)return
  const dz=ad+bd-Math.abs(a.z-b.z)
  if(dz<=1e-7)return
  const dy=ah+bh-Math.abs(a.y-b.y)
  if(dy<=1e-7)return
  const axis=dy<dx&&dy<dz?'y':dx<dz?'x':'z',v='v'+axis
  const sign=Math.sign(a[axis]-b[axis])||1
  const mi=itemMass(s,i),mj=itemMass(s,j),ratio=mj/(mi+mj)
  const correction=Math.min(dx,dy,dz)*sign,lower=sign>0?other:row,upper=sign>0?a:b
  let placement=ratio,share=ratio
  if(axis==='y'){
    // A falling stack cannot push its lowest member through a fixed floor.
    const free=Math.max(0,lower[1].y-lower[7])/dy
    placement=sign>0?Math.max(placement,1-free):Math.min(placement,free)
    if(grounded.has(lower[1]))share=sign>0?1:0
  }else{
    // A fixture can take the reaction when the other prop has room to separate.
    const blocked=(body,w,h,d,shift)=>{
      const x=body.x+(axis==='x'?shift:0),z=body.z+(axis==='z'?shift:0)
      return fixtureVolumeHit(s,x,body.y,z,w,h,d)||blockVolumeHit(s,x,body.y,z,w,h,d)
    }
    if(blocked(a,aw,ah,ad,placement*correction)){
      if(blocked(b,bw,bh,bd,-correction))return
      placement=share=0
    }else if(blocked(b,bw,bh,bd,-(1-placement)*correction)){
      if(blocked(a,aw,ah,ad,correction))return
      placement=share=1
    }
  }
  a[axis]+=placement*correction;b[axis]-=(1-placement)*correction
  const speed=sign*(b[v]-a[v])
  if(speed>0){
    const impulse=sign*speed*(1+(speed>.55?Math.sqrt(bounce(i,a)*bounce(j,b)):0))
    a[v]+=share*impulse;b[v]-=(1-share)*impulse
    if(speed>.8)noise(s,null,a,i+' hit '+j,5)
  }
  if(axis==='y'&&lower[1].y<=lower[7]+1e-7&&lower[1].vy<=0){
    lower[1].vy=0;grounded.add(lower[1])
    if(upper.vy<=0){upper.vy=0;grounded.add(upper)}
  }
}
function placeOnFloor(s,id,b,floor,oldY,oldV,dt,e){
  const speed=oldY>=floor?Math.sqrt(oldV*oldV+2*gravity*(oldY-floor)):Math.max(0,-b.vy)
  if(speed>1)noise(s,null,b,id+' impact',6)
  const rest=oldY>=floor?Math.max(0,dt-(oldV+speed)/gravity):dt
  const rebound=speed>1?speed*e:0
  b.y=floor+Math.max(0,rebound*rest-.5*gravity*rest*rest)
  b.vy=rest<2*rebound/gravity?rebound-gravity*rest:0
  return rest
}
function friction(b,dt,drag){
  const amount=Math.exp(-dt*drag)
  b.vx*=amount;b.vz*=amount
  if(Math.hypot(b.vx,b.vz)<.006)b.vx=b.vz=0
}
function supportOffset(x,z,patches){
  const points=[]
  for(const [x0,x1,z0,z1] of patches){
    if(x>=x0&&x<=x1&&z>=z0&&z<=z1)return [0,0]
    points.push([x0,z0],[x0,z1],[x1,z0],[x1,z1])
  }
  points.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
  const hull=[]
  function append(p,start){
    while(hull.length>=start+2&&cross(hull.at(-2),hull.at(-1),p)<=0)hull.pop()
    hull.push(p)
  }
  for(const p of points)append(p,0)
  const lower=hull.length-1
  for(let i=points.length-2;i>=0;i--)append(points[i],lower)
  const at=[x,z]
  let outside=false,dx=0,dz=0,nearest=Infinity
  for(let i=1;i<hull.length;i++){
    const a=hull[i-1],b=hull[i],u=b[0]-a[0],v=b[1]-a[1]
    if(cross(a,b,at)<-1e-9)outside=true
    const f=clamp(((x-a[0])*u+(z-a[1])*v)/(u*u+v*v),0,1)
    const px=x-a[0]-f*u,pz=z-a[1]-f*v,d=px*px+pz*pz
    if(d<nearest){nearest=d;dx=px;dz=pz}
  }
  return outside?[dx,dz]:[0,0]
}
function stackContact(s,row,others,count,grounded,dt){
  const [id,b,w,h,d,oldY,oldV]=row
  let floor=-Infinity,x0,x1,z0,z1,patches,e=0,supportId
  if(!grounded.has(b))for(let j=0;j<count;j++){
    const [key,a,aw,ah,ad]=others[j]
    if(!grounded.has(a)||Math.abs(b.x-a.x)>=w+aw||Math.abs(b.z-a.z)>=d+ad)continue
    const y=a.y+ah+h
    if(y<floor-.001||oldY<y-.003||b.y>y+1e-8||b.vy>0)continue
    const l=Math.max(b.x-w,a.x-aw),r=Math.min(b.x+w,a.x+aw),f=Math.max(b.z-d,a.z-ad),back=Math.min(b.z+d,a.z+ad)
    if(y>floor+.001){floor=y;x0=l;x1=r;z0=f;z1=back;patches=null;e=0;supportId=key}
    else (patches??=[[x0,x1,z0,z1]]).push([l,r,f,back])
    e=Math.max(e,Math.sqrt(bounce(key,a)*bounce(id,b)))
  }
  if(Number.isFinite(floor)){
    const rest=placeOnFloor(s,id,b,floor,oldY,oldV,dt,e)
    if(!b.vy){
      row[7]=floor
      grounded.add(b)
      const [dx,dz]=patches?supportOffset(b.x,b.z,patches):[b.x-clamp(b.x,x0,x1),b.z-clamp(b.z,z0,z1)]
      // A contact outside the centre of mass cannot keep a stack at rest.
      if(dx||dz){b.vx+=gravity*dx*dt/h;b.vz+=gravity*dz*dt/h}
      else{row[8]=supportId;friction(b,rest,4.5)}
    }
  }
  for(let j=0;j<count;j++)propContact(s,row,others[j],grounded)
}
// The board in the garden has a tray as well.
const outerTray=(b,half)=>{for(const t of boardSpots)if(t.id!=='wall'&&Math.abs(b.x-t.x)<2.4&&Math.abs(b.z-t.z)<2.4){const q=toBoard(t,b.x,b.z);if(Math.abs(q.x)<2&&Math.abs(q.z+3.97)<.24&&b.y-half>=surfaces.tray.top-.02)return surfaces.tray.top}return 0}
// While something is being built, loose props bounce off the rug instead of vanishing inside it.
const rug={x:plot.x,z:plot.z,rx:plot.half,rz:plot.half,top:3}
// Scratch never enters a snapshot. Rows are keyed by the item object so
// deleting a prop cannot leave an ever-growing table of retired IDs.
const propWork=new WeakMap(),byHeight=(a,b)=>a[1].y-b[1].y
function physics(s,dt,events){
  let work=propWork.get(s)
  if(!work){
    work={held:new Set(),grounded:new Set(),bins:new Map(),pool:[],rows:new WeakMap(),loose:[],close:[]}
    propWork.set(s,work)
  }
  const {held,grounded,bins,pool,rows,loose,close}=work
  held.clear()
  for(const n in s.people){
    const p=s.people[n]
    for(const slot of slots)if(p[slot])held.add(p[slot])
  }
  if(s.wildlife?.list)for(const a of s.wildlife.list)if(a.carrying)held.add(a.carrying)
  loose.length=0
  const movedDesk=deskChange(s)
  for(const id in s.items){
    const b=s.items[id]
    if(s.fasteners&&Object.hasOwn(s.fasteners,id))continue
    if(b.hidden||b.fixed>s.time||held.has(id)||id[0]==='t'&&owns(s,id))continue
    let row=rows.get(b)
    if(!row||row[0]!==id){row=[id,b,0,0,0,0,0,0];rows.set(b,row)}
    // A broken number would stay for good. The thing goes back to its last good place, or home.
    if(Number.isFinite(b.x+b.y+b.z+(b.vx??0)+(b.vy??0)+(b.vz??0))){const at=row[9]??=pos(0,0,0);at.x=b.x;at.y=b.y;at.z=b.z}
    else{Object.assign(b,row[9]||pos(...(homes[id]||[0,1,0])),{vx:0,vy:0,vz:0});delete b.edgeTilt}
    followFurniture(id,b,movedDesk)
    loose.push(row)
  }
  const terrain=!s.practiceRoom&&(s.forms?.length||s.world.length||gridIndex(s).map.size)
  const fixtures=furnitureSolids(s),stool=s.practiceRoom?null:stoolSolid(s)
  let steps=1,cell=.55
  for(const row of loose){
    const [id,b]=row
    row[2]=itemWidth(id,b)??.12
    row[3]=b.edgeTilt?tiltedHalf(s,id,b,dt):itemHeight(id,b)??.12
    row[4]=itemDepth(id,b)??.12
    cell=Math.max(cell,2*row[2],2*row[4])
    b.vx??=0;b.vz??=0;b.vy??=0
    steps=Math.max(steps,Math.min(6,Math.ceil(Math.hypot(b.vx,b.vz,b.vy)*dt/.045)))
  }
  dt/=steps
  const buckets=loose.length>24?bins:null
  for(let k=0;k<steps;k++){
    loose.sort(byHeight)
    let used=0
    grounded.clear();bins.clear()
    for(let i=0;i<loose.length;i++){
      const row=loose[i],[id,b,,half]=row
      const px=b.x,pz=b.z
      // A power switch lowers a carried load through the ordinary support solver.
      const lowering=settingDown.has(b)
      if(lowering)b.vy=Math.max(-.55,b.vy)
      row[5]=b.y;row[6]=b.vy
      b.x+=b.vx*dt;b.z+=b.vz*dt
      bounds(row,px,pz,s.open&&!s.practiceRoom&&(!s.locked||Math.hypot(px,pz)>land.shell-.1),s.locked)
      if(!s.practiceRoom&&Math.abs(pz-doorSolid.z)<1){
        if(s.locked)surfaceContact(row,doorSolid,px,pz)
        for(const post of doorPosts)surfaceContact(row,post,px,pz)
      }
      const wild=!s.practiceRoom&&!inside(b)
      if(wild)outdoorContact(s,row,px,pz,terrain)
      let floor=0,supportId='floor'
      if(wild){
        const tray=outerTray(b,half),ground=terrain?propFloor(s,b.x,b.z,b.y-half,.003+Math.min(.035,Math.hypot(b.x-px,b.z-pz))):0
        floor=Math.max(tray,ground);supportId=tray>ground?'garden board tray':ground?'raised ground':'floor'
      }else if(!s.practiceRoom){
        const x=b.x,z=b.z
        for(const [key,box] of fixtures){
          const top=surfaceContact(row,box,px,pz)
          if(top>floor){floor=top;supportId=key}
        }
        const top=stool&&surfaceContact(row,stool,px,pz)
        if(top>floor){floor=top;supportId='piano stool'}
        if(s.plot)surfaceContact(row,rug,px,pz)
        backboard(row,px,pz)
        // A side correction can remove the footprint of a surface seen earlier.
        if(b.x!==x||b.z!==z){
          floor=0;supportId='floor'
          for(const [key,box] of fixtures)if(box.top>floor&&b.y-half>=box.top-1e-6&&onFootprint(box,b.x,b.z)){
            floor=box.top;supportId=key
          }
          if(stool&&stool.top>floor&&b.y-half>=stool.top-1e-6&&onFootprint(stool,b.x,b.z)){floor=stool.top;supportId='piano stool'}
        }
      }
      floor+=half
      row[7]=floor;row[8]=null
      b.y+=b.vy*dt-.5*gravity*dt*dt;b.vy-=gravity*dt
      const lean=wild&&s.forms?.length&&b.y<floor+.008&&slope(s,b.x,b.z,floor-half)
      const roundProp=lean&&['ball','football','orange','apple'].includes(kindOf(id))
      let ridingSlope=false
      if(lean&&roundProp&&Math.hypot(...lean)>.01){
        const oldFloor=propFloor(s,px,pz,row[5]-half,.002)+half,tangent=lean[0]*b.vx+lean[1]*b.vz
        ridingSlope=Math.abs(row[5]-oldFloor)<.002&&Math.abs(floor-oldFloor-tangent*dt)<.009&&row[6]<=tangent+.12
      }
      if(b.y<=floor||ridingSlope){
        const surface=wild&&surfaceBelow(s,b.x,floor-half,b.z)
        const contact=ridingSlope?dt:placeOnFloor(s,id,b,floor,row[5],row[6],dt,lowering?0:surface?.bouncy??(surface?.soft?.1:bounce(id,b)))
        if(lowering)settingDown.delete(b)
        if(ridingSlope||!b.vy){
          grounded.add(b);row[8]=supportId
          friction(b,contact,surface?.slick?.08:surface?.soft?8:id==='football'?.95:id==='ball'?1.65:id==='cube'?4.5:3)
          if(lean&&(roundProp||Math.hypot(...lean)>.7)){
            const scale=gravity*(roundProp?5/7:1)/(1+lean[0]**2+lean[1]**2)*contact
            b.vx-=lean[0]*scale;b.vz-=lean[1]*scale
            if(roundProp){b.y=floor;b.vy=lean[0]*b.vx+lean[1]*b.vz}
          }
        }
      }
      bodyContact(s,row,events)
      if(!buckets)stackContact(s,row,loose,i,grounded,dt)
      else{
        // Props fit inside one square. Only neighbouring squares can touch.
        const x=Math.floor(b.x/cell),z=Math.floor(b.z/cell),key=x+z*1024
        close.length=0
        for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){
          const bin=buckets.get(key+u+v*1024)
          if(bin)for(const other of bin)close.push(other)
        }
        stackContact(s,row,close,close.length,grounded,dt)
        const bin=buckets.get(key)
        if(bin)bin.push(row)
        else{
          const next=pool[used]??=[]
          next.length=0;next.push(row)
          buckets.set(key,next);used++
        }
      }
    }
  }
  if(pool.length){
    for(const row of pool)row.length=0
    if(pool.length>loose.length)pool.length=loose.length
    close.length=0
  }
  for(const dot of s.paint)if(dot.item){const t=s.items[dot.item];if(t)Object.assign(dot,pos(t.x,t.y+itemHeight(dot.item,t)+.01,t.z))}
}
// Everything an activity may use. It cannot bypass collision or invent a grip.
const kit={rest,mix,local,steer,move,blocked,standingObstacle,propInWay,driveProp,owner,ungrip,noise,surface:surfaceForItem,attach,sheet,standAt,arms,posedArm,limits:jointLimits,workDelta,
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
      if(borne(p))p.vy=0
      else if(p.flying){p.vy=0;p.air=true}
      else if(p.ride)p.air=false
      else if(p.action?.op==='climb'&&onLadder(s,p)){p.vy=0;p.air=false}
      else if(p.y>0||p.vy){
        const bench=!s.practiceRoom&&p.y>=.5&&Math.abs(p.x+3)<1.2&&Math.abs(p.z+1.5)<.63
        const cubeTop=s.items.cube&&!owner(s,'cube')?s.items.cube.y+h.cube:Infinity
        const cube=p.y>=cubeTop&&dist(p,s.items.cube)<.51
        const t=surfaces.table,onTable=!s.practiceRoom&&t&&p.y>=t.top&&Math.abs(p.x-t.x)<t.rx+.26&&Math.abs(p.z-t.z)<t.rz+.26
        let ground=wild?floorAt(s,p.x,p.z,p.y-.3):cube?cubeTop:bench?.5:onTable?t.top:0
        if(!s.practiceRoom&&inside(p)){
          for(const [,box] of furnitureSolids(s))if(p.y>=box.top-1e-7&&box.top>ground&&onFootprint(box,p.x,p.z))ground=box.top
          if(Math.abs(p.x+4.76)<1&&Math.abs(p.z-.9)<1){
            const stool=stoolSolid(s)
            if(p.y>=stool.top-1e-7&&stool.top>ground&&onFootprint(stool,p.x,p.z))ground=stool.top
          }
        }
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
        const next=p.queue[0],ready=board&&next?.op==='draw'&&!next.strokes&&next.target==='board'
        const nextX=ready&&next.points?.[0]?(next.points[0][0]-.5)*4:null
        const transfer=nextX!==null&&Math.abs(nextX-p.lower.origin.x)>.72
        const t=clamp((s.time-p.lower.at)/(transfer?.67:board?.52:p.lower.placing?.64:.36),0,1)
        if(p.lower.bend!=null){
          const u=p.lower.building||p.lower.placing?ease5(t):t
          p.crouch=p.lower.bend*(1-u)+(p.lower.returnBend||0)*u
        }
        rest(p)
        // During a chosen series keep the marker up between lines.
        const withdraw=transfer?.105:Math.min(.4,p.z+4.23-markerReach(p.lower.tipLift))
        const goal=ready?local(p,.24,transfer?1.19:1.36,withdraw):p.hand
        p.hand=mix(p.lower.origin,goal,transfer?ease(clamp((t-.12)/.88,0,1)):ease(t))
        if(transfer){
          // Lead with the downward motion and arc past the shoulder
          // before retracting the tool for a long sidestep.
          p.hand.y=p.lower.origin.y+(goal.y-p.lower.origin.y)*ease(clamp(t/.71,0,1))
          p.hand=offset(p.hand,p.yaw,-.045*Math.sin(Math.PI*t)**2,0,0)
        }
        if(p.lower.follow)p.hand=offset(p.hand,p.yaw,-.10*Math.sin(pi*t),-.07*Math.sin(pi*t),.10*Math.sin(pi*t))
        if(t===1)delete p.lower
      }
      if(p.setDown)stepSetDown(s,p,dt)
      else if(!borne(p)&&!p.lower&&p.fall?.phase!=='falling'){
        const bend=p.crouch,hand=p.hand
        act(s,n,p,dt)
        // A completed build can release a deep bend in one tick. Stand
        // through both planted legs before starting the next queued job.
        if((!p.action||p.action.op==='forms')&&!p.lower&&!p.ground&&!p.ride&&!p.seated&&bend-p.crouch>.1){
          p.lower={origin:{...hand},bend,returnBend:p.crouch,at:s.time,building:true}
          p.crouch=bend;rest(p)
        }
      }
      if(carryActive(p))advanceCarrier(s,n,p,dt,kit,(ok,why)=>finish(s,n,ok,why))
      if(p.armsHeld){const changed=stepArms(s,n,p,dt);if(changed.length){arms(p,changed);landArms(p,changed)}}
      if(constrainJoints(p))arms(p)
      moves.resolveGoals(p)
      stanceInConversation(s,n,p,dt)
      playHands(s,n,dt)
      stepFeet(s,n,dt,balance(s,n,dt))
      if(p.action?.state?.hands)moves.resolveGoals(p)
      if(s.arena?.match?.fighters)sportPose(s,n,p,dt,kit)
      const hands=consoleHands(p)||residentHands(p),pinch=hands?null:clothGoal(s,n,p)
      if(hands||pinch){
        const goals=p.goals
        p.goals={...goals,...(hands||{right:pinch})}
        try{solveHands(s,n,dt)}finally{if(goals)p.goals=goals;else delete p.goals}
      }else solveHands(s,n,dt)
      if(p.action?.inkTarget)sampleInk(s,n,p,p.action,dt)
      if(s.arena?.match?.fighters)padContact(s,n)
      for(const side of sides)if(m[side].blocked)events.push({name:n,part:side+' '+m[side].part,other:m[side].blocked})
    }
    resolvePairs(s,dt)
    for(const n in s.people)if(s.people[n].action?.press)solvePress(s,n,s.people[n],dt,kit,events)
    stage?.resolve(dt)
    stepCarry(s,dt)
    for(const [n,p] of Object.entries(s.people)){
      const a=p.action
      if(a?.kind==='handshake'&&a.joined!=null&&!a.gripComplete){
        const q=reciprocal(s,n,a),obstruction=handshakeObstruction(s,p,q)
        if(obstruction)a.handshakeFailure=obstruction
        if(obstruction||!handshakeAligned(p,q))finish(s,n,false,obstruction||'Lost alignment with '+a.to+' during the handshake')
      }
    }
    for(const p of Object.values(s.people)){
      if(constrainJoints(p,false))arms(p)
      attach(s,p)
    }
    if(s.settings?.powers?.carry===false)setDownHeavyLoads(s)
    physics(s,dt,events)
    followFasteners(s)
    stepCloth(s,dt)
    stepTouch(s,dt,events)
    for(const n in s.people){
      const p=s.people[n],steady=steadied(s,n,p)
      if(steady||p.motor?.steady)p.motor.steady=steady
      observeContact(s,n,p,dt,finish)
      if(p.action?.op===consoleOp)observeConsoleAction(s,n,p,finish)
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
      lifeStep(s,dt,kit);sweepHeat(s);registerLooseHeat(s);advanceThermal(s,dt,placeAir(s));openTick(s,dt,kit)
      if(s.worldSim?.consoleLinks)stepConsoleWorld(s)
      // Vehicles publish the rider's final position in openTick, after the ordinary walking pass.
      for(const n in s.people)if(s.people[n].ride)stepFeet(s,n,0)
    }
    afterTogether(s,act)
    stepAnimals(s,dt)
    stepPowers(s,dt)
    stepPhysiology(s,dt,stage)
    if(!s.sensed||s.time<s.sensed||s.time-s.sensed>.125){sense(s);s.sensed=s.time}
  }
}
