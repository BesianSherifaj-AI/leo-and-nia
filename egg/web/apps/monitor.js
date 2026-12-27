import {signals} from '../deskdevices.js'
import {deskPower,watts} from '../deskstate.js'
export function readings(s){
  const radio=signals(s),machines=(s.things||[]).slice(0,30).map(t=>({id:t.id,name:t.name,done:t.done,total:t.parts?.length||0,on:t.on,
    signals:JSON.stringify(s.work?.devices?.[t.id]?.signals||{}).slice(0,180)}))
  return {radio,machines,watts:watts(s),wh:deskPower(s)?.wh||0,summary:machines.map(m=>m.id+' '+m.name+' '+m.signals).concat(radio.map(v=>v.join(' = '))).join('\n')}
}
export default {id:'monitor',title:'Monitor',icon:'↯',draw(g,a,q,ui){
  const {text,panel,colors:c}=ui
  text('System monitor',60,112,54,c.ink,{weight:600})
  text('Estimated     '+q.watts+' W     /     '+q.wh.toFixed(2)+' Wh',1850,102,34,c.accent,{align:'right'})
  for(const [i,[title,data]] of [['Machines',q.machines],['Radio channels',q.radio]].entries()){
    const x=61+i*915
    panel(x,171,882,702,c.panel,18);text(title,x+45,250,41,c.ink,{weight:600})
    if(!data.length)text('No '+title.toLowerCase()+' yet.',x+46,356,32,c.muted)
    data.slice(0,6).forEach((v,j)=>{
      const y=342+j*86
      text(i?v[0]:v.name||v.id,x+45,y,32,c.ink,{max:506})
      text(i?v[1]:v.done+' / '+v.total,x+834,y,32,c.accent,{align:'right',max:260})
      if(!i&&v.signals!=='{}')text(v.signals.slice(0,57),x+45,y+34,24,c.muted,{max:780,mono:true})
    })
  }
},host:{}}
