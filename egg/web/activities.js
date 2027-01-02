// Everyday activities. Each one is a timed body movement with a measured result.
// The engine owns collision, grips and walking. No language or rendering here.
import {larder,solids,roomTops,roomSolids,roomStations,stations,plot,hoop,seeds,weathers,moods,dances,emotes,homes,gallerySlots,boardSpots,inside} from './places.js'
import {cellPoint,settle,batchSize,libraryAction} from './build.js'
import {freshCast,member} from './cast.js'
import {freshGrid,index,middle,spot} from './grid.js'
import {layouts,pianoReady} from './fingering.js'
import {freshSoccer,extraItems} from './open.js'
import {freshInner,recall} from './mind.js'
import {liveWindMps} from './world/air.js'
import {stepWeather} from './world/weather-cycle.js'
import {zone} from './nav.js'
import {timeStep,homePlace,lightHour} from './clock.js'
import {tasteText,foods,bodyStep,freshBody,surroundingHeat} from './senses.js'
import {applyFood} from './powers.js'
import {deskLabel,pcForStation} from './deskstations.js'
import {fountainProblem} from './fountain.js'
import {furnitureTop} from './item-placement.js'
import {ownerInk,visibleInk} from './strokes.js'
import {coversOwnerInk} from './board.js'
import {itemHeight} from './item-spec.js'
import {withoutAddress} from './spoken.js'
import {create as freshGrowth,step as growBeds,dtMax as lightHold} from './world/growth.js'
import {luxAt} from './world/lux.js'
import {dishHeat,tasteOfHeat} from './world/heat-words.js'
import {isMachine} from './circuits.js'
import {lights} from './machineKit.js'
import {controlPoint} from './workshop.js'

const PI=Math.PI,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),round=v=>Math.round(v*100)/100
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const ease=x=>x*x*(3-2*x)
// The words a dancer can put together. Arms stay where a move leaves them.
export const danceMoves=['step left','step right','step forward','step back','turn left','turn right','spin','jump','crouch','sway','arms up','arms wide','arms down','right arm up','left arm up','arms forward','clap','nod','shake head','bow','freeze']
export const activityOps=['station','hang','blueprint','lay','ship','perform','dance','emote','highfive','plant','water','harvest',
  'shoot','mark','lights','stargaze','write','nap','eat','weather']
// The only activities possible from the bench.
export const seatedOps=['nap','write','eat']
// Free text and generated arrays are bounded here, before they reach the simulation.
export function activityStep(a){
  const step={op:a.op,target:String(a.target||'').slice(0,24),amount:Number.isFinite(a.amount)?clamp(a.amount,-360,a.op==='nap'?1800:360):0}
  if(a.board)step.board=String(a.board).slice(0,16)
  if(a.text)step.text=String(a.text).replace(/\s+/g,' ').trim().slice(0,260)
  if(a.ask)step.ask=String(a.ask).slice(0,40)
  if(a.op==='station'&&a.target==='garden'&&/^t\d+$/.test(a.source))step.source=a.source
  if(a.op==='hang'&&Number.isFinite(a.back))step.back=a.back
  if(a.op==='blueprint'){
    const ok=v=>Array.isArray(v)&&v.length===4&&v.slice(0,3).every(n=>Number.isInteger(n)&&n>=0&&n<plot.cells)&&/^#[0-9a-f]{6}$/i.test(v[3])
    if(!Array.isArray(a.cells)||!a.cells.length||a.cells.length>1000||!a.cells.every(ok))throw Error('Invalid blueprint.')
    step.cells=a.cells;if(a.open)step.open=true
  }
  if(a.op==='perform'){
    const ok=v=>Array.isArray(v)&&v.length>=3&&v.every(Number.isFinite)&&v[0]>=0&&v[0]<=60&&Number.isInteger(v[1])&&v[1]>=layouts.piano.min&&v[1]<=layouts.piano.max&&v[2]>0&&v[2]<=8
    if(!Array.isArray(a.notes)||!a.notes.length||a.notes.length>600||!a.notes.every(ok))throw Error('Invalid melody.')
    if(Number.isFinite(a.bpm)&&a.bpm>=20&&a.bpm<=300)step.bpm=a.bpm
    step.notes=a.notes;if(a.quiet)step.quiet=true
  }
  if(a.op==='dance'&&a.moves){
    if(!Array.isArray(a.moves)||!a.moves.length||a.moves.length>12||!a.moves.every(m=>danceMoves.includes(m?.move)&&Number.isFinite(m.tenths)))throw Error('Invalid dance.')
    step.moves=a.moves.map(m=>({move:m.move,time:clamp(m.tenths,3,30)/10}))
  }
  if(a.op==='shoot'&&a.throw){
    const {power,arc,aim}=a.throw
    if(![power,arc,aim].every(Number.isFinite))throw Error('Invalid throw.')
    step.throw={power:clamp(power,0,100),arc:clamp(arc,30,75),aim:clamp(aim,-20,20)}
  }
  return step
}
// Drawings somebody put aside unfinished on this sheet. Once the sheet hangs in the gallery the drawing
// keeps its number there (kept), 0 when none of its marks were on it, and takes it back when it goes on.
export function pausedDrawings(s,board){
  const out=[]
  for(const [who,m] of Object.entries(s.minds||{}))for(const row of m.tasks||[])for(let a=row.state;a;a=a.under)
    if(a.kind==='draw'&&a.clean&&!a.finished&&(a.board||'wall')===board)out.push({who,a})
  return out
}
export const wins=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]

