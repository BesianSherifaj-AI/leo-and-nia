import {floorAt,solidAt} from './grid.js'
import {land,roomSolids,surfaces,roomTops} from './places.js'
import {bounds,denied,position} from './locks.js'
import {saveFile} from './deskprogram.js'
import {itemWidth,itemHeight,itemDepth} from './item-spec.js'

const hashPattern=/^[0-9a-f]{64}$/
const materials={plastic:[1050,.002],wood:[630,.008],steel:[7850,.001],aluminum:[2700,.001],stone:[2600,.01],ceramic:[2250,.004],glass:[2500,.003],rubber:[1100,.004],paper:[800,.0003]}
const pictureModes=new Set(['frame','poster','block texture'])
const board={x:0,z:-4.1,rx:2.14,rz:.1,top:2.9}
export const MADE_LIMIT=8
export const MADE_TRIANGLES=90000
const cleanName=v=>String(v??'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,40)
const validHash=v=>typeof v==='string'&&hashPattern.test(v)
const measure=a=>Math.round(a*1000)/1000
const bad=text=>({ok:false,text})
const good=(text,more)=>({ok:true,text,...more})

function assetValid(a){
  if(!a||!validHash(a.hash)||!Number.isSafeInteger(a.bytes)||a.bytes<1||a.bytes>12*1024*1024)return false
  if(a.kind==='mesh')return a.format==='mesh'&&Array.isArray(a.bounds)&&a.bounds.length===3&&
    a.bounds.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&Math.max(...a.bounds)>.99&&
    (a.volume===null||Number.isFinite(a.volume)&&a.volume>0)&&Number.isFinite(a.surface)&&a.surface>0&&
    Number.isSafeInteger(a.triangles)&&a.triangles>0&&a.triangles<=60000
  if(a.kind==='image')return ['png','jpeg'].includes(a.format)&&[a.width,a.height].every(v=>Number.isInteger(v)&&v>0&&v<=2048)
  if(a.kind==='audio')return ['wav','ogg'].includes(a.format)&&Number.isFinite(a.duration)&&a.duration>0&&a.duration<=30
  return a.kind==='program'&&a.format==='py'&&typeof a.source==='string'
}
export const isMade=t=>!!t?.made&&assetValid(t.made)&&t.made.kind!=='program'
export function madeLimit(things,extra=[]){
  const imported=[...things,...extra].filter(isMade)
  if(imported.length>MADE_LIMIT)return 'The room holds up to '+MADE_LIMIT+' imported objects, including chests. Save this asset to the library.'
  if(imported.reduce((sum,t)=>sum+(t.made.triangles||0),0)>MADE_TRIANGLES)return 'The room holds up to '+MADE_TRIANGLES+' imported triangles. Save this model to the library.'
  return ''
}

function space(s,by,id,p,half,surface){
  const [w,h,d]=half
  const lo=[p.x-w,p.y-h,p.z-d],hi=[p.x+w,p.y+h,p.z+d]
  const lock=denied(s,by,{lo,hi},id)
  if(lock)return lock
  const radius=Math.hypot(Math.abs(p.x)+w,Math.abs(p.z)+d),center=Math.hypot(p.x,p.z)
  if(lo[1]<-1e-6||hi[1]>40||radius>land.edge)return 'The object must fit within the land and below 40 m.'
  if(s.practiceRoom&&radius>5.27||center<land.shell&&radius>land.inner)return 'The object crosses the Egg shell.'
  const intersects=(a,b)=>lo.every((v,i)=>v<b[i]-1e-6&&hi[i]>a[i]+1e-6)
  for(const [name,person] of Object.entries(s.people||{}))if(!person.away&&
    intersects([person.x-.24,person.y||0,person.z-.24],[person.x+.24,(person.y||0)+1.75,person.z+.24]))return name+' is standing there.'
  if(!s.practiceRoom){
    // A named top can share its name with the solid underneath it.
    const fixtures=[...Object.entries(roomSolids(s)),...Object.entries(surfaces),...Object.entries(roomTops(s)),['board',board]]
    for(const [name,t] of fixtures)if(t!==surface&&
      intersects([t.x-t.rx,0,t.z-t.rz],[t.x+t.rx,t.top,t.z+t.rz]))return 'Leave the '+name+' clear.'
  }
  for(const f of s.forms||[]){const b=bounds(s,f);if(intersects(b.lo,b.hi))return 'Leave '+f.id+' clear.'}
  for(const t of s.things||[])if(t.big){const b=bounds(s,t);if(intersects(b.lo,b.hi))return 'Leave '+t.name+' clear.'}
  for(const [name,t] of Object.entries(s.items||{})){
    if(t.hidden||Object.values(s.people).some(q=>q.pocket===name||q.belt===name))continue
    const a=itemWidth(name,t),b=itemHeight(name,t),c=itemDepth(name,t)
    if(intersects([t.x-a,t.y-b,t.z-c],[t.x+a,t.y+b,t.z+c]))return 'Leave '+name+' clear.'
  }
  if(s.grid)for(let x=lo[0]+.002;x<hi[0];x+=.23)for(let z=lo[2]+.002;z<hi[2];z+=.23)
    if(solidAt(s,x,lo[1]+.005,z)||solidAt(s,x,hi[1]-.005,z))return 'The object overlaps the ground or a block.'
  return ''
}

function placePoint(s,by,place,half,anchor){
  const p=s.people?.[by==='You'&&place==='nearby'&&anchor?anchor:by]
  if(!p||p.away)return {why:'Enter the world before placing the import.'}
  const table={...surfaces,...roomTops(s)}
  const [w,h,d]=half
  const offer=(x,base,z,surface)=>{const point={x,y:base+h,z};return {point,why:space(s,by,'',point,half,surface)}}
  if(Array.isArray(place)){
    if(place.length!==3||!place.every(Number.isFinite))return {why:'Place needs [x, base y, z] in metres.'}
    const [x,y,z]=place
    if(Math.hypot(x-p.x,z-p.z)>2.4&&by!=='You')return {why:'That location is '+measure(Math.hypot(x-p.x,z-p.z))+' m away. Placement range is 2.4 m.'}
    const ground=s.grid?floorAt(s,x,z,y+.002,true):0
    if(y<ground-.005)return {why:'Base is '+measure(ground-y)+' m below its support.'}
    if(y>ground+.005){
      const support=Object.values(table).some(t=>Math.abs(x-t.x)+w<=t.rx&&Math.abs(z-t.z)+d<=t.rz&&Math.abs(y-t.top)<.005)||
        Object.values(s.items||{}).some(t=>!t.hidden&&t.half&&Math.abs(t.x-x)+w<=t.half[0]&&Math.abs(t.z-z)+d<=t.half[2]&&Math.abs(t.y+t.half[1]-y)<.005)
      if(!support)return {why:'The base is '+measure(y-ground)+' m above the ground without a support.'}
    }
    return offer(x,y,z)
  }
  if(Object.hasOwn(table,place)){
    const q=table[place]
    if(Math.hypot(p.x-q.x,p.z-q.z)>2.4&&by!=='You')return {why:place+' is '+measure(Math.hypot(p.x-q.x,p.z-q.z))+' m away. Placement range is 2.4 m.'}
    if(w>q.rx||d>q.rz)return {why:'The footprint is '+measure(2*w)+' by '+measure(2*d)+' m. '+place+' fits '+2*q.rx+' by '+2*q.rz+' m.'}
    let pick
    for(const dx of [0,-.06,.06,-.16,.16,-.32,.32])for(const dz of [0,-.06,.06,-.16,.16,-.32,.32]){
      if(Math.abs(dx)+w>q.rx||Math.abs(dz)+d>q.rz)continue
      pick=offer(q.x+dx,q.top,q.z+dz,q)
      if(!pick.why)return pick
    }
    return pick||{why:'No space on '+place+'.'}
  }
  if(place&&!['nearby','floor'].includes(place))return {why:'Unknown placement. Use library, floor, nearby, a named surface, or [x, base y, z].'}
  let why
  for(const range of [Math.max(w,d)+.42,Math.max(w,d)+.72,Math.max(w,d)+1.02])for(const shift of [0,.6,-.6,1.2,-1.2,1.9,-1.9,Math.PI]){
    const yaw=(p.yaw||0)+shift,x=p.x+range*Math.sin(yaw),z=p.z-range*Math.cos(yaw)
    const base=s.grid&&Math.hypot(x,z)>land.shell?floorAt(s,x,z,(p.y||0)+.5,true):0
    const pick=offer(x,base,z)
    if(!pick.why)return pick
    why??=pick.why
  }
  return {why:'No free spot within '+measure(Math.max(w,d)+1.02)+' m. '+(why||'')}
}

function remember(s,asset,row){
  const library=s.madeAssets??={}
  if(!Object.hasOwn(library,asset.hash)){
    library[asset.hash]={...asset,...row}
    s.madeRev=(s.madeRev||0)+1
  }
}

export function placeImported(s,by,asset,step={},anchor){
  if(!assetValid(asset))return bad('The server returned an invalid asset descriptor.')
  const name=cleanName(step.name||asset.name)||(asset.kind==='program'?'Imported.py':'Imported '+asset.kind)
  if(['__proto__','prototype','constructor'].includes(name))return bad('Choose a different name.')
  if(asset.kind==='program'){
    try{
      const file=Object.hasOwn(s.files||{},name)?s.files[name]:null
      if(file)return file.text===asset.source?good(name+' already contains this source.'):bad(name+' already contains another program. Choose a different name.')
      return good(saveFile(s,name,asset.source,by))
    }catch(e){return bad(e.message)}
  }
  const old=s.madeAssets?.[asset.hash]
  if(!old&&Object.keys(s.madeAssets||{}).length>=300)return bad('The imported library holds 300 assets.')
  let place=typeof step.place==='string'?step.place.trim().toLowerCase():step.place
  const defaultSize=asset.kind==='mesh'?Math.max(.02,Math.min(2.4,asset.sourceSize||.45)):old?.size??.45
  const size=step.size??defaultSize
  if(!Number.isFinite(size)||size<.02||size>2.4)return bad('Use a longest side of 0.02 to 2.4 m.')
  const style=pictureModes.has(place)?place:old?.style||'frame'
  if(pictureModes.has(place))place='nearby'
  const material=step.material??old?.material??(asset.kind==='image'&&style==='poster'?'paper':asset.kind==='image'?'wood':'plastic')
  if(typeof material!=='string'||!Object.hasOwn(materials,material))return bad('Choose plastic, wood, steel, aluminum, stone, ceramic, glass, rubber or paper.')
  const entry={name,by,size,style,material}
  if(place==='library'){
    if(old)return good('The imported library already has '+old.name+' as made '+asset.hash.slice(0,12)+'.')
    remember(s,asset,entry)
    return good('Saved '+name+' in the imported library as made '+asset.hash.slice(0,12)+'.')
  }
  if(asset.kind==='audio'&&place&&place!=='floor'&&place!=='nearby'&&!Array.isArray(place)){
    const match=(s.things||[]).filter(t=>t.id===place||t.name?.toLowerCase()===place)
    if(match.length!==1)return bad('Choose a unique thing by name or ID, or use library.')
    const t=match[0],lock=denied(s,by,bounds(s,t),t.id)
    if(lock)return bad(lock)
    t.madeSound=asset;s.thingRev=(s.thingRev||0)+1
    remember(s,asset,entry)
    return good('Attached '+asset.duration.toFixed(2)+' s of sound to '+t.name+' ('+t.id+').')
  }
  let spans
  if(asset.kind==='mesh')spans=asset.bounds.map(v=>Math.max(.002,v*size))
  else if(asset.kind==='audio')spans=[size,size*.67,size*.54]
  else if(style==='block texture')spans=[size,size,size]
  else spans=[size*asset.width/Math.max(asset.width,asset.height),size*asset.height/Math.max(asset.width,asset.height),style==='poster'?.003:.023]
  const half=spans.map(v=>Math.max(.001,v/2)),[density,shell]=materials[material]
  const volume=asset.kind==='mesh'?(asset.volume==null?asset.surface*size*size*shell:asset.volume*size**3):spans.reduce((a,b)=>a*b)
  const kg=Math.max(.001,volume*density)
  if(s.things?.length>=400)return bad('The room holds 400 things. Use the library or store one first.')
  const capacity=madeLimit(s.things||[],[{made:asset}])
  if(capacity)return bad(capacity)
  const spot=placePoint(s,by,place,half,anchor)
  if(spot.why)return bad(spot.why)
  const p=spot.point
  let serial=s.thingId||0,id
  do{id='t'+ ++serial}while(Object.hasOwn(s.items||{},id)||s.things?.some(t=>t.id===id)||s.bin?.some(e=>e.id===id))
  const appearance=asset.kind==='image'?style:asset.kind==='audio'?'speaker':material
  const row={...p,id,name,by,at:s.time||0,yaw:0,done:0,parts:[],does:[],big:0,on:false,keep:true,
    made:asset,madeSize:size,material,appearance,half,kg}
  if(asset.kind==='audio')row.madeSound=asset
  const things=s.things??=[],items=s.items??={}
  things.push(row)
  items[id]={...p,vx:0,vy:0,vz:0,half,kg}
  s.thingId=serial;s.thingRev=(s.thingRev||0)+1
  remember(s,asset,entry)
  return good('Placed '+name+' ('+id+') at '+[p.x,p.y-half[1],p.z].map(measure).join(', ')+' m. '+kg.toFixed(3)+' kg'+
    (asset.kind==='mesh'&&asset.volume==null?' from the measured surface and '+shell*1000+' mm '+material+' thickness.':'.'),{id})
}

export function useMadeLibrary(s,by,ref,kind){
  const key=/^made ([0-9a-f]{12,64})$/i.exec(ref||'')?.[1]?.toLowerCase()
  if(!key)return null
  const entries=Object.entries(s.madeAssets||{}).filter(([id])=>id.startsWith(key))
  if(entries.length!==1)return bad('No unique imported library asset matches '+key+'.')
  const [,asset]=entries[0]
  if(kind&&asset.kind!==kind)return bad('Choose a model marked mesh in the library list.')
  return placeImported(s,by,asset,{name:asset.name,size:asset.size,material:asset.material,
    place:asset.kind==='image'?asset.style:'nearby'})
}

export async function loadMade(asset,{headers,signal}={}){
  if(!validHash(asset?.hash))throw Error('Invalid asset reference.')
  const response=await fetch('/made/'+asset.hash,{headers,signal})
  if(!response.ok)throw Error('Creation unavailable ('+response.status+').')
  return response
}

export function readMadeMesh(data){
  const view=new DataView(data)
  if(data.byteLength<16||view.getUint32(0)!==0x45474d31)throw Error('Invalid mesh signature.')
  const count=view.getUint32(4,true)*3,format=view.getUint32(8,true),imageBytes=view.getUint32(12,true)
  const stride=format?24:16
  if(!count||count>180000||format>2||(format===0)!==(imageBytes===0)||16+count*stride+imageBytes!==data.byteLength)
    throw Error('Invalid mesh length.')
  const positions=new Float32Array(count*3),colors=new Uint8Array(count*3),uv=format?new Float32Array(count*2):null
  for(let v=0,at=16;v<count;v++,at+=stride){
    for(let j=0;j<3;j++){
      const p=view.getFloat32(at+j*4,true)
      if(!Number.isFinite(p)||Math.abs(p)>.501)throw Error('Invalid mesh coordinate.')
      positions[v*3+j]=p;colors[v*3+j]=view.getUint8(at+12+j)
    }
    if(uv)for(let j=0;j<2;j++){
      const x=view.getFloat32(at+16+j*4,true)
      if(!Number.isFinite(x))throw Error('Invalid texture coordinate.')
      uv[v*2+j]=x
    }
  }
  const image=format?data.slice(16+count*stride):null
  return {positions,colors,uv,image,mime:format===1?'image/png':format===2?'image/jpeg':null}
}

export function soundMade(s,t){
  const asset=t.madeSound,p=position(s,t)
  if(!asset||!p||p.hidden||!assetValid(asset))return ''
  s.madeSoundEvent={asset,x:p.x,y:p.y,z:p.z,at:s.time,id:(s.madeSoundEvent?.id||0)+1}
  return 'Played '+asset.name+' ('+asset.duration.toFixed(2)+' s) from '+t.name+'.'
}

const obstacles=new WeakMap()
export function madeObstacle(s,n,x,z,y){
  if(!s.madeRev)return ''
  let cached=obstacles.get(s)
  if(!cached||cached.rev!==s.thingRev||cached.things!==s.things){
    cached={rev:s.thingRev,things:s.things,list:(s.things||[]).filter(t=>t.made&&Math.max(...t.half)>.2)}
    obstacles.set(s,cached)
  }
  const p=s.people[n]
  for(const t of cached.list){
    const b=s.items[t.id]
    if(!b||b.hidden||!b.half||b.y-b.half[1]>y+1.6||b.y+b.half[1]<y+.2)continue
    const within=(a,c)=>Math.abs(a-b.x)<b.half[0]+.22&&Math.abs(c-b.z)<b.half[2]+.22
    if(within(x,z)&&(!p||!within(p.x,p.z))&&!Object.values(s.people).some(q=>[q.held,q.heldLeft,q.belt,q.pocket].includes(t.id)))
      return t.name
  }
  return ''
}
