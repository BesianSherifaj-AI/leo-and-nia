import {useMadeLibrary} from './imports.js'
import {consoleDisplay} from './world/console-world.js'
import {clearMessage,msg} from './lang.js'
// One editor per resident. Only the worker commits edits and advances the devices.
import {stepDeskPrograms,restoreProgram,endProgram,saveFile,programInfo} from './deskprogram.js'
import {openDesk} from './deskstate.js'
import {nearbyPC,withDesk} from './deskstations.js'
import {checkThing,sizes} from './things.js'
import {compileSolid} from './solids.js'
import {saveAsset,resolve,importSolid} from './shelf.js'
import {bindForms} from './forms.js'
import {runProgram} from './chips.js'
import {isMachine,parts,partSpec,checkAssembly,runDevices,resetDevices,setControl,connectIndicator,transfer,replacePart,handled,restsAt} from './circuits.js'
import {sample,advance,dispose} from './mechanics.js'
import {workImage} from './own.js'
import {h,group,text} from './ui.js'
import {stand} from './machineSheet.js'
import {controls,sticks,settings} from './machineKit.js'
import {machineFacts} from './machineFacts.js'
import {sheet,lines} from './sheet.js'
import {setTankOpening} from './world/tank-live.js'
import {tankOpeningHelp} from './workshopHelp.js'

const fresh=()=>({v:1,rev:0,next:1,shelf:{},drafts:{},devices:{}})
const get=s=>s.work??=fresh()
const clone=v=>structuredClone(v)
const has=(obj,key)=>Object.hasOwn(obj,key)
const done=t=>isMachine(t)&&t.parts?.length&&t.done===t.parts.length
const built=(s,id)=>s.things?.find(t=>t.id===id&&done(t))
const atDesk=(s,n)=>{
  if(n==='You')return true
  return !!nearbyPC(s.people?.[n],.35,s)
}
const tankOpeningLine=/^tank\s+opening\b/i
function fail(text,details={}){throw Object.assign(Error(text),details)}
const label=(v,max=40)=>{
  if(typeof v!=='string'||!v.trim())fail('Give a name or ID.')
  const t=v.trim()
  if(t.length>max||/[\u0000-\u001f]/.test(t))fail('Name length '+t.length+', use 1 to '+max+' printable characters.')
  if(['__proto__','constructor','prototype'].includes(t))fail('Reserved name '+t+'.')
  return t
}
const num=(x,what)=>{if(!Number.isFinite(x))fail(what+' needs a finite number.');return x}
function vector(v,k='Position',n=3){
  if(!Array.isArray(v)||v.length!==n)fail(k+' needs '+n+' numbers.')
  return v.map(x=>num(x,k))
}
function points(list,n,name){
  const min=n===2?3:2
  if(!Array.isArray(list)||list.length<min||list.length>32)fail(name+' needs '+min+' to 32 points, got '+(list?.length||0)+'.')
  return list.map(p=>vector(p,name,n))
}
function canonical(list,name,what){
  const key=label(name),match=list.filter(k=>k.toLowerCase()===key.toLowerCase())
  if(list.includes(key))return key
  if(match.length===1)return match[0]
  fail((match.length?'Ambiguous ':'Unknown ')+what+' '+key+'.')
}
function lookup(s,name){
  const shelf=get(s).shelf
  if(has(shelf,name))return resolve(s,name)
  const matches=Object.values(shelf).filter(a=>a.name.toLowerCase()===label(name).toLowerCase())
  if(matches.length===1)return matches[0]
  if(matches.length)fail(name+' has '+matches.length+' versions. Use a library ID.')
  fail('No saved object '+name+'. Ask for library.')
}
const draftOf=(s,n)=>has(get(s).drafts,n)?s.work.drafts[n]:null
const version=(s,n)=>draftOf(s,n)?.rev||0
const runtime=new WeakMap(),grips=new WeakMap()