// Ink of an older save has no author. On a sheet that names residents it is theirs.
// The host's own ink of that time carries a layer or an opacity already.
export function signOldInk(page){
  if(!page?.lines)return
  const names=page.artists?.length?page.artists:String(page.boardTitle?.by||page.by||'').split(' & ').filter(Boolean)
  const by=names.length&&!names.includes('You')?names[0]:null
  const maker=l=>l&&!l[7]?.by&&(l[7]&&!l[7].shape?'You':by)
  if(page.lines.some(maker))page.lines=page.lines.map(l=>maker(l)?[...l.slice(0,6),l[6]||'marker',{...l[7],by:maker(l)}]:l)
}
// Contact tests every short step of a library stroke. In an album copy,
// contiguous opaque marker segments on the same straight leg need only its ends.
function albumInk({lines:rows,sheetBase},includeOwner){
  const saved=[]
  const solid=l=>l?.[7]?.by&&!ownerInk(l)&&!l[7].shape&&(l[7].layer??'main')==='main'&&
    (l[7].opacity??1)===1&&(!l[6]||l[6]==='marker')
  for(const l of rows){
    if(!visibleInk(l)||!includeOwner&&ownerInk(l))continue
    const p=saved.at(-1)
    if(!sheetBase&&solid(l)&&solid(p)&&l[7].by===p[7].by&&p[4]===l[4]&&p[5]===l[5]&&p[2]===l[0]&&p[3]===l[1]){
      const dx=l[2]-p[0],dy=l[3]-p[1],x=l[0]-p[0],y=l[1]-p[1]
      if(x*dx+y*dy>=0&&x*dx+y*dy<=dx*dx+dy*dy&&Math.abs(x*dy-y*dx)<=.0001*Math.hypot(dx,dy)){
        saved[saved.length-1]=[p[0],p[1],...l.slice(2)]
        continue
      }
    }
    saved.push(l)
  }
  return saved
}
export function archiveDrawing(s,n,page,{hang=false,title,includeOwner=n==='You'}={}){
  const lines=albumInk(page,includeOwner)
  if(!lines.length)return null
  let piece=page.boardSaved&&[...s.album,...s.gallery].find(g=>g.id===page.boardSaved)
  const same=rows=>rows.length===lines.length&&rows.every((l,i)=>l===lines[i]||JSON.stringify(l)===JSON.stringify(lines[i]))
  // An older copy still holds every contact step that the packing above joins.
  const sameLines=piece=>same(piece.lines)||same(albumInk({lines:piece.lines,sheetBase:page.sheetBase},true))
  if(piece&&!sameLines(piece))piece=null
  if(!piece)delete page.boardSaved
  if(!piece&&!page.boardSaved&&!page.sheetRun&&page.boardTitle){
    const {title,by}=page.boardTitle
    piece=[...s.album,...s.gallery].findLast(g=>g.title===title&&g.by===by&&sameLines(g))
    if(piece)page.boardSaved=piece.id
  }
  if(!piece&&!page.boardSaved){
    piece={id:++s.serial,title:title||page.boardTitle?.title||'Untitled',
      by:page.boardTitle?.by||n,ask:page.boardTitle?.ask||null,at:round(s.time),series:page.boardTitle?.series||'',
      lines,...(page.artists?.length?{artists:[...page.artists]}:{})}
    page.boardSaved=piece.id;s.album.push(piece);if(s.album.length>120)s.album.shift()
    s.heavy++
  }
  if(hang&&piece&&!s.gallery.some(g=>g.id===piece.id)){
    const used=new Set(s.gallery.map(g=>g.slot)),slot=gallerySlots.findIndex((_,i)=>!used.has(i))
    const old=slot<0?s.gallery.shift():null
    s.gallery.push({...piece,slot:old?old.slot:slot});s.heavy++
  }
  return piece
}
// The host shows a piece from the album. What is live goes to the album first, unless a copy is there already.
export function showDrawing(s,page,piece,board){
  if(page.lines.some(visibleInk)){
    const kept=archiveDrawing(s,(page.artists||[])[0]||'You',page,{includeOwner:true})
    for(const {who,a:d} of pausedDrawings(s,board))if(d.kept===undefined){
      d.kept=kept.lines.some(l=>l[7]?.by===who)||page.artists?.includes(who)?kept.id:0
      if(d.kept&&d.sheetRun===page.sheetRun)d.keptBase=(page.lines||[]).slice(0,page.sheetBase||0).filter(visibleInk).length
    }
  }
  clearDrawing(page)
  page.lines=piece.lines.slice();page.boardTitle={title:piece.title,by:piece.by,series:piece.series,ask:piece.ask};page.boardSaved=piece.id;s.heavy++
}
export function clearDrawing(page){
  page.lines=[];page.boardTitle=null;page.artists=null
  delete page.boardSaved;delete page.sheetRun;delete page.sheetBase;delete page.showOnReplace
}
// How many of the marks beneath a drawing its album copy also holds. The host's ink is never in it.
const baseCount=page=>(page.lines||[]).slice(0,page.sheetBase||0).filter(l=>visibleInk(l)&&!ownerInk(l)).length
// `keep` leaves the host's marks on the live sheet and moves only what the residents drew.
function putDrawingAside(s,n,page,board,run,keep){
  const left=keep?page.lines.filter(ownerInk):[]
  if(!page.lines.length||keep&&!page.lines.some(l=>visibleInk(l)&&!ownerInk(l)))return ''
  const saved=page.boardSaved,unfinished=!page.boardTitle||page.boardTitle.title==='Unfinished'
  if(!saved&&unfinished){
    const makers=[...new Set([...(page.artists||[]),...page.lines.map(l=>l[7]?.by)].filter(who=>who&&(!keep||who!=='You')))].sort()
    page.boardTitle={title:'Unfinished',by:makers.join(' & ')||'You',ask:null}
  }
  const serial=s.serial,piece=archiveDrawing(s,n,page,{hang:!saved&&unfinished||page.showOnReplace})
  for(const {who,a:d} of pausedDrawings(s,board))if((!run||d.sheetRun!==run)&&d.kept===undefined){
    d.kept=piece&&(piece.lines.some(l=>l[7]?.by===who)||page.artists?.includes(who))?piece.id:0
    if(d.kept&&d.sheetRun===page.sheetRun)d.keptBase=baseCount(page)
  }
  clearDrawing(page);page.lines=left;s.heavy++
  return s.serial===serial?'':unfinished?'Saved the previous unfinished drawing to the album. ':'Saved the previous drawing to the album. '
}
function restoreDrawing(s,page,pic,a){
  page.lines=pic.lines.slice();page.artists=pic.artists?.slice()||null
  page.boardTitle=null;page.sheetRun=a.sheetRun;page.sheetBase=a.keptBase||0
  s.gallery=s.gallery.filter(g=>g.id!==pic.id);s.album=s.album.filter(g=>g.id!==pic.id);s.heavy++
  const resume=d=>{
    for(;d;d=d.under)if(d.kind==='draw'&&d.kept===pic.id){
      page.sheetRun??=d.sheetRun;page.sheetBase=d.keptBase||page.sheetBase
      delete d.kept;delete d.keptBase
    }
  }
  for(const m of Object.values(s.minds)){for(const row of m.tasks||[])resume(row.state);resume(m.doing)}
}
export const protectedDrawingReason='There is no free room for those marks. Choose another surface, or wipe the board to make room.'
export function mayWipeDrawing(s,n){
  if(n==='You')return true
  const m=s.minds[n]
  let a=m?.doing
  while(a?.under)a=a.under
  const row=m?.tasks.find(q=>q.id===a?.row)
  if(!row?.must||row.sourceKind!=='owner')return false
  const text=withoutAddress(row.instruction||row.text||'',Object.keys(s.minds)).trim().replace(/^(?:please\b[\s,]*)?(?:first\b[\s,]*)?/i,'')
  return /^(?:start over|(?:(?:draw|paint|start) on |(?:use|get|start) )?(?:a )?new sheet)\b/i.test(text)||
    /^(?:wipe|clear|clean|erase|replace)(?:[.!;,]|$|\s+(?:it|everything|and|then|(?:all )?(?:(?:the|this|that|my|your) )?(?:(?:big|garden|white) )?(?:board|whiteboard|easel|sheet|drawing|picture|sample|marks|ink))\b)/i.test(text)
}
export function beginDrawingInk(s,n,a,page){
  if(a.inkBegun)return
  a.inkBegun=true
  if(a.sheetRun&&page.sheetRun!==a.sheetRun){
    const pic=a.kept&&[...s.album,...s.gallery].find(g=>g.id===a.kept)
    const preserve=n!=='You'&&!mayWipeDrawing(s,n)&&page.lines.some(ownerInk)
    if(!a.keepSheet||a.separate||pic)a.savedDrawing=putDrawingAside(s,n,page,a.board||'wall',a.sheetRun,preserve)
    const left=page.lines
    if(pic&&!(preserve&&pic.lines.some(l=>visibleInk(l)&&!ownerInk(l)&&coversOwnerInk(left,l)))){
      restoreDrawing(s,page,pic,a)
      if(preserve){page.lines=[...left,...page.lines.filter(l=>!ownerInk(l))];page.sheetBase+=left.length}
    }else{page.sheetRun=a.sheetRun;page.sheetBase=page.lines.length}
  }
  if(a.sheetRun&&!(page.artists??=[]).includes(n))page.artists.push(n)
  delete page.showOnReplace
  if(page.boardSaved||page.boardTitle){delete page.boardSaved;page.boardTitle=null;s.heavy++}
}
export function freshLife(){
  return {plot:null,world:[],modelLibrary:[],history:[],gallery:[],garden:[null,null,null,null],basket:0,
    game:{cells:Array(9).fill(''),turn:null,pair:null,last:null,score:{draw:0}},
    hoops:{You:{shots:0,made:0,run:0}},
    tune:null,notes2:[],events:[],heavy:1,open:true,cast:freshCast(),grid:freshGrid(),things:[],soccer:freshSoccer(),bonds:{},album:[],
    boards:{garden:{lines:[],boardTitle:null}},forms:[],formRev:0,pantry:larder(),files:{},prints:[],place:homePlace(),
    sky:{hour:10,rate:1,weather:'clear',lights:'day',until:0},weatherCycle:null}
}
export const freshMood=()=>({energy:82,focus:80,fun:60,social:60,create:55})
// Older saves keep their people, chat and drawings. Only missing parts are added.
export function upgrade(s){
  const life=freshLife()
  for(const [k,v] of Object.entries(life))if(s[k]===undefined)s[k]=v
  for(const [food,count] of Object.entries(larder()))s.pantry[food]??=count
  for(const page of [s,...Object.values(s.boards),...s.album,...s.gallery])signOldInk(page)
  recall(s)
  for(const [n,m] of Object.entries(s.minds)){
    m.mood??=freshMood();m.recent??=[];m.tasks??=[];m.book??=[]
    for(const [k,v] of Object.entries(freshInner()))m[k]??=v
    m.longThoughts??=[];m.longThoughtSeq??=0
    s.cast[n]??=member(n);s.hoops[n]??={shots:0,made:0,run:0};s.game.score[n]??=0
    // Words the host wrote about a resident in an older save stay with that resident.
    if(m.persona){s.cast[n].persona=m.persona;delete m.persona}
  }
  for(const [k,v] of Object.entries(freshGrid()))s.grid[k]??=v
  if(!s.practiceRoom)extraItems(s)
  return s
}
export function record(s,who,kind,text,extra){
  s.eventId=(s.eventId||0)+1
  s.events.push({id:s.eventId,at:round(s.time),who,kind,text,...extra})
  if(s.events.length>80)s.events.splice(0,20)
}
function feel(s,n,change){
  const mood=s.minds[n]?.mood
  if(mood)for(const [k,v] of Object.entries(change))mood[k]=clamp(mood[k]+v,0,100)
}
export function winner(cells){
  for(const line of wins){const [a,b,c]=line;if(cells[a]&&cells[a]===cells[b]&&cells[a]===cells[c])return {who:cells[a],line}}
  return cells.every(Boolean)?{who:'draw'}:null
}
export const inPlot=(p,margin=0)=>Math.abs(p.x-plot.x)<plot.half+margin&&Math.abs(p.z-plot.z)<plot.half+margin
export const near=(p,id,r=id==='piano'?.05:.42,s)=>
  (id==='piano'?[pianoReady(s)]:stations[id]).some(t=>Math.hypot(p.x-t.x,p.z-t.z)<r)

