// Lens choices are full-frame equivalents cropped to 16:9. Distances are
// derived from the height we want to photograph, in metres at the subject.
import {boardSpots,solids,lots,gallerySlots} from './places.js'
import {stirPot} from './motion/stir.js'
import {kindOf,width,depth,h as halfHeight} from './item-spec.js'
import {within,clamp,distance,mix,body,fov,safe,point} from './framing.js'
import {deskPC,deskSolid,eggDesk,stationForPC} from './deskstations.js'

const near=(p,t,r)=>t&&Math.hypot(p.x-t.x,p.z-t.z)<r
const screens=new Set(['computer','code','desk','program','type','workbench','compute'])
export function activity(s,n){
  const p=s.people[n],k=s.minds?.[n]?.doing?.kind,op=p.action?.op
  if(k==='talk'||op==='talk')return 'talk'
  if(near(p,solids.fabricator,1.9)&&(s.fabrication?.queue?.length||s.fabrication?.legacy||s.fabrication?.tray||op==='make'||k==='print'))return 'print'
  const pc=deskPC(s,n)
  if(near(p,deskSolid(pc,s),1.65)&&(p.seated==='computer'||eggDesk(s,pc).desk?.by===n||screens.has(k)||screens.has(op)))return 'computer'
  if(k==='music'||op==='key'||op==='phrase'||s.tune?.by===n&&!s.tune.over){
    const id=s.tune?.instrument||Object.keys(s.instruments||{}).find(id=>s.instruments[id]?.by===n)
    return id==='guitar'||id==='bass'?'guitar':id==='drums'?id:'music'
  }
  if(k==='draw'||op==='stroke'||op==='draw')return 'draw'
  if(['cook','chop','snack'].includes(k)||['cook','chop'].includes(op))return 'cook'
  if(op==='scope'||k==='telescope'||k==='stargaze')return 'stargaze'
  if(k==='invent'||k==='machine')return 'workshop'
  if(['build','site'].includes(k)||['block','place','lay'].includes(op))return 'build'
  if(k==='football'||k==='dance')return k
  if(k==='hoops'||k==='sport')return 'sport'
  if(p.walk)return 'walk'
  return k||op||'rest'
}

