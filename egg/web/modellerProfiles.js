import {add,sub,mul,cross,dot,unit,vec,num,fail} from './modellerMesh.js'

export function count(x,lo,hi){
  if(!Number.isInteger(x))fail('Use a whole number.')
  return num(x,lo,hi)
}
const point=p=>vec(p,2)
export function outline(points){
  count(points?.length,3,256)
  const ring=points.map(point)
  if(ring[0].join()===ring.at(-1).join())ring.pop()
  const area=ring.reduce((v,[x,y],i)=>{const [a,b]=ring[(i+1)%ring.length];return v+x*b-a*y},0)
  if(Math.abs(area)<1e-6)fail('The outline has no area. Check crossing lines.')
  return area>0?ring:ring.reverse()
}
export function loft(lib,sections){
  count(sections?.length,2,128)
  const n=count(sections[0]?.length,3,128),p=[],ix=[]
  if(n*sections.length>9000)fail('Use fewer loft sections.')
  for(const ring of sections){
    if(ring.length!==n)fail('Each section needs the same point count.')
    for(const v of ring)p.push(...vec(v))
  }
  for(let k=1;k<sections.length;k++)for(let i=0;i<n;i++){
    const a=(k-1)*n+i,b=(k-1)*n+(i+1)%n
    ix.push(a,b,b+n,a,b+n,a+n)
  }
  for(const end of [0,sections.length-1]){
    const ring=sections[end],u=unit(sub(ring[1],ring[0]))
    const normal=unit(ring.reduce((s,v,i)=>add(s,cross(v,ring[(i+1)%n])),[0,0,0])),v=cross(normal,u)
    const tri=lib.triangulate([ring.map(q=>[dot(q,u),dot(q,v)])])
    for(const t of tri)ix.push(...(end?t:t.slice().reverse()).map(j=>j+end*n))
  }
  let volume=0
  const at=i=>p.slice(i*3,i*3+3)
  for(let i=0;i<ix.length;i+=3)volume+=dot(at(ix[i]),cross(at(ix[i+1]),at(ix[i+2])))
  if(volume<0)ix.reverse()
  return fromMesh(lib,p,ix)
}
export function fromMesh(lib,p,ix){
  const mesh=new lib.Mesh({numProp:3,vertProperties:new Float32Array(p),triVerts:new Uint32Array(ix)})
  mesh.merge()
  return new lib.Manifold(mesh)
}
// Parallel transport keeps the seam on one side even around a vertical tangent.
export function sweep(lib,profile,path){
  count(path?.length,2,128)
  const line=path.map(p=>vec(p)),ring=outline(profile)
  let u
  return loft(lib,line.map((o,i)=>{
    const t=unit(sub(line[Math.min(i+1,line.length-1)],line[Math.max(0,i-1)]))
    u=unit(cross(u?cross(t,u):Math.abs(t[1])<.95?[0,1,0]:[0,0,1],t))
    if(dot(u,u)<.9)fail('Sweep turns back on itself. Separate the path points.')
    const v=cross(t,u)
    return ring.map(([x,y])=>add(o,add(mul(u,x),mul(v,y))))
  }))
}
export function relief(lib,rows,width,depth,height,base){
  const h=count(rows?.length,2,70),w=count(rows[0]?.length,2,70),p=[],ix=[]
  for(const y of [1,0])for(let j=0;j<h;j++){
    if(rows[j].length!==w)fail('Height rows must match.')
    for(let i=0;i<w;i++)p.push(width*(i/(w-1)-.5),y*(base+height*num(rows[j][i],0,1)),depth*(j/(h-1)-.5))
  }
  const n=w*h
  for(let j=1;j<h;j++)for(let i=1;i<w;i++){
    const a=(j-1)*w+i-1,b=a+1,c=b+w,d=a+w
    ix.push(a,d,c,a,c,b,n+a,n+b,n+c,n+a,n+c,n+d)
  }
  const wall=(a,b)=>ix.push(a,b,b+n,a,b+n,a+n)
  for(let i=1;i<w;i++){wall(i-1,i);wall(n-i,n-i-1)}
  for(let i=1;i<h;i++){wall(i*w,(i-1)*w);wall(i*w-1,(i+1)*w-1)}
  return fromMesh(lib,p,ix)
}
export function lettering(lib,s,height,depth){
  if(typeof s!=='string'||!s.trim()||s.length>32)fail('Text needs 1 to 32 characters.')
  const canvas=new OffscreenCanvas(1024,62),ctx=canvas.getContext('2d')
  ctx.font='bold 48px sans-serif'
  const w=Math.ceil(ctx.measureText(s).width)+4
  if(w>1024)fail('Use a shorter line of text.')
  ctx.fillText(s,2,47)
  const data=ctx.getImageData(0,0,w,62).data,boxes=[]
  for(let j=0;j<62;j++)for(let i=0;i<w;i++)if(data[(j*w+i)*4+3]>127){
    const a=i-w/2,y=31-j
    while(i+1<w&&data[(j*w+i+1)*4+3]>127)i++
    const b=i+1-w/2
    boxes.push([[a,y],[a,y-1],[b,y-1],[b,y]])
  }
  if(!boxes.length||boxes.length>3000)fail('Text is empty or too complex.')
  const shape=new lib.CrossSection(boxes,'NonZero')
  return shape.simplify(.74).scale([height/36,height/36]).extrude(depth,0,0,[1,1],true)
}
