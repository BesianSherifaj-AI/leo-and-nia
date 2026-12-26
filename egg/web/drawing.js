// Geometry only. The model selects its own features. Never execute SVG or load external assets.
const pi=Math.PI, tau=2*pi, mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2]
const fail=()=>{throw Error('Invalid or over-complex sketch. Try fewer, simpler strokes.')}
const same=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-7
const point=(x,y)=>Number.isFinite(x+y)&&Math.max(Math.abs(x),Math.abs(y))<=1000?[x,y]:fail()
const emit=(line,p)=>{
  if(line.length&&same(line.at(-1),p))return
  if(line.length>=192)fail()
  line.push(p)
}

// Cubic subdivision keeps exact joins and sharp corners. Flatness is measured against
// the finite chord so a collinear turn back on itself is not silently dropped.
function cubic(line,a,b,c,d,tol,depth=0){
  const dx=d[0]-a[0],dy=d[1]-a[1]
  const error=([x,y])=>{
    const u=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)))
    return Math.hypot(x-a[0]-dx*u,y-a[1]-dy*u)
  }
  if((!same(a,d)&&Math.max(error(b),error(c))<=tol)||depth>=10||same(a,b)&&same(a,c)&&same(a,d))return emit(line,d)
  const ab=mid(a,b),bc=mid(b,c),cd=mid(c,d),l=mid(ab,bc),r=mid(bc,cd),m=mid(l,r)
  cubic(line,a,ab,l,m,tol,depth+1)
  cubic(line,m,r,cd,d,tol,depth+1)
}

// SVG endpoint arc to center parameterization with a bounded angular step.
function arc(line,a,rx,ry,rotation,large,sweep,d,tol){
  if(![0,1].includes(large)||![0,1].includes(sweep))fail()
  if(rx===0||ry===0||same(a,d))return emit(line,d)
  const angle=rotation*pi/180,C=Math.cos(angle),S=Math.sin(angle)
  const dx=(a[0]-d[0])/2,dy=(a[1]-d[1])/2
  const x=C*dx+S*dy,y=-S*dx+C*dy
  const k=Math.max(1,Math.hypot(x/rx,y/ry))
  rx=Math.abs(rx)*k;ry=Math.abs(ry)*k
  const u=x/rx,v=y/ry,t=(large===sweep?-1:1)*Math.sqrt(Math.max(0,1/(u*u+v*v)-1))
  const cx=t*v,cy=-t*u,start=Math.atan2(v-cy,u-cx)
  let span=Math.atan2(-v-cy,-u-cx)-start
  if(sweep&&span<0)span+=tau
  if(!sweep&&span>0)span-=tau
  const steps=Math.ceil(Math.abs(span)/Math.min(pi/8,Math.sqrt(8*tol/Math.max(rx,ry))))
  if(!Number.isFinite(steps)||steps>192)fail()
  for(let i=1;i<steps;i++){
    const phi=start+span*i/steps,h=rx*(cx+Math.cos(phi)),j=ry*(cy+Math.sin(phi))
    emit(line,point((a[0]+d[0])/2+C*h-S*j,(a[1]+d[1])/2+S*h+C*j))
  }
  emit(line,d)
}