const sets={
  draw:['medium','hands','close','paper','bust','shoulder','medium','close'],
  music:['medium','keys','close','above','bust','hands','close','wide'],
  guitar:['medium','strings','close','frets','bust','bridge','medium','wide'],
  drums:['medium','above','close','keys','bust','hands','medium','wide'],
  computer:['medium','close','screen','bust','keys','medium','close','pov'],
  print:['medium','nozzle','close','layers','bust','hands','close','medium'],
  build:['medium','hands','wide','close','crane','bust','medium','close'],
  workshop:['medium','hands','close','above','bust','shoulder','medium','wide'],
  cook:['medium','hands','close','above','bust','shoulder','medium','close'],
  garden:['medium','hands','close','above','bust','shoulder','medium','wide'],
  football:['wide','ball','close','medium','stride','bust','crane','close'],
  dance:['wide','medium','close','stride','bust','crane','medium','close'],
  walk:['medium','close','stride','bust','wide','close','medium','window'],
  sport:['wide','medium','ball','bust','crane'],stargaze:['profile','close','shoulder','wide'],
  write:['shoulder','hands','close','above'],rest:['medium','close','bust','wide','hands','profile','close','window']
}
const details=new Set(['strings','bridge','frets','stride','hands','above','keys','shoulder','paper','screen','pov','nozzle','layers','ball'])
const sizes={close:[.45,79],bust:[.72,64],medium:[1.06,47],profile:[.96,54],wide:[2.28,33],crane:[2.95,29],window:[2.55,35]}
const turns=[.30,-.57,.78,-.87,.64,-.36,.91,-.74,.47,-.92,1.2,-1.26,1.46,-1.51]
const polar=(t,a,d,h)=>[t[0]+d*Math.sin(a),h,t[2]-d*Math.cos(a)]
const bearing=(from,to)=>Math.atan2(to[0]-from[0],from[2]-to[2])
const shift=(t,a,k)=>[t[0]-k*Math.cos(a),t[1],t[2]-k*Math.sin(a)]
function centre(cast){
  if(cast.length===1)return cast[0].eye
  const at=[0,0,0]
  for(const b of cast)for(let i=0;i<3;i++)at[i]+=b.eye[i]/cast.length
  return at
}
// Lower the frame with the supported hips, keeping room for the feet.
const floorCentre=b=>[b.p.x,(b.p.y||0)+.93*b.size-.39*clamp((b.p.crouch||0)/.62,0,1)-.19*(b.p.recline||0),b.p.z]
export const anchor=v=>{
  if(v.mode==='ground')return floorCentre(v.cast[0])
  if(v.detail)return v.target
  if(v.mode==='travel'){
    const p=v.cast[0].p
    return [p.x,p.y||0,p.z]
  }
  return centre(v.cast)
}
const workstations={music:'piano',computer:'computer',cook:'kitchen',drums:'drums',print:'fabricator',scope:'telescope',telescope:'telescope',stargaze:'telescope'}
const workstation=(s,n,k)=>k==='computer'?stationForPC(deskPC(s,n)):workstations[k]
// Frame from the eyes. At a crowded workstation shorten the distance and
// widen the lens together. Crossing the desk must never mean looking down.
function portrait(b,type,angle,variant,aspect,k,near,station){
  const [height,lens]=sizes[type],wide=height>2,standing=b.p.y||0
  const compact=near&&type==='close'&&aspect>=1
  const mm=wide?lens:compact?near===1?63:46:near?near===1?41:36:type==='close'?70:clamp(lens+(variant%3-1)*3,38,67)
  const h=compact?.45:near?(near===1?.73:.57):Math.max(aspect<1?.62:0,height)*b.size
  const d=Math.max(near?1:1.245,h*mm/20.25)
  const lead=clamp(Math.sin(angle-b.look)*.19,-.115,.115)*aspect*h*(wide?.3:aspect<1?.52:1)
  const target=shift(b.eye,angle,lead)
  const drop=wide?b.eye[1]-standing-.87*b.size:type==='close'?.129*h:.171*h
  target[1]-=drop
  const low=standing+1.25,high=standing+1.64
  const eyeLevel=k==='music'?clamp(b.eye[1]+.104,low,high):
    clamp(b.eye[1]+clamp(b.pitch*.19,-.125,.04)-.02*(variant%3),low,high)
  const level=type==='crane'?b.eye[1]+1.48:Math.min(eyeLevel,target[1]+d*.192)
  const pos=polar(b.eye,angle,d,level)
  return {pos,target,mm,cast:[b],type:compact?'bust':near?'medium':type,compact,interview:!wide,station}
}

function ensemble(cast,a,variant,aspect){
  const target=centre(cast),right=[Math.cos(a),Math.sin(a)]
  let width=0,depth=0,drop=0
  for(const b of cast){
    const x=b.eye[0]-target[0],z=b.eye[2]-target[2]
    width=Math.max(width,Math.abs(x*right[0]+z*right[1])+(aspect>=1&&cast.length===2?.412:.38))
    depth=Math.max(depth,Math.abs(x*right[1]-z*right[0]))
    drop=Math.max(drop,Math.abs(b.eye[1]-target[1]))
  }
  const mm=aspect<1?24:clamp((cast.length>2?32:44)+variant%5*2,24,58)
  const h=Math.max((aspect>=1&&cast.length===2?.935:1.03)+2*drop,(aspect<1?2.1:cast.length>2?2.22:2.04)*width/aspect)
  const d=h*mm/20.25+depth
  const pos=polar(target,a,d,clamp(target[1]-.04,(cast[0].p.y||0)+1.25,(cast[0].p.y||0)+1.64))
  target[1]-=Math.min(.68,h*.174)
  return {pos,target,mm,cast,interview:true,type:cast.length>2?'group':'two'}
}

