// One supplied board revision, in case coordinates (mm, Z up). The two
// operating points come with the populated board, never from a build command.
import {Box3,Triangle,Vector3} from './vendor/three.module.min.js'
import {stations,solids} from './places.js'
import {ROOM,storeAt,storeThing} from './store.js'
import {spawnThing} from './kits.js'
import {saveAsset} from './shelf.js'
import {runModel} from './modellerRun.js'
import {compileSolid} from './solids.js'
import {checkAssembly,device,indicatorError,partSpec} from './circuits.js'

const posts=[[6,6],[54,6],[6,34],[54,34]]
const tolerance=.2,shank=2.4,seat=7,packing=.001
const switchMM=[4,6,4],cellMM=[24,8,14],screwMM=[4.6,7.2,4.6]
const directions=Array.from({length:24},(_,i)=>[Math.cos(i*Math.PI/12),Math.sin(i*Math.PI/12)])
const fail=text=>{throw Error(text)}
const metres=mm=>mm/1000
const binding=result=>({battery:'b',switch:'sw',lamp:'lp',rOhm:220,ratedA:.02,
  netlistHash:'960098bd04180b4b589a857fe0a803f0b26e5063b32fa1bde5b60d8b103319eb',result})

// Explicit world setup, like the other starter kits. Never restock on load,
// pickup, or assembly. Model cuts the actual four holes in the supplied PCB.
export async function supplyIndicatorKit(s,result,{width=56,depth=36,holes=posts}={}){
  if(![width,depth].every(v=>Number.isFinite(v)&&v>0&&v<=100)||!Array.isArray(holes)||holes.length!==4||
    !holes.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))fail('Invalid board drawing in mm.')
  holes=structuredClone(holes)
  result=structuredClone(result)
  const drills=holes.map(([x,y])=>'move(cylinder(.15,.3),'+(x-30)/10+',0,'+(20-y)/10+')')
  const source='show(difference(box('+width/10+',.16,'+depth/10+'),'+drills.join(',')+'),"PCB","#296e54")'
  const model=await runModel({source})
  const chest=storeAt(s,'egg')
  if(chest.things.length+7>ROOM.things||s.things.length+7>60)fail('Make room for seven indicator parts.')
  const staged={...s,work:{...s.work}}
  const board=saveAsset(staged,'You',{name:'Indicator PCB',kind:'solid',data:{
    nodes:[],model,edit:{name:'Indicator PCB',source,inputs:[],strokes:[]},indicatorStock:'board',width,depth,holes}})
  const screw=saveAsset(staged,'You',{name:'Indicator screw',kind:'solid',data:{
    indicatorStock:'screw',root:'s',nodes:[{id:'s',op:'turn',profile:[[0,0],[.0012,0],[.0012,.006],[.0023,.006],[.0023,.0072],[0,.0072]]}]}})
  Object.assign(s.work,{shelf:staged.work.shelf,next:staged.work.next})
  function put(kind,name,mm,kg,extra={}){
    const span=Math.max(...mm)
    const t=spawnThing(s,{name,parts:[{shape:kind==='screw'?'bolt':'box',size:mm.map(v=>10*v/span)}]},solids.chest)
    const half=mm.map(v=>v/2000)
    Object.assign(t,{printSpan:metres(span),half,kg,indicatorPart:{kind,revision:board.ref,...extra}})
    Object.assign(s.items[t.id],{half,kg})
    storeThing(s,chest,t.id,name,t.by)
  }
  put('board','Populated indicator board',[width,1.6,depth],.009,{result})
  put('switch','Indicator switch',switchMM,.003)
  put('battery','6 V cell',cellMM,.012,{volts:6})
  for(const _ of posts)put('screw','Indicator screw',screwMM,.001,{ref:screw.ref})
  s.work.rev++;s.storeRev=(s.storeRev||0)+1;s.heavy++
}

