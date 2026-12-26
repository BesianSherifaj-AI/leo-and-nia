import {isMachine} from './circuits.js'
// The catalogue stores checked expressions and their authors, never meshes,
// rendering objects, live circuits or a mutable pointer to somebody's draft.
import {compileSolid,partNode} from './solids.js'
import {frameOf} from './forms.js'
import {plot} from './places.js'

export function resolve(s,ref){
  const shelf=s.work?.shelf
  if(!shelf||!Object.hasOwn(shelf,ref))throw Error('No saved object '+ref+'.')
  // Saved JSON has lost its frozen descriptors. Restore them on first use.
  return freeze(shelf[ref])
}
function freeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const v of Object.values(value))freeze(v)
    Object.freeze(value)
  }
  return value
}
export function saveAsset(s,who,draft){
  const w=s.work??{v:1,rev:0,next:1,drafts:{},devices:{}},shelf=w.shelf??{}
  const count=Object.keys(shelf).length+1
  if(count>256)throw Error('Library would contain '+count+' objects. Limit 256.')
  const name=typeof draft?.name==='string'?draft.name.trim():'',kind=draft?.kind
  if(!name||name.length>40)throw Error('Object name has '+name.length+' characters. Use 1–40.')
  if(kind!=='solid'&&kind!=='assembly')throw Error('Unknown library kind '+kind+'.')
  const parent=draft.base||null
  if(parent)resolve(s,parent)
  let next=w.next??1
  if(!Number.isSafeInteger(next)||next<0||next>=Number.MAX_SAFE_INTEGER-256)throw Error('Invalid library counter '+next+'.')
  while(Object.hasOwn(shelf,'a'+next))next++
  const ref='a'+next
  // JSON would otherwise turn bad numbers into null before they are checked.
  const data=JSON.parse(JSON.stringify(draft.data,(k,v)=>{
    if(typeof v==='number'&&!Number.isFinite(v))throw Error('Non-finite number in '+k+'.')
    return v
  }))
  if(!Array.isArray(kind==='assembly'?data?.parts:data?.nodes))throw Error('Missing '+kind+' data.')
  const asset=freeze({ref,name,by:who,at:s.time||0,parent,kind,data}),candidate={...shelf,[ref]:asset}
  const bytes=new TextEncoder().encode(JSON.stringify(candidate)).length
  if(bytes>2000000)throw Error('Library would use '+bytes+' bytes. Limit 2000000.')
  compileSolid(candidate,ref).mesh()
  // Publish in one step after all bounds, references and surfaces pass.
  w.next=next+1;w.shelf=candidate;s.work=w
  return asset
}

const deg=180/Math.PI
function formNode(f,id,offset=[0,0,0]){
  // A building form uses yaw, tilt and roll. Convert its actual rotation
  // matrix to the XYZ convention used by assemblies and solid expressions.
  const {R}=frameOf(f),b=Math.asin(Math.max(-1,Math.min(1,R[2]))),normal=Math.abs(R[2])<.99999999
  const rot=[normal?Math.atan2(-R[5],R[8]):Math.atan2(R[7],R[4]),b,normal?Math.atan2(-R[1],R[0]):0].map(v=>v*deg)
  const pose={id,at:[f.x-offset[0],f.y-offset[1],f.z-offset[2]],rot,size:[f.w,f.h,f.d]}
  return f.shape==='custom'?{...pose,op:'use',ref:f.ref}:{...pose,op:'form',shape:f.shape}
}
function oldPart(t,p,id){
  const scale=({hand:.34,table:.62,big:1.5,ride:2.4})[t.size]/10
  if(!scale||!['box','ball','tube','wheel','ring','cone'].includes(p.shape))throw Error('Cannot import legacy part '+(p.name||id)+' ('+p.shape+').')
  const at=p.at.map((x,i)=>(x-(i===1?0:5))*scale),size=p.size.map(v=>v*scale)
  let shape=p.shape
  if(shape==='wheel')shape=size[1]<Math.min(size[0],size[2])*.5?'tube':'axle'
  if(shape==='ring')size[2]=Math.max(size[0],size[1])*.18
  return {id,op:'form',shape,at,rot:p.tilt||[0,0,0],size}
}
function unite(nodes){
  if(!nodes.length)throw Error('The selection contains no finished geometry.')
  let ids=nodes.map(n=>n.id)
  while(ids.length>1){
    const next=[]
    for(let i=0;i<ids.length;i+=2){
      const a=ids[i],b=ids[i+1]
      if(b===undefined){next.push(a);continue}
      const id='join'+nodes.length
      nodes.push({op:'join',id,a,b});next.push(id)
    }
    ids=next
  }
  return {nodes,root:ids[0]}
}
export function importSolid(s,kind,id){
  const match=o=>String(o.id)===String(id),nodes=[]
  const cells=(list,unit)=>{if(list.length)nodes.push({id:'cells',op:'cells',unit,cells:list.map(c=>c.slice(0,3))})}
  if(kind==='plot'){
    if(!s.plot)throw Error('There is no current plot.')
    cells(s.plot.cells.slice(0,s.plot.done??s.plot.cells.length),plot.size)
  }else if(kind==='build'||kind==='site'){
    const piece=kind==='build'&&s.world?.find(match)
    if(piece)cells(piece.cells,plot.size*plot.far)
    else{
      const site=s.grid?.makes?.find(match)
      if(!site?.done)throw Error('No finished build '+id+'.')
      const blocks=[]
      for(const [key,v] of Object.entries(s.grid.cells)){
        const [x,y,z]=key.split(',').map(Number)
        if(x<site.x||x>=site.x+site.w||z<site.z||z>=site.z+site.d)continue
        if(!/^(white|cream|red|orange|yellow|green|mint|teal|blue|sky|navy|purple|pink|brown|gray|black|gold|wood|plank|leaves|stone|brick|dirt|grass|sand|ice|glass|light)$/.test(v[0]))throw Error('Cannot import '+v[0]+' block at '+key+'.')
        blocks.push([x-site.x,y,z-site.z])
      }
      cells(blocks,.5)
      for(const f of s.forms||[])if(f.make===site.id)nodes.push(formNode(f,'form'+nodes.length,[site.x*.5,0,site.z*.5]))
    }
  }else if(kind==='form'){
    const f=s.forms?.find(match)
    if(!f)throw Error('No placed form '+id+'.')
    nodes.push(formNode(f,'part',[f.x,f.y,f.z]))
  }else if(kind==='thing'||kind==='gadget'){
    const t=s.things?.find(match)
    if(!t?.parts?.length)throw Error('No gadget '+id+'.')
    if(t.done!=null&&t.done<t.parts.length)throw Error('Gadget '+id+' has only '+t.done+' of '+t.parts.length+' parts.')
    const assembly=isMachine(t)
    for(const [i,p] of t.parts.entries())nodes.push(assembly?partNode(p,'p'+i):oldPart(t,p,'p'+i))
  }else throw Error('Unknown import '+kind+'.')
  const data=unite(nodes)
  compileSolid({...s.work?.shelf,imported:data},'imported')
  return data
}