export function svg(text,tol=.055){
  // Bounded path grammar. Each M lifts the pen, including within a single named part.
  if(!/^[Mm]/.test(text)||text.length>2400||/,,|,\s*[,a-z]|[a-z]\s*,|,\s*$/i.test(text))fail()
  const tokens=text.match(/[A-Za-z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[^\s,]/g)||[]
  const lines=[]
  let i=0,p=[0,0],line,cmd,lastQ,lastC
  const read=()=>{const n=Number(tokens[i++]);return Number.isFinite(n)&&Math.abs(n)<=1000?n:fail()}
  // SVG allows the two arc flags to touch one another and the next number.
  const flag=()=>{
    const word=tokens[i]
    if(!/^[01]/.test(word||''))fail()
    if(word.length===1)i++
    else tokens[i]=word.slice(1)
    return Number(word[0])
  }
  while(i<tokens.length){
    if(/^[A-Za-z]$/.test(tokens[i]))cmd=tokens[i++]
    if(!cmd)fail()
    const op=cmd.toUpperCase(),rel=cmd!==op
    const xy=()=>point(read()+(rel?p[0]:0),read()+(rel?p[1]:0))
    const reflect=q=>q?point(2*p[0]-q[0],2*p[1]-q[1]):p
    let q,c
    if(op==='M'){
      line=[];lines.push(line);emit(line,xy());cmd=rel?'l':'L'
    }else if(op==='L')emit(line,xy())
    else if(op==='H')emit(line,point(read()+(rel?p[0]:0),p[1]))
    else if(op==='V')emit(line,point(p[0],read()+(rel?p[1]:0)))
    else if(op==='Z'){emit(line,line[0]);cmd=null}
    else if(op==='C'||op==='S'){
      const b=op==='C'?xy():reflect(lastC);c=xy()
      cubic(line,p,b,c,xy(),tol)
    }else if(op==='Q'||op==='T'){
      q=op==='Q'?xy():reflect(lastQ)
      const d=xy(),convert=u=>[(u[0]+2*q[0])/3,(u[1]+2*q[1])/3]
      cubic(line,p,convert(p),convert(d),d,tol)
    }else if(op==='A')arc(line,p,read(),read(),read(),flag(),flag(),xy(),tol)
    else fail()
    if(lines.length>24)fail()
    p=line.at(-1);lastQ=q;lastC=c
  }
  if(lines.some(l=>l.length<2))fail()
  return lines
}

function geometry(d){
  if(typeof d!=='string'||!d.trim()||d.length>750)fail()
  const text=d.trim().replace(/^path\s+/i,'')
  if(/^[Mm]/.test(text)){
    // Scale the flatness tolerance with the model's coordinate system.
    const size=svg(text,0.8).flat(),[x0,x1,y0,y1]=bounds(size)
    return svg(text,Math.max(.001,Math.max(x1-x0,y1-y0)/480))
  }
  const [op,...params]=text.toLowerCase().split(/[,\s]+/),values=params.map(Number)
  if(!values.every(n=>Number.isFinite(n)&&Math.abs(n)<=1000))fail()
  if(['polygon','polyline','line'].includes(op)){
    if(values.length<4||values.length%2!==0)fail()
    const points=[]
    for(let i=0;i<values.length;i+=2)emit(points,point(values[i],values[i+1]))
    if(op==='polygon')emit(points,points[0])
    return [points]
  }
  let [x,y,w,h,n]=values
  if(op==='circle'&&values.length===3){w*=2;h=w}
  else if(values.length!==(op==='rays'?5:4))fail()
  if(!(w>0&&h>0))fail()
  const at=(u,v)=>point(x+u*w/2,y+v*h/2)
  if(op==='ellipse'||op==='circle'){
    const ring=Array.from({length:64},(_,i)=>at(Math.cos(tau*i/64),Math.sin(tau*i/64)))
    return [[...ring,ring[0]]]
  }
  if(op==='rect'||op==='rectangle')return [[at(-1,-1),at(1,-1),at(1,1),at(-1,1),at(-1,-1)]]
  if(op==='triangle')return [[at(0,-1),at(1,1),at(-1,1),at(0,-1)]]
  if(op==='rays'&&Number.isInteger(n)&&n>=2&&n<=24&&w<h)
    return Array.from({length:n},(_,i)=>[w,h].map(r=>point(x+r*Math.sin(tau*i/n),y-r*Math.cos(tau*i/n))))
  fail()
}

function bounds(points){
  if(!points.length)fail()
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
  return [Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)]
}

