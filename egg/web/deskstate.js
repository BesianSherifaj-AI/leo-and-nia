// Only the visible window and its chrome cross the worker boundary.
import {activeDesk,withDesk} from './deskstations.js'
export function profile(s,by){
  const pc=s.pc??={users:{},wh:0}
  const key='@'+(by||'You')
  return pc.users[key]??={folder:'',files:[],windows:[],tabs:{},clip:'',notices:[],theme:'Forest',side:'Overview',pins:[],events:[]}
}
export function notify(p,text){
  p.notices=[...p.notices,String(text).slice(0,150)].slice(-6)
}
export function deskPower(s,create=false){
  if(activeDesk(s)==='nia')return create?(s.pcs.nia.eggPower??={wh:0}):s.pcs.nia.eggPower
  return create?(s.pc??={users:{},wh:0}):s.pc
}
export function watts(s){
  return deskPower(s)?.off?0:s.monitor?.running?104:s.desk?.doc?.typing?66:42
}
export function chrome(s,p,app=s.desk?.app){
  const {theme,side,notices,quiet,pins}=p,power=deskPower(s,true)
  const {max,position}=p.layout?.[app]||p
  return {theme,side,notices,max,position,quiet,pins,installed:p.installed?.map(x=>x.name),
    notes:side==='Notes'?(p.notes||[]).slice(-6).map(n=>n.text.slice(0,90)):[],off:power.off,wh:power.wh,watts:watts(s),slide:power.slide}
}
export function openDesk(s,app,doc={},by='',title=app,caret=null){
  const pc=s.pcs?.[activeDesk(s)]
  if(pc)pc.input='egg'
  const old=s.desk,p=profile(s,by),cache=s.deskWindows??={}
  if(!p.windows.length&&old?.by===by&&!old.ui)p.windows=old.windows||[]
  if(app!=='home')p.windows=[...p.windows.filter(id=>id!==app),app].slice(-24)
  if((app==='code'||app==='games')&&typeof s.screen?.program==='string'&&!doc.typing)cache.code={...s.screen}
  if(app==='workshop'&&s.screen?.work)cache.workshop={...s.screen}
  if(app==='calculator'&&doc.expression)cache.calculator=doc
  if(['music','paint','blocks'].includes(app)&&Object.keys(doc).length)cache[app]=doc
  s.desk={app,title,doc,by,at:s.time||0,caret,windows:p.windows,rev:(old?.rev||0)+1,screen:s.screen?.id||0,ui:chrome(s,p,app)}
  return s.desk
}
export function pcStep(s,dt){
  const pc=s.pc,power=deskPower(s)
  if(!power||s.paused||!(dt>0))return
  if(!power.off)power.wh+=watts(s)*dt/3600
  if(activeDesk(s)!=='leo'||!pc||pc.off&&!s.pcs?.nia?.eggPower)return
  if(pc.due==null||s.time<pc.due)return
  delete pc.due
  for(const [name,p] of Object.entries(pc.users)){
    for(const e of p.events){
      if(e.done)continue
      if(e.clock!=null&&s.sky){
        const now=Math.floor(s.sky.hour*60)%1440
        const crossed=(e.clock-e.previous+1440)%1440||1440
        const elapsed=(now-e.previous+1440)%1440
        e.previous=now
        if(elapsed<crossed){pc.due=Math.min(pc.due??Infinity,s.time+.5);continue}
      }else if(e.at>s.time){pc.due=Math.min(pc.due??Infinity,e.at);continue}
      e.done=true;notify(p,'Reminder · '+e.text)
      const refresh=()=>{
        if(s.desk?.by!==name.slice(1))return
        s.desk.ui=chrome(s,p);s.desk.rev++
        s.desk.notice=p.notices.at(-1);s.desk.noticeAt=s.time
        if(s.desk.app==='calendar')s.desk.doc.events=p.events
      }
      refresh()
      if(s.pcs?.nia?.desk?.by===name.slice(1))withDesk(s,'nia',refresh)
    }
  }
}