// The file contains physical state and source. JS continuations and hand pressure cannot survive reload.
export function init(s){
  const w=get(s)
  if(w.v!==1)fail('Workshop save version '+w.v+' is unsupported.')
  if(runtime.get(s)===w)return w
  runtime.set(s,w)
  restoreProgram(s)
  if(s.pcs?.nia?.monitor)withDesk(s,'nia',()=>restoreProgram(s))
  for(const [id,d] of Object.entries(w.devices)){
    if(!built(s,id)){delete w.devices[id];continue}
    d.controls={};d.signals={}
    if(Object.keys(d.firmware||{}).length)d.restarted=true
  }
  bindForms(s)
  return w
}
export function reset(s,kind){
  if(!s.work)return
  if(['Everything','Creations'].includes(kind)){
    endProgram(s);delete s.monitor;delete s.displayLink;delete s.desk;delete s.deskWindows;delete s.deskNotes;delete s.deskPhotos
    if(s.pcs?.nia?.desk||s.pcs?.nia?.monitor)withDesk(s,'nia',()=>{
      endProgram(s);delete s.monitor;delete s.displayLink;delete s.desk;delete s.deskWindows
    })
    if(s.pcs?.nia)delete s.pcs.nia.eggPower
  }
  dispose(s);resetDevices(s);runtime.delete(s);grips.delete(s)
  if(kind==='Everything')s.work=fresh()
  else if(kind==='Creations'){
    // Surviving placed forms still need their immutable definitions.
    const shelf=referenced(s,null,false)
    s.work={...fresh(),next:s.work.next,rev:s.work.rev+1,shelf}
  }else{
    if(kind==='Environment')for(const d of Object.values(s.work.devices))delete d.body
    s.work.rev++
  }
  if(s.screen?.work)s.screen=null
  if(s.pcs?.nia?.screen?.work)s.pcs.nia.screen=null
  init(s)
}
// Match the part transform used by workview, including devices without moving bodies.
export function controlPoint(s,t,part){
  const pose=s.work?.devices?.[t.id]?.pose?.[part]
  if(pose)return pose
  const at=s.items?.[t.id]||t,[x,y,z]=t.parts.find(p=>p.id===part).at
  const c=Math.cos(t.yaw||0),sn=Math.sin(t.yaw||0)
  return {x:at.x+x*c-z*sn,y:at.y+y,z:at.z+x*sn+z*c}
}
function reachable(s,n,id,part){
  const t=built(s,id)
  if(!t||s.items?.[id]?.hidden)fail(id+' is not a reachable built device.')
  const piece=t.parts.find(q=>q.id===part)
  if(!piece)fail('No part '+part+' on '+id+'.',{part})
  if(n==='You')return
  const p=s.people?.[n]
  if(!p||p.away)fail('You are away from '+id+'.')
  if(p.held===id||p.heldLeft===id)return
  const position=controlPoint(s,t,part)
  const distance=Math.min(...[p.hand,p.left].filter(Boolean).map(h=>Math.hypot(h.x-position.x,h.y-position.y,h.z-position.z)))
  if(!(distance<=.16))fail('Hand '+(Number.isFinite(distance)?distance.toFixed(2)+' m away from ':'not at ')+id+'.'+part+'. Touch within 0.16 m or hold the device.',{part})
}
export function bindIndicator(s,who,target,result){
  const [id,lamp]=target.split('.')
  reachable(s,who,id,lamp)
  const text=connectIndicator(s,id,lamp,result)
  s.work.rev++
  return text
}
export function control(s,who,id,part,value){
  try{
    reachable(s,who,id,part)
    const r=setControl(s,id,part,value)
    if(r.ok){
      const kind=built(s,id).parts.find(p=>p.id===part).kind
      if(kind==='button'||sticks.has(kind)){
        if(!grips.has(s))grips.set(s,new Map())
        const key=id+'.'+part,map=grips.get(s)
        if(kind==='button'?value:value.x||value.y)map.set(key,{who,id,part,kind})
        else map.delete(key)
      }
    }
    return r
  }
  catch(e){return {ok:false,text:e.message}}
}
// A spring returns when the hand leaves. A slider or lever stays where it was set.
export function release(s,who){
  for(const [key,g] of grips.get(s)||[]){
    if(who!==undefined&&g.who!==who)continue
    if(who===undefined){
      try{reachable(s,g.who,g.id,g.part);continue}catch{}
    }
    setControl(s,g.id,g.part,g.kind==='button'?0:{x:0,y:0})
    grips.get(s).delete(key)
  }
}
// A new machine does nothing until somebody moves a control. That is no fault of its wires.
export function untouched(t){
  const c=(t.parts||[]).filter(p=>controls.has(p.kind)),tap=(t.parts||[]).find(p=>!controls.has(p.kind)&&handled(t,p))
  // A control that steers nothing yet is said so, moving it would do nothing.
  const pins=(p,dir)=>Object.entries(partSpec(p).ports).filter(([,q])=>q.type==='signal'&&q.dir===dir).map(([k])=>p.id+'.'+k)
  const wired=new Set((t.links||[]).flatMap(l=>[l.a,l.b])),loose=c.find(p=>!pins(p,'out').some(q=>wired.has(q)))
  if(loose){
    const free=(t.parts||[]).filter(p=>p.kind!=='chip').flatMap(p=>pins(p,'in')).find(q=>!wired.has(q))||'ID.in'
    return '. '+loose.id+' is wired to no other part, so moving it does nothing yet. A wire is added in the workshop, for example: wire '+pins(loose,'out')[0]+' '+free+'; test; save; build'
  }
  return c.length?'. '+c.slice(0,3).map(p=>p.id).join(', ')+(c.length>1?' are':' is')+' still at 0 until moved. To try it: '+(sticks.has(c[0].kind)?'own steps, control, thing '+t.id+', part '+c[0].id+', value {x:0,y:1}':'{"sheet":"set '+t.id+'.'+c[0].id+' 1"} at the desk'):
    tap?'. '+tap.id+' has a handle of its own, now at '+restsAt(tap)+' (0 closed, 1 open). To move it: {"sheet":"set '+t.id+'.'+tap.id+' '+(restsAt(tap)>0?0:1)+'"} at the desk':''
}
export function controlOf(s,t,p){
  const at=s.work?.devices?.[t.id]?.controls?.[p.id]
  return {thing:t.id,name:t.name,part:p.id,kind:p.kind,...(sticks.has(p.kind)?{}:{at:Number(at??restsAt(p))||0}),...(at==null&&controls.has(p.kind)?{fresh:true}:{})}
}
export function availableControls(s,who){
  const out=[]
  for(const t of s.things||[])if(done(t))for(const p of t.parts){
    if(!handled(t,p))continue
    try{reachable(s,who,t.id,p.id)}catch{continue}
    out.push(controlOf(s,t,p))
  }
  return out
}
export function step(s,dt,k){
  if(!(dt>0)||!Number.isFinite(dt)||s.paused||s.practiceRoom)return
  stepDeskPrograms(s,dt)
  if(!s.things?.some(done)&&!Object.keys(s.work?.devices||{}).length)return
  const w=get(s)
  if(grips.get(s)?.size)release(s)
  const {drives}=runDevices(s,dt,sample(s))
  advance(s,dt,k,drives)
  for(const id of Object.keys(w.devices))if(!built(s,id))delete w.devices[id]
}
export function gear(s,id){
  const t=s.things?.find(t=>t.id===id)
  if(!isMachine(t))return {}
  const p=t.big?t:s.items?.[id]||t,d=s.work?.devices?.[id]||{}
  const display=q=>q?.displayLink?.startsWith(id+'.')&&q.monitor?{part:q.displayLink.slice(id.length+1),frame:q.monitor}:null
  const linked=display(s)||display(s.pcs?.nia)||consoleDisplay(s,id)
  const smoke={}
  for(const [part,at] of Object.entries(d.burnedAt||{}))if(s.time-at<2)smoke[part]=s.time-at
  return {x:p.x,y:p.y,z:p.z,yaw:t.yaw||0,v:t.speedMps||0,done:t.done,on:!!t.on,pose:d.pose||{},smoke,
    ...(linked?{display:linked}:{}),
    massKg:d.massKg,centreM:d.centreM,controls:d.controls||{},damage:d.damage||{},signals:d.signals||{},physics:d.physics,readings:sample(s)[id]||{},
    faults:[...(d.faults||[]),...(d.physicsFaults||[])]}
}

// Send only the dependency closure used by the viewer. No files, VM state or other drafts.
function referenced(s,screen,things=true){
  const shelf=get(s).shelf,solids={}
  function visit(ref){
    if(!ref||has(solids,ref)||!has(shelf,ref))return
    const a=solids[ref]=shelf[ref]
    for(const node of a.data.nodes||a.data.parts||[])visit(node.ref)
  }
  for(const f of s.forms||[])visit(f.ref)
  if(things)for(const t of s.things||[])if(t.vehicle)visit(t.body)
  for(const job of s.prints||[])if(job.layers)visit(job.list[0]?.f?.ref)
  if(things)for(const t of s.things||[])if(isMachine(t))for(const p of t.parts)visit(p.ref)
  if(screen){
    for(const p of screen.parts||[])visit(p.ref)
    const d=draftOf(s,screen.by)
    if(screen.kind==='solid'&&d?.data?.root&&screen.ref==='draft'){
      solids.draft={kind:'solid',name:d.name,by:screen.by,ref:'draft',data:d.data}
      for(const node of d.data.nodes)visit(node.ref)
    }else if(screen.kind==='solid')visit(screen.ref)
  }
  return solids
}
export function publicWork(s){
  const screen=s.screen&&!s.screen.off?s.screen.work||null:null
  return {rev:get(s).rev,solids:referenced(s,screen),screen}
}
export function view(s,n){
  const w=s.work
  if(!w)return null
  const {screen,solids}=w.shelf?publicWork(s):w
  if(!screen||n&&screen.by!==n||s.screen?.off)return null
  const g=screen.thing&&(s.gear?.[screen.thing]||gear(s,screen.thing))
  return {...screen,...(g||{}),yaw:screen.yaw,heading:g?.yaw||0,solids,faults:[...(screen.faults||[]),...(g?.faults||[])]}
}

