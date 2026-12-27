import {paper} from './text.js'
export default {id:'notes',title:'Notes',icon:'☰',draw(g,a,q,ui){
  const {text,colors:c}=ui,notes=q.notes||[],current=q.text||notes[0]?.text||notes[0]||''
  text('Notes',60,111,57,c.ink,{weight:600})
  ui.list(notes.slice(0,10).map(n=>String(n.text||n).split('\n')[0].slice(0,25)),37,166,451,67,notes.findIndex(n=>(n.text||n)===current))
  paper(g,{...q,text:current},ui,529,1325)
},host:{pointer(e,q,send){
  const i=Math.floor((e.y-166)/67)
  if(e.type==='pointerdown'&&e.x<490&&i>=0&&i<10&&q.notes[i])send('program','app','/show '+i,'notes')
},wheel(e,q,send){send('program','app','/page '+Math.max(0,(q.page||0)+Math.sign(e.deltaY)),'notes')}}}
