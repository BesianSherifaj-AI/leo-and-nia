export default {id:'printer',title:'Printer',icon:'▥',host:{},draw:(g,{w},q,ui)=>{
  ui.text('Printer queue',64,109,61)
  if(!q.jobs.length)ui.text('No pending jobs.',64,230,39,ui.colors.muted)
  q.jobs.slice(0,5).forEach((p,i)=>{
    const y=225+138*i
    ui.text(p.name+'    /    '+p.by,64,y,39)
    ui.text(p.done+' of '+p.total,w-80,y,34,ui.colors.accent,{align:'right'})
    ui.panel(64,y+32,w-144,14);ui.panel(64,y+32,(w-144)*p.done/(p.total||1),14,ui.colors.accent)
  })
}}
