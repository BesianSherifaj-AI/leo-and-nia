import {drawPixels,viewport} from '../pixels.js'
export default {
  id:'games',title:'Games',icon:'◇',
  draw(g,{w,h},q,ui){
    const m=q.monitor
    if(!m?.graphic){
      ui.text('Screen programs',76,120,62)
      ui.list(q.files.filter(f=>f.graphic).map(f=>f.name+'    /    '+f.by),66,172,w-132,76)
      if(!q.files.some(f=>f.graphic))ui.text('No saved screen programs.',76,254,36,ui.colors.muted)
      return
    }
    drawPixels(g,m,w,h)
    if(m.error){ui.panel(20,h-97,w-40,77,'#40212a');ui.text(m.error,46,h-49,33,ui.colors.error,{max:w-96})}
    if(m.mouse){
      const {x,y,k}=viewport(m,w,h)
      return {x:x+k*m.mouse.x,y:y+k*m.mouse.y}
    }
  },
  host:{
    pointer(e,q,send){
      if(!q.monitor?.graphic){
        const f=q.files.filter(f=>f.graphic)[Math.floor((e.y-172)/76)]
        if(f&&e.type==='pointerdown')send('program','open','',f.name)
        return
      }
      const {x,y,k}=viewport(q.monitor,1920,938)
      send('program','input',{type:'pointer',x:(e.x-x)/k,y:(e.y-y)/k,down:!!e.buttons})
    },
    key(e,q,send){send('program','input',{type:'key',key:e.key,down:e.type==='keydown'})}
  }
}
