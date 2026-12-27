import {moment} from '../clock.js'
export function calendarAction(s,p,input){
  const date=s.sky?moment(s):new Date(),month=date.toLocaleString('en',{month:'long',year:'numeric'})
  const day=date.getDate(),n=new Date(date.getFullYear(),date.getMonth()+1,0).getDate(),start=(new Date(date.getFullYear(),date.getMonth(),1).getDay()+6)%7
  if(input){
    const m=/^(?:remind )?(\d+)(s|m|h|d) (.{1,110})$/.exec(input)
    const when=/^(\d{1,2}):(\d\d) (.{1,110})$/.exec(input)
    if(/^cancel \d+$/.test(input)){
      const i=Number(input.slice(7))-1
      if(!p.events[i])throw Error('No such reminder.')
      p.events.splice(i,1)
    }else{
      if(!m&&(!when||+when[1]>23||+when[2]>59))throw Error('Use 15m meeting, 14:30 meeting or cancel 1.')
      if(p.events.length>=40)throw Error('Remove an old reminder first.')
      const delay=m?Number(m[1])*({s:1,m:60,h:3600,d:86400})[m[2]]:((+when[1]*60+(+when[2])-date.getHours()*60-date.getMinutes()+1440)%1440||1440)*60-date.getSeconds()
      if(!(delay>0&&delay<=31536000))throw Error('Use a time within one year.')
      const at=s.time+delay,clock=when&&s.sky?+when[1]*60+(+when[2]):null
      p.events.push({at,clock,previous:date.getHours()*60+date.getMinutes(),text:(m||when)[3],label:input.replace(/^remind /,'').split(' ')[0]})
      s.pc.due=Math.min(s.pc.due??Infinity,clock==null?at:s.time+.5)
    }
  }
  return {month,day,n,start,events:p.events,summary:p.events.map((e,i)=>(i+1)+' '+e.label+' '+e.text+(e.done?' ✓':'')).join('\n')}
}
export default {id:'calendar',title:'Calendar',icon:'▦',draw(g,a,q,ui){
  const {text,panel,colors:c}=ui
  text(q.month,73,112,59,c.ink,{weight:600})
  ;['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].forEach((v,i)=>text(v,125+i*154,222,32,c.muted,{align:'center'}))
  for(let i=0;i<q.n;i++){
    const x=125+(i+q.start)%7*154,y=314+Math.floor((i+q.start)/7)*102
    if(i+1===q.day)panel(x-48,y-55,96,80,c.accent,20)
    text(i+1,x,y,41,i+1===q.day?c.bg:c.ink,{align:'center'})
  }
  panel(1172,48,693,838,c.panel,17)
  text('Reminders',1227,135,49,c.ink,{weight:600})
  q.events.slice(-8).forEach((e,i)=>{text(e.done?'✓':e.label,1227,236+i*71,32,c.accent,{max:115});text(e.text,1362,236+i*71,32,c.ink,{max:455})})
  text('15m   /   2h   /   14:30   +   message',1227,825,28,c.muted)
},host:{}}
