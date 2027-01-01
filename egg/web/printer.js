// The queue belongs to the saved grid. No wall clock, render callback or browser
// can finish a job. A paid reservation stays with its job until used or cancelled.
import {kinds,sound,spot} from './grid.js'
import {blockLabel,resolveBlock} from './blockkit.js'
import {solids} from './places.js'
import {shapes,checkThing,isMachine,sizes} from './things.js'
import {ROOM,storeAt,storeThing,formTools} from './store.js'
import {checkForm,whyNot} from './forms.js'

const capacity=120
const fresh=()=>({serial:0,queue:[],tray:null,spools:[capacity,capacity],reserve:720})
const sum=a=>a.reduce((n,x)=>n+x,0)
const fail=why=>{throw Error(why)}
const clone=o=>JSON.parse(JSON.stringify(o))
function cue(s,kind,value){
  sound(s,'0,0,0',kind,value)
  Object.assign(s.grid.shots.at(-1),{x:solids.fabricator.x,y:1,z:solids.fabricator.z})
}
const small=j=>({id:j.id,by:j.by,name:j.name,kind:j.kind,count:j.count,cost:j.cost,
  ...(j.layers?{layers:j.layers,support:j.support}:{}),remaining:Math.max(0,j.seconds-j.elapsed),progress:j.elapsed/j.seconds,paused:j.paused})
// A make action at the machine already owns an item. Display it here only,
// never duplicate it on the tray or persist a lock across an interruption.
export function onBed(s){
  for(const p of Object.values(s.people||{})){
    const a=p.action
    if(a?.op==='make'&&a.plate&&a.id)return a
  }
}
export function printerState(s){
  const m=s.grid?.fabricator||fresh()
  const a=onBed(s),seconds=a&&Math.max(3,Math.min(14,2+a.thing.parts.length*.55))
  const legacy=a?{id:a.id,name:a.thing.name,by:a.thing.by,progress:Math.min(1,(a.t-a.begin)/seconds),remaining:Math.max(0,seconds-a.t+a.begin)}:null
  return {legacy,queue:m.queue.map(small),tray:m.tray?small(m.tray):null,spools:m.spools.slice(),reserve:m.reserve,capacity}
}
// The same line for the building site, the machine itself and what a resident reads there.
export function printerStatus(s){
  const m=printerState(s)
  return 'Filament '+m.spools.join('+')+', reserve '+m.reserve+'. Tray '+(m.tray?'#'+m.tray.id+' '+m.tray.count+' '+m.tray.name:'empty')+
    '. Queue '+(m.queue.map(j=>'#'+j.id+' '+j.name+' by '+j.by+' '+(j.paused?'paused':Math.ceil(j.remaining)+' s')).join(', ')||'empty')+'.'
}
export const atPrinter=p=>Math.hypot(p.x-solids.fabricator.x,p.z-solids.fabricator.z)<=1.35
// The viewer receives one geometry description on job change, never a mesh per tick.
export function printerPiece(s){
  const m=s.grid?.fabricator
  const a=onBed(s)
  if(a){
    const thing=a.thing
    return {kind:isMachine(thing)?'assembly':'gadget',thing,span:sizes[thing.size]||.34,assets:dependencies(s,thing.parts.map(p=>p.ref))}
  }
  return m?.tray?.piece||m?.queue[0]?.piece||null
}
export function flight(s){
  const q=s.prints?.[0]
  if(!q)return null
  const count=q.total>120?3:1
  return {name:q.name,by:q.by,...(q.layers?{layers:q.layers}:{}),x:q.x,y:q.y,z:q.z,to:q.to||null,done:q.i,total:q.total,more:s.prints.length-1,
    next:q.list.slice(q.i,q.i+count),progress:q.layers?Math.floor(q.elapsed/q.seconds*q.layers)/q.layers:Math.max(0,Math.min(1,q.wait||0))}
}

