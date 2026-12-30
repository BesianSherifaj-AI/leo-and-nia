import {h} from './ui.js'
import {localize,msg} from './lang.js'

const walkKeys=new Set(['KeyW','KeyA','KeyS','KeyD'])
export function createSeatStatus(bar,stand){
  const line=h('div',{id:'seat-status',hidden:true,role:'status'});bar.append(line)
  let state='',timer
  const clear=()=>{clearTimeout(timer);line.classList.remove('seat-flash');stand.classList.remove('seat-flash')}
  return {
    update(on,p){
      const next=!on?'':p?.action?.op==='stand'?'Standing up':p?.action?.op==='sit'?'Sitting down':p?.seated?'Seated: Stand up to walk':p?.sitProgress?'Sitting down':''
      if(next!==state){state=next;clear();if(next)localize(line,msg(next));line.hidden=!next}
    },
    key(e){
      if(state!=='Seated: Stand up to walk'||e.repeat||!walkKeys.has(e.code))return
      clear();line.classList.add('seat-flash');stand.classList.add('seat-flash');timer=setTimeout(clear,650)
    }
  }
}