// Work inserts are only eligible when there is something there to see.
function insert(s,b,k,type,turn,aspect){
  const {p,eye,hand,left}=b,handAt=p.heldLeft?left:hand
  let at=handAt,a=b.yaw+Math.PI,h=.34,mm=67,rise=.33,station
  const both=hand&&left&&distance(hand,left)<.86
  if(['hands','above'].includes(type)&&k==='cook'&&p.action?.began!=null&&near(p,stirPot,.9)){
    // The vessel is fixed. Chasing the circling wrist at this distance
    // cuts the handle out of the frame on every second revolution.
    const target=[stirPot.x,stirPot.y+.155,stirPot.z]
    const pos=polar(target,p.yaw+turn*.42,.88,stirPot.y+(type==='above'?.62:.46))
    return {type,pos,target,mm:41,cast:[],detail:true,station:'kitchen',counter:true,turn}
  }
  if(type==='stride'){
    if(!p.walk&&k!=='football'&&k!=='dance')return
    at=[p.x,(p.y||0)+.23,p.z];a=p.yaw+Math.sign(turn)*1.08;h=Math.max(.66,1/aspect);mm=45;rise=.12
  }else if(k==='guitar'){
    if(!both)return
    at=type==='frets'?left:type==='strings'?mix(hand,left,.46):hand
    h=type==='strings'?Math.max(.49,(distance(hand,left)+.25)/aspect):.28
    a=p.yaw+Math.sign(turn)*.45;rise=1.34;mm=38
  }else if(type==='hands'||type==='keys'||type==='above'){
    if(!at)return
    if(k==='music'||k==='computer'||type==='above'){
      if(both){at=mix(hand,left,.5);h=Math.max(h,(distance(hand,left)+.22)/aspect)}
      if(k==='music'&&near(p,solids.piano,1.4))station='piano'
      if(k==='computer')station=workstation(s,b.n,k)
    }
    if(k==='cook'&&near(p,solids.kitchen,1.4))station='kitchen'
    if(k==='garden'&&near(p,solids.garden,1.6))station='garden'
    if(type==='above')rise=1.28
    else if(type==='keys'){a+=Math.sign(turn)*1.13;rise=.55;mm=47}
    else if(k==='draw')a+=Math.sign(turn)*1.24
    else a+=Math.PI*.78
    const id=p.heldLeft||p.held
    if(id){
      const span=2*Math.max(width[id]||0,depth[id]||0,halfHeight[id]||0)
      h=Math.max(.234,span*1.9,(span+.15)/aspect)
      mm=clamp(14/h,28,65)
      a=p.yaw+Math.sign(turn)*(k==='draw'?1.96:id==='block'?2.77:1.76)
      rise=type==='above'?1.32:k==='draw'?.14:id==='block'?1.2:.65
    }
    if(k==='cook'){a=p.yaw+1.5;rise=type==='above'?1.32:.79;mm=45;at=handAt}
    if(k==='garden'||k==='drums'){
      a=p.yaw+Math.sign(turn)*1.83;rise=type==='above'?1.46:.86
      h=k==='garden'?.29:type==='above'?.46:.3;mm=k==='garden'?51:40
      if(k==='drums'&&type!=='above'){
        a=p.yaw+Math.sign(turn)*1.25;rise=type==='hands'?1.31:.89;mm=47
      }
    }
    if(k==='print'){if(!p.held&&!s.fabrication?.tray)return;station='fabricator';a=p.yaw+1.52;rise=.49;h=.32;mm=43}
    if(k==='rest'&&!(p.seated||p.ground||p.held||p.heldLeft))return
  }else if(type==='ball'){
    const ball=s.items?.football||s.items?.ball
    if(!ball||ball.hidden||!near(p,ball,3))return
    at=point(ball);h=.62;mm=41;rise=.23;a=p.yaw+1.2
  }else if(['workshop','garden','cook'].includes(k)&&handAt){
    at=handAt;h=.92;mm=35
  }else if(k==='build'&&handAt){
    at=[handAt[0]+.48*Math.sin(b.yaw),handAt[1],handAt[2]-.48*Math.cos(b.yaw)]
    h=1.42;mm=37
  }else if(k==='draw'){
    const t=boardSpots.find(q=>near(p,q,2.6))
    if(!t||type==='paper'&&!(s.sheets?.[t.id]||s.lines)?.length)return
    a=Math.PI+t.yaw
    at=[t.x-.09*Math.sin(t.yaw),1.58,t.z+.09*Math.cos(t.yaw)]
    if(type==='paper'){h=Math.max(2.44,4.4/aspect);mm=29;rise=.05}
    else{if(hand)at=mix(at,hand,.55);h=1.36;mm=38}
  }else if(k==='computer'){
    const target=deskSolid(deskPC(s,b.n),s)
    if(!target)return
    at=[target.x-.1546,1.105,target.z];a=Math.PI/2
    h=type==='screen'?Math.max(.56,.93/aspect):.86
    mm=type==='screen'?24:45;rise=type==='screen'?.06:.36;station=workstation(s,b.n,k)
  }else if(k==='print'){
    const m=s.fabrication,tray=m?.tray
    if(!tray&&!m?.queue?.length&&!m?.legacy)return
    at=[solids.fabricator.x-(tray?.22:0),tray?.82:type==='nozzle'?1.214:1.17,solids.fabricator.z]
    a=-Math.PI/2;h=type==='nozzle'?.42:.56;mm=34;rise=.08;station='fabricator'
  }else if(k==='stargaze'){at=[5.6,1.34,-.75];station='telescope';h=1.1}
  if(!at||!at.every(Number.isFinite))return
  const block=kindOf(p.heldLeft||p.held)==='block'&&type==='hands'
  let offset
  if(block){
    // A carried block rests above the hand. Leave the palm below its base.
    const lift=p.motor?.[p.heldLeft?'left':'right']?.gripHeight??halfHeight.block
    const dx=at[0]-p.x,dz=at[2]-p.z,reach=Math.hypot(dx,dz)||1
    const bench=k==='workshop',lead=aspect<1?0:bench?.18:.198
    const low=Math.abs(turn)<1.25
    offset=[lead*dx/reach,lift+(low?.045:-.025),lead*dz/reach]
    at=at.map((x,i)=>x+offset[i])
    h=Math.max(width.block*4.1,.56/aspect);mm=aspect<1?32:bench?40:30
    a=Math.atan2(-dx,dz)+(p.heldLeft?1:-1)*((bench?1.29:1.04)+turn*.14)
    rise=low?-.29:.09
  }
  if(k==='guitar'&&type!=='frets'){
    // The soundboard projects beyond the palm. Look across its surface.
    offset=[.07*Math.sin(p.yaw),0,-.07*Math.cos(p.yaw)]
    at=at.map((x,i)=>x+offset[i])
    a=p.yaw+Math.sign(turn)*(1.16+Math.abs(turn)*.17)
    rise=type==='strings'?.47:.2;mm=52;h=type==='strings'?.34:.24
  }
  if(k==='music'&&type==='above'){
    // Look back over the key bed. From behind, the crown hides the keys.
    a=p.yaw+Math.sign(turn)*1.24;rise=1.05;h=Math.max(h,.56);mm=40
  }
  const pov=type==='pov',shoulder=type==='shoulder'
  const d=h*mm/20.25
  if(shoulder||pov)a=bearing(at,eye)
  const swing=block||k==='guitar'?0:shoulder?Math.sign(turn)*(.43+Math.abs(turn)*.15):turn*(type==='screen'||type==='paper'?.38:.6)
  const pos=pov?mix(eye,at,Math.min(.42,.21/distance(eye,at))):polar(at,a+swing,d*Math.cos(rise),at[1]+d*Math.sin(rise))
  if(pov)mm=27
  if(shoulder)pos[1]=eye[1]+.19
  return {type,pos,target:at,mm,cast:[],detail:true,pov,station,turn,offset,both:both&&(k==='music'||k==='computer'||type==='above'&&k!=='cook'),hand:['keys','above','hands','strings','bridge','frets'].includes(type),finger:type==='frets',stride:type==='stride'}
}

