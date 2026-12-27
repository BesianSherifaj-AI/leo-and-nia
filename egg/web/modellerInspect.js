import {bounds,unpack,xyz,sub,cross,unit,add,mul} from './modellerMesh.js'
const stock={
  'opal light':['#ffe5a3',1150],'amber enamel':['#a84e14',2100],ceramic:['#dbceba',2300],jade:['#35543a',2600],walnut:['#75442a',650],oak:['#b78850',720],
  brass:['#c69752',8500],steel:['#84929b',7800],copper:['#bd6744',8940],aluminium:['#bcc1c5',2700],
  glass:['#88c3c4',2500],terracotta:['#b6603e',1900],stone:['#9e9080',2600],plastic:['#449899',1100],
  gold:['#e4ac42',19300],wood:['#aa774a',700],iron:['#666a70',7870],linen:['#eee0c0',350]
}
export function finish(name,materials={},substance){
  let s=Object.hasOwn(materials,name)?materials[name]:null
  if(substance)try{s=substance(s||name)||s}catch{/* Unknown names are identified as estimates below. */}
  const [color,density]=Object.hasOwn(stock,name)?stock[name]:[/^#[a-f0-9]{6}$/i.test(name)?name:'#b6bdbe',1200]
  return {color:/^#[a-f0-9]{6}$/i.test(s?.color)?s.color:color,density:s?.density>0&&s.density<1e6?s.density:density,
    metal:s?.metal??(/brass|steel|iron|copper|aluminium|gold/.test(name)?.82:0),rough:s?.rough??(/jade|glass|ceramic|enamel/.test(name)?.22:/terracotta|stone/.test(name)?.89:.43),
    clear:s?.clear,glow:s?.glow,estimate:!s?.density&&!Object.hasOwn(stock,name)}
}
// Return nearest crossing along a ray. A bounding box tree is reused for foot and hand tests.
export function tree(p,ix){
  function build(ids){
    const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x)
    for(const i of ids)for(let j=0;j<3;j++)for(let k=0;k<3;k++){
      const v=p[ix[i+j]*3+k];lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v)
    }
    if(ids.length<=12)return {lo,hi,ids}
    const s=sub(hi,lo),k=s.indexOf(Math.max(...s)),half=ids.length>>1
    ids.sort((a,b)=>p[ix[a]*3+k]-p[ix[b]*3+k])
    return {lo,hi,a:build(ids.slice(0,half)),b:build(ids.slice(half))}
  }
  const root=build(Array.from({length:ix.length/3},(_,i)=>i*3))
  return (o,d,max=Infinity)=>{
    let best=max,side=0
    function hit(q){
      let l=0,r=best
      for(let j=0;j<3;j++){
        if(!d[j]){if(o[j]<q.lo[j]||o[j]>q.hi[j])return;continue}
        const a=(q.lo[j]-o[j])/d[j],b=(q.hi[j]-o[j])/d[j]
        l=Math.max(l,Math.min(a,b));r=Math.min(r,Math.max(a,b))
        if(r<l)return
      }
      if(!q.ids){hit(q.a);hit(q.b);return}
      for(const i of q.ids){
        const a=3*ix[i],b=3*ix[i+1],c=3*ix[i+2],x=p[a],y=p[a+1],z=p[a+2]
        const u=p[b]-x,v=p[b+1]-y,w=p[b+2]-z,X=p[c]-x,Y=p[c+1]-y,Z=p[c+2]-z
        const h=d[1]*Z-d[2]*Y,k=d[2]*X-d[0]*Z,m=d[0]*Y-d[1]*X,det=u*h+v*k+w*m
        if(Math.abs(det)<1e-14)continue
        const A=o[0]-x,B=o[1]-y,C=o[2]-z,alpha=(A*h+B*k+C*m)/det
        if(alpha< -1e-7||alpha>1.0000001)continue
        const U=B*w-C*v,V=C*u-A*w,W=A*v-B*u,beta=(d[0]*U+d[1]*V+d[2]*W)/det
        if(beta< -1e-7||alpha+beta>1.0000001)continue
        const t=(X*U+Y*V+Z*W)/det
        if(t>=-1e-8&&t<best){best=Math.max(0,t);side=Math.sign(det)}
      }
    }
    hit(root)
    return {t:best,side}
  }
}
// Which solids hang together. A handle that floats beside its mug is told with the gap, a picture hides that easily.
function loose(solids){
  const boxes=solids.map(m=>m.boundingBox()),group=solids.map((_,i)=>i),root=i=>group[i]===i?i:root(group[i])
  const apart=(a,b)=>Math.hypot(...[0,1,2].map(k=>Math.max(0,a.min[k]-b.max[k],b.min[k]-a.max[k])))
  let pairs=[]
  for(let i=0;i<solids.length;i++)for(let j=0;j<i;j++)pairs.push([apart(boxes[i],boxes[j]),i,j])
  pairs.sort((a,b)=>a[0]-b[0])
  let near=Infinity
  for(const [d,i,j] of pairs){
    if(root(i)===root(j))continue
    const gap=d>=near?d:solids[i].minGap(solids[j],Number.isFinite(near)?near:d+2400)
    if(gap<=.01)group[root(i)]=root(j)
    else near=Math.min(near,gap)
  }
  const sets=new Map()
  for(let i=0;i<solids.length;i++){
    const q=sets.get(root(i))||{min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]}
    for(const k of [0,1,2]){q.min[k]=Math.min(q.min[k],boxes[i].min[k]);q.max[k]=Math.max(q.max[k],boxes[i].max[k])}
    sets.set(root(i),q)
  }
  return {pieces:[...sets.values()],near}
}
export function inspectModel(parts,shown,materials,substance){
  const box=bounds(parts),{lo,size}=box,trees=[],candidates=new Map(),posts=[]
  const pitch=Math.max(.12,box.span/14)
  let volume=0,kg=0,holes=0,over=0,area=0,wall=Infinity,where,support=0,estimate=false,shells=0
  const hollows=[]
  const solids=[]
  for(const [j,part] of parts.entries()){
    const m=shown[j].m,mat=part.finish=finish(part.material,materials,substance),vol=m.volume()
    volume+=vol;kg+=vol*mat.density/1e6;estimate||=mat.estimate
    const components=m.decompose()
    for(const c of components){shells++;if(c.volume()<0)hollows.push(c);else{holes+=Math.max(0,c.genus());solids.push(c)}}
    const {p,ix}=unpack(part),hit=tree(p,ix),step=Math.ceil(ix.length/3/180)
    trees.push(hit)
    for(let i=0;i<ix.length;i+=3){
      const a=xyz(p,ix[i]),b=xyz(p,ix[i+1]),c=xyz(p,ix[i+2])
      const v=cross(sub(b,a),sub(c,a)),n=unit(v),ar=Math.hypot(...v)/2,o=mul(add(a,add(b,c)),1/3)
      area+=ar
      if(n[1]<-.7071&&o[1]>lo[1]+.04){
        over+=ar
        const key=Math.floor((o[0]-lo[0])/pitch)+16*Math.floor((o[2]-lo[2])/pitch)
        if(!candidates.has(key)||candidates.get(key)[1]<o[1])candidates.set(key,o)
      }
      if(i/3%step===0){
        const d=mul(n,-1),r=hit(add(o,mul(d,.00001)),d)
        if(r.side<0&&r.t+.00001<wall){wall=r.t+.00001;where=part.name+' at ['+o.map(v=>+v.toFixed(2))+'] cm'}
      }
    }
  }
  // Land a breakaway support on the closest lower surface or the bed.
  for(const [x,y,z] of candidates.values()){
    let len=y-lo[1]
    for(const hit of trees)len=hit([x,y-.0001,z],[0,-1,0],len).t
    if(len<.04)continue
    const width=pitch*.28
    posts.push([x,y-len/2,z,width,len].map(v=>+v.toFixed(5)))
    support+=width*width*len
  }
  const round=v=>Number(v.toPrecision(4)),pct=Math.round(100*over/area),mm=Number.isFinite(wall)?round(wall*10):null
  const {pieces,near}=solids.length>1&&solids.length<=40?loose(solids):{pieces:solids.length>40?[]:[0],near:0}
  const cm=v=>+v.toFixed(1),reach=q=>['x','y','z'].map((k,i)=>k+' '+cm(q.min[i])+' to '+cm(q.max[i])).join(', ')
  const whole=!pieces.length?solids.length+' solids':pieces.length===1?'all in one piece':
    pieces.length+' separate pieces that do not touch each other, '+(near<Infinity?'nearest gap '+round(near*10)+' mm':'apart')+': '+pieces.slice(0,4).map(reach).join(' | ')+(pieces.length>4?' | …':'')+' cm'
  const text=size.map(round).join(' × ')+' cm · mesh ~'+round(volume)+' cm³ · ~'+round(kg)+' kg'+(estimate?' (default density 1200 kg/m³)':parts.length===1?' ('+parts[0].material+', '+parts[0].finish.density+' kg/m³)':'')+
    ' · '+whole+' · '+(holes?holes+(holes===1?' hole goes':' holes go')+' right through':'no hole goes right through')+(hollows.length?' · '+hollows.length+' hollow'+(hollows.length>1?'s':'')+' inside, shut on every side, nothing gets in'+(hollows.length>1?'. The biggest: ':': ')+reach(hollows.sort((a,b)=>a.volume()-b.volume())[0].boundingBox())+' cm':'')+' · '+(mm===null?'wall unknown':(mm<1.2?'thin wall ':'sampled wall ')+mm+' mm'+(mm<1.2?' on '+where:''))+
    ' · '+pct+'% overhang >45° · ~'+round(support)+' cm³ supports.'+(parts.length>1?' Part totals include overlaps.':'')
  return {box,volume,kg,holes,mm,where,pct,support,posts,shells,pieces:pieces.length,text}
}