// Where to stand for the next cells: the closest open edge of the rug.
export function edges(point){
  const m=plot.half+.36,c=(v,o)=>clamp(v,o-plot.half,o+plot.half)
  return [
    {x:plot.x+m,z:c(point.z,plot.z)},{x:c(point.x,plot.x),z:plot.z-m},
    {x:c(point.x,plot.x),z:plot.z+m},{x:plot.x-m,z:c(point.z,plot.z)}
  ].sort((a,b)=>Math.hypot(a.x-point.x,a.z-point.z)-Math.hypot(b.x-point.x,b.z-point.z))
}

export function activity(s,n,p,a,dt,end,k){
  const {op}=a,id=Object.keys(s.people).find(o=>o.toLowerCase()===a.target.toLowerCase())||a.target.toLowerCase(),m=s.minds[n],fail=why=>end(false,why)
  const turn=yaw=>{
    const d=wrap(yaw-p.yaw)
    p.yaw=wrap(p.yaw+clamp(d,-dt*4.6,dt*4.6));k.rest(p)
    return Math.abs(d)<.05
  }
  const look=v=>{p.pitch+=clamp(v-p.pitch,-dt*2.4,dt*2.4)}
  const arm=(side,r,u,f,rate=11)=>{
    const key=side==='left'?'left':'hand'
    p[key]=k.mix(p[key],k.local(p,side==='left'?-r:r,u,f),Math.min(1,dt*rate))
  }
  // Hands restart from the resting pose on each tick, so ease the whole gesture.
  const pose=(side,r,u,f,amount)=>{
    const key=side==='left'?'left':'hand'
    p[key]=k.mix(p[key],k.local(p,side==='left'?-r:r,u,f),clamp(amount,0,1))
  }
  const envelope=(length,edge=.3)=>ease(clamp(Math.min(a.t/edge,(length-a.t)/edge),0,1))
  switch(op){
    case 'station':{
      if(a.source){const why=fountainProblem(s.things.find(t=>t.id===a.source),true);if(why)return fail(why)}
      const list=id==='piano'?[pianoReady(s)]:roomStations(s)[id]
      if(!list){
        const pc=pcForStation(id)
        return fail(pc?'No open floor space for '+deskLabel(pc)+'.':'Unknown place')
      }
      if(!a.spot){
        const order=id==='game'&&s.game.pair?.includes(n)?(s.game.pair[1]===n?[1,0]:[0,1]):list.map((_,i)=>i).sort((x,y)=>
          Math.hypot(p.x-list[x].x,p.z-list[x].z)-Math.hypot(p.x-list[y].x,p.z-list[y].z))
        const choice=Number.isInteger(a.amount)&&a.amount>0?[a.amount-1]:order
        const spots=choice.map(i=>list[i]).filter(Boolean)
        const shared=id==='telescope'||id==='gallery'
        const free=t=>!k.blocked(s,n,t.x,t.z,p.y)&&(!shared||!Object.values(s.people).some(q=>
          q!==p&&!q.away&&q.action?.op==='station'&&q.action.spot&&Math.hypot(q.action.spot.x-t.x,q.action.spot.z-t.z)<.72))
        a.spot=spots.find(free)
        if(shared&&!a.spot)a.spot=spots.flatMap(t=>[-.74,.74].map(d=>({
          x:t.x+d*Math.cos(t.yaw),z:t.z+d*Math.sin(t.yaw),yaw:t.yaw
        }))).filter(free).sort((u,v)=>Math.hypot(u.x-p.x,u.z-p.z)-Math.hypot(v.x-p.x,v.z-p.z))[0]
        if(!a.spot){
          // Who is in the way decides what to do next: wait, ask, or do something else.
          const who=Object.keys(s.people).filter(k=>k!==n&&!s.people[k].away&&list.some(t=>Math.hypot(s.people[k].x-t.x,s.people[k].z-t.z)<.75)).map(k=>k==='You'?'your host':k)
          return fail(who.length?who.join(' and ')+(who.length>1?' stand':' stands')+' at the '+id+'. It has '+(list.length>1?list.length+' places':'one place')+'.':'Something stands on the place at the '+id)
        }
      }
      if(!a.arrived){
        if(id==='piano'&&!a.pianoSide){
          const x=p.x-a.spot.x,z=p.z-a.spot.z,c=Math.cos(a.spot.yaw),sn=Math.sin(a.spot.yaw)
          const behind=z*c-x*sn
          // Recover a standing resident saved between the old seat and the keys.
          if(Math.abs(x*c+z*sn)<.05&&behind>=0&&behind<.35)a.pianoSide=true
        }
        if(id==='piano'&&!a.pianoSide&&Math.hypot(p.x-a.spot.x,p.z-a.spot.z)>.15){
          a.entry??=[pianoReady(s,-1.03),pianoReady(s,1.03)]
            .filter(q=>!k.blocked(s,n,q.x,q.z,p.y))
            .sort((u,v)=>Math.hypot(p.x-u.x,p.z-u.z)-Math.hypot(p.x-v.x,p.z-v.z))[0]
          if(!a.entry)return fail('Both approaches to the piano stool are blocked')
          const there=k.steer(s,n,p,a,a.entry,.018,dt)
          if(there===false)return fail(p.touch+'; no clear approach to the piano stool')
          if(!there)return
          a.pianoSide=true;a.path=null;a.replans=0
        }
        if(id==='piano'){
          // Face the keys while sidestepping into the narrow space ahead of the stool.
          a.pianoSide=true
          if(!turn(a.spot.yaw))return
          const x=a.spot.x-p.x,z=a.spot.z-p.z,d=Math.hypot(x,z)
          if(d>.008){
            const step=Math.min(d,dt*.75)/d
            if(!k.move(s,n,x*step,z*step))return fail(p.touch+'; no clear path to the piano')
            a.pianoMoved=true
            return
          }
        }else{
          const there=k.steer(s,n,p,a,a.spot,.06,dt)
          if(there===false)return fail(p.touch+'; no clear path to the '+id)
          if(!there)return
        }
        a.arrived=true;p.walk=0
      }
      look(id==='telescope'?.12:id==='gallery'||id==='hoop'?.12:id==='stage'?-.05:-.42)
      if(!turn(a.spot.yaw))return
      if(a.pianoMoved&&a.t<(a.planted??=a.t+.28))return
      end(true,'At the '+id)
      return
    }
    case 'hang':{
      const page=k.sheet(s,a),from=k.standAt(boardSpots.find(b=>b.id===(a.board||'wall')))
      if(Math.hypot(p.x-from.x,p.z-from.z)>3)return fail('Approach board first')
      if(!page.lines.length&&!Number.isFinite(a.back))return fail('There is no drawing to hang')
      turn(from.yaw)
      const u=envelope(1.7,.4)
      pose('right',.42,1.62,.52,u);pose('left',.42,1.62,.52,u)
      if(a.t<1.7)return
      signOldInk(page)
      if(n!=='You'&&!mayWipeDrawing(s,n)&&page.lines.some(ownerInk))return fail(protectedDrawingReason)
      if(a.back!==undefined){
        const pic=[...s.gallery,...s.album].find(g=>g.id===a.back)
        if(!pic)return fail('That drawing is gone')
        const saved=putDrawingAside(s,n,page,a.board||'wall')
        restoreDrawing(s,page,pic,a)
        return end(true,saved+'Put the unfinished drawing back on the sheet')
      }
      const hung=archiveDrawing(s,n,page,{hang:true,title:a.text})
      if(!hung)return fail('The saved drawing was removed from the album')
      for(const {who,a:d} of pausedDrawings(s,a.board||'wall'))if(d.kept===undefined){
        d.kept=hung.lines.some(l=>l[7]?.by===who)||page.artists?.includes(who)?hung.id:0
        if(d.kept&&d.sheetRun===page.sheetRun)d.keptBase=baseCount(page)
      }
      clearDrawing(page);s.heavy++
      feel(s,n,{create:6})
      record(s,n,'gallery','hung “'+hung.title+'” in the gallery')
      return end(true,'Hung the drawing in the gallery')
    }
    case 'blueprint':{
      if(s.plot&&s.plot.done<s.plot.cells.length)return fail('Another build is still in progress')
      if(!Array.isArray(a.cells)||!a.cells.length)return fail('No blueprint')
      if(!a.arrived){
        if(!a.spot){
          a.spot=edges(p).find(t=>!k.blocked(s,n,t.x,t.z,p.y))
          if(!a.spot)return fail('No free edge at the building rug')
        }
        const there=k.steer(s,n,p,a,a.spot,.1,dt)
        if(there===false)return fail(p.touch+'; no clear path to the rug')
        if(!there)return
        a.arrived=true;p.walk=0
      }
      if(!turn(Math.atan2(plot.x-p.x,p.z-plot.z)))return
      a.reading??=a.t
      const t=a.t-a.reading,u=ease(clamp(Math.min(t/.3,(1.3-t)/.3),0,1))
      pose('left',.16,1.22,.42,u);pose('right',.1,1.28,.5,u);look(-.35)
      if(t<1.3)return
      if(Object.values(s.people).some(q=>!q.away&&inPlot(q,.16)))return fail('Someone is standing on the building rug')
      s.plot={name:a.text||'Something new',by:n,ask:a.ask||null,cells:a.cells,done:0,at:round(s.time),helpers:[n],...(a.open?{open:true}:{})};s.heavy++
      // Loose props on the rug would be buried. Send them home first.
      for(const [item,b] of Object.entries(s.items))if(!k.owner(s,item)&&inPlot(b,.1))sendHome(s,item)
      record(s,n,'build','started building “'+s.plot.name+'”')
      return end(true,a.open?'The first blocks are ready':'Blueprint ready, '+a.cells.length+' blocks')
    }
    case 'lay':{
      const q=s.plot
      if(q&&q.done>=q.cells.length&&!a.dropped)return end(true,'All blocks are already placed')
      const next=q?.cells[a.dropped?a.for:q.done]
      if(!next){p.crouch=0;return fail('Nothing to build')}
      const point=cellPoint(next)
      if(!a.dropped&&(!a.spot||a.for!==q.done)){
        // Two builders can work from different sides on the same structure.
        const free=edges(point).filter(t=>!k.blocked(s,n,t.x,t.z,p.y))
        if(!free.length)return fail('No free edge at the building rug')
        // Keep clear of a partner's elbows. A short reach beats a long walk.
        const mate=Object.values(s.people).filter(o=>o!==p&&inPlot(o,.9))
        const cost=t=>Math.hypot(t.x-point.x,t.z-point.z)+.45*Math.hypot(t.x-p.x,t.z-p.z)+(mate.some(o=>Math.hypot(o.x-t.x,o.z-t.z)<1.1)?3:0)
        a.spot=free.sort((u,v)=>cost(u)-cost(v))[0];a.for=q.done;a.arrived=false;delete a.path;a.replans=0
      }
      if(!a.arrived){
        const there=k.steer(s,n,p,a,a.spot,.1,dt)
        if(there===false)return fail(p.touch+'; no clear path around the build')
        if(!there)return
        a.arrived=true;a.begin=a.t;p.walk=0
      }
      if(!turn(Math.atan2(point.x-p.x,p.z-point.z)))return
      a.laying??=a.t
      const length=1.15
      if(a.workElapsed==null)a.workElapsed=a.t-a.laying
      else a.workElapsed+=k.workDelta(s,n,dt)
      const t=a.workElapsed,u=ease(clamp(Math.min(t/.4,(length-t)/.35),0,1))
      const height=clamp(point.y+.12,.3,1.86)
      p.crouch=clamp(1.02-height,0,.62)*u;look(clamp((height-1.5)*.6,-.7,.25));k.rest(p)
      const reach=clamp(Math.hypot(point.x-p.x,point.z-p.z),.3,.62)
      pose('right',.17,height+p.crouch,reach,u);pose('left',.17,height+p.crouch,reach,u)
      if(!a.dropped&&t>=.5){
        a.dropped=true
        // Another builder may have finished this batch while we walked.
        if(a.for===q.done){
          q.done=Math.min(q.cells.length,q.done+batchSize(q.cells.length));q.last=round(s.time)
          if(!q.helpers.includes(n))q.helpers.push(n)
          k.noise(s,n,p,'blocks clicking together',5)
        }
      }
      if(t<length)return
      p.crouch=0
      feel(s,n,{create:1.2})
      return end(true,'Placed blocks, '+q.done+' of '+q.cells.length)
    }
    case 'ship':{
      if(a.target){
        const r=libraryAction(s,n,a.target)
        return end(r.ok,r.text)
      }
      const q=s.plot
      if(!q||q.done<q.cells.length)return fail('The build is not finished')
      const u=envelope(2.2,.35),beat=Math.abs(Math.sin(a.t*7))*.12
      pose('right',.32,1.72+beat,.1,u);pose('left',.32,1.72+beat,.1,u)
      if(a.t<2.2)return
      const piece={id:++s.serial,name:q.name,by:q.helpers.slice(0,3).join(' & ')||q.by,ask:q.ask,cells:q.cells,at:round(s.time)}
      const lot=settle(s,piece)
      s.plot=null;s.heavy++
      for(const h of q.helpers)feel(s,h,{create:18,fun:10})
      if(lot===null){
        const msg='No free lot. “'+q.name+'” is in the library. Use display '+piece.id+' when a lot is free.'
        record(s,n,'library',msg)
        return end(true,msg)
      }
      record(s,n,'world','“'+q.name+'” now stands in the valley',{lot,ask:q.ask})
      return end(true,'Moved “'+q.name+'” to the valley')
    }
    case 'perform':{
      const ready=pianoReady(s)
      if(!near(p,'piano',undefined,s))return fail('Go to the piano first')
      if(!Array.isArray(a.notes)||!a.notes.length)return fail('No melody to play')
      if(!turn(ready.yaw))return
      look(-.36)
      if(!a.started){
        a.started=true;a.length=clamp(a.notes.at(-1)[0]+a.notes.at(-1)[2]+.4,2,32)
        s.tune={id:++s.serial,title:a.text||'Untitled tune',by:n,ask:a.ask||null,notes:a.notes,at:s.time+Math.max(0,.31-a.notes[0][0]),length:a.length,bpm:a.bpm}
        s.heavy++
        if(!a.quiet)record(s,n,'music','is playing “'+s.tune.title+'”')
        a.limit=a.length+3
      }
      const now=s.time-s.tune.at
      if(now<a.length)return
      p.crouch=0;s.tune.over=true
      feel(s,n,{create:10,fun:12});for(const o of Object.keys(s.minds))if(o!==n)feel(s,o,{fun:6})
      return end(true,'Played “'+s.tune.title+'”')
    }
    case 'dance':{
      if(a.moves)return ownDance(s,n,p,a,dt,end,k,pose)
      const style=dances.includes(id)?id:dances[0],length=clamp(a.amount||8,3,20)
      const b=a.t*PI*2*(style==='robot'?1.1:1.65)/2,u=envelope(length,.4),sway=Math.sin(b)
      a.home??=p.yaw
      const j=p.joints??={}
      if(style==='spin')p.yaw=wrap(a.home+a.t*2.6*u)
      else p.yaw=wrap(a.home+sway*.22*u)
      p.crouch=(style==='bounce'?.13:.065)*Math.abs(Math.sin(b))*u
      j.torsoYaw=sway*(style==='robot'?26*Math.sign(sway):16)*u;j.headYaw=-sway*14*u;k.rest(p)
      const beat=Math.sin(b*2)
      if(style==='robot'){
        const step=Math.floor(a.t*2)%4
        pose('right',.34,[1.5,1.1,1.5,.95][step],[.2,.44,.12,.3][step],u);pose('left',.34,[1.0,1.5,1.1,1.5][step],[.4,.14,.4,.2][step],u)
      }else if(style==='wave'){
        pose('right',.5,1.42+.3*Math.sin(b*2),.12,u);pose('left',.5,1.42-.3*Math.sin(b*2),.12,u)
      }else if(style==='spin'){
        pose('right',.56,1.32+.08*beat,.05,u);pose('left',.56,1.32-.08*beat,.05,u)
      }else{
        pose('right',.3,1.18+.24*Math.max(0,sway)+.06*beat,.3,u);pose('left',.3,1.18+.24*Math.max(0,-sway)+.06*beat,.3,u)
      }
      if(a.t<length)return
      p.crouch=0;j.torsoYaw=0;j.headYaw=0;k.rest(p)
      feel(s,n,{fun:16,social:4})
      return end(true,'Danced the '+style)
    }
    case 'emote':{
      const kind=emotes.includes(id)?id:emotes[0],oneClap=kind==='clap'&&a.amount===1
      if(oneClap&&(p.held||p.heldLeft))return fail('Clap needs two free hands. '+(Number(!!p.held)+Number(!!p.heldLeft))+' occupied.')
      const length=oneClap?.58:{bow:1.9,think:2.6,stretch:2.6,laugh:2}[kind]||1.8,
        u=envelope(length,oneClap?.13:{stretch:.85,think:.65,bow:.6}[kind]||.48)
      const j=p.joints??={},q=a.t
      if(kind==='cheer'){p.crouch=.09*Math.abs(Math.sin(q*7))*u;k.rest(p);pose('right',.3,1.85,.05,u);pose('left',.3,1.85,.05,u)}
      if(kind==='clap'){
        if(oneClap){
          const reach=ease(clamp(Math.min(q/.28,(length-q)/.24),0,1))
          const o=.0165+.156*(1-ease(clamp(Math.min((q-.06)/.24,(.55-q)/.21),0,1)))
          if(q>dt){
            const gap=Math.hypot(p.hand.x-p.left.x,p.hand.y-p.left.y,p.hand.z-p.left.z)
            a.clapGap=Math.min(a.clapGap??Infinity,gap)
          }
          k.rest(p)
          pose('right',o,1.24,.34,reach);pose('left',o,1.24,.34,reach)
        }else{
          const o=.05+.13*Math.abs(Math.sin(q*13))
          k.rest(p)
          pose('right',o,1.24,.38,u);pose('left',o,1.24,.38,u)
        }
      }
      if(kind==='bow'){j.torsoPitch=-38*u;k.rest(p);pose('right',.1,1.0,.26,u)}
      if(kind==='laugh'){j.torsoPitch=(8+5*Math.sin(q*19))*u;p.crouch=.02*Math.abs(Math.sin(q*19))*u;k.rest(p);pose('right',.1,1.12,.22,u);pose('left',.1,1.12,.22,u);j.headPitch=14*u}
      if(kind==='think'){j.headPitch=10*u;j.headYaw=12*u;k.rest(p);pose('right',.07,1.5,.17,u);pose('left',.0,1.12,.24,u)}
      if(kind==='stretch'){j.torsoPitch=12*u;j.headPitch=18*u;k.rest(p);pose('right',.2,1.9,.0,u);pose('left',.2,1.9,.0,u)}
      if(kind==='facepalm'){j.headPitch=-18*u;k.rest(p);pose('right',.02,1.56,.15,u)}
      if(a.t<length)return
      for(const key of ['torsoPitch','headPitch','headYaw'])j[key]=0
      p.crouch=0;k.rest(p)
      if(oneClap&&a.clapGap>.037)return fail('Clap stopped '+((a.clapGap-.033)*100).toFixed(1)+' cm short of palm contact.')
      feel(s,n,{fun:2})
      return end(true,kind+' done')
    }
    case 'highfive':{
      const q=s.people[id]
      if(!q||q===p)return fail('Choose someone for a high five')
      const d=Math.hypot(q.x-p.x,q.z-p.z)
      if(d>1.45)return fail('Too far away for a high five')
      turn(Math.atan2(q.x-p.x,p.z-q.z))
      const u=envelope(4.2,.35),side=d<1.3?.12:.2
      pose('right',side,1.6,Math.min(.55,d*.5),u)
      const other=a.contact&&q.action?.op==='highfive'&&q.action.target===n&&q.action.t>.35&&a.t>.35
      if(other&&!a.hit){a.hit=q.action.hit=true;a.done=a.t+.35;q.action.done=q.action.t+.35;k.noise(s,n,p,'high five',6);record(s,n,'fun','high-fived '+id)}
      if(a.hit&&a.t>=a.done){feel(s,n,{social:12,fun:8});return end(true,'High five with '+id)}
      if(a.t>=4.2)return end(false,id+' left the high five hanging')
      return
    }
    case 'plant':case 'water':case 'harvest':{
      const slot=(Number.isInteger(a.amount)?a.amount:1)-1,bed=s.garden[slot]
      if(!near(p,'garden',.9))return fail('Go to the garden first')
      if(slot<0||slot>3)return fail('Choose a garden bed from 1 to 4')
      if(op==='plant'&&bed)return fail('Bed '+(slot+1)+' is already planted')
      if(op!=='plant'&&!bed)return fail('Bed '+(slot+1)+' is empty')
      if(op==='harvest'&&bed.grown<1)return fail('The '+bed.seed+' needs more time')
      if(op==='water'&&id){const why=fountainProblem(s.things.find(t=>t.id===id),true);if(why)return fail(why)}
      const spot=stations.garden[slot]
      if(!a.arrived){
        const there=k.steer(s,n,p,a,spot,.05,dt)
        if(there===false)return fail(p.touch+'; cannot reach that bed')
        if(!there)return
        a.arrived=true;a.from=a.t;p.walk=0
      }
      turn(PI);look(-.62)
      const t=a.t-a.from,u=ease(clamp(Math.min(t/.4,(2-t)/.4),0,1))
      p.crouch=.24*u;k.rest(p)
      pose('right',.1+(op==='water'?.05*Math.sin(t*8):0),op==='water'?.98:.86,.54,u)
      if(op==='plant')pose('left',.12,.84,.5,u)
      if(t<2)return
      p.crouch=0
      if(op==='plant'){
        const seed=seeds.includes(id)?id:seeds[Math.floor(s.time*7)%seeds.length]
        s.garden[slot]={seed,grown:.04,water:.55,by:n,ask:a.ask||null,at:round(s.time)}
        record(s,n,'garden','planted a '+seed)
      }else if(op==='water'){bed.water=1;a.waterSource=id;record(s,n,'garden','watered the '+bed.seed+(id?' from the fountain':''))}
      else{
        s.basket++;s.garden[slot]=null;const many={tomato:4,strawberry:6,pumpkin:2,sunflower:2,carrot:5,potato:5,onion:4,corn:4,basil:3}[bed.seed]||2;(s.pantry??={})[bed.seed]=(s.pantry[bed.seed]||0)+many;a.got=many
        record(s,n,'garden','harvested a '+bed.seed)
      }
      s.heavy++
      feel(s,n,{create:4,fun:4})
      return end(true,op==='plant'?'Planted '+s.garden[slot].seed+' in bed '+(slot+1):op==='water'?'Watered bed '+(slot+1)+(a.waterSource?' from the fountain':''):'Harvested '+a.got+' '+bed.seed+', now in the pantry of the kitchen')
    }
    case 'shoot':{
      if(p.held!=='ball'&&!a.thrown)return fail('Hold the ball in your right hand first')
      if(!a.thrown){
        if(!turn(Math.atan2(hoop.x-p.x,p.z-hoop.z)))return
        look(.32);a.aim??=a.t
        const t=a.t-a.aim
        p.crouch=.17*Math.sin(clamp(t/.55,0,1)*PI);k.rest(p)
        const up=ease(clamp((t-.18)/.42,0,1))
        pose('right',.1,1.05+.92*up,.24+.14*up,1);pose('left',.12,1.0+.75*up,.24+.1*up,t<.52?1:.3)
        if(t<.62)return
        const b=s.items.ball,start={...p.hand},stats=s.hoops[n],d=Math.hypot(hoop.x-start.x,hoop.z-start.z)
        // Solve the arc to the middle of the ring, then add human error. Practice helps a little.
        const vy=Math.max(4.35,Math.sqrt(2*9.81*Math.max(.3,hoop.y+.62-start.y))),fall=vy*vy-2*9.81*(hoop.y-start.y)
        const time=(vy+Math.sqrt(Math.max(.01,fall)))/9.81
        const skill=clamp(.165-.0008*stats.made,.115,.165),g=()=>(k.random(s)+k.random(s)+k.random(s)-1.5)*2
        const vx=(hoop.x-start.x)/time,vz=(hoop.z-start.z)/time,scale=1+g()*skill*.62,side=g()*skill*.8
        const free={vx:vx*scale-vz*side,vz:vz*scale+vx*side,vy}
        if(a.throw){
          // Only the thrower's own numbers, and hands that are never quite exact.
          const {power,arc,aim}=a.throw,yaw=p.yaw+(aim+g()*.6)*PI/180,rise=arc*PI/180,speed=(3.5+power*.04)*(1+g()*.012)
          Object.assign(free,{vx:Math.sin(yaw)*Math.cos(rise)*speed,vz:-Math.cos(yaw)*Math.cos(rise)*speed,vy:Math.sin(rise)*speed})
        }
        k.ungrip(s,p,'held');Object.assign(b,start,free)
        a.thrown=a.t;stats.shots++;a.score=s.score=null
        s.flight={by:n,above:true,at:s.time,from:{x:start.x,z:start.z}}
        k.noise(s,n,p,'a shot at the hoop',6)
        return
      }
      k.rest(p);pose('right',.1,1.92,.36,clamp(1.1-(a.t-a.thrown),0,1));look(.3)
      if(s.score?.by===n){
        const stats=s.hoops[n];stats.made++;stats.run++;s.score=null;s.flight=null
        feel(s,n,{fun:14})
        record(s,n,'score','scored a basket · '+stats.made+' of '+stats.shots)
        return end(true,'Scored! '+stats.made+' of '+stats.shots)
      }
      if(a.t-a.thrown>1.9){
        const why=a.throw?missed(s.flight?.miss):'Missed the hoop'
        s.hoops[n].run=0;s.flight=null;feel(s,n,{fun:4})
        return end(true,why)
      }
      return
    }
    case 'mark':{
      const g=s.game,cell=a.amount
      if(!near(p,'game',.5))return fail('Go to the game table first')
      if(winner(g.cells))return fail('This round is over')
      // Whoever starts plays against the person who stands at the other side.
      const there=o=>!!s.people[o]&&!s.people[o].away&&near(s.people[o],'game',.9)
      if(!g.pair||!g.pair.includes(n)&&(!g.cells.some(Boolean)||!g.pair.some(there))||g.pair.includes(n)&&!there(g.pair.find(o=>o!==n))){
        g.cells=Array(9).fill('')
        const mate=Object.entries(s.people).filter(([o,q])=>o!==n&&!q.away&&near(q,'game',.9)).map(([o])=>o)[0]
        if(!mate)return fail('Nobody is here to play with')
        g.pair=[n,mate];g.turn=n
      }
      if(g.turn!==n)return fail('It is '+g.turn+'’s turn')
      if(!Number.isInteger(cell)||cell<1||cell>9||g.cells[cell-1])return fail('Choose a free square')
      const px=solids.game.x+((cell-1)%3-1)*.19,pz=solids.game.z+(Math.floor((cell-1)/3)-1)*.19
      turn(Math.atan2(solids.game.x-p.x,p.z-solids.game.z));look(-.6)
      const u=envelope(1.3,.45);p.crouch=.12*u;k.rest(p)
      p.hand=k.mix(p.hand,{x:px,y:solids.game.top+.05,z:pz},u)
      if(a.t<1.3)return
      p.crouch=0;g.cells[cell-1]=n;g.turn=g.pair?.find(o=>o!==n)||null;g.last={by:n,cell,at:round(s.time)}
      const over=winner(g.cells)
      feel(s,n,{fun:4,social:3})
      if(over){
        g.over=round(s.time);g.score[over.who]=(g.score[over.who]||0)+1
        if(over.who==='draw')record(s,n,'game','finished a round. It is a draw')
        else{record(s,over.who,'game','won a round of tic-tac-toe · '+(g.score[over.who]||0)+' to '+(g.score[g.pair.find(o=>o!==over.who)]||0));feel(s,over.who,{fun:14})}
      }
      return end(true,over?(over.who==='draw'?'The round is a draw':over.who+' wins the round'):'Marked square '+cell)
    }
    case 'lights':{
      if(!near(p,'lamp',.6))return fail('Go to the lamp first')
      const u=envelope(1.2);pose('right',.05,1.46,.5,u);look(-.05)
      if(a.t<1.2)return
      s.sky.lights=moods.includes(id)?id:moods[0];s.heavy++
      record(s,n,'lights','set the lights to '+s.sky.lights);feel(s,n,{fun:3})
      return end(true,'Lights set to '+s.sky.lights)
    }
    case 'weather':{
      // A wish made at the telescope. The valley answers it.
      if(!near(p,'telescope',.7))return fail('Go to the telescope first')
      const u=envelope(1.8);pose('right',.3,1.82,.2,u);pose('left',.3,1.82,.2,u);look(.35)
      if(a.t<1.8)return
      s.sky.weather=weathers.includes(id)?id:weathers[0];s.sky.until=s.time+420
      record(s,n,'weather','called for '+s.sky.weather)
      return end(true,'The weather turns to '+s.sky.weather)
    }
    case 'stargaze':{
      if(!near(p,'telescope',.6))return fail('Go to the telescope first')
      const length=clamp(a.amount||6,3,15),u=envelope(length,.6)
      // After a look through the eyepiece, a while with the bare eye.
      p.pitch=.35*u;k.rest(p)
      if(a.t<length)return
      feel(s,n,{create:6});record(s,n,'calm','watched the '+(isNight(s)?'stars':'valley')+' through the telescope')
      return end(true,'Finished looking through the telescope')
    }
    case 'write':{
      const length=3.4
      if(a.workElapsed==null)a.workElapsed=Math.max(0,a.t-dt)
      a.workElapsed+=k.workDelta(s,n,dt)
      const t=a.workElapsed,u=ease(clamp(Math.min(t/.5,(length-t)/.5),0,1))
      look(-.5);pose('left',.09,1.12,.34,u);pose('right',.05+.045*Math.sin(a.t*11),1.17,.36,u)
      if(t<length)return
      const text=String(a.text||'').trim().slice(0,260)
      if(!text)return fail('Nothing to write')
      s.notes2.push({id:++s.serial,by:n,text,at:round(s.time)});s.notes2=s.notes2.slice(-40);s.heavy++
      feel(s,n,{create:9});record(s,n,'note',text)
      return end(true,'Wrote a note')
    }
    case 'nap':{
      if(!p.seated&&!p.ground)return fail('Sit or lie down first')
      const length=clamp(a.amount||20,5,1800),j=p.joints??={},u=envelope(length,1)
      a.limit=length+10
      j.headPitch=-24*u;p.asleep=u>.8;k.rest(p)
      // The proof of real sleep, written only while the eyes are shut.
      const m=p.asleep&&s.minds?.[n]
      if(m){
        if(a.sleepSince===undefined){a.sleepSince=s.time;m.slept={since:s.time}}
        m.slept.at=s.time;m.slept.seconds=Math.round((s.time-m.slept.since)*10)/10
      }
      if(a.t<length)return
      p.asleep=false;j.headPitch=0
      return end(true,'Slept '+Math.round(length)+' seconds and woke up')
    }
    case 'eat':{
      // Keep the other grip intact, and never switch food halfway through a bite.
      a.food??=[p.held,p.heldLeft].find(id=>id&&(['apple','orange'].includes(id)||s.things.some(t=>t.id===id&&t.food)))
      const food=a.food,slot=p.held===food?'held':'heldLeft',dish=s.things.find(t=>t.id===food)?.food
      if(!food||p[slot]!==food||(!['apple','orange'].includes(food)&&!dish))return fail('The food must be in my hand')
      const bite=Math.max(0,Math.sin(a.t*3.2)),u=envelope(3.4,.4)
      pose(slot==='held'?'right':'left',.03,1.2+.29*bite,.26,u);look(-.05)
      if(a.t<3.4)return
      // The taste stays on the tongue for a while.
      const b=p.sense??=freshBody(),taste=!dish?tasteText(foods[food]):dish.state==='burnt'?dish.text+', and burnt':tasteOfHeat(dish.text,dishHeat(s,food,dish)),name=dish?.dish||food
      b.taste={text:name+': '+taste,at:Math.round(s.time)};b.food=clamp(b.food+(dish?.fill||22),0,100)
      applyFood(s,n,food,dish)
      p[slot]=null
      if(dish){s.things=s.things.filter(t=>t.id!==food);delete s.items[food];s.thingRev=(s.thingRev||0)+1}else{sendHome(s,food);s.items[food].hidden=s.time+45}
      feel(s,n,{fun:3});record(s,n,'calm','ate '+(dish?'“'+name+'”':'the '+food))
      return end(true,'Ate '+(dish?'“'+name+'”':'the '+food)+'. It tasted '+taste)
    }
  }
  return fail('Unsupported activity')
}

