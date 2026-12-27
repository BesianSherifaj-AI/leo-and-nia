const pi=Math.PI,sin=Math.sin,cos=Math.cos
export function* pad(g,game){
  const c=g.canvas.width,u=c/10
  g.save();g.translate(c/2,c/2);g.scale(u,u)
  const gradient=g.createRadialGradient(0,-1,.1,0,0,5)
  gradient.addColorStop(0,'#39767a');gradient.addColorStop(.82,'#23535c');gradient.addColorStop(.84,'#1a414b');gradient.addColorStop(1,'#162931')
  g.fillStyle=gradient;g.fillRect(-5,-5,10,10)
  function line(color,width,...points){
    g.beginPath();g.strokeStyle=color;g.lineWidth=width
    for(const p of points)if(p.length===3)g.arc(...p,0,2*pi);else g.lineTo(...p)
    g.stroke()
  }
  for(let i=-5;i<6;i++){
    line('#132d383f',.012,[i,-5],[i,5])
    line('#9ad0ca27',.012,[-5,i],[5,i])
  }
  const white='#e9e1bf'
  line(white,.042,[0,0,4.18]);line('#91bfb6',.012,[0,0,4.29])
  line(white,.025,[0,0,.85]);line(white,.04,[0,0,4.91])
  for(let i=0;i<24;i++){
    const a=pi*i/12,r=4.38
    line(white,.014,[4.32*sin(a),4.32*cos(a)],[r*sin(a),r*cos(a)])
  }
  for(const i of [-1,1]){
    const color=i<0?'#60daf1':'#ff845b'
    line(color,.08,[i*1.36,-.45],[i*1.36,.45])
    if(['football','basketball','tennis'].includes(game)){
      line(white,.036,[0,-2.4],[i*3.8,-2.4],[i*3.8,2.4],[0,2.4],[0,-2.4])
      line(white,.024,[i*3.8,-1.15],[i*2,-1.15],[i*2,1.15],[i*3.8,1.15])
    }
  }
  g.restore()
  const data=g.getImageData(0,0,c,c),d=data.data
  let seed=4
  for(let i=0;i<d.length;i+=4){
    seed=Math.imul(1664525,seed)+1013904223|0
    const v=(seed>>27)*.56
    d[i]+=v;d[i+1]+=v;d[i+2]+=v
    if(i&&i%(4*8192)===0)yield
  }
  g.putImageData(data,0,0)
}

// Run the same painter in either context. Only the finished pad crosses
// the worker boundary, so a change of sport cannot show a partial repaint.
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=({data:{game,size}})=>{
    const canvas=new OffscreenCanvas(size,size)
    const g=canvas.getContext('2d',{willReadFrequently:true})
    for(const step of pad(g,game)){}
    const image=canvas.transferToImageBitmap()
    self.postMessage(image,[image])
  }
}
