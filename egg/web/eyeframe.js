import {moment,clockStamp} from './clock.js'
import {compass} from './sky.js'
import {sightLine,heard} from './senses.js'
import {zone} from './nav.js'

const sizes={small:[512,360],normal:[640,448],large:[896,640]}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const two=n=>String(n).padStart(2,'0')
const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
const compassTicks=['N','NE','E','SE','S','SW','W','NW']
const colors={bg:'#07131b',panel:'#101f29',line:'#78909c',text:'#f4fbff',quiet:'#c1d4dd',accent:'#49e6bb',track:'#304550'}

export function eyeSize(value){return Object.hasOwn(sizes,value)?value:'normal'}
export function eyeDimensions(value='normal'){return sizes[eyeSize(value)].slice()}
export function eyeLayout(value='normal',sheet){
  const [baseW,baseH]=eyeDimensions(value),font=Math.max(13,Math.min(17,Math.round(baseW/50)+3))
  const side=Math.max(108,Math.round(baseW*.22)),top=font*3+20,foot=Math.round(font*4.8)+8 // Pixel rows are whole. A fraction breaks every readback.
  const width=Math.max(baseW,(sheet?.width||0)+side+18),height=Math.max(baseH,(sheet?.height||0)+top+foot+6)
  const sideX=width-side-6,view={x:6,y:top,w:sideX-12,h:height-top-foot-6}
  return {width,height,font,side:{x:sideX,y:top,w:side,h:view.h},view,footerY:view.y+view.h+6}
}
export function zoomValue(current=1,change=1){
  const old=Number.isFinite(current)?clamp(current,.7,8):1
  if(change==='in')return clamp(old*1.25,.7,8)
  if(change==='out')return clamp(old/1.25,.7,8)
  const value=Number(change)
  return Number.isFinite(value)?clamp(value,.7,8):old
}
export const zoomFov=(fov,zoom)=>fov/zoomValue(1,zoom)

function clean(value,limit=48){
  const text=String(value??'').replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim()
  const parts=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text),q=>q.segment):Array.from(text)
  return parts.length<=limit?text:parts.slice(0,Math.max(1,limit-1)).join('')+'…'
}
function fit(ctx,value,width){
  const text=String(value??'')
  if(ctx.measureText(text).width<=width)return text
  const parts=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text),q=>q.segment):Array.from(text)
  while(parts.length&&ctx.measureText(parts.join('')+'…').width>width)parts.pop()
  return parts.join('')+'…'
}
function rtl(text){
  const first=Array.from(text).find(char=>/\p{Letter}/u.test(char))||''
  return /[\u0590-\u08ff]/u.test(first)
}
function speechText(what){
  const match=String(what||'').match(/^(.+?) said:\s*[“"]?([\s\S]*?)[”"]?$/)
  return match?match[1]+': '+match[2]:String(what||'')
}
function signed(value){return (value>0?'+':'')+Math.round(value)+'°'}
const timeOf=d=>two(d.getHours())+':'+two(d.getMinutes())+':'+two(d.getSeconds())
function placeText(s,n){return s.practiceRoom?'practice room':zone(s.people?.[n]||{})==='in'?'inside Egg':'outside Egg'}
function energy(m,key){const v=m?.mood?.[key];return Number.isFinite(v)?clamp(v,0,100):null}
function held(s,id){
  if(!id)return 'empty'
  const text=String(id),thing=s.things?.find(row=>row.id===text||'thing:'+row.id===text)
  return clean(thing?.name||text,32)
}

export function eyeInfo(s,n){
  const p=s.people?.[n]||{},m=s.minds?.[n]||{},line=sightLine(s,n),momentNow=moment(s)
  const sun=s.sky?.sun?.alt
  const zoom=Number.isFinite(m.fixation?.zoom)?zoomValue(1,m.fixation.zoom):1
  const heardRows=heard(s,n).slice(-3).map(row=>({
    at:clockStamp(s,0,Number.isFinite(row.at)?row.at-s.time:0),
    text:clean(speechText(row.what),34)
  }))
  return {
    name:String(n),date:days[momentNow.getDay()]+' '+momentNow.getDate()+' '+months[momentNow.getMonth()],
    time:timeOf(momentNow),heading:Number.isFinite(line.yaw)?((line.yaw*180/Math.PI+360)%360):0,
    pitch:Number.isFinite(line.pitch)?line.pitch*180/Math.PI:0,zoom,place:placeText(s,n),
    light:Number.isFinite(sun)?'sun '+signed(sun):s.sky?.lights?'light '+String(s.sky.lights):'light unavailable',
    energy:energy(m,'energy'),focus:energy(m,'focus'),right:held(s,p.held),left:held(s,p.heldLeft),heard:heardRows
  }
}

export function eyeText(s,n){
  const i=eyeInfo(s,n),direction=i.pitch>=0?Math.round(i.pitch)+'° up':Math.round(-i.pitch)+'° down'
  const ticks=compass(i.heading).toUpperCase()+' '+Math.round(i.heading)+'°'
  const heardLine=i.heard.map(row=>row.at+' '+row.text).join('; ')||'none'
  const value=v=>v==null?'—':Math.round(v)
  return clean(`${i.date} ${i.time} ${clean(i.name,16)} · heading ${ticks} · ${direction} · ${i.zoom.toFixed(1)}x · ${i.place} · ${i.light} · energy ${value(i.energy)} focus ${value(i.focus)} · R ${clean(i.right,12)} L ${clean(i.left,12)} · heard ${heardLine}`,280)
}

