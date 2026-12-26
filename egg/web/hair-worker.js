/* The bake stores millimetres * 32. Expand in a worker so no strand loop
   or large array copy has to run on the viewer's animation thread. */
const cuts=['short','long','bob','curly','spiky','bun','cap','beard']
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))

export function readGroom(buffer){
  const view=new DataView(buffer),decoder=new TextDecoder()
  if(decoder.decode(new Uint8Array(buffer,0,4))!=='EGH3')throw Error('Unknown hair guide format')
  const center=Array.from(new Float32Array(buffer,4,3)),styles={}
  let offset=20
  for(let i=0;i<view.getUint32(16,true);i++){
    const name=decoder.decode(new Uint8Array(buffer,offset,8)).replace(/\0+$/,'')
    const n=view.getUint32(offset+8,true),k=view.getUint32(offset+12,true)
    if(!cuts.includes(name)||!n||n>3000||k<2||k>24)throw Error('Invalid hair guides')
    offset+=16
    const info=new Uint8Array(buffer,offset,n*4)
    offset+=n*4
    const xyz=new Int16Array(buffer,offset,n*k*3)
    offset+=n*k*6
    styles[name]={n,k,xyz,info}
  }
  if(offset!==buffer.byteLength)throw Error('Trailing hair data')
  return {center,styles}
}

function random(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)>>>8)/16777216
}

const nodes=8
function bindChains(g,order,chains){
  const {n,k,xyz,info}=g,rest=new Float32Array(chains*nodes*3),links=new Uint8Array(n)
  // Farthest-point sampling in root, bend and tip space keeps both sides
  // of the part separate, even for hairs rooted only a millimetre apart.
  const cost=new Float32Array(n).fill(Infinity)
  for(let j=0,index=order[0];j<chains;j++){
    for(let l=0;l<nodes;l++)for(let c=0;c<3;c++){
      const f=(k-1)*l/(nodes-1),a=Math.floor(f),b=Math.min(k-1,a+1)
      rest[(j*nodes+l)*3+c]=(xyz[(index*k+a)*3+c]*(1-f+a)+xyz[(index*k+b)*3+c]*(f-a))/32000
    }
    let far=0,next=order[0]
    const stride=k*3,base=index*stride,mid=3*(k>>1),end=stride-3
    for(let i=768;i<n;i++){
      const start=i*stride
      let d=((info[index*4]^info[i*4])&4)?1e8:0
      for(let c=0;c<3;c++){
        const a=base+c,b=start+c
        d+=.25*(xyz[a]-xyz[b])**2+(xyz[a+mid]-xyz[b+mid])**2+.52*(xyz[a+end]-xyz[b+end])**2
      }
      if(d<cost[i]){cost[i]=d;links[i]=j}
      if(cost[i]>far&&!(info[4*i]&1)){far=cost[i];next=i}
    }
    index=next
  }
  return {rest,links}
}

function tangent(data,j,lo,hi){
  const a=Math.max(j-4,lo),b=Math.min(j+4,hi)
  let x=data[b]-data[a],y=data[b+1]-data[a+1],z=data[b+2]-data[a+2]
  const inv=1/(Math.abs(x)+Math.abs(y)+Math.abs(z)||1)
  x*=inv;y*=inv
  if(z<0){
    const u=x;x=(1-Math.abs(y))*(x<0?-1:1);y=(1-Math.abs(u))*(y<0?-1:1)
  }
  return Math.round(127*x+127)|(Math.round(127*y+127)<<8)
}

