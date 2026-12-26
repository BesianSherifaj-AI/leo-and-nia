// One view of the shared sheet for the desk, resident and host. Send only
// intentional host ink. Selecting a swatch never moves a resident's hand.
import {paintPage} from '../ink.js'
import {uv} from '../board.js'

const palette=['#24323d','#b4422b','#d99b43','#ddd2bb','#41634d','#1f7c83','#285282','#725578']
const ink='#e8edf2',quiet='#9bafc0',accent='#eebe82'
const ox=370,oy=77,w=1170,h=780
let c,selected=0,size=2,previous,cache
function draw(g,area,doc={},ui){
  const lines=doc.lines||[],m=lines.at(-1)?.[7],layers=['details','main','background','guide']
  const text=(value,x,y,n=28,color=ink,max=292,weight=400)=>ui.text(value,x,y,n,color,{max,weight})
  ui.panel(0,0,area.w,area.h,'#111c29',0)
  ui.panel(34,36,296,area.h-72,'#1a2a39',18)
  ui.panel(1580,36,306,area.h-72,'#1a2a39',18)
  text('Paint',64,104,45,ink,230,600)
  text(m?.paper||'whiteboard',64,150,28,quiet,228)
  text('PIGMENT',64,238,26,accent)
  palette.forEach((color,i)=>{
    const x=88+62*(i%4),y=292+68*Math.floor(i/4)
    g.beginPath();g.arc(x,y,23,0,Math.PI*2);g.fillStyle=color;g.fill()
    if(i===selected){g.lineWidth=3;g.strokeStyle='#fef1d9';g.stroke()}
  })
  text('HOST PEN',64,470,26,accent)
  text(palette[selected],64,523,32)
  text('Width  '+size,64,574,29,quiet)
  ui.panel(54,584,255,72,'#e8e2d6',10)
  g.lineWidth=size*4;g.lineCap='round';g.strokeStyle=palette[selected]
  g.beginPath();g.moveTo(67,627);g.bezierCurveTo(143,562,189,661,276,604);g.stroke()
  text('Wheel to resize',64,816,26,quiet,230)
  text('Drag to draw',64,858,26,quiet,230)
  if(!c){c=document.createElement('canvas');c.width=w;c.height=h}
  if(!cache||cache.lines!==lines||cache.length!==lines.length||cache.last!==lines.at(-1)){
    paintPage(c,lines,{paper:'#fff'})
    cache={lines,length:lines.length,last:lines.at(-1)}
  }
  g.drawImage(c,ox,oy,w,h)
  text('LAYERS',1610,105,26,accent)
  for(let i=0;i<4;i++){
    const name=layers[i],y=134+i*88
    if(m?.layer===name)ui.panel(1599,y,266,72,'#2d4354',11)
    text(name,1616,y+47,29,ink,178)
    text(String(lines.filter(l=>(l[7]?.layer||'main')===name).length),1810,y+47,27,quiet,48)
  }
  text('LAST MARK',1610,572,26,accent)
  text(m?.part||m?.color||'—',1610,624,32,ink,240)
  text(m?.by||'',1610,672,28,quiet,230)
  text(m?.tool||'',1610,721,28,quiet,230)
  text('150 × 100',1610,851,29,quiet)
  if(m?.trace)return {x:ox+w*m.trace[2]/150,y:oy+h*m.trace[3]/100}
}
function pointer(e,doc,send){
  if(e.x<330&&e.down){
    const col=Math.round((e.x-88)/62),row=Math.round((e.y-292)/68)
    if(col>=0&&col<4&&row>=0&&row<2)selected=row*4+col
  }
  const p=[(e.x-ox)*150/w,(e.y-oy)*100/h]
  if(!(e.buttons||e.down)||p[0]<0||p[0]>150||p[1]<0||p[1]>100){previous=null;return}
  const point=uv({},p)
  if(previous)send('board','ink',doc.board||'wall',[previous,point],{width:.0031*size,color:palette[selected]})
  previous=point
}
export default {id:'paint',title:'Paint',icon:'PA',fps:8,draw,
  read(s){return {board:'wall',lines:s.sheets?.wall||s.lines||[]}},
  host:{pointer,key(e){if(e.key==='Escape')previous=null},wheel(e){size=Math.max(1,Math.min(12,size-Math.sign(e.deltaY)))}}}