const numberText=n=>Number.isFinite(n)?String(Math.round(n*10000)/10000):String(n)
const values=o=>Object.entries(o||{}).map(([k,v])=>k+'='+numberText(v)).join(' ')
const dims=a=>a.map(numberText).join('×')
function brief(q){
  if(q.kind)return q.id+' '+q.kind+' at '+q.at.join(',')+(q.ref?' '+q.ref:'')
  return q.id+' '+q.op+(q.a?' '+q.a+(q.b?' '+q.b:''):'')+(q.ref?' '+q.ref:'')
}
function page(rows,index=1){
  if(!rows.length)return 'None.'
  const count=Math.ceil(rows.length/10)
  if(index<1||index>count)fail('Page '+index+' is outside 1 to '+count+'.')
  return rows.slice((index-1)*10,index*10).join(' · ')+(count>1?' (page '+index+'/'+count+')':'')
}
function knowledge(s,d,query){
  const m=String(query||'').trim().match(/^(.*?)(?:\s+(\d+))?$/),topic=m[1],key=topic.toLowerCase(),i=Number(m[2]||1)
  const rows=list=>page(list,i)
  switch(key){
    case 'parts':return Object.keys(parts).join(', ')+'. Ask for one kind or ID to see its pins and sizes.'
    case 'devices':return rows((s.things||[]).filter(t=>done(t)||t.does?.includes('drive')).map(t=>t.id+' '+t.name+' by '+t.by+(isMachine(t)?' ['+t.ref+']':' (legacy drive)')+(s.items?.[t.id]?.hidden?' (stored)':'')))
    case 'files':return rows(Object.entries(s.files||{}).map(([name,f])=>name+' by '+f.by))
    case 'library':case '':{
      const made=Object.values(s.madeAssets||{}).reverse()
      const entry=rows([...made.map(a=>'made '+a.hash.slice(0,12)+' '+a.name+' ('+a.kind+', '+a.by+')'),...Object.values(get(s).shelf).reverse().map(a=>a.ref+' '+a.name+' ('+a.kind+', '+a.by+(a.parent?', from '+a.parent:'')+')'),...Object.values(s.grid?.types||{}).map(a=>a.name+' v'+a.version+' (block, '+a.by+')')])
      return made.slice((i-1)*10,i*10).some(a=>a.kind==='mesh')?entry+' · To place a listed model nearby, use sheet "place made ID" with its printed ID.':entry
    }
    case 'imports':return rows([...(s.plot?['plot, current rug']:[]),...(s.world||[]).map(w=>'build '+w.id+' '+w.name),...(s.grid?.makes||[]).filter(m=>m.done).map(m=>'site '+m.id+' '+m.name),...(s.forms||[]).map(f=>'form '+f.id+' '+f.shape),...(s.things||[]).map(t=>'thing '+t.id+' '+t.name)])
    case 'design':return rows((d?.data.nodes||d?.data.parts||[]).map(brief))
    case 'links':return rows((d?.data.links||[]).map(l=>l.a+' ↔ '+l.b))
    case 'code':return 'Computer file, then run for a solid or transfer for a chip. Solid IDs come from box(size,at), ball(size,at), turn(profile,angle), pull(profile,path), join(a,b), cut(a,b), rounding(a,r), use(ref,at,size). shape(ref,x,y,z,w,h,d) places a saved object in half-metre blocks. Powered chips run def tick() at 10 Hz. read("in") or read("in2"), write("out" or "out2", −1 to 1). send(value), show(text), play(0 to 24) use out. receive() reads in. value(id, field) reads a live instrument. transmit(text) feeds a transmitter from out. message() reads receiver text at in. pixels(bits) sends 64 bits.'
    case 'pins':return 'Give part.pin at both ends. Supply needs plus and minus. Signals go out to in. Radio channel 1 to 99. Wheel grip 0 to 2. Frame or custom mass 0.001 to 1000 kg. Joystick x and y, slider and lever −1 to 1, button 0 to 1. Ask for any part ID for pin positions. '+tankOpeningHelp
    case 'usb':return 'Use thing.part names and a powered chip. Attach one cable end to chip.usb, leave one free by the PC. Transfer file via cable to chip. For a stick, use file, via pc and target stick. Eject with via stick, target eject. Read with via stick and target chip. Use an empty file name for eject or read.'
    case 'limits':return '6 operations. Solid up to 64 nodes, depth 8, 64 grid cells along the longest side. Moving custom shapes approximate contact with up to 192 boxes on a 16³ grid. 64 parts and 256 links. Metres, XYZ degrees. '+values(sizes)+'. Library 256 objects, 2 MB. Add a page number to list more.'
  }
  const part=d?.data.parts?.find(q=>q.id===topic.split('.')[0])
  const kind=part?.kind||canonical(Object.keys(parts),topic,'part kind')
  const spec=part?partSpec(part):parts[kind]
  const pins=Object.entries(spec.ports).filter(([k])=>!topic.includes('.')||topic.split('.')[1]===k)
  if(!pins.length&&topic.includes('.'))fail('No pin '+topic+'.')
  return kind+' '+numberText(spec.kg)+' kg. '+(part?dims(part.size):Object.entries(spec.sizes).map(([k,v])=>k+' '+dims(v)).join(', '))+' m. '+values(spec.ratings)+'. '+pins.map(([k,p])=>k+' '+p.type+' '+p.dir+' at '+p.at.map(numberText).join(',')+' '+values(p.limits)).join(' · ')+(kind==='tank'?' '+tankOpeningHelp:'')
}

