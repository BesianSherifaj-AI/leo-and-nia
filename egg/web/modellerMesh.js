// Local centimetres. Keep indexed, welded topology in saves. Split hard edges only for shading.
export const MAX_TRI=20000
export const sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,s)=>a.map(v=>v*s)
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
export const unit=v=>mul(v,1/(Math.hypot(...v)||1))
export const fail=msg=>{throw Error(msg)}
export const num=(x,min=-5000,max=5000)=>Number.isFinite(x)&&x>=min&&x<=max?x:fail('Expected a number from '+min+' to '+max+'.')
export const vec=(a,n=3)=>Array.isArray(a)&&a.length===n?a.map(x=>num(x)):fail('Expected '+n+' coordinates.')
export const xyz=(p,i)=>[p[i*3],p[i*3+1],p[i*3+2]]
export function bounds(parts){
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x)
  for(const p of parts)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p.lo[i]);hi[i]=Math.max(hi[i],p.hi[i])}
  const size=sub(hi,lo),center=mul(add(lo,hi),.5)
  return {lo,hi,size,center,span:Math.max(...size)}
}
function zip(a){
  let s=''
  const b=new Uint8Array(a.buffer)
  for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192))
  return btoa(s)
}
function unzip(s){
  if(typeof s!=='string'||s.length>180000||s.length%4)fail('Bad mesh data.')
  return new Uint16Array(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer)
}
export function pack(p,ix){
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x)
  if(!p.length||p.length>150000||ix.length>MAX_TRI*3||ix.length%3)fail('Mesh exceeds the triangle limit.')
  for(let i=0;i<p.length;i++){const k=i%3,v=num(p[i]);lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v)}
  const size=sub(hi,lo)
  if(Math.min(...size)<.001)fail('A surface has no thickness.')
  return {lo,hi,p:zip(Uint16Array.from(p,(v,i)=>Math.round(65535*(v-lo[i%3])/size[i%3]))),i:zip(Uint16Array.from(ix))}
}
export function unpack(part){
  const lo=vec(part.lo),s=sub(vec(part.hi),lo),q=unzip(part.p),ix=unzip(part.i)
  if(!q.length||!ix.length||q.length%3||ix.length%3||ix.length>MAX_TRI*3||ix.some(i=>i>=q.length/3))fail('Broken mesh indices.')
  return {p:Float32Array.from(q,(x,i)=>lo[i%3]+x/65535*s[i%3]),ix}
}
// A crease splits the normal fan. Corner angles avoid bias from long, skinny caps.
export function shade(part,far=false){
  const {p,ix}=unpack(far&&part.far||part),faces=[],adj=[],pos=[],norm=[],indices=[]
  for(let i=0;i<ix.length;i+=3){
    const tri=[ix[i],ix[i+1],ix[i+2]],v=tri.map(j=>xyz(p,j)),n=unit(cross(sub(v[1],v[0]),sub(v[2],v[0])))
    faces.push(n)
    for(let k=0;k<3;k++){
      const a=sub(v[(k+1)%3],v[k]),b=sub(v[(k+2)%3],v[k])
      ;(adj[tri[k]]??=[]).push({n,w:Math.atan2(Math.hypot(...cross(a,b)),dot(a,b))})
    }
  }
  const fans=[]
  for(let i=0;i<ix.length;i++){
    const j=ix[i],n=faces[Math.floor(i/3)],fan=fans[j]??=[]
    let hit=fan.find(f=>dot(f.n,n)>.999999)
    if(!hit){
      let v=[0,0,0]
      for(const f of adj[j])if(dot(f.n,n)>.82)v=add(v,mul(f.n,f.w))
      hit={n,id:pos.length/3};fan.push(hit);pos.push(...xyz(p,j));norm.push(...unit(v))
    }
    indices.push(hit.id)
  }
  return {positions:new Float32Array(pos),normals:new Float32Array(norm),indices:new Uint32Array(indices)}
}
