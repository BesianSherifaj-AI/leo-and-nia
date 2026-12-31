import {inkOpacity} from './strokes.js'
import {drawingError,validInk} from './recovery.js'
// How a line looks on paper. One file for the boards, the frames, the album and the
// picture that a resident gets to see, so everybody looks at the same drawing.
const seed=(a,b)=>{let q=(Math.round(a*4096)*73856093^Math.round(b*4096)*19349663)>>>0;return ()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296)}
const layerOf=l=>layers.includes(l[7]?.layer)?l[7].layer:'main'
const orderLayers=lines=>layers.flatMap(layer=>lines.filter(l=>layerOf(l)===layer))
// X and Y turn board places (0 to 1) into pixels, `k` is pixels per metre.
// `run` holds the joined segments of one stroke. They share a path, so faint ink keeps one tone at every joint.
export function ink(c,run,X,Y,k,paper='#ffffff',least=1){
  const [[a,b,,,color,width,style,m]]=run,line=run[0],w=Math.max(least,width*4*k)
  const opacity=inkOpacity(m?.opacity)*(layerOf(line)==='guide'?.23:1),alpha=value=>{c.globalAlpha=opacity*value}
  if(!opacity)return
  const draw=(col,wide)=>{c.strokeStyle=col;c.lineWidth=wide;c.lineJoin='round';c.beginPath();c.moveTo(X(a),Y(b));for(const l of run)c.lineTo(X(l[2]),Y(l[3]));c.stroke()}
  if(!style||style==='marker'||style==='eraser'){
    if(opacity===1)return draw(style==='eraser'?paper:color,w)
    c.save();alpha(1);draw(style==='eraser'?paper:color,w);c.restore();return
  }
  // Grain and dots belong to a segment. Each keeps the pattern that its own ends give.
  const each=dots=>{for(const l of run){const x0=X(l[0]),y0=Y(l[1]),x1=X(l[2]),y1=Y(l[3]);dots(x0,y0,x1,y1,Math.hypot(x1-x0,y1-y0),seed(l[0]+l[2]*3,l[1]+l[3]*7))}}
  c.save()
  if(style==='neon'){
    alpha(.16);draw(color,w*3.1);alpha(.3);draw(color,w*2);alpha(1);draw(color,w);alpha(.75);draw('#ffffff',w*.36)
  }else if(style==='chalk'){
    alpha(.5);draw(color,w*.82)
    each((x0,y0,x1,y1,long,r)=>{
      alpha(.62);c.fillStyle=color
      for(let i=0,n=Math.min(260,4+long*w*.05);i<n;i++){const t=r(),o=(r()-.5)*w*1.18,q=.5+r()*Math.max(1,w*.09);c.fillRect(x0+(x1-x0)*t-(y1-y0)/(long||1)*o,y0+(y1-y0)*t+(x1-x0)/(long||1)*o,q,q)}
      c.fillStyle=paper;alpha(.42)
      for(let i=0,n=Math.min(160,2+long*w*.022);i<n;i++){const t=r(),o=(r()-.5)*w*.9,q=.6+r()*Math.max(1,w*.07);c.fillRect(x0+(x1-x0)*t-(y1-y0)/(long||1)*o,y0+(y1-y0)*t+(x1-x0)/(long||1)*o,q,q)}
    })
  }else{
    // Spray: a soft cloud of dots, denser in the middle.
    c.fillStyle=color;alpha(.13);c.lineCap='round';draw(color,w*1.25);alpha(.55)
    each((x0,y0,x1,y1,long,r)=>{for(let i=0,n=Math.min(420,10+(long+w)*w*.06);i<n;i++){const t=r(),g=r()*6.2832,d=Math.pow(r(),.75)*w*1.15,q=.5+r()*Math.max(.8,w*.05);c.beginPath();c.arc(x0+(x1-x0)*t+Math.cos(g)*d,y0+(y1-y0)*t+Math.sin(g)*d,q,0,6.2832);c.fill()}})
  }
  c.restore()
}
const joined=(p,l)=>p[2]===l[0]&&p[3]===l[1]&&p[4]===l[4]&&p[5]===l[5]&&(p[6]||'marker')===(l[6]||'marker')&&
  inkOpacity(p[7]?.opacity)===inkOpacity(l[7]?.opacity)&&layerOf(p)===layerOf(l)
