export function queryRows(text,tab){
  const [fields,...rows]=text.split('\n').map(line=>line.split('|').map(x=>x.trim()))
  if(fields.length>6||rows.length>200||rows.some(r=>r.length!==fields.length))throw Error('Use up to 6 fields separated by | and 200 matching rows.')
  const result=rows.filter(r=>!tab.find||r.join(' ').toLowerCase().includes(tab.find.toLowerCase()))
  if(tab.sort){
    const i=fields.indexOf(tab.sort)
    if(i<0)throw Error('Sort by one of '+fields.join(', ')+'.')
    result.sort((a,b)=>a[i].localeCompare(b[i],undefined,{numeric:true}))
  }
  return {fields,result,summary:[fields,...result].map(r=>r.join(' | ')).join('\n').slice(0,950)}
}
export default {id:'database',title:'Database',icon:'▥',draw(g,a,q,ui){
  const {text,panel,colors:c}=ui,step=1790/q.fields.length
  text(q.title,68,110,56,c.ink,{weight:600,max:880})
  text(q.result.length+' records'+(q.find?'    /    '+q.find:'')+(q.sort?'    ↑    '+q.sort:''),1840,105,34,c.accent,{align:'right',max:850})
  panel(60,167,1800,79,'#31594c',12)
  q.fields.forEach((v,j)=>text(v||'Write field names separated by |',86+step*j,220,35,c.ink,{max:step-46,weight:650}))
  const first=(q.page||0)*9
  q.result.slice(first,first+9).forEach((row,i)=>{
    const y=254+i*71
    if(i%2===0)panel(60,y,1800,70,c.panel,6)
    row.forEach((v,j)=>text(v,86+j*step,y+47,33,j?c.ink:c.accent,{max:step-46}))
  })
},host:{pointer(e,q,send){if(e.type==='pointerdown'&&e.y>=167&&e.y<246&&e.x>=60&&e.x<1850)send('program','app','sort '+q.fields[Math.floor((e.x-60)*q.fields.length/1790)],'database')},
wheel(e,q,send){send('program','app','page '+Math.max(0,Math.min(Math.ceil(q.result.length/9)-1,(q.page||0)+Math.sign(e.deltaY))),'database')}}}