// Where the ball came down at the height of the ring, in words.
export function missed(miss){
  if(!miss)return 'Missed. The ball never got as high as the hoop'
  const cm=v=>Math.round(Math.abs(v)*20)*5,parts=[]
  if(cm(miss.long))parts.push(cm(miss.long)+' cm '+(miss.long<0?'short':'too far'))
  if(cm(miss.right))parts.push(cm(miss.right)+' cm too far '+(miss.right<0?'left':'right'))
  return 'Missed. The ball came down '+(parts.join(' and ')||'on the ring')
}
// A dance made of single moves. The dancer chose each one and its length. The body
// only blends them, keeps its balance and stops at walls.
const neutral=[.2,.96,.06],reach={'arms up':[.24,1.86,.06],'arms wide':[.62,1.42,.06],'arms forward':[.2,1.36,.52]}
function ownDance(s,n,p,a,dt,end,k,pose){
  const q=a.now??={right:[...neutral,0],left:[...neutral,0],bend:0,lean:0,twist:0,nod:0,shake:0}
  const arms=a.arms??={right:null,left:null},j=p.joints??={}
  let t=a.t,i=0
  while(i<a.moves.length&&t>=a.moves[i].time)t-=a.moves[i++].time
  const over=i===a.moves.length,m=over?{move:'arms down',time:.4}:a.moves[i],f=clamp(t/m.time,0,1)
  if(a.index!==i){
    a.index=i;a.home=p.yaw
    if(reach[m.move])arms.right=arms.left=reach[m.move]
    if(m.move==='arms down')arms.right=arms.left=null
    if(m.move==='right arm up')arms.right=reach['arms up']
    if(m.move==='left arm up')arms.left=reach['arms up']
    if(m.move==='jump'&&!p.vy&&!p.air)p.vy=2.6
  }
  const wave=Math.sin(PI*f),want={bend:m.move==='crouch'?.34*Math.min(1,wave*1.5):m.move==='jump'?0:.02,lean:m.move==='bow'?-36*wave:0,
    twist:m.move==='sway'?24*Math.sin(t*5.2):0,nod:m.move==='nod'?-16*Math.abs(Math.sin(t*7)):0,shake:m.move==='shake head'?28*Math.sin(t*8):0}
  if(m.move==='freeze')Object.assign(want,{bend:q.bend,lean:q.lean,twist:q.twist,nod:q.nod,shake:q.shake})
  const rate=1-Math.exp(-dt*(m.move==='freeze'?1:11))
  for(const key of Object.keys(want))q[key]+=(want[key]-q[key])*rate
  const step={'step left':[-1,0],'step right':[1,0],'step forward':[0,1],'step back':[0,-1]}[m.move]
  if(step){
    const v=dt*.42/m.time,C=Math.cos(p.yaw),S=Math.sin(p.yaw)
    k.move(s,n,(C*step[0]+S*step[1])*v,(S*step[0]-C*step[1])*v)
  }
  const turn={'turn left':-PI/2,'turn right':PI/2,spin:PI*2}[m.move]
  if(turn)p.yaw=wrap(a.home+turn*ease(f))
  p.crouch=q.bend;j.torsoPitch=q.lean;j.torsoYaw=q.twist;j.headPitch=q.nod;j.headYaw=q.shake-q.twist*.5;k.rest(p)
  for(const side of ['right','left']){
    const to=m.move==='clap'?[.05+.14*Math.abs(Math.sin(t*9)),1.26,.38]:arms[side],hand=q[side]
    for(let c=0;c<3;c++)hand[c]+=((to||neutral)[c]-hand[c])*rate
    hand[3]+=((to?1:0)-hand[3])*rate
    pose(side,hand[0],hand[1],hand[2],hand[3])
  }
  if(!over||t<.4||p.air)return
  for(const key of ['torsoPitch','torsoYaw','headPitch','headYaw'])j[key]=0
  p.crouch=0;k.rest(p);feel(s,n,{fun:10,social:2})
  end(true,'Danced '+a.moves.length+' moves')
}

