const options=[['Forest','Ocean','Dusk'],['Overview','Notes','Alerts'],['Off','On'],['Shut down','Clear alerts']]
export default {id:'settings',title:'Settings',icon:'⚙',draw(g,area,q,ui){
  const {text,panel,colors:c}=ui
  text('Personal settings',90,119,59,c.ink,{weight:600})
  text(q.by,1810,111,39,c.accent,{align:'right'})
  options.forEach((values,i)=>{
    const y=218+i*159
    text(['Wallpaper','Second display','Quiet mode','System'][i],95,y+53,38)
    values.forEach((v,j)=>{
      const x=623+j*390,on=[q.theme,q.side,q.quiet?'On':'Off'][i]===v
      panel(x,y,362,85,on?c.accent:c.panel,14)
      text(v,x+181,y+55,34,on?'#102620':c.ink,{align:'center'})
    })
  })
  text('Estimated power   '+q.watts+' W     /     '+(+q.wh||0).toFixed(2)+' Wh used',94,881,30,c.muted)
},host:{pointer(e,q,send){
  if(e.type!=='pointerdown'||e.x<623||e.y<218||(e.y-218)%159>85||(e.x-623)%390>362)return
  const i=Math.floor((e.y-218)/159),v=options[i]?.[Math.floor((e.x-623)/390)]
  if(v)send('program','app',i===3?v==='Shut down'?'shutdown':'alerts':['theme','side','quiet'][i]+' '+v,'settings')
}}}