function drawText(ctx,text,x,y,width,font,align='left'){
  ctx.font='600 '+font+'px sans-serif';ctx.textBaseline='middle';ctx.textAlign=align
  const clipped=fit(ctx,text,width),direction=rtl(clipped)?'rtl':'ltr'
  ctx.direction=direction
  const anchor=align==='right'?x+width:x
  ctx.fillStyle=colors.text;ctx.fillText(clipped,anchor,y)
  const measured=Math.min(width,ctx.measureText(clipped).width),left=align==='right'?anchor-measured:anchor
  return {text:clipped,x:left,y:y-font*.55,w:measured,h:font*1.1,direction}
}

export function paintEyeFrame(ctx,picture,info,size='normal',sheet=false){
  const l=eyeLayout(size,sheet?picture:null),f=l.font,rects=[]
  ctx.fillStyle=colors.bg;ctx.fillRect(0,0,l.width,l.height)
  ctx.fillStyle=colors.panel;ctx.fillRect(0,0,l.width,l.view.y-3)
  ctx.fillRect(l.side.x,l.side.y,l.side.w,l.side.h)
  ctx.fillRect(0,l.footerY,l.side.x,l.height-l.footerY)
  const sourceW=picture.width||picture.naturalWidth||l.view.w,sourceH=picture.height||picture.naturalHeight||l.view.h
  const scale=Math.min(l.view.w/sourceW,l.view.h/sourceH),drawW=sourceW*scale,drawH=sourceH*scale
  ctx.drawImage(picture,l.view.x+(l.view.w-drawW)/2,l.view.y+(l.view.h-drawH)/2,drawW,drawH)
  ctx.strokeStyle=colors.line;ctx.lineWidth=1
  ctx.strokeRect(l.view.x-.5,l.view.y-.5,l.view.w+1,l.view.h+1)
  const heading=((Number(info.heading)||0)%360+360)%360,idx=Math.round(heading/45)%8
  const tickLine=Array.from({length:8},(_,i)=>compassTicks[(idx+i+6)%8]).join('  ')
  const pitch=Number(info.pitch)||0,tilt=pitch>=0?Math.round(pitch)+'° up':Math.round(-pitch)+'° down'
  const top=[`${info.date||''} ${info.time||''} · ${clean(info.name,24)}`,
    `${tickLine} · ${String(compass(heading)).toUpperCase()} ${Math.round(heading)}° · ${tilt}`,
    `${clean(info.place||'Egg',22)} · ${clean(info.light||'light unavailable',24)} · ${zoomValue(1,info.zoom).toFixed(1)}x`]
  const headerWidth=l.width-14
  for(let i=0;i<top.length;i++)rects.push(drawText(ctx,top[i],7,14+i*(f+4),headerWidth,f))

  const sx=l.side.x+8,sw=l.side.w-16
  const bar=(label,value,y)=>{
    const shown=value==null?'—':Math.round(value)+'%'
    rects.push(drawText(ctx,label+' '+shown,sx,y,sw,f))
    const by=y+f*.72,bh=Math.max(5,f*.48),amount=value==null?0:clamp(value,0,100)
    ctx.fillStyle=colors.track;ctx.fillRect(sx,by,sw,bh)
    if(amount){ctx.fillStyle=colors.accent;ctx.fillRect(sx,by,sw*amount/100,bh)}
  }
  bar('Energy',info.energy,l.view.y+f)
  bar('Focus',info.focus,l.view.y+f*3.15)
  rects.push(drawText(ctx,'Hands',sx,l.view.y+f*5.25,sw,f))
  rects.push(drawText(ctx,'R · '+clean(info.right||'empty',20),sx,l.view.y+f*6.6,sw,f))
  rects.push(drawText(ctx,'L · '+clean(info.left||'empty',20),sx,l.view.y+f*8.05,sw,f))

  const footer=l.footerY
  rects.push(drawText(ctx,'Heard · last three',7,footer+f*.85,headerWidth,f))
  const rows=Array.isArray(info.heard)?info.heard.slice(-3):[]
  for(let i=0;i<rows.length;i++)rects.push(drawText(ctx,rows[i].at+' '+rows[i].text,7,footer+f*(2.15+i*1.25),headerWidth,f))
  return {layout:l,rects}
}

// The page may fetch only from its own server, so a picture that is already here as a
// data address is unpacked on the spot. Fetching it was refused, and they saw nothing.
export async function pictureBlob(image){
  const m=/^data:([^;,]*)(;base64)?,/.exec(image)
  if(!m)return (await fetch(image)).blob()
  const body=image.slice(m[0].length),text=m[2]?atob(body):decodeURIComponent(body)
  const bytes=new Uint8Array(text.length)
  for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i)
  return new Blob([bytes],{type:m[1]||'application/octet-stream'})
}

export async function frameImage(image,info,size='normal'){
  const canvas=document.createElement('canvas'),sheet=typeof image!=='string'
  const {width,height}=eyeLayout(size,sheet?image:null)
  canvas.width=width;canvas.height=height
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  if(sheet)paintEyeFrame(ctx,image,info,size,true)
  else{
    const bitmap=await createImageBitmap(await pictureBlob(image))
    try{paintEyeFrame(ctx,bitmap,info,size)}finally{bitmap.close()}
  }
  return canvas.toDataURL('image/jpeg',.88)
}
