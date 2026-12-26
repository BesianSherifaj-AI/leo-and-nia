// Lens choices are full-frame equivalents cropped to 16:9. Distances are
// derived from the height we want to photograph, in metres at the subject.
import {boardSpots,solids,lots,gallerySlots} from './places.js'
import {within,clamp,distance,mix,body,fov,safe,point} from './framing.js'

const near=(p,t,r)=>t&&Math.hypot(p.x-t.x,p.z-t.z)<r
const screens=new Set(['computer','code','desk','program','type','workbench','compute'])
export function activity(s,n){
  const p=s.people[n],k=s.minds?.[n]?.doing?.kind,op=p.action?.op
  if(k==='talk'||op==='talk')return 'talk'
  if(near(p,solids.fabricator,1.9)&&(s.fabrication?.queue?.length||s.fabrication?.legacy||s.fabrication?.tray||op==='make'||k==='print'))return 'print'
  if(near(p,solids.computer,1.65)&&(s.desk?.by===n||screens.has(k)||screens.has(op)))return 'computer'
  if(k==='music'||op==='key'||op==='phrase'||s.tune?.by===n&&!s.tune.over)return 'music'
  if(k==='draw'||op==='stroke'||op==='draw')return 'draw'
  if(['cook','chop','snack'].includes(k)||['cook','chop'].includes(op))return 'cook'
  if(['build','site','invent'].includes(k)||['block','place','lay'].includes(op))return 'build'
  if(['hoops','football','sport','dance'].includes(k))return 'sport'
  return k||op||'rest'
}

