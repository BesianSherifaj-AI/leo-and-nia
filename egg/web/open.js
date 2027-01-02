import {isBenchPiece} from './world/bench.js'
import {handshakeAligned,handshakeAvailable,handshakeObstruction,handshakeRange,hugDuration,shoulderDuration} from './motion/partner.js'
import {recordHearing} from './mind-details.js'
import {pianoReady} from './fingering.js'
import {buildingPose,faceBlock} from './motion/construction.js'
import {stirStation,stirPot,stir} from './motion/stir.js'
import {arenaSpace} from './arenaSite.js'
import {arenaTick} from './arena.js'
import {runPace,turnPace,walkPaceNow} from './gait.js'
import {minDuration} from './limits.js'
import {materialCommand} from './substances.js'
import {pivot,stance,knob} from './eyepiece.js'
import {vehicleTick,legacySpeed} from './vehicle.js'
import {driveFields,board,navigate,fitting} from './vehicleactions.js'
import {typeHands} from './deskpose.js'
import {seatedKeyLead,seatedTyping,seatedTypingSource,typingLength} from './deskkeys.js'
import {chairUser,deskLabel,deskPC,deskSolid,deskSpot,eggDesk,pcForStation,seatPC,stationForPC} from './deskstations.js'
import {jumpStart,jumpResult} from './movementReport.js'
import {printerStep,onBed,collectPrint,operatePrinter} from './printer.js'
import {assembleIndicator} from './indicatorKit.js'
import * as bench from './workshop.js'
import {handled} from './circuits.js'
import {heldJoints,jointGroup,settleArms} from './heldarms.js'
import {msg} from './lang.js'
// What a body can do anywhere on the land. Every step is a real movement with a measured
// result: go, follow, circle, point, move single joints, take a hand, kick, place and dig
// blocks, press, build a gadget, shoot foam balls, ride and drive.
import {land,worldLandmarks,landmarks,pitch,stations,roomStations,roomSolids,boardSpots,campfire,inside,lots,solids,homes,liesOn,lyingOn,reachFrom,onArena} from './places.js'
import {legs,plan,straight,zone,home,tripDistance,walkPace} from './nav.js'
import {readBlock,placeByHand,buildResult,handTime} from './buildturn.js'
import {B,REACH,cell,put,place,dig,press,closedDoor,middle,floorAt,noRoom,solidAt,kinds,key,sound,onLadder,touch} from './grid.js'
import {powerStep,dart,firework} from './power.js'
import {checkThing,thingSize,isMachine} from './things.js'
import {covers,addForm,checkForm,dropForm,distanceTo,frameOf} from './forms.js'
import {formTools,putIn,takeOut,storeAt,contents,spill,printStep} from './store.js'
import {program} from './chips.js'
import {cook,tasteText,feelIt,foods,sightLine} from './senses.js'
import {heatDish} from './world/thermal-things.js'
import {heatPot} from './world/chem-live.js'
import {dishHeat,heatPhrase} from './world/heat-words.js'
import {spend,drain,refusal,restoreFocus} from './powers.js'
import {marksOn} from './board.js'
import {machineFacts} from './machineFacts.js'
import {telescope,refreshSky,follow,inSky} from './clock.js'

const PI=Math.PI,rad=PI/180,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),round=v=>Math.round(v*100)/100
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),angle=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z),ease=x=>x*x*(3-2*x)
import {phoneStep} from './phone.js'
import {tickPhones} from './messages.js'
import {placeCommand} from './plans.js'
import {soundMade,useMadeLibrary} from './imports.js'
import {isLocked} from './locks.js'
import {doorways,wayIn} from './siteSurvey.js'
import {mirrorAction,mirrorStep} from './hair-mirror.js'
import {animalCommand,animalSpot,findAnimal} from './animals.js'
import {fountainProblem} from './fountain.js'
import {record} from './activities.js'
export const openOps=['hair','arena','phone','garage','road','editor','material','control','animal','go','follow','circle','point','body','greet','kick','dribble','guard','toss','blocks','collect','operate','press','assemble','make','fire','drink','ride','drive','off','lean','climb','sitdown','getup','face','handover','forms','unform','label','store','fetch','examine','cook','type','scope']
// Which hand of this greeting is full. An open shoulder touch takes either hand, so only two full ones count.
function fullHand(n,p,a){
  const sides=a.kind==='hug'?['right','left']:[a.kind==='shoulder touch'&&a.hand==='left'?'left':'right']
  const side=sides.find(side=>side==='right'?p.held:p.heldLeft||p.brace)
  return side?n+'’s '+side+' hand is holding the '+(side==='right'?p.held:p.heldLeft||p.held):''
}
function notReturned(a,q){
  const open=a.kind==='shoulder touch'&&(!q.held||!q.heldLeft&&!q.brace)
  const full=!open&&fullHand(a.to,q,{kind:a.kind})
  return a.to+' did not return the '+a.kind+(full?'. '+full:'')
}
export const greetings=['handshake','high five','fist bump','hug','hold hands','shoulder touch']
// Work that happens inside the Egg. The way there is walked first.
const roomOps=new Set(['station','hang','blueprint','lay','ship','perform','plant','water','harvest','shoot','mark','lights','stargaze','nap','sit','wipe','push','search','cook','type','scope'])
export const indoor=a=>a.board&&a.board!=='wall'?false:roomOps.has(a.op)||['draw','erase'].includes(a.op)||a.op==='approach'&&!(/^(leo|nia|you|t\d+|football)$/i.test(a.target)||/^[A-Z]/.test(a.target))
const text=(v,n)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n)
const num=(v,a,b,d)=>Number.isFinite(Number(v))&&v!==null&&v!==''?clamp(Number(v),a,b):d
const point=v=>v&&typeof v==='object'&&Number.isFinite(v.x)&&Number.isFinite(v.z)?{x:clamp(v.x,-land.edge,land.edge),z:clamp(v.z,-land.edge,land.edge),...(Number.isFinite(v.yaw)?{yaw:v.yaw}:{})}:null
export function openStep(s,a){
  if(a.op==='hair')return mirrorAction(a)
  if(a.op==='phone')return {op:'phone',script:String(a.script||'').slice(0,560),target:''}
  const step={op:a.op,target:'',amount:0}
  if(a.op==='arena')step.command=text(a.command,220)
  if(a.op==='editor')step.cmd=a.cmd
  const to=point(a.to)||text(a.to??a.target,40);if(to)step.to=to
  if(a.op==='go'&&a.how!==undefined){if(!['walk','run','fly','teleport'].includes(a.how))throw Error('Go how must be walk, run, fly or teleport.');step.how=a.how;step.run=a.how==='run'}
  if(a.op==='go'&&a.height!==undefined)step.height=num(a.height,.5,25,5)
  if(typeof to==='string'&&s.people[to])step.target=to
  for(const [k,lo,hi] of [['near',0,12],['seconds',0,3600],['times',.1,50],['radius',.6,14],['power',0,100],['lift',0,60],['speed',.4,2.4],['yaw',-10,10]])if(a[k]!==undefined)step[k]=num(a[k],lo,hi,0)
  for(const k of ['run','left','force','reverse','standing'])if(a[k]&&!(a.op==='go'&&a.how))step[k]=true
  if(a.op==='type'&&['leo','nia'].includes(a.pc))step.pc=a.pc
  if(a.op==='greet'&&!greetings.includes(step.kind=a.kind))throw Error('Unknown greeting.')
  // Which hand lies on the shoulder. The other greetings have no choice of hand yet.
  if(step.kind==='shoulder touch'&&a.hand!=null){
    if(!['left','right'].includes(a.hand))throw Error('The hand must be left or right.')
    step.hand=a.hand
  }
  if(step.kind==='hug'&&a.pats)step.pats=Math.round(num(a.pats,0,2,0))
  if(a.op==='body')step.frames=frames(a.frames)
  if(a.op==='body'&&a.hold===true)step.hold=true
  if(a.op==='body'&&a.relax===true)step.relax=true
  // Only the typed orders that need no model set this. The answer form of a mind has no such field.
  if(a.op==='body'&&a.host===true)step.host=true
  if(a.op==='collect'||a.op==='assemble')step.id=a.id
  if(a.op==='operate'){
    const c=a.cmd||{};step.machine=text(a.machine,24);step.cmd={op:text(c.op,16)}
    for(const k of ['name','kind'])if(c[k]!=null)step.cmd[k]=text(c[k],96)
    for(const k of ['count','size','x','z','id'])if(Number.isFinite(c[k]))step.cmd[k]=c[k]
  }
  if(a.op==='blocks'){
    if(!Array.isArray(a.list)||!a.list.length||a.list.length>200)throw Error('Name one to two hundred blocks.')
    step.list=a.list.map(r=>readBlock(s,r,step))
    if(a.turn)step.turn=a.turn
  }
  if(a.op==='forms'){if(!Array.isArray(a.list)||!a.list.length||a.list.length>80)throw Error('Name one to eighty shapes.');step.list=a.list.map(checkForm);if(a.make)step.make=a.make}
  if(a.op==='material')step.recipe=typeof a.recipe==='string'?a.recipe.slice(0,2048):a.recipe
  if(a.op==='examine')step.name=text(a.name,40)
  if(a.op==='cook'){step.put=(Array.isArray(a.put)?a.put:[]).map(k=>text(k,16)).filter(k=>foods[k]).slice(0,6);if(!step.put.length)throw Error('Nothing for the pot.');step.dish=text(a.dish,30);step.seconds=num(a.seconds,5,120,30);step.eat=!!a.eat}
  if(a.op==='scope'){step.az=num(a.az,0,360,0);step.alt=num(a.alt,-10,90,20);step.fov=num(a.fov,.05,40,8);step.name=text(a.name,40)}
  if(a.op==='animal'){step.animal=text(a.animal||a.target,40);step.action=text(a.action,12);step.word=text(a.word,32);step.food=text(a.food,16)}
  if(a.op==='unform')step.ids=(a.ids||[]).slice(0,200).map(String)
  if(a.op==='label'){step.text=String(a.text??'').slice(0,4000);step.name=text(a.name,30)}
  if(['store','fetch'].includes(a.op)){step.what=text(a.what,40);step.count=num(a.count,0,4000,0)}
  if(['press','label','store','fetch'].includes(a.op))step.at=Array.isArray(a.at)&&a.at.length===3&&a.at.every(Number.isInteger)?a.at:null
  if(a.op==='make')step.thing=checkThing(a.thing,s.work?.shelf)
  if(a.op==='control')Object.assign(step,{thing:a.thing,part:a.part,value:a.value})
  if(['ride','off','fire','drink','drive'].includes(a.op)&&a.id)step.id=String(a.id).slice(0,12)
  driveFields(a,step)
  return step
}
const joint=(v,lo,hi)=>num(v,lo,hi,0)
const groups=['right','left','rightHand','leftHand','head','lean','legs']
function frames(list){
  if(!Array.isArray(list)||!list.length||list.length>24)throw Error('A movement has one to 24 poses.')
  return list.map(f=>{
    const joints=Object.fromEntries(Object.entries(f.joints||{}).filter(([k,v])=>/^[a-zA-Z]{4,18}$/.test(k)&&Number.isFinite(v)))
    if(f.keep&&!Object.keys(joints).length&&!f.jump&&!f.turn&&!f.step&&!f.side&&groups.every(k=>f.keep.includes(k)))
      throw Error('That pose names no part of the body. Name both_arms, right_arm, left_arm, head, lean, legs or fingers.')
    const row={time:num(f.time,.1,6,.6),joints,crouch:joint(f.crouch,0,.8),
      turn:joint(f.turn,-360,360),step:joint(f.step,-1.5,1.5),side:joint(f.side,-1.5,1.5),jump:!!f.jump}
    if(f.named)row.named=Object.fromEntries(Object.entries(f.named).filter(([k,v])=>['right','left'].includes(k)&&typeof v==='string').map(([k,v])=>[k,v.slice(0,14)]))
    if(f.keep)row.keep=f.keep.filter(k=>groups.includes(k))
    return row
  })
}
// ---------- Where is it? ----------
const kindOf=id=>String(id).replace(/\d+$/,'')
const spotOf=(id,p,s)=>{const list=roomStations(s)[id];return list?.map(t=>({...t})).sort((a,b)=>dist(p,a)-dist(p,b))}
export const orbitKey=t=>t&&t.kind+':'+(t.id??t.name)
export function whereIs(s,n,ref){
  if(!ref)return null
  if(typeof ref==='object')return {...ref,y:0,near:.12,name:'that spot',kind:'spot'}
  const p=s.people[n],raw=text(ref,40),t=raw.toLowerCase().replace(/^(the|a|an|my|our)\s+/,'').replace(/^(host|me|user|boss)$/,'you')
  for(const [who,q] of Object.entries(s.people))if(who.toLowerCase()===t)return q.away?null:{x:q.x,y:q.y+1.2-q.crouch,z:q.z,near:.95,name:who,kind:'person',who}
  if(t==='here'||t==='self')return {x:p.x,y:p.y,z:p.z,near:.5,name:'here',kind:'spot'}
  const pet=!(s.things||[]).some(g=>g.id===t||g.name.toLowerCase()===t)&&findAnimal(s,n,t);if(pet)return animalSpot(s,n,pet)
  const itemNamed=Object.hasOwn(s.items,t)&&!s.items[t].hidden
  let thing=null,best=0,nearest=Infinity
  for(const g of s.things||[]){
    const name=g.name.toLowerCase()
    let rank
    if(g.id===t)rank=4
    else if(name===t)rank=3
    else if(itemNamed)continue  // A loose item's name cannot be taken by a partial thing name.
    else if(g.benchKind&&name.replace(/ \d+$/,'')===t)rank=2
    else if(t.length>3&&name.includes(t)&&!(t==='screw'&&g.benchKind==='driver'))rank=1
    else continue
    if(rank<best)continue
    const distance=dist(p,placeOf(s,g))
    if(rank>best||distance<nearest){thing=g;best=rank;nearest=distance}
  }
  if(thing){const q=placeOf(s,thing);return {x:q.x,y:q.y+.1,z:q.z,near:thing.big?thing.big*.5+.55:.7,name:thing.name,kind:'thing',id:thing.id}}
  const ball=/^(soccer ball|football|foot ball)$/.test(t)?'football':/^basket ?ball$/.test(t)?'ball':t==='ball'&&zone(p)!=='in'?'football':t
  const items=Object.entries(s.items).filter(([id,b])=>!b.hidden&&(id===ball||kindOf(id)===ball)).sort((a,b)=>dist(p,a[1])-dist(p,b[1]))
  if(items.length){const [id,b]=items[0];return {x:b.x,y:b.y,z:b.z,near:liesOn(b,s)?.86:.62,name:ball,kind:'item',id}}
  if((t==='flag'||t==='marker')&&s.flag)return {...s.flag,y:.8,near:.6,name:'flag',kind:'landmark'}
  const make=s.grid.makes.filter(m=>m.name.toLowerCase()===t||m.name.toLowerCase().includes(t)&&t.length>3).at(-1)
  if(make)return {x:(make.x+make.w/2)*B,y:1,z:(make.z+make.d/2)*B,near:Math.max(make.w,make.d)*B*.5+.7,name:make.name,kind:'make',id:make.id}
  const mark=worldLandmarks(s)[t]||landmarks[{outside:'terrace',deck:'terrace',goal:'red goal',fire:'campfire','fire pit':'campfire',rocks:'quarry',lake:'pond',water:'pond','football field':'pitch','soccer field':'pitch',meadow:'field'}[t]]
  if(mark)return {x:mark.x,y:.6,z:mark.z,near:mark.near,name:t,kind:'landmark'}
  const board=boardSpots.find(b=>b.id===t||b.name===t||t==='board'&&b.id==='wall'||/^(second|other|outdoor) board$/.test(t)&&b.id!=='wall')
  if(board)return {x:board.x,y:1.6,z:board.z,near:1.5,name:board.name,kind:'board',id:board.id}
  if(['egg','inside','room','middle','center','home'].includes(t))return {...home,y:1,near:t==='center'||t==='middle'?.3:home.near,name:'the middle of the room',kind:'spot'}
  if(['table','bench','tray'].includes(t)){const q={table:[3.45,1.05,1.05],bench:[-3,-1.5,1.05],tray:[0,-3.97,.7]}[t];return {x:q[0],y:.7,z:q[1],near:q[2],name:t,kind:'furniture',box:t}}
  const pc=pcForStation(t),id=pc?stationForPC(pc):t
  if(roomStations(s)[id]){const q=roomSolids(s)[id]||spotOf(id,p,s)[0];return {x:q.x,y:1,z:q.z,near:Math.max(q.rx||.2,q.rz||.2)+.45,name:pc?deskLabel(pc):t,kind:'station',id}}
  if(t==='rug')return {x:-3.1,y:.2,z:3.1,near:1.6,name:t,kind:'furniture'}
  if(t==='tree'||t==='trees')return null
  const w=s.world.filter(w=>w.name.toLowerCase().includes(t)&&t.length>3).at(-1)
  if(w)return {x:lots[w.lot].x,y:1.5,z:lots[w.lot].z,near:5.2,name:w.name,kind:'piece'}
  const m=t.match(/^\(?\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*\)?$/)
  if(m)return {...point({x:+m[1],z:+m[2]}),y:0,near:.15,name:t,kind:'spot'}
  return null
}
export const placeOf=(s,t)=>t.big?t:s.items[t.id]||t
export const byId=(s,id)=>(s.things||[]).find(t=>t.id===id)

