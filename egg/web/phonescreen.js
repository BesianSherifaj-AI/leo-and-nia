// One logical display for the glass, the camera lab and the resident's crop.
import {clockText} from './clock.js'
import {callOf,unread,holder} from './messages.js'
import {land,ponds} from './places.js'
export function phoneDisplays(s){
  const out={}
  for(const d of Object.values(s.phones||{})){
    if(!s.items[d.id]||d.pocket)continue
    const carrier=holder(s,d)
    const borrowed=carrier&&carrier!==d.owner
    if(!d.on||!d.battery){out[d.id]={id:d.id,color:d.color,faceDown:d.faceDown,torch:!!d.torch,on:false};continue}
    const c=callOf(s,d.owner)
    const {id,color,background,app,screen,rows,chat,map,image,torch,silent,buzz}=d
    if(borrowed){out[id]={id,color,background,app:'Guest',screen:'Personal apps locked',torch,on:d.on,battery:Math.ceil(d.battery),time:clockText(s)};continue}
    const displayed=rows?.map(r=>{
      if(!r.mine)return r
      const m=s.messages.findLast(t=>t.id===r.id)
      return {...r,seen:!!m?.to.every(k=>Object.hasOwn(m.read,k))}
    })
    out[id]={id,color,faceDown:d.faceDown,background,app,screen,rows:displayed,chat,map,image,torch,silent,buzz,
      on:d.on&&d.battery>0,battery:Math.ceil(d.battery),charge:!!d.charge,time:clockText(s),
      ringing:c?.ringing.includes(d.owner)?c.from:'',count:unread(s,d.owner).length}
  }
  return out
}
const W=392,H=828,ink='#112e2e',teal='#074946',paper='#faf8f3'
const icons=[
  ['Messages','M4 4H24V18H14L7 23V18H4ZM9 10H19'],
  ['Contacts','M5 24Q5 16 14 16T23 24M19 8A5 5 0 1 1 9 8A5 5 0 1 1 19 8'],
  ['Camera','M3 8H9L11 5H17L19 8H25V23H3ZM19 15A5 5 0 1 1 9 15A5 5 0 1 1 19 15'],
  ['Album','M4 4H24V24H4ZM4 21L11 13L16 18L20 15L24 19M18 9H19'],
  ['Clock','M25 14A11 11 0 1 1 3 14A11 11 0 1 1 25 14M14 7V14L19 17'],
  ['Notes','M5 3H23V19L18 24H5ZM10 9H18M10 14H16M18 24V19H23'],
  ['Map','M3 6L10 3L18 6L25 3V22L18 25L10 22L3 25ZM10 3V22M18 6V25'],
  ['Music','M10 20V7L23 4V17M10 20A4 3 0 1 1 2 20A4 3 0 1 1 10 20M23 17A4 3 0 1 1 15 17A4 3 0 1 1 23 17'],
  ['World','M3 8L14 2L25 8V20L14 26L3 20ZM3 8L14 14L25 8M14 14V26'],
  ['Weather','M8 21C0 21 0 11 8 12C10 3 22 5 21 13C27 13 27 21 21 21Z'],
  ['Games','M7 8H21Q25 8 26 21Q26 26 19 19H9Q2 26 2 21Q3 8 7 8ZM7 14H13M10 11V17M18 13H19M21 16H22'],
  ['Calc','M5 2H23V26H5ZM9 7H19M10 14H11M17 14H18M10 20H11M17 20H18'],
  ['Calendar','M4 6H24V24H4ZM4 12H24M9 3V9M19 3V9M10 17H11M17 17H18'],
  ['Torch','M5 7H23L18 14V25H10V14ZM10 14H18M14 2V3M5 2L6 3M23 2L22 3'],
  ['Radio','M3 9H25V24H3ZM5 9L23 2M7 14H20M9 19H10M16 19H21'],
  ['Settings','M25 14A11 11 0 1 1 3 14A11 11 0 1 1 25 14M19 14A5 5 0 1 1 9 14A5 5 0 1 1 19 14']
]
const palettes={lagoon:['#184448','#487e76','#dfa969','#235958','#173d43','#12363b'],dusk:['#44325d','#975779','#f49871','#894d69','#533854','#292238'],sand:['#4e5351','#ad8058','#ffcc89','#a46b4c','#644839','#362f2a']}
function wallpaper(g,theme){
  const c=palettes[theme]||palettes.lagoon,sky=g.createLinearGradient(0,0,0,430)
  sky.addColorStop(0,c[0]);sky.addColorStop(.66,c[1]);sky.addColorStop(1,c[2])
  g.fillStyle=sky;g.fillRect(0,0,W,H)
  g.fillStyle='#ffe9c2';g.beginPath();g.arc(302,245,47,0,Math.PI*2);g.fill()
  for(let k=0;k<3;k++){
    g.fillStyle=c[k+3];g.beginPath();g.moveTo(0,H)
    for(let x=0;x<=W;x+=2)g.lineTo(x,305+k*55+47*Math.sin(x*.013+k*3)+9*Math.sin(x*.047+k)+4*Math.sin(x*.11))
    g.lineTo(W,H);g.fill()
  }
}
function wrap(g,text,width){
  const lines=[]
  for(const part of String(text||'').split('\n')){
    let line=''
    for(let word of part.split(' ')){
      if(g.measureText(line+' '+word).width>width&&line){lines.push(line);line=''}
      for(const ch of (line?' ':'')+word){
        if(g.measureText(line+ch).width>width){lines.push(line);line=''}
        line+=ch
      }
    }
    lines.push(line)
  }
  return lines
}
export function drawScreen(canvas,d,image){
  if(!canvas.width||canvas.width!==W){canvas.width=W;canvas.height=H}
  const g=canvas.getContext('2d')
  const box=(x,y,w,h,r,c)=>{g.fillStyle=c;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()}
  const text=(str,x,y,size=20,color=ink,weight=500,align='left')=>{
    g.font=weight+' '+size+'px "Segoe UI", sans-serif';g.fillStyle=color;g.textAlign=align;g.fillText(str,x,y,W-48)
  }
  const line=(path,x,y,scale,color,width=2)=>{
    g.save();g.translate(x,y);g.scale(scale,scale);g.strokeStyle=color;g.lineWidth=width;g.lineJoin=g.lineCap='round';g.stroke(new Path2D(path));g.restore()
  }
  g.fillStyle=d.on?paper:'#0a1116';g.fillRect(0,0,W,H)
  if(!d.on)return
  const isHome=d.app==='Home',fg=isHome?'white':ink
  if(isHome){
    wallpaper(g,d.background)
    text(d.time,24,150,80,'white',350)
    text(d.ringing?'Call from '+d.ringing:d.count?d.count+' unread':'Today',30,190,23,'#f1f7eb')
    icons.forEach(([label,path],i)=>{
      const x=53+95*(i%4),y=386+104*Math.floor(i/4)
      box(x-29,y-29,58,58,18,i%5===0?'#f7cf9e':'#e6f1e9')
      line(path,x-17,y-17,1.2,ink,1.9)
      text(label,x,y+51,16,'white',550,'center')
      if(!i&&d.count){box(x+14,y-37,26,26,13,'#b73e32');text(d.count,x+27,y-18,15,'white',700,'center')}
    })
  }else{
    line('M15 3L4 14L15 25',19,77,1.1,teal,2.6)
    const chat=d.rows&&d.app==='Messages'
    if(chat){
      box(59,62,55,55,28,'#cce1d9')
      text(d.chat.slice(0,1),87,99,24,teal,650,'center')
      text(d.chat.slice(0,15),127,99,24,ink,650)
      line('M4 4L9 3L12 10L9 13Q11 18 16 20L19 17L26 20L25 25Q12 29 4 12Z',329,74,1,teal,2.5)
    }else text(d.app,58,103,32,ink,680)
    box(0,139,W,1,0,'#d8ded8')
    if(chat){
      let y=168
      const bubbles=d.rows.map(r=>{
        g.font='500 25px "Segoe UI", sans-serif'
        const lines=wrap(g,r.text||(r.picture?'Photo':''),266).slice(0,5)
        return {...r,lines,h:46+lines.length*31,w:Math.max(135,Math.max(...lines.map(t=>g.measureText(t).width))+38)}
      })
      let room=560-(image?186:0)
      for(let i=bubbles.length-1;i>=0;i--)if((room-=bubbles[i].h+15)<0){bubbles.splice(0,i+1);break}
      for(const b of bubbles){
        const x=b.mine?W-21-b.w:21
        box(x,y,b.w,b.h,22,b.mine?teal:'#e9e6df')
        b.lines.forEach((l,i)=>text(l,x+18,y+32+i*31,25,b.mine?'#fff':ink))
        text((!b.mine&&d.chat.includes(',')?b.who+'  ':'')+(b.clock||'')+(b.mine?(b.seen?'  ✓✓':'  ✓'):''),x+b.w-16,y+b.h-12,16,b.mine?'#c0e2d8':'#526361',550,'right')
        y+=b.h+15
      }
      if(image)picture(g,image,21,y,288,183)
      box(20,728,352,58,29,'#e7e9e4');text('Message',44,765,20,'#526361')
      line('M4 15L14 5L24 15M14 5V24',315,742,1,teal,2.3)
    }else{
      if(image)picture(g,image,12,161,368,295)
      if(d.map?.length){
        box(18,160,356,290,20,'#dce9df')
        const xs=d.map.map(t=>t.x),zs=d.map.map(t=>t.z)
        const cx=(Math.max(...xs)+Math.min(...xs))/2,cz=(Math.max(...zs)+Math.min(...zs))/2
        const k=Math.min(25,276/(Math.max(...xs)-Math.min(...xs)),224/(Math.max(...zs)-Math.min(...zs)))
        const X=x=>196+(x-cx)*k,Y=z=>305+(z-cz)*k
        g.save();g.clip()
        const disk=(x,z,r,color)=>{g.fillStyle=color;g.beginPath();g.arc(X(x),Y(z),r*k,0,2*Math.PI);g.fill()}
        disk(0,0,land.edge,'#cbe3cc')
        disk(0,0,land.shell,'#f8f4df')
        for(const pond of ponds)disk(pond.x,pond.z,pond.r,'#83b5d3')
        for(let i=0;i<8;i++)box(44+44*i,160,1,290,0,'#c7dace')
        for(let i=0;i<6;i++)box(18,187+44*i,356,1,0,'#c7dace')
        for(const t of d.map){const x=X(t.x),y=Y(t.z);box(x-7,y-7,14,14,7,teal);text(t.id,x,y-12,16,ink,650,'center')}
        g.restore()
      }
      let y=image||d.map?.length?505:200
      g.font='500 23px "Segoe UI", sans-serif'
      for(const l of wrap(g,d.screen,328)){if(y>770)break;text(l,30,y,23);y+=35}
    }
  }
  text(d.time,28,35,18,fg,650)
  if(d.silent)text('Mute',234,34,15,fg)
  text(d.battery+'%',318,34,17,fg,620,'right')
  box(327,19,34,17,4,fg);box(362,24,3,7,2,fg)
  box(330,22,28,11,2,isHome?'#1c4547':paper);box(330,22,28*d.battery/100,11,2,d.charge?'#31bd7a':fg)
  box(W/2-9,17,18,18,9,'#050b0e');box(W/2-4,22,8,8,4,'#203033')
  box(136,805,120,5,3,fg)
}
function picture(g,img,x,y,w,h){
  const scale=Math.min(w/img.width,h/img.height)
  w=img.width*scale;h=img.height*scale
  g.save();g.beginPath();g.roundRect(x,y,w,h,18);g.clip();g.drawImage(img,x,y,w,h);g.restore()
}
export function screenImage(d){
  if(!d?.on||typeof document==='undefined')return
  const canvas=document.createElement('canvas')
  // Read back at once: main memory, decided by the first context.
  canvas.getContext('2d',{willReadFrequently:true})
  drawScreen(canvas,d)
  return canvas.toDataURL('image/jpeg',.84)
}