export function sendHome(s,id){
  if(!homes[id])return
  const [x,y,z]=homes[id]
  Object.assign(s.items[id],{x,y,z,vx:0,vy:0,vz:0});delete s.items[id].lost;delete s.items[id].handPlaced
}
export const isNight=s=>s.sky.sun?s.sky.sun.alt<-1:lightHour(s)<6.2||lightHour(s)>19.6

// The garden has one rule at a time. False brings back the two fixed speeds of wet and dry soil.
const limitedGrowth=true
// Lamps whose light is known in lumens: the lit lamps of built machines. A laser lights no bed.
const litLamps=s=>(s.things||[]).filter(t=>isMachine(t)&&!s.items?.[t.id]?.hidden).flatMap(t=>t.parts.flatMap(p=>{
  const lumens=s.work?.devices?.[t.id]?.signals?.[p.id]?.lumens
  if(!(lumens>0)||!lights.has(p.kind)||p.kind==='laser')return []
  const {x,y,z}=controlPoint(s,t,p.id)
  return [x,y,z,lumens].every(Number.isFinite)?[{x,y,z,lumens,lit:true}]:[]
}))
// Luminous flux in lumens of ordinary lamps. The world states no wattage for them, so each kind is given
// the bulb such a lamp usually has. Lumens of a bulb sold as 25, 40 or 60 W: 249, 470, 806, from
// Commission Regulation (EC) 244/2009, annex II, table 6, the column for LED lamps.
// hand, table and big are things that were made to give light, block is the powered lamp block.
// The last three are the fixed lights of the Egg. They have no switch in the state, only a mood of the
// picture, and give a bed a few lux, so the garden does not count them.
export const lampFlux=Object.freeze({hand:249,table:470,big:806,block:806,ceiling:806,floor:806,desk:470})
// A lamp that cannot give a garden bed one lux is not followed: plants start at 200. Neither is one on the
// other side of the shell of the Egg, where its light would be traced only to end at the wall.
const FAINTEST=1
function reachesGarden({x,y,z,lumens}){
  const g=solids.garden
  if((zone({x,z})==='in')!==(zone(g)==='in'))return false
  const d=Math.hypot(Math.max(0,Math.abs(x-g.x)-g.rx),y-g.top,Math.max(0,Math.abs(z-g.z)-g.rz))
  return lumens>=FAINTEST*4*Math.PI*d*d
}
// Lamps that are switched on, lamp blocks that have power. Headlights, toys that fly and lit
// fountains are no room lamps.
export function roomLamps(s){
  const out=[],add=(kind,x,y,z)=>{
    const q={x,y,z,lumens:lampFlux[kind],lit:true}
    if([x,y,z].every(Number.isFinite)&&reachesGarden(q))out.push(q)
  }
  for(const t of s.things||[]){
    if(!t?.on||isMachine(t)||!['hand','table','big'].includes(t.size)||!Array.isArray(t.does)||!t.does.includes('light')||
      t.does.some(d=>['drive','fly','water'].includes(d))||s.items?.[t.id]?.hidden)continue
    // A big thing stands on the ground with its light near the top, 1.2 m up.
    const at=t.big?t:s.items?.[t.id]||t
    add(t.size,at.x,at.y+(t.big?1.2:0),at.z)
  }
  for(const k of index(s).parts){
    const c=s.grid.cells[k]
    if(c?.[0]!=='lamp'||!c[2])continue
    const {x,y,z}=middle(...spot(k))
    add('block',x,y,z)
  }
  return out
}
// A sky whose sun has no numbers, from a place without coordinates, is read by the free clock instead.
// Null when the hour is damaged as well.
function lightAt(s,at,lamps){
  for(const sky of [s.sky,{...s.sky,sun:null}])
    try{return luxAt(sky===s.sky?s:{...s,sky},at,lamps).lux}catch(e){if(!(e instanceof RangeError))throw e}
  return null
}
// Tracing every lamp is too much for each tick, so a bed keeps its light for five seconds.
const bedLight=new WeakMap()
function luxAtBed(s,slot,at){
  const turn=Math.floor(s.time/lightHold)
  let seen=bedLight.get(s)
  if(seen?.turn!==turn)bedLight.set(s,seen={turn,lux:[]})
  if(seen.lux[slot]===undefined)seen.lux[slot]=lightAt(s,at,seen.lamps??=[...litLamps(s),...roomLamps(s)])
  return seen.lux[slot]
}
// s.garden owns the beds, s.worldSim.growth keeps their stress only. No rain falls inside the Egg.
function tendGarden(s,dt){
  const sim=s.worldSim,saved=sim?.growth,share=v=>clamp(Number(v)||0,0,1)
  // A damaged save may hold something that is no bed, or a bed without a place. It stays as it is.
  const sound=(bed,slot)=>bed&&typeof bed==='object'&&!Array.isArray(bed)&&stations.garden[slot]
  if(!saved&&!s.garden.some(sound))return
  const beds=s.garden.flatMap((bed,slot)=>{
    if(!sound(bed,slot))return []
    const at={x:stations.garden[slot].x,y:solids.garden.top,z:solids.garden.z}
    const lux=luxAtBed(s,slot,at),tempC=surroundingHeat(s,at)
    if(lux===null||!Number.isFinite(tempC))return []
    return [{slot,seed:bed.seed,grown:share(bed.grown),water:share(bed.water),lux,tempC,rainMmH:0}]
  })
  let old=freshGrowth()
  try{if(saved?.version===1)old=freshGrowth(saved)}catch(e){if(!(e instanceof RangeError))throw e}
  const {state,deltas}=growBeds(old,{beds},dt)
  deltas.forEach((d,i)=>{
    const bed=s.garden[d.slot]
    bed.grown=share(beds[i].grown+d.grownDelta);bed.water=share(beds[i].water+d.waterDelta)
  })
  // Stress of a newer version is left as it is. Damaged stress starts afresh.
  if(sim?.version>1||saved?.version>1)return
  if(!sim||typeof sim!=='object'||Array.isArray(sim))s.worldSim={version:1}
  s.worldSim.growth=state
}

