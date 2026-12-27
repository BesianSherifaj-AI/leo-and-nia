export default {id:'sky',title:'Sky',icon:'☼',host:{},draw:(g,{w,h},q,ui)=>{
  const hour=q.sky?.hour??12,day=hour>=6&&hour<19
  const wash=g.createLinearGradient(0,0,0,h)
  wash.addColorStop(0,day?'#467c96':'#0e1a37');wash.addColorStop(.68,day?'#edb887':'#725581');wash.addColorStop(1,'#eea174')
  g.fillStyle=wash;g.fillRect(0,0,w,h)
  const a=Math.PI*((hour+18)%12)/12,x=day?(hour-6)/13:(hour+6)%24/11
  g.fillStyle=day?'#ffedbd':'#ffefd9';g.beginPath();g.arc(680+1050*x,600-388*Math.sin(a),92,0,Math.PI*2);g.fill()
  for(let j=0;j<5;j++){
    g.fillStyle=['#866e79','#4f5967','#354958','#233844','#182c36'][j];g.beginPath();g.moveTo(0,h)
    for(let i=0;i<=w;i+=4)g.lineTo(i,595+j*72+58*Math.sin(i/284+2*j)+17*Math.cos(i/83+j)+8*Math.sin(i/32+j*2)+Math.sin(i*.35)*1.7)
    g.lineTo(w,h);g.fill()
  }
  ui.text(q.clock,87,259,179,'#fff6e2',{weight:300})
  ui.text(q.date,99,326,42,'#fff9ed')
  ui.text(q.sky?.weather||'',104,851,53,'#fff6e2',{weight:600})
  if(q.sky?.moon?.name)ui.text(q.sky.moon.name,1810,850,37,'#ffddbc',{align:'right'})
}}