// The Model adapter takes centred unit coordinates. Test the printed surface,
// including the blind post bores, independently of the board drawing.
function fit(shelf,ref,board){
  const {width,depth,holes}=board
  if(width>56||depth>36)fail('Board '+width+' × '+depth+' mm exceeds the 56 × 36 mm inner space.')
  if(width!==56||depth!==36)fail('This kit needs the 56 × 36 mm board.')
  const solid=compileSolid(shelf,ref),mm=solid.bounds.size.map(v=>v*1000)
  if(mm.some((v,i)=>Math.abs(v-[60,40,20][i])>packing))fail('Use the 60 × 40 × 20 mm case.')
  const local=p=>p.map((v,i)=>v/mm[i]-.5)
  const ray=(p,d)=>solid.first(local(p),d.map((v,i)=>v/mm[i]))
  function bore(p,axes,r){
    return axes.every(i=>[-1,1].every(sign=>{
      const d=[0,0,0];d[i]=sign*4
      const t=ray(p,d)
      return t!=null&&Math.abs(t*4-r)<.02
    }))
  }
  let support=seat
  for(const [i,[x,y]] of posts.entries()){
    const [u,v]=holes[i],gap=Math.hypot(u-x,v-y)
    if(!(gap<=tolerance+1e-9&&gap+shank/2<1.5))
      fail('Board hole '+(i+1)+' misses its standoff by '+gap.toFixed(3)+' mm. Limit '+tolerance+' mm.')
    if(!bore([x,y,5],[0,1],1.3))fail('Standoff '+(i+1)+' needs a 2.6 mm bore at '+x+', '+y+' mm.')
    if(ray([x,y,seat],[0,0,-4.5])!=null)fail('Screw '+(i+1)+' cannot clear its standoff.')
    for(const [c,d] of directions){
      const t=ray([x+2*c,y+2*d,10],[0,0,-10])
      if(t==null||Math.abs(10-t*10-seat)>packing)fail('Standoff '+(i+1)+' must support the board at 7 mm.')
      support=Math.max(support,10-t*10)
    }
  }
  if(!bore([45,1,12],[0,2],3))fail('Switch needs a 6 mm hole at X 45, Z 12 mm.')
  // A nominal line fit. Limit the mesh to the packed wall faces (16-bit
  // rounding can move each side by a fraction of a micron).
  function span(axis,nominal){
    const distances=[-1,1].map(sign=>{
      const d=[0,0,0];d[axis]=sign*32
      return 32*(ray([30,20,8],d)??Infinity)
    })
    if(distances.some(v=>v<nominal/2-packing))fail('Case walls overlap the board. Check the 2 mm walls.')
    if(distances.some(v=>v>nominal/2+packing))fail('Case walls must be 2 mm thick.')
    return Math.min(nominal,2*Math.min(...distances))
  }
  const w=span(0,width),d=span(1,depth)
  const cavity=new Box3(new Vector3(30-w/2,20-d/2,support),new Vector3(30+w/2,20+d/2,20)).expandByScalar(-1e-7)
  // This envelope includes the lever travel of the stock switch.
  const slot=new Box3(new Vector3(43,-3,10),new Vector3(47,3,14))
  const {positions,indices}=solid.mesh(),tri=new Triangle(),vertices=[tri.a,tri.b,tri.c]
  const r=shank/2,paths=posts.map(([x,y])=>new Box3(new Vector3(x-r,y-r,2.6),new Vector3(x+r,y+r,support)))
  for(let i=0;i<indices.length;i+=3){
    for(const [j,p] of vertices.entries()){
      const k=indices[i+j]*3
      p.set(...mm.map((v,a)=>(positions[k+a]+.5)*v))
    }
    if(cavity.intersectsTriangle(tri))fail('Case material overlaps the board space above 7 mm.')
    if(slot.intersectsTriangle(tri))fail('Switch would overlap the wall of its hole.')
    // One separating tangent is enough. Test whole triangles so even a
    // bridge between sampled bore rays cannot pass through a screw.
    for(const [j,[x,y]] of posts.entries())if(paths[j].intersectsTriangle(tri)&&
      !directions.some(([c,d])=>vertices.every(p=>(p.x-x)*c+(p.y-y)*d>r)))
      fail('Case material blocks screw '+(j+1)+'.')
  }
  return {w,d,support}
}

function build(s,casePart,stock){
  const {shelf}=s.work,{printed,printJob}=casePart,ref=printed?.ref,data=shelf[ref]?.data
  const sized=(t,mm)=>mm.every((v,i)=>Math.abs(t.half?.[i]*2000-v)<=packing)
  if(!printJob||!data?.stlMM||printed.span!==data.model.box.span/100||!sized(casePart,[60,40,20])||
    JSON.stringify(printed.assets?.[ref]?.data.model)!==JSON.stringify(data.model))
    fail('Use the original printed STL case from the tray at its saved size.')
  const [pcb,sw,cell,...screws]=stock,board=pcb.indicatorPart.revision,screw=screws[0].indicatorPart.ref
  if(shelf[board]?.data.indicatorStock!=='board'||shelf[screw]?.data.indicatorStock!=='screw'||
    screws.some(t=>t.indicatorPart.ref!==screw||!sized(t,screwMM)))fail('Wrong board or screw revision.')
  if(cell.indicatorPart.volts!==6||!sized(cell,cellMM))fail('Use the kit’s 6 V cell.')
  if(!sized(sw,switchMM))fail('Use the 4 × 4 mm switch for the 6 mm hole.')
  const indicator=binding(pcb.indicatorPart.result),error=indicatorError(indicator)
  if(error)fail('Indicator '+error+'.')
  const {w,d,support}=fit(shelf,ref,shelf[board].data),top=support+1.6
  if(!sized(pcb,[56,1.6,36]))fail('Board dimensions differ from the supplied 56 × 36 mm revision.')
  // The switch projects 3 mm beyond the case. Centre the whole item, then
  // map CAD (x,y,z) to Egg (x,z,-y). Only the STL retains its Z-up axes.
  const at=(x,y,z)=>[x-30,z-10,18.5-y].map(metres)
  const part=(id,kind,at,size,kg,extra)=>({id,kind,at,size:size.map(metres),params:{kg},...extra})
  const parts=[
    part('case','custom',at(30,20,10),[60,40,20],casePart.kg,{ref,rot:[-90,0,0]}),
    part('pcb','custom',at(30,20,support+.8),[w,1.6,d],pcb.kg-.001,{ref:board}),
    part('lp','lamp',at(45,20,top+3),[5,6,5],.001),
    part('sw','switch',at(45,0,12),switchMM,sw.kg,{rot:[90,0,0]}),
    part('b','battery',at(22,20,top+4),cellMM,cell.kg),
    ...posts.map(([x,y],i)=>part('s'+(i+1),'custom',at(x,y,top-2.4),screwMM,screws[i].kg,{ref:screw}))
  ]
  const links=parts.slice(1).map(p=>({a:['b','lp'].includes(p.id)?'pcb.mount':'case.mount',b:p.id+'.mount'}))
  for(const id of ['sw','lp'])for(const pole of ['plus','minus'])links.push({a:'b.'+pole,b:id+'.'+pole})
  links.push({a:'sw.out',b:'lp.in'})
  const checked=checkAssembly({parts,links,size:'hand'},shelf)
  if(checked.faults.length)fail(checked.faults[0].text)
  return {parts:checked.parts,links:checked.links,indicator}
}

