import {thumbnail} from './files.js'
const app=(id,title,icon,draw)=>({id,title,icon,draw,host:{}})
export const sky=app('sky','Sky','☼',(g,{w,h},q,ui)=>{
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
})
export const notes=app('notes','Notes','☰',(g,{w,h},q,ui)=>{
  const entries=[...(q.notes||[])].reverse()
  ui.text('Notes',62,100,58)
  ui.list(entries.slice(0,10).map(f=>String(f.text||f).slice(0,22)),48,165,453,64,0)
  ui.panel(540,50,w-598,h-100,'#f6e9ce')
  const n=entries[0]
  ui.text(n?.by||'Notebook',607,148,37,'#886947')
  const lines=String(n?.text||n||'').split('\n').flatMap(l=>l.match(/.{1,54}(?:\s|$)|.{1,54}/g)||[''])
  lines.slice(0,12).forEach((l,i)=>ui.text(l,608,220+i*53,38,'#253742',{max:1150}))
})
export const calculator=app('calculator','Calculator','±',(g,{w,h},q,ui)=>{
  ui.text(q.expression||'Calculator',92,150,64,ui.colors.ink,{mono:true,max:w-184})
  if(q.answer)ui.text(q.answer,92,385,123,ui.colors.accent,{max:w-184})
  if(q.samples){
    ui.plot(q.samples,170,245,w-300,h-385)
    const ys=q.samples.map(p=>p[1])
    for(const [x,y,v] of [[170,h-78,-10],[w-150,h-78,10],[46,264,Math.max(...ys)],[46,h-140,Math.min(...ys)]])ui.text(+v.toPrecision(4),x,y,28,ui.colors.muted)
  }
})
export const printer=app('printer','Printer','▥',(g,{w},q,ui)=>{
  ui.text('Printer queue',64,109,61)
  if(!q.jobs.length)ui.text('No pending jobs.',64,230,39,ui.colors.muted)
  q.jobs.slice(0,5).forEach((p,i)=>{
    const y=225+138*i
    ui.text(p.name+'    /    '+p.by,64,y,39)
    ui.text(p.done+' of '+p.total,w-80,y,34,ui.colors.accent,{align:'right'})
    ui.panel(64,y+32,w-144,14);ui.panel(64,y+32,(w-144)*p.done/(p.total||1),14,ui.colors.accent)
  })
})
const photos=new Map()
export const camera=app('camera','Camera','◉',(g,{w},q,ui)=>{
  ui.text('Camera roll',58,100,59)
  if(!q.photos.length)ui.text('No pictures yet.',58,200,36,ui.colors.muted)
  q.photos.slice(-6).reverse().forEach((p,i)=>{
    const x=60+i%3*608,y=147+Math.floor(i/3)*384
    ui.panel(x,y,580,321)
    const url=p.src||p.url
    if(typeof url==='string'&&/^(data:image\/(webp|jpeg|png);base64,|\/[^/\\])/.test(url)){
      if(!photos.has(url)){
        if(photos.size>=6)photos.delete(photos.keys().next().value)
        const img=new Image();img.onload=q.invalidate;img.src=url;photos.set(url,img)
      }
      const image=photos.get(url)
      if(image.naturalWidth)g.drawImage(image,x,y,580,321)
    }else thumbnail(g,p,x,y,580,321,ui)
    ui.text(p.title||p.by||'',x,y+360,27,ui.colors.muted)
  })
})
