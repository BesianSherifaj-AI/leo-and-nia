import {paper,pages} from './text.js'
export default {id:'diary',title:'Diary',icon:'D',host:pages('diary'),draw(g,a,q,ui){
  const {text,colors:c}=ui
  text('Journal',68,107,54,c.ink,{weight:600})
  text(q.by,68,175,34,c.accent)
  const dates=(q.text||'').split('\n').filter(l=>l.startsWith('# ')).slice(0,8)
  dates.forEach((v,i)=>text(v.slice(2),68,278+i*66,29,c.muted,{max:364}))
  paper(g,q,ui)
}}