const sets={
  draw:['shoulder','close','hands','bust','paper','profile','pov'],
  music:['profile','keys','close','wide','hands','bust','above','close'],
  computer:['shoulder','close','screen','bust','keys','profile','pov'],
  print:['profile','nozzle','close','layers','bust','hands'],
  build:['medium','hands','wide','close','crane','bust','shoulder'],
  cook:['profile','above','close','hands','medium'],garden:['medium','hands','close','above','wide'],
  sport:['wide','medium','ball','bust','crane'],stargaze:['profile','close','shoulder','wide'],
  write:['shoulder','hands','close','above'],rest:['medium','close','bust','wide','hands','profile','close','window']
}
const details=new Set(['hands','above','keys','shoulder','paper','screen','pov','nozzle','layers','ball'])
const sizes={close:[.45,79],bust:[.72,64],medium:[1.14,49],profile:[1.07,54],wide:[2.28,33],crane:[2.95,29],window:[2.55,35]}
const turns=[.30,-.57,.91,-.18,1.22,-1.33,.04,-.89,1.55,-1.58,2.18,-2.4,Math.PI]
const polar=(t,a,d,h)=>[t[0]+d*Math.sin(a),h,t[2]-d*Math.cos(a)]
const bearing=(from,to)=>Math.atan2(to[0]-from[0],from[2]-to[2])
const shift=(t,a,k)=>[t[0]-k*Math.cos(a),t[1],t[2]-k*Math.sin(a)]
function centre(cast){
  if(cast.length===1)return cast[0].eye
  const at=[0,0,0]
  for(const b of cast)for(let i=0;i<3;i++)at[i]+=b.eye[i]/cast.length
  return at
}
export const anchor=v=>v.detail?v.target:centre(v.cast)
function portrait(b,type,angle,variant,aspect,k){
  const [height,lens]=sizes[type],wide=height>2
  // The desk sits between the upright and the lamp. Fit a camera in
  // that aisle by matching the focal length to its shorter working distance.
  const desk=k==='computer'&&!wide,h=(desk&&type==='close'?.408:height)*b.size
  const mm=desk?({close:70,bust:40,profile:28,medium:26})[type]:k==='print'&&type==='profile'?34:clamp(lens+(variant%4-1)*3,24,85)
  const d=Math.max(1.32,h*mm/20.25)
  const pos=polar(b.eye,angle,d,b.eye[1]+(type==='crane'?1.48:wide?.36:((variant%5)-2)*.048))
  const lead=Math.sin(angle-b.look)*Math.min(.21,aspect*.125)*h
  const target=shift(b.eye,angle,lead)
  target[1]-=wide?b.eye[1]-(b.p.y||0)-.87*b.size:type==='close'?.14*h:.18*h
  if(!wide&&type!=='close'&&type!=='bust'){
    // Leave enough of the forearm in the picture when a hand rises.
    const hand=b.p.heldLeft?b.left:b.hand
    if(hand&&hand[1]>b.eye[1]-.92&&hand[1]<b.eye[1])target[1]=Math.min(target[1],hand[1]+h*.39)
  }
  return {pos,target,mm,cast:[b],type}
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
  const h=Math.max(1.04+2*drop,(aspect<1?2.1:cast.length>2?2.22:2.45)*width/aspect)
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
  if(type==='hands'||type==='keys'||type==='above'){
    if(!at)return
    if(k==='music'||k==='computer'||type==='above'){
      if(both){at=mix(hand,left,.5);h=Math.max(h,(distance(hand,left)+.22)/aspect)}
      if(k==='music'&&near(p,solids.piano,1.4))station='piano'
      if(k==='computer')station='computer'
    }
    if(k==='cook'&&near(p,solids.kitchen,1.4))station='kitchen'
    if(k==='garden'&&near(p,solids.garden,1.6))station='garden'
    if(type==='above')rise=1.28
    else if(type==='keys')a+=Math.sign(turn)*1.03
    else if(k==='draw')a+=Math.sign(turn)*1.24
    else a+=Math.PI*.78
    if(k==='build'&&(p.held||p.heldLeft)){
      h=.78;mm=42;rise=.04;a=b.yaw+Math.sign(turn)*1.18
    }
    if(k==='rest'&&!(p.seated||p.ground||p.held||p.heldLeft))return
  }else if(type==='ball'){
    const ball=s.items?.football||s.items?.ball
    if(!ball||ball.hidden||!near(p,ball,3))return
    at=point(ball);h=1.5;mm=35;rise=.6
  }else if(k==='build'&&handAt){
    at=[handAt[0]+.48*Math.sin(b.yaw),handAt[1],handAt[2]-.48*Math.cos(b.yaw)]
    h=1.42;mm=37
  }else if(k==='draw'){
    const t=boardSpots.find(q=>near(p,q,2.6))
    if(!t||type==='paper'&&!(s.sheets?.[t.id]||s.lines)?.length)return
    a=Math.PI+t.yaw
    at=[t.x-.09*Math.sin(t.yaw),1.58,t.z+.09*Math.cos(t.yaw)]
    if(type==='paper'){h=Math.max(2.44,4.4/aspect);mm=32;rise=0}
    else{if(hand)at=mix(at,hand,.55);h=1.36;mm=38}
  }else if(k==='computer'){
    at=[solids.computer.x-.1546,1.105,solids.computer.z];a=Math.PI/2
    h=type==='screen'?Math.max(.467,.79/aspect):.86
    mm=type==='screen'?24:45;rise=type==='screen'?.06:.36;station='computer'
  }else if(k==='print'){
    const m=s.fabrication,tray=m?.tray
    if(!tray&&!m?.queue?.length&&!m?.legacy)return
    at=[solids.fabricator.x-(tray?.22:0),tray?.82:type==='nozzle'?1.214:1.07,solids.fabricator.z]
    a=-Math.PI/2;h=type==='nozzle'?.47:.68;mm=72;rise=.04;station='fabricator'
  }else if(k==='stargaze'){at=[5.6,1.34,-.75];station='telescope';h=1.1}
  if(!at||!at.every(Number.isFinite))return
  const pov=type==='pov',shoulder=type==='shoulder'
  const d=h*mm/20.25
  if(shoulder||pov)a=bearing(at,eye)
  const swing=shoulder?Math.sign(turn)*(.43+Math.abs(turn)*.15):turn*(type==='screen'||type==='paper'?.38:.6)
  const pos=pov?mix(eye,at,Math.min(.42,.21/distance(eye,at))):polar(at,a+swing,d*Math.cos(rise),at[1]+d*Math.sin(rise))
  if(pov)mm=27
  if(shoulder)pos[1]=eye[1]+.19
  return {type,pos,target:at,mm,cast:[],detail:true,pov,station,both:both&&(k==='music'||k==='computer'||type==='above'),hand:['keys','above','hands'].includes(type)}
}

