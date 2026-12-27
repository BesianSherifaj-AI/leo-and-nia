import {picture} from './pictures.js'
export default {id:'camera',title:'Camera',icon:'◉',draw(g,a,q,ui){
  ui.text('Camera roll',58,100,59)
  if(!q.photos.length)ui.text('No camera pictures yet.',58,200,36,ui.colors.muted)
  q.photos.slice(-6).reverse().forEach((p,i)=>{
    const x=60+i%3*608,y=147+Math.floor(i/3)*384
    ui.panel(x,y,580,321)
    picture(g,p,x,y,580,321,ui,q.invalidate)
    ui.text((p.live?'Live   ·   ':'')+(p.title||p.by||''),x,y+360,28,p.live?ui.colors.accent:ui.colors.ink,{max:557})
  })
},host:{pointer(e,q,send){
  const p=q.photos.slice(-6).reverse()[Math.floor((e.x-60)/608)+3*Math.floor((e.y-147)/384)]
  if(e.type==='pointerdown'&&p)send('program','app','show '+p.title,'pictures')
}}}