// ---------- Walking anywhere ----------
// Returns true on arrival, false when there is no way, undefined while walking.
export function walk(s,n,p,a,goal,near,dt,k,speed=walkPace){
  const failWalk=why=>{a.walkFailure=why;return false}
  const routeLength=(from,path,rest)=>{
    let length=0,at=from
    for(const q of path||[]){length+=dist(at,q);at=q}
    for(const q of rest||[]){length+=dist(at,q);at=q}
    return length
  }
  const budgetFor=length=>{a.walkAllowance=Math.max(a.walkAllowance||0,Math.max(0,1.3*length/speed-8))}
  // Budget travel once, so a moving target cannot keep extending a task forever.
  // Go already has its own distance-based timeout.
  a.pianoExited??=s.practiceRoom||p.y>=.12||dist(p,pianoReady(s))>=.05
  if(!a.pianoExited&&dist(p,goal)>near+.01){
    if(p.motor?.stool){p.walk=0;return}
    if(!a.pianoExit){
      const clear=(x,z,y)=>!k.blocked(s,n,x,z,y)
      a.pianoExit=[pianoReady(s,-1.03),pianoReady(s,1.03)].sort((u,v)=>dist(u,goal)-dist(v,goal))
        .find(q=>straight(s,n,p,q,clear,p.y))
      if(!a.pianoExit)return failWalk(String(msg('Both ways away from the piano stool are blocked.')))
    }
    const q=a.pianoExit,d=dist(p,q)
    if(d>.018){
      const turn=wrap(q.yaw-p.yaw)
      p.yaw=wrap(p.yaw+clamp(turn,-dt*5,dt*5))
      if(Math.abs(turn)>.05){k.rest(p);return}
      const step=Math.min(d,dt*.75)/d
      if(!k.move(s,n,(q.x-p.x)*step,(q.z-p.z)*step))return failWalk(p.touch)
      return
    }
    delete a.pianoExit;a.pianoExited=true
  }
  let taken=''
  if(a.op==='go'&&!goal.who&&(a.walkBeside||dist(p,goal)<2)){
    const who=k.blocked(s,n,goal.x,goal.z,p.y)
    const occupant=s.people[who]
    if(occupant&&!occupant.walk&&dist(p,goal)>near+.01){
      taken=String(msg('The place is taken by {resident}',{resident:who}))
      a.walkOccupant=who
      const clear=(x,z,y)=>!k.blocked(s,n,x,z,y)
      if(!a.walkBeside||!clear(a.walkBeside.x,a.walkBeside.z,p.y)){
        if((a.placeAttempts=(a.placeAttempts||0)+1)>3)return failWalk(taken)
        const from=dist(occupant,goal)>.02?goal:p
        const base=angle(occupant,from)
        const spots=[0,.48,-.48,1,-1,1.7,-1.7,Math.PI].map(d=>({
          x:occupant.x+.64*Math.sin(base+d),z:occupant.z-.64*Math.cos(base+d)
        })).sort((u,v)=>dist(u,goal)-dist(v,goal)||dist(u,p)-dist(v,p))
        const vacant=spots.filter(q=>clear(q.x,q.z,p.y))
        a.walkBeside=vacant.find(q=>straight(s,n,p,q,clear,p.y))
        a.legs=a.way=a.bypass=null
        // Something stands between them. Walk around it to the nearest free side before giving up.
        if(!a.walkBeside)for(const [i,q] of vacant.entries()){
          const {path}=plan(s,n,p,q,.035,clear,i?1600:5200)
          if(!path)continue
          a.walkBeside=q;a.goal={x:q.x,z:q.z};a.legs=[q];a.way=path.length?path:[q]
          budgetFor(routeLength(p,a.way))
          break
        }
        if(!a.walkBeside)return failWalk(taken)
      }
      goal=a.walkBeside;near=.035
    }else if(a.walkBeside){
      a.walkBeside=null;delete a.walkOccupant;a.legs=a.way=a.bypass=null
    }
  }
  if(a.op!=='go')a.walkAllowance??=Math.max(0,1.3*tripDistance(p,goal)/speed-8)
  if(a.goal&&dist(a.goal,goal)>.7||!a.legs){a.goal={x:goal.x,z:goal.z};a.legs=legs(p,goal);a.way=null;a.bypass=null}
  else if(a.legs.length)a.legs[a.legs.length-1]=goal
  if(s.locked&&a.legs.length>1&&(zone(p)==='in')!==(zone(goal)==='in')){
    a.blocker='the locked door';p.touch=String(msg('The door of the Egg is locked, the host has closed it'));return failWalk(p.touch)
  }
  while(a.legs.length>1&&dist(p,a.legs[0])<=(a.legs[0].pass||.3)){a.legs.shift();a.way=null;a.bypass=null}
  const leg=a.legs[0],last=a.legs.length===1,close=last?near:leg.pass*.6
  if(last&&dist(p,goal)<=near+.01){
    const hit=(k.standingObstacle||k.blocked)(s,n,p.x,p.z,p.y,true)
    if(hit){a.blocker=hit;return failWalk(String(msg('Blocked by {obstacle}',{obstacle:hit})))}
    p.walk=0;return true
  }
  if(!a.way){
    const heavy=k.propInWay?.(s,n,a.wedged)||(()=>''),hits=(x,z,y,ghost)=>k.blocked(s,n,x,z,y,ghost)||heavy(x,z)
    const free=(x,z,y)=>!hits(x,z,y,true)
    const d=dist(p,leg),step=Math.max(0,d-close)/Math.max(d,1e-7)
    const stop={x:p.x+(leg.x-p.x)*step,z:p.z+(leg.z-p.z)*step}
    if(straight(s,n,p,stop,free,p.y)){
      a.way=[leg];a.direct=true
      budgetFor(routeLength(p,a.way,a.legs.slice(1)))
    }
    else{
      a.direct=false
      if((a.tries=(a.tries||0)+1)>7)return failWalk(p.touch||'No clear route on foot')
      // After a scrape at a corner the next path keeps a hand's width away from everything, where there is room for it.
      const clear=(x,z,y)=>free(x,z,y)&&free(x+.12,z,y)&&free(x-.12,z,y)&&free(x,z+.12,y)&&free(x,z-.12,y)
      let r=a.tries>1?plan(s,n,p,leg,close,clear,2600,free):{}
      if(!r.path)r=plan(s,n,p,leg,close,free)
      if(!r.path){
        let obstacle=hits(leg.x,leg.z,p.y)
        if(!obstacle)straight(s,n,p,stop,(x,z,y)=>!(obstacle=hits(x,z,y,true)),p.y)
        if(obstacle)a.blocker=obstacle
        const door=closedDoor(s,p.x,p.y,p.z)
        p.touch=String(msg('No way on foot to there'))+(door?'. '+String(msg('A closed {obstacle} is {distance} m from you, use {obstacle} opens it',{obstacle:door.name,distance:door.d.toFixed(1)})):'')
          +(obstacle?'. '+String(msg('Blocked by {obstacle}',{obstacle})):'')
        return failWalk(p.touch)
      }
      a.way=r.path.length?r.path:[leg]
      budgetFor(routeLength(p,a.way,a.legs.slice(1)))
    }
  }
  while(a.way.length>1&&dist(p,a.way[0])<.22)a.way.shift()
  // The planned meeting point can be on this side of a table. Replacing it
  // with the other person's centre sends the last step back into the table.
  const meeting=goal.who&&!a.way[0].who&&dist(a.way[0],goal)<=near
  if(a.bypass?.length&&dist(p,a.bypass[0])<.035)a.bypass.shift()
  const direct=!a.bypass?.length&&last&&a.way.length===1&&a.direct&&!meeting
  const next=a.bypass?.[0]||(direct?leg:a.way[0]),d=dist(p,next),dy=wrap(angle(p,next)-p.yaw)
  // Leave time for a loaded foot to turn before bending for the next block.
  // Building and boarding place every shoe themselves, for a walk of even pace.
  // A high five has to meet on the agreed beat.
  const turn=dt*(a.op==='blocks'?4:6),set=speed>=3||a.op==='blocks'||a.op==='ride'||a.op==='highfive'
  p.yaw=wrap(p.yaw+(set?clamp(dy,-turn,turn):turnPace(a,dy,turn/dt,dt)));p.pitch+=clamp(-.12-p.pitch,-dt*2,dt*2);k.rest(p)
  if(Math.abs(dy)>1.1){a.paceNow=0;return}
  const remaining=Math.max(0,d-(direct?near:0))
  if(speed>=3)speed=runPace(a,speed,remaining,dt)*(Math.abs(dy)>.4?.55:1)
  else if(set)speed*=Math.abs(dy)>.4?.55:1
  else{
    // Brake for the place itself, or for a corner that turns away.
    const after=a.bypass?.[0]===next?a.bypass[1]:a.way[1]||a.legs[1]
    const corner=after?Math.abs(wrap(angle(next,after)-angle(p,next))):Math.PI
    // A corner keeps a slow step going; only the last place stops the body.
    speed=walkPaceNow(a,speed,corner>.9?remaining+(after?.03:0):Infinity,dy,dt)
  }
  // The last centimetre belongs to the step before it: what stands there is
  // in reach only from the exact place.
  const step=!set&&remaining-dt*speed<.0105?remaining:Math.min(dt*speed,remaining)
  if(d<1e-4){a.way.shift();if(!a.way.length)a.way=null;return}
  if(!step)return
  const sx=(next.x-p.x)/d*step,sz=(next.z-p.z)/d*step
  if(k.move(s,n,sx,sz)){a.stuck=Math.max(0,(a.stuck||0)-dt*2);return}
  if(taken){a.walkBeside=null;return}
  const who=a.blocker||String(p.touch||'').replace('Blocked by ','')
  a.stuck=(a.stuck||0)+dt
  if(s.people[who]){
    // Side steps can succeed between collisions, resetting stuck indefinitely.
    if((a.contacts=(a.contacts||0)+1)>24||a.stuck>1.5)return failWalk(String(msg('Blocked by {obstacle}',{obstacle:who})))
    const clear=(x,z,y)=>!k.blocked(s,n,x,z,y)
    // Even with successful side steps, try a detour part-way through the contact budget.
    if((a.stuck>.45||a.contacts>=12)&&s.time>=(a.pedestrianReplan||0)){
      a.pedestrianReplan=s.time+1.2
      const r=plan(s,n,p,leg,close,clear,600)
      if(r.path?.length){a.way=r.path;a.bypass=null;return}
    }
    if(!a.bypass?.length){
      const x=sx/step,z=sz/step
      for(const sign of [1,-1]){
        const side={x:p.x-z*.64*sign,z:p.z+x*.64*sign}
        const ahead={x:side.x+x*.88,z:side.z+z*.88}
        if(!straight(s,n,p,side,clear,p.y)||!straight(s,n,side,ahead,clear,p.y))continue
        a.bypass=[side,ahead];return
      }
    }
    if(a.stuck>1.2)a.bypass=null
    stepAside(s,n,p,s.people[who],step,k);return
  }
  if(a.bypass?.length){a.bypass=null;return}
  if(s.items[who])a.wedged=who
  // Slide along an edge, then think again.
  const ex=sx,ez=sz
  // The smallest turn that is free wins, first on the side that worked last time.
  let slid=false;const lean=a.lean||1
  for(const o of [.3,.6,.9,1.2,1.5,1.8])for(const q of [lean,-lean])if(!slid&&k.move(s,n,ex*Math.cos(o*q)-ez*Math.sin(o*q),ex*Math.sin(o*q)+ez*Math.cos(o*q))){slid=true;a.lean=q}
  if(!slid||a.stuck>.5){a.way=null;a.stuck=0;if((a.tries=(a.tries||0)+1)>9)return failWalk('No clear route on foot; '+(p.touch||'an obstacle blocks the way'))}
}
function stepAside(s,n,p,q,step,k){
  // Opposing walkers take opposite sides of the aisle. When a wall occupies
  // that side, try the other side, then yield space backwards.
  const r=dist(p,q),x=r?(p.x-q.x)/r:Math.cos(p.yaw),z=r?(p.z-q.z)/r:Math.sin(p.yaw)
  return k.move(s,n,(-z+.12*x)*step,(x+.12*z)*step)||
    k.move(s,n,(z+.12*x)*step,(-x+.12*z)*step)||k.move(s,n,x*step,z*step)
}
const face=(p,to,dt,k,rate=5)=>{const d=wrap(angle(p,to)-p.yaw);p.yaw=wrap(p.yaw+clamp(d,-dt*rate,dt*rate));k.rest(p);return Math.abs(d)<.07}
const lookAt=(p,to,dt)=>{const v=Math.atan2((to.y??1)-(p.y+1.6-p.crouch),Math.max(.3,dist(p,to)));p.pitch+=clamp(clamp(v,-1.2,1)-p.pitch,-dt*3,dt*3)}
function standingSpot(s,n,k,at,radius=12){
  for(const r of [0,.35,.65,1,1.5,2.2,3.2,4.5,6,8,10,12]){if(r>radius)continue;const count=r?16:1
    for(let i=0;i<count;i++){
      const q=r?{x:at.x+Math.sin(i*PI/8)*r,z:at.z+Math.cos(i*PI/8)*r}:{x:at.x,z:at.z},y=floorAt(s,q.x,q.z,0)
      if(k.blocked(s,n,q.x,q.z,y,true))continue
      if(Object.entries(s.people).some(([who,b])=>who!==n&&!b.away&&Math.abs((b.y||0)-y)<1.6&&Math.hypot(b.x-q.x,b.z-q.z)<.62))continue
      return {x:q.x,z:q.z,y}
    }
  }
  return null
}
function teleportGo(s,n,p,a,dt,end,k,t){
  const fail=why=>end(false,why),point=typeof a.to==='object'||typeof a.to==='string'&&/^\s*\(?\s*-?\d+(?:\.\d+)?\s*[,;\s]\s*-?\d+(?:\.\d+)?\s*\)?\s*$/.test(a.to)
  if(point){const y=floorAt(s,t.x,t.z,0)+1.25;if(!sightLine(s,n).sees({x:t.x,y,z:t.z}))return fail('That spot is not visible now.')}
  if(s.locked&&zone(p)!==zone(t))return fail('The door is locked; that destination is on the other side.')
  const spot=standingSpot(s,n,k,t)
  if(!spot)return fail('There is no free standing spot within 12 m of '+t.name+'.')
  const distance=dist(p,spot),paid=spend(s,n,'teleport',{distance})
  if(!paid.ok)return fail(refusal(paid))
  const from={x:p.x,y:p.y,z:p.z}
  Object.assign(p,{x:spot.x,y:spot.y,z:spot.z,vy:0,air:false})
  p.teleportEffect={from,to:{x:p.x,y:p.y,z:p.z},until:s.time+.65}
  k.rest(p)
  return end(true,'Teleported to a free place beside '+t.name+' ('+round(distance)+' m away)')
}
function flightGo(s,n,p,a,dt,end,k,t){
  const fail=why=>end(false,why),source=zone(p),destination=zone(t)
  if(destination==='in'&&source==='in'){a.how='walk';a.run=false;return null}
  if(destination==='in')return fail('Flight cannot pass through the Egg wall. Use how walk to enter through the door.')
  if(source==='in'&&!a.flyExit){
    if(s.locked)return fail('The door is locked; flight cannot start inside the Egg.')
    const door={x:0,z:7.35},there=walk(s,n,p,a,door,.24,dt,k,walkPace)
    if(there===false)return fail('Could not reach the open doorway before taking off. '+(p.touch||''))
    if(!there)return
    a.flyExit=true;delete a.legs;delete a.way
    return
  }
  if(!a.fly){
    const landing=standingSpot(s,n,k,t)
    if(!landing)return fail('There is no free standing place within 12 m of '+t.name+'.')
    const paid=spend(s,n,'flyTakeoff')
    if(!paid.ok)return fail(refusal(paid))
    a.fly={phase:'rise',height:clamp(a.height||5,.5,25),landing};p.flying=true;p.air=true;p.vy=0
  }
  const f=a.fly
  if(f.phase!=='land'){
    const paid=drain(s,n,'fly',dt)
    if(!paid.ok){f.phase='land';f.energyEnded=true;f.landing=standingSpot(s,n,k,p)||f.landing}
  }
  if(f.phase==='rise'){
    const ground=floorAt(s,p.x,p.z,0),target=ground+f.height
    p.y=Math.min(target,p.y+7*dt);p.vy=0;p.air=true
    if(p.y>=target-.01)f.phase='cruise'
    return
  }
  if(f.phase==='cruise'){
    const ground=floorAt(s,p.x,p.z,0);p.y=ground+f.height;p.vy=0;p.air=true
    const there=walk(s,n,p,a,f.landing,.2,dt,k,7)
    if(there===false){f.phase='land';f.energyEnded=true;f.reason='No clear air route; flight ended safely.';f.landing=standingSpot(s,n,k,p)||f.landing}
    else if(there){f.phase='land';f.arrived=true}
    return
  }
  const spot=f.landing||standingSpot(s,n,k,p)
  if(!spot){f.landing=standingSpot(s,n,k,p,24);return}
  if(dist(p,spot)>.24){
    const there=walk(s,n,p,a,spot,.18,dt,k,walkPace)
    if(there===false){f.landing=standingSpot(s,n,k,p,24);f.reason='The landing spot became blocked.';return}
    if(!there)return
  }
  p.y=Math.max(spot.y,p.y-7*dt);p.vy=0;p.air=true
  if(p.y>spot.y+.015)return
  Object.assign(p,{x:spot.x,y:spot.y,z:spot.z,vy:0,air:false,flying:false});delete a.fly;k.rest(p)
  if(f.arrived)return end(true,'Arrived at '+t.name+' by flight')
  const away=round(dist(p,t))
  return fail((f.reason||'Energy ran out')+' Landed safely '+away+' m from '+t.name+'.')
}
// Which joint angles stretch one arm exactly towards a point.
export function aimJoints(p,side,to){
  const sign=side==='left'?-1:1,dx=to.x-p.x,dz=to.z-p.z,c=Math.cos(p.yaw),q=Math.sin(p.yaw)
  let r=dx*c+dz*q-.21*sign,f=dx*q-dz*c,u=(to.y??1)-(p.y+1.415-p.crouch)
  const l=Math.hypot(r,f,u)||1;r/=l;f/=l;u/=l
  const lift=Math.asin(clamp(f,-.86,.999)),out=Math.atan2(Math.max(0,r*sign),-u)
  return {[side+'Shoulder']:clamp(lift/rad,-60,175),[side+'ShoulderOut']:clamp(out/rad,0,155),[side+'Elbow']:2,[side+'Index']:0,[side+'Thumb']:62,[side+'Middle']:88,[side+'Ring']:88,[side+'Pinky']:88}
}
function blend(p,from,to,f){
  const j=p.joints??={}
  for(const key of new Set([...Object.keys(from),...Object.keys(to)])){const v=(from[key]||0)+((to[key]||0)-(from[key]||0))*f;if(Math.abs(v)<.05)delete j[key];else j[key]=v}
}
const recordWorldHearing=(s,n,what)=>{const m=s.minds[n];if(m)recordHearing(m,{at:round(s.time),what,from:{x:0,y:0,z:0}},8)}

