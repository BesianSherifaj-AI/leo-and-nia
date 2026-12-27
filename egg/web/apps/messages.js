export default {id:'messages',title:'Messages',icon:'✉',draw(g,a,q,ui){
  const {text,panel,colors:c}=ui
  text('Messages',66,108,57,c.ink,{weight:600})
  text(q.by,1832,103,37,c.accent,{align:'right'})
  if(!q.messages.length)text('No messages here yet.',70,228,36,c.muted)
  q.messages.slice(-6).forEach((m,i)=>{
    const x=m.from===q.by?476:65,y=160+i*120
    panel(x,y,1365,106,m.from===q.by?'#2b5145':c.panel,18)
    text(m.from+'   →   '+m.to.join(', '),x+27,y+39,26,c.accent,{max:1234})
    text(m.text,x+27,y+83,33,c.ink,{max:1294})
  })
},host:{}}