const runEnd=(lines,i,stop=lines.length)=>{while(++i<stop&&!modern(lines[i])&&joined(lines[i-1],lines[i]));return i}
// Paint laid twice shows on these. Plain opaque marker can go on where the last picture ended.
const soft=l=>!!l&&!modern(l)&&(inkOpacity(l[7]?.opacity)<1||layerOf(l)==='guide'||!!l[6]&&!['marker','eraser'].includes(l[6]))
// The whole board, 4 by 2 metres.
function oldBoard(canvas,lines,from=0){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height
  if(!from){c.fillStyle='#fff';c.fillRect(0,0,w,h)}
  c.lineCap='round'
  for(let i=from,j;i<lines.length;i=j)ink(c,lines.slice(i,j=runEnd(lines,i)),x=>x*w,y=>y*h,w/4)
}
// A framed piece: only the used part of the board, in the middle of the sheet.
function oldPiece(canvas,lines,paper='#fffdf6'){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height
  c.fillStyle=paper;c.fillRect(0,0,w,h);c.lineCap='round'
  let x0=1,x1=0,y0=1,y1=0
  for(const l of lines){if(l[6]==='eraser'||l[7]?.opacity===0)continue;x0=Math.min(x0,l[0],l[2]);x1=Math.max(x1,l[0],l[2]);y0=Math.min(y0,l[1],l[3]);y1=Math.max(y1,l[1],l[3])}
  if(x1<x0||y1<y0)return
  if(x1===x0){x0-=.01;x1+=.01}
  if(y1===y0){y0-=.02;y1+=.02}
  const k=Math.min(w*.86/((x1-x0)*4),h*.84/((y1-y0)*2)),X=x=>w/2+(x-(x0+x1)/2)*4*k,Y=y=>h/2+(y-(y0+y1)/2)*2*k
  const rows=orderLayers(lines)
  for(let i=0,j;i<rows.length;i=j)ink(c,rows.slice(i,j=runEnd(rows,i)),X,Y,k,paper,1.4)
}

import {lay,ground} from './media.js'
import {frameFor} from './board.js'
import {layers} from './strokes.js'