// A queued mark can be over a second old when the word ends. Rebuild
// the contact from the current hand, keeping the selected side and lens.
export function refresh(s,v){
  if(!v.name||!s.people[v.name]||v.type==='gallery'||v.type==='valley')return v
  if(v.detail){
    const q=insert(s,body(s,v.name),v.k,v.type,v.turn,v.aspect)
    return q&&{...v,...q,fov:fov(q.mm)}
  }
  if(!v.cast.length)return v
  const cast=v.cast.map(b=>s.people[b.n]&&body(s,b.n))
  if(cast.some(b=>!b))return
  const before=centre(v.cast),after=centre(cast)
  const shift=p=>p.map((x,i)=>x+after[i]-before[i])
  return {...v,cast,pos:shift(v.pos),target:shift(v.target)}
}

export function reveal(s,e,aspect=16/9){
  const g=e.kind==='gallery',t=g?gallerySlots[s.gallery?.at(-1)?.slot]:lots[e.lot]
  if(!t)return
  const target=[t.x,g?t.y-.05:2.4,t.z],a=Math.atan2(-t.x,t.z)
  const upright=aspect<1
  const ranges=g?(upright?[2.95,2.72,3.26]:[1.44,1.17,1.65]):[upright?21:13]
  for(const range of ranges)for(const turn of [0,.28,-.28,.5,-.5,.8,-.8,1,-1,1.15,-1.15,1.7,-1.7,Math.PI]){
    const pos=polar(target,a+turn,range,g?1.88:5.85)
    const v={type:g?'gallery':'valley',room:g,cast:[],target,pos,aspect,mm:upright?24:g?clamp(range*19,24,32):29,detail:true,name:e.who,station:g?null:e.lot}
    if(safe(s,v))return v
  }
}

