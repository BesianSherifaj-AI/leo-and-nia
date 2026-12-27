// Roadside planting, all in one batch. These are low crops, never solid
// scenery. The blades and leaves recede when the ground is put to use.
import * as T from './vendor/three.module.min.js'
import {belt,polar,links,oldLots} from './valley.js'
import {lots,tarn,onArena} from './places.js'

const {sin,cos,PI,hypot}=Math
function random(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}
function seedHeads(){
  const canvas=document.createElement('canvas'),r=random(359)
  canvas.width=1024;canvas.height=512
  const g=canvas.getContext('2d')
  for(let k=0;k<8;k++){
    g.save();g.translate((k%4)*256,(k>>2)*256)
    g.beginPath();g.rect(2,3,252,251);g.clip()
    const flower=k<2,vine=k===2||k===3,brush=k===4||k===5
    function stalk(x,y,u,v,w,c){
      g.lineWidth=w;g.strokeStyle=c;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke()
    }
    function leaf(x,y,w,h,c){
      g.beginPath();g.ellipse(x,y,w,h,r()*3,0,2*PI);g.fillStyle=c;g.fill()
    }
    if(vine){
      stalk(128,257,120,67,9,'#5c432d')
      for(const y of [88,153])stalk(0,y,256,y,1.6,'#776141')
      for(let i=0;i<26;i++)stalk(123,175,8+240*r(),44+r()*96,3,'#5b4836')
    }
    const hue=vine?82:brush?75:k>5?48:90
    for(let i=0;i<(flower?490:brush?240:70);i++){
      const t=r()*2-1,x=128+t*111,h=(.57+.4*r())*(1-t*t*(vine?.14:.5))
      const y=240-h*212,base=vine?177:258,l=20+r()*19
      stalk(128+(x-128)*(vine?.88:.57),base,x,y,vine?3:1.45,'hsl('+hue+',31%,'+l+'%)')
      if(flower){
        const len=13+21*r(),c=['#765792','#8c72b7','#ad92da','#645287','#a193ce'][Math.floor(r()*5)]
        stalk(x,y,x+t*6,y-len,2.6+r(),c)
        for(let m=0;m<6;m++)leaf(x+t*m+r()*4-2,y-m*len/6,1.3,2.8,r()<.23?'#d3b4e8':c)
      }else if(vine||brush){
        for(let j=0;j<(vine?20:7);j++){
          const a=x+r()*30-15,b=y+r()*42-18,light=(230-b)*.09+13+r()*18
          leaf(a,b,4+5*r(),2+3*r(),'hsl('+(hue+r()*21)+','+(vine?45:28)+'%,'+light+'%)')
        }
        if(vine&&i%9===0)for(let j=0;j<11;j++)leaf(x+10*r(),147+j*1.7,2.2,2.5,j%3?'#482c3f':'#634161')
      }else{
        const c=k===6?'#f8e6bc':'#ebb63b'
        if(i%3===0)for(let j=0;j<5;j++)leaf(x+3*cos(j*1.25),y+4*sin(j*1.25),2.2,3.3,c)
        else leaf(x,y,1.8,8,'#c5a066')
      }
    }
    g.restore()
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  return map
}

export function countryside(parent,keep){
  const r=random(940),p=[],uv=[],color=[],ix=[],patches=[]
  const shade=new T.Color()
  function plant(k,x,z,h,w,a){
    if(hypot(x-tarn.x,z-tarn.z)<tarn.r+.8||hypot(x,z)>136)return
    const start=ix.length
    for(let j=0;j<(k>=6?2:3);j++){
      const t=a+j*PI/3+r()*.24,u=cos(t)*w/2,v=sin(t)*w/2
      const b=p.length/3,tip=(r()-.5)*h*.21,H=h*(.9+.15*r())
      p.push(x-u,-.021,z-v,x+u,-.021,z+v,x+u+tip,H,z+v+.025,x-u+tip,H,z-v+.025)
      const U=(k%4)*.25,V=k<4?.5:0
      uv.push(U+.002,V+.006,U+.248,V+.006,U+.248,V+.494,U+.002,V+.494)
      const glow=.8+.36*r()
      for(let i=0;i<4;i++)color.push(...shade.setScalar(glow*(i<2?.57:1)).toArray())
      ix.push(b,b+1,b+2,b+2,b+3,b)
    }
    patches.push({x,z,start,end:ix.length})
  }
  // Cultivated rows have ragged headlands. Some follow a slope, others
  // cut across the track. Alternating crops share the same soil palette.
  for(const [a,side,n,rows,vine] of [[-.42,-1,36,8,0],[.32,1,39,7,1],[1.42,1,28,6,0],
    [2.21,-1,30,6,1],[2.82,1,45,8,0],[-2.63,-1,23,5,0],[-1.72,1,41,9,1],[-1,1,32,5,0]]){
    const [cx,cz]=polar(a,belt(a)+side*7.8),turn=-a+(r()-.5)*.75
    for(let j=0;j<rows;j++){
      const length=n*(.77+r()*.32),offset=(r()-.5)*7
      for(let i=-length/2;i<=length/2;i+=vine?1.13:.71){
        const d=i+offset,e=side*j*(vine?1.83:1.38)+.16*r()+sin(i*.24)*.15
        const x=cx+cos(turn)*d-sin(turn)*e,z=cz+sin(turn)*d+cos(turn)*e
        const fringe=Math.max(0,1-(length/2-Math.abs(i))/3)
        if(Math.abs(hypot(x,z)-belt(Math.atan2(x,z)))<4.35||r()<.035+.26*fringe)continue
        if(!vine&&sin(j*2+i*.38)+cos(i*.76-j*.44)>1.55)continue
        if(fringe>.3)plant(6,x+r()-1,z+r()*.8,.32+r()*.22,.81,turn)
        plant(vine*2+Math.floor(r()*2),x,z,vine?1.39+r()*.32:(.43+r()*.33)*(1-fringe*.36),vine?1.68:1.18,turn)
      }
    }
  }
  for(let i=0;i<1180;i++){
    const a=2*PI*r(),side=r()>.5?1:-1
    if(links.some(t=>Math.abs(Math.atan2(sin(a-t),cos(a-t)))<.052)||Math.abs(a-2*PI+.38)<.055)continue
    const d=belt(a)+side*(3.3+r()*1.75)
    if(sin(a*31)+.6*cos(a*17)>.06)plant(6+(i%2),...polar(a,d),.21+r()*.3,.72+r(),a)
    if(cos(a*18+side)+.57*sin(a*9)>.7)
      plant(4+(i%2),...polar(a,d+1.3*side),.45+r()*1.02,1.4+r(),-a)
    if(i%2===0&&sin(a*11)+cos(a*7)>-.51)
      plant(4+((i>>1)%2),...polar(a,62+sin(a*9)*1.8+r()*2.7),.4+r()*1.3,1.2+r()*1.7,-a)
  }
  // Soft wet margins, with occasional openings down to the water.
  for(let i=0;i<178;i++){
    const a=i*2.4,d=6.7+2.1*r()+.55*sin(a*7)
    if(sin(4*a)+cos(9*a)<-.55)continue
    const x=tarn.x+d*sin(a),z=tarn.z+d*cos(a)
    plant(i%4?6:4,x,z,.23+r()*.53,.8+r(),-a)
  }
  // Thickets run beyond the low outer wall and soften the distant pasture.
  for(let i=0;i<730;i++){
    const a=PI*2*r(),depth=r()*5
    if(sin(9*a)+cos(5*a)+.5*sin(a*31)<-.62)continue
    plant(4+(i%2),...polar(a,130.3+depth),.6+2.8*r(),2.7+3.9*r(),-a)
  }
  const geo=keep(new T.BufferGeometry())
  for(const [name,arr,size] of [['position',p,3],['color',color,3],['uv',uv,2]])geo.setAttribute(name,new T.Float32BufferAttribute(arr,size))
  geo.setIndex(ix)
  const normals=new Float32Array(p.length)
  for(let i=1;i<normals.length;i+=3)normals[i]=1
  geo.setAttribute('normal',new T.BufferAttribute(normals,3))
  const mat=keep(new T.MeshLambertMaterial({map:keep(seedHeads()),alphaTest:.43,vertexColors:true,side:T.DoubleSide}))
  mat.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
  }
  const batch=new T.Mesh(geo,mat)
  batch.receiveShadow=true;parent.add(batch)
  let last
  return (s,wall)=>{
    const key=[s.world?.length,s.world?.at(-1)?.id,s.news?.n,s.thingRev,s.formRev,s.roadRev,s.arenaSite?.x,s.arenaSite?.z].join('/')
    if(last===key)return
    last=key
    const avoid=new Set()
    function clear(x,z,w,d=w){
      for(let u=Math.floor(x-w);u<=x+w;u++)for(let v=Math.floor(z-d);v<=z+d;v++)avoid.add(u*512+v)
    }
    for(const piece of s.world||[]){
      const l=lots[piece.lot]
      if(l&&piece.lot>=oldLots)clear(l.x,l.z,5.6)
    }
    for(const cell in s.blocks){
      const [x,,z]=cell.split(',')
      if(x*x+z*z>116**2)clear(x*.5+.25,z*.5+.25,.8)
    }
    for(const f of s.forms||[])if(hypot(f.x,f.z)>53)clear(f.x,f.z,hypot(f.w||1,f.d||1)/2+.8)
    for(const t of s.things||[])if(t.big&&!t.vehicle&&hypot(t.x,t.z)>52)clear(t.x,t.z,t.big/2+.8)
    for(const road of s.roads||[]){
      if(road.id==='outer'||road.id==='ring')continue
      for(let i=0;i<road.points.length;i++){
        const [x,z]=road.points[i],[u,v]=road.points[i+1]||[x,z],n=Math.max(1,Math.ceil(hypot(x-u,z-v)))
        for(let j=0;j<n;j++)clear(x+(u-x)*j/n,z+(v-z)*j/n,(road.width||1)/2+.7)
      }
    }
    const occupied=(x,z)=>avoid.has(Math.floor(x)*512+Math.floor(z))||onArena(s,x,z,1)
    wall.clearPlots(occupied)
    let count=0
    for(const {x,z,start,end} of patches){
      if(occupied(x,z))continue
      for(let i=start;i<end;i++)geo.index.array[count++]=ix[i]
    }
    geo.setDrawRange(0,count);geo.index.needsUpdate=true
  }
}