const noActions=['nothing','leave','refuse']
const effects=['build','transfer','replace','control','assemble']
const shapeOps=['box','ball','turn','pull','join','cut','round','root']
const assemblyOps=['finish','stand','add','size','set','connect','disconnect']
const transform=['move','rotate','resize']
const common=['new','open','list','import','look','orbit','save','program','run','inspect','back','remove','use','test',...transform,...effects,...noActions]
function draft(kind,name,size='table'){
  if(!['solid','assembly'].includes(kind))fail('Choose solid or assembly.')
  if(!has(sizes,size))fail('Unknown assembly size '+size+'.')
  return {name:label(name),kind,base:null,focus:'',mode:kind==='solid'?'four':'orbit',
    data:kind==='solid'?{nodes:[],root:''}:{size,parts:[],links:[]}}
}
const nameOf=q=>label(q.id,20)
function element(d,id){
  const list=d.data.parts||d.data.nodes
  const q=list.find(p=>p.id===id)
  if(!q)fail('No '+(d.kind==='solid'?'node ':'part ')+id+'.')
  return q
}
function shape(s,d,q){
  const {op}=q,id=nameOf(q)
  if(op==='root'){d.data.root=element(d,id).id;return}
  const node={id,op}
  if(op==='box'||op==='ball'||op==='use'){
    if(op==='use')node.ref=lookup(s,q.ref).ref
    if(q.size||op!=='use')node.size=vector(q.size,'Size')
  }else if(op==='pull'||op==='turn'){
    if(!q.profile&&!d.profile)fail('Draw a profile before '+op+'.')
    node.profile=points(q.profile||d.profile,2,'Profile')
    if(op==='turn')node.angle=num(q.angle??360,'Turn angle')
    else node.path=points(q.path,3,'Path')
  }else if(op==='round'||op==='join'||op==='cut'){
    node.a=element(d,q.a).id
    if(op==='round')node.r=num(q.r,'Radius')
    else node.b=element(d,q.b).id
  }else fail('Unknown solid operation '+op+'.')
  if(q.at)node.at=vector(q.at)
  if(q.rot)node.rot=vector(q.rot,'Rotation')
  if(d.data.nodes.some(p=>p.id===id))fail('Node '+id+' already exists. Choose a new ID.')
  d.data.nodes.push(node)
  d.data.root=id
}
function assembly(s,d,q){
  const {op}=q,data=d.data
  if(op==='size'){
    if(!has(sizes,q.size))fail('Unknown size '+q.size+'.')
    data.size=q.size
  }else if(op==='add'||op==='use'){
    const kind=op==='use'?'custom':canonical(Object.keys(parts),q.kind,'part')
    const p={id:nameOf(q),kind,at:vector(q.at??[0,0,0]),rot:vector(q.rot??[0,0,0],'Rotation'),size:q.size??'medium'}
    if(kind==='custom')p.ref=lookup(s,q.ref).ref
    if(q.params)p.params=clone(q.params)
    if(q.material)p.material=label(q.material,48)
    if(p.material&&s.materials?.[p.material]?.density&&!p.params?.kg){
      const [a,b,c]=partSpec(p).size
      p.params={...p.params,kg:a*b*c*s.materials[p.material].density}
    }
    data.parts.push(p)
  }else if(op==='finish')element(d,q.id).material=label(q.material,48)
  else if(op==='set'){
    if(!Object.hasOwn(settings,q.key))fail('Unknown setting '+q.key+'.')
    const p=element(d,q.id)
    p.params={...p.params,[q.key]:num(q.value,q.key)}
  }else if(op==='connect'||op==='disconnect'){
    const rows=q.links??[[q.a,q.b]]
    if(!Array.isArray(rows)||rows.length<1||rows.length>12)fail('Give 1 to 12 pairs of pins.')
    for(const pair of rows){
      if(!Array.isArray(pair)||pair.length!==2)fail('Each connection needs two part.pin names.')
      const [a,b]=pair.map(v=>label(v,48))
      if(op==='connect')data.links.push({a,b})
      else{
        const i=data.links.findIndex(l=>l.a===a&&l.b===b||l.a===b&&l.b===a)
        if(i<0)fail(a+' and '+b+' are not connected.')
        data.links.splice(i,1)
      }
    }
  }else fail('Unknown assembly operation '+op+'.')
}
function edit(s,d,q){
  const {op}=q
  if(!d.kind)fail('Choose new or open a saved object first.')
  if(d.thing)fail('Inspecting '+d.thing+'. Use back for your previous draft or open the library ID to edit a copy.')
  if(op==='profile'){
    if(d.kind!=='solid')fail('A profile belongs to a solid.')
    d.profile=points(q.points,2,'Profile')
    return
  }
  if(transform.includes(op)||op==='remove'){
    const {parts,nodes,links}=d.data,list=parts||nodes,p=element(d,q.id)
    if(op==='remove'){
      if(nodes?.some(r=>r.a===p.id||r.b===p.id))fail('Another node still uses '+p.id+'.')
      if(links?.some(l=>[l.a,l.b].some(x=>x.startsWith(p.id+'.'))))fail('Disconnect '+p.id+' before removing it.')
      list.splice(list.indexOf(p),1)
      if(nodes&&d.data.root===p.id)d.data.root=''
      if(d.focus.split('.')[0]===p.id)d.focus=''
    }else{
      if(['join','cut','round'].includes(p.op))fail('Transform the inputs, or save this result and use it at a new size and angle.')
      if(op==='resize'&&nodes&&!['box','ball','form','use'].includes(p.op))fail('Resize a primitive or use a saved object.')
      if(op==='move')p.at=vector(q.at)
      if(op==='rotate')p.rot=vector(q.rot,'Rotation')
      if(op==='resize')p.size=vector(q.size,'Size')
    }
  }else if(d.kind==='solid')shape(s,d,q)
  else assembly(s,d,q)
  d.dirty=true;delete d.dim
}
function check(s,d,required=false){
  if(d.thing){
    if(!built(s,d.thing))fail(d.thing+' is no longer built.')
    return gear(s,d.thing).faults
  }
  if(d.kind==='assembly'){
    const {parts,links,faults}=checkAssembly(d.data,s.work.shelf,true)
    if(required&&!parts.length)fail('The assembly has no parts.')
    Object.assign(d.data,{parts,links})
    return faults
  }
  if(d.kind==='solid'&&d.data.root){
    if(d.dim)return []
    const solid=compileSolid({...s.work.shelf,draft:d},'draft')
    const mesh=solid.mesh()
    d.dim=solid.bounds.size
    d.resolution=mesh.cell
    return []
  }
  delete d.dim
  if(required)fail('Nothing to test or save. Choose a solid root or add parts.')
  return []
}
function inspect(s,id){
  const t=built(s,id)
  if(!t||s.items?.[id]?.hidden)fail('No built device '+id+' in view.')
  return {name:t.name,kind:'assembly',base:t.ref,thing:id,mode:'pins',focus:'',data:{size:t.size,parts:t.parts,links:t.links}}
}
function report(s,n,d,faults,text,mode){
  const id=(s.screen?.id||0)+1
  const work=screenFor(id,n,d,faults,text,mode)
  s.screen={id,by:n,title:d.name||'Workshop',text,work,at:s.time||0}
  openDesk(s,'workshop',{},n,s.screen.title)
  s.heavy=(s.heavy||0)+1
  s.work.rev++
}
function screenFor(id,n,d,faults,text,mode){
  return {id,by:n,ref:d.kind==='solid'&&d.data.root?'draft':d.base||'',name:d.name,kind:d.kind,
    mode:mode||d.mode||'orbit',focus:d.focus||'',thing:d.thing,parts:d.data.parts||[],links:d.data.links||[],profile:d.profile,
    yaw:d.yaw,pitch:d.pitch,faults:d.thing?[]:faults,text}
}
const empty=()=>({name:'',kind:'',mode:'four',focus:'',data:{}})
function focus(d,q){
  const mode=q.mode||d.mode
  if(!['four','orbit','exploded','section','pins','front','right','back','left'].includes(mode))fail('Unknown view '+mode+'.')
  d.mode=mode
  if(q.focus!==undefined){
    const target=String(q.focus).trim()
    if(target){
      const [id,pin,...extra]=target.split('.'),p=element(d,id)
      if(extra.length||pin!==undefined&&(!p.kind||!has(partSpec(p).ports,pin)))fail('No pin '+target+'.',{part:id,port:pin})
    }
    d.focus=target
  }
  if(q.op==='orbit'){
    d.mode='orbit';d.yaw=num(q.yaw,'Yaw');d.pitch=num(q.pitch,'Pitch')
    if(Math.abs(d.pitch)>90)fail('Pitch '+d.pitch+'° exceeds ±90°.')
  }
}
function perform(s,who,q){
  if(q.op==='place-made')return useMadeLibrary(s,who,q.ref,'mesh')
  if(q.op==='tank-opening'){
    if(who!=='You')fail('Only the host can set a tank opening.')
    const id=label(q.thing),part=label(q.part,20),target=id+'.'+part,value=q.value
    if(!Number.isFinite(value)||value<0||value>1)fail('Use a tank opening from 0 (closed) to 1 (fully open).')
    const t=built(s,id)
    if(!t||s.items?.[id]?.hidden)fail('No placed built machine '+id+'.')
    if(!t.parts.some(p=>p.id===part&&p.kind==='tank'))fail('No tank '+target+'.')
    if(!setTankOpening(s,id,part,value))fail('Could not change the tank opening for '+target+'.')
    return {ok:true,text:value?'Opened '+target+' to '+numberText(value*100)+'% for rain.':'Closed '+target+' to rain.'}
  }
  if(q.op==='control')return control(s,who,q.thing,q.part,q.value)
  if(q.op==='replace'){reachable(s,who,q.thing,q.part);return replacePart(s,q.thing,q.part)}
  return transfer(s,who,q.file??'',q.via,q.target)
}

