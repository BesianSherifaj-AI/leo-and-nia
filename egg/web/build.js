import {occupiedLots} from './arenaSite.js'
// Blueprints are data only. A model or the built-in library supplies a few named
// shapes. This file turns them into coloured cells and a sensible laying order.
import {plot,lots,arenaClear} from './places.js'

const N=plot.cells,LIMIT=430
const int=(v,lo,hi,what)=>{
  if(typeof v!=='number'||!Number.isFinite(v))throw Error('Blueprint needs a number for '+what+'.')
  return Math.max(lo,Math.min(hi,Math.round(v)))
}
export const shapes=['box','hollow','pyramid','cylinder','dome','stairs','clear']
export const palette={white:'#f6f0e2',cream:'#ecd9b4',red:'#d8503f',orange:'#ee8f3c',yellow:'#f4c64a',green:'#5fa35c',
  mint:'#8fd0b4',teal:'#2c8c86',blue:'#4c82c9',navy:'#33477a',purple:'#8764b8',pink:'#e995b4',brown:'#9a6a44',
  wood:'#c89a63',stone:'#a3a8a6',gray:'#6f7a7c',black:'#2f3438',gold:'#e3b341',glass:'#a9dcec',light:'#fff1a8'}

function cells(part){
  const x=int(part.x,0,N-1,'x'),y=int(part.y,0,N-1,'y'),z=int(part.z,0,N-1,'z')
  const w=int(part.w,1,N,'w'),h=int(part.h,1,N,'h'),d=int(part.d,1,N,'d'),out=[]
  const cx=(w-1)/2,cz=(d-1)/2
  for(let j=0;j<h;j++)for(let i=0;i<w;i++)for(let k=0;k<d;k++){
    const edge=i===0||k===0||i===w-1||k===d-1
    // Normalised distance from the middle, measured at cell centres.
    const r=Math.hypot((i-cx)/(w/2),(k-cz)/(d/2))
    let on=true
    switch(part.shape){
      case 'hollow':on=edge;break
      case 'pyramid':on=i>=j&&k>=j&&i<w-j&&k<d-j;break
      case 'cylinder':on=r<=1;break
      case 'dome':on=Math.hypot(r,(j+.35)/h)<=1.02;break
      case 'stairs':on=j<=Math.floor(k*h/d);break
    }
    if(on)out.push([x+i,y+j,z+k])
  }
  return out
}

export function expand(blueprint){
  const parts=blueprint?.parts
  if(!Array.isArray(parts)||!parts.length||parts.length>16)throw Error('A blueprint needs 1 to 16 parts.')
  const map=new Map()
  for(const part of parts){
    if(!shapes.includes(part?.shape))throw Error('Unknown blueprint shape.')
    const color=palette[part.color]||(/^#[0-9a-f]{6}$/i.test(part.color)?part.color:palette.cream)
    for(const [x,y,z] of cells(part)){
      if(x>=N||y>=N||z>=N)continue
      const key=x+','+y+','+z
      if(part.shape==='clear')map.delete(key)
      else map.set(key,[x,y,z,color])
    }
  }
  // Drop pieces that touch nothing. The structure starts at floor level.
  let all=[...map.values()]
  if(!all.length)throw Error('The blueprint is empty.')
  const low=Math.min(...all.map(v=>v[1]))
  all=all.map(([x,y,z,c])=>[x,y-low,z,c])
  const have=new Map(all.map(v=>[v.slice(0,3).join(),v])),joined=new Set(),open=all.filter(v=>v[1]===0)
  for(const v of open)joined.add(v.slice(0,3).join())
  while(open.length){
    const [x,y,z]=open.pop()
    for(const [i,j,k] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){
      const key=[x+i,y+j,z+k].join(),next=have.get(key)
      if(next&&!joined.has(key)){joined.add(key);open.push(next)}
    }
  }
  all=all.filter(v=>joined.has(v.slice(0,3).join()))
  // Cells hidden on all six sides are never seen. Leave them out to save time.
  const solid=new Set(all.map(v=>v.slice(0,3).join()))
  const seen=all.filter(([x,y,z])=>y===0&&(x===0||z===0||x===N-1||z===N-1)||[[1,0,0],[-1,0,0],[0,1,0],[0,0,1],[0,0,-1]]
    .some(([i,j,k])=>!solid.has([x+i,y+j,z+k].join())))
  if(seen.length>LIMIT)throw Error('The blueprint is too large. Use thinner or hollow parts.')
  // Bottom up, sweeping around the middle so a builder's work stays together.
  const c=(N-1)/2,turn=v=>Math.atan2(v[2]-c,v[0]-c)
  return seen.sort((a,b)=>a[1]-b[1]||turn(a)-turn(b))
}

export function cellPoint(v){
  return {x:plot.x-plot.half+(v[0]+.5)*plot.size,y:(v[1]+.5)*plot.size,z:plot.z-plot.half+(v[2]+.5)*plot.size}
}
// Placement is append-only. A full valley keeps the complete model in the library.
export function settle(s,piece){
  const used=new Set(s.world.map(w=>w.lot))
  // A small model can use the far end of a plot. Check every enlarged cell
  // in lot coordinates and leave room for the model's name at the centre.
  function fits(t){
    const a=s.arenaSite
    if(!a)return true
    const dx=a.x-t.x,dz=a.z-t.z,range=Math.hypot(dx,dz)
    if(range>arenaClear+5.4)return true
    if(range<=arenaClear+2.5)return false
    const c=Math.cos(t.yaw+Math.PI),q=Math.sin(t.yaw+Math.PI),u=plot.size*plot.far
    const x=dx*c-dz*q,z=dx*q+dz*c
    return piece.cells.every(([i,,j])=>Math.hypot(Math.max(0,Math.abs(x-(i-4.5)*u)-u/2),
      Math.max(0,Math.abs(z-(j-4.5)*u)-u/2))>arenaClear)
  }
  const taken=used.size<lots.length?occupiedLots(s):null
  const lot=lots.findIndex((p,i)=>!used.has(i)&&fits(p)&&!taken?.(p))
  const shelf=s.modelLibrary??=[]
  const index=shelf.findIndex(w=>w.id===piece.id)
  if(lot<0){
    if(index<0)shelf.push(piece)
    return null
  }
  if(index>=0)shelf.splice(index,1)
  s.world.push({...piece,lot})
  return lot
}
export function libraryAction(s,n,target){
  const [verb,key]=target.split(' '),store=verb==='shelve'
  const list=store?s.world:s.modelLibrary
  const piece=list?.find(p=>String(p.id)===key)
  if(!piece||!['shelve','display'].includes(verb))return {ok:false,text:'No such model.'}
  if(n!=='You'&&!piece.by?.split(' & ').includes(n))return {ok:false,text:'Only the maker or host may move this model.'}
  if(store){
    list.splice(list.indexOf(piece),1)
    delete piece.lot
    s.modelLibrary??=[]
    s.modelLibrary.push(piece)
  }else if(settle(s,piece)===null)return {ok:false,text:'No free lot. The model is still in the library.'}
  s.heavy++
  return {ok:true,text:piece.name+(store?' is safe in the library.':' is on display in the valley.')}
}
export const batchSize=total=>Math.max(5,Math.ceil(total/22))
