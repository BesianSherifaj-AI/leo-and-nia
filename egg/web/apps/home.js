export default {id:'home',title:'Desktop',icon:'⌂',draw(g,area,q,ui){
  const {text,panel,colors:c}=ui
  panel(65,96,610,246,'#0b201ddb',23)
  text(q.by||'Desktop',110,181,60,c.ink,{weight:600,max:515})
  text(q.date,112,239,32,c.accent)
  text('Start   /   Search   /   Open windows',112,296,28,c.muted)
  if(q.notices?.length){
    panel(1180,96,670,88+q.notices.length*54,'#10211eed',22)
    text('Notifications',1220,152,33,c.ink,{weight:600})
    q.notices.slice().reverse().forEach((t,i)=>text(t,1220,210+i*54,28,c.accent,{max:580}))
  }
},host:{}}
