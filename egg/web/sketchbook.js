// Private notes and measured evidence. No prompt or motor chooses a subject.
import {box,brushStroke,middle,transform,checkBounds,compile,medium,pathsFor,saveBrush,ownerInk,visibleInk} from './strokes.js'
import {record,frameFor,drawingPlace,freeDrawingRoom,fitDrawingOps,resumedDrawing,drawingBase,freshSheet,coversOwnerInk} from './board.js'
import {mayWipeDrawing,protectedDrawingReason} from './activities.js'
import {inked} from './checkMarks.js'
import {bases,drySeconds} from './media.js'
import {paintPage} from './ink.js'

const round=x=>Math.round(x*10)/10
const light=h=>{
  const f=i=>{const x=parseInt(h.slice(i,i+2),16)/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}
  return .2126*f(1)+.7152*f(3)+.0722*f(5)
}
const intersects=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1]
const merge=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])]
export function facts(lines,now=0,side=''){
  const parts=new Map(),areas=[],outside=new Set(),wet=new Set()
  let contrast=0,other=0
  for(const l of lines){
    const m=l[7]
    if(!m?.shape||m.side!==side){other++;continue}
    const name=(m.by||'')+'/'+(m.part||'#'+m.id)
    const b=box(m.shape),half=m.width*Math.max(...m.pressure)/2
    const padded=b.map((v,i)=>v+(i<2?-half:half))
    if(padded[0]<0||padded[1]<0||padded[2]>150||padded[3]>100)outside.add(name)
    if(m.at+drySeconds(m.tool)>now&&drySeconds(m.tool))wet.add(name)
    parts.set(name,parts.has(name)?merge(parts.get(name),b):b)
    const y=light(m.color||m.fill),p=light(bases[m.paper])
    contrast=Math.max(contrast,(Math.max(p,y)+.05)/(Math.min(p,y)+.05))
    areas.push(padded)
  }
  const labels=[...parts].slice(-6),overlap=[],sizes=[]
  labels.forEach(([name,b],i)=>{
    sizes.push(name+' '+round(b[2]-b[0])+'×'+round(b[3]-b[1])+' at '+b.slice(0,2).map(round).join(','))
    for(const [other,a] of labels.slice(0,i))if(intersects(a,b))overlap.push(other+' & '+name)
  })
  const empty=[]
  for(let i=0;i<9;i++){
    const x=i%3*50,y=Math.floor(i/3)*100/3
    if(!areas.some(b=>intersects(b,[x,y,x+50,y+100/3])))empty.push(['top','middle','bottom'][Math.floor(i/3)]+' '+['left','centre','right'][i%3])
  }
  const short=s=>[...s].slice(0,4).join(', ')||'none'
  return [areas.length+' marks here, '+other+' elsewhere or older.',sizes.join('. '),
    'Overlapping bounds: '+short(overlap)+'. Outside including width: '+short(outside)+'.',
    'Thirds clear of bounds: '+short(empty)+'. Wet: '+short(wet)+'.',
    contrast?'Max pigment/paper contrast '+round(contrast)+':1 before opacity.':''].filter(Boolean).join(' ')
}
export function lookBack(canvas,lines,side='',options={}){
  const zoom=options.zoom
  const [x,y,w,h]=zoom||[0,0,150,100]
  const paired=!!side&&!zoom
  canvas.width=1024;canvas.height=paired?332:Math.round(1024*h/w)
  // It is read back at once, so it stays in main memory. Only the first context decides that.
  const g=canvas.getContext('2d',{willReadFrequently:true})
  paintPage(canvas,lines,{side,zoom,paper:'#fff'})
  if(options.grid){
    const f=frameFor(side)
    const k=paired?1024*f.w/(3.76*150):1024/w
    const ox=paired?(1.88+f.x-f.w/2)*1024/3.76:-k*x,oy=paired?(332-100*k)/2:-k*y
    g.save();g.strokeStyle='#467aa55c';g.fillStyle='#41779d';g.lineWidth=.7;g.font='12px sans-serif'
    for(let i=0;i<=150;i+=10){
      const a=ox+i*k,b=oy+i*k
      g.beginPath();g.moveTo(a,oy);g.lineTo(a,oy+100*k)
      g.fillText(i,a+2,Math.max(13,oy+13))
      if(i<=100){g.moveTo(ox,b);g.lineTo(ox+150*k,b);g.fillText(i,Math.max(1,ox+1),b-2)}
      g.stroke()
    }
    g.restore()
  }
  return canvas.toDataURL('image/jpeg',.94)
}
const quit=why=>{throw Error(why)}
export function edit(lines,by,cmd,protectedMarks=lines.filter(ownerInk)){
  const who=l=>l[7]?.by===by
  if(cmd.d==='undo'){
    const i=lines.findLastIndex(who)
    if(i<0)quit('No mark of yours to undo.')
    return lines.filter((_,j)=>j!==i)
  }
  if(cmd.d==='guides off')return lines.filter(l=>!who(l)||l[7].layer!=='guide')
  const owned=lines.filter(l=>who(l)&&l[7].part===cmd.part)
  if(!cmd.part||!owned.length)quit('No part of yours named '+cmd.part+'.')
  if(cmd.d==='remove')return lines.filter(l=>!owned.includes(l))
  const center=middle(owned.flatMap(l=>l[7].shape))
  return lines.map(l=>{
    if(!owned.includes(l))return l
    const m=l[7],shape=transform(m.shape,cmd,center)
    checkBounds(shape)
    const options={...m,color:m.color||'none'}
    for(const name of ['color','fill','tool','width','pattern','opacity','pressure','layer'])if(cmd[name]!=null)options[name]=cmd[name]
    if(!options.fill||options.fill==='none')delete options.pattern
    const updated={...m,...medium(options),shape}
    if(m.trace)quit('A partial mark can be removed, not transformed.')
    pathsFor(updated)
    const line=record(updated)
    if(by!=='You'&&coversOwnerInk(protectedMarks,line))quit(protectedDrawingReason)
    return line
  })
}
const sheet=(s,a)=>a.board&&a.board!=='wall'?s.boards[a.board]:s
const startsNew=(page,a)=>!!a.sheetRun&&(!a.keepSheet||a.separate)&&page.sheetRun!==a.sheetRun
export function seeDrawing(s,n,a,picture,eyes){
  const page=sheet(s,a),mind=s.minds[n],book=mind.sketchbook,side=a.shared?'':a.side||''
  const lines=resumedDrawing(s,a,page)?.lines||page.lines
  const view=mind.vision!==false&&!!(a.turn||a.mate||lines.length)
  const study=a.studyPage&&book?.pages.findLast(p=>p.title===a.studyPage)
  return {studio:[a.place||'board',a.paper||lines.find(l=>l[7]?.paper)?.[7].paper||'whiteboard',a.scrap?'on scrap':book?.underScrap?'Previous sheet stored under scrap at '+book.underScrap.board:'',a.series||'',
    facts(lines,s.time,side),a.keepSheet?(a.separate?'The marks of your host stay.':'The existing marks stay.')+' Submit the new drawing in normal sheet coordinates, and it fits into the free area.': '',
    book?.notes?.slice(-3).join(' '),book?.pages?.length?'Sketchbook: '+book.pages.map(p=>p.title).slice(-5).join(', '):''].join(' '),
    image:view?picture?.(lines,side,a.look):undefined,studyPage:study?.title,mate:a.mate,side,brushes:book?.brushes,
    ...(view&&study?{reference:picture?.(study.lines,'')}:view&&a.observe?{referenceAt:Date.now(),reference:eyes?.(n,undefined,undefined,true)}:{})}
}
function viewOptions(r){
  if(r.zoom){
    const [x,y,w,h]=r.zoom
    if(![x,y,w,h].every(Number.isFinite)||x<0||y<0||x+w>150||y+h>100||w<2||h<2||h/w>1.5||w/h>5)quit('Zoom must fit the sheet, be at least 2×2 and have aspect 2:3 to 5:1.')
  }
  return {zoom:r.zoom,grid:!!r.grid}
}
export function drawTurn(s,n,a,r,boardFor){
  const mind=s.minds[n],book=mind.sketchbook??={notes:[],pages:[]}
  const changes=[],marks=[]
  let brushes=book.brushes
  try{
    const group=s.drawingOrders?.[a.sharedOrder],look=viewOptions(r),shared=group?false:r.shared??a.shared??false
    let side=shared?'':a.side||''
    const askedPlace=group?.place||(a.keepSheet&&a.place?a.place:r.place)
    const board=askedPlace==='wall'?'garden':a.board||'wall'
    const page=sheet(s,{board})
    if(board!==(a.board||'wall')&&(a.mate||a.scrap||sheet(s,a).lines.length||page.lines.length||boardFor?.(s,n,{wish:board})!==board))
      quit('The outdoor wall needs a free garden board, a clear route and a new sheet.')
    const protectedMarks=mayWipeDrawing(s,n)?[]:page.lines.filter(ownerInk)
    if(protectedMarks.length&&!a.keepSheet)a.keepSheet=a.separate=true
    const pic=protectedMarks.length?null:resumedDrawing(s,a,page),pending=!!pic||startsNew(page,a)
    const base=a.keepSheet?drawingBase(s,pic?a:{...a,kept:0},page):[]
    let lines=pic?.lines||(pending?[]:page.lines),scrap=a.scrap,studyPage
    const owned=lines.slice(base.length).find(l=>l[7]?.side===side)?.[7]
    let place=askedPlace||owned?.place||a.place||'board'
    let paper=group?.paper||r.paper||owned?.paper||a.paper||({wall:'wall',table:'sketch',easel:'canvas'}[place]||'whiteboard')
    if(owned&&(owned.paper!==paper||owned.place!==place)&&!r.strokes.some(t=>t.d==='scrap'))quit('Choose the paper and place on a fresh sheet.')
    for(const t of r.strokes){
      const op=t.d
      if(op==='look')continue
      if(op==='save brush'){
        brushes=saveBrush(brushes||[],t);changes.push('Saved a brush.');continue
      }
      if(op==='study page'){
        if(!book.pages.some(p=>p.title===t.part))quit('No sketchbook page named '+t.part+'.')
        studyPage=t.part;continue
      }
      if(['undo','guides off','change','remove'].includes(op)){
        if(marks.length)quit('Edit previous marks before drawing new ones.')
        if(pic)quit('Make the first new mark before editing the resumed sheet.')
        lines=[...base,...edit(lines.slice(base.length),n,t,protectedMarks)];changes.push(op+' '+(t.part||''));continue
      }
      if(op==='scrap'||op==='return'){
        if(a.keepSheet)quit('The reference stays on this sheet.')
        if(pending&&page.lines.length)quit('Make the first new mark before switching sheets.')
        if(a.mate||marks.length)quit('Switch sheets alone and before making marks.')
        if(op==='scrap'){
          if(scrap||book.underScrap)quit('You already have a sheet under scrap. Return to it first.')
          scrap={lines,paper:a.paper,place:a.place};lines=[];paper=r.paper||'sketch'
        }else{
          scrap??=book.underScrap?.board===(a.board||'wall')?book.underScrap:null
          if(!scrap)quit('No sheet to return to.')
          lines=scrap.lines;paper=scrap.paper||'whiteboard';place=scrap.place||'board';scrap=null
        }
        changes.push(op);continue
      }
      if(op==='keep page'){
        if(!lines.some(visibleInk)||marks.length)quit('Keep a visible page before adding new strokes.')
        if(book.pages.length+changes.filter(c=>typeof c==='object').length>=24)quit('Your 24-page sketchbook is full.')
        changes.push({title:r.title||t.part||'Study',series:r.series||a.series||'',at:s.time,lines:lines.slice()});continue
      }
      marks.push(brushStroke(t,brushes||[]))
    }
    if(a.board==='garden'&&['tablet','table'].includes(place))quit('The table and tablet are indoors.')
    if((a.mate||group?.participants.length>1)&&['table','tablet'].includes(place))quit('Two can share the board or easel.')
    if(scrap&&r.then==='give up'){
      lines=scrap.lines;paper=scrap.paper||'whiteboard';place=scrap.place||'board';scrap=null
    }
    if(scrap&&r.then==='finished')quit('Return from scrap before finishing.')
    let room
    const fellowMarks=group?.participants.length>2?lines.filter(l=>l[7]?.by&&l[7].by!==n&&l[7].side===side):[]
    if((a.keepSheet||fellowMarks.length)&&marks.length){
      const shapePlace=drawingPlace(place)
      const refs=[...new Set([...base,...protectedMarks,...fellowMarks])]
      room=freeDrawingRoom(refs,shapePlace,side,a.direction||a.below)
      if(!room&&!group&&!a.ops?.length&&!a.mate)for(const candidate of ['left','right']){
        room=freeDrawingRoom(refs,shapePlace,candidate,a.direction||a.below)
        if(room){side=candidate;break}
      }
      if(!room){
        // Only the residents' own earlier picture is in the way: it goes to the album, and a fresh sheet starts.
        if(!protectedMarks.length&&!fellowMarks.length&&freshSheet(s,a,page))return drawTurn(s,n,a,r,boardFor)
        quit(protectedDrawingReason)
      }
    }
    let fresh=compile(marks,{by:n,side,paper,place,board})
    if(room)fresh=fitDrawingOps(fresh,room,side)
    if(lines.length+fresh.length>6000)quit('The sheet holds up to 6000 marks.')
    if(group&&fresh.length){group.place??=place;group.paper??=paper}
    if(r.note)book.notes=[...book.notes,r.note].slice(-24)
    if(brushes!==book.brushes)book.brushes=brushes
    for(const q of changes)if(typeof q==='object')book.pages.push(q)
    if(scrap&&!a.scrap)book.underScrap={...scrap,board:a.board||'wall'}
    if(!scrap&&(a.scrap||changes.includes('return')))delete book.underScrap
    if(!pending&&lines!==page.lines){page.lines=lines;page.boardTitle=null;delete page.boardSaved;s.heavy++}
    Object.assign(a,{board,paper,place,side,look,shared,scrap,studyPage,observe:!!r.observe,series:r.series||a.series})
    if(r.lookAt||Number.isFinite(r.turnView)){
      a.study=r.lookAt?{op:'look',target:r.lookAt}:{op:'turn',amount:r.turnView}
      a.observe=true
    }
    a.ops=[...(a.ops||[]),...fresh]
    a.log.push(...changes.map(q=>typeof q==='string'?q:'Kept '+q.title),...marks.map(m=>'- '+(m.part||m.d.slice(0,32))+' · '+inked(m)))
    a.log=a.log.slice(-36)
    if(r.title)a.name=r.title
  }catch(e){
    a.log.push('Nothing changed. '+e.message)
    r.then='keep going'
  }
}
