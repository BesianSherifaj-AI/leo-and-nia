import {drawWork} from '../workview.js'
export default {
  id:'workshop',title:'Workshop',icon:'⬡',
  draw(g,{w,h},q,ui){
    const v=q.view,c=ui.colors
    if(!v){ui.text('No open design',76,145,56,c.muted);return}
    ui.view3d(0,0,1501,h,(canvas,w,h)=>drawWork(canvas,v,w,h,ui.invalidate))
    ui.panel(1501,0,w-1501,h,c.panel,0)
    ui.text('INSPECTOR',1537,70,26,c.accent,{weight:700})
    ui.text(v.name,1537,132,41,c.ink,{max:350})
    ui.text(v.kind==='solid'?'Solid geometry':(v.parts?.length||0)+' parts  /  '+(v.links?.length||0)+' links',1537,183,28,c.muted)
    let y=254
    for(const p of (v.parts||[]).slice(0,7)){
      ui.text(p.id+'  ·  '+p.kind,1537,y,29,c.ink,{max:340})
      const values=Object.entries(v.signals?.[p.id]||{}).map(([k,v])=>k+' '+(typeof v==='number'?+v.toFixed(2):v))
      ui.text(values.join('   ')||p.size?.join(' × ')+' m',1537,y+37,25,c.blue,{max:340});y+=86
    }
    ui.text(v.faults?.[0]?.text||v.mode,1537,899,27,v.faults?.length?c.error:c.warm,{max:350})
  },
  host:{}
}
