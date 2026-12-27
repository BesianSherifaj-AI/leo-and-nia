import {paintPiece} from '../ink.js'
const photos=new Map(),drawings=new WeakMap()
export function picture(g,item,x,y,w,h,ui,invalidate){
  let img
  if(item?.lines&&Array.isArray(item.lines)){
    img=drawings.get(item.lines)
    if(!img){
      img=document.createElement('canvas');img.width=1200;img.height=800
      paintPiece(img,item.lines);drawings.set(item.lines,img)
    }
  }else{
    const url=item?.src||item?.url
    if(typeof url!=='string'||! /^(data:image\/(webp|jpeg|png);base64,|\/[^/\\])/.test(url))return false
    if(!photos.has(url)){
      if(photos.size>=10)photos.delete(photos.keys().next().value)
      const image=new Image(),pending=new Set()
      image.onload=image.onerror=()=>{for(const fn of pending)fn();pending.clear()}
      image.src=url;photos.set(url,{image,pending})
    }
    const entry=photos.get(url)
    img=entry.image
    if(!img.complete&&invalidate)entry.pending.add(invalidate)
    if(!img.naturalWidth)return false
  }
  const scale=Math.min(w/img.width,h/img.height)
  g.drawImage(img,x+(w-img.width*scale)/2,y+(h-img.height*scale)/2,img.width*scale,img.height*scale)
  return true
}
export default {id:'pictures',title:'Pictures',icon:'▧',draw(g,a,q,ui){
  const {text,panel,colors:c}=ui,images=q.images||[],idx=Math.max(0,images.findIndex(i=>(i.title||i.name)===q.show)),item=images[idx]
  panel(0,0,464,938,c.panel,0)
  text('Pictures',50,105,54,c.ink,{weight:600})
  ui.list(images.slice(0,11).map(it=>it.title||it.name||it.by),26,157,413,62,idx)
  if(!item){text('No public pictures yet.',600,231,42,c.muted);return}
  if(!picture(g,item,512,47,1357,773,ui,q.invalidate))text('Picture unavailable',615,284,35,c.muted)
  text(item.title||item.name,539,881,36,c.ink,{max:930})
  text(item.by||'',1837,881,31,c.accent,{align:'right'})
},host:{pointer(e,q,send){
  const it=q.images[Math.floor((e.y-157)/62)]
  if(e.type==='pointerdown'&&e.x<463&&it)send('program','app','show '+(it.title||it.name),'pictures')
}}}
