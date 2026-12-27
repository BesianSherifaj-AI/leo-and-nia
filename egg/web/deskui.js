export const colors={ink:'#ecf3f5',muted:'#abc1bb',accent:'#92e0bb',warm:'#ffca87',bg:'#13221f',panel:'#203530',line:'#3b534d',error:'#ff947f',blue:'#94caff'}
export function drawingKit(g){
  const c=colors
  const text=(v,x,y,size=30,color=c.ink,o={})=>{
    g.font=(o.weight||500)+' '+size+'px '+(o.mono?'Consolas, monospace':'"Segoe UI", sans-serif')
    g.textAlign=o.align||'left';g.textBaseline='alphabetic';g.fillStyle=color
    g.fillText(String(v??''),x,y,o.max||o.width||3000)
  }
  const panel=(x,y,w,h,fill=c.panel,r=14,stroke=null)=>{
    g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=fill;g.fill()
    if(stroke){g.strokeStyle=stroke;g.lineWidth=2;g.stroke()}
  }
  function list(rows,x,y,w,h=50,selected=-1){
    rows.forEach((s,i)=>{
      if(i===selected)panel(x,y+i*h,w,h-3,'#23494b',9)
      text(s,x+16,y+(i+.68)*h,Math.min(30,h*.55),i===selected?c.accent:c.ink,{max:w-30})
    })
  }
  function code(line,x,y,size=30,max=1200){
    const unit=size*.55
    g.save();g.beginPath();g.rect(x,y-size,max,size*1.4);g.clip()
    for(const token of line.match(/#.*|"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|\b(?:def|if|else|class|elif|for|in|or|and|pass|while|try|except|finally|with|raise|global|from|import|as|not|return|lambda|break|continue|assert)\b|\b\d+(?:\.\d+)?|\w+(?=\()|\s+|\w+|./g)||[]){
      const color=token[0]==='#'?'#8ba19e':/^['"]/.test(token)?c.accent:/^\d/.test(token)?c.warm:/^(def|if|else|elif|while|for|class|pass|in|and|or|not|break|continue|return|lambda|global|assert|try|with|except|raise|import|from|as)$/.test(token)?'#dcb3ff':/^(screen|sound|print|range|len|math|key|True|False|None|self)$/.test(token)?c.blue:c.ink
      text(token,x,y,size,color,{mono:true});x+=token.length*unit
    }
    g.restore()
  }
  function view3d(x,y,w,h,paint){
    g.save()
    try{g.beginPath();g.rect(x,y,w,h);g.clip();g.translate(x,y);return paint(g,w,h)}
    finally{g.restore()}
  }
  function plot(values,x,y,w,h,color=c.accent){
    const pts=values.map((v,i)=>Array.isArray(v)?v:[i,v]).filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b))
    if(!pts.length)return
    const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),a=Math.min(...xs),b=Math.max(...xs),lo=Math.min(...ys),hi=Math.max(...ys)
    const X=v=>x+(v-a)*w/(b-a||1),Y=v=>y+h-(v-lo)*h/(hi-lo||1)
    g.beginPath()
    for(let j=0;j<=8;j++){g.moveTo(x+j*w/8,y);g.lineTo(x+j*w/8,y+h);g.moveTo(x,y+j*h/8);g.lineTo(x+w,y+j*h/8)}
    g.lineWidth=1;g.strokeStyle=c.line;g.stroke()
    g.beginPath();let last
    for(const [u,v] of pts){if(last!==undefined&&u-last>1.75*(b-a)/Math.max(1,pts.length-1))g.moveTo(X(u),Y(v));else g.lineTo(X(u),Y(v));last=u}
    g.lineWidth=4;g.strokeStyle=color;g.stroke()
  }
  function roll(notes,x,y,w,h,beats=16,low=36,high=84){
    view3d(x,y,w,h,()=>{
      const row=h/(high-low+1),u=w/beats
      panel(0,0,w,h,c.bg,0)
      for(let i=low;i<=high;i++)if([1,3,6,8,10].includes(i%12))panel(0,(high-i)*row,w,row,c.panel,0)
      for(let i=0;i<beats;i++)panel(i*u,0,i%4?1:3,h,c.line,0)
      for(const n of notes)panel(n.at*u,(high-n.pitch)*row,Math.max(1,u*n.duration-2),Math.max(1,row-1),n.color||c.accent,3)
    })
  }
  return {colors,text,panel,list,code,view3d,plot,roll}
}
