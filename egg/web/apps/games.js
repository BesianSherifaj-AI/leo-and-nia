import {drawPixels,viewport} from '../pixels.js'
export default {
  id:'games',title:'Games',icon:'◇',
  draw(g,{w,h},q,ui){
    const m=q.monitor
    if(!m?.graphic){
      if(q.league){
        const x=w*.59
        ui.panel(x,82,w-x-42,h-118,'#112630')
        ui.text(q.league.game.toUpperCase()+'   /   '+(q.league.closed?'FINAL':'LEAGUE'),x+34,147,42,'#f0cd99')
        ui.text('PLAYER                         P     +/-    PTS',x+34,210,30,ui.colors.muted)
        q.league.rows.slice(0,12).forEach((r,i)=>{
          const y=274+i*51
          ui.text(r.name+(r.out?' (out)':''),x+34,y,33,'#c3ebe8',{max:300})
          ;[r.played,r.diff,r.points].forEach((v,j)=>ui.text(String(v),x+372+j*91,y,32,'#f6eee2'))
        })
      }
      ui.text('Screen programs',76,120,62)
      ui.list(q.files.filter(f=>f.graphic).map(f=>f.name+'    /    '+f.by),66,172,q.league?w*.59-85:w-132,76)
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
        if(f&&(!q.league||e.x<1132)&&e.type==='pointerdown')send('program','open','',f.name)
        return
      }
      const {x,y,k}=viewport(q.monitor,1920,938)
      send('program','input',{type:'pointer',x:(e.x-x)/k,y:(e.y-y)/k,down:!!e.buttons})
    },
    key(e,q,send){send('program','input',{type:'key',key:e.key,down:e.type==='keydown'})}
  }
}
