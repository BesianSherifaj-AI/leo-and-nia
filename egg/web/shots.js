// Lens choices are full-frame equivalents cropped to 16:9. Distances are
// derived from the height we want to photograph, in metres at the subject.
import {boardSpots,solids,lots,gallerySlots} from './places.js'
import {kindOf,width,depth,h as halfHeight} from './item-spec.js'
import {within,clamp,distance,mix,body,fov,safe,point} from './framing.js'

const near=(p,t,r)=>t&&Math.hypot(p.x-t.x,p.z-t.z)<r
const screens=new Set(['computer','code','desk','program','type','workbench','compute'])
export function activity(s,n){
  const p=s.people[n],k=s.minds?.[n]?.doing?.kind,op=p.action?.op
  if(k==='talk'||op==='talk')return 'talk'
  if(near(p,solids.fabricator,1.9)&&(s.fabrication?.queue?.length||s.fabrication?.legacy||s.fabrication?.tray||op==='make'||k==='print'))return 'print'
  if(near(p,solids.computer,1.65)&&(s.desk?.by===n||screens.has(k)||screens.has(op)))return 'computer'
  if(k==='music'||op==='key'||op==='phrase'||s.tune?.by===n&&!s.tune.over){
    const id=s.tune?.instrument||Object.keys(s.instruments||{}).find(id=>s.instruments[id]?.by===n)
    return id==='guitar'||id==='bass'?'guitar':id==='drums'?id:'music'
  }
  if(k==='draw'||op==='stroke'||op==='draw')return 'draw'
  if(['cook','chop','snack'].includes(k)||['cook','chop'].includes(op))return 'cook'
  if(k==='invent'||k==='machine')return 'workshop'
  if(['build','site'].includes(k)||['block','place','lay'].includes(op))return 'build'
  if(k==='football'||k==='dance')return k
  if(k==='hoops'||k==='sport')return 'sport'
  if(p.walk)return 'walk'
  return k||op||'rest'
}

