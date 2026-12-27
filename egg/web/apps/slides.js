import {wrap} from './text.js'
export function drawSlide(g,q,w,h){
  g.save();g.scale(w/1600,h/800)
  g.fillStyle='#f4efdd';g.fillRect(0,0,1600,800)
  g.fillStyle='#1c463a';g.fillRect(0,0,44,800)
  g.fillStyle='#c48c3d';g.fillRect(108,86,101,12)
  const [title,...lines]=wrap(q.text||'Untitled slide',49)
  g.fillStyle='#16483b';g.font='650 74px Segoe UI, sans-serif';g.fillText(title.replace(/^# /,''),108,211,1386)
  g.fillStyle='#2a403e';g.font='600 46px Segoe UI, sans-serif'
  lines.slice(0,7).forEach((l,i)=>g.fillText(l,110,319+i*59,1365))
  g.fillStyle='#56756a';g.font='34px Segoe UI, sans-serif';g.fillText((q.page+1)+'   /   '+q.total,1320,742)
  g.restore()
}
// A separate material keeps the board's ink intact, even during asynchronous painting.
export function projector({texture,keep},sheet){
  let previous,screen,map,key
  return slide=>{
    if(!slide){if(previous)sheet.material=previous;previous=null;return false}
    previous??=sheet.material
    if(!map){
      map=texture(1600,800,()=>{})
      screen=keep(previous.clone());screen.map=map;screen.emissiveMap=map
    }
    const next=[slide.page,slide.total,slide.text].join('/')
    if(key!==next){drawSlide(map.image.getContext('2d'),slide,1600,800);map.needsUpdate=true;key=next}
    sheet.material=screen;return true
  }
}
export default {id:'slides',title:'Slides',icon:'▻',draw(g,a,q,ui){
  const {text,panel,colors:c}=ui
  text('Slides',51,109,56,c.ink,{weight:600})
  ui.list(q.pages.slice(0,11),27,160,384,60,q.page)
  ui.view3d(448,56,1416,708,ctx=>drawSlide(ctx,{text:q.text.split('\n---\n')[q.page],page:q.page,total:q.pages.length},1416,708))
  const controls=['Back','Next',q.live?'Stop':'Present']
  controls.forEach((t,i)=>{const x=1045+i*275;panel(x,814,254,78,i===2?c.accent:c.panel);text(t,x+127,866,34,i===2?c.bg:c.ink,{align:'center'})})
},host:{pointer(e,q,send){
  if(e.type!=='pointerdown')return
  const i=Math.floor((e.y-160)/60),op=e.x<410&&q.pages[i]?'show '+(i+1):e.y>=814&&e.y<892?['back','next',q.live?'stop':'present'][Math.floor((e.x-1045)/275)]:null
  if(op)send('program','app',op,'slides')
}}}
