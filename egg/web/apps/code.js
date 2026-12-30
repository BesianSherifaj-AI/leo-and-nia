import {typedLength} from '../deskkeys.js'

export function sourceNow(q,t){
  if(!q.typing)return {source:q.program||'',index:q.caret??q.program?.length??0}
  const {head,text,tail}=q.typing,part=text.slice(0,typedLength(q.typing,t-q.at))
  return {source:head+part+tail,index:head.length+part.length}
}
export default {
  id:'code',title:'Code',icon:'< >',
  draw(g,{t},q,ui){
    const {colors:c,panel,text,list,code}=ui,mono={mono:true}
    const {source,index}=sourceNow(q,t),lines=source.split('\n')
    const prefix=source.slice(0,index).split('\n'),bad=Number(/line (\d+):/.exec(q.error||'')?.[1])
    const row=bad?bad-1:q.debug?q.debug-1:prefix.length-1,col=prefix.at(-1).length,first=Math.max(0,row-12)
    panel(0,0,302,938,'#172535',0);panel(1542,0,378,938,'#172535',0)
    panel(302,0,1240,76,'#1c2c3d',0)
    text('FILES',30,51,26,c.muted,{weight:700})
    const names=[q.title,...q.files.map(f=>f.name).filter(k=>k!==q.title)].slice(0,15)
    list(names,14,95,274,53,0)
    let x=320
    for(const [i,k] of names.slice(0,2).entries()){
      const w=Math.min(310,Math.max(165,k.length*16+54))
      if(!i){panel(x,8,w,68,c.bg,10);panel(x+8,72,w-16,4,c.accent,2)}
      text(k,x+20,53,31,i?c.muted:c.ink,{max:w-40});x+=w+10
    }
    panel(1166,11,162,54,'#354f58',11);text('Step',1211,49,30,c.ink,{weight:600})
    panel(1350,11,163,54,c.accent,11);text('▶  Run',1376,49,30,'#123a37',{weight:700})
    text('VARIABLES',1572,51,26,c.muted,{weight:700})
    let y=123
    for(const [k,v] of Object.entries(q.vars||{}).slice(0,9)){
      text(k,1572,y,28,c.blue,{...mono,max:311});text(Number.isFinite(+v)?String(+Number(v).toPrecision(7)):v.length>18?v.slice(0,17)+'…':v,1572,y+36,30,c.ink,{...mono,max:315});y+=86
    }
    if(y===123)text('No values yet',1572,125,27,c.muted)
    const size=35,step=46
    for(let i=first;i<Math.min(lines.length,first+13);i++){
      const y=133+(i-first)*step,active=i===row
      if(active)panel(303,y-34,1238,45,bad?'#472b34':'#1a3341',0)
      text(i+1,382,y,30,active?c.accent:'#8294a9',{...mono,align:'right'})
      const offset=active&&!bad?Math.max(0,col-55):0
      code(lines[i].slice(offset,offset+59),410,y,size,1115)
      if(active&&!bad&&q.typing)panel(410+(col-offset)*size*.55,y-31,4,39,c.accent,1)
    }
    panel(303,724,1239,214,'#0d1722',0);panel(303,724,1239,2,c.line,0)
    text(q.error?'TRACEBACK':'OUTPUT',336,771,26,q.error?c.error:c.muted,{weight:700})
    const output=String(q.error||q.output||'').split('\n').flatMap(l=>l.match(/.{1,67}/g)||[''])
    output.slice(0,4).forEach((line,i)=>text(line,336,811+i*37,30,q.error?c.error:c.ink,{...mono,max:1170}))
    text('Ln '+(row+1)+'    Col '+(col+1),1572,897,27,c.muted,mono)
    if(q.typing)return {x:424+Math.min(55,col)*size*.55,y:146+(row-first)*step}
  },
  host:{pointer(e,q,send){
    if(e.type!=='pointerdown')return
    if(e.x>=1166&&e.x<1328&&e.y>=11&&e.y<65&&!q.typing)return send('program','app','step','code')
    if(e.x>1350&&e.x<1515&&e.y>=0&&e.y<70&&!q.typing)send('program','run',q.program,q.title)
    if(e.x>=320&&e.x<1350&&e.y>=8&&e.y<76){
      let x=320
      for(const name of [q.title,...q.files.map(f=>f.name).filter(k=>k!==q.title)].slice(0,2)){
        const w=Math.min(310,Math.max(165,name.length*16+54))
        if(e.x>=x&&e.x<=x+w&&name!==q.title)send('program','open','',name)
        x+=w+10
      }
    }
    if(e.x<302&&e.y>=95){
      const name=q.files.filter(f=>f.name!==q.title)[Math.floor((e.y-95)/53)-1]?.name
      if(name)send('program','open','',name)
    }
  }}
}
