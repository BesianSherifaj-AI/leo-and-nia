import {calculator} from '../code.js'
const columns='ABCDEFGH'
const cell=/^([A-H])([1-9]|[1-4]\d|50)$/i
const unpack=text=>text.split('\n').map(r=>r.split('\t'))
export function editCell(text,input){
  const m=/^(?:set )?([A-H]\d+)\s+(.+)$/i.exec(input.trim())
  if(!m||!cell.test(m[1]))throw Error('Use A1 3 or B2 =SUM(A1:A4). Cells A1 to H50.')
  const rows=unpack(text),x=columns.indexOf(m[1][0].toUpperCase()),y=+m[1].slice(1)-1
  while(rows.length<=y)rows.push([])
  rows[y][x]=m[2]
  return rows.map(r=>r.join('\t')).join('\n')
}
export function sheet(text){
  const rows=unpack(text),values={},visiting=new Set()
  if(rows.length>50||rows.some(r=>r.length>8))throw Error('Use up to 50 rows and 8 tab-separated columns.')
  let budget=3000
  function read(id){
    if(Object.hasOwn(values,id))return values[id]
    if(!cell.test(id)||--budget<0)throw Error('REF')
    if(visiting.has(id))throw Error('CYCLE')
    visiting.add(id)
    const entry=rows[+id.slice(1)-1]?.[columns.indexOf(id[0])]||''
    function numeric(k){const n=read(k);if(!Number.isFinite(+n))throw Error(String(n).startsWith('#')?n.slice(1):'VALUE');return +n}
    let value=entry
    try{
      if(entry.startsWith('=')){
        if(entry.length>160)throw Error('LIMIT')
        const expr=entry.slice(1).toUpperCase().replace(/\b(SUM|AVG|MIN|MAX)\(([A-H])(\d+):([A-H])(\d+)\)/g,(_,fn,a,i,b,j)=>{
          if(i<1||j>50||+i>+j||a>b)throw Error('REF')
          const v=[]
          for(let y=+i;y<=+j;y++)for(let x=columns.indexOf(a);x<=columns.indexOf(b);x++){
            if(--budget<0)throw Error('LIMIT')
            // As in any spreadsheet, blanks and words in a range do not count. A failed formula does.
            const k=columns[x]+y,n=read(k)
            if(typeof n==='number'||String(n).trim()&&Number.isFinite(+n)||rows[y-1]?.[x]?.startsWith('='))v.push(numeric(k))
          }
          if(!v.length){if(fn==='AVG')throw Error('DIV');v.push(0)}
          const sum=v.reduce((a,b)=>a+b,0)
          return '('+({SUM:sum,AVG:sum/v.length,MIN:Math.min(...v),MAX:Math.max(...v)})[fn]+')'
        }).replace(/\b[A-H]\d+\b/g,k=>'('+numeric(k)+')')
          // 50% is a half. With a number behind it the sign stays the remainder, as in 10%3.
          .replace(/(\(-?[\d.]+\)|\d+(?:\.\d+)?|\.\d+)\s*%(?!\s*[\d.(])/g,'($1/100)')
        if(!/^[\d. +*/()%\-]+$/.test(expr)||expr.includes('**')||expr.length>512)throw Error('FORMULA')
        value=+calculator(expr).answer
        if(!Number.isFinite(value))throw Error('NUMBER')
        value=+value.toPrecision(10)
      }
    }catch(e){value='#'+(/^[A-Z]+$/.test(e.message)?e.message:'ERROR')}
    visiting.delete(id);values[id]=value;return value
  }
  const grid=rows.map((row,y)=>row.map((_,x)=>read(columns[x]+(y+1))))
  return {grid,summary:grid.map(r=>r.join(' | ')).join('\n').slice(0,1000)}
}
export default {id:'table',title:'Tables',icon:'▦',draw(g,a,q,ui){
  const {panel,text,colors:c}=ui,first=(q.page||0)*10
  text(q.title,62,91,51,c.ink,{weight:600,max:735})
  const focus=q.focus||'A1',col=columns.indexOf(focus[0]),row=+focus.slice(1)-1
  const value=unpack(q.text||'')[row]?.[col]||'Empty'
  text(focus+'     ƒx    '+value,1848,86,32,c.accent,{align:'right',mono:true,max:960})
  panel(54,146,1812,68,c.panel,10)
  for(let x=0;x<8;x++)text(columns[x],212+x*213,193,32,c.accent,{weight:600})
  for(let i=0;i<10;i++){
    const y=217+i*66
    panel(55,y,1810,64,i%2?'#192d28':'#162722',0)
    text(first+i+1,91,y+44,28,c.muted,{align:'center'})
    for(let x=0;x<8;x++){
      if(row===first+i&&col===x)panel(145+x*213,y,211,64,'#285644',4,c.accent)
      const v=q.grid?.[first+i]?.[x]
      panel(144+x*213,y,1,66,c.line,0)
      if(v!==undefined&&v!=='')text(v,160+x*213,y+44,32,String(v).startsWith('#')?c.error:typeof v==='number'?c.accent:c.ink,{max:183})
    }
  }
},host:{pointer(e,q,send){const x=Math.floor((e.x-144)/213),y=Math.floor((e.y-217)/66);if(e.type==='pointerdown'&&columns[x]&&y>=0&&y<10)send('program','app','focus '+columns[x]+((q.page||0)*10+y+1),'table')},wheel(e,q,send){send('program','app','page '+Math.max(0,Math.min(4,(q.page||0)+Math.sign(e.deltaY))),'table')}}}
