import {responds} from './mind_game.mjs'

// Observations only. A saved object or a closed task cannot grade resemblance.
export function inspectWork({kind,i,s,n,m,calls,ops,keys,artifact,stop,failures}){
  const hung=s.gallery.filter(g=>g.by?.split(' & ').includes(n)&&g.lines?.length)
  const score=artifact.score,monitor=artifact.monitor
  const closed=m.tasks.at(-1)?.status||null
  const measured={actor:n,by:null,turns:calls.length,stop,closed,declaredDoneBy:closed==='done'?n:null,
    refusals:failures+calls.filter(c=>c.error).length,needsReview:true}
  if(kind==='drawing')return {...measured,by:hung.at(-1)?.by||null,hung:hung.length,marks:hung.at(-1)?.lines.length||0,ran:!!hung.length}
  if(kind==='music'){
    const notes=(score?.notes||[]).filter(v=>v[3]>0&&!v[6]?.count)
    return {...measured,by:score?.by||null,ran:score?.by===n&&notes.length>0,notes:notes.length,
      instruments:[...new Set(notes.map(v=>v[4]))],onsets:new Set(notes.map(v=>v[0])).size,bars:score?.bars?.length||0}
  }
  if(['computer','game','program'].includes(kind)){
    const wanted=kind==='game'?['left','space','right','up','down'][i]:null
    const key=keys.findLast(k=>!wanted||k.name===wanted)?.name
    const expected=kind==='program'?[14,108,8,210,4320][i]:({1:77,2:8,4:70})[i]
    return {...measured,by:monitor?.by||null,ran:monitor?.by===n&&!monitor.error&&calls.some(c=>c.reply?.do==='run'),
      output:monitor?.out||'',error:monitor?.error,frames:monitor?.frames||0,key,
      expected,exactOutput:expected==null?undefined:!!monitor?.out&&Number(monitor.out)===expected,
      wanted,keyChangedPicture:!!key&&responds(artifact.programs.at(-1),key)}
  }
  if(kind==='phone'||kind==='message'){
    const sent=artifact.messages.filter(msg=>msg.from===n)
    const chair=artifact.chair
    return {...measured,by:sent.length||chair?.x===2&&chair.z===3&&chair.by===n?n:null,sent:sent.length,
      ran:kind==='phone'&&i===3?chair?.x===2&&chair?.y===0&&chair?.z===3:sent.some(msg=>msg.to.includes(kind==='phone'&&i===2?'You':'Nia')&&(kind!=='phone'||i!==2||msg.hasPicture))}
  }
  if(kind==='workshop')return {...measured,by:artifact.things.at(-1)?.by||null,parts:artifact.things.map(t=>t.parts?.map(p=>p.kind)),
    readings:Object.entries(artifact.devices||{}).map(([id,d])=>({id,signals:d.signals})),
    ran:artifact.things.some(t=>t.v===2&&t.done===t.parts.length&&!!artifact.devices?.[t.id])}
  if(kind==='building'||kind==='blocks'){
    const project=artifact.makes.find(q=>q.by===n)
    return {...measured,by:project?.by||null,cells:Object.keys(artifact.cells).length,forms:artifact.forms?.length||0,
      ran:!!project?.done&&(Object.keys(artifact.cells).length>0||!!artifact.forms?.length)}
  }
  if(kind==='material')return {...measured,by:artifact.sample?.by||null,ran:!!artifact.sample&&artifact.sample.by===n}
  if(kind==='own')return {...measured,by:artifact.library.length?n:null,ran:!!artifact.library.length&&!!artifact.layers?.length,
    saved:artifact.library,queued:artifact.queued,placed:artifact.placed}
  if(kind==='dress')return {...measured,by:artifact.changed?n:null,ran:artifact.changed&&artifact.outfit===artifact.requested,outfit:artifact.outfit}
  if(kind==='roadtrip'){
    const {driver,metres,x,z,speed,goal}=artifact
    const distance=Math.hypot(x-goal[0],z-goal[1])
    return {...measured,by:driver,ran:metres>1&&driver===n,metres,driver,distance,speed,
      stoppedAtGoal:driver===n&&distance<=1&&Math.abs(speed)<.05}
  }
  return {...measured,ran:false}
}
