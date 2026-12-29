const percent=j=>Number.isFinite(j.progress)?Math.round(Math.max(0,Math.min(1,j.progress))*100):
  Number.isFinite(j.done)&&Number.isFinite(j.total)&&j.total>0?Math.round(100*j.done/j.total):null
const title=j=>(j.name||j.id||'Print')+(j.by?'    /    '+j.by:'')
const status=j=>{
  const p=percent(j),left=Number.isFinite(j.remaining)?' · '+Math.ceil(Math.max(0,j.remaining))+' s left':''
  return p===null?left.trim()||'Status unavailable':p+'%'+left
}
function list(ui,label,rows,x,y,width,available,{empty='No items',tray=false}={}){
  ui.text(label,x,y,18,ui.colors.accent)
  const header=26,top=y+header,rowHeight=Math.max(12,Math.min(29,(available-header)/Math.max(1,rows.length||1)))
  if(!rows.length){ui.text(empty,x,top,15,ui.colors.muted);return top+rowHeight}
  for(let i=0;i<rows.length;i++){
    const j=rows[i],lineY=top+i*rowHeight
    ui.text(title(j),x,lineY,Math.min(19,rowHeight-1))
    const p=status(j)
    if(p!=='Status unavailable')ui.text(p,x+width,lineY,Math.min(16,rowHeight-1),ui.colors.accent,{align:'right'})
    if(tray)continue
  }
  return top+rows.length*rowHeight
}
export default {id:'printer',title:'Printer',icon:'▥',host:{},draw:(g,{w,h=938},q,ui)=>{
  const height=Math.max(1,h),state=q.fabrication||q.printerState||null,flights=q.flights||q.jobs||[]
  ui.text('Printer status',32,48,30)
  const left=32,right=w>=500?Math.floor(w/2)+12:32,columnWidth=w>=500?Math.floor(w/2)-52:w-64
  const reserve=state&&Number.isFinite(state.reserve)?'Material reserve: '+state.reserve+' units':''
  const bodyTop=82,available=Math.max(60,height-bodyTop-16)
  if(reserve)ui.text(reserve, w-32,48,16,ui.colors.muted,{align:'right'})
  if(w>=500){
    const flightY=list(ui,'Flying printer',flights,left,bodyTop,columnWidth,available,{empty:'No flying jobs'})
    const queue=state?.queue||[],legacy=state?.legacy?[state.legacy]:[]
    const bedTop=list(ui,'Fabricator · active bed',legacy,right,bodyTop,columnWidth,Math.min(90,available),{empty:'Bed idle'})
    const queueTop=bedTop+12
    const trayTop=list(ui,'Fabricator · finished tray',state?.tray?[state.tray]:[],right,queueTop,columnWidth,Math.min(90,available),{empty:'Tray empty',tray:true})
    list(ui,'Fabricator · queue',queue,right,trayTop+12,columnWidth,Math.max(40,height-(trayTop+12)-16),{empty:'No queued jobs'})
  }else{
    const rows=flights.length+(state?.legacy?1:0)+(state?.queue?.length||0)+(state?.tray?1:0)
    const row=Math.max(18,Math.min(25,(available-128)/Math.max(1,rows+4)))
    let y=bodyTop
    y=list(ui,'Flying printer',flights,left,y,columnWidth,Math.max(48,row*(flights.length+1)),{empty:'No flying jobs'})+6
    y=list(ui,'Fabricator · active bed',state?.legacy?[state.legacy]:[],left,y,columnWidth,Math.max(48,row*2),{empty:'Bed idle'})+6
    y=list(ui,'Fabricator · queue',state?.queue||[],left,y,columnWidth,Math.max(48,row*((state?.queue?.length||0)+1)),{empty:'No queued jobs'})+6
    list(ui,'Fabricator · finished tray',state?.tray?[state.tray]:[],left,y,columnWidth,Math.max(48,row*2),{empty:'Tray empty',tray:true})
  }
  if(!state&&!flights.length)ui.text('Fabricator status unavailable',32,bodyTop+31,19,ui.colors.muted)
}}
