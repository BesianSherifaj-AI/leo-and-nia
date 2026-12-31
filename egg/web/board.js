import {boardSpots} from './places.js'
import {chairUser} from './deskstations.js'
import {markWorkProgress} from './work-session.js'
// The 0.129 m felt edge of the eraser is vertical on the board. The arm must
// traverse these rows. The caller commits a clear only after the last contact.
export function wipePath(lines){
  let x0=1,x1=0,y0=1,y1=0,ink=false
  for(const l of lines){
    let [u,v,x,y,color,width,,m]=l
    if(m?.shape){
      const [a,b,c,d]=box(m.shape)
      ;[u,v]=uv(m,[a,b]);[x,y]=uv(m,[c,d]);color='pigment'
    }
    if(/^#(?:fff|ffffff)$/i.test(color))continue
    if(![u,v,x,y,width].every(Number.isFinite)||Math.min(v,y)<0||Math.max(v,y)>1)return null
    ink=true
    x0=Math.min(x0,u-width/2,x-width/2);x1=Math.max(x1,u+width/2,x+width/2)
    y0=Math.min(y0,v-width,y-width);y1=Math.max(y1,v+width,y+width)
  }
  if(!ink)return []
  x0=Math.max(0,x0);x1=Math.min(1,x1)
  y0=Math.max(0,y0);y1=Math.min(1,y1)
  // Centre the top row just below the highest visible mark.
  const pad=Math.min(.029,(y1-y0)*.5)
  y0+=pad;y1-=pad
  const steps=Math.ceil((y1-y0)/.057),out=[]
  for(let i=0;i<=steps;i++){
    const v=y0+i*(y1-y0)/Math.max(1,steps)
    out.push([i%2?x1:x0,v],[i%2?x0:x1,v])
  }
  return out
}

import {markerHeight,markerReach,paperPalm} from './motion/nib.js'
import {openDesk} from './deskstate.js'
import {box,pathsFor,visibleInk,ownerInk} from './strokes.js'

// The board coordinates remain useful to legacy consumers. Keep a whole
// stroke as one immutable record, even when it took hundreds of motor ticks.
export function frameFor(side){
  const w=side?1.65:1.86
  return {w,x:side==='left'?-.99:side==='right'?.99:0,y:1.43}
}
export function uv(m,[x,y]){
  const f=frameFor(m.side)
  return [.5+(f.x+(x-75)*f.w/150)/4,(2.65-f.y+(y-50)*f.w/150)/2]
}
export function record(m){
  const start=m.shape[0][0],finish=m.trace?.slice(2)||m.shape.at(-1).at(-1)
  return [...uv(m,start),...uv(m,finish),m.color||m.fill,m.width*frameFor(m.side).w/600,m.tool,m]
}
export function boardSegment(from,to,{color,width,style,opacity,layer,by}){
  if(layer!==undefined||opacity!==undefined||by)return [...from,...to,color,width,style||'marker',{
    ...(layer!==undefined?{layer}:{}),...(opacity!==undefined?{opacity}:{}),...(by?{by}:{})}]
  return [...from,...to,color,width,...(style&&style!=='marker'?[style]:[])]
}
export function surface(m){
  const f=frameFor(m.side)
  switch(m.place){
    case 'easel':return {...f,w:1.2,z:-3.80}
    case 'table':return {w:.51,x:3.45,y:.787,z:1.34,flat:true}
    case 'floor':return {w:.75,x:f.x,y:.009,z:-3.05,flat:true}
    case 'tablet':return {w:.285,x:-5.72,y:.804,z:-1.61,flat:true,desk:true}
    default:return {...f,z:-4.25}
  }
}
export function drawingPlace(place){
  return ['easel','table','floor','tablet'].includes(place)?place:'board'
}
// Convert both saved shapes and older board segments to the working frame.
// Leave a gap around the ink, including the thickness of the old pen.
function drawingBounds(l,place,side,gap=0){
    if(drawingPlace(l[7]?.place)!==place||!visibleInk(l))return
    const f=frameFor(side),[u,v]=uv({side},[0,0]),sx=600/f.w,sy=300/f.w
    const m=l[7],shape=m?.shape
    let [x,y,r,b]=shape?box(shape):[Math.min(l[0],l[2]),Math.min(l[1],l[3]),Math.max(l[0],l[2]),Math.max(l[1],l[3])]
    if(!shape||place==='board'){
      if(shape){[x,y]=uv(m,[x,y]);[r,b]=uv(m,[r,b])}
      x=(x-u)*sx;y=(y-v)*sy;r=(r-u)*sx;b=(b-v)*sy
    }else if((m.side||'')!==side&&!['table','tablet'].includes(place)){
      const here=surface({place,side}),there=surface(m),offset=(there.x-here.x)*150/here.w
      x+=offset;r+=offset
    }
    const pad=gap+(shape?m.width*Math.max(...(m.pressure||[1]))/2:l[5]*sx/2)
    x-=pad;y-=pad;r+=pad;b+=pad
    return [x,y,r,b]
}
export function coversOwnerInk(lines,line){
  const place=drawingPlace(line[7]?.place),side=line[7]?.side||'',b=drawingBounds(line,place,side)
  return !!b&&lines.some(l=>{
    const a=ownerInk(l)&&drawingBounds(l,place,side)
    return a&&a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1]
  })
}
export function freeDrawingRoom(lines,place,side='',direction){
  let bounds=null
  for(const l of lines){
    const bnd=drawingBounds(l,place,side,4)
    if(!bnd)continue
    const [x,y,r,b]=bnd
    if(r<=0||b<=0||x>=150||y>=100)continue
    bounds=bounds?[Math.min(x,bounds[0]),Math.min(y,bounds[1]),Math.max(r,bounds[2]),Math.max(b,bounds[3])]:[x,y,r,b]
  }
  if(!bounds)return [0,0,1]
  const [x,y,r,b]=bounds.map((q,i)=>clamp(q,0,i%2?100:150))
  const choices=[[0,0,x,100],[r,0,150-r,100],[0,b,150,100-b],[0,0,150,y]]
  const rooms=choices.map(([l,t,w,h])=>{
    const k=Math.min(w/150,h/100)
    return [l+(w-150*k)/2,t+(h-100*k)/2,k]
  })
  const best=rs=>rs.reduce((a,b)=>a[2]>=b[2]?a:b)
  const room=direction===true||direction==='below'?rooms[2]:direction==='above'?rooms[3]:direction==='beside'?best(rooms.slice(0,2)):best(rooms)
  return room[2]>=.12?room:null
}
export function fitDrawingOps(ops,room,side){
  let [x,y,k]=room
  // Keep even a broad pen's edge, not just its path, inside the free area.
  if(k<1){x+=22.5*k;y+=15*k;k*=.7}
  const [u,v]=uv({side},[x,y]),f=frameFor(side)
  const left=side==='left'?.045:side==='right'?.54:.5-1.86/8
  return ops.map(op=>op.strokes?{...op,strokes:{...op.strokes,width:op.strokes.width*k,
    shape:op.strokes.shape.map(path=>path.map(([a,b])=>[x+a*k,y+b*k]))}}:
    {...op,...(Number.isFinite(op.width)?{width:op.width*k}:{}),
      points:op.points.map(([a,b])=>[u+(a-left)*k*f.w/(side?1.66:1.86),v+(b-.3)*k*f.w/1.86].map(q=>clamp(q,0,1)))})
}
const garden=boardSpots.find(b=>b.id==='garden')
export const gardenBoardFrame={x:garden.x,z:garden.z,yaw:-garden.yaw,offset:4.1}
export function supportPose(id,m={}){
  const board=drawingPlace(m.place)==='board',local=board?{x:0,y:1.65,z:-4.25,w:4}:surface(m)
  const yaw=local.desk?Math.PI/2:0
  if(id!=='garden')return {local,world:{...local,yaw}}
  const f=gardenBoardFrame,z=local.z+f.offset,c=Math.cos(f.yaw),s=Math.sin(f.yaw)
  return {local,world:{...local,x:f.x+local.x*c+z*s,z:f.z-local.x*s+z*c,yaw:yaw+f.yaw}}
}
export function boardView(lines,id,selected,previous){
  let groups=previous?.groups
  if(!groups){
    groups=new Map()
    for(const l of lines){const p=drawingPlace(l[7]?.place);if(!groups.has(p))groups.set(p,[]);groups.get(p).push(l)}
  }
  const place=groups.has(selected)||selected==='board'&&groups.size>1?selected:drawingPlace(lines.at(-1)?.[7]?.place)
  const rows=groups.get(place)||[],m=rows.at(-1)?.[7]
  const labels={board:id==='garden'?'Garden board':'Big board',easel:'easel',table:'table',floor:'floor',tablet:'pen tablet'}
  const f=supportPose(id,m).world,whole=place==='board'
  const camera=[f.x,f.z,whole?(id==='garden'?6:4.3):Math.max(.95,2*f.w),f.y-1.15,{yaw:f.yaw,pitch:whole?(id==='garden'?.32:.24):f.flat?.95:.26}]
  return {place,rows,groups,label:labels[place],labels:previous?.labels||[...groups.keys()].map(p=>labels[p]),camera}
}
// A high mark pivots the pen about the palm. Use the same grip length as
// writingPose so the visible tip lands on the requested surface point.
function boardGrip(f,[x,y]){
  const height=f.y-(y-50)*f.w/150
  const lift=.96*clamp((height-1.77)/.23,0,1)
  const palm={x:f.x+(x-75)*f.w/150,y:height-markerHeight(lift),z:f.z+markerReach(lift)}
  return {height,lift,palm}
}
export function contact(m,point){
  const f=surface(m),[x,y]=point,u=(x-75)*f.w/150,v=(y-50)*f.w/150
  if(f.desk)return paperPalm({x:f.x+v,y:f.y,z:f.z-u},-Math.PI/2)
  if(f.flat)return paperPalm({x:f.x+u,y:f.y,z:f.z+v},0)
  if(m.place==='easel')return {x:f.x+u,y:f.y-v,z:f.z+.15}
  return boardGrip(f,point).palm
}
const plans=new WeakMap(),plansByAction=new WeakMap()
function activeDrawing(a){
  if(!a.contactStep)return a.strokes
  let drawing=plansByAction.get(a)
  if(!drawing){drawing={...a.strokes,contactStep:true};plansByAction.set(a,drawing)}
  return drawing
}
export function travel(m){
  let plan=plans.get(m)
  if(!plan){
    plan=pathsFor(m)
    if(m.contactStep){
      const scale=Math.max(surface(m).w,frameFor(m.side).w)/150
      plan.paths=plan.paths.map(path=>{
        const out=[path[0]]
        for(let i=1;i<path.length;i++){
          const [x,y]=path[i-1],[u,v]=path[i]
          const count=Math.ceil(Math.hypot(u-x,v-y)*scale/.0495)
          for(let j=1;j<count;j++)out.push([x+(u-x)*j/count,y+(v-y)*j/count])
          out.push(path[i])
        }
        return out
      })
    }
    plans.set(m,plan)
  }
  return plan
}
const distance=(p,q)=>Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z)
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
// Centre the mark over the working shoulder. Turning toward a high
// stroke narrows the projection of the shoulder across the board.
export function boardOffset(s,n,y){
  const look=s.cast?.[n]?.look
  const height=look?.height||((look?.body?look.body==='woman':n==='Nia')?1.68:1.8)*(look?.size||1)
  const short=clamp((1.80-height)/.12,0,1)
  return .174-.035*short-(.035+.042*short)*clamp((y-1.56)/.34,0,1)
}
// Travel, pen lifts and contact all use the same surface as the mesh.
// Only the reached prefix is visible, including after interruption or reload.
export function drawPath(s,n,p,a,page,dt,end,{move,steer,mix,highGripStance},handDt=dt){
  const m=a.strokes,f=surface(m),fail=why=>end(false,why)
  const walkDt=Math.min(dt*1.3,handDt)
  if(m.by!==n||!Array.isArray(m.shape)||!m.shape.length)return fail('Invalid drawing or author.')
  if(!a.started){
    if(Object.values(s.people).some(other=>other!==p&&other.action?.op==='wipe'&&(other.action.board||'wall')===(a.board||'wall')))return fail('Wait until the board is wiped.')
    if(drawingSize(s,a,page)>=6000)return fail('The sheet is full. Save it before adding a stroke.')
    if(a.board==='garden'&&['table','tablet'].includes(m.place))return fail('The table and tablet are indoors.')
    // Somebody on the chair of this desk leaves room beside it, also when they sit down meanwhile.
    // Both places measured: Leo and Nia reach the whole tablet, 5 cm further back they do not.
    const near=q=>Object.entries(s.people).find(([who,v])=>who!==n&&!v.away&&Math.hypot(v.x-q.x,v.z-q.z)<.58)?.[0]
    if(m.place==='tablet'){
      const [chair,beside]=[{x:-5.22,z:-1.40},{x:-5.25,z:-1.75}],stand=near(chair)?beside:chair
      if(a.stand&&a.stand.z!==stand.z){delete a.path;a.replans=0}
      a.stand=stand
    }
    const goal=m.place==='tablet'?a.stand:f.desk?{x:-5.22,z:-1.40}:m.place==='table'?{x:3.35,z:1.84}:null
    if(goal){
      const there=steer(s,n,p,a,goal,.035,walkDt)
      if(!there){
        const who=there===false&&a.stand&&near(a.stand)
        return there===false?fail(who?who+' is in front of the tablet.':'No route to the '+m.place):undefined
      }
    }else if(p.z> -2.1||Math.abs(p.x)>2.75)return fail('Approach the drawing surface first.')
    a.started=true;a.reserved=true;a.contactStep=true;a.row=0;a.vertex=0;a.nib=f.flat?'down':'front';a.paperGrip=!!f.flat;a.medium=m.tool;a.pigment=m.fill||m.color
  }
  const motor=activeDrawing(a)
  const {paths,rows}=travel(motor),path=paths[a.row],point=path[a.vertex]
  const grip=!f.flat&&m.place!=='easel'?boardGrip(f,point):null
  const dest=grip?grip.palm:contact(m,point)
  if(grip){a.tipLift=grip.lift;a.inkGoalY=grip.height}
  a.pigment=a.row<rows?m.fill:m.color
  const speed=clamp(s.drawSpeed||1,.25,3),from=p.hand
  if(!f.flat||m.place==='floor'){
    // A high mark needs a step towards the tray, just as for plain pen strokes.
    // Use the same collision limit on both boards. Step back as the mark descends.
    let z=m.place==='floor'?-2.56:m.place==='easel'?-3.18:-3.455
    if(grip){
      const scale=s.cast?.[n]?.look?.size||1
      const high=clamp((grip.height/scale-1.67)/.22,0,1)
      z+=(highGripStance-z)*high
      a.atTray=z
    }
    const dx=dest.x-(f.flat?.2:boardOffset(s,n,dest.y))-p.x,dz=z-p.z,step=walkDt*Math.min(2.1,1.45*speed)
    const shift=clamp(dx,-step,step)
    if(!move(s,n,shift,clamp(dz,-step,step))){
      if(s.people[p.touch?.replace('Blocked by ','')]&&(a.waited=(a.waited||0)+dt)<6)return
      return fail(p.touch)
    }
    a.waited=0
  }
  p.yaw=f.desk?-Math.PI/2:0
  p.crouch+=clamp(clamp(1.15-dest.y,0,.85)-p.crouch,-2*dt,2*dt)
  p.pitch=Math.atan2(dest.y-(1.6-p.crouch),.72)
  const free=!a.vertex,span=distance(from,dest)
  const rate=(free?1.65:a.row<rows?1.24:.78)*speed*Math.min(1,f.w/.86)
  const reach=Math.hypot(dest.x-p.x,dest.z-p.z)
  if(a.lostContact&&a.tip){
    if(grip)a.tipLift=boardGrip(f,a.tip).lift
    const last=contact(m,a.tip)
    const gap=distance(from,last)
    p.hand=gap===0?{...last}:mix(from,last,Math.min(dt*1.3/gap,1))
    a.inkTarget={...p.hand}
    return
  }
  const t=Math.min(1,Math.min(rate*handDt,dt*2.1)/Math.max(span,.000001))
  if(free&&reach>.84){p.hand=mix(from,{x:p.x+.2,y:1.12,z:p.z-.36},t);return}
  if(!free&&reach>.9){p.hand=from;if((a.stuck=(a.stuck||0)+dt)>2)return fail('Move closer to reach this mark.');return}
  a.stuck=0
  p.hand=mix(from,dest,t)
  if(free&&t<1){
    const lift=Math.min(.028,span*.3)
    if(f.flat)p.hand.y+=lift*t
    else p.hand.z+=lift*t
    return
  }
  a.pathReached=t===1
  a.pathTip=t===1?point:point.map((v,i)=>v+(a.tip[i]-v)*(1-t))
  // Interpolate on the board, since a rotating grip follows a curved path.
  if(grip&&t<1){
    const next=boardGrip(f,a.pathTip)
    p.hand=next.palm
    a.tipLift=next.lift
  }
  a.inkTarget={...p.hand}
}
export function resumedDrawing(s,a,page){
  if(a.kept&&a.sheetRun!==page.sheetRun)return [...s.album,...s.gallery].find(g=>g.id===a.kept)
}
export function drawingSize(s,a,page){
  return resumedDrawing(s,a,page)?.lines.length??(a.sheetRun&&page.sheetRun!==a.sheetRun&&(!a.keepSheet||a.separate)?page.lines.filter(ownerInk).length:page.lines.length)
}
// The marks that a drawing has to leave alone. `separate` is a picture of its own beside the
// host's ink: what residents drew there before makes room for it at the first contact.
export function drawingBase(s,a,page){
  const pic=resumedDrawing(s,a,page)
  if(pic)return [...pic.lines.slice(0,a.keptBase||0),...page.lines.filter(ownerInk)]
  return a.sheetRun&&page.sheetRun===a.sheetRun?page.lines.slice(0,page.sheetBase||0):a.separate?page.lines.filter(ownerInk):page.lines
}
// Words of the order kept the sheet, but nothing of the host is on it. The usual life cycle goes on:
// the old picture moves to the album at the first contact. Everybody at this picture follows.
export function freshSheet(s,a,page){
  if(!a.keepSheet||page.sheetRun===a.sheetRun||page.lines.some(ownerInk))return false
  for(const d of [a,...Object.values(s.minds).map(m=>m.doing)])if(d===a||d?.kind==='draw'&&d.sheetRun===a.sheetRun){
    d.keepSheet=false;delete d.direction;delete d.below;delete d.separate
    if(!d.surface)delete d.place
  }
  return true
}
export function sampleDrawing(s,n,p,a,page,actual,dt,end,beginInk){
  const mark=a.inkTarget,fail=why=>end(false,why)
  delete a.inkTarget
  const miss=distance(mark,actual)
  if(a.lostContact){
    if(miss<.00001&&distance(actual,contact(a.strokes,a.tip))<.00001)a.lostContact=false
    return
  }
  if(miss>=.00001){
    if(a.tip&&a.vertex)a.lostContact=true
    a.contactWait=(a.contactWait||0)+dt
    if(a.contactWait>=.9)end(false,'Tool is '+(miss*100).toFixed(1)+' cm short of this drawing point.')
    return
  }
  a.contactWait=0
  const m=activeDrawing(a),{paths}=travel(m),path=paths[a.row],t=a.pathReached?1:0
  const tip=a.tip=a.pathTip,f=surface(m)
  const trace=[a.row,a.vertex,...tip.map(v=>Math.round(v*1e4)/1e4)]
  // A large fill can need many passes. Renew the motor timeout on progress.
  if(t===1)a.limit=Math.max(a.limit||0,a.t+24)
  if(t===1&&++a.vertex===path.length){a.row++;a.vertex=0;delete a.tip}
  const done=a.row===paths.length
  if(!a.paintId){a.paintId=s.drawSerial=(s.drawSerial||0)+1;a.began=Math.round(s.time*1000)/1000}
  const line=record({...m,id:a.paintId,at:a.began,...(done?{}:{trace})})
  if(!visibleInk(line))return fail('The stroke has no visible pigment.')
  if(!a.put&&drawingSize(s,a,page)>=6000)return fail('The sheet is full.')
  if(beginInk?.(line)===false)return
  let i=a.put?page.lines.findLastIndex(l=>l[7]?.id===a.paintId&&l[7]?.by===n&&l[7]?.at===a.began&&l[7]?.trace):-1
  if(i===-1&&a.put)return fail('The drawing was lifted from the board during the stroke.')
  if(i===-1){if(page.lines.length>=6000)return fail('The sheet is full.');i=page.lines.length;a.put=true}
  if(done||trace.some((v,j)=>v!==page.lines[i]?.[7]?.trace?.[j]))markWorkProgress(s,n)
  page.lines[i]=line
  dirty.set(page.lines,Math.min(dirty.get(page.lines)??i,i))
  if(f.desk&&!a.opened&&!chairUser(s,'leo',n)){
    a.opened=true
    openDesk(s,'paint',{},n,'Paint')
  }
  if(done){
    const origin=p.hand,bend=p.crouch
    end(true,'Drew '+(m.part||'stroke')+' with '+paths.length+' pen paths.')
    p.lower={origin,bend,at:s.time,nib:a.nib,tipLift:a.tipLift,paperGrip:a.paperGrip,medium:a.medium,pigment:a.pigment,turned:!!a.board&&a.board!=='wall'};p.hand=origin
  }
}