function dependencies(s,refs){
  const assets=Object.create(null)
  function visit(id){
    if(!id||Object.hasOwn(assets,id))return
    if(!Object.hasOwn(s.work?.shelf||{},id))fail('find saved solid '+id+'.')
    const a=assets[id]=s.work.shelf[id]
    for(const node of a.data.nodes||a.data.parts||[])visit(node.ref)
  }
  refs.forEach(visit)
  return assets
}
function design(s,{name,kind,size,count}){
  if(typeof name!=='string'||!name.trim()||name.length>96)fail('print without a name or library ID (1–96 letters).')
  const word=name.trim().toLowerCase(),match=q=>[q.ref,q.id,q.title,q.name].some(v=>v!=null&&String(v).toLowerCase()===word)
  const wants=k=>!kind||kind===k
  const span=size==null||size==='' ? .34 : Object.hasOwn(sizes,size)?sizes[size]:Number(size)
  const exact=s.work?.shelf?.[name]?.data?.model
  if(exact&&wants('solid')){
    const asset=s.work.shelf[name],metres=size==null||size===''?exact.box.span/100:span
    if(asset.data.indicatorStock)fail('print counted indicator parts. Print only the case.')
    const large=metres>.4000001
    if(asset.data.stlMM){
      if(size!=null&&size!=='')fail('resize this STL. Its scale is fixed in millimetres.')
      if(metres<.005||large)fail('fit this STL on the indoor printer. The longest side must be 5 to 400 mm.')
    }
    if(!Number.isFinite(metres)||metres<.005||metres>24)fail('fit the Model print. Use 0.005 to 24 metres.')
    const scale=metres*100/exact.box.span
    const support=Math.ceil(exact.support*scale**3),volume=exact.volume*scale**3
    const layers=Math.ceil(exact.box.size[1]*scale/(large?1:.12))
    const unit=Math.ceil((volume+support)/(large?125000:350))
    const assets={[name]:{...asset,data:{nodes:[],model:exact}}}
    return {kind:'solid',name:asset.name,ref:name,assets,span:metres,layers,support,unit:Math.max(1,unit),large}
  }
  if(!Number.isFinite(span)||span<.08||span>.62)fail('fit that size. Use hand, table or 0.08 to 0.62 metres.')
  const block=wants('block')&&resolveBlock(s,name)
  if(block){
    if(size!=null&&size!==''&&Number(size)!==.5)fail('resize a working grid block. It stands in a 0.5 m cell.')
    const unit=s.grid.types?.[block]?.price??(kinds[block]?.part?7:4)
    return {kind:'block',name:blockLabel(block),block,count,span:.5,unit}
  }
  if(count!==1)fail('stack different objects. Only blocks print in batches.')
  const assets=Object.values(s.work?.shelf||{}).filter(q=>wants(q.kind)&&match(q))
  const asset=assets.find(a=>a.ref===word)||assets[0]
  if(assets.length>1&&!assets.some(a=>a.ref===word))fail('choose between versions. Give the library ID.')
  if(asset?.data?.model)return design(s,{kind:'solid',name:asset.ref,size,count})
  if(asset?.data?.indicatorStock)fail('print counted indicator parts. Print only the case.')
  if(asset?.kind==='solid')return {kind:'solid',name:asset.name,ref:asset.ref,assets:dependencies(s,[asset.ref]),span}
  if(asset?.kind==='assembly'){
    const thing=checkThing({...asset.data,v:2,ref:asset.ref,name:asset.name,does:[]},s.work.shelf)
    return {kind:'assembly',name:asset.name,thing,assets:dependencies(s,thing.parts.map(p=>p.ref)),span,model:!!size||['big','ride'].includes(thing.size)}
  }
  if(s.things?.some(q=>q.indicatorKit&&match(q)))fail('copy a counted indicator. Print only the case.')
  const original=(s.things||[]).find(q=>!isMachine(q)&&match(q))
  if(wants('gadget')&&original){
    if(original.done<original.parts.length)fail('copy an unfinished gadget.')
    return {kind:'gadget',name:original.name,thing:checkThing(original),span:size?span:Math.min(.62,sizes[original.size]||.34)}
  }
  if(wants('part')&&shapes.includes(word)){
    const part={name:word,shape:word,at:[5,5,5],size:[10,10,10],color:'#ba7540'}
    return {kind:'part',name:word,span,thing:checkThing({name:word,parts:[part]})}
  }
  const paper=wants('drawing')&&[...(s.album||[]),...(s.gallery||[])].find(match)
  if(paper){
    if(!paper.lines?.length||paper.lines.length>2600)fail('make a relief from an empty drawing or more than 2600 lines.')
    return {kind:'drawing',name:paper.title,lines:paper.lines,span}
  }
  const site=wants('build')&&s.grid.makes?.find(q=>q.done&&match(q))
  const lot=wants('build')&&s.world?.find(match)
  if(site||lot){
    const cells=[],forms=[]
    if(site){
      for(const [key,[id,dir]] of Object.entries(s.grid.cells)){
        const [x,y,z]=spot(key)
        if(x>=site.x&&x<site.x+site.w&&z>=site.z&&z<site.z+site.d)cells.push([x,y,z,id,dir])
      }
      for(const f of s.forms||[])if(f.make===site.id)forms.push(f)
    }else cells.push(...lot.cells)
    if(!cells.length&&!forms.length)fail('print an empty site.')
    if(cells.length>20000||forms.length>160)fail('fit more than 20000 blocks or 160 shapes in a model.')
    return {kind:'build',name:(site||lot).name,span,cells,forms,assets:dependencies(s,forms.map(f=>f.ref))}
  }
  fail('find “'+name+'”. Give a block, part, finished build, drawing, gadget or workshop ID.')
}

