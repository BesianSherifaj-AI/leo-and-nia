export default {id:'calculator',title:'Calculator',icon:'±',host:{},draw:(g,{w,h},q,ui)=>{
  ui.text(q.expression||'Calculator',92,150,64,ui.colors.ink,{mono:true,max:w-184})
  if(q.answer)ui.text(q.answer,92,385,123,ui.colors.accent,{max:w-184})
  if(q.samples){
    ui.plot(q.samples,170,245,w-300,h-385)
    const ys=q.samples.map(p=>p[1])
    for(const [x,y,v] of [[170,h-78,-10],[w-150,h-78,10],[46,264,Math.max(...ys)],[46,h-140,Math.min(...ys)]])ui.text(+v.toPrecision(4),x,y,28,ui.colors.muted)
  }
}}
