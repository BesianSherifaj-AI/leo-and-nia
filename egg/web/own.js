// The residents' own work. A mind decides where the hand goes next, one look at a
// time. This file turns that decision into movement and into plain words they can
// remember. It never improves, completes or replaces what they decided.
import {plot} from './places.js'
import {palette} from './build.js'
import {ink} from './ink.js'
import {drawWork} from './workview.js'

// The worker asks for this crop only when the resident can see the computer.
let crop
export function workImage(view){
  if(!view||view.vision===false||typeof document==='undefined')return ''
  if(!crop){
    crop=document.createElement('canvas')
    crop.width=960;crop.height=600
  }
  drawWork(crop.getContext('2d'),view,crop.width,crop.height)
  return crop.toDataURL('image/jpeg',.92)
}

export const limits={draw:16,build:14,music:7,dance:4,hoops:10,garden:5,talk:16,task:20,football:44,invent:3,computer:24,stargaze:7,cook:2}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
// They draw on the middle of the board, 1.86 by 1.24 m, where an arm reaches everywhere.
const wide=1.86,tall=1.24,left=.5-wide/8,top=.3
export const brushWidth=size=>.002+.0026*clamp(size,1,20)
// Two people at one board get one half each.
const frame=side=>side==='left'?{wide:1.66,left:.045}:side==='right'?{wide:1.66,left:.54}:{wide,left}