// The working tail may contain both artists. Edits replace the array,
// causing one full refresh even when its length and last mark are unchanged.
const dirty=new WeakMap()
export function publishInk(out,id,q,full){
  const lines=q.of().lines,start=dirty.get(lines)
  if(full||q.rows!==lines||q.sent>lines.length)(out.sheets??={})[id]=lines
  else if(start!=null&&start<q.sent)(out.inkTail??={})[id]=[start,lines.slice(start)]
  else if(q.sent<lines.length)(out.inks??={})[id]=lines.slice(q.sent)
  q.rows=lines;q.sent=lines.length;dirty.delete(lines)
}
// What a look at a sheet finds. The marks themselves are counted, never a note or a plan about them.
export function marksOn(lines,limit=14){
  const parts=new Map()
  let plain=0
  for(const l of lines||[]){
    const m=l[7]
    if(!m?.shape){if(l[4]!=='#ffffff')plain++;continue}
    const name=m.part||'unnamed stroke'
    parts.set(name,(parts.get(name)||0)+1)
  }
  const named=[...parts].map(([name,count])=>name+(count>1?' ×'+count:''))
  const all=[...named.slice(0,limit),...(named.length>limit?[(named.length-limit)+' more']:[]),...(plain?['loose pen lines']:[])]
  return all.length?all.join(', '):'nothing'
}