export function open(s,n,p,a,dt,end,k){
  if(a.op==='hair')return mirrorStep(s,n,p,a,dt,end,k,walk,face)
  if(a.op==='phone')return phoneStep(s,n,p,a,end,k)
  if(a.op==='editor'){
    const r=placeCommand(s,n,a.cmd);if(!r.hand)return end(r.ok,r.text)
    Object.assign(a,{op:'forms',list:r.hand,make:r.make,plan:true})
  }
  if(a.op==='material'){const r=materialCommand(s,n,a.recipe);return end(r.ok,r.text)}
  if(a.op==='control'){
    const {thing:id,part,value}=a,t=byId(s,id)
    const set=()=>bench.control(s,n,id,part,value)
    if(!a.reaching&&bench.availableControls(s,n).some(c=>c.thing===id&&c.part===part)){
      const r=set();return end(r.ok,r.text)
    }
    if(!t||s.items?.[id]?.hidden||!t.parts.some(q=>q.id===part&&handled(t,q)))
      return end(false,'No available control '+id+'.'+part)
    if(p.held&&p.heldLeft||p.ride||p.seated||p.sitProgress)return end(false,'Stand with a free hand to reach '+id+'.'+part)
    if(Object.values(s.people).some(q=>q!==p&&(q.held===id||q.heldLeft===id)))return end(false,'Someone else holds '+id)
    const q=bench.controlPoint(s,t,part)
    a.limit=60
    if(a.pressed==null){
      // A fixed machine can block the route to its own centre. Approach a
      // free point beside the selected part, within the normal pickup reach.
      if(t.big&&(!a.edge||dist(a.edge,q)>.83)){
        const places=[]
        for(const r of [.5,.68,.8])for(let i=0;i<16;i++){
          const spot={x:q.x+r*Math.sin(i*PI/8),z:q.z+r*Math.cos(i*PI/8)}
          if(!k.blocked(s,n,spot.x,spot.z,p.y,true))places.push(spot)
        }
        a.edge=places.sort((u,v)=>dist(p,u)-dist(p,v))[0]
        if(!a.edge)return end(false,'No free space within reach of '+id+'.'+part)
      }
      const there=walk(s,n,p,a,a.edge||q,a.edge?.045:.5,dt,k)
      if(there===false)return end(false,'No way to '+id+'.'+part)
      if(!there||!face(p,q,dt,k))return
      if(q.y-p.y>1.92||q.y-p.y<-.1)return end(false,id+'.'+part+' is too high or low to reach.')
      a.reaching??=a.t;a.bend??=p.crouch||0
      a.side=p.held?'left':'right'
      const side=p.held?'left':'hand',u=ease(clamp((a.t-a.reaching)/.45,0,1))
      p.crouch=a.bend+clamp(1.02-(q.y-p.y)-a.bend,0,.8)*u;k.rest(p)
      p[side]=k.mix(p[side],{x:q.x,y:q.y,z:q.z},u)
      if(u<1)return
      if(Math.hypot(dist(p,q),p.y+1.24-p.crouch-q.y)>=1.01)return end(false,'Cannot reach '+id+'.'+part)
      const r=set()
      if(!r.ok){p.crouch=a.bend;return end(false,r.text)}
      a.pressed=a.t;a.result=r.text
    }
    // Keep the hand where it made contact. Moving beyond reach releases springs.
    if(a.t-a.pressed<.8)return
    p.crouch=a.bend
    return end(true,a.result)
  }
  const fail=why=>end(false,why)
  let run=a.run?3.3:walkPace
  if((p.seated||p.sitProgress)&&!(p.seated==='computer'&&a.op==='type')&&!['point','body','fire','face'].includes(a.op))return fail('Stand up first')
  if(p.ride&&!(a.op==='ride'&&a.begin)&&!['drive','off','point','fire','face'].includes(a.op))return fail('Get off first')
  if(p.ground&&!['getup','point','body','fire','sitdown','face'].includes(a.op)){p.ground=false;p.crouch=0}
  if(a.run){const paid=drain(s,n,'run',dt);if(!paid.ok){a.run=false;a.runEnded=true;a.runDisabled=!!paid.disabled;run=walkPace}}
  switch(a.op){
    case 'animal':{
      const target=findAnimal(s,n,a.animal)
      if(!target)return fail('No animal named “'+String(a.animal||'').slice(0,40)+'” is here.')
      const spot=animalSpot(s,n,target),seen=spot.kind==='animal',radius=!seen?spot.near:['call','tell'].includes(a.action)?12:1.45
      if(dist(p,spot)>radius){
        a.lasts??=tripDistance(p,spot)/walkPace*2.2+25;a.limit=a.lasts+2
        // Stop inside the reach. At its very edge rounding decides whether the hand arrives.
        const there=walk(s,n,p,a,spot,seen?radius-.04:radius,dt,k);if(there===false)return fail('No open path to '+spot.name+'. '+p.touch);if(!there)return
      }
      if(!seen)return fail('Reached '+spot.name+'. '+target.name+' is not in view from here.')
      const result=animalCommand(s,n,{action:a.action,animal:target.id,word:a.word,food:a.food,item:p.held||p.heldLeft})
      if(result.ok)restoreFocus(s,n,'animal',1)
      return end(result.ok,result.text)
    }
    case 'garage':case 'road':return fitting(s,n,a,end)
    case 'go':{
      if(a.source){const why=fountainProblem(byId(s,a.source),true);if(why)return fail(why)}
      const found=whereIs(s,n,a.to),t=found?.kind==='thing'&&isBenchPiece(s.items[found.id])?{...found,kind:'item',near:liesOn(s.items[found.id],s)?.86:.62}:found // Bench pieces are reached over a table edge, like every small thing of the room.
      if(!t)return fail('I do not know where “'+(a.to.x?'that':a.to)+'” is')
      if(t.who===n)return fail('That is me')
      if(a.how==='teleport')return teleportGo(s,n,p,a,dt,end,k,t)
      if(a.how==='fly'){const result=flightGo(s,n,p,a,dt,end,k,t);if(a.how==='fly')return result}
      // An edge belongs to a particular item at a particular position. A save
      // from before we recorded that position must choose a fresh edge once.
      if(a.edge&&(t.kind==='item'||a.edgeItem)){
        const old=a.edgeItem
        if(!old||t.kind!=='item'||old.id!==t.id||dist(old,t)>.035||Math.abs(old.y-t.y)>.035){
          delete a.edge;delete a.edgeItem;delete a.free;delete a.rejectedEdges
          a.legs=null;a.way=null;a.tries=0;a.stuck=0
        }
      }
      // Something on a board's tray is reached from the front of that board.
      if(!a.edge&&!t.who)for(const b of boardSpots)if(Math.hypot(t.x-b.x,t.z-b.z)<2.6){const c=Math.cos(b.yaw),q=Math.sin(b.yaw),u=(t.x-b.x)*c+(t.z-b.z)*q,v=(t.z-b.z)*c-(t.x-b.x)*q;if(Math.abs(u)<2&&Math.abs(v-.13)<.3){a.edge={...k.standAt(b,clamp((u+.2)/4+.5,.08,.92))};break}}
      // Furniture has free edges. Walk to the nearest one that is open.
      if(['station','furniture','board'].includes(t.kind)&&!a.edge){
        const list=t.id==='piano'?[pianoReady(s,-1.03),pianoReady(s,1.03)].sort((x,y)=>dist(p,x)-dist(p,y)):t.kind==='station'?spotOf(t.id,p,s):t.kind==='board'?[k.standAt(boardSpots.find(b=>b.id===t.id),clamp(a.power||50,8,92)/100)]:[0,1,2,3,4,5,6,7].map(i=>({x:t.x+Math.sin(i*PI/4)*(t.near+.25),z:t.z+Math.cos(i*PI/4)*(t.near+.1)})).sort((x,y)=>dist(p,x)-dist(p,y))
        a.edge=list.find(q=>!k.blocked(s,n,q.x,q.z,p.y))||list[0]
      }
      // Something on a table is reached from the edge, on whichever side nobody stands.
      if(t.kind==='item'&&liesOn(s.items[t.id],s)&&(!a.edge||a.free&&dist(p,a.edge)>.2&&k.blocked(s,n,a.edge.x,a.edge.z,p.y))){
        const q=reachFrom(s.items[t.id],s).filter(q=>!a.rejectedEdges?.some(old=>dist(q,old)<.01)&&!k.blocked(s,n,q.x,q.z,p.y)).sort((x,y)=>dist(p,x)-dist(p,y))[0]
        if(q&&(!a.edge||dist(q,a.edge)>.05)){a.edge=q;a.free=true;a.legs=null}
      }
      if(t.kind==='item'&&a.edge)a.edgeItem??={id:t.id,x:t.x,y:t.y,z:t.z}
      // A building is entered by its doorway, so the walk ends in front of the nearest one.
      if(t.kind==='make'&&!a.edge&&a.gate===undefined){
        const ways=doorways(s,s.grid.makes.find(m=>m.id===t.id)).map(w=>({...w,x:w.x-Math.sin(w.yaw)*.9,z:w.z+Math.cos(w.yaw)*.9}))
        a.gate=ways.filter(q=>!k.blocked(s,n,q.x,q.z,p.y)).sort((x,y)=>dist(p,x)-dist(p,y))[0]||null
        if(a.gate)a.edge=a.gate
      }
      const goal=a.edge||t,near=a.edge?a.free?.06:.1:a.near||t.near
      a.lasts??=tripDistance(p,goal)/run*2.2+25;a.limit=a.lasts+2
      const there=walk(s,n,p,a,goal,near,dt,k,run)
      if(there===false){
        if(a.free&&a.edge&&t.kind==='item'){
          const rejected=a.rejectedEdges??=[]
          rejected.push(a.edge)
          if(reachFrom(s.items[t.id],s).some(q=>!rejected.some(old=>dist(q,old)<.01)&&!k.blocked(s,n,q.x,q.z,p.y))){
            delete a.edge;delete a.legs;delete a.way;delete a.tries;delete a.stuck
            return
          }
        }
        return fail(String(msg('Could not get to {name}. {reason}',{name:t.name,reason:a.walkFailure||p.touch})))
      }
      if(!there)return
      if(!a.gate)lookAt(p,t,dt)
      if(Number.isFinite(goal.yaw)){const d=wrap(goal.yaw-p.yaw);p.yaw=wrap(p.yaw+clamp(d,-dt*5,dt*5));k.rest(p);if(Math.abs(d)>.05)return}
      else if(dist(p,t)>.3&&!face(p,t,dt,k))return
      if(a.walkBeside&&a.walkOccupant)return end(true,String(msg('Stopped beside the spot: {resident} is standing on it.',{resident:a.walkOccupant})))
      return end(true,'Arrived at '+t.name+(a.gate?', in front of its way in on the '+a.gate.side+' side. '+(a.gate.closed?'Its door is closed. ':'')+'Inside is straight ahead':'')+(a.runEnded?(a.runDisabled?'. Running is off in host settings; continued on foot.':'. Energy ran out; continued on foot.'):''))
    }
    case 'follow':{
      const t=whereIs(s,n,a.to);a.limit=1e9
      if(!t)return fail('Nobody to follow')
      const gap=Math.max(.85,a.near||1.25),d=dist(p,t)
      const lost=()=>fail('Lost the way to '+t.name+(a.walkFailure?'. '+a.walkFailure:''))
      if(a.seconds&&a.t>a.seconds)return a.walkFailure?lost():end(true,'Followed '+t.name+' for '+Math.round(a.t)+' seconds')
      if(d>gap+(a.near2?.35:0)){
        a.near2=false
        if(walk(s,n,p,a,t,gap,dt,k,d>4||a.run?3.4:1.7)===false){
          a.legs=null;a.tries=0;a.lost=(a.lost||0)+1
          if(a.lost>6)return lost()
          return
        }
      }else{a.near2=true;p.walk=0;face(p,t,dt,k);lookAt(p,t,dt)}
      // Count consecutive failures only. A resumed route or reaching the
      // requested gap ends this obstruction, even if the door closes again.
      delete a.walkFailure
      delete a.lost
      return
    }
    case 'circle':{
      const t=whereIs(s,n,a.to);if(!t)return fail('I do not know where “'+a.to+'” is')
      if(a.orbit===undefined)a.orbit=orbitKey(t)
      else if(a.orbit!==orbitKey(t))a.orbit='' // A change of centre cannot prove laps of one object.
      const times=a.times||1,way=a.reverse?-1:1,at=(q,r)=>({x:t.x+Math.sin(q)*r,z:t.z+Math.cos(q)*r}),shut=(q,r,ghost=true)=>{const c=at(q,r);return k.blocked(s,n,c.x,c.z,p.y,ghost)}
      if(!a.on){
        // The widest open ring near the wished distance.
        if(!a.ring){
          const wish=clamp(a.radius||t.near+.35,.75,14)
          a.ring=[wish,wish-.25,wish+.3,wish+.7,wish-.4,wish+1.2].filter(r=>r>=.72).map((r,i)=>({r,cost:Array.from({length:24},(_,j)=>shut(j*PI/12,r)?1:0).reduce((x,y)=>x+y)+i*.6})).sort((x,y)=>x.cost-y.cost)[0].r
          const base=Math.atan2(p.x-t.x,p.z-t.z);a.from0=[0,.5,-.5,1,-1,1.6,-1.6,2.4,-2.4,PI].map(o=>base+o).find(q=>!shut(q,a.ring,false))??base
        }
        const entry=at(a.from0,a.ring),there=walk(s,n,p,a,entry,.2,dt,k,run)
        if(there===false)return fail('Could not get to '+t.name)
        if(!there){
          a.entryLimit??=30+a.walkAllowance
          if(a.runEnded&&!a.walkEntry){
            a.walkEntry=true
            a.entryLimit=Math.max(a.entryLimit,a.t+8+1.3*tripDistance(p,entry)/walkPace)
          }
          if(a.t<=a.entryLimit)return
          const blocker=shut(a.from0,a.ring,false)
          return fail('Timed out reaching the circle around '+t.name+(blocker?'. Blocked by '+blocker:''))
        }
        a.on=true;a.limit=1e9;a.started=a.t;a.last=Math.atan2(p.x-t.x,p.z-t.z);a.sum=0
      }
      const r=a.ring,now=Math.atan2(p.x-t.x,p.z-t.z);a.sum+=wrap(now-a.last)*way;a.last=now
      if(a.sum>=times*2*PI){p.walk=0;return end(true,'Walked around '+t.name+' '+round(a.sum/2/PI)+' times')}
      if(a.t-(a.started||0)>30+times*2*PI*r/run*3)return fail('It took too long. Walked '+round(a.sum/2/PI)+' of '+times+' rounds around '+t.name+'. '+p.touch)
      if(a.around){
        // Something stands on the ring. Take the free way past it, then go on circling.
        const there=walk(s,n,p,a,at(a.around,r),.2,dt,k,run)
        if(there!==undefined){a.around=null;a.legs=null;a.tries=0;a.last=Math.atan2(p.x-t.x,p.z-t.z);if(there===false&&(a.lost=(a.lost||0)+1)>4)return fail('Something is in the way around '+t.name+'. Walked '+round(a.sum/2/PI)+' of '+times+' rounds. '+p.touch)}
        return
      }
      const ahead=(.35+.25/r)*way,to=at(now+ahead,r)
      if(shut(now+ahead,r)){for(let o=.5;o<PI;o+=.15)if(!shut(now+o*way,r)&&!shut(now+(o+.12)*way,r)){a.around=now+(o+.1)*way;a.legs=null;a.tries=0;return}}
      const d=dist(p,to),dy=wrap(angle(p,to)-p.yaw)
      p.yaw=wrap(p.yaw+clamp(dy,-dt*7,dt*7));k.rest(p)
      const v=dt*run*(a.speed||1)/Math.max(.01,d)
      if(k.move(s,n,(to.x-p.x)*v,(to.z-p.z)*v)){a.stuck=Math.max(0,(a.stuck||0)-dt*.5);return}
      a.stuck=(a.stuck||0)+dt
      if(s.people[p.touch.replace('Blocked by ','')]){stepAside(s,n,p,s.people[p.touch.replace('Blocked by ','')],dt*run,k);return}
      if(a.stuck>.25){a.stuck=0;for(let o=.6;o<PI;o+=.15)if(!shut(now+o*way,r)){a.around=now+(o+.08)*way;a.legs=null;a.tries=0;return}a.around=now+1.2*way}
      return
    }
    case 'point':{
      const t=whereIs(s,n,a.to);if(!t)return fail('I do not know where “'+a.to+'” is')
      const length=a.seconds||2.2;a.limit=length+12
      // Turn only as far as the arm needs.
      const off=wrap(angle(p,t)-p.yaw)
      if(!a.on&&Math.abs(off)>.75&&!p.seated&&!p.ground&&!p.ride){p.yaw=wrap(p.yaw+clamp(off,-dt*5,dt*5));k.rest(p);return}
      a.on??=a.t;const side=a.side??=a.left?'left':p.held&&!p.heldLeft?'left':off<-.5?'left':'right'
      const f=ease(clamp(Math.min((a.t-a.on)/.35,(length-(a.t-a.on))/.35),0,1)),to=aimJoints(p,side,t)
      to.headYaw=clamp(off/rad,-60,60)
      a.from??=heldJoints(p,side);blend(p,a.from,to,f);lookAt(p,t,dt);k.rest(p)
      p.pointing=t.name
      if(a.t-a.on>=length){p.joints={};p.pointing=null;k.rest(p);return end(true,'Pointed at '+t.name+' with the '+side+' hand')}
      return
    }
    case 'body':{
      const landed=jumpResult(s,p,a)
      a.limit=a.frames.reduce((v,f)=>v+f.time,0)+4
      const i=a.i??=0,f=a.frames[i]
      if(!f){
        a.back??={at:a.t,joints:{...p.joints},crouch:p.crouch}
        const held=heldJoints(p)
        // Hanging down takes .35 s. Back up to a held pose is a longer way and gets the time an arm needs.
        a.back.time??=Math.max(.35,...Object.keys(held).map(key=>1.4*minDuration(key,held[key]-(a.back.joints[key]||0))))
        const u=ease(clamp((a.t-a.back.at)/a.back.time,0,1));blend(p,a.back.joints,held,u);if(!p.seated&&!p.ground&&!p.ride)p.crouch=a.back.crouch*(1-u);k.rest(p)
        if(u<1||p.air||p.motor?.landing)return
        p.joints={...heldJoints(p)}
        for(const side of ['right','left'])if(p.armsHeld?.[side]&&!p.armsHeld[side].wait)p.armsHeld[side].now={...p.armsHeld[side].goal}
        const missed=a.frames.filter(f=>f.jump).length-(a.report?.flights?.length||0)
        const heldSides=['right','left'].filter(side=>Object.keys(heldJoints(p,side)).length)
        const heldText=heldSides.length===2?' My arms stay as they are until I change them.':heldSides.length===1?' My '+heldSides[0]+' arm stays as it is until I change it.':''
        const undone=bodyMissed(p,a)
        // An arm that nobody asked to keep up has come down again by now.
        const down=['right','left'].filter(side=>!p.armsHeld?.[side]&&a.frames.some(f=>!['rest','wave',undefined].includes(f.named?.[side])))
        return end(!missed,(landed||(undone?'The movement was not complete.':'Did the movement, '+a.frames.length+' poses.'))+
          (missed?' '+missed+' jump(s) did not take off.':'')+undone+heldText+
          (down.length===2?' My arms are back down.':down.length?' My '+down[0]+' arm is back down.':''))
      }
      const at=a.at??=a.t
      if(!a.pose){
        a.pose={joints:{...p.joints},crouch:p.crouch,yaw:p.yaw}
        if(f.jump&&!p.vy&&!p.air&&!p.seated){jumpStart(s,p,a);p.vy=3.2}
        a.goal=Object.fromEntries(Object.entries(f.joints).filter(([key])=>k.limits[key]).map(([key,v])=>[key,clamp(v,...k.limits[key])]))
        for(const key of Object.keys(p.joints||{}))if(f.keep?.includes(jointGroup(key)))a.goal[key]=p.joints[key]
        if(f.keep?.includes('legs'))f.crouch=p.crouch
        if(a.i===a.frames.length-1)settleArms(s,n,p,a)
        for(const key of Object.keys({...p.joints,...a.goal}))if(k.limits[key])
          f.time=Math.max(f.time,minDuration(key,(a.goal[key]||0)-(p.joints[key]||0)))
      }
      const u=ease(clamp((a.t-at)/f.time,0,1))
      blend(p,a.pose.joints,a.goal,u)
      // Somebody who sits on the ground has the thighs beside the hands. An arm that goes up swings out around them.
      if(p.ground)for(const side of ['right','left'])if(a.goal[side+'Shoulder']>60&&!(a.pose.joints[side+'Shoulder']>40))
        p.joints[side+'ShoulderOut']=(p.joints[side+'ShoulderOut']||0)+65*Math.sin(PI*u)
      if(!p.seated&&!p.ground&&!p.ride){
        p.crouch=a.pose.crouch+(f.crouch-a.pose.crouch)*u
        if(f.turn)p.yaw=wrap(a.pose.yaw+f.turn*rad*u)
        if(f.step||f.side){
          const v=dt/f.time,c=Math.cos(p.yaw),q=Math.sin(p.yaw),from={x:p.x,z:p.z}
          const moved=k.move(s,n,(q*f.step+c*f.side)*v,(-c*f.step+q*f.side)*v),r=a.stepped??={asked:0,made:0}
          r.asked+=Math.hypot(f.step,f.side)*v;r.made+=dist(from,p)
          if(moved===false)r.by=a.blocker
        }
        for(const side of ['right','left'])if(a.goal[side+'Hip']||a.goal[side+'Knee']){
          const by=p.motor?.[side]?.legBlock
          if(by)a.legStopped??={side,by}
        }
      }else if(!f.jump&&(f.keep?!f.keep.includes('legs'):f.crouch||f.turn||f.step||f.side))a.legsLeft=true
      k.rest(p)
      if(a.t-at>=f.time){a.i++;a.at=null;a.pose=null}
      return
    }
    case 'greet':{
      const q=s.people[a.to],m=s.minds[a.to];a.limit=60
      if(!q||q.away||a.to===n)return fail('That person is not here')
      const touch=a.kind==='shoulder touch'
      // Without a wish the free hand does it, or the same hand as the other one's, so that the arms do not
      // cross. Once the hand is out it stays the same one.
      const same=q.action?.op==='greet'&&q.action.to===n&&q.action.kind===a.kind&&q.action.hand==='left'
      if(a.ownChoice&&a.met==null&&(p.heldLeft||p.brace)&&!p.held){delete a.hand;delete a.ownChoice}
      if(touch&&!a.hand&&a.met==null&&(p.held||same)&&!p.heldLeft&&!p.brace){a.hand='left';a.ownChoice=true}
      const left=touch&&a.hand==='left'
      const shake=a.kind==='handshake',gap=a.kind==='hug'||a.kind==='shoulder touch'?.5:a.kind==='hold hands'?.62:.86,mate=q.action?.op==='greet'&&q.action.to===n&&q.action.kind===a.kind?q.action:null
      // A full hand is a fact about the body, never somebody's refusal. Once joined, both hear the same line.
      const full=fullHand(n,p,a)
      if(a.joined!=null&&!a.gripComplete){
        const why=full||mate?.joined!=null&&fullHand(a.to,q,mate)
        if(why)return fail(a.handshakeFailure='The '+a.kind+' broke off. '+why)
      }
      if(full)return fail('Free the working hand first. '+full)
      const separation=dist(p,q),adjusting=shake&&mate&&separation<=handshakeRange.max+.18
      if(shake&&!a.gripComplete&&(a.joined!=null||separation<=handshakeRange.max+.18)){
        const obstruction=handshakeObstruction(s,p,q)
        if(obstruction){a.handshakeFailure=obstruction;return fail(obstruction)}
        if(a.joined!=null&&(!mate||!handshakeAligned(p,q)))return fail('Lost alignment with '+a.to+' during the handshake')
      }
      if(shake&&a.joined==null&&a.met!=null&&separation>gap+.12&&!adjusting)delete a.met
      if(!a.met){
        // One walks, or both walk towards each other.
        if(separation>gap+.12&&!adjusting){
          if(a.t>40+(a.walkAllowance||0))return fail('Could not reach '+a.to)
          if(mate&&dist(p,q)<gap+.7&&n>a.to){face(p,q,dt,k);p.walk=0;return}
          if(walk(s,n,p,a,q,gap+.05,dt,k,1.55)===false)return fail(a.walkFailure||'Could not reach '+a.to)
          return
        }
        a.met=a.t;p.walk=0
      }
      const waited=a.t-a.met
      if(left&&p.joints)delete p.joints.leftShoulderOut
      if(shake&&a.joined==null&&waited>(a.seconds||9))
        return fail(mate?a.to+' could not find clear space at handshake distance':notReturned(a,q))
      if(!face(p,q,dt,k)&&!a.joined)return
      // Naming a joint of the left arm marks it as posed, so that the hand solver leaves it to this action
      // and lets it sink back afterwards, as it does with the right hand.
      if(left)(p.joints??={}).leftShoulderOut=1e-6
      lookAt(p,{x:q.x,y:q.y+1.55,z:q.z},dt)
      if(!a.asked){a.asked=true;if(m&&!mate){m.asks??=[];m.asks.push({from:n,kind:a.kind,at:s.time});recordWorldHearing(s,a.to,n+' is offering you a '+a.kind)}}
      const ready=mate?.met!==undefined,mid=u=>({x:(p.x+q.x)/2,y:Math.min(p.y,q.y)+u,z:(p.z+q.z)/2})
      if(!a.joined){
        if(shake){
          if(ready&&handshakeAligned(p,q)){
            a.joined=a.t;mate.joined=mate.t;a.joinAt=mate.joinAt=s.time
          }else if(ready&&adjusting&&handshakeAvailable(p,q)){
            const d=Math.hypot(q.x-p.x,q.z-p.z)
            if(d>.001&&(d<handshakeRange.min||d>handshakeRange.max)){
              if(!a.shakeStep){
                const step=clamp(d<handshakeRange.min?d-.677:d-.98,-.18,.18)
                a.shakeStep={x:p.x+(q.x-p.x)/d*step,z:p.z+(q.z-p.z)/d*step}
              }
              const left=dist(p,a.shakeStep)
              if(left>.001){
                const step=Math.min(1,.6*dt/left)
                k.move(s,n,(a.shakeStep.x-p.x)*step,(a.shakeStep.z-p.z)*step)
              }
            }
          }
          return
        }
        // The hand is out. The other one decides whether to take it.
        const u=ease(clamp(waited/.4,0,1)),hold={'high five':1.7,'hug':1.25}[a.kind]||1.06
        const key=left?'left':'hand'
        p[key]=k.mix(p[key],k.local(p,a.kind==='hug'?.3:left?-.1:.1,hold,gap*.46),u)
        if(a.kind==='hug')p.left=k.mix(p.left,k.local(p,-.3,hold,gap*.46),u)
        if(ready){a.joined=a.t;return}
        if(waited>(a.seconds||9)){k.rest(p);return fail(notReturned(a,q))}
        return
      }
      const t=a.joinAt==null?a.t-a.joined:s.time-a.joinAt,length=a.kind==='hold hands'?(a.seconds||8):a.kind==='hug'?hugDuration:shake?2.1:a.kind==='shoulder touch'?shoulderDuration:1.1,u=ease(clamp(Math.min(t/.25,(length-t)/.3),0,1))
      // The two acceptances may be one tick apart. At the final boundary
      // retain this person's last palm while the free return takes over.
      if(a.gripPose&&t>=length-2*dt)Object.assign(p,a.gripPose)
      if(!mate&&t<length-2*dt){
        k.rest(p)
        return fail(a.to+' ended the '+a.kind)
      }
      // Wrapping the arms needs both people's final trunk positions.
      if(a.kind==='fist bump')p.hand=k.mix(p.hand,mid(1.16),u)
      if(a.kind==='fist bump')Object.assign(p.joints??={},{rightHand:90,rightIndex:90,rightMiddle:90,rightRing:90,rightPinky:90})
      if((a.kind==='high five'||a.kind==='fist bump')&&n<a.to&&a.contact&&!a.clap&&t>.25){a.clap=true;k.noise(s,n,p,'a clap of hands',6);sound(s,'0,0,0','clap',1);Object.assign(s.grid.shots.at(-1),mid(1.5))}
      if(t<length)return
      p.joints={};k.rest(p)
      if(!a.contact)return fail('No shared contact')
      if(shake&&mate?.contact)mate.gripComplete=true
      for(const [x,y] of [[n,a.to]]){const mood=s.minds[x]?.mood;if(mood)mood.social=Math.min(100,mood.social+14)}
      s.bonds??={};const pair=[n,a.to].sort().join('+');s.bonds[pair]=(s.bonds[pair]||0)+1
      return end(true,'Shared a '+a.kind+' with '+a.to)
    }
    case 'kick':case 'dribble':{
      const id='football',b=s.items[id];a.limit=40
      if(!b||b.hidden)return fail('There is no football')
      const carrier=Object.keys(s.people).find(o=>[s.people[o].held,s.people[o].heldLeft].includes(id))
      if(carrier)return fail((carrier===n?'I am':carrier+' is')+' holding the football')
      let to=a.to?whereIs(s,n,a.to):null
      if(!to)to={x:p.x+Math.sin(p.yaw)*8,z:p.z-Math.cos(p.yaw)*8,name:'ahead'}
      if(to.name==='red goal'||to.name==='blue goal')to={...to,x:to.x+Math.sign(to.x)*.5,z:to.z+(a.corner??=((s.grid.shotId||0)%3-1)*.9)}
      // Run to the far side of the ball, seen from the target.
      const d=dist(b,to)||1,ux=(to.x-b.x)/d,uz=(to.z-b.z)/d,lead=.16
      const spot={x:b.x+(b.vx||0)*lead-ux*.4,z:b.z+(b.vz||0)*lead-uz*.4},pace=3.3
      if(a.op==='dribble'){
        if(d<(a.near||1.1)){p.walk=0;return end(true,'Dribbled the ball to '+to.name)}
        if(a.t>32+(a.walkAllowance||0))return fail('Lost the ball on the way')
      }
      if(!a.swing){
        const near=dist(p,b),behind=(b.x-p.x)*ux+(b.z-p.z)*uz
        if(near>.62||behind<.12){
          // Around the ball first, so that nobody pushes it the wrong way.
          const side=(b.x-p.x)*uz-(b.z-p.z)*ux,q=behind<.1&&near<1?{x:b.x-ux*.55-uz*Math.sign(side||1)*-.5,z:b.z-uz*.55+ux*Math.sign(side||1)*-.5}:spot
          const go=dist(p,q)
          if(go>.09){
            if(go>5||zone(p)!==zone(b)){if(walk(s,n,p,a,q,.2,dt,k,pace)===false)return fail('Could not get to the ball')}
            else{const v=Math.min(dt*pace,go)/go,yaw=wrap(angle(p,q)-p.yaw);p.yaw=wrap(p.yaw+clamp(yaw,-dt*9,dt*9));k.rest(p);if(!k.move(s,n,(q.x-p.x)*v,(q.z-p.z)*v)){a.stuck=(a.stuck||0)+dt;const other=s.people[p.touch.replace('Blocked by ','')];if(other)stepAside(s,n,p,other,v*go,k);else k.move(s,n,-(q.z-p.z)*v,(q.x-p.x)*v);if(a.stuck>5)return fail('Somebody is in the way. '+p.touch)}}
            if(a.t>34+(a.walkAllowance||0))return fail('Could not reach the ball')
            return
          }
        }
        const dy=wrap(Math.atan2(ux,-uz)-p.yaw);p.yaw=wrap(p.yaw+clamp(dy,-dt*11,dt*11));k.rest(p)
        if(Math.abs(dy)>.16)return
        a.swing=a.t
      }
      const t=a.t-a.swing,light=a.op==='dribble',swing=light?.12:.24
      p.joints={rightHip:t<swing?-26*(light?.4:1)*Math.sin(PI*t/swing/2):60*(light?.4:1)*Math.max(0,1-(t-swing)/.3),rightKnee:t<swing?44*(light?.5:1):12};k.rest(p)
      if(!a.hit&&t>=swing){
        a.hit=true
        if(dist(p,b)>.95||b.y>.9){a.swing=null;a.hit=false;if((a.misses=(a.misses||0)+1)>4)return fail('Kicked past the ball');return}
        // The foot meets the ball where the body really stands, so the aim is only as good as the run-up.
        const power=light?3.4:3+clamp(a.power??55,0,100)*.13,lift=(light?0:a.lift||0)*rad,nx=b.x-p.x,nz=b.z-p.z,nl=Math.hypot(nx,nz)||1
        const mx=ux*.86+nx/nl*.14,mz=uz*.86+nz/nl*.14,ml=Math.hypot(mx,mz),wob=(k.random(s)-.5)*(light?.05:.1)
        b.vx=(mx*Math.cos(wob)-mz*Math.sin(wob))/ml*power*Math.cos(lift);b.vz=(mz*Math.cos(wob)+mx*Math.sin(wob))/ml*power*Math.cos(lift);b.vy=power*Math.sin(lift)+(light?0:.4)
        s.soccer.last={by:n,at:s.time};sound(s,'0,0,0','kick',power);Object.assign(s.grid.shots.at(-1),{x:b.x,y:.1,z:b.z});k.noise(s,n,b,'a kick against the ball',16)
      }
      if(light){if(a.hit&&t>.22){a.swing=null;a.hit=false;p.joints={}}return}
      if(t<.62)return
      p.joints={};k.rest(p)
      if(a.t-a.swing<1.6&&!s.soccer.goal)return
      return end(true,s.soccer.goal&&s.time-s.soccer.goal.at<3?'Goal! The ball went into the '+s.soccer.goal.side+' goal':'Kicked the ball towards '+to.name+'. It is now '+round(dist(b,to))+' m from there')
    }
    case 'guard':{
      // A keeper reads the ball and moves along the line.
      const goal=whereIs(s,n,a.to||'red goal'),b=s.items.football;a.limit=1e9
      if(!goal||!b)return fail('No goal to guard')
      if(a.seconds&&a.t>a.seconds)return end(true,'Guarded the '+goal.name+' for '+Math.round(a.t)+' seconds')
      const x=goal.x-Math.sign(goal.x)*.55,z=clamp(pitch.z+(b.z+(b.vz||0)*.4-pitch.z)*.55,pitch.z-pitch.goal+.2,pitch.z+pitch.goal-.2),to={x,z},d=dist(p,to)
      if(d>1.6){if(walk(s,n,p,a,to,.3,dt,k,3.2)===false)return fail('Could not get to the goal');return}
      if(d>.06)k.move(s,n,(to.x-p.x)/d*Math.min(d,dt*3),(to.z-p.z)/d*Math.min(d,dt*3))
      const dy=wrap(angle(p,b)-p.yaw);p.yaw=wrap(p.yaw+clamp(dy,-dt*7,dt*7));p.crouch=.14;k.rest(p)
      p.hand=k.mix(p.hand,k.local(p,.42,1.1,.3),1);p.left=k.mix(p.left,k.local(p,-.42,1.1,.3),1)
      const fast=Math.hypot(b.vx||0,b.vz||0)
      if(dist(p,b)<.75&&fast>1.2&&b.y<2.1){b.vx*=-.25;b.vz*=-.25;b.vy=Math.max(0,b.vy||0)*.3;a.saves=(a.saves||0)+1;recordWorldHearing(s,n,'you blocked the ball');sound(s,'0,0,0','kick',4);Object.assign(s.grid.shots.at(-1),{x:b.x,y:b.y,z:b.z})}
      return
    }
    case 'toss':{
      const slot=p.held?'held':p.heldLeft?'heldLeft':null;a.limit=12
      if(!slot&&!a.done)return fail('My hands are empty')
      const t=whereIs(s,n,a.to)||{x:p.x+Math.sin(p.yaw)*5,z:p.z-Math.cos(p.yaw)*5,y:.5,name:'ahead'}
      if(!a.on&&!face(p,t,dt,k))return
      a.on??=a.t;const u=a.t-a.on,key=slot==='heldLeft'?'left':'hand'
      if(!a.done){
        p[key]=u<.35?k.mix(p[key],k.local(p,.36,1.5,-.16),ease(u/.35)):k.mix(k.local(p,.36,1.5,-.16),k.local(p,.14,1.5,.55),ease(clamp((u-.35)/.15,0,1)))
        if(u<.5)return
        const id=p[slot],b=k.ungrip(s,p,slot),d=clamp(dist(p,t),.8,22),from=p[key],drop=(t.kind==='person'?1.15:t.y||.2)-from.y
        // The throw that lands there. More or less power makes it long or short.
        const arc=(a.lift||38)*rad,q=9.81*d*d/(2*Math.cos(arc)**2*Math.max(.05,d*Math.tan(arc)-drop)),v=Math.min(15,Math.sqrt(q))*(a.power?.6+a.power/125:1)
        Object.assign(b,{x:from.x,y:from.y,z:from.z,vx:Math.sin(p.yaw)*v*Math.cos(arc),vz:-Math.cos(p.yaw)*v*Math.cos(arc),vy:v*Math.sin(arc)});a.done=id
        return
      }
      if(u<1)return
      return end(true,'Threw it to '+t.name)
    }
    case 'operate':return a.machine==='printer'?operatePrinter(s,n,p,a.cmd,end):fail('There is no machine '+a.machine)
    case 'collect':return collectPrint(s,n,p,a,dt,end,k,{face,dist,ease,clamp})
    case 'blocks':{
      a.limit=40+a.list.length*6;const i=a.i??=0,total=a.count??=a.list.length
      if(i>=a.list.length){if(buildingPose(p,a,dt,k))return end(!!a.ok||!a.why,buildResult(a));return}
      const [x,y,z,kind,dir,data]=a.list[i],q=middle(x,y,z),eye={x:p.x,y:p.y+1.45,z:p.z},far=Math.hypot(q.x-eye.x,q.y-eye.y,q.z-eye.z)
      const next=()=>{delete a.piece;a.i++;a.spot=null;a.at=null;a.legs=null;a.tries=0;a.sides=0;a.arm=false}
      if(kind&&cell(s,x,y,z)?.[0]===kind){a.same=(a.same||0)+1;return next()}
      a.piece??={...q,kind,dir,u:0,invalid:!!kind&&!a.force&&!!cell(s,x,y,z)}
      const mine=Math.abs(p.x-q.x)<B/2+.24&&Math.abs(p.z-q.z)<B/2+.24
      // High up only the way on the ground counts. They hand it up as if they had a long arm.
      const wide=Math.hypot(q.x-eye.x,q.z-eye.z),single=total<=3&&q.y<p.y+1.9
      if(!a.arm&&((single?wide>1.02:q.y>eye.y?wide>REACH-1.2:far>REACH-.4)||mine&&kind&&kinds[kind].solid||zone(p)==='in')){
        if(!a.spot){
          const base=Math.atan2(p.x-q.x,p.z-q.z)
          for(const r of single?[.74,1.1,1.7,2.4]:[1.7,2.4,3.1,1.2])for(const o of [0,.6,-.6,1.2,-1.2,2,-2,2.8].map(o=>o+(a.sides||0)*2.1)){const c={x:q.x+Math.sin(base+o)*r,z:q.z+Math.cos(base+o)*r};if(!a.spot&&!k.blocked(s,n,c.x,c.z,0,true))a.spot=c}
          if(!a.spot){a.why='At '+[x,y,z]+' There is no place to stand near it.';if((a.misses??=[]).length<3)a.misses.push(a.why);return next()}
        }
        if(!buildingPose(p,a,dt,k))return
        const there=walk(s,n,p,a,a.spot,single?.16:.35,dt,k,1.8)
        if(there===false){
          // Walled in or blocked: try another side, then reach over from here.
          a.legs=null;a.spot=null;a.tries=0;a.stuck=0
          if((a.sides=(a.sides||0)+1)<3)return
          if(wide>9||zone(p)==='in'){a.why='At '+[x,y,z]+' I could not get near it.';if((a.misses??=[]).length<3)a.misses.push(a.why);return next()}
          a.arm=true;return
        }
        if(!there)return
      }
      const aligned=faceBlock(p,q,dt,k)
      if(a.buildPose)p.hand=a.buildPose
      if(!aligned)return
      lookAt(p,q,dt);p.walk=0;a.at??=a.t
      const t=a.t-a.at,pace=handTime(s,a.list[i],total),u=ease(clamp(t/pace,0,1))
      const ready=buildingPose(p,a,dt,k,q)
      a.piece.u=u
      if(!ready||t<pace)return
      const why=placeByHand(s,n,a,a.list[i])
      // Whatever still hangs in the air, or has somebody in its place, gets a second chance at the end.
      if(kind&&/^It would float|is standing there/.test(why)&&!a.list[i][6]){a.list.push([x,y,z,kind,dir,data,1]);return next()}
      if(why){
        a.why='At '+[x,y,z]+' '+why
        if((a.misses??=[]).length<3)a.misses.push(a.why)
      }else{a.ok=(a.ok||0)+1;const m=s.minds[n]?.mood;if(m)m.create=Math.min(100,m.create+.5)}
      return next()
    }
    case 'forms':{
      // Shapes go up one by one, and whoever builds walks along with them.
      a.limit=60+a.list.length*20;const i=a.i??=0,f=a.list[i]
      if(!f&&a.plan){const m=s.grid.makes.find(m=>m.id===a.make);if(m){m.open=false;m.done=!a.why;s.heavy++}}
      if(!f)return end(!!a.ok||!a.why,(a.ok?'Put up '+a.ok+' of '+(a.count||a.ok)+' shapes':'No shape stands')+(a.why?'. '+a.why:''))
      a.count??=a.list.length
      const next=()=>{a.i++;a.spot=null;a.at=null;a.legs=null;a.tries=0;a.sides=0;a.arm=false}
      // Nobody builds a roof into their own head. Like with blocks, the builder steps out from under it first.
      if(!a.arm&&(distanceTo(f,p)>3.6||zone(p)==='in'||covers(f,p))){
        if(!a.spot){
          const {lo,hi}=frameOf(f),mx=(lo[0]+hi[0])/2,mz=(lo[2]+hi[2])/2,base=Math.atan2(p.x-mx,p.z-mz),r=Math.hypot(hi[0]-lo[0],hi[2]-lo[2])/2+1.1
          for(const e of [0,.8,1.8])for(const o of [0,.5,-.5,1.1,-1.1,1.8,-1.8,2.6,-2.6,PI]){const c={x:mx+Math.sin(base+o+(a.sides||0))*(r+e),z:mz+Math.cos(base+o+(a.sides||0))*(r+e)};if(!a.spot&&!k.blocked(s,n,c.x,c.z,0,true))a.spot=c}
          if(!a.spot){a.why='No place to stand near the '+f.shape;return next()}
        }
        const there=walk(s,n,p,a,a.spot,.4,dt,k,2.4)
        if(there===false){a.legs=null;a.spot=null;a.tries=0;a.stuck=0;if((a.sides=(a.sides||0)+1)<3)return;if(zone(p)==='in'||distanceTo(f,p)>10){a.why='Could not get near the '+f.shape;return next()}a.arm=true;return}
        if(!there)return
      }
      if(dist(p,f)>.3&&!face(p,f,dt,k,9))return
      lookAt(p,f,dt);p.walk=0;a.at??=a.t
      const u=ease(clamp((a.t-a.at)/.34,0,1)),up=clamp(f.y-p.y,.4,1.95);p.crouch=clamp(.9-up,0,.5)*u;k.rest(p)
      p.hand=k.mix(p.hand,k.local(p,.14,up+p.crouch,.5),u);p.left=k.mix(p.left,k.local(p,-.14,up+p.crouch,.5),u)
      if(a.t-a.at<.34)return
      p.crouch=0
      const r=addForm(s,{...f,by:n,make:a.make},formTools(s))
      if(typeof r==='string'){if(/float|standing/.test(r)&&!f.again){a.list.push({...f,again:true});return next()}a.why=f.shape+': '+(r===n+' is standing there.'?'I stand under it myself and found no way out.':r)}
      else{a.ok=(a.ok||0)+1;sound(s,'0,0,0','place',1);Object.assign(s.grid.shots.at(-1),{x:f.x,y:f.y,z:f.z});const m=s.minds[n]?.mood;if(m)m.create=Math.min(100,m.create+1.5)}
      return next()
    }
    case 'unform':{
      a.limit=20;if(a.t<.5){k.rest(p);p.hand=k.mix(p.hand,k.local(p,.2,1.2,.6),ease(a.t/.5));return}
      const gone=a.ids.filter(id=>dropForm(s,id,n)).length;return end(gone>0,gone?'Took '+gone+' shapes away':'There was no such shape')
    }
    case 'label':case 'store':case 'fetch':{
      // Writing on a sign, giving a program to a chip, and using a chest.
      a.limit=60;const indoorBox=a.op!=='label'&&!a.at&&zone(p)==='in',want=a.op==='label'?c=>['sign','chip','display'].includes(c[0]):c=>c[0]==='chest'
      if(!a.at&&!indoorBox){a.at=nearest(s,p,want,60);if(!a.at){if(a.op!=='label')a.home=true;else return fail('There is no sign or chip here')}}
      const inBox=indoorBox||a.home,t=inBox?stations.chest[0]:middle(...a.at)
      if(!inBox&&!want(cell(s,...a.at)||[]))return fail('There is nothing like that at this place')
      if(dist(p,t)>(inBox?.25:1.3)){const there=walk(s,n,p,a,t,inBox?.1:1.2,dt,k,run);if(there===false&&dist(p,t)>2.6)return fail('Could not get there');if(there===undefined)return}
      if(!face(p,inBox?solids.chest:t,dt,k))return
      a.on??=a.t;const u=ease(clamp((a.t-a.on)/.5,0,1));p.crouch=.3*u;k.rest(p);p.hand=k.mix(p.hand,k.local(p,.14,.95+.1*Math.sin(a.t*9),.5),u);p.left=k.mix(p.left,k.local(p,-.14,.95,.5),u)
      if(a.op!=='label'){if(inBox)s.boxOpen=s.time+1.5;else{const c=cell(s,...a.at);if(!c[2]){c[2]=1;touch(s,key(...a.at))}c[5]=Math.round(s.time+3)}}
      if(a.t-a.on<(a.op==='label'?1.6:.9))return
      p.crouch=0;k.rest(p)
      if(a.op==='label'){
        const id=key(...a.at),c=cell(s,...a.at)
        if(c[0]==='chip'){const r=program(s,id,a.name||'Program',a.text,n);return end(r.ok,r.text)}
        ;(s.grid.notes??={})[id]=text(a.text,120);s.noteRev=(s.noteRev||0)+1;return end(true,'It now says “'+text(a.text,120)+'”')
      }
      const r=(a.op==='store'?putIn:takeOut)(s,n,inBox?'egg':key(...a.at),a.what,a.count);k.attach(s,p)
      return end(r.ok,r.text)
    }
    case 'examine':{
      // Close enough to touch it, then every sense tells what it finds.
      const t=whereIs(s,n,a.to);a.limit=60
      if(!t)return fail('I do not know where “'+(a.name||'that')+'” is')
      // Something in the own hand turns along with the body, so there is nothing to walk to or to face.
      const inHand=t.id&&[p.held,p.heldLeft].includes(t.id)
      if(!inHand&&dist(p,t)>Math.max(t.near||.8,.8)+.25){const there=walk(s,n,p,a,t,Math.max(t.near||.8,.75),dt,k,run);if(there===false&&dist(p,t)>(t.near||1)+1.6)return fail('Could not get to it. '+(p.touch||''));if(there===undefined)return}
      if(!inHand&&dist(p,t)>.3&&!face(p,t,dt,k))return
      lookAt(p,t,dt);a.on??=a.t;const u=ease(clamp(Math.min((a.t-a.on)/.5,(2.4-a.t+a.on)/.5),0,1))
      if(t.kind!=='person'){p.hand=k.mix(p.hand,{x:p.x+(t.x-p.x)*Math.min(1,.55/Math.max(.1,dist(p,t))),y:clamp(t.y??1,p.y+.4,p.y+1.7),z:p.z+(t.z-p.z)*Math.min(1,.55/Math.max(.1,dist(p,t)))},u*.9)}
      if(a.t-a.on<2.4)return
      const said=study(s,n,t);feelIt(s,n,'you just touched '+(t.name||'it'))
      return end(true,said)
    }
    case 'cook':{
      const at=stirStation;a.limit=190
      if(p.held||p.heldLeft)return fail('Cooking needs both hands free')
      if(dist(p,at)>.035&&!a.began){const there=walk(s,n,p,a,at,.02,dt,k,run);if(there===false)return fail('Could not get to the kitchen');if(!there)return}
      if(!a.began&&!face(p,stirPot,dt,k))return
      if(!a.began){
        if(s.pot)return fail('Somebody is using the pot')
        const need={};for(const q of a.put)if(!['water','salt','sugar','pepper'].includes(q))need[q]=(need[q]||0)+1
        for(const [q,c] of Object.entries(need)){const fruit=['apple','orange'].includes(q)&&s.items[q]&&!s.items[q].hidden&&!owned(s,q)?1:0;if((s.pantry?.[q]||0)+fruit<c)return fail('There is not enough '+q+' in the kitchen')}
        for(const [q,c] of Object.entries(need))for(let i=0;i<c;i++){if(s.pantry?.[q]>0)s.pantry[q]--;else s.items[q].hidden=s.time+240}
        a.began=a.t;delete a.workElapsed;s.pot={parts:a.put,by:n,at:s.time,seconds:a.seconds,state:'raw'};s.heavy++
      }
      const handDt=k.workDelta(s,n,dt)
      if(a.workElapsed==null)a.workElapsed=Math.max(0,a.t-a.began)
      else a.workElapsed+=handDt
      const t=a.workElapsed
      stir(p,a,t,handDt)
      const heated=heatPot(s.pot,t).seconds
      s.pot.state=cook(a.put,heated).state
      if(t<a.seconds)return
      const r=cook(a.put,heated),name=a.dish||a.put.filter(q=>q!=='water')[0]+' dish',taste=tasteText(r.taste);s.pot=null;s.heavy++
      s.kitchen=[...(s.kitchen||[]),'- '+name+' from '+a.put.join(', ')+', '+a.seconds+' s: '+r.state+', '+taste].slice(-10)
      const id='t'+(s.thingId=(s.thingId||0)+1),food={dish:name,parts:a.put,state:r.state,taste:r.taste,text:taste,hot:s.time+150,fill:Math.min(46,10+a.put.filter(q=>!['water','salt','sugar','pepper'].includes(q)).length*11)}
      const tint={carrot:'#ef8a3a',potato:'#e2cd95',onion:'#e9dcc0',corn:'#f0cf5a',basil:'#7fae62',tomato:'#d8553c',pumpkin:'#e58a35',strawberry:'#d8405a',apple:'#e6d28a',orange:'#f0a03c',lavender:'#9a86c8',sunflower:'#e3c04a',tulip:'#d77ba8'}[a.put.find(q=>!['water','salt','sugar','pepper'].includes(q))]||'#cfe0e4'
      s.things.push({id,name,what:'food: '+a.put.join(', '),by:n,at:round(s.time),on:false,done:3,big:0,does:[],size:'hand',food,x:p.x,y:1,z:p.z,yaw:p.yaw,v:0,parts:[{name:'bowl',shape:'dome',at:[5,1.6,5],size:[7,3.2,7],tilt:[180,0,0],color:'#e9e2d3',moves:'still',axis:'y'},{name:'food',shape:'tube',at:[5,3.1,5],size:[6.4,.7,6.4],tilt:[0,0,0],color:r.state==='burnt'?'#2b2420':tint,moves:'still',axis:'y'},{name:'spoon',shape:'tube',at:[7,4.4,5],size:[.5,5,.5],tilt:[0,0,-38],color:'#b9c1c7',moves:'still',axis:'y'}]})
      s.items[id]={x:p.hand.x,y:p.hand.y,z:p.hand.z,vx:0,vy:0,vz:0};heatDish(s,id);trim(s);s.thingRev=(s.thingRev||0)+1
      if(!p.held)p.held=id;else if(!p.heldLeft)p.heldLeft=id;k.attach(s,p)
      return end(true,'Cooked “'+name+'”. It is '+r.state+' and in my hand now')
    }
    case 'type':{
      const pc=a.pc??=deskPC(s,n),at=deskSpot(pc,s),target=deskSolid(pc,s);a.limit??=60
      if(!at)return fail('No open floor space for '+deskLabel(pc)+'.')
      const seated=p.seated==='computer'&&seatPC(p)
      if(seated&&seated!==pc)return fail('Stand up before moving to '+deskLabel(pc)+'.')
      const who=!seated&&chairUser(s,pc,n)
      if(who)return fail((who==='You'?'The host':who)+' occupies the space at '+deskLabel(pc)+'.')
      if(!seated&&dist(p,at)>.12&&!a.on){const there=walk(s,n,p,a,at,.08,dt,k,run);if(there===false)return fail('Could not get to '+deskLabel(pc)+': '+p.touch);if(!there)return}
      if(!a.on&&!face(p,target,dt,k))return
      if(a.on==null&&s.pcs?.[pc])s.pcs[pc].input='egg'
      a.on??=a.t;const handDt=k.workDelta(s,n,dt)
      if(seated&&a.keyClock===undefined){
        const text=a.script||a.text
        a.keyClock=seatedTypingSource(s,pc,n)||(text?{...seatedTyping(s,n,text),at:s.time-dt+seatedKeyLead}:null)
        if(a.keyClock)a.limit=Math.max(a.limit,a.t+(a.keyClock.at-s.time)+typingLength(a.keyClock)/a.keyClock.rate+1)
      }
      if(a.workElapsed==null)a.workElapsed=Math.max(0,a.t-a.on)
      else a.workElapsed+=handDt
      const t=a.workElapsed,u=Math.min(1,t*3);p.pitch+=clamp(-.3-p.pitch,-dt*2,dt*2)
      if(typeHands(s,n,p,a,k,t,u,handDt)){sound(s,'0,0,0','key',1);Object.assign(s.grid.shots.at(-1),{x:target.x+.02,y:.8,z:target.z})}
      if(a.keyClock?(s.time-a.keyClock.at)*a.keyClock.rate<typingLength(a.keyClock):t<(a.seconds||2)){
        // A long text takes its real time. Only typing that stands still runs out of it.
        if(handDt>0)a.limit=Math.max(a.limit,a.t+5)
        return
      }
      return end(true,'Typed it in')
    }
    case 'scope':{
      const at=stations.telescope[0];a.limit=70
      // A second adjustment starts at the eyepiece. Returning to the
      // approach marker would send the feet back through the tripod.
      if(!a.came&&s.scope?.by===n&&dist(p,pivot)<1.1)a.came=true
      if(!a.came){const there=dist(p,at)<=.14||walk(s,n,p,a,at,.1,dt,k,run);if(there===false&&dist(p,at)>.5)return fail('Could not get to the telescope');if(there===undefined)return;a.came=true}
      const goal=a.to&&whereIs(s,n,a.to),eye=pivot,size=p.size||s.cast?.[n]?.look?.size||1
      if(goal){a.az=((Math.atan2(goal.x-eye.x,eye.z-goal.z)*180/PI)+360)%360;a.alt=Math.atan2((goal.y||0)+.6-eye.y,Math.max(.5,dist(eye,goal)))*180/PI}
      if(!a.on){
        // The sky has moved on while they were thinking. A name is found where it stands now.
        if(!a.found&&!goal){a.found=true;if(s.place)refreshSky(s);const q=inSky(s,a.name);if(q){a.az=q.az;a.alt=q.alt}}
        // The eyepiece is at the far end of the tube, so they walk around it.
        const now=Math.atan2(p.x-eye.x,p.z-eye.z),want=Math.atan2(-Math.sin(a.az*rad),Math.cos(a.az*rad)),gap=wrap(want-now)
        const far=dist(p,eye),feet=stance(a.alt,size).distance,r=Math.abs(gap)>.3?Math.max(.6,far-dt*.5):far+clamp(feet-far,-dt*.5,dt*.5)
        // Adjustments inside the planted stance only shift body weight.
        a.trim??=s.scope?.by===n&&Math.abs(gap)*far<.055&&Math.abs(feet-far)<.035
        if((Math.abs(gap)>.025||Math.abs(feet-far)>.006)&&!a.scopeBlocked){
          const v=now+clamp(gap,-dt*.9,dt*.9),x=eye.x+Math.sin(v)*r,z=eye.z+Math.cos(v)*r
          const hit=k.blocked(s,n,x,z,p.y)
          if(s.people[hit]){a.blocker=hit;return fail(String(msg('Blocked by {obstacle}',{obstacle:hit})))}
          if(hit)a.scopeBlocked=true
          else{k.step?k.step(p,x-p.x,z-p.z):Object.assign(p,{x,z});return}
        }
        if(Math.abs(wrap(a.az*rad-p.yaw))>.025&&!face(p,{x:p.x+Math.sin(a.az*rad),z:p.z-Math.cos(a.az*rad)},dt,k,4))return
      }
      const aim=()=>{if(goal||!a.name||!s.place)return;refreshSky(s);const q=inSky(s,a.name);if(q){a.az=q.az;a.alt=q.alt}}
      if(a.on===undefined){a.on=a.t;aim();if(s.scope)s.scope.ra=undefined}
      const u=ease(clamp((a.t-a.on)/.8,0,1)),q=s.scope??={az:90,alt:20,fov:8}
      const v=1-Math.exp(-dt*3.2);q.az=(q.az+wrap((a.az-q.az)*rad)/rad*v+360)%360;q.alt+=(a.alt-q.alt)*v;q.fov+=(a.fov-q.fov)*v;q.by=n;q.at=s.time;q.name=a.name||''
      // The eye goes to the eyepiece, the hands to the focus knobs. Both follow the tube while it swings.
      const up=1-ease(clamp((a.t-a.on-3.4)/.45,0,1)),w=u*up,q0=stance(q.alt,size),far=dist(p,eye)
      p.crouch=q0.bend*w;p.pitch=q0.pitch*w;a.bow=q0.bow;a.bowed=w;k.rest(p)
      for(const [part,side] of [['hand',1],['left',-1]])if(!(side>0?p.held:p.heldLeft)){
        const h=knob(q.alt,side);p[part]=k.mix(p[part],{...k.local(p,h.side,0,far-h.back),y:p.y+h.y},w)
      }
      if(a.t-a.on<3.85)return
      aim();Object.assign(q,{az:a.az,alt:a.alt,fov:a.fov});p.crouch=0;follow(s)
      const r=goal?null:telescope(s,a.az,a.alt,a.fov)
      return end(true,r&&!r.land?r.text:landView(s,n,eye,a.az,a.alt,a.fov,goal))
    }
    case 'press':{
      let at=a.at;a.limit=60
      if(!at){at=a.at=nearest(s,p,c=>kinds[c[0]].use);if(!at)return fail('There is no switch, button or door nearby')}
      const c=cell(s,...at),q=middle(...at)
      if(!c)return fail('Nothing is there any more')
      if(dist(p,q)>1.15||Math.abs(q.y-p.y)>2.6){const there=walk(s,n,p,a,q,1.05,dt,k,run);if(there===false&&dist(p,q)>2.4)return fail('Could not get to the '+c[0]);if(there===undefined)return}
      if(!face(p,q,dt,k))return
      a.on??=a.t;const u=ease(clamp((a.t-a.on)/.3,0,1));p.hand=k.mix(p.hand,{x:q.x,y:q.y,z:q.z},u*.8)
      if(u<1)return
      const said=press(s,...at);k.rest(p)
      return end(true,said)
    }
    case 'assemble':{
      const r=assembleIndicator(s,n,a.id)
      return end(r.ok,r.text)
    }
    case 'make':{
      const t=a.thing,size=thingSize(t),big=size>.7,length=clamp(2+t.parts.length*.55,3,14);a.limit=length+60
      if(!a.spot){
        // Something big needs room all around, or nobody could ever drive it away.
        const wide=q=>zone(q)==='out'&&!onArena(s,q.x,q.z,size/2)&&[0,1,2,3,4,5,6,7].every(i=>[size*.6,size*.95].every(r=>{const o={x:q.x+Math.sin(i*PI/4)*r,z:q.z+Math.cos(i*PI/4)*r};return zone(o)==='out'&&!k.blocked(s,n,o.x,o.z,0,true)}))
        if(big&&!a.room){
          const from=zone(p)==='out'?p:{x:p.x<0?-5:5,z:14.5}
          for(let i=0;i<220&&!a.room;i++){const r=.55*Math.sqrt(i),q={x:from.x+Math.sin(i*2.4)*r,z:from.z+Math.cos(i*2.4)*r};if(wide(q))a.room=q}
          if(!a.room)return fail('No room for something that big here')
        }
        if(big&&!a.near){const c=size*.5+.75,d=dist(p,a.room);if(d>c+.25||d<c-.35){const u=d>.1?{x:(p.x-a.room.x)/d,z:(p.z-a.room.z)/d}:{x:0,z:1},there=walk(s,n,p,a,{x:a.room.x+u.x*c,z:a.room.z+u.z*c},.2,dt,k);if(there===false)return fail('No way to the free spot for it');if(!there)return}a.near=true;a.spot=a.room;a.begin=a.t}
        // Small things are made on the plate of the machine, when somebody stands at it.
        if(!big&&dist(p,stations.fabricator[0])<.45){
          if(s.grid.fabricator?.tray||s.grid.fabricator?.queue.length||onBed(s))return fail('The printer is occupied. Check its queue and tray.')
          a.plate=true;a.spot={x:solids.fabricator.x,z:solids.fabricator.z};a.begin=a.t}
        else if(!big){
        const q=[0,.7,-.7,1.4,-1.4,2.4,-2.4].map(o=>({x:p.x+Math.sin(p.yaw+o)*(size*.5+.55),z:p.z-Math.cos(p.yaw+o)*(size*.5+.55)})).find(q=>!k.blocked(s,n,q.x,q.z,p.y))
        if(!q)return fail('There is no free spot here for it')
        a.spot=q;a.begin=a.t}
      }
      if(!face(p,a.spot,dt,k))return
      const handDt=k.workDelta(s,n,dt)
      if(a.workElapsed==null)a.workElapsed=Math.max(0,a.t-a.begin)
      else a.workElapsed+=handDt
      const u=clamp(a.workElapsed/length,0,1),wave=Math.sin(a.workElapsed*9)
      p.crouch=big?.1:a.plate?.04:.42*Math.min(1,u*8);k.rest(p)
      p.hand=k.mix(p.hand,k.local(p,.16+.05*wave,.62+p.crouch,.46),1);p.left=k.mix(p.left,k.local(p,-.16+.05*wave,.62+p.crouch,.46),1)
      if(!a.id){
        if(big&&onArena(s,a.spot.x,a.spot.z,size/2))return fail(arenaSpace(s,size))
        s.things??=[]
        const id='t'+(s.thingId=(s.thingId||0)+1);a.id=id
        const row={...t,id,by:n,at:round(s.time),on:false,done:0,big:big?size:0,x:a.spot.x,y:floorAt(s,a.spot.x,a.spot.z,p.y),z:a.spot.z,yaw:p.yaw+PI,...(isMachine(t)?{speedMps:0}:{v:0})}
        s.things.push(row);if(isMachine(t))s.thingRev=(s.thingRev||0)+1;if(!big)s.items[id]={x:row.x,y:a.plate?.76:row.y+.12,z:row.z,vx:0,vy:0,vz:0,...(a.plate?{fixed:s.time+a.limit}:{})}
        trim(s)
      }
      const row=byId(s,a.id);if(!row)return fail('It is gone')
      row.done=Math.max(row.done,(isMachine(t)?Math.floor:Math.ceil)(u*row.parts.length))
      if(u<1)return
      row.done=row.parts.length;p.crouch=0;k.rest(p);s.thingRev=(s.thingRev||0)+1
      if(a.plate){const b=s.items[a.id];delete b.fixed;const full=p.held||p.heldLeft;if(!full)p.held=a.id;else Object.assign(b,{x:p.x-.5,y:.3,z:p.z});if(full)return end(true,'Made “'+row.name+'” ('+row.id+'). It stands on the floor beside me, since I hold the '+(byId(s,full)?.name||full)+(isMachine(row)?bench.untouched(row):''));if(p.held===a.id){k.attach(s,p);return end(true,'Made “'+row.name+'” ('+row.id+'), it is in my hand now'+(isMachine(row)?bench.untouched(row):''))}}
      return end(true,'Made “'+row.name+'” ('+row.id+'), '+(isMachine(row)?'assembled'+bench.untouched(row):big?'big enough to ride':'small enough to hold'))
    }
    case 'drink':{
      const t=byId(s,a.id),why=fountainProblem(t);if(why)return fail(why)
      const q=placeOf(s,t),there=dist(p,q)<=1.5+(t.big||0)*.5||walk(s,n,p,a,q,1+(t.big||0)*.5,dt,k,run)
      if(there===false)return fail('Could not get to the fountain');if(!there)return
      record(s,n,'fountain','drank from the fountain')
      return end(true,'Drank from the fountain')
    }
    case 'fire':{
      if(!a.id){const library=useMadeLibrary(s,n,a.to);if(library)return end(library.ok,library.text)}
      const nearby=!a.id&&!p.held&&!p.heldLeft&&typeof a.to==='string'?whereIs(s,n,a.to):null
      const t=byId(s,a.id)||byId(s,p.held)||byId(s,p.heldLeft)||(p.ride&&byId(s,p.ride))||byId(s,nearby?.id);a.limit=14
      if(!t)return fail('I am not holding or near a gadget')
      const held=[p.held,p.heldLeft].includes(t.id),q=placeOf(s,t)
      if(!held&&p.ride!==t.id&&dist(p,q)>1.5+(t.big||0)*.5){const there=walk(s,n,p,a,q,1+(t.big||0)*.5,dt,k,run);if(there===false)return fail('Could not get to '+t.name);if(!there)return}
      const goal=a.to?whereIs(s,n,a.to):null
      if(goal&&held&&!a.on&&Math.abs(wrap(angle(p,goal)-p.yaw))>.06){face(p,goal,dt,k);return}
      a.on??=a.t;const u=ease(clamp(Math.min((a.t-a.on)/.3,(1.3-(a.t-a.on))/.3),0,1)),side=p.heldLeft===t.id?'left':'right'
      if(held&&goal){const j=aimJoints(p,side,goal);for(const key of Object.keys(j))if(!/Shoulder|Elbow/.test(key))delete j[key];blend(p,{},Object.fromEntries(Object.entries(j).map(([key,v])=>[key,v*u])),1);k.rest(p)}
      else if(!held&&p.ride!==t.id)p.hand=k.mix(p.hand,{x:q.x,y:Math.max(.5,q.y+.3),z:q.z},u*.7)
      if(!a.done&&a.t-a.on>.45){a.done=useThing(s,t,n,goal,k)}
      if(a.t-a.on<1.3)return
      p.joints={};k.rest(p)
      return end(true,a.done)
    }
    case 'ride':{
      const t=byId(s,a.id)||(s.things||[]).find(g=>g.big&&g.name.toLowerCase().includes(String(a.to||'').toLowerCase()));a.limit=60
      if(!t)return fail('There is nothing like that to ride')
      if(!t.big||!t.does.includes('drive')&&!t.does.includes('fly'))return fail(t.name+' cannot carry anybody')
      if(t.vehicle)return board(s,n,p,a,t,dt,end,k,walk)
      if(t.rider&&t.rider!==n)return fail(t.rider+' is already riding it')
      const there=dist(p,t)<=t.big*.5+.75||walk(s,n,p,a,t,t.big*.5+.6,dt,k,run)
      if(there===false)return fail('Could not get to '+t.name)
      if(!there)return
      t.rider=n;p.ride=t.id;p.walk=0
      return end(true,'Sitting on '+t.name)
    }
    case 'drive':{
      const t=byId(s,p.ride);if(!t)return fail('Get on something first')
      if(t.driveOff)return fail(t.name+' is off')
      if(t.vehicle)return navigate(s,n,t,a,end,k,whereIs)
      const goal=whereIs(s,n,a.to);if(!goal)return fail('I do not know where that is')
      const near=Math.max(a.near||0,goal.near||1,t.big*.5+.8);a.limit=120
      const d=dist(t,goal);t.on=true
      if(d<near){t.goal=null;t.v*=.8;if(Math.abs(t.v)<.3){t.v=0;return end(true,'Drove to '+goal.name)}return}
      const free=(x,z)=>!k.blocked(s,n,x,z,0,true)&&zone({x,z})==='out'
      if(!a.way||s.time-(a.planned||0)>3){a.planned=s.time;if(straight(s,n,t,goal,(x,z)=>Math.hypot(x-goal.x,z-goal.z)<near||free(x,z)))a.way=[goal];else{const c=t.big*.36,room=(x,z)=>free(x,z)&&free(x+c,z)&&free(x-c,z)&&free(x,z+c)&&free(x,z-c),from={x:t.x,z:t.z,y:0};let r=plan(s,n,from,goal,near,room,5200,free);if(!r.path)r=plan(s,n,from,goal,near,free);if(!r.path)return fail('No way to drive there');a.way=r.path.length?r.path:[goal]}}
      while(a.way.length>1&&dist(t,a.way[0])<1.3)a.way.shift()
      const to=a.way[0],dy=wrap(angle(t,to)-t.yaw),top=(t.speed||5)*(a.speed||1)
      t.steer=clamp(dy*2,-1,1);t.goalSpeed=clamp(d*.8,1.2,top)*(Math.abs(dy)>.9?.35:1);t.driven=s.time
      // After a bump they back up with the wheel turned the other way, and try a new line.
      if(t.bumped>s.time-.1&&!(a.back>s.time)){a.back=s.time+1.1+.25*((a.backs||0)%3);a.gear=t.v0<0||a.gear<0&&a.backs?1:-1;if((a.backs=(a.backs||0)+1)>9){t.goalSpeed=0;return fail('Something is in the way of '+t.name)}}
      if(a.back>s.time){t.goalSpeed=1.7*a.gear;t.steer=clamp(dy*2,-1,1)*a.gear;if(a.back-s.time<.06){a.way=null;a.back=0}}
      return
    }
    case 'off':{
      const t=byId(s,p.ride);if(t?.vehicle)return board(s,n,p,a,t,dt,end,k,walk)
      p.ride=null
      if(t){t.rider=null;t.goalSpeed=0;for(const o of [PI/2,-PI/2,PI,0]){const q={x:t.x+Math.sin(t.yaw+o)*(t.big*.5+.6),z:t.z-Math.cos(t.yaw+o)*(t.big*.5+.6)};if(!k.blocked(s,n,q.x,q.z,0,true)){p.x=q.x;p.z=q.z;break}}}
      p.y=floorAt(s,p.x,p.z,1);k.rest(p)
      return end(true,'Got off')
    }
    case 'sitdown':{
      const u=ease(clamp(a.t/.98,0,1));p.ground=true;p.crouch=.62*u;p.joints={leftHip:0};k.rest(p)
      if(u===1&&a.t>(a.seconds||.8))return end(true,'Sitting on the ground')
      return
    }
    case 'getup':{const u=ease(clamp(a.t/.69,0,1));p.crouch=.62*(1-u);p.ground=false;k.rest(p);if(u===1)return end(true,'Standing');return}
    case 'climb':{
      const t=a.to&&whereIs(s,n,a.to);a.limit=60
      if(!onLadder(s,p)){const at=nearest(s,p,c=>kinds[c[0]].climb);if(!at)return fail('There is no ladder nearby');const q=middle(at[0],0,at[2]);if(dist(p,q)>.5){const there=walk(s,n,p,a,q,.42,dt,k);if(there===false)return fail('Could not get to the ladder');if(!there)return}p.x=q.x;p.z=q.z}
      if(onLadder(s,p)){p.vy=0;p.y+=dt*1.6;p.air=false;const w=Math.sin(a.t*8);p.hand=k.local(p,.14,1.5+.18*w,.3);p.left=k.local(p,-.14,1.5-.18*w,.3);a.up=true;return}
      if(a.up){k.move(s,n,Math.sin(p.yaw)*.34,-Math.cos(p.yaw)*.34);return end(true,'Climbed up to '+round(p.y)+' m')}
      return
    }
    case 'face':{
      const t=whereIs(s,n,a.to);if(!t)return fail('I do not know where “'+a.to+'” is')
      a.limit=20;const off=wrap(angle(p,t)-p.yaw)
      const mine=['held','heldLeft'].find(k=>p[k]&&p[k]===t.id)
      if(p.seated||p.ground||p.ride||mine){(p.joints??={}).headYaw=clamp(off/rad,-70,70)*ease(clamp(a.t/.4,0,1));k.rest(p)}
      else if(dist(p,t)>.25&&!face(p,t,dt,k))return
      lookAt(p,t,dt)
      if(a.t<(a.seconds||1))return
      if(p.joints)delete p.joints.headYaw
      return end(true,mine?'Looked at '+t.name+' in my '+(mine==='held'?'right':'left')+' hand'+(isMachine(byId(s,t.id))?'. '+study(s,n,t).slice(0,420):''):'Looked at '+t.name)
    }
    case 'handover':{
      // The hand stays out until the other one takes it, or it goes down again.
      const q=s.people[a.to];a.limit=40
      if(!q)return fail('That person is not here')
      a.item??=p.held
      if(a.item&&[q.held,q.heldLeft,q.belt,q.pocket].includes(a.item))return end(true,'Gave the '+(byId(s,a.item)?.name||kindOf(a.item))+' to '+a.to)
      const m=s.minds[a.to]
      if(m&&!a.asked){a.asked=true;(m.asks??=[]).push({from:n,offer:a.item,at:s.time})}
      if(p.offer!==a.to||a.t>(a.seconds||18)){p.offer=null;k.rest(p);return fail(a.to+' did not take it')}
      return
    }
  }
  fail('Unknown step')
}
// What a body step asked for and the body did not do, measured while it ran.
function bodyMissed(p,a){
  const r=a.stepped,asked=Math.min(r?.asked||0,a.frames.reduce((v,f)=>v+Math.hypot(f.step,f.side),0)),name=id=>/^[A-Z]/.test(id)?id:'the '+id,out=[]
  if(r&&r.made<asked*.8)out.push('My step went '+Math.round(100*r.made)+' of '+Math.round(100*asked)+' cm'+(r.by?', '+name(r.by)+' was in the way.':'.'))
  if(a.legStopped)out.push('My '+a.legStopped.side+' leg was stopped by '+name(a.legStopped.by)+'.')
  if(a.legsLeft)out.push('My legs did not do their part, '+(p.ride?'I am riding.':p.recline>.5?'I am lying.':'I am sitting.'))
  return out.map(t=>' '+t).join('')
}
function nearest(s,p,test,far=14){
  let best=null,d=far
  for(const [t,c] of Object.entries(s.grid.cells))if(test(c)){const q=t.split(',').map(Number),m=middle(...q),e=Math.hypot(m.x-p.x,m.z-p.z)+Math.abs(m.y-p.y-1)*.5;if(e<d){d=e;best=q}}
  return best
}
const owned=(s,id)=>Object.values(s.people).some(p=>[p.held,p.heldLeft,p.belt,p.pocket].includes(id))
const itemName=(s,id)=>byId(s,id)?.name||(id==='ball'?'basketball':kindOf(id))
// What anybody can see of a body: how it rests and what is in each hand.
export const posture=(s,q)=>q.asleep?'asleep':q.ride?'riding '+itemName(s,q.ride):q.recline>.5?'lying down':q.ground?'sitting on the ground':
  q.seated?'seated '+(q.seated==='computer'?'at the computer':'on the bench'):q.air?'in the air':'standing'