// Read the current hands and chest at the instant of assembly. No earlier
// sheet, reservation or failed fit can consume stock.
export function assembleIndicator(s,who,caseId){
  try{
    const p=s.people[who],spot=stations.chest[0]
    if(!p||p.away||!(Math.hypot(p.x-spot.x,p.y,p.z-spot.z)<=.25))fail('Stand within reach of the Egg chest.')
    const chest=s.grid.stores?.egg,hands=['held','heldLeft']
    const stored=chest?.things.map(t=>t.id)||[],ids=[...stored,...hands.map(k=>p[k]).filter(Boolean)]
    if(new Set(ids).size!==ids.length)fail('Duplicate item ID in the chest or hands.')
    const available=s.things.filter(t=>ids.includes(t.id))
    const printed=available.find(t=>t.id===caseId)
    if(!printed)fail('Missing printed case '+caseId+'. Hold it or put it in the Egg chest. It may already be assembled.')
    const stock=[]
    for(const kind of ['board','switch','battery','screw','screw','screw','screw']){
      const t=available.find(t=>t.indicatorPart?.kind===kind&&!stock.includes(t)&&
        (!stock.length||t.indicatorPart.revision===stock[0].indicatorPart.revision))
      if(!t)fail('Missing '+kind+' for this indicator revision. Check the Egg chest and hands.')
      stock.push(t)
    }
    const used=new Set([caseId,...stock.map(t=>t.id)])
    if(used.size!==8)fail('Each part needs its own item ID.')
    for(const t of [printed,...stock]){
      const item=s.items[t.id]
      if(!item||!!item.hidden!==stored.includes(t.id)||item.kg!==t.kg||!t.half?.every((v,i)=>v===item.half?.[i])||
        (t.editScale??1)!==1||t.done!==t.parts.length||
        Object.values(s.people).some(q=>[q.belt,q.pocket,q.sharedGrip?.id,...(q===p?[]:[q.held,q.heldLeft])].includes(t.id)))
        fail(t.id+' is missing, changed or held elsewhere.')
    }
    const hand=hands.find(k=>used.has(p[k]))||hands.find(k=>!p[k])
    if(!hand)fail('Free a hand to take the assembled indicator.')
    const {parts,links,indicator}=build(s,printed,stock)
    const id='t'+(s.thingId+1),{x,y,z}=hand==='held'?p.hand:p.left
    if(s.items[id]||s.work.devices[id]||s.things.some(t=>t.id===id))fail('The next item ID '+id+' is already in use.')
    const kg=parts.reduce((sum,q)=>sum+partSpec(q).kg,0),half=[.03,.01,.0215]
    const t={id,name:'Indicator',by:who,at:s.time,v:2,size:'hand',parts,links,does:[],done:parts.length,
      big:0,on:false,x,y,z,yaw:0,speedMps:0,half,kg,printSpan:.06,indicatorKit:{caseId,printJob:printed.printJob,parts:stock.map(t=>t.id)}}
    chest.things=chest.things.filter(t=>!used.has(t.id))
    s.things=s.things.filter(t=>!used.has(t.id))
    for(const id of used)delete s.items[id]
    for(const k of hands)if(used.has(p[k]))p[k]=null
    s.thingId++;s.things.push(t)
    s.items[id]={x,y,z,vx:0,vy:0,vz:0,half,kg};p[hand]=id
    device(s,id).indicator=indicator
    s.storeRev++;s.thingRev++;s.work.rev++;s.heavy++
    return {ok:true,id,text:'Assembled the indicator ('+id+'). Operate '+id+'.sw.'}
  }catch(e){return {ok:false,text:e.message}}
}