const sets={
  draw:['shoulder','close','hands','bust','paper','medium','close','hands'],
  music:['medium','keys','close','above','bust','hands','close','wide'],
  guitar:['medium','strings','close','frets','bust','bridge','medium','wide'],
  drums:['medium','above','close','keys','bust','hands','medium','wide'],
  computer:['shoulder','close','screen','bust','keys','medium','close','pov'],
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
function workCentre(b,k){
  const p=b.p,u=k==='draw'?.29:.35
  return [p.x+Math.sin(p.yaw)*u,b.eye[1]-(k==='draw'?.28:.32),p.z-Math.cos(p.yaw)*u]
}
// Lower the frame with the supported hips, keeping room for the feet.
const floorCentre=b=>[b.p.x,(b.p.y||0)+.93*b.size-.39*clamp((b.p.crouch||0)/.62,0,1)-.19*(b.p.recline||0),b.p.z]
export const anchor=v=>{
  if(v.mode==='ground')return floorCentre(v.cast[0])
  if(v.workPlane)return workCentre(v.cast[0],v.k)
  if(v.detail)return v.target
  if(v.mode==='travel'){
    const p=v.cast[0].p
    return [p.x,p.y||0,p.z]
  }
  return centre(v.cast)
}
function portrait(b,type,angle,variant,aspect,k){
  const [height,lens]=sizes[type],wide=height>2
  const upright=aspect<1
  const tight=!wide&&['computer','print','music','drums','draw','cook','build'].includes(k)
  const h=(upright&&!wide?Math.max(.62,height):tight&&type==='close'?.394:tight&&type==='bust'?.51:height)*b.size
  const mm=tight?(upright?{close:42,bust:37,profile:28,medium:25}:{close:70,bust:52,profile:28,medium:25})[type]:clamp(lens+(variant%4-1)*3,24,85)
  const edge=tight&&(k==='drums'||k==='cook')
  const d=edge?(k==='cook'?.83:.91):tight&&k==='music'?1.14:Math.max(1.245,h*mm/20.25)
  const lift=edge?(k==='cook'?.5:.24):k==='music'?.62:k==='computer'?.27:k==='print'?.395:clamp(b.pitch*d*.43,-.32,.18)
  const pos=polar(b.eye,angle,d,b.eye[1]+(type==='crane'?1.48:wide?.36:lift+((variant%5)-2)*.026))
  const lead=clamp(Math.sin(angle-b.look)*.29,-.148,.148)*aspect*h*(wide?.3:aspect<1?.56:1)
  const target=shift(b.eye,angle,lead)
  target[1]-=wide?b.eye[1]-(b.p.y||0)-.87*b.size:upright?.18*h:type==='close'?.103*h:.165*h
  if(!upright&&tight&&type==='bust')target[1]+=.027
  if(!wide&&type!=='close'&&type!=='bust'){
    // Leave enough of the forearm in the picture when a hand rises.
    const hand=b.p.heldLeft?b.left:b.hand
    if(hand&&hand[1]>b.eye[1]-.92&&hand[1]<b.eye[1])target[1]=Math.max(b.eye[1]-.28*h,Math.min(target[1],hand[1]+h*.39))
  }
  if(edge){
    target[1]=b.eye[1]-.12
    return {pos,target,mm:variant%2?31:25,cast:[b],type:'medium'}
  }
  return {pos,target,mm,cast:[b],type:type==='close'&&mm<70?'bust':type}
}

function ensemble(cast,a,variant,aspect){
  const target=centre(cast),right=[Math.cos(a),Math.sin(a)]
  let width=0,depth=0,drop=0
  for(const b of cast){
    const x=b.eye[0]-target[0],z=b.eye[2]-target[2]
    width=Math.max(width,Math.abs(x*right[0]+z*right[1])+.38)
    depth=Math.max(depth,Math.abs(x*right[1]-z*right[0]))
    drop=Math.max(drop,Math.abs(b.eye[1]-target[1]))
  }
  const mm=aspect<1?24:clamp((cast.length>2?32:44)+variant%5*2,24,58)
  const h=Math.max(1.03+2*drop,(aspect<1?2.1:cast.length>2?2.22:2.45)*width/aspect)
  const d=h*mm/20.25+depth
  const pos=polar(target,a,d,target[1]+(cast.length>2?.48:.075))
  target[1]-=Math.min(.68,h*.205)
  return {pos,target,mm,cast,type:cast.length>2?'group':'two'}
}

// Work inserts are only eligible when there is something there to see.
function insert(s,b,k,type,turn,aspect){
  const {p,eye,hand,left}=b,handAt=p.heldLeft?left:hand
  let at=handAt,a=b.yaw+Math.PI,h=.34,mm=67,rise=.33,station
  const both=hand&&left&&distance(hand,left)<.86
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
      if(k==='computer')station='computer'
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
    at=[solids.computer.x-.1546,1.105,solids.computer.z];a=Math.PI/2
    h=type==='screen'?Math.max(.56,.93/aspect):.86
    mm=type==='screen'?24:45;rise=type==='screen'?.06:.36;station='computer'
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
  const mm=two?30:27
  const views=mode==='sparring'?[1.06,-1.07,1.26,-1.25,1.5,-1.5]:p.action?.kind==='hug'?[2.10,-1.03,-1.3,1.32,1.57,-1.57]:p.action?.kind==='shoulder touch'?[1.94,-1.21,1.55,-1.57]:[1.57,-1.57,1.32,-1.32,1.79,-1.79,1.06,-1.06]
  for(const turn of views){
    const lift=two?(p.action?.kind==='hug'?.26:.07):mode==='ground'?.59:.045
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
  // At a bench or board show the working triangle from the side before
  // considering isolated portraits. The hands stay clear of the near head.
  if(b.p.motor?.right&&['draw','music','drums','computer','cook'].includes(k)&&(k==='draw'||!['keys','paper','above','hands','screen'].includes(want))){
    const station=({music:'piano',computer:'computer',cook:'kitchen',drums:'drums'})[k]
    const angles=k==='draw'?[2.4,2.54,2.33,-2.35,-2.56]:k==='computer'?[-2.17,-1.93,-1.66,1.8]:
      k==='music'?[-1.62,1.74,-2.14,2.24]:k==='cook'?[1.7,-1.69,2.11,-2.12]:[-1.71,-1.93,-2.12,1.63,2.14,-2.4]
    const h=k==='draw'?1.46:k==='cook'||k==='computer'?1.21:1.43,mm=k==='music'?30:24
    for(const angle of angles){
      const target=workCentre(b,k)
      const pos=polar(target,b.p.yaw+angle,h*mm/20.25,target[1]+(k==='draw'?.63:k==='computer'?1.07:k==='cook'?.49:k==='music'?1.14:.66))
      yield {name,k,room,aspect,cast:[b],pos,target,station,mm,fov:fov(mm),type:'medium',soft:true,workPlane:true}
    }
  }
  const cast=group.map(n=>body(s,n)),pair=cast.length>=2
  const base=pair?bearing(cast[0].eye,cast[1].eye)+Math.PI/2:0
  const sign=(variant%2?1:-1)*(s.sky?.hour>=17&&s.sky.hour<20?-1:1)
  const faces=['medium','close','bust','profile']
  const order=[...new Set([want,'bust','close','medium','wide'])]
  // Exhaust the front arc before accepting a profile behind a work surface.
  for(const type of order){
    for(let i=0;i<turns.length;i++){
      const turn=turns[i]*sign
      if(i>=10&&faces.includes(type)&&type!=='medium')break
      if(i>=10&&type==='medium'&&['music','computer','print','build','talk'].includes(k))break
      if(aspect<1&&type==='two'&&cast.length>2)break
      let angle=b.yaw+turn
      if(type==='window')angle=b.look+Math.PI-turn*.72
      if(k==='build'&&(type==='wide'||type==='crane')){
        // See across the work plane. New courses then grow beside the
        // builder instead of rising between the builder and the lens.
        angle=b.yaw+sign*[2.6,-2.6,2.36,-2.36,2.22,-2.22][i%6]
      }

      if(k==='computer')angle=b.yaw+[-.90,-.86,-.87,-.91,-.83,-.82,-.88,-.92,-.84,-.89,-1.18,1.18,-1.4,1.4][i]
      if(k==='build'&&faces.includes(type))angle=b.yaw+sign*[.88,-.9,.78,-.77,.83,-.85,.92,-.8,.74,-.72][i%10]
      if(k==='drums'||k==='cook')angle=b.yaw+[.91,-.91,.89,-.89,.95,-.95,.85,-.85,.76,-.76,1.19,-1.18,1.4,-1.4][i]
      if(k==='draw'&&i>9)angle=b.yaw+sign*[1.39,-1.39,1.54,-1.54][i-10]
      let v
      if(type==='two'&&pair){
        const a=base+((i+Number(cast.length>2))%2?0:Math.PI)+(aspect<1?[1.05,-1.05,.94,-.94,1.18,-1.18,.8]:[.2,-.2,0,.42,-.42,.67,-.67])[i>>1]
        v=ensemble(cast,a,variant,aspect)
      }else if(type==='reverse'&&pair){
        const other=cast.filter(p=>p.n!==name).sort((l,r)=>distance(l.eye,b.eye)-distance(r.eye,b.eye))[0],a=bearing(b.eye,other.eye)+turn*.53
        const d=distance(b.eye,other.eye)+.81
        const pos=polar(b.eye,a,d,other.eye[1]+.08)
        const target=shift(b.eye,a,.145*Math.sign(turn));target[1]-=.16
        v={type,pos,target,cast:[b],mm:clamp(d*20.25/.84,42,85)}
      }else if(details.has(type)){
        v=insert(s,b,k,type,turn,aspect)
        if(!v)break
      }else if(sizes[type]){
        v=portrait(b,type,angle,variant,aspect,k)
        if(k==='draw'&&faces.includes(type)&&i<10){
          const side=i%2?1:-1,turn=side*(.944-.008*(i>>1))
          const lift=.12+(i>>1)*.055
          v=portrait(b,type,b.yaw+turn,variant,aspect,k)
          v.pos=polar(b.eye,b.yaw+turn,.902,b.eye[1]+lift)
          v.target[1]=b.eye[1]-.123
          v.type='medium';v.mm=[30,25,32,27][variant%4]
        }
        if(k==='draw'&&type==='medium'&&i>=10){
          v=portrait(b,variant%3?'bust':'close',angle,variant,aspect,k)
          v.pos[1]+=[0,.15,-.1,.07][variant%4]
        }
        if(k==='build'&&(type==='wide'||type==='crane')){
          v.target[0]+=.51*Math.sin(b.yaw);v.target[2]-=.51*Math.cos(b.yaw)
        }
      }else break
      v={...v,name,room,axis,k,aspect,soft:o.soft,fov:fov(v.mm)}
      yield v
      if(pair&&group.length>2&&faces.includes(type)&&i<10){
        const pos=v.pos.slice()
        pos[1]-=distance(v.pos,v.target)*.185
        yield {...v,pos}
        const high=v.pos.slice()
        high[1]+=distance(v.pos,v.target)*.29
        yield {...v,pos:high}
      }
    }
  }
}

// Partitions and crowds can take every normal mark. Look down from a
// shorter radius before giving up the subject, still on the same side.
export function refuge(s,name,axis,aspect=16/9){
  const b=body(s,name),room=within(b.p)
  // Overlapping snapshots have no clean single. Establish the space from
  // above until the pair separates, without trying to focus one face.
  const overhead=Object.entries(s.people).some(([n,p])=>n!==name&&!p.away&&!p.hidden&&near(p,b.p,.285))
  for(let i=0;i<32;i++){
    const a=b.yaw+i*Math.PI/16,pos=polar(b.eye,a,1.27,Math.min(room?3.68:Infinity,b.eye[1]+(overhead?1.75:.94)))
    const target=b.eye.slice();target[1]-=.22
    const v={pos,target,room,cast:[b],name,axis,aspect,type:overhead?'wide':'medium',mm:overhead?25:32,overhead}
    if(safe(s,v))return v
  }
}