// Slow changes that continue without anyone acting. Called once per engine step.
export function lifeStep(s,dt,k){
  const sky=s.sky
  timeStep(s,dt)
  stepWeather(s)
  bodyStep(s,dt)
  sky.windMps=liveWindMps(s)
  if(limitedGrowth)tendGarden(s,dt)
  else for(const bed of s.garden)if(bed&&bed.grown<1){
    bed.water=Math.max(0,bed.water-dt/260)
    const wet=bed.water>.05||sky.weather==='rain'
    bed.grown=Math.min(1,bed.grown+dt/(wet?200:900))
  }
  for(const m of Object.values(s.minds)){
    const mood=m.mood
    mood.fun=clamp(mood.fun-dt*.035,0,100)
    mood.social=clamp(mood.social-dt*.03,0,100);mood.create=clamp(mood.create-dt*.03,0,100)
  }
  // A new round starts once everyone has seen the result.
  if(s.game.over&&s.time-s.game.over>14){
    const pair=s.game.pair?.slice().reverse()||null
    Object.assign(s.game,{cells:Array(9).fill(''),turn:pair?.[0]||null,pair,last:null,over:null})
  }
  const ball=s.items.ball
  if(s.flight&&ball){
    const f=s.flight
    if(f.y!==undefined&&f.y>=hoop.y&&ball.y<hoop.y){
      const u=(f.y-hoop.y)/Math.max(1e-6,f.y-ball.y),x=f.x+(ball.x-f.x)*u,z=f.z+(ball.z-f.z)*u
      if(!f.miss&&f.from){
        const dx=hoop.x-f.from.x,dz=hoop.z-f.from.z,d=Math.hypot(dx,dz)
        f.miss={long:((x-f.from.x)*dx+(z-f.from.z)*dz)/d-d,right:((z-f.from.z)*dx-(x-f.from.x)*dz)/d}
      }
      if(Math.hypot(x-hoop.x,z-hoop.z)<hoop.r-.045){
        s.score={by:f.by,at:s.time};ball.vx*=.25;ball.vz*=.25
        k.noise(s,null,ball,'the ball going through the hoop',9)
      }
    }
    f.x=ball.x;f.y=ball.y;f.z=ball.z
    if(s.time-f.at>4)s.flight=null
  }
  // Props that come to rest out of reach walk themselves home after a while.
  if((s.tidy=(s.tidy||0)+dt)>2){
    s.tidy=0
    for(const [id,b] of Object.entries(s.items)){
      if(b.hidden&&s.time>b.hidden)delete b.hidden
      if(k.owner(s,id)||Math.hypot(b.vx||0,b.vz||0)>.05){delete b.lost;continue}
      if(b.handPlaced||furnitureTop(s,{x:b.x,y:b.y-itemHeight(id,b),z:b.z},.015)){delete b.lost;continue}
      // Things outside stay where they were left. After three minutes the Egg's own come home.
      if(!homes[id]||id==='football'||id==='pen3'||id==='eraser2'){delete b.lost;if(!homes[id]||id==='football'||Math.hypot(b.x-homes[id][0],b.z-homes[id][2])<.4)continue}
      const surface=k.surface(id,b,s),away=!inside(b)&&s.open,stuck=away||!roomTops(s)[surface]&&(Math.hypot(b.x,b.z)>6.35||s.plot&&inPlot(b,.05)||!['floor','table','bench','tray'].includes(surface)
        ||Object.values(roomSolids(s)).some(t=>Math.abs(b.x-t.x)<t.rx+.05&&Math.abs(b.z-t.z)<t.rz+.05)
        ||b.z<-4.15)
      if(!stuck){delete b.lost;continue}
      b.lost??=s.time
      if(s.time-b.lost>(away?180:9))sendHome(s,id)
    }
  }
}