function smooth(p){
  if(p.length<3)return p
  const q=[p[0],...p,p.at(-1)],out=[]
  for(let i=1;i<q.length-2;i++)for(let k=0;k<8;k++){
    const [a,b,c,d]=q.slice(i-1,i+3),t=k/8
    out.push([0,1].map(j=>.5*(2*b[j]+(c[j]-a[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(3*b[j]-a[j]-3*c[j]+d[j])*t**3)))
  }
  return [...out,p.at(-1)]
}
// One decided stroke becomes one or more movements of the pen.
export function strokeOps({color,brush,hand,points,tool},side){
  const {wide,left}=frame(side),width=brushWidth(brush),line=width*4,p=points.map(([x,y])=>[clamp(x,0,100)/100*wide,clamp(y,0,100)/100*tall])
  let x0=Math.min(...p.map(t=>t[0])),x1=Math.max(...p.map(t=>t[0])),y0=Math.min(...p.map(t=>t[1])),y1=Math.max(...p.map(t=>t[1]))
  const dot=([x,y])=>[[x,y],[Math.min(wide,x+.004),y]],round=/round/.test(hand)
  let paths
  if(hand==='dots'||x1-x0<.03&&y1-y0<.03)paths=(hand==='dots'?p:p.slice(0,1)).map(dot)
  else if(hand==='line')paths=[p]
  else if(hand==='curve')paths=[smooth(p)]
  else{
    // A round shape given only by its two ends is a circle.
    if(round&&y1-y0<.03){const r=(x1-x0)/2;y0=Math.max(0,y0-r);y1=Math.min(tall,y1+r)}
    if(round&&x1-x0<.03){const r=(y1-y0)/2;x0=Math.max(0,x0-r);x1=Math.min(wide,x1+r)}
    const cx=(x0+x1)/2,cy=(y0+y1)/2,rx=(x1-x0)/2,ry=(y1-y0)/2
    if(hand==='round')paths=[Array.from({length:49},(_,i)=>[cx+rx*Math.sin(i*Math.PI/24),cy-ry*Math.cos(i*Math.PI/24)])]
    else if(hand==='box')paths=[[[x0,y0],[x1,y0],[x1,y1],[x0,y1],[x0,y0]]]
    else{
      // Colouring in is one long zigzag, as wide as the brush.
      const step=Math.max(line*.85,(y1-y0)/18),zigzag=[];let side=1
      for(let y=y0+line/2;y<=Math.max(y0+line/2,y1-line/2);y+=step){
        const reach=Math.max(0,(round?rx*Math.sqrt(Math.max(0,1-((y-cy)/Math.max(.01,ry))**2)):rx)-line/2)
        zigzag.push([cx-side*reach,y],[cx+side*reach,y]);side=-side
      }
      paths=[zigzag]
    }
  }
  const style=['chalk','spray','neon','eraser'].includes(tool)?tool:undefined
  return paths.map(path=>({op:'draw',target:'board',color:style==='eraser'?'#ffffff':color,width,...(style?{style}:{}),points:path.map(([x,y])=>[+(left+clamp(x,0,wide)/4).toFixed(4),+(top+clamp(y,0,tall)/2).toFixed(4)])}))
}
export const strokeText=t=>'- '+(t.part||'stroke')+': '+(t.name||t.color)+(t.tool&&t.tool!=='marker'?' '+t.tool:'')+', brush '+t.brush+', '+t.hand+' '+JSON.stringify(t.points)

// What the resident sees when looking at the drawing: the measured ink and nothing else.
export function picture(canvas,lines,side){
  // With a partner they see the whole board, otherwise the part they draw on.
  const c=canvas.getContext('2d'),w=canvas.width=side?900:600,h=canvas.height=side?330:400,wide_=side?3.64:wide,left_=side?.045:left
  c.fillStyle='#fff';c.fillRect(0,0,w,h);c.lineCap='round'
  if(side){c.strokeStyle='#dddddd';c.lineWidth=1;c.beginPath();c.moveTo(w/2,0);c.lineTo(w/2,h);c.stroke()}
  const X=u=>(u-left_)*4/wide_*w,Y=v=>(v-top)*2/tall*h
  for(const l of lines)ink(c,l,X,Y,w/wide_,'#ffffff',1.5)
  return canvas.toDataURL('image/jpeg',.88)
}

// Blocks obey two rules: one block per place, and nothing floats.
export function place(cells,blocks,limit=430){
  const taken=new Set(cells.map(c=>c.slice(0,3).join())),added=[],log=[],n=plot.cells
  for(const b of blocks){
    const lo=[0,1,2].map(i=>clamp(Math.min(b.from[i],b.to[i]),0,n-1)),hi=[0,1,2].map(i=>clamp(Math.max(b.from[i],b.to[i]),0,n-1)),fresh=[]
    for(let y=lo[1];y<=hi[1];y++)for(let z=hi[2];z>=lo[2];z--)for(let i=lo[0];i<=hi[0];i++){
      const x=(y+z)%2?hi[0]+lo[0]-i:i
      if(!taken.has([x,y,z].join()))fresh.push([x,y,z,palette[b.color]||palette.cream])
    }
    const held=fresh.some(([x,y,z])=>y===0||[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].some(([i,j,k])=>taken.has([x+i,y+j,z+k].join())))
    const result=!fresh.length?'not placed, there are blocks already':!held?'not placed, it would float in the air':cells.length+added.length+fresh.length>limit?'not placed, the box of blocks is empty':fresh.length+(fresh.length===1?' block':' blocks')
    if(/^\d/.test(result))for(const c of fresh){taken.add(c.slice(0,3).join());added.push(c)}
    log.push('- '+(b.part||'part')+': '+b.color+', from '+JSON.stringify(b.from)+' to '+JSON.stringify(b.to)+'. '+result)
  }
  return {added,log}
}
const nameOf=Object.fromEntries(Object.entries(palette).map(([k,v])=>[v,k]))
const letters=Object.fromEntries(Object.keys(palette).map((k,i)=>[k,'WCROYGMTBNUPKDSAXLIH'[i]]))
// The building as it stands, seen from two sides.
export function views(cells){
  if(!cells.length)return ''
  const at=new Map(cells.map(c=>[c.slice(0,3).join(),letters[nameOf[c[3]]]||'?'])),n=[...Array(plot.cells).keys()],high=Math.max(...cells.map(c=>c[1]))
  const side=find=>n.slice(0,high+1).reverse().map(y=>'y'+y+' '+n.map(i=>find(i,y)||'.').join('')).join('\n')
  const front=side((x,y)=>n.map(z=>at.get([x,y,z].join())).find(Boolean)),right=side((z,y)=>[...n].reverse().map(x=>at.get([x,y,z].join())).find(Boolean))
  return 'From the front, x 0 to 9:\n'+front+'\nFrom the right side, z 0 to 9:\n'+right+'\n'+[...new Set(cells.map(c=>nameOf[c[3]]).filter(Boolean))].map(k=>letters[k]+' '+k).join(', ')
}

const semitone={C:0,D:2,E:4,F:5,G:7,A:9,B:11}
export function key(text){
  const m=/^([A-Ga-g])([#b♭♯]?)(-?\d)$/.exec(String(text).trim())
  return m?semitone[m[1].toUpperCase()]+(m[2]==='#'||m[2]==='♯'?1:m[2]?-1:0)+12*(Number(m[3])+1):null
}
// "E4 1" is a note, "C4+E4 2" is two keys at once, "rest 1" is silence.
export function phrase({bpm,notes}){
  const beat=60/clamp(Number(bpm)||90,50,170),out=[];let at=0
  for(const item of notes.slice(0,24)){
    const [names,length]=String(item).trim().split(/[\s:]+/),beats=clamp(Number(length)||1,.25,4)
    const keys=[...new Set(names.split('+').map(key).filter(k=>k!==null&&k>=33&&k<=96))].slice(0,5)
    if(!keys.length&&!/^(?:r|rest|-)$/i.test(names))continue
    for(const k of keys)out.push([+(at*beat).toFixed(3),k,+Math.max(.08,beats*beat*.94).toFixed(3),.74])
    at+=beats
    if(at*beat>24)break
  }
  if(!out.length)throw Error('There were no playable notes.')
  return out
}