// Repetition is measured in physical framing, independent of the label.
export function angleKey(v){
  const a=bearing(v.target,v.pos),d=distance(v.target,v.pos)
  return [v.name||'',Math.round((a+Math.PI)*12/Math.PI)%24,Math.round((v.pos[1]-v.target[1])/d*5),Math.round(Math.log2(d/v.mm)*2)].join('/')
}
// A greeting is one shared movement. Keep the axis tied to the same pair
// even if the other participant becomes the director's current speaker.
export function coverage(s,n){
  const p=s.people[n],a=p?.action
  if(a?.op==='greet'&&s.people[a.to]?.action?.to===n)return 'paired'
  const fight=s.arena?.match
  if(fight?.game==='boxing'&&fight.phase==='play'&&fight.players.includes(n))return 'sparring'
  if(a?.op==='walk'||a?.op==='go'&&a.run)return 'travel'
  if(p?.ground||a?.op==='sitdown'||a?.op==='lie')return 'ground'
}

function* movingViews(s,b,mode,aspect,room){
  const p=b.p,name=b.n
  const other=mode==='sparring'?s.arena.match.players.find(k=>k!==name):mode==='paired'?p.action.to:null
  const cast=other?[b,body(s,other)].sort((a,b)=>a.n.localeCompare(b.n)):[b]
  const two=cast.length===2
  const angle=two?bearing(point(cast[0].p),point(cast[1].p)):p.yaw
  const target=two?centre(cast):mode==='ground'?floorCentre(b):[p.x,(p.y||0)+.93*b.size,p.z]
  if(two)target[1]=(cast[0].p.y+cast[1].p.y)*.5+.915*Math.max(cast[0].size,cast[1].size)
  const height=two?Math.max(2.03*Math.max(cast[0].size,cast[1].size),1.76/aspect):mode==='travel'?2.07*b.size:2.26*b.size
  const mm=two?30:mode==='ground'?35:27
  const views=mode==='ground'?[.79,-.79,.61,-.61,1.32,-1.32,1.57,-1.57]:mode==='sparring'?[1.06,-1.07,1.26,-1.25,1.5,-1.5]:p.action?.kind==='hug'?[2.10,-1.03,-1.3,1.32,1.57,-1.57]:p.action?.kind==='shoulder touch'?[1.94,-1.21,1.55,-1.57]:[1.57,-1.57,1.32,-1.32,1.79,-1.79,1.06,-1.06]
  for(const turn of views){
    const lift=two?(p.action?.kind==='hug'?.26:.07):mode==='ground'?.43:.045
    const pos=polar(target,angle+turn,height*mm/20.25,target[1]+lift)
    yield {name,mode,cast,room,target,pos,mm,aspect,fov:fov(mm),type:two?'two':'wide'}
  }
}