// Rejected text can be amended explicitly. Never execute it automatically,
// persist it in a save or share it with another maker.
const rejected=new WeakMap()
export const refusedSheet=(s,who)=>s.work&&previous(s.work,who)
// The last sheet that worked, so that a maker can change one line of what was just built.
const accepted=new WeakMap()
const lastSheet=(w,n)=>accepted.get(w)?.get(n)
function keepSheet(w,n,rows){
  if(rows.look)return
  if(!accepted.has(w))accepted.set(w,new Map())
  const old=lastSheet(w,n),starts=/^new\s/i.test(rows[0]),open=old?.filter(t=>!/^(?:stand|test|save|build)\b/i.test(t))
  // Lines added to the open design continue its sheet.
  const all=starts?rows.slice():open&&rows.every(t=>/^(?:stand|test|save|build)\b/i.test(t))?old:open?[...open,...rows]:null
  // The closing lines of earlier rounds would pile up, only the last of each kind still says something.
  if(all)for(const end of ['stand','test','save','build']){const at=all.map((t,i)=>new RegExp('^'+end+'\\b','i').test(t)?i:-1).filter(i=>i>=0).slice(0,-1);for(const i of at.reverse())all.splice(i,1)}
  if(all&&all.length<=80&&all.join(';').length<=6000)accepted.get(w).set(n,all)
  else accepted.get(w).delete(n)
}
function previous(w,n){
  const record=rejected.get(w)?.get(n)
  return record?.rev===(w.drafts?.[n]?.rev||0)?record:null
}
// Sheet text that came as a program, or together with opening the window.
export function sheetRequest(s,who,text,wish){
  const last=wish==='save it'?'save':wish==='build it'?'build':''
  text=String(text).trim().replace(/[;\s]+$/,'')
  if(last&&!new RegExp('(^|[;\\n])\\s*'+last+'\\b','i').test(text))text+='; '+last
  return {do:'workshop',workshop:{rev:version(s,who),ops:[{op:'sheet',text}]}}
}
// The refused sheet on the screen has numbered lines. Editing them by number
// gives the whole corrected sheet, ready to be tried again.
export function editRefused(s,who,name,program){
  const refused=s.work&&previous(s.work,who),last=!refused&&s.work&&lastSheet(s.work,who)
  const pending=refused||last&&{rows:last,rev:version(s,who)}
  if(!pending)return null
  const m=/^(?:revise[;,]?\s*)?(?:lines?\s*)?(\d+)(?:\s*(?:-|–|to|and|,)\s*(\d+))?$/i.exec(String(name||'').trim()),n=pending.rows.length
  const a=Number(m?.[1]),b=Number(m?.[2]??a)
  if(!m||a<1||b<a||a>n+1||b>Math.max(n,a))return {error:'The open window shows your '+(refused?'refused':'last')+' sheet with lines 1 to '+n+'. name is one line or a range of it, e.g. "3" or "3-5".'}
  const rows=pending.rows.slice()
  rows.splice(a-1,b-a+1,...String(program??'').split(/[;\n]/).map(t=>t.trim()).filter(Boolean))
  return {do:'workshop',workshop:{rev:pending.rev,ops:[{op:'sheet',text:rows.join('; ')}]}}
}
// A failed edit cannot leave half a cable, a saved revision or a file behind.
export function apply(s,who,reply){
  const w=get(s),rev=version(s,who)
  const log=[]
  let ops=reply?.ops,rows,preview=false
  const reject=(text,faults=[])=>{
    const kept=previous(w,who)
    // Only asking for a test, a save or a build does not throw the refused sheet away.
    if(rows&&kept&&rows.every(t=>/^(test|save|build)\b/i.test(t))&&rows.length<kept.rows.length)
      return {ok:false,text:text+' Your refused sheet of '+kept.rows.length+' lines is still there, not applied. Its fault: '+kept.text,rev,faults}
    if(rows){
      if(!rejected.has(w))rejected.set(w,new Map())
      rejected.get(w).set(who,{rows,rev,text})
    }
    return {ok:false,text,rev,faults}
  }
  if(!Array.isArray(ops)||ops.length>6)return reject('Expected 0 to 6 operations, got '+(ops?.length??'none')+'.')
  if(!ops.length||ops.length===1&&noActions.includes(ops[0]?.op)){
    const action=ops[0]?.op||'nothing'
    return {ok:true,rev,text:'',faults:[],action}
  }
  if(reply.rev!==rev)return reject('Draft revision '+reply.rev+' is stale. Current revision '+rev+'.')
  if(ops.length>1&&ops.some(q=>q?.op==='tank-opening'))return reject('Use the tank opening command on its own.')
  let physical=ops.length===1&&['control','replace','transfer','tank-opening'].includes(ops[0]?.op)
  if(!physical&&!atDesk(s,who))return reject('The workbench is at the computer.')
  if(typeof who!=='string'||who in Object.prototype||!has(s.people||{},who)&&who!=='You')return reject('Unknown maker.')
  if(ops.length===1&&ops[0]?.op==='sheet'){
    try{
      rows=lines(ops[0].text,previous(w,who)?.rows||lastSheet(w,who))
      if(rows.length===1&&/^preview\s+/i.test(rows[0])){
        preview=true;rows[0]=rows[0].replace(/^preview\s+/i,'snap ')
      }
      if(rows.some(row=>/^place\s+made\b/i.test(row))){
        const match=rows.length===1&&/^place\s+(made [0-9a-f]{12,64})$/i.exec(rows[0])
        if(!match)fail('Use one line: place made ID, using an ID from the library list.')
        ops=[{op:'place-made',ref:match[1],line:1}]
      }else if(rows.some(row=>tankOpeningLine.test(row))){
        if(rows.length!==1)fail('Use the tank opening command on its own.')
        const m=/^tank\s+opening\s+([\w-]+)\.([\w-]+)\s+(\S+)$/i.exec(rows[0])
        if(!m)fail(tankOpeningHelp)
        ops=[{op:'tank-opening',thing:m[1],part:m[2],value:Number(m[3]),line:1}]
        physical=true
      }else ops=sheet(rows,draftOf(s,who),w.shelf,log)
    }catch(e){return reject(e.message)}
  }
  const temp={...s,work:{...w},files:{...s.files}}
  let d=clone(draftOf(s,who)||empty()),op,i=0,faults=[],job,effect,files=false,changed=false
  try{
    for(const q of ops){
      i++;op=q?.op
      if(op==='tank-opening'||op==='place-made'&&rows){
        effect=q
        continue
      }
      if(typeof op!=='string'||!common.includes(op)&&!assemblyOps.includes(op)&&!shapeOps.includes(op)&&op!=='profile')fail('Unknown operation '+op+'.')
      if(noActions.includes(op))fail('Use '+op+' on its own.')
      if(effects.includes(op)&&i!==ops.length)fail('Put '+op+' last, after all edits.')
      if(op==='new'){d=draft(q.kind,q.name,q.size);changed=true}
      else if(op==='open'){
        const a=lookup(temp,q.ref)
        d={...draft(a.kind,a.name),base:a.ref,data:clone(a.data)}
        log.push('Opened '+a.ref+' by '+a.by+'.');changed=true
      }else if(op==='import'){
        d={...draft('solid',q.name||q.kind+' '+(q.id||'copy')),data:importSolid(temp,q.kind,q.id),dirty:true}
        changed=true
      }else if(op==='inspect'){
        const previous=d.thing?d.previous:d
        d={...inspect(temp,q.thing),previous};changed=true
      }else if(op==='back'){
        if(!d.thing)fail('No inspection to leave.')
        d=d.previous||empty();changed=true
      }
      else if(op==='list')log.push(knowledge(temp,d,q.what))
      else if(op==='look'||op==='orbit'){focus(d,q);log.push('View '+d.mode+(d.focus?' · '+d.focus:'')+'.')}
      else if(op==='stand')log.push(stand(d,temp,q.values))
      else if(op==='test'){
        // What stops the machine comes before what is merely unused.
        faults=check(temp,d,true);faults=[...faults.filter(f=>f.code!=='spare'),...faults.filter(f=>f.code==='spare')]
        const blocking=faults.find(f=>f.code!=='spare')
        if(rows&&blocking&&ops.slice(i).some(q=>q.op==='build')){
          const open=faults.filter(f=>f.code==='spare').map(f=>f.text)
          fail('Test stopped build. Place connections before test.\n'+faults.filter(f=>f.code!=='spare').map(f=>f.text).join('\n')+(open.length?'\nOptional, these stop nothing:\n'+open.join('\n'):''),{...blocking,issues:faults})
        }
        log.push(d.thing?'Read '+d.thing+'.':d.kind==='solid'?'Bounds '+dims(d.dim)+' m.':'Checked '+d.data.links.length+' links without power.')
      }else if(op==='program'){
        const file=label(q.file,30)
        if(typeof q.text!=='string'||q.text.length>6000)fail('File needs at most 6000 characters, got '+q.text?.length+'.')
        if(!has(temp.files,file)&&Object.keys(temp.files).length>=60)fail('Computer has 60 files. Choose an existing file to replace.')
        saveFile(temp,file,q.text,who);files=true
        log.push('Wrote '+file+' on the computer.')
      }else if(op==='run'){
        const file=label(q.file,30)
        if(!has(temp.files,file))fail('No computer file '+file+'.')
        const r=runProgram(temp,who,temp.files[file].text,{files:temp.files})
        if(!r.ok)fail(r.error)
        if(!r.draft)fail('This file returned no solid. Use the computer for other programs.')
        d={...draft('solid',file),data:r.draft.data,dirty:true};files=true;changed=true
        if(r.out)log.push(r.out)
      }else if(op==='save'){
        if(d.thing)fail('Open the library reference to save a copy.')
        faults=check(temp,d,true)
        const a=saveAsset(temp,who,{...d,name:label(q.name||d.name)})
        d.base=a.ref;d.name=a.name;d.dirty=false
        log.push('Saved '+a.ref+' “'+a.name+'” by '+who+'.')
      }else if(op==='assemble'){
        if(ops.length!==1||!/^t\d+$/.test(q.id))fail('Give just the printed case ID for the indicator kit.')
        job={op,id:q.id}
        log.push('Requested indicator assembly with '+q.id+' at the Egg chest.')
      }else if(op==='build'){
        if(d.kind!=='assembly'||d.thing)fail('Build an assembly. Use a saved solid with shape(ref,…) on the computer.')
        if(!d.base||d.dirty)fail('Save this revision before building. Save and build can share one turn.')
        const a=resolve(temp,d.base)
        job={op:'make',thing:checkThing({...a.data,v:2,ref:a.ref,name:a.name,does:[]},temp.work.shelf)}
        log.push('Requested '+a.name+'. Await placement.')
      }else if(effects.includes(op))effect=q
      else{edit(temp,d,q);changed=true}
    }
    if(effect?.op!=='tank-opening')faults=check(temp,d)
    if(preview){
      const moved=ops.find(q=>q.op==='move')
      const text='Preview only. '+moved.id+' at '+moved.at.map(numberText).join(',')+' m. Use '+rows[0]+' to apply.'
      report(s,who,d,faults,text,'orbit')
      return {ok:true,text,rev,faults}
    }
    if(effect){
      // The device VM cache is keyed by the real world. A write on the staged
      // copy would leave the previous chip program running until reload.
      const before=s.files
      if(files)s.files=temp.files
      let r
      try{r=perform(s,who,effect)}finally{if(files)s.files=before}
      if(!r.ok)fail(r.text,r.faults?.[0])
      log.push(r.text)
    }
  }catch(e){
    // Expanded mounts and power pairs may produce many operations on one line.
    // Point back to the maker's source, never to an internal operation number.
    const at=rows&&e.part&&e.code==='size'&&ops.slice(0,i).findLast(q=>q.id===e.part&&['add','move','rotate','resize'].includes(q.op))
    const line=at?.line||ops[i-1]?.line
    const where=rows&&line?'Line '+line+' ('+rows[line-1].slice(0,70)+')':'Operation '+i+' '+op
    const hint=rows&&e.code==='size'&&e.message.includes('span')?'. The size follows the name in new assembly: hand 0.34 m, table 0.62 m, big 1.5 m (stands on a site), ride 2.4 m.':''
    const text=where+': '+e.message+hint
    const faults=e.issues||[{part:e.part||'',port:e.port||'',code:e.code||'edit',text}]
    if(!physical&&e.part&&draftOf(s,who))report(s,who,{...draftOf(s,who),mode:'pins',focus:e.part+(e.port?'.'+e.port:'')},faults,text)
    return reject(text,faults)
  }
  w.shelf=temp.work.shelf;w.next=temp.work.next
  if(files){s.files=temp.files;s.fileRev=(s.fileRev||0)+1}
  if(changed&&!log.length)log.push(describe(d))
  if(faults.length&&!d.thing)log.push(faults.map(f=>f.text).join('\n'))
  const text=log.join('\n')
  rejected.get(w)?.delete(who)
  if(rows&&!physical&&(changed||job)&&!effect&&job?.op!=='assemble')keepSheet(w,who,rows)
  d.rev=rev+1;w.drafts[who]=d
  if(physical)w.rev++
  else report(s,who,d,faults,text,op==='list'||!d.kind?'list':op==='profile'?'profile':null)
  return {ok:true,rev:d.rev,text:d.thing&&faults.length?[text,...faults.map(f=>f.text)].join('\n'):text,faults,...(job?{job}:{})}
}
function describe(d){
  const data=d.data
  if(!d.kind)return 'No open design.'
  const prefix=d.name+(d.base?' ['+d.base+']':'')+(d.dirty?' (edited)':'')
  if(d.kind==='solid')return prefix+' · '+data.nodes.length+' nodes'+(data.root?' · root '+data.root+' · '+dims(d.dim)+' m':d.profile?' · '+d.profile.length+' profile points':'')
  return prefix+' · '+data.size+' · '+data.parts.length+' parts, '+data.links.length+' links.'
}
export function context(s,who,vision=false){
  const here=atDesk(s,who),d=draftOf(s,who)||empty()
  const summary=[here?describe(d):'The workbench is at the computer.']
  const person=s.people?.[who],held=[person?.held,person?.heldLeft].filter(id=>built(s,id))
  const inputs=availableControls(s,who)
  if(held.length)summary.unshift('In hand: '+held.map(id=>id+' '+built(s,id).name).join(', ')+'.')
  if(inputs.length)summary.push('Hand controls in reach: '+inputs.map(c=>c.thing+'.'+c.part+' '+c.kind+(c.at==null?'':'='+c.at)).join(', ')+'. Sheet "set PART 1" or "THING.PART 0" moves it. Step control also works. Leave ends the session.')
  if(!here)return {rev:version(s,who),choices:inputs.length?['sheet','control',...noActions]:noActions,summary:summary.join('\n')}
  const choices=common.filter(op=>op!=='back'||d.thing)
  const pending=previous(s.work,who)
  if(pending)summary.push(pending.text,'Rejected sheet, nothing applied. Edit only changed lines with sheet "revise; NUMBER replacement; + appended command". A bare number deletes that line.\n'+pending.rows.map((q,i)=>(i+1)+' '+q).join('\n'))
  else if(d.kind&&!d.thing&&lastSheet(s.work,who))summary.push('Your last accepted sheet. "revise; NUMBER replacement; + appended command" changes it and runs all of it again.\n'+lastSheet(s.work,who).map((q,i)=>(i+1)+' '+q).join('\n'))
  const devices=(s.things||[]).filter(done).slice(-6)
  if(devices.length)summary.push('Built: '+devices.map(t=>t.id+' '+t.name+' '+t.parts.map(p=>p.id+'='+p.kind).join(' ')).join('; '))
  for(const t of devices.slice(-2)){
    const dev=s.work.devices?.[t.id],now=dev?.signals?machineFacts(t.parts,dev.signals,dev.chargeJ):[]
    if(now.length)summary.push('Measured now on '+t.id+': '+now.slice(0,8).join(', ')+'.')
  }
  if(d.thing)summary.push('Inspecting '+d.thing+'. Use back to return to the prior draft.')
  if(d.kind!=='solid')choices.push(...assemblyOps)
  if(d.kind!=='assembly')choices.push('profile',...shapeOps)
  if(d.kind){
    const list=d.data.nodes||d.data.parts
    if(list.length)summary.push(list.slice(-8).map(brief).join(' · ')+(list.length>8?' · list design for more':''))
  }
  if(s.monitor)summary.push(programInfo(s))
  const current=view(s,who)
  if(current){
    if(current.text&&!summary.includes(current.text))summary.push(current.text)
    if(current.thing){
      const dev=s.work.devices[current.thing]
      summary.push(current.thing+' '+(dev?.physics||'')+(dev?.restarted?' · Chip restarted after reload.':''))
      const id=d.focus.split('.')[0]
      if(current.massKg)summary.push(numberText(current.massKg)+' kg. Centre m '+current.centreM.map(numberText).join(','))
      const readings=Object.entries(current.signals||{}).filter(([k])=>!id||k===id).slice(0,8)
      if(readings.length)summary.push(readings.map(([k,v])=>k+' '+values({...v,...current.readings?.[k]})).join(' · '))
      for(const f of current.faults)summary.push(f.text)
    }
  }
  const c={kind:d.kind,saved:d.dirty?null:d.base,inspecting:!!d.thing,rev:d.rev||0,choices,summary:summary.join('\n')}
  if(current&&vision&&s.minds?.[who]?.vision!==false){
    try{const image=workImage(current);if(image)c.image=image}
    catch(e){c.summary+='\nPicture unavailable. '+e.message}
  }
  return c
}