export const handsText=(s,q)=>[['held','right'],['heldLeft','left']].filter(([k])=>q[k]).map(([k,side])=>'holds '+itemName(s,q[k])+' in the '+side+' hand').join(', ')||'hands empty'
// What somebody finds out when they look closely and touch it. Everything comes from the thing itself.
function study(s,n,t){
  const said=studied(s,n,t),key=t.box||t.kind==='station'&&t.id||t.kind==='board'&&t.id==='wall'&&'tray',rows=key&&lyingOn(s,key)
  return rows?said.replace(/\.$/,'')+'. '+(rows.length?(key==='tray'?'On the tray: ':'On it: ')+rows.map(id=>itemName(s,id)).join(', ')+'.':'Nothing lies on '+(key==='tray'?'the tray.':'it.')):said
}
function studied(s,n,t){
  const imported=t.kind==='thing'&&byId(s,t.id)
  if(imported?.made){
    const item=s.items[t.id]||imported
    const size=item.half.map(v=>(2*v).toFixed(3)).join(' by ')
    return imported.name+' ('+t.id+'), '+imported.appearance+', '+size+' m, '+item.kg.toFixed(3)+' kg.'+
      (imported.madePaint?' Paint '+imported.madePaint+'.':'')+
      (imported.madeSound?' Sound '+imported.madeSound.name+' lasts '+imported.madeSound.duration.toFixed(2)+' s. Use it to play the sound.':'')
  }
  if(t.kind==='thing'){const g=byId(s,t.id);if(isMachine(g)){const d=s.work?.devices?.[g.id],now=d?[...machineFacts(g.parts,d.signals,d.chargeJ),...(d.faults||[]).slice(0,3).map(f=>f.text)]:[];return g.name+' ('+g.id+'), '+g.parts.map(p=>p.id+' '+p.kind).join(', ')+'.'+(now.length?' Right now: '+now.join('. ')+'.':'')}return g.food?g.name+' smells of '+g.food.parts.join(' and ')+', it is '+g.food.state+' and '+(heatPhrase[dishHeat(s,g.id,g.food)]||'lukewarm'):g.name+(g.what?', '+g.what:'')+'. It is made of '+g.parts.length+' parts: '+g.parts.slice(0,10).map(q=>q.name+' ('+q.shape+(q.moves!=='still'?', can '+q.moves:'')+')').join(', ')+'. '+(g.does.length?'It can '+g.does.join(', '):'It does nothing by itself')+(g.does.some(d=>['light','motor','drive','fly'].includes(d))?'. It is '+(g.on?'on':'off')+' now, use '+g.name+' at nothing switches it '+(g.on?'off':'on'):g.does.length?'. use '+g.name+' sets it off':'')}
  if(t.kind==='person'){const q=s.people[t.who],m=s.minds[t.who];return t.name+' is '+posture(s,q)+', '+handsText(s,q)+(q.sense?.wet>.4?', wet from the rain':'')+(q.asleep?'':m?.mood.energy<25?', looks tired':', looks awake')}
  if(t.kind==='item'){const f=foods[t.name];return f?'A real '+t.name+', '+f.feel+', it would taste '+tasteText({...f,feel:''}):'It is '+({ball:'a basketball, pebbled rubber, full of air',football:'a football, stitched leather, firm',pen:'a marker pen with ink in it',eraser:'a soft felt eraser',spray:'a spray can, cold metal, it rattles',block:'a wooden block'}[kindOf(t.id)]||'a small thing')}
  if(t.kind==='make'){const m=s.grid.makes.find(m=>m.id===t.id),count={};let high=0;for(const [k,c] of Object.entries(s.grid.cells)){const [x,y,z]=k.split(',').map(Number);if(x>=m.x&&x<m.x+m.w&&z>=m.z&&z<m.z+m.d){count[c[0]]=(count[c[0]]||0)+1;high=Math.max(high,y+1)}}
    const forms=(s.forms||[]).filter(f=>f.x>=m.x*B&&f.x<=(m.x+m.w)*B&&f.z>=m.z*B&&f.z<=(m.z+m.d)*B);return '“'+m.name+'”'+(m.by?', built by '+m.by:'')+', '+(high*B).toFixed(1)+' m high, of '+(Object.entries(count).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([k,v])=>v+' '+k).join(', ')||'no blocks')+(forms.length?' and '+forms.length+' free shapes':'')}
  const pc=pcForStation(t.id||t.name)
  if(pc){
    const screen=eggDesk(s,pc).screen
    return deskLabel(pc)+'. Its display shows '+(s.pcs?.[pc]?.input==='linux'?'the Arch Linux input.':screen?'“'+text(screen.title,60)+'”.':'the Egg tools.')
  }
  const board={'big board':s,'garden board':s.boards?.garden}[t.id]||{'big board':s,'garden board':s.boards?.garden}[t.name]
  if(board){
    // An empty board after a finished picture is not a lost picture.
    const last=board.lines.length?null:s.gallery.at(-1)
    return 'The '+(t.name||t.id)+'. '+(board.lines.length?'Drawn on it now: '+marksOn(board.lines)+'.':'It is empty.'+
      (last?' The newest finished picture, “'+last.title+'” by '+last.by+', hangs in the gallery. Drawn on it: '+marksOn(last.lines)+'.':''))
  }
  if((t.id||t.name)==='gallery')return 'The gallery. '+(s.gallery.slice(-6).map(g=>'“'+g.title+'” by '+g.by+', drawn on it: '+marksOn(g.lines,8)).join('. ')||'No pictures hang here')+'.'
  return {telescope:'The telescope, cool brass on a wooden stand. It points at the real sky',computer:'The computer. Its screen shows '+(s.screen?'“'+text(s.screen.title,60)+'”':'an empty prompt'),fabricator:'The machine. It makes gadgets, and its flying printer builds designs outside',kitchen:'The kitchen: a stove, a pot, a tap. In the pantry: '+(Object.entries(s.pantry||{}).filter(([,c])=>c>0).map(([k,c])=>c+' '+k).join(', ')||'nothing'),chest:'A wooden chest with iron bands. In it: '+contents(storeAt(s,'egg')),
    piano:'The piano. Its keys are smooth and a little cold',pond:'The water is cold and clear',tarn:'A pond by the olive grove',campfire:'The fire is hot, sparks fly up, better not touch it'}[t.id||t.name]||(t.kind==='furniture'?'The '+t.name:'It is '+t.name)+', solid and real'
}
// What the telescope shows of the land: whatever really stands and happens in that direction.
function landView(s,n,eye,az,alt,fov,goal){
  const seen=[],add=(name,q,r=1)=>{const d=dist(eye,q);if(d<2)return;const off=Math.abs(wrap(Math.atan2(q.x-eye.x,eye.z-q.z)-az*rad))/rad;if(off<fov/2+Math.atan2(r,d)/rad)seen.push([d,name+', '+Math.round(d)+' m away'])}
  for(const [name,q] of Object.entries(worldLandmarks(s)))add('the '+name,q,name==='pond'||name==='tarn'?q.near-.6:1.5)
  for(const m of s.grid.makes)if(m.name)add('“'+m.name+'”'+(m.by?' by '+m.by:''),{x:(m.x+m.w/2)*B,z:(m.z+m.d/2)*B},m.w*B/2)
  for(const w of s.world)add('the model “'+w.name+'”',lots[w.lot],3)
  for(const [who,q] of Object.entries(s.people))if(who!==n&&!q.away&&zone(q)!=='in')add(who+' '+(q.action?'busy there':'standing there'),q,.6)
  for(const t of s.things)if(t.big)add(t.name,t,t.big/2)
  if(s.prints?.length)add('the flying printer at work',s.prints[0])
  seen.sort((a,b)=>a[0]-b[0]);const dark=(s.sky.sun?.alt??20)<-6
  return (goal?'Looking at '+goal.name+'. ':'Looking over the land. ')+(dark?'It is dark, only outlines and lights can be seen. ':'')+(seen.length?'In the field of view: '+seen.slice(0,8).map(r=>r[1]).join('; '):'Only grass, trees and the horizon')+'.'
}
// ---------- Gadgets ----------
const LIMIT=400
function trim(s){while(s.things.length>LIMIT){const i=s.things.findIndex(t=>!isLocked(s,t.id)&&!t.rider&&!t.keep&&!Object.values(s.people).some(p=>[p.held,p.heldLeft,p.belt,p.pocket].includes(t.id)));if(i<0)return;removeThing(s,s.things[i].id)}}
export function removeThing(s,id){
  s.things=(s.things||[]).filter(t=>t.id!==id);delete s.items[id];s.thingRev=(s.thingRev||0)+1
  for(const p of Object.values(s.people)){for(const k of ['held','heldLeft','belt','pocket'])if(p[k]===id)p[k]=null;if(p.ride===id)p.ride=null}
}
// What happens when somebody uses it. Only the powers its maker gave it.
export function useThing(s,t,n,goal,k){
  if(isMachine(t))return (t.madeSound?soundMade(s,t):'')||t.name+' uses its connected controls and chip pins.'
  if(s.items[t.id])delete s.items[t.id].handPlaced
  const switching=t.does.some(d=>['light','motor','drive','fly'].includes(d)),ride=t.big&&t.does.some(d=>d==='drive'||d==='fly')
  if(switching&&t.on){if(ride)Object.assign(t,{driveOff:true,goalSpeed:0,steer:0,keys:false,driven:null,goal:null});t.on=false;s.thingRev=(s.thingRev||0)+1;t.used=(t.used||0)+1;return t.name+' is off'}
  const playback=t.madeSound?soundMade(s,t):''
  const p=s.people[n],q=placeOf(s,t),held=p&&[p.held,p.heldLeft].includes(t.id),yaw=held?p.yaw:t.yaw,from={x:q.x+Math.sin(yaw)*(.2+(t.big||0)*.5),y:q.y+(t.big?t.big*.35:.1),z:q.z-Math.cos(yaw)*(.2+(t.big||0)*.5)}
  const out=[]
  if(playback)out.push(playback)
  for(const power of t.does){
    if(['foam','bubbles','confetti','water'].includes(power)){
      const count={foam:1,bubbles:9,confetti:26,water:12}[power]
      let v={x:Math.sin(yaw)*13,y:1.2,z:-Math.cos(yaw)*13}
      if(goal&&power==='foam'){const dx=goal.x-from.x,dz=goal.z-from.z,d=Math.hypot(dx,dz)||1,time=d/13;v={x:dx/d*13,z:dz/d*13,y:((goal.y??1)-from.y)/Math.max(.1,time)+.5*9.81*.55*time}}
      for(let i=0;i<count;i++){const w=power==='foam'?.012:power==='confetti'?1:.45,r=()=>(k.random(s)-.5)*w,f=power==='foam'?1:power==='water'?.6:.32;dart(s,from,{x:v.x*f+r()*9,y:v.y*f+(power==='foam'?0:1.6)+r()*7,z:v.z*f+r()*9},power==='water'?'drop':power==='bubbles'?'bubble':power,['#ff8a3c','#59b7ff','#ff5d8f','#7ddc7a','#ffd84d'][(i+(s.grid.shotId||0))%5],n)}
      sound(s,'0,0,0',power==='foam'?'pop':power==='bubbles'?'bubble':power==='water'?'splash':'pop',1);Object.assign(s.grid.shots.at(-1),from);out.push(power==='foam'?'It shot a foam ball':'It made '+power)
    }else if(power==='firework'){firework(s,{x:q.x,y:q.y+.3,z:q.z});out.push('A firework went up')}
    else if(power==='tone'){sound(s,'0,0,0','note',t.tone||12);Object.assign(s.grid.shots.at(-1),{x:q.x,y:q.y,z:q.z});out.push('It played a tone')}
    else if(power==='jump'){if(!t.big&&!held){const b=s.items[t.id];b.vy=4.5}out.push('It jumped')}
  }
  if(switching){if(ride){delete t.driveOff;Object.assign(t,{goalSpeed:0,steer:0,keys:false,driven:null})}t.on=true;s.thingRev=(s.thingRev||0)+1;out.push(t.name+' is on')}
  t.used=(t.used||0)+1
  return out.join('. ')||t.name+' does nothing yet'
}
export function extraItems(s){
  const spare={pen2:[-.75,.728,-3.95],pen3:[-6.45,.728,11.738],eraser2:[-6.108,.74,11.494],football:[pitch.x,.11,pitch.z]}
  for(const [id,v] of Object.entries(spare)){homes[id]=v;s.items[id]??={x:v[0],y:v[1],z:v[2]}}
}
// ---------- Once per engine step ----------
export function openTick(s,dt,k){
  tickPhones(s,dt)
  powerStep(s,dt)
  bench.step(s,dt,k)
  vehicleTick(s,dt,k)
  arenaTick(s,dt,k)
  for(const t of s.things||[])if(!isMachine(t)&&!t.vehicle)drive(s,t,dt,k)
  football(s,dt)
  if(s.spilled?.length)spill(s)
  if(s.prints?.length)printStep(s,dt)
  if(s.grid.fabricator)printerStep(s,dt)
  // Lids fall shut again.
  if((s.lids=(s.lids||0)+dt)>1){s.lids=0;for(const id in s.grid.stores||{}){if(id==='egg')continue;const at=id.split(',').map(Number),c=cell(s,...at);if(c?.[2]&&s.time>(c[5]||0)){c[2]=0;touch(s,id)}}}
}
function drive(s,t,dt,k){
  const powered=t.on&&t.does.includes('drive'),fly=t.does.includes('fly')
  if(!t.big){
    // A small one rolls or flies by itself while it is switched on and nobody holds it.
    const b=s.items[t.id];if(!b||!t.on||k.owner(s,t.id))return
    if(powered){t.yaw=wrap(t.yaw+(Math.sin(s.time*.7+t.id.length)*.9)*dt);const v=(t.speed||2)*.5;b.vx=Math.sin(t.yaw)*v;b.vz=-Math.cos(t.yaw)*v;t.px??=b.x;t.pz??=b.z;if((t.check=(t.check||0)+dt)>.5){if(Math.hypot(b.x-t.px,b.z-t.pz)<v*.12)t.yaw=wrap(t.yaw+2.3);t.px=b.x;t.pz=b.z;t.check=0}}
    if(fly){const up=1.6+.3*Math.sin(s.time*1.7),f=floorAt(s,b.x,b.z,b.y);b.vy=clamp((f+up-b.y)*3,-2,2.4)+9.81*dt;t.yaw=wrap(t.yaw+dt*.6);b.vx=Math.sin(t.yaw)*.6;b.vz=-Math.cos(t.yaw)*.6}
    return
  }
  if(!t.on)t.goalSpeed=0
  else if(t.driven<s.time-.2||!t.rider)t.goalSpeed=t.rider&&t.keys?t.goalSpeed:0
  const want=legacySpeed(s,t);t.v+=clamp(want-t.v,-dt*6,dt*3.2)
  if(Math.abs(t.v)>.02){
    t.yaw=wrap(t.yaw+(t.steer||0)*dt*clamp(Math.abs(t.v)*.9,0,2.2)*Math.sign(t.v))
    const x=t.x+Math.sin(t.yaw)*t.v*dt,z=t.z-Math.cos(t.yaw)*t.v*dt,who=t.rider||Object.keys(s.people)[0]
    const nose={x:x+Math.sin(t.yaw)*t.big*.45*Math.sign(t.v),z:z-Math.cos(t.yaw)*t.big*.45*Math.sign(t.v)}
    const wall=zone(nose)!=='out'?'the Egg':k.blocked(s,who,nose.x,nose.z,t.lift>1.5?t.lift:0)
    if(wall){t.bumped=s.time;t.v0=t.v;t.v*=-.2;const hit=s.people[wall];if(hit&&!hit.away)recordWorldHearing(s,wall,t.name+' stopped right in front of you')}
    else{t.x=x;t.z=z;t.turned=(t.turned||0)+t.v*dt}
  }
  const up=fly&&t.on&&t.rider?1.9+.15*Math.sin(s.time*1.4):0;t.lift=(t.lift||0)+clamp(up-(t.lift||0),-dt*1.6,dt*1.2)
  t.y=(t.lift>.02?t.lift:floorAt(s,t.x,t.z,.3))
  if(t.rider){const p=s.people[t.rider];if(!p||p.ride!==t.id)t.rider=null;else{const seat=t.seat||[0,.3,0];p.x=t.x+Math.cos(t.yaw)*seat[0]*t.big+Math.sin(t.yaw)*-seat[2]*t.big;p.z=t.z+Math.sin(t.yaw)*seat[0]*t.big+Math.cos(t.yaw)*seat[2]*t.big;p.y=t.y+seat[1]*t.big;p.yaw=t.yaw;p.crouch=.45;p.vy=0;k.rest(p);p.hand=k.local(p,.18,1.3,.42);p.left=k.local(p,-.18,1.3,.42)}}
}
export const freshSoccer=()=>({red:0,blue:0,goal:null,last:null,teams:{}})
function football(s,dt){
  const b=s.items.football,m=s.soccer
  if(!b||!m)return
  if(m.goal&&s.time-m.goal.at>3.2){m.goal=null;Object.assign(b,{x:pitch.x,y:.13,z:pitch.z,vx:0,vy:0,vz:0})}
  const held=Object.values(s.people).some(p=>[p.held,p.heldLeft,p.belt,p.pocket].includes('football'))
  if(held||m.goal)return
  const x=b.x-pitch.x,z=b.z-pitch.z
  if(Math.abs(x)>pitch.rx&&Math.abs(x)<pitch.rx+1.1&&Math.abs(z)<pitch.goal&&b.y<pitch.bar){
    // The ball in the red goal is a point for blue.
    const side=x<0?'red':'blue';m[side==='red'?'blue':'red']++;m.goal={side,by:m.last?.by||null,at:s.time};b.vx*=.15;b.vz*=.3
    sound(s,'0,0,0','cheer',1);Object.assign(s.grid.shots.at(-1),{x:b.x,y:1,z:b.z})
    for(const [n,q] of Object.entries(s.people))if(s.minds[n]&&dist(q,b)<26)recordWorldHearing(s,n,'goal in the '+side+' goal'+(m.last?.by?' by '+m.last.by:''))
    m.news={side,by:m.last?.by||null,at:round(s.time)}
    return
  }
  // A ball that nobody wants any more rolls back to the middle.
  const lost=(Math.abs(x)>pitch.rx+3||Math.abs(z)>pitch.rz+3||Math.hypot(b.x,b.z)<land.shell+.3)&&!Object.values(s.people).some(p=>!p.away&&dist(p,b)<4)
  m.lost=lost?(m.lost||0)+dt:0
  if(m.lost>12){m.lost=0;Object.assign(b,{x:pitch.x,y:.13,z:pitch.z,vx:0,vy:0,vz:0})}
}
