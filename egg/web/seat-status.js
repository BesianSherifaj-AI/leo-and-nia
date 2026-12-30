import {h} from './ui.js'
import {localize,msg} from './lang.js'

const walkKeys=new Set(['KeyW','KeyA','KeyS','KeyD'])
export function createSeatStatus(bar,stand){
  const line=h('div',{id:'seat-status',hidden:true,role:'status'});bar.append(line)
  let state='',pose='',transition='',seen='',flashTimer,poseTimer
  const clear=()=>{clearTimeout(flashTimer);line.classList.remove('seat-flash');stand.classList.remove('seat-flash')}
  const display=()=>{
    const next=transition||pose
    if(next!==state){state=next;clear();if(next)localize(line,msg(next));line.hidden=!next}
  }
  return {
    update(on,p,event){
      pose=!on?'':p?.seated?'Seated: Stand up to walk':p?.action?.op==='stand'&&(p.sitProgress||p.crouch)?'Standing up':p?.sitProgress?'Sitting down':''
      const age=Date.now()-event?.at,id=(event?.op==='sit'||event?.op==='stand')&&Number.isFinite(age)?event.op+'/'+event.at:''
      if(!on){clearTimeout(poseTimer);transition=''}
      if(id&&id!==seen){
        seen=id
        if(on&&age>=0&&age<2000){
          clearTimeout(poseTimer)
          transition=event.op==='stand'?'Standing up':'Sitting down'
          poseTimer=setTimeout(()=>{transition='';display()},1200)
        }
      }
      display()
    },
    key(e){
      if(pose!=='Seated: Stand up to walk'||e.repeat||!walkKeys.has(e.code))return
      clear();line.classList.add('seat-flash');stand.classList.add('seat-flash');flashTimer=setTimeout(clear,650)
    }
  }
}
