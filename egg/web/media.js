import {inkOpacity} from './strokes.js'
// Deterministic pigment in sheet units. All grain is anchored to the paper,
// so zoom, partial travel and replay don't move flecks under a stroke.
import {travel} from './board.js'
import {length,box} from './strokes.js'

export const bases={whiteboard:'#fafbf8',sketch:'#f4efdf',watercolour:'#f6f1e7',canvas:'#e7ddc7',black:'#22252a',wood:'#c59769',wall:'#d3cec1'}
const rand=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const tau=Math.PI*2,tiles=new Map()
export function drySeconds(tool){return ({watercolour:45,oil:240,acrylic:80,knife:240})[tool]||0}
const canvas=(w,h)=>{if(typeof OffscreenCanvas==='function')return new OffscreenCanvas(w,h);const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function tooth(kind){
  if(tiles.has(kind))return tiles.get(kind)
  const n=160,r=rand(8103),c=canvas(n,n),g=c.getContext('2d',{willReadFrequently:true}),im=g.createImageData(n,n)
  const field=Float32Array.from({length:n*n},()=>r()-.5)
  const get=(x,y)=>field[(x+n)%n+((y+n)%n)*n]
  for(let i=0;i<n*n;i++){
    const x=i%n,y=i/n|0,h=field[i],v=get(x-1,y)+get(x,y-1)-get(x+1,y)-get(x,y+1)
    let val=kind==='canvas'?(.65*Math.sin(x*tau/5)+.75*Math.sin(y*tau/5)+.32*Math.cos((x+y)*tau/10)+h*.7)*15:
      kind==='wood'?Math.sin(tau*(y/8+.36*Math.sin(tau*x/n)+.23*Math.cos(tau*y/40)))*9+h*10:
      (h+.64*v+.28*(get(x-2,y)+get(x-1,y-1)-get(x+2,y)))*({wall:21,watercolour:15,sketch:7,black:9}[kind]||4)
    if(['watercolour','wall','sketch'].includes(kind)){
      const wave=(x,y)=>get(Math.floor((x+n)/4),Math.floor((y+n)/4))
      val+=((wave(x,y)+wave(x+1,y+1)+wave(x+2,y+2))*.34)*(kind==='sketch'?8:16)
    }
    const k=i*4,white=val>0
    im.data[k]=im.data[k+1]=im.data[k+2]=white?255:0
    im.data[k+3]=Math.abs(val)*(white?2:1)
  }
  g.putImageData(im,0,0)
  tiles.set(kind,c)
  return c
}
function grain(g,kind){
  const pattern=g.createPattern(tooth(kind),'repeat')
  const scale=kind==='canvas'?.092:kind==='wood'?.19:.123
  pattern.setTransform(new DOMMatrix().scale(scale))
  return pattern
}
export function ground(g,paper){
  g.fillStyle=bases[paper]||bases.whiteboard;g.fillRect(0,0,150,100)
  if(paper!=='whiteboard'){g.fillStyle=grain(g,paper);g.fillRect(0,0,150,100)}
}
function outline(paths,close=false){
  const p=new Path2D()
  for(const line of paths){
    if(!line.length)continue
    p.moveTo(...line[0])
    for(let i=1;i<line.length;i++)p.lineTo(...line[i])
    if(close)p.closePath()
  }
  return p
}
function sample(path,m,whole,step){
  const out=[],total=length(whole)||1,[start,end]=m.pressure
  let at=0
  const put=(x,y,cos,sin,s)=>out.push({x,y,cos,sin,r:m.width*.5*(start+(end-start)*Math.min(1,s/total))})
  if(path.length===1){put(...path[0],1,0,0);return out}
  for(let i=1;i<path.length;i++){
    const [x,y]=path[i-1],dx=path[i][0]-x,dy=path[i][1]-y,d=Math.hypot(dx,dy)
    if(!d)continue
    const n=Math.min(850,Math.max(1,Math.ceil(d/step)))
    for(let k=0;k<n;k++)put(x+dx*k/n,y+dy*k/n,dx/d,dy/d,at+d*k/n)
    at+=d
    if(i===path.length-1)put(...path[i],dx/d,dy/d,at)
  }
  return out
}
const offset=(p,k,slip=0)=>[p.x-p.sin*p.r*k+p.cos*slip,p.y+p.cos*p.r*k+p.sin*slip]
// Variable pressure without translucent discs accumulating at joins.
function ribbon(samples,rough,r,flat){
  const path=new Path2D(),a=samples[0],b=samples.at(-1)
  if(!a)return path
  let edge=0
  for(const sign of [-1,1]){
    for(let j=0;j<samples.length;j++){
      const i=sign===-1?j:samples.length-1-j,p=samples[i]
      edge=.7*edge+(r()-.5)*rough
      const point=offset(p,sign*(1+edge))
      if(!j&&sign===-1)path.moveTo(...point)
      else path.lineTo(...point)
    }
    const t=sign===-1?b:a
    if(rough>0){
      const n=Math.min(108,Math.ceil(9+t.r*14))
      let drift=0
      for(let i=0;i<=n;i++){
        const angle=i*Math.PI/n
        drift=.84*drift+(r()-.5)*.092
        const end=flat?.065:.38
        path.lineTo(...offset(t,sign*Math.cos(angle),-sign*t.r*(Math.sin(angle)*end+drift)))
      }
    }else if(!flat){
      const alpha=Math.atan2(t.sin,t.cos)+sign*Math.PI/2
      path.arc(t.x,t.y,t.r,alpha,alpha+Math.PI)
    }
  }
  path.closePath()
  return path
}
function paint(g,m,path,color,alpha=1,rule='nonzero'){
  g.globalAlpha=m.opacity*alpha;g.fillStyle=color;g.fill(path,rule)
}
function stroke(g,m,path,color,w,alpha=1){
  if(w<=0)return
  g.globalAlpha=m.opacity*alpha;g.strokeStyle=color;g.lineWidth=w;g.stroke(path)
}
function hair(g,m,samples,r,oil){
  const count=Math.min(51,Math.ceil(7+m.width*4)),step=Math.max(1,Math.floor(samples.length/54))
  g.lineJoin='bevel'
  for(let j=0;j<count;j++){
    const path=new Path2D(),u=2*r()-1,v=(r()-.5)*.5*m.width
    const start=Math.floor(r()**2*samples.length*.48),stop=samples.length-Math.floor(r()**2*samples.length*.44)
    let noise=0
    for(let i=start;i<stop;i+=step){
      const p=samples[i]
      noise=noise*.83+(r()-.5)*.034
      const k=u+noise+(r()-.5)*.015
      const xy=offset(p,k,v*(.23+.77*Math.abs(2*i/samples.length-1)**8))
      if(i===start)path.moveTo(...xy)
      else path.lineTo(...xy)
    }
    const thick=r()**2*.29+.024
    if(oil){
      stroke(g,m,path,'#241a16',thick*2.3,.1+r()*.24)
      g.save();g.translate(0,-thick*.85);stroke(g,m,path,'#fffdeb',thick*.56,.08+r()*.27);g.restore()
    }else stroke(g,m,path,m.color,thick,.1+r()*.34)
  }
}
function scatter(g,m,spine,r,spray){
  const color=m.color,steps=Math.min(4800,Math.ceil((spine.length+2)*m.width*(spray?5:2)))
  for(let pass=0;pass<3;pass++){
    const p=new Path2D()
    for(let i=pass;i<steps;i+=3){
      const t=spine[Math.floor(r()*spine.length)]
      const k=spray?(r()+r()+r()-1.5)*1.48:(r()-.5)*2.28
      const [x,y]=offset(t,k,(r()-.5)*t.r*(spray?1.7:.68))
      const q=(.025+r()**2*.13)*(pass===0?1.3:.69)
      p.moveTo(x+q,y);p.arc(x,y,q,0,tau)
    }
    paint(g,m,p,color,[.26,.5,.85][pass])
  }
}
function deposit(g,m,path,color,wet,bounds,rule='nonzero'){
  const water=m.tool==='watercolour'
  const oil=['oil','knife','acrylic'].includes(m.tool)
  paint(g,m,path,color,water?.51:oil?.94:1,rule)
  if(!water&&!oil)return
  g.save();g.clip(path,rule)
  for(const prev of wet){
    const age=m.at-prev.at
    if(age<0||age>=prev.dry||prev.side!==m.side||prev.water!==water)continue
    const part=1-age/prev.dry
    paint(g,m,prev.path,prev.color,part*(water?.23:.39),prev.rule)
    stroke(g,m,prev.path,prev.color,.46,part*.16)
  }
  if(water){
    const [x,y,w,h]=bounds
    const wash=g.createLinearGradient(x,y,x+w*.16,y+h)
    wash.addColorStop(0,'#ffffff72');wash.addColorStop(.48,'#ffffff0c');wash.addColorStop(.92,color+'74');wash.addColorStop(1,color+'a6')
    paint(g,m,path,wash,.92,rule)
    stroke(g,m,path,color,Math.min(.64,m.width*.105),.37)
    stroke(g,m,path,color,.093,.48)
    // Soft blooms at several lengths, and darker particles in the paper tooth.
    const r=rand((m.id||7)*211)
    for(let j=0;j<36;j++){
      const u=r()*150,v=y+r()*h,d=.4+r()**2*7
      const wash=g.createRadialGradient(u,v,0,u,v,d),stain=r()>.48?'#fffdf5':color
      wash.addColorStop(0,stain+'7a');wash.addColorStop(.87,stain+'35');wash.addColorStop(1,stain+'00')
      g.fillStyle=wash;g.globalAlpha=m.opacity*.55;g.fillRect(u-d,v-d,2*d,2*d)
    }
    paint(g,m,path,grain(g,'wall'),.98,rule)
    stroke(g,m,path,color,.27,.19)
  }
  g.restore()
  wet.push({path,color,water,rule,at:m.at,side:m.side,dry:drySeconds(m.tool)})
  if(wet.length>24)wet.shift()
}
function mark(g,m,path,all,r,wet){
  if(!path.length)return
  const {tool,color,width:w,pressure:[p,q]}=m
  if(tool==='ink'&&p===q&&path.length>1){
    stroke(g,m,outline([path]),color,w*p);return
  }
  const dust=['chalk','pencil','hard','soft','charcoal','pastel'].includes(tool)
  const oil=['oil','acrylic','knife'].includes(tool),water=tool==='watercolour'
  const samples=sample(path,m,all,dust||water?.135:oil?.26:.6)
  if(!samples.length)return
  const tooth=({hard:.026,pencil:.056,soft:.088,charcoal:.19,pastel:.12,chalk:.17})[tool]
  const shape=ribbon(samples,water?.078:dust?tooth:oil?.05:0,r,oil||tool==='marker')
  if(tool==='spray')return scatter(g,m,samples,r,true)
  if(tool==='eraser'){
    g.save();g.clip(shape);g.globalAlpha=m.opacity
    if(m.place==='floor'){g.globalCompositeOperation='destination-out';g.fillStyle='#000';g.fillRect(0,0,150,100)}
    else ground(g,m.paper)
    g.restore();return
  }
  if(tool==='smudge'){
    g.save();g.clip(shape);g.globalAlpha=m.opacity*.32
    const t=g.getTransform(),p=samples[0],d=Math.min(2,w*.24)
    g.resetTransform()
    for(let i=1;i<=3;i++)g.drawImage(g.canvas,t.a*p.cos*d*i/3,t.d*p.sin*d*i/3)
    g.restore();return
  }
  if(tool==='neon'){
    const spine=outline([path])
    for(let i=18;i>0;i--)stroke(g,m,spine,color,w*(1+i*.16),.12*Math.exp(-i*.19))
    paint(g,m,shape,color);paint(g,m,ribbon(samples.map(p=>({...p,r:p.r*.33})),0,r,false),'#fffefb',.91);return
  }
  if(dust){
    const a={chalk:.57,pencil:.43,hard:.31,soft:.64,charcoal:.74,pastel:.83}[tool]
    paint(g,m,shape,color,a)
    hair(g,m,samples,r,false)
    if(tool!=='hard')scatter(g,{...m,opacity:m.opacity*(tool==='pencil'?.37:1)},samples,r,false)
    g.save();g.clip(shape)
    paint(g,m,shape,grain(g,'wall'),1)
    const bits=new Path2D()
    for(let i=0,n=Math.min(4400,samples.length*w*2.2);i<n;i++){
      const t=samples[Math.floor(r()*samples.length)],[x,y]=offset(t,2*r()-1),rad=.03+r()**2*.15
      bits.rect(x,y,rad*1.6,rad)
    }
    paint(g,m,bits,bases[m.paper],({hard:.17,pencil:.34,soft:.28,pastel:.4,chalk:.78,charcoal:.62})[tool])
    g.restore();return
  }
  if(water){
    for(let i=0;i<samples.length;i+=7){
      if(r()>.09)continue
      const t=samples[i],[x,y]=offset(t,t.cos>0?1:-1)
      const radius=Math.min(.53,t.r*.095)*(.35+r()*.68)
      shape.moveTo(x+radius*2,y-radius*.75)
      shape.quadraticCurveTo(x,y+radius*(1.3+r()*2.3),x-radius*1.7,y-radius*.75)
      shape.closePath()
    }
  }
  const ys=samples.map(p=>p.y),y=Math.min(...ys)-w*.5
  deposit(g,m,shape,color,wet,[samples[0].x,y,w,Math.max(...ys)-y+w*.5])
  if(oil){
    if(tool==='knife'){
      g.save();g.clip(shape)
      const bevel=new Path2D()
      samples.forEach((p,i)=>{const pt=offset(p,.8+.04*r());if(!i)bevel.moveTo(...pt);else bevel.lineTo(...pt)})
      stroke(g,m,bevel,'#372114',w*.18,.28)
      g.translate(0,-w*.06);stroke(g,m,bevel,'#fff8db',w*.062,.54)
      stroke(g,m,shape,'#fff5d4',.27,.52);g.restore()
    }else{
      g.save();g.clip(shape)
      stroke(g,m,shape,'#332416',.49,.49)
      g.translate(.03,-.21);stroke(g,m,shape,'#f7ecc8',.18,.37);g.restore()
      hair(g,m,samples,r,true)
      paint(g,m,shape,grain(g,'canvas'),.37)
    }
  }
  if(tool==='marker')stroke(g,m,shape,color,.1,.6)
}
// A broad brush may cover a closed area, but the deposit keeps the
// material's tooth. Its reveal still follows the individual motor sweeps.
function cover(g,m,area,wet,r){
  const [x,y,right,bottom]=box(m.shape),w=right-x,h=bottom-y
  const density={hard:.33,pencil:.5,soft:.65,pastel:.85,charcoal:.77,chalk:.68,spray:.4}[m.tool]
  g.save();g.clip(area,'evenodd')
  if(density){
    paint(g,m,area,m.fill,density,'evenodd')
    paint(g,m,area,grain(g,'wall'),.91,'evenodd')
    const bits=new Path2D()
    for(let j=0,n=Math.min(7500,w*h*2.6);j<n;j++)bits.rect(x+r()*w,y+r()*h,.06+r()*.16,.04+r()*.09)
    paint(g,m,bits,m.fill,.77)
  }else{
    deposit(g,m,area,m.fill,wet,[x,y,w,h],'evenodd')
    if(['oil','acrylic','knife'].includes(m.tool)){
      const ridges=new Path2D()
      for(let j=0,n=Math.min(190,h*3);j<n;j++){
        const t=y+h*r(),u=x+w*r()*.35
        ridges.moveTo(u,t)
        ridges.quadraticCurveTo(x+w*.5,t+.7*(r()-.5),right-w*r()*.35,t+.28*(r()-.5))
      }
      stroke(g,m,ridges,'#2e221b',.13,.19)
      g.translate(0,-.09);stroke(g,m,ridges,'#fffaef',.065,.21)
    }
  }
  g.restore()
}
export function lay(g,m,wet){
  const opacity=inkOpacity(m.opacity)*(m.layer==='guide'?.23:1)
  if(!opacity)return
  if(m.opacity!==opacity)m={...m,opacity}
  g.save();g.beginPath();g.rect(0,0,150,100);g.clip()
  g.lineCap='round';g.lineJoin='round'
  const {paths,rows}=travel(m),[row,index,x,y]=m.trace||[paths.length]
  const visible=paths.slice(0,row)
  if(m.trace)visible.push([...paths[row].slice(0,index),[x,y]])
  const r=rand((m.id||1)*35729)
  if(m.fill){
    const area=outline(m.shape,true),fill=visible.slice(0,rows)
    g.save()
    if(m.pattern==='solid'){
      if(row<rows){
        const mask=new Path2D(),half=Math.max(.91,m.width*.44)
        for(const p of fill){
          const [x,y]=p[0],b=p.at(-1)[0]
          mask.rect(Math.min(x,b)-half,y-half,Math.abs(b-x)+2*half,2*half)
        }
        g.clip(mask)
      }
      cover(g,m,area,wet,r)
    }else{
      g.clip(area,'evenodd')
      if(m.pattern==='dots'){
        const dots=new Path2D()
        for(const [[x,y]] of fill){dots.moveTo(x+m.width/2,y);dots.arc(x,y,m.width/2,0,tau)}
        paint(g,m,dots,m.fill)
      }else stroke(g,m,outline(fill),m.fill,m.width)
    }
    g.restore()
  }
  for(let i=rows;i<visible.length;i++)mark(g,m,visible[i],paths[i],r,wet)
  g.restore()
}
