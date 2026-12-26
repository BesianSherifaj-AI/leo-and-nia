// Store drawing instructions, never an SVG document or an external URL.
import {paintPiece} from './ink.js'
import {colours} from './forms.js'

export function pigment(value){
  if(Object.hasOwn(colours,value))return colours[value]
  if(typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value))return value
  throw Error('Use a colour name or #rrggbb, got '+String(value).slice(0,30)+'.')
}
function vector(raw){
  if(typeof raw!=='string'||raw.length>2048)throw Error('SVG is limited to 2048 characters.')
  const data=[],fail=()=>{throw Error('Use 32×32 SVG with path, circle or rect, solid fill or stroke, no links or scripts.')}
  let src=raw.trim()
  if(/^M/i.test(src))src='<path d="'+src+'"/>'
  src=src.replace(/^<svg(?:\s+(?:viewBox="0 0 32 32"|width="32"|height="32"|xmlns="http:\/\/www.w3.org\/2000\/svg"))*\s*>/,'').replace(/<\/svg>\s*$/,'').trim()
  while(src){
    const tag=src.match(/^<(path|circle|rect)\b([^<>]*?)(?:\/>|>\s*<\/\1>)/)
    if(!tag||data.length>=48)fail()
    const props={},type=tag[1],keys={circle:['cx','cy','r'],rect:['x','y','width','height'],path:['d']}[type]
    const left=tag[2].replace(/\s+([\w-]+)\s*=\s*(['"])(.*?)\2/g,(_,k,q,v)=>{
      if(Object.hasOwn(props,k))fail()
      if(k==='fill'||k==='stroke')props[k]=v==='none'?null:pigment(v)
      else if(k==='d'&&type==='path'){
        if(!/^\s*[Mm][0-9MmLlHhVvCcSsQqTtAaZz ,.+\t\n-]+$/.test(v))fail()
        const tokens=v.match(/[A-Za-z]|[-+]?(?:\d+(?:\.\d*)?|\.\d+)/g)||[]
        let n=0,op='',arity=0
        for(const t of [...tokens,'!']){
          if(/^[a-z!]$/i.test(t)){
            if(op&&(arity?n===0||n%arity:n))fail()
            op=t.toLowerCase();arity=({m:2,l:2,h:1,v:1,c:6,s:4,q:4,t:2,a:7,z:0})[op];n=0
          }else{if(Math.abs(+t)>256)fail();n++}
        }
        props.d=v
      }else if((keys.includes(k)||k==='stroke-width')&&v.trim()&&Number.isFinite(+v)&&Math.abs(+v)<=128&&(!['r','width','height','stroke-width'].includes(k)||+v>0))props[k]=+v
      else fail()
      return ''
    })
    if(left.trim()||keys.some(k=>!(k in props)&&!['x','y','cx','cy'].includes(k)))fail()
    data.push({type,...props});src=src.slice(tag[0].length).trim()
  }
  if(!data.length)fail()
  return data
}
export function art(s,f){
  if(['svg','grid','drawing'].filter(k=>f[k]!=null).length>1)throw Error('Choose one picture per face.')
  if(f.svg!=null)return {paths:vector(f.svg)}
  if(f.grid!=null){
    const rows=typeof f.grid==='string'?f.grid.split(/\r?\n|[/]/):f.grid
    if(!Array.isArray(rows)||!rows.length||rows.length>32||rows.some(r=>typeof r!=='string'||!r.length||r.length!==rows[0].length||r.length>32||/[^a-z0-9. ]/i.test(r)))throw Error('Letter grid needs equal rows up to 32×32. A dot leaves the base visible.')
    const colors={}
    for(const c of new Set(rows.join('')))if(c!=='.'&&c!==' ')colors[c]=pigment(f.colors?.[c]??f.ink??'white')
    return {rows:[...rows],colors}
  }
  if(f.drawing!=null){
    const pic=[...(s.album||[]),...(s.gallery||[])].find(g=>g.title===f.drawing||String(g.id)===String(f.drawing))
    if(!pic?.lines?.length)throw Error('No saved drawing called '+f.drawing+'.')
    if(pic.lines.length>1500)throw Error('Face drawings hold at most 1500 lines.')
    return {drawing:pic.id,lines:pic.lines.map(r=>r.slice())}
  }
  return {}
}
const cache=new WeakMap()
export function surfaceCanvas(face){
  if(cache.has(face))return cache.get(face)
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128
  const g=canvas.getContext('2d')
  g.fillStyle=face.color;g.fillRect(0,0,128,128)
  if(face.lines)paintPiece(canvas,face.lines,face.color)
  g.scale(4,4)
  if(face.rows)face.rows.forEach((row,y)=>{
    const w=32/row.length,h=32/face.rows.length
    for(let x=0;x<row.length;x++)if(face.colors[row[x]]){g.fillStyle=face.colors[row[x]];g.fillRect(x*w,y*h,w,h)}
  })
  for(const q of face.paths||[]){
    const p=new Path2D(q.d||'')
    if(q.type==='circle')p.arc(q.cx||0,q.cy||0,q.r,0,2*Math.PI)
    if(q.type==='rect')p.rect(q.x||0,q.y||0,q.width,q.height)
    if(q.fill!==null){g.fillStyle=q.fill||'#16191a';g.fill(p)}
    if(q.stroke){g.strokeStyle=q.stroke;g.lineWidth=q['stroke-width']||1;g.stroke(p)}
  }
  cache.set(face,canvas);return canvas
}