function take(s,by,j){
  const p=s.people[by],host=by==='You',chest=host?storeAt(s,'egg'):null
  const hand=!p?.held?'held':!p.heldLeft?'heldLeft':null
  if(!host){
    if(!p||p.away||!atPrinter(p))fail('reach the tray. Go to the fabricator.')
    if(!hand)fail('take it. Both hands are full.')
  }
  const a=j.piece
  if(a.block){
    const bag=chest?chest.blocks:(p.bag??={})
    if(sum(Object.values(bag))+j.count>(chest?ROOM.chest:ROOM.bag))fail('fit the whole stack in the '+(chest?'chest.':'bag.'))
    bag[a.block]=(bag[a.block]||0)+j.count
  }else{
    if(chest&&chest.things.length>=ROOM.things)fail('fit a thing in the Egg chest.')
    if(s.things.length>=60)fail('add another thing. There are 60 in the world.')
    const id='t'+(s.thingId=(s.thingId||0)+1)
    const real=a.thing&&!a.model,measures={}
    const t=real?clone(a.thing):checkThing({name:a.name,parts:[{shape:'box'}]})
    if(!isMachine(t)){
      t.size=a.span<=.34?'hand':'table'
      t.printSpan=a.span
      if(!real){
        t.printed=a
        const model=a.assets?.[a.ref]?.data?.model
        if(model){
          if(s.work?.shelf?.[a.ref]?.data?.stlMM)t.printJob=j.id
          // Model measures the solid in cm and kg before any print size override.
          const scale=a.span*100/model.box.span
          measures.half=model.box.size.map(v=>v*scale/200)
          if(Number.isFinite(model.kg))measures.kg=model.kg*scale**3
          if(model.parts.some(p=>p.joint))t.does=['motor']
        }
      }
    }
    s.things.push({...t,...measures,id,by:j.by,at:s.time,done:t.parts.length,on:false,big:0,x:solids.fabricator.x,y:.74,z:solids.fabricator.z,yaw:0,v:0})
    s.items[id]={...measures,x:solids.fabricator.x-.33,y:.74,z:solids.fabricator.z,vx:0,vy:0,vz:0}
    if(chest)storeThing(s,chest,id,t.name,by)
    else{p[hand]=id;Object.assign(s.items[id],hand==='held'?p.hand:p.left)}
    s.thingRev=(s.thingRev||0)+1
  }
  if(chest){s.storeRev=(s.storeRev||0)+1;s.heavy=(s.heavy||0)+1}
  return 'Took '+j.count+' '+j.name+' from the tray '+(chest?'to the Egg chest.':a.block?'into my bag.':'in my '+(hand==='held'?'right':'left')+' hand.')
}
export function printerCommand(s,by,cmd){
  try{
    const m=s.grid.fabricator??=fresh(),{op,name,id}=cmd,count=cmd.count??1
    if(!Number.isInteger(count)||count<1||count>64)fail('use that count. Choose 1 to 64.')
    if(op==='print'){
      if(m.queue.length>=12)fail('queue more than 12 jobs.')
      const piece=design(s,{...cmd,count}),cost=count*(piece.unit||Math.ceil(2+piece.span**3*140))
      if(piece.layers&&count!==1)fail('stack model prints.')
      if(piece.large){
        const {x,z}=cmd
        if(![x,z].every(v=>Number.isFinite(v)&&Math.abs(v)<=80))fail('fly without a site. Give x and z in metres on open land.')
        if((s.prints?.length||0)>=12)fail('queue more than 12 flights.')
        const model=piece.assets[piece.ref].data.model
        const [w,h,d]=model.box.size.map(v=>v*piece.span/model.box.span)
        const f=checkForm({shape:'custom',ref:piece.ref,x,z,y:h/2,w,h,d,by})
        const why=whyNot(s,f,formTools(s),false)
        if(why)fail('start there. '+why)
        if(m.reserve<cost)fail('reserve '+cost+' units for the flight. '+m.reserve+' left.')
        const seconds=5+piece.layers*.35+cost*.72
        const job={id:s.printId=(s.printId||0)+1,name:piece.name,by,list:[{f}],i:0,total:1,x,y:h+1,z,to:[x,h,z],
          bad:0,why:'',elapsed:0,seconds,layers:piece.layers,support:piece.support,cost}
        ;(s.prints??=[]).push(job);m.reserve-=cost
        s.work.rev++;s.heavy=(s.heavy||0)+1
        return 'Flying printer #'+job.id+' queued at '+x+', '+z+'. '+piece.layers+' layers, '+cost+' reserve units including ~'+piece.support+' cm³ supports, '+Math.ceil(seconds)+' s.'
      }
      if(JSON.stringify(piece).length>350000)fail('store this model. Limit 350000 characters.')
      const booked=sum(m.queue.map(j=>j.cost-j.used)),free=sum(m.spools)-booked
      if(cost>free)fail('reserve '+cost+' units. '+free+' free of 240. Refill spools, wait or print fewer.')
      const job={id:++m.serial,by,name:piece.name,kind:piece.kind,count,cost,...(piece.layers?{layers:piece.layers,support:piece.support}:{}),seconds:4+cost*.44+(piece.layers||0)*.13,elapsed:0,used:0,paused:false,piece:clone(piece)}
      const same=m.queue.filter(j=>j.by===by&&j.name===job.name).map(j=>'#'+j.id)
      m.queue.push(job);cue(s,'place',1)
      const before=m.queue.length-1
      return (same.length?'This is one more copy, '+same.join(', ')+' of the same print '+(same.length>1?'wait':'waits')+' already. ':'')+'Queued #'+job.id+' '+count+' '+piece.name+(piece.layers?' ('+piece.layers+' layers, ~'+piece.support+' cm³ supports)':'')+(piece.model?' (scale model)':'')+' for '+cost+' units, '+Math.ceil(job.seconds)+' s of printing. It prints by itself'+(before?' after '+before+' other'+(before>1?'s':''):'')+(m.tray?', once the tray is empty. '+m.tray.name+' #'+m.tray.id+' lies on it':'')+', then lies on the tray until it is collected.'
    }
    if(op==='refill'){
      const room=2*capacity-sum(m.spools)
      if(!room)fail('refill full spools.')
      let amount=Math.min(room,m.reserve)
      if(name){
        const bag=by==='You'?storeAt(s,'egg').blocks:s.people[by]?.bag
        const block=resolveBlock(s,name)
        if(!block||s.grid.types?.[block]||kinds[block]?.part||!(bag?.[block]>=count))fail('load that stock. Supply plain blocks from the bag or Egg chest.')
        if(count>room)fail('load more than '+room+' blocks.')
        amount=count;bag[block]-=count;s.storeRev=(s.storeRev||0)+1
      }else if(amount)m.reserve-=amount
      else fail('refill without stock. Load plain blocks by name.')
      const first=Math.min(capacity-m.spools[0],amount)
      m.spools[0]+=first;m.spools[1]+=amount-first;cue(s,'thump',1)
      return 'Refilled '+amount+' units. '+sum(m.spools)+' on spools.'
    }
    if(op==='take'){
      if(!m.tray||id!=null&&Number(id)!==m.tray.id)fail('take that job. It is not on the tray.')
      const result=take(s,by,m.tray);m.tray=null;cue(s,'place',1);return result
    }
    if(!['pause','resume','cancel'].includes(op))fail('recognise that printer command.')
    const j=id==null?m.queue[0]:m.queue.find(j=>j.id===Number(id))
    if(!j)fail('find that waiting job.')
    if(by!=='You'&&by!==j.by)fail('change another author’s job.')
    if(op==='cancel'){
      m.queue.splice(m.queue.indexOf(j),1);cue(s,'thump',1)
      return 'Cancelled #'+j.id+'. Released '+(j.cost-j.used)+' units, '+j.used+' already used.'
    }
    j.paused=op==='pause'
    return (j.paused?'Paused':'Resumed')+' #'+j.id+'.'
  }catch(e){return e.message.startsWith('Cannot ')?e.message:'Cannot '+e.message}
}
export function printerStep(s,dt){
  const m=s.grid.fabricator,j=m?.queue[0]
  if(!j||m.tray||j.paused||onBed(s)||!(dt>0)||!Number.isFinite(dt))return
  j.elapsed=Math.min(j.seconds,j.elapsed+dt)
  const spent=Math.min(j.cost,Math.ceil(j.cost*j.elapsed/j.seconds))-j.used
  if(spent>0){
    const first=Math.min(m.spools[0],spent)
    m.spools[0]-=first;m.spools[1]-=spent-first;j.used+=spent
  }
  if(j.elapsed>=j.seconds){m.tray=m.queue.shift();cue(s,'note',17)}
}

