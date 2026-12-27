import {worldLandmarks,ponds,land,surveySpan} from '../places.js'
export function mapDoc(s,focus){
  const points=[...Object.entries(worldLandmarks(s)).map(([name,p])=>({name,x:p.x,z:p.z,kind:'place'})),
    ...(s.grid?.makes||s.makes||[]).filter(m=>m.name).slice(-36).map(m=>({name:m.name,x:m.x/2,z:m.z/2,kind:'build'})),
    ...Object.entries(s.people||{}).filter(([,p])=>!p.away).map(([name,p])=>({name,x:p.x,z:p.z,kind:'person'}))].filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.z))
  const target=focus&&points.find(v=>v.name.toLowerCase()===focus.toLowerCase())
  if(focus&&!target)throw Error('Place missing. Try pond or field.')
  return {points,target,summary:(target?[target]:points).map(p=>p.name+' '+p.x.toFixed(1)+', '+p.z.toFixed(1)).join(' · ')}
}
export default {id:'map',title:'Map',icon:'M',draw(g,a,q,ui){
  const {text,panel,colors:c}=ui
  const target=q.target||{x:0,z:0},scale=q.target?23:890/surveySpan,X=x=>704+(x-target.x)*scale,Y=z=>469+(z-target.z)*scale
  ui.view3d(0,0,1407,938,()=>{
    panel(0,0,1407,938,'#1e3630',0)
    dot(0,0,land.edge*scale,'#28483b')
    const grid=q.target?5:25
    for(let i=-10;i<11;i++){panel(704+i*grid*scale,0,1,938,'#406355',0);panel(0,469+i*grid*scale,1407,1,'#406355',0)}
    function dot(x,z,r,color){
      g.beginPath();g.arc(X(x),Y(z),r,0,2*Math.PI);g.fillStyle=color;g.fill()
    }
    dot(0,0,land.shell*scale,'#bfc7af');dot(0,0,land.inner*scale,'#536b61')
    for(const pond of ponds)dot(pond.x,pond.z,pond.r*scale,'#4d8ba1')
    const used=[]
    for(const p of q.points){
      const color=p.kind==='person'?c.warm:p.kind==='place'?c.ink:c.accent
      if(p.name!==q.target?.name&&['red goal','blue goal','door','stage'].includes(p.name))continue
      dot(p.x,p.z,p.kind==='person'?10:6,color)
      const left=!q.target&&p.x<0,offset=p.kind==='person'?58:15
      const x=X(p.x)+(left?-offset:offset),base=Y(p.z)-16
      const start=left?x-170:x
      const y=[0,-50,50,-100,100,-150,150].map(d=>base+d).find(v=>v>32&&v<930&&!used.some(t=>Math.abs(t.y-v)<37&&Math.abs(t.x-start)<170))
      if(y===undefined)continue
      used.push({x:start,y})
      if(y!==base||p.kind==='person'){g.beginPath();g.moveTo(X(p.x),Y(p.z));g.lineTo(x,y-10);g.strokeStyle=color;g.stroke()}
      text(p.name,x,y,31,color,{weight:650,max:170,align:left?'right':'left'})
    }
    text('↑   N',50,75,35,c.ink);panel(50,870,2*grid*scale,4,c.ink,0);text(2*grid+' m',50,856,26,c.ink)
  })
  text('Land',1464,108,58,c.ink,{weight:600})
  q.points.slice(0,11).forEach((p,i)=>{text(p.name,1464,203+i*61,34,c.ink,{max:215});text(Math.round(p.x)+', '+Math.round(p.z),1869,203+i*61,33,'#bcf5db',{align:'right'})})
},host:{pointer(e,q,send){const p=q.points[Math.floor((e.y-163)/61)];if(e.type==='pointerdown'&&e.x>1420&&p)send('program','app','find '+p.name,'map')}}}