export function* candidates(s,o){
  const {name,k,group,axis,index,variant,aspect}=o,b=body(s,name)
  const roll=sets[k]||sets.rest,room=within(b.p)
  const mode=coverage(s,name)
  if(mode)yield* movingViews(s,b,mode,aspect,room)
  const want=o.want||roll[index%roll.length]
  const cast=group.map(n=>body(s,n)),pair=cast.length>=2
  const base=pair?bearing(cast[0].eye,cast[1].eye)+Math.PI/2:0
  const sign=(variant%2?1:-1)*(s.sky?.hour>=17&&s.sky.hour<20?-1:1)
  const faces=['medium','close','bust','profile']
  const workers=cast.filter(q=>workstations[activity(s,q.n)]),station=workstation(s,name,k)
  const order=[...new Set([want,'bust','close','medium','wide'])]
  // The gap between the planter and the glass gives a kitchen camera
  // room for the face, the spoon hand and the lip of the pot.
  if(k==='cook'&&b.p.action?.began!=null&&near(b.p,stirPot,.9)&&['medium','bust','profile','reverse','close'].includes(want)){
    const target=[stirPot.x+.004,b.eye[1]-(aspect<1?.188:.221),stirPot.z-.147]
    for(const lateral of [.761,.71,.65]){
      const pos=[stirPot.x-lateral,clamp(b.eye[1]-(aspect<1?.24:.31),1.26,1.48),stirPot.z+1.00]
      yield {pos,target,cast:[b],name,k,room,axis,aspect,mm:35,fov:fov(35),type:'medium',station:'kitchen',interview:true,counter:true}
    }
  }
  // At the edge of the glass, the normal two-shot may place the lens
  // outside. Try a compact two-shot across the worktop before singles.
  if(want==='two'&&workers.length===1&&cast.length===2&&aspect>=1){
    const worker=workers[0],at=centre(cast),station=workstation(s,worker.n,activity(s,worker.n))
    // Share the counter on the listener's side. Aim below their eye
    // midpoint so the spoon, pot rim and both expressions stay together.
    if(station==='kitchen'&&near(worker.p,stirPot,.9)){
      for(const lift of [.305,.204]){
        const pos=[stirPot.x-.756,clamp(worker.eye[1]-lift,1.26,1.49),stirPot.z+.993]
        const target=[at[0]+.102,worker.eye[1]-.211,at[2]+.1]
        yield {pos,target,room,cast,name,axis,k,station,aspect,mm:35,fov:fov(35),type:'two',interview:true}
      }
    }
    const target=at.slice();target[1]-=.119
    for(const turn of [.23,-.23,.16,-.16,0,.36,-.36]){
      for(const d of [1.51,1.26,1.12]){
        const pos=polar(at,worker.yaw+turn,d,clamp(at[1]-.09,1.25,1.63))
        if(Math.cos(bearing(b.eye,pos)-b.yaw)<.51)continue
        yield {pos,target,room,cast,name,axis,k,station,aspect,mm:35,fov:fov(35),type:'two',interview:true}
      }
    }
  }
  // Exhaust the front arc before accepting a profile behind a work surface.
  for(const type of order){
    for(let i=0;i<turns.length;i++){
      const turn=turns[i]*sign
      if(i>=10&&faces.includes(type)&&type!=='medium')break
      if(aspect<1&&type==='two'&&cast.length>2)break
      // Let the listener live just off lens in a conversational close-up.
      const offAxis=pair&&type==='close'&&Math.abs(turn)<.4
      let angle=b.yaw+(offAxis?.51*Math.sign(turn):turn)
      if(type==='window')angle=b.look+Math.PI-turn*.72
      if(k==='build'&&(type==='wide'||type==='crane')){
        // See across the work plane. New courses then grow beside the
        // builder instead of rising between the builder and the lens.
        angle=b.yaw+sign*[2.6,-2.6,2.36,-2.36,2.22,-2.22][i%6]
      }

      let v
      if(type==='two'&&pair){
        const a=base+((i+Number(cast.length>2))%2?0:Math.PI)+(aspect<1?[1.05,-1.05,.94,-.94,1.18,-1.18,.8]:[0,.2,-.2,.42,-.42,.57,-.57])[i>>1]
        v=ensemble(cast,a,variant,aspect)
        // Establish on the side from which the work and the speaker are
        // visible. A kitchen island can leave only a single clean mark.
        if(aspect<1&&workers.length&&cast.some(q=>Math.cos(bearing(q.eye,v.pos)-q.yaw)<.12))continue
        if(aspect>=1&&cast.length===2){
          if(Math.cos(bearing(b.eye,v.pos)-b.yaw)<.5&&
             cast.some(q=>Math.cos(bearing(q.eye,v.pos)-q.yaw)<.17))continue
          if(workers.some(q=>Math.cos(bearing(q.eye,v.pos)-q.yaw)<.36))continue
        }
      }else if(type==='reverse'&&pair){
        const other=cast.filter(p=>p.n!==name).sort((l,r)=>distance(l.eye,b.eye)-distance(r.eye,b.eye))[0],a=bearing(b.eye,other.eye)+Math.sign(turn)*(.285+.091*Math.abs(turn))
        if(Math.cos(a-b.yaw)<.51)continue
        const d=distance(b.eye,other.eye)+1.04
        const pos=polar(b.eye,a,d,clamp(other.eye[1]-.03,(b.p.y||0)+1.25,(b.p.y||0)+1.64))
        const target=shift(b.eye,a,.145*Math.sign(turn));target[1]-=.16
        v={type,pos,target,cast:[b],interview:true,mm:clamp(d*20.25/.795,42,70)}
      }else if(details.has(type)){
        v=insert(s,b,k,type,turn,aspect)
        if(!v)break
      }else if(sizes[type]){
        v=portrait(b,type,angle,variant,aspect,k,0,station)
        if(k==='build'&&(type==='wide'||type==='crane')){
          v.target[0]+=.51*Math.sin(b.yaw);v.target[2]-=.51*Math.cos(b.yaw)
        }
      }else break
      v={...v,name,room,axis,k,aspect,soft:o.soft,fov:fov(v.mm)}
      yield v
      if(faces.includes(type)&&(workstations[k]||k==='draw'||Math.hypot(b.eye[0],b.eye[2])>4.6)){
        for(const near of [1,2]){
          const q=portrait(b,type,angle,variant,aspect,k,near,station)
          yield {...v,...q,fov:fov(q.mm)}
        }
      }
      if(pair&&group.length>2&&faces.includes(type)&&i<10){
        const pos=v.pos.slice()
        pos[1]-=distance(v.pos,v.target)*.185
        yield {...v,pos}
      }
    }
  }
}

// Move inside obstructions before raising the lens. Keep the same line.
export function refuge(s,name,axis,aspect=16/9){
  const b=body(s,name),room=within(b.p)
  // Overlapping snapshots have no clean single. Establish the space from
  // above until the pair separates, without trying to focus one face.
  const overhead=Object.entries(s.people).some(([n,p])=>n!==name&&!p.away&&!p.hidden&&near(p,b.p,.285))
  const station=workstation(s,name,activity(s,name))
  for(const [d,lift] of overhead?[[1.27,1.75]]:[[1.24,0],[1.04,-.085],[.94,.085]])for(let i=0;i<32;i++){
    const a=b.yaw+(i%2?-1:1)*Math.ceil(i/2)*Math.PI/16
    const pos=polar(b.eye,a,d,Math.min(room?3.68:Infinity,b.eye[1]+lift))
    const target=b.eye.slice();target[1]-=overhead?.22:.097
    const v={pos,target,room,cast:[b],name,axis,aspect,station,type:overhead?'wide':'medium',mm:overhead?25:36,overhead,interview:!overhead}
    if(safe(s,v))return v
  }
}
