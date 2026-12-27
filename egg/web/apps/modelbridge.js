// Replaced through registerApp when the modeller is installed.
export default {id:'model',title:'Model',icon:'◇',draw(g,a,q,ui){
  const {text,colors:c}=ui
  text('Models',69,110,58,c.ink,{weight:600})
  text('Model editor not connected',71,183,33,c.muted)
  ui.list(q.names||[],63,235,1240,68)
},host:{}}