export function reveal(s,e){
  const g=e.kind==='gallery',t=g?gallerySlots[s.gallery?.at(-1)?.slot]:lots[e.lot]
  if(!t)return
  const target=[t.x,g?t.y-.05:2.4,t.z],a=Math.atan2(-t.x,t.z)
  for(const turn of [0,.5,-.5,1,-1,1.7,-1.7,Math.PI]){
    const pos=polar(target,a+turn,g?2.82:13,g?1.8:5.85)
    const v={type:g?'gallery':'valley',room:g,cast:[],target,pos,mm:g?51:29,detail:true,name:e.who,station:g?null:e.lot}
    if(safe(s,v))return v
  }
}

// Repetition is measured in physical framing, independent of the label.
export function angleKey(v){
  const a=bearing(v.target,v.pos),d=distance(v.target,v.pos)
  return [v.name||'',Math.round((a+Math.PI)*12/Math.PI)%24,Math.round((v.pos[1]-v.target[1])/d*5),Math.round(Math.log2(d/v.mm)*2)].join('/')
}
export function* candidates(s,o){
  const {name,k,group,axis,index,variant,aspect}=o,b=body(s,name)
  const roll=sets[k]||sets.rest,room=within(b.p)
  const want=o.want||roll[index%roll.length]
  const cast=group.map(n=>body(s,n)),pair=cast.length>=2
  const base=pair?bearing(cast[0].eye,cast[1].eye)+Math.PI/2:0
  const sign=variant%2?1:-1
  for(const type of new Set([want,'bust','medium','wide'])){
    for(let i=0;i<turns.length;i++){
      const turn=turns[i]*sign
      let angle=b.yaw+turn
      if(type==='window')angle=b.look+Math.PI-turn*.72
      if(k==='build'&&(type==='wide'||type==='crane')){
        // See across the work plane. New courses then grow beside the
        // builder instead of rising between the builder and the lens.
        angle=b.yaw+sign*[1.91,-1.91,2.2,-2.2,1.62,-1.62][i%6]
      }
      if(k==='print'&&type==='profile')angle=b.yaw+[1.41,1.55,1.31,1.18,-1.55][i%5]
      if(k==='computer'&&i<4)angle=b.yaw+[1.32,1.23,1.155,1.39][i]
      let v
      if(type==='two'&&pair){
        const a=base+(i%2?0:Math.PI)+[.2,-.2,0,.42,-.42,.67,-.67][i>>1]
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
        if(Math.abs(turn)>1.6&&type!=='wide'&&type!=='window'&&type!=='crane')continue
        v=portrait(b,type,angle,variant,aspect,k)
        if(k==='build'&&(type==='wide'||type==='crane')){
          v.target[0]+=.51*Math.sin(b.yaw);v.target[2]-=.51*Math.cos(b.yaw)
        }
      }else break
      v={...v,name,room,axis,k,fov:fov(v.mm)}
      if(!v.detail&&type!=='two'&&type!=='reverse'&&Math.abs(turn)>1.67&&i<turns.length-1)continue
      yield v
    }
  }
}

// Partitions and crowds can take every normal mark. Look down from a
// shorter radius before giving up the subject, still on the same side.
export function refuge(s,name,axis){
  const b=body(s,name),room=within(b.p)
  for(let i=0;i<16;i++){
    const a=b.yaw+i*Math.PI/8,pos=polar(b.eye,a,1.38,Math.min(room?3.68:Infinity,b.eye[1]+1.48))
    const target=b.eye.slice();target[1]-=.22
    const v={pos,target,room,cast:[b],name,axis,type:'medium',mm:32}
    if(safe(s,v))return v
  }
}