const pictures=new WeakMap()
const modern=l=>!!l?.[7]?.shape
function readable(lines){
  if(!Array.isArray(lines))throw Error('Missing strokes')
  if(lines.every(validInk))return lines
  return lines.filter((l,i)=>{
    if(validInk(l))return true
    drawingError('Stroke '+(l?.[7]?.id??i),Error('invalid stroke'))
    return false
  })
}
function viewBox(mode,side,zoom){
  if(mode==='board')return [-2,0,4,2]
  if(side&&!zoom)return [-1.88,.61,3.76,1.22]
  const f=frameFor(side),[x,y,w,h]=zoom||[0,0,150,100],k=f.w/150
  return [f.x+(x-75)*k,2.65-f.y+(y-50)*k,w*k,h*k]
}
function matrix(c,f,k,X,Y){
  const q=k*f.w/150
  c.setTransform(q,0,0,q,X(f.x-f.w/2),Y(2.65-f.y-f.w/3))
}
// Cache the stable prefix beneath the working stroke. Compare immutable
// records, including replacements of an earlier layer or a partner's mark.
export function paintPage(canvas,lines,{mode='piece',side='',zoom,paper='#fffdf6'}={}){
  const w=canvas.width,h=canvas.height
  const [left,top,wide,tall]=viewBox(mode,side,zoom)
  const k=Math.min(w/wide,h/tall),X=x=>w/2+(x-left-wide/2)*k,Y=y=>h/2+(y-top-tall/2)*k
  const stock=new Map()
  const buckets=layers.map(()=>[])
  for(const l of readable(lines)){
    const m=l[7]
    if(m?.shape)stock.set(m.side,mode==='board'&&m.place==='floor'?'clear':m.paper)
    buckets[layers.indexOf(layerOf(l))].push(l)
  }
  const sorted=buckets.flat(),first=sorted.findIndex(l=>l[7]?.trace)
  let stable=first<0?sorted.length:first
  // A faint stroke can still grow. Its whole run stays out of the stable picture until another mark follows.
  if(stable&&soft(sorted[stable-1])){stable--;while(stable&&!modern(sorted[stable-1])&&joined(sorted[stable-1],sorted[stable]))stable--}
  const key=JSON.stringify([w,h,left,top,wide,tall,paper,...stock])
  let cache=pictures.get(canvas)
  if(!cache||cache.key!==key||cache.rows.length>stable||cache.rows.some((l,i)=>l!==sorted[i])){
    const bitmap=cache?.bitmap||(typeof OffscreenCanvas==='function'?new OffscreenCanvas(w,h):document.createElement('canvas'))
    bitmap.width=w;bitmap.height=h
    const c=bitmap.getContext('2d',{willReadFrequently:true})
    c.fillStyle=paper;c.fillRect(0,0,w,h)
    for(const [part,kind] of stock){matrix(c,frameFor(part),k,X,Y);if(kind==='clear')c.clearRect(0,0,150,100);else ground(c,kind)}
    c.resetTransform()
    cache={bitmap,rows:[],key,wet:[]};pictures.set(canvas,cache)
  }
  const draw=(g,i,stop,wet)=>{
    for(let j;i<stop;i=j){
      const l=sorted[i]
      j=modern(l)?i+1:runEnd(sorted,i,stop)
      if(modern(l)){
        matrix(g,frameFor(l[7].side),k,X,Y)
        try{lay(g,l[7],wet)}catch(e){drawingError('Stroke '+(l[7].id??i),e)}
      }else{
        g.resetTransform();g.lineCap='round'
        ink(g,sorted.slice(i,j),u=>X(4*u-2),v=>Y(v*2),k,'#ffffff',1)
      }
    }
    g.resetTransform()
  }
  if(cache.rows.length<stable){
    draw(cache.bitmap.getContext('2d'),cache.rows.length,stable,cache.wet)
    cache.rows=sorted.slice(0,stable)
  }
  const c=canvas.getContext('2d')
  c.save();c.resetTransform();c.clearRect(0,0,w,h);c.drawImage(cache.bitmap,0,0)
  if(stable<sorted.length)draw(c,stable,sorted.length,cache.wet.slice())
  c.restore()
}
export function paintBoard(canvas,lines,from=0){
  if(lines.some(modern))return paintPage(canvas,lines,{mode:'board',paper:'#fff'})
  const good=readable(lines)
  if(good!==lines){lines=good;from=0}
  if(pictures.delete(canvas))from=0
  if(lines.some(l=>layerOf(l)!=='main')){lines=orderLayers(lines);from=0}
  // A faint stroke that grows is laid again as a whole.
  if(from&&lines[from]&&soft(lines[from-1])&&joined(lines[from-1],lines[from]))from=0
  oldBoard(canvas,lines,from)
}
export function paintPiece(canvas,lines,paper='#fffdf6'){
  if(!lines.some(modern)){pictures.delete(canvas);return oldPiece(canvas,readable(lines),paper)}
  const paired=lines.some(l=>l?.[7]?.side)
  paintPage(canvas,lines,{mode:'piece',paper,side:paired?'both':''})
}
export function patternCanvas(lines,width=1024){
  const c=document.createElement('canvas')
  c.width=Math.max(64,Math.min(4096,width));c.height=Math.round(c.width*2/3)
  paintPiece(c,lines)
  return c
}
export function savePNG(lines,title='Drawing'){
  const canvas=patternCanvas(lines,4096)
  canvas.toBlob(blob=>{
    if(!blob)return
    const a=document.createElement('a'),url=URL.createObjectURL(blob)
    a.href=url;a.download=title.replace(/[^\p{L}\p{N} -]/gu,'')+'.png';a.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  },'image/png')
}

let showcase
export function showOnStream(piece){
  if(!piece){if(showcase)showcase.hidden=true;return}
  if(!showcase){
    showcase=document.createElement('canvas')
    showcase.width=1800;showcase.height=1200
    Object.assign(showcase.style,{position:'fixed',inset:'0',width:'min(96vw,139vh)',height:'auto',margin:'auto',aspectRatio:'3/2',boxShadow:'0 0 0 100vw #121617f5',pointerEvents:'none',zIndex:20})
    document.body.append(showcase)
  }
  showcase.hidden=false
  if(showcase.dataset.id!==String(piece.id)){
    try{paintPiece(showcase,piece.lines)}catch(e){showcase.hidden=true;drawingError('Featured '+piece.id+' '+piece.title,e);return}
    showcase.dataset.id=String(piece.id)
  }
}
