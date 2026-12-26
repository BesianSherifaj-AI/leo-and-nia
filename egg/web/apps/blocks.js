// The same indexed triangles as the building, projected on canvas without
// opening another WebGL context. Cache only the finished thumbnail.
import {architecture} from '../masonry.js'
import {machineGeometry} from '../machineparts.js'
import {kinds,dirNames} from '../grid.js'
import {surfaceCanvas} from '../blockart.js'
const cache=new WeakMap(),tau=Math.PI*2
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
const accent={trim:'#645e55',glass:'#a6cbd2',leaf:'#718850',soil:'#67513e',mortar:'#cabdae'}
function picture(k,turn,size){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size
  const g=canvas.getContext('2d'),angle=(.61+turn*tau/4),c=Math.cos(angle),s=Math.sin(angle)
  const device=!k.base&&(k.part&&k.form==='cube'||k.plant||k.climb||['chest','sign','torchlight'].includes(k.name))
  const pieces=device?[['device',machineGeometry(k.name)]]:architecture(k,true)
  const triangles=[]
  for(const [material,geo] of pieces){
    const {position:p,color:v,normal:n,uv}=geo.attributes,ix=geo.index.array
    const pts=[]
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i),d=x*s+z*c
      pts.push([size*(.5+(x*c-z*s)*.58),size*(.5+(.4*d-.91*y)*.58),.91*d+.4*y])
    }
    for(let i=0;i<ix.length;i+=3){
      const j=ix[i],a=pts[j],b=pts[ix[i+1]],d=pts[ix[i+2]]
      if((b[0]-a[0])*(d[1]-a[1])-(b[1]-a[1])*(d[0]-a[0])>=0)continue
      const x=n.getX(j),y=n.getY(j),z=n.getZ(j),ax=Math.abs(x),ay=Math.abs(y),az=Math.abs(z)
      const side=ay>=ax&&ay>=az?y>0?'up':'down':ax>az?x>0?'east':'west':z>0?'south':'north'
      const base=k.faces?.[side]?.color||accent[material]||(device?'#ffffff':k.color)
      const light=.78+.26*y+.15*(z*c+x*s)-.19*(x*c-z*s)
      const col=rgb(base).map((channel,e)=>Math.round(channel*light*(v?Math.pow(Math.max(0,v.array[j*3+e]),.45):1)))
      const face=k.faces?.[side]||k.base
      let image
      if(uv&&(face?.paths||face?.rows||face?.lines)){
        const [u,v,w]=[j,ix[i+1],ix[i+2]].map(i=>[uv.getX(i)*128,(1-uv.getY(i))*128])
        const r=v[0]-u[0],t=v[1]-u[1],h=w[0]-u[0],l=w[1]-u[1],det=r*l-h*t
        if(Math.abs(det)>.01){
          const dx=m=>((b[m]-a[m])*l-(d[m]-a[m])*t)/det,dy=m=>((d[m]-a[m])*r-(b[m]-a[m])*h)/det
          image={face,m:[dx(0),dx(1),dy(0),dy(1),a[0]-dx(0)*u[0]-dy(0)*u[1],a[1]-dx(1)*u[0]-dy(1)*u[1]]}
        }
      }
      triangles.push([a[2]+b[2]+d[2],a,b,d,'rgb('+col.join(',')+')',image])
    }
    geo.dispose()
  }
  triangles.sort((a,b)=>a[0]-b[0])
  g.lineWidth=.7
  for(const [,a,b,d,fill,image] of triangles){
    g.fillStyle=g.strokeStyle=fill;g.beginPath();g.moveTo(...a.slice(0,2));g.lineTo(...b.slice(0,2));g.lineTo(...d.slice(0,2));g.closePath();g.fill();g.stroke()
    if(image){
      // Give adjacent triangles subpixel overlap along the artwork's diagonal.
      const x=(a[0]+b[0]+d[0])/3,y=(a[1]+b[1]+d[1])/3
      g.save();g.beginPath()
      for(const p of [a,b,d]){
        const dx=p[0]-x,dy=p[1]-y,f=.95/Math.max(1,Math.hypot(dx,dy))
        g.lineTo(p[0]+dx*f,p[1]+dy*f)
      }
      g.closePath();g.clip();g.transform(...image.m);g.drawImage(surfaceCanvas(image.face),0,0);g.restore()
    }
  }
  return canvas
}
export function thumbnail(k,turn=0,size=96){
  let views=cache.get(k)
  if(!views)cache.set(k,views=new Map())
  const key=turn+'/'+size
  if(!views.has(key))views.set(key,picture(k,turn,size))
  return views.get(key)
}
function draw(g,{w,h},doc={}){
  const d=doc.type||kinds.oak
  const scale=Math.min(w/800,h/480)
  g.save();g.textAlign='left';g.textBaseline='alphabetic';g.fillStyle='#111c29';g.fillRect(0,0,w,h)
  g.translate((w-800*scale)/2,(h-480*scale)/2);g.scale(scale,scale)
  const text=(s,x,y,size,color='#e7e6dc',max=740)=>{
    g.fillStyle=color;g.font='500 '+size+'px "Segoe UI",sans-serif';g.fillText(s,x,y,max)
  }
  g.fillStyle='#162125';g.fillRect(0,0,800,480)
  g.fillStyle='#213137';g.fillRect(22,84,356,334)
  g.strokeStyle='#2e4246';g.lineWidth=1
  for(let j=0;j<11;j++){g.beginPath();g.moveTo(40,103+j*29);g.lineTo(360,103+j*29);g.stroke()}
  text(d.name,26,49,30,'#ffedcf',530)
  text('BLOCK STUDIO',611,42,19,'#9ec5bf')
  const turn=(doc.turn||0)&3
  g.drawImage(thumbnail(d,turn,w>1280?608:320),48,90,304,304)
  text('‹   '+['South east','North east','North west','South west'][turn]+'   ›',116,407,17)
  text(d.material+'   /   '+d.form,407,110,24,'#fff3d8',362)
  dirNames.forEach((side,i)=>{
    const face=d.faces?.[side]||d.base||d,x=408+i%3*122,y=136+Math.floor(i/3)*139
    g.fillStyle='#304147';g.fillRect(x,y,106,106)
    g.drawImage(surfaceCanvas(face),x+4,y+4,98,98)
    text(side.toUpperCase(),x,y+128,15,'#b5d5ce')
  })
  text(d.by?'By '+d.by+'    /    Version '+d.version:'Draft',26,455,18,'#b4c7cb',310)
  text((d.price||'–')+' units each   ·   '+(d.weight||1)+' kg   ·   '+(d.chip?'Chip':(d.rules?.length||0)+(d.rules?.length===1?' rule':' rules')),407,455,18,'#ffdb9e',362)
  g.restore()
}
const rotate=(send,step)=>send('blockKit',{op:'rotate',step})
export default {id:'blocks',title:'Block studio',icon:'◇',draw,host:{
  pointer(e,doc,send){if(e.type==='pointerdown'&&doc.type)rotate(send,e.x<570?-1:1)},
  key(e,doc,send){
    if(e.type==='keydown'&&doc.type&&['ArrowLeft','ArrowRight'].includes(e.key))rotate(send,e.key==='ArrowLeft'?-1:1)
  },
  wheel(e,doc,send){if(doc.type&&e.deltaY)rotate(send,e.deltaY<0?-1:1)}
}}