function design(parts){
  if(!Array.isArray(parts)||!parts.length||parts.length>8)fail()
  const lines=[],keys=new Set()
  const add=line=>{
    if(line.length<2)fail()
    const key=line=>line.map(p=>p.map(v=>v.toFixed(4)).join(',')).join(' ')
    const forward=key(line),reverse=key([...line].reverse())
    if(keys.has(forward)||keys.has(reverse))return
    keys.add(forward);lines.push(line)
    if(lines.length>24)fail()
  }
  for(const part of parts){
    const paths=geometry(part?.d)
    const [left,right]=bounds(paths.flat())
    for(const line of paths){
      add(line)
      // Pair only one-sided components. A full-width component already crosses the axis.
      if(part.mode==='pair'&&(left>=50||right<=50))add(line.map(([x,y])=>[100-x,y]))
    }
  }
  const [left,right,top,bottom]=bounds(lines.flat())
  const cx=(left+right)/2,cy=(top+bottom)/2
  const scale=Math.min(2.6/(right-left),1.1/(bottom-top))
  if(!Number.isFinite(scale))fail()
  return lines.map(line=>line.map(([x,y])=>[.5+(x-cx)*scale/4,.6+(y-cy)*scale/2]))
}

// Colour a closed shape in the way a hand does, with one slanted zigzag.
function hatch(line){
  if(line.length<4||!same(line[0],line.at(-1)))return null
  // Work in a frame turned by 35 degrees. Board units are 4 by 2 metres.
  const C=Math.cos(.61),S=Math.sin(.61),to=([u,v])=>[u*4*C+v*2*S,-u*4*S+v*2*C],back=([x,y])=>[(x*C-y*S)/4,(x*S+y*C)/2]
  const ring=line.map(to),ys=ring.map(p=>p[1]),lo=Math.min(...ys),hi=Math.max(...ys)
  const width=Math.max(...ring.map(p=>p[0]))-Math.min(...ring.map(p=>p[0]))
  const gap=Math.max(.024,(hi-lo)*width/11),out=[]
  let flip=false
  for(let y=lo+gap*.6;y<hi-gap*.3;y+=gap){
    const xs=[]
    for(let i=1;i<ring.length;i++){
      const [a,b]=[ring[i-1],ring[i]]
      if((a[1]<=y)!==(b[1]<=y))xs.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))
    }
    if(xs.length<2)continue
    let x0=Math.min(...xs)+.012,x1=Math.max(...xs)-.012
    if(x1<=x0)continue
    if(flip)[x0,x1]=[x1,x0]
    flip=!flip
    out.push(back([x0,y]),back([x1,y]))
  }
  return out.length>=4&&out.length<=192?out:null
}
// The same geometry as a sketch, with one colour per named part.
export function strokes(parts,limit=30){
  if(!Array.isArray(parts)||!parts.length||parts.length>10)fail()
  const out=[],seen=new Set()
  for(const part of parts){
    const color=/^#[0-9a-f]{6}$/i.test(part?.color)?part.color:'#24323d'
    const paths=geometry(part?.d),[left,right]=bounds(paths.flat())
    const add=line=>{
      const key=line.map(p=>p.map(v=>v.toFixed(3)).join()).join(' ')
      if(line.length<2||seen.has(key))return
      seen.add(key);out.push({line,color,fill:!!part.fill})
    }
    for(const line of paths){
      add(line)
      if(part.mode==='pair'&&(left>=50||right<=50))add(line.map(([x,y])=>[100-x,y]))
    }
  }
  const [left,right,top,bottom]=bounds(out.flatMap(s=>s.line))
  const cx=(left+right)/2,cy=(top+bottom)/2,scale=Math.min(2.7/Math.max(1,right-left),1.14/Math.max(1,bottom-top))
  const done=[]
  for(const {line,color,fill} of out){
    const points=line.map(([x,y])=>[.5+(x-cx)*scale/4,.6+(y-cy)*scale/2])
    done.push({color,points})
    const inside=fill&&hatch(points)
    if(inside)done.push({color,points:inside})
  }
  if(done.length>limit)fail()
  return done
}
export function plan(actions){
  const out=[]
  for(const a of actions){
    if(a.op!=='sketch')out.push(a)
    else for(const points of design(a.parts))out.push({op:'draw',target:'board',color:a.color,points})
    if(out.length>24)fail()
  }
  return out
}