export function grow(groom,{style,seed=0,low=false,beard=0}){
  const g=groom.styles[style],{n,k,xyz,info}=g
  const facial=style==='beard',long=['long','curly','bob'].includes(style)
  const count=facial?10900:long?52000:41000,clusters=facial?55:long?136:style==='cap'?145:165
  const strands=low?0:count,random01=random(93251+seed),rand=()=>random01()*2-1
  // Shuffle once, then add one child per guide per pass. A prefix is a
  // representative sample at any distance or render budget.
  const order=Uint16Array.from({length:n-(facial?0:768)},(_,i)=>i+(facial?0:768))
  for(let i=order.length-1;i>0;i--){
    const j=Math.floor(random01()*(i+1)),v=order[i];order[i]=order[j];order[j]=v
  }
  const {rest,links}=facial?{rest:new Float32Array(24),links:new Uint8Array(n)}:bindChains(g,order,144)
  const steps=facial?k:2*k-1
  const width=1024,rows=Math.ceil((strands+clusters)*steps/width)
  const data=new Int16Array(rows*width*4),attr=new Uint8Array((strands+clusters)*4)
  const scalp=new Float32Array(facial?0:768*3)
  for(let i=0;i<scalp.length;i+=3){
    const root=i*k
    const back=style==='short'&&xyz[root+2]<-960&&xyz[root+1]<-950
    const part=long&&xyz[root+1]>1680&&Math.abs(xyz[root])<900
    const liftScale=back?1.007:part?1.014:i<1920?1.025:1.02
    for(let c=0;c<3;c++){
      const p=xyz[root+c],lift=xyz[root+3+c]-p
      scalp[i+c]=(p*liftScale+.018*lift)/32000
    }
  }
  const spread=facial?1.58:long?4.9:4.1
  const stroke=new Float32Array(k*3),curve=new Float32Array(k*3),clumps=[]
  for(let i=0;i<n;i++)if(!(info[i*4]&1)&&i>=768&&!facial)clumps.push(i)
  for(let i=0;i<strands+clusters;i++){
    const shell=i<clusters,idx=shell&&!facial?clumps[Math.floor(random01()*clumps.length)]:order[(i+clusters)%order.length]
    const root=idx*k*3,flags=facial?0:info[idx*4],baby=flags&1
    const nape=style==='short'&&xyz[root+1]<-1200&&xyz[root+2]<-960
    const trim=nape||(!long&&!facial&&xyz[root+1]<520&&Math.abs(xyz[root])>1580)
    const loose=!shell&&!facial&&random01()<(trim||baby?.002:(flags&2)?.18:.014)
    const theta=rand()*Math.PI,radius=shell?0:Math.sqrt(random01())*spread*(trim?.65:1)
    const r=Math.cos(theta)*radius,s=Math.sin(theta)*radius
    const x=xyz[root],y=xyz[root+1],z=xyz[root+2]
    const nx=facial?0:x,ny=facial?0:y,nz=facial?1:z
    const norm=Math.hypot(nx,ny,nz)||1,flat=Math.hypot(nx,nz)||1
    const dx=r*nz/flat-s*nx*ny/(flat*norm),dy=s*flat/norm,dz=-r*nx/flat-s*ny*nz/(flat*norm)
    const fine=(idx%9)*2.4,phase=rand()*3.14,frizz=shell?0:loose?1.45:facial?.42:(.37+random01()*.52)*(trim||baby?.48:1)
    const bend=loose?(long?4:2)+random01()*(long?8:5):0
    const length=facial?clamp(beard/14,.19,y>-2080?.95:3.8):1
    const end=shell?.965:nape?.90-random01()*.36:1-random01()*(long?.046:.112)
    const gain=facial?.63:info[idx*4+1]/255
    attr[4*i]=baby?144:links[idx]
    attr[4*i+1]=clamp(46+gain*138+rand()*53+(baby?28:0)+(i%29===7?36:0),0,255)
    attr[4*i+2]=shell?Math.floor(random01()*256):clamp((facial?141:baby?81:nape?133:loose?90:190)+rand()*49,20,255)
    attr[4*i+3]=facial?128:(flags&4?128:0)+Math.floor(info[idx*4+2]/2)
    for(let l=0;l<k;l++){
      const t=l/(k-1),u=t*end*(k-1),a=Math.floor(u),b=Math.min(k-1,a+1)
      const f=u-a,env=Math.sin(t*Math.PI),wave=Math.sin(fine+8*t),wiggle=Math.sin(phase+t*(long?16:6))
      const fuzz=frizz*t,drift=bend*env,held=style==='spiky'?1-.71*t:1-.34*env+.35*t
      for(let c=0;c<3;c++){
        const base=xyz[root+c]
        let p=base+(xyz[root+3*a+c]*(1-f)+xyz[root+3*b+c]*f-base)*length
        if(shell&&!facial){
          const inset=long?12:9
          const down=clamp((-xyz[root+3*a+1]/32-55)/100,0,1)
          const axis=c===0?p/3100:c===1?p/3500*(1-down):p/4000
          p-=32*inset*clamp(axis,-1,1)*Math.min(1,t*8)
        }
        const offset=c===0?dx:c===1?dy:dz
        const sway=c===0?wave:c===1?-wave*.51:Math.cos(fine+t*7)
        const w=c===0?wiggle:c===1?Math.cos(phase+t*7):Math.sin(phase+t*9)
        p+=32*(offset*held+fuzz*(sway+w+rand()*.13)+drift*((c===0?nx:c===1?ny:nz)/norm+w*.42))
        stroke[3*l+c]=p
      }
      if(style==='cap'&&stroke[3*l+1]>640){
        // A compressed ellipsoid leaves clearance under the stitched crown.
        const j=3*l,dx=stroke[j]/2752,dy=(stroke[j+1]-384)/3552,dz=stroke[j+2]/3648
        const size=Math.sqrt(dx*dx+dy*dy+dz*dz)
        if(size>1){
          stroke[j]/=size;stroke[j+1]=384+(stroke[j+1]-384)/size;stroke[j+2]/=size
        }
      }
    }
    for(let m=0;m<k*3;m++){
      curve[m]=m>=3&&m<k*3-3?(stroke[m-3]+stroke[m]*3+stroke[m+3])*.2:stroke[m]
    }
    // Cubic midpoints remove polygonal corners from the sparse guide.
    for(let l=0;l<steps;l++){
      const j=(i*steps+l)*4,m=(steps===k?l:l>>1)*3
      for(let c=0;c<3;c++){
        const a=m+c
        data[j+c]=steps!==k&&(l&1)?
          (9*(curve[a]+curve[a+3])-curve[Math.max(0,m-3)+c]-curve[Math.min(k*3-3,m+6)+c])*.0625:curve[a]
      }
      if(l>0)data[j-1]=tangent(data,j-4,i*steps*4,j)
      if(l===steps-1)data[j+3]=tangent(data,j,i*steps*4,j)
    }
  }
  return {style,center:groom.center,k:steps,rows,width,strands,clusters,rest,scalp,data,attr}
}

if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  let file,source
  self.onmessage=async({data:job})=>{
    try{
      if(source!==job.url){
        source=job.url
        file=fetch(source).then(r=>{if(!r.ok)throw Error('Hair HTTP '+r.status);return r.arrayBuffer()}).then(readGroom)
      }
      const out=grow(await file,job)
      self.postMessage({id:job.id,out},[out.data.buffer,out.attr.buffer,out.scalp.buffer,out.rest.buffer])
    }catch(e){self.postMessage({id:job.id,error:e.message})}
  }
}
