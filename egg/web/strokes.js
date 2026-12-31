// Drawing units are isotropic. Geometry and pen travel run in Node as well
// as the worker. No DOM, SVG document, fonts, URLs or guessed composition.
import {Color} from './vendor/three.module.min.js'
import {svg} from './drawing.js'
import {lettering} from './lettering.js'

export const tools='pencil hard soft ink marker chalk charcoal pastel watercolour oil acrylic spray neon eraser smudge knife'.split(' ')
export const papers='whiteboard sketch watercolour canvas black wood wall'.split(' ')
export const places='board easel table wall floor tablet'.split(' ')
export const layers=['background','main','details','guide']
const bad=why=>{throw Error(why)}
const num=(x,min=-1000,max=1000)=>Number.isFinite(x)&&x>=min&&x<=max?x:bad('Expected a number from '+min+' to '+max+'.')
const one=(x,list)=>list.includes(x)?x:bad('Unknown '+x+'. Choose '+list.join(', ')+'.')
const round=x=>Math.round(x*10000)/10000
export function pigment(value){
  const name=String(value).trim().toLowerCase()
  if(/^#[a-f\d]{6}$/.test(name))return name
  if(/^#[a-f\d]{3}$/.test(name))return '#'+[...name.slice(1)].map(c=>c+c).join('')
  if(Object.hasOwn(Color.NAMES,name))return '#'+Color.NAMES[name].toString(16).padStart(6,'0')
  bad('Unknown colour '+name+'. Use #rrggbb or a CSS colour name.')
}
export function box(paths){
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity
  for(const path of paths)for(const [u,v] of path){x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u);b=Math.max(b,v)}
  return [x,y,r,b]
}
// A mark may arrive the way SVG writes it: path d="M…" color="…", or
// ellipse cx 75 cy 33 rx 18 ry 16. Same numbers, same colours, only read differently.
const tagged={line:['x1','y1','x2','y2'],rect:['x','y','width','height'],circle:['cx','cy','r'],ellipse:['cx','cy','rx','ry']}
const named={color:'color',stroke:'color',fill:'fill',layer:'layer',opacity:'opacity',width:'width','stroke-width':'width',part:'part',tool:'tool'}
export function written(t){
  if(Array.isArray(t?.group))t={...t,group:t.group.map(written)}
  const text=typeof t?.d==='string'?t.d.trim():''
  if(!text||text.length>2400||/^text\s/i.test(text))return t
  // An unquoted path runs to the end of the text, spaces and all.
  const bare=/^<?\s*path\s+d\s*(?:=\s*|\s)([Mm][^"'=<>]*)$/i.exec(text)
  if(bare)return {...t,d:bare[1].trim()}
  const op=/^<?\s*(path|line|rect|circle|ellipse|polygon)\b/i.exec(text)?.[1].toLowerCase()
  const found={},rest=text.replace(/([a-z][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'\/>]+))/gi,(_,k,a,b,c)=>{found[k.toLowerCase()]=(a??b??c).trim();return ' '})
  // A circle with two radii is an ellipse.
  const own=op==='circle'&&found.rx!==undefined&&found.ry!==undefined?tagged.ellipse:tagged[op],drawn=own===tagged.ellipse?'ellipse':op
  if(own){
    const words=rest.replace(/^<?\s*[a-z]+/i,'').replace(/\/?>\s*$/,'').trim().split(/[,\s]+/)
    for(let i=0;i+1<words.length;i+=2)if([...own,'w','h'].includes(words[i].toLowerCase()))found[words[i].toLowerCase()]=words[i+1]
    if(op==='rect'){found.width??=found.w;found.height??=found.h}
    if(op==='rect'&&own.every(k=>found[k]!==undefined)||op!=='rect'&&own.every(k=>found[k]!==undefined)){
      const out={...t,d:drawn+' '+own.map(k=>found[k]).join(' ')}
      if(op==='rect')found.width=found['stroke-width']
      return colours(out,found)
    }
    return t
  }
  const shape=found.d??found.points
  if(!shape)return t
  return colours({...t,d:found.d??'polygon '+found.points},found)
}
function colours(t,found){
  for(const [k,to] of Object.entries(named)){
    const v=found[k]
    if(v===undefined||t[to]!==undefined)continue
    if(['opacity','width'].includes(to)){if(v!==''&&Number.isFinite(+v))t[to]=+v}
    else t[to]=v
  }
  return t
}
const coordinate=q=>{
  if(q===''||!Number.isFinite(Number(q)))bad('“'+q.slice(0,24)+'” is not a number. d holds only the shape, e.g. ellipse 75 48 28 36 or M52 38 Q55 18 75 14.')
  return num(Number(q))
}
export function geometry(d,by=''){
  if(typeof d!=='string'||d.length>2400)bad('Use at most 2400 characters of path data.')
  d=d.trim().replace(/^path\s+/i,'')
  if(/^[Mm]/.test(d))return svg(d)
  const match=/^text\s+([-+.\d]+)[,\s]+([-+.\d]+)[,\s]+([+.\d]+)\s+(.+)$/i.exec(d)
  if(match)return lettering(match[4],num(+match[1]),num(+match[2]),num(+match[3]),by)
  const [op,...values]=d.toLowerCase().replace(/[()[\]]/g,' ').trim().split(/[,\s]+/),v=values.map(coordinate)
  const [x,y,w,h]=v
  if((op==='line'&&v.length===4)||(op==='polygon'&&v.length>=6&&v.length%2===0)){
    const p=[]
    for(let i=0;i<v.length;i+=2)p.push(v.slice(i,i+2))
    if(op==='polygon')p.push(p[0])
    return [p]
  }
  if(op==='rect'&&v.length===4&&w>0&&h>0)return [[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]]]
  if(op==='circle'&&v.length===3&&w>0||['circle','ellipse'].includes(op)&&v.length===4&&w>0&&h>0){
    const ry=h??w,n=4*Math.ceil(Math.max(6,Math.sqrt(Math.max(w,ry))*2.8)),p=[]
    for(let i=0;i<n;i++)p.push([x+w*Math.cos(i*2*Math.PI/n),y+ry*Math.sin(i*2*Math.PI/n)])
    return [[...p,p[0]]]
  }
  const needs={line:'4 numbers, x1 y1 x2 y2',rect:'4 numbers, x y width height, both sizes above 0',circle:'3 numbers, cx cy r',ellipse:'4 numbers, cx cy rx ry',polygon:'x y pairs, at least 3 of them'}[op]
  if(needs)bad(op+' takes '+needs+'. This one has '+v.length+': '+values.slice(0,8).join(' ')+'.')
  bad('Expected SVG path data, line, rect, circle, ellipse, polygon or text. This begins with “'+String(op).slice(0,24)+'”.')
}
function pair(v){
  if(!Array.isArray(v)||v.length!==2)bad('Expected [x,y].')
  return [num(v[0]),num(v[1])]
}
export function transform(paths,t,center){
  const [cx,cy]=pair(t.pivot??center),[dx,dy]=pair(t.move??[0,0]),a=num(t.turn??0)*Math.PI/180
  const mirror=one(t.mirror??'',['','x','y','both']),k=num(t.scale??1,.01,30)
  const sx=k*(['x','both'].includes(mirror)?-1:1),sy=k*(['y','both'].includes(mirror)?-1:1)
  return paths.map(p=>p.map(([x,y])=>{
    const u=(x-cx)*sx,v=(y-cy)*sy
    return [round(cx+dx+u*Math.cos(a)-v*Math.sin(a)),round(cy+dy+u*Math.sin(a)+v*Math.cos(a))]
  }))
}
export function middle(paths){
  const [x,y,r,b]=box(paths)
  return [(x+r)/2,(y+b)/2]
}
export function checkBounds(paths){
  const [x,y,r,b]=box(paths)
  if(x<0||y<0||r>150||b>100||!Number.isFinite(x+y+r+b))bad('Outside the sheet [0,0]–[150,100]. Bounds '+[x,y,r,b].map(round).join(', ')+'. No marks made.')
}
export const length=p=>p.reduce((n,[x,y],i)=>i?n+Math.hypot(x-p[i-1][0],y-p[i-1][1]):0,0)
// Even-odd scan conversion. A concavity or hole always lifts the hand.
// Solid rows sweep a broad flat brush, clipped at the chosen contour.
export function sweeps(shape,pattern,width){
  const out=[],q=pattern==='hatch'?Math.SQRT1_2:1,s=pattern==='hatch'?Math.SQRT1_2:0
  const edges=shape.map(p=>p.map(([x,y])=>[q*x+s*y,q*y-s*x]))
  const back=(x,y)=>[round(q*x-s*y),round(s*x+q*y)]
  const [,top,,bottom]=box(edges),span=bottom-top
  const gap=pattern==='solid'?Math.max(1.8,width*.87):Math.max(2.25,width*2.35)
  const rows=Math.max(1,Math.ceil(span/gap))
  for(let j=0;j<rows;j++){
    const y=top+(j+.5)*span/rows,xs=[]
    for(const p of edges)for(let i=0;i<p.length;i++){
      const [x0,y0]=p[i],[x1,y1]=p[(i+1)%p.length]
      if((y0>y)!==(y1>y))xs.push(x0+(x1-x0)*(y-y0)/(y1-y0))
    }
    xs.sort((a,b)=>a-b)
    const row=[]
    for(let i=1;i<xs.length;i+=2){
      const a=xs[i-1],b=xs[i]
      if(b-a<.0001)continue
      if(pattern==='dots'){
        const count=Math.max(1,Math.floor((b-a)/gap))
        for(let k=0;k<count;k++)row.push([back(a+(k+.5)*(b-a)/count,y)])
      }else row.push([back(a,y),back(b,y)])
    }
    out.push(...(j%2?row.reverse().map(p=>p.reverse()):row))
    if(out.length>1000)bad('More than 1000 fill motions. Increase width or reduce the area.')
  }
  if(!out.length)bad('The fill has no area.')
  return out
}
export function pathsFor(m){
  const rows=m.fill?sweeps(m.shape,m.pattern,m.width):[]
  return {rows:rows.length,paths:m.color?[...rows,...m.shape]:rows}
}
// A stroke with no enclosed area still has a centre line.
function lineOnly(shape){
  return shape.every(path=>{
    const [x,y]=path[0],end=path.find(p=>p[0]!==x||p[1]!==y)
    return !end||path.every(([a,b])=>Math.abs((a-x)*(end[1]-y)-(b-y)*(end[0]-x))<1e-7)
  })
}
export const inkOpacity=value=>Number.isFinite(value)?Math.max(0,Math.min(1,value)):1
export const visibleInk=line=>inkOpacity(line?.[7]?.opacity)>0
// The host signs as You. An older unsigned mark counts as the host's, a mark nobody can see never does.
export const ownerInk=line=>(!line?.[7]?.by||line[7].by==='You')&&visibleInk(line)
export function medium(t){
  const tool=one(t.tool||'ink',tools),layer=one(t.guide?'guide':t.layer||'main',layers)
  const width=num(t.width??1,.05,20),opacity=num(t.opacity??1,0,1)
  const pressure=pair(t.pressure??[1,1]).map(v=>num(v,0,2))
  const color=t.color==='none'?null:pigment(t.color||'#24323d')
  const fill=t.fill&&t.fill!=='none'?pigment(t.fill===true?color:t.fill):null
  const pattern=one(t.pattern||'solid',['solid','hatch','dots'])
  if(fill&&['smudge','eraser'].includes(tool))bad('Use an unfilled path for smudging or erasing.')
  if(!color&&!fill)bad('Color none without a fill leaves nothing to see.')
  if(t.pattern&&!fill)bad('A pattern needs a fill colour.')
  return {tool,layer,width,opacity,pressure,color,fill,pattern}
}
const brushName=value=>String(value??'').trim().replace(/\s+/g,' ')
const brushIndex=(brushes,name)=>brushes.findIndex(b=>b.name.toLowerCase()===name.toLowerCase())
export function saveBrush(brushes,t){
  const name=brushName(t.part)
  if(!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]{0,31}$/u.test(name))bad('Use a brush name of 1 to 32 letters, numbers, spaces, hyphens or underscores.')
  if(!t.tool||!t.color||t.color==='none'||t.width==null||t.opacity==null)bad('Saving a brush needs tool, color, width and opacity.')
  const {tool,color,width,opacity}=medium({tool:t.tool,color:t.color,width:t.width,opacity:t.opacity})
  const at=brushIndex(brushes,name),brush={name,tool,color,width,opacity}
  if(at>=0)return brushes.map((b,i)=>i===at?brush:b)
  if(brushes.length>=12)bad('Use an existing brush name to replace one of your 12 saved brushes.')
  return [...brushes,brush]
}
export function brushStroke(t,brushes){
  if(t.brush===undefined&&!t.group?.some(p=>p.brush!==undefined))return t
  const apply=row=>{
    const {brush,...stroke}=row
    if(brush===undefined)return stroke
    const preset=brushes[brushIndex(brushes,brushName(brush))]
    if(!preset)bad('No brush with that name in your sketchbook.')
    const {tool,color,width,opacity}=preset
    return {tool,color,width,opacity,...stroke}
  }
  const mark=apply(written(t))
  if(mark.group)mark.group=mark.group.map(apply)
  return mark
}
// A repeat includes the original. Subsequent copies receive the specified
// step around the same pivot. A group uses a single common bounding box.
export function compile(input,{by='Artist',side='',paper='whiteboard',place='board',board='wall'}={}){
  if(!Array.isArray(input)||input.length>24)bad('At most 24 strokes per turn.')
  one(paper,papers);one(place,places);one(side,['','left','right'])
  const out=[]
  let cost=0
  function prepare(t,shape){
    checkBounds(shape)
    const m={...medium(t),shape,by,side,paper,place,part:String(t.part||'').slice(0,40)}
    if(m.fill&&lineOnly(shape)){
      if(!t.color||!m.color)m.color=m.fill
      m.fill=null
    }
    const {paths}=pathsFor(m)
    return {strokes:m,cost:paths.reduce((n,p)=>n+p.length,0)}
  }
  for(const [index,t] of input.map(written).entries()){
    const group=t.group??[t]
    if(!Array.isArray(group)||!group.length||group.length>24)bad('A group needs 1–24 strokes.')
    const members=[],skipped=[],first=out.length
    function skip(i,e){
      if(!t.group)throw e
      skipped.push('entry '+(i+1)+': '+e.message.replace(' No marks made.',''))
    }
    for(const [i,p] of group.entries()){
      try{
        const style={...t,...p}
        medium(style)
        members.push({i,style,path:geometry(p.d,by)})
      }catch(e){skip(i,e)}
    }
    if(!members.length)bad(skipped.join(' / '))
    const pivot=middle(members.flatMap(q=>q.path))
    const count=num(t.repeat??1,1,24)
    if(!Number.isInteger(count))bad('Use a whole repeat count.')
    // Validate each member and its repeats before charging the shared turn budget.
    const valid=[]
    for(const {i,style,path} of members){
      try{
        const copies=[transform(path,t,pivot)]
        for(let k=1;k<count;k++)copies.push(transform(copies[k-1],t.step||{},t.pivot||pivot))
        valid.push(copies.map(shape=>prepare(style,shape)))
      }catch(e){skip(i,e)}
    }
    if(!valid.length)bad(skipped.join(' / '))
    if(out.length+count*valid.length>48)bad('At most 48 strokes including repeats.')
    for(let k=0;k<count;k++)for(const copies of valid){
      cost+=copies[k].cost
      if(cost>4500)bad('More than 4500 pen points. Split this turn.')
      out.push({op:'draw',target:'board',board,strokes:copies[k].strokes})
    }
    if(skipped.length)out[first].notice='Left out of group '+(t.part||'at stroke '+(index+1))+': '+skipped.join(' / ')
  }
  return out
}