// Host-only catalogue metadata. The viewer never receives firmware or the other drafts.
export function hostWork(s){
  const d=draftOf(s,'You')
  const screen=s.screen?.work?.by==='You'?s.screen.work:d?screenFor(0,'You',d,[],describe(d)):null
  return {rev:version(s,'You'),screen,solids:screen?referenced(s,screen,false):{},library:Object.values(get(s).shelf).map(({ref,name,by,kind,parent})=>({ref,name,by,kind,parent}))}
}

// Pointer, keyboard and the hand all report a displacement of the same physical control.
function pad(input,send){
  const stick=sticks.has(input.kind),name=input.name+' · '+input.part
  const box=h('div',{style:{display:'grid',gap:'6px','justify-items':'center'}})
  const label=h('strong',null,name),out=h('output'),emit=value=>send('control',input.thing,input.part,value)
  let drag=null,last='',draw
  const paint=value=>{
    const val=stick?(value||{x:0,y:0}):value||0
    const key=stick?'X '+val.x.toFixed(2)+'  Y '+val.y.toFixed(2):val.toFixed(2)
    if(last===key)return
    out.textContent=last=key
    draw(val)
  }
  if(['lever','slider','switch','dimmer','valve','tap'].includes(input.kind)){
    const range=h('input',{type:'range',min:['valve','tap'].includes(input.kind)?0:-1,max:1,step:.01,'aria-label':name})
    draw=v=>{range.value=v}
    range.oninput=()=>{const v=Number(range.value);paint(v);emit(v)}
    box.append(label,range,out)
    return {box,update:paint,release:()=>{}}
  }
  const el=stick?h('canvas',{width:320,height:320,role:'group',tabindex:0,'aria-label':msg('{name} joystick. Drag or use arrow keys.',{name}),
    style:{width:'160px',height:'160px',cursor:'crosshair','touch-action':'none'}}):h('button',{type:'button','aria-label':name,style:{'touch-action':'none'}},msg('Press'))
  draw=v=>{
    if(!stick){el.setAttribute('aria-pressed',v?'true':'false');return}
    const c=el.getContext('2d')
    c.clearRect(0,0,320,320);c.lineWidth=3
    const dot=(x,y,r,color)=>{c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=color;c.fill()}
    dot(160,160,157,'#112f39');dot(160,160,136,'#204753')
    c.strokeStyle='#749099';c.beginPath();c.moveTo(160,25);c.lineTo(160,295);c.moveTo(25,160);c.lineTo(295,160);c.stroke()
    const x=160+126*v.x,y=160-126*v.y
    c.lineWidth=10;c.strokeStyle='#102b36';c.beginPath();c.moveTo(160,160);c.lineTo(x,y);c.stroke()
    dot(x,y,30,'#081f29');dot(x,y-4,26,'#83ebd1');dot(x-7,y-12,8,'#e1fff7')
  }
  const keys=new Set(),arrows=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown']
  function release(event){
    if(drag===null&&!keys.size)return
    drag=null;keys.clear();window.removeEventListener('blur',release)
    const v=stick?{x:0,y:0}:0
    paint(v);if(event!==false)emit(v)
  }
  function pointer(e){
    if(e.pointerId!==drag)return
    const r=el.getBoundingClientRect(),x=(e.clientX-r.left-r.width/2)*320/r.width,y=(r.top+r.height/2-e.clientY)*320/r.height
    const scale=Math.max(126,Math.hypot(x,y)),v=stick?{x:x/scale,y:y/scale}:1
    paint(v);emit(v)
  }
  el.onpointerdown=e=>{
    if(drag!==null||e.button!==0)return
    e.preventDefault();el.focus();drag=e.pointerId
    if(el.hasPointerCapture?.(drag)||e.isTrusted)el.setPointerCapture(drag)
    window.addEventListener('blur',release);pointer(e)
  }
  el.onpointermove=e=>{if(stick)pointer(e)}
  el.onpointercancel=el.onlostpointercapture=el.onpointerup=e=>{if(e.pointerId===drag)release()}
  el.onblur=release
  el.onkeydown=el.onkeyup=e=>{
    if(!(stick?arrows:['Space','Enter']).includes(e.code))return
    e.preventDefault();e.stopPropagation()
    if(e.repeat)return
    if(e.type==='keydown'){keys.add(e.code);window.addEventListener('blur',release)}
    else if(keys.has(e.code)&&keys.size===1){release();return}
    else keys.delete(e.code)
    const v=stick?{x:+keys.has('ArrowRight')-keys.has('ArrowLeft'),y:+keys.has('ArrowUp')-keys.has('ArrowDown')}:1
    paint(v);emit(v)
  }
  box.append(label,el,out)
  return {box,release,update:v=>{if(drag===null&&!keys.size)paint(v)}}
}
export function hostPanel(c,room){
  const controls=h('div',{style:{display:'grid',gap:'18px'}}),library=h('div',{style:{display:'grid',gap:'6px'}}),panel=group(msg('Shared library'),library,controls)
  const send=(...args)=>room.send(...args)
  let signature='',entries=[],shelf,connection=room.connection
  c.bind(()=>{
    if(connection!==room.connection){
      for(const row of entries)row.release(false)
      connection=room.connection
    }
    const s=room.s,inputs=availableControls(s,'You')
    const next=JSON.stringify(inputs)
    if(next!==signature){
      for(const row of entries)row.release()
      entries=inputs.map(a=>pad(a,send));signature=next
      controls.replaceChildren(...entries.map(e=>e.box))
    }
    inputs.forEach(({thing,part},i)=>entries[i].update(s.gear?.[thing]?.controls?.[part]??inputs[i].at))
    const list=room.h?.work?.library
    if(list!==shelf){
      shelf=list
      clearMessage(library)
      library.replaceChildren(...(list||[]).map(a=>h('button',{type:'button','data-library-ref':a.ref,title:msg('Open {reference} at the computer',{reference:a.ref}),
        onclick:()=>send('workshop',{rev:room.h.work.rev,ops:[{op:'open',ref:a.ref}]})},
        msg('{name} · {reference}',{name:a.name,reference:a.ref}),h('small',null,a.parent?
          msg('{kind} by {name} · from {parent}',{kind:a.kind,name:a.by,parent:a.parent}):msg('{kind} by {name}',{kind:a.kind,name:a.by})))))
    }
    if(!list?.length)text(library,msg('Saved shapes and machines will appear here.'))
  })
  return panel
}