// A resident works the machine by hand. The command itself stays the one everybody uses.
const operations=['print','refill','pause','resume','cancel']
export function operatePrinter(s,n,p,cmd,end){
  if(!atPrinter(p))return end(false,'I am not at the printer.')
  if(cmd?.op==='status')return end(true,printerStatus(s))
  if(!operations.includes(cmd?.op))return end(false,'The printer has no operation '+cmd?.op+'.')
  const line=printerCommand(s,n,cmd)
  return end(!line.startsWith('Cannot '),line)
}

// A resident receives the tray contents only when their hand reaches it.
export function collectPrint(s,n,p,a,dt,end,k,{face,dist,ease,clamp}){
  const q={x:solids.fabricator.x-.31,y:.76,z:solids.fabricator.z},hand=p.held?'left':'hand'
  if(dist(p,solids.fabricator)>1.35||p.held&&p.heldLeft)return end(false,'I need a free hand at the printer tray.')
  if(!face(p,q,dt,k,9))return
  a.at??=a.t;const u=clamp((a.t-a.at)/.52,0,1)
  p.crouch=.24*u;p[hand]=k.mix(p[hand],q,ease(u))
  if(u<1)return
  const line=printerCommand(s,n,{op:'take',id:a.id});p.crouch=0
  return end(!line.startsWith('Cannot '),line)
}
