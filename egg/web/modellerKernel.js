// Called in a short-lived worker. Python values carry handles, never WASM objects.
import {compile,createRun} from './code.js'
import {count,outline,loft,sweep,fromMesh,relief,lettering} from './modellerProfiles.js'
import {MAX_TRI,add,sub,mul,dot,cross,unit,vec,num,fail,unpack,pack,bounds,xyz} from './modellerMesh.js'
import {inspectModel} from './modellerInspect.js'
const rad=Math.PI/180,positive=v=>num(v,.001,2400),circle=n=>count(n,6,128)
const size=v=>(Array.isArray(v)?vec(v):[v,v,v]).map(positive)
const origin=[0,0,0],up=[0,1,0]
const label=s=>typeof s==='string'&&s.trim()&&s.length<=48?s.trim():fail('Use a name of 1–48 characters.')
const yUp=s=>s.rotate([-90,0,0])
function deform(m,warp){
  const {min,max}=m.boundingBox(),d=sub(max,min),c=mul(add(min,max),.5)
  return m.warp(p=>{
    const v=warp(sub(p,c),(p[1]-min[1])/d[1],d,c)
    for(let j=0;j<3;j++)p[j]=num(v[j]+c[j])
  })
}
function brush(lib,m,op,at,r,power){
  vec(at);positive(r);num(power,-1,1)
  if(!['push','pull','pinch','smooth'].includes(op))fail('Brush must be push, pull, smooth or pinch.')
  // Coarse primitives have no vertices under a small brush in the middle of a face.
  const {min,max}=m.boundingBox()
  const split=Math.min(12,Math.floor(Math.sqrt(MAX_TRI/m.numTri())),Math.ceil(Math.max(...sub(max,min))/r))
  if(m.numTri()<150&&split>1)m=m.refine(split)
  const {vertProperties:p,triVerts:ix}=m.getMesh(),norm=[],avg=[]
  for(let i=0;i<ix.length;i+=3){
    const ids=[ix[i],ix[i+1],ix[i+2]],v=ids.map(k=>xyz(p,k))
    const n=unit(cross(sub(v[1],v[0]),sub(v[2],v[0])))
    ids.forEach((k,j)=>{
      norm[k]=add(norm[k]||origin,n)
      const a=avg[k]??={v:origin,n:0}
      a.v=add(a.v,v[(j+1)%3]);a.n++
    })
  }
  let touched=0
  for(let i=0;i<p.length/3;i++){
    const v=xyz(p,i),to=sub(at,v),dist=Math.hypot(...to)
    if(dist>=r)continue
    const t=1-dist/r,w=t*t*(3-2*t)*power
    const shift=op==='pinch'?to:op==='smooth'?sub(mul(avg[i].v,1/avg[i].n),v):mul(unit(norm[i]),(op==='pull'?1:-1)*r*.4)
    p.set(add(v,mul(shift,w)),i*3);touched++
  }
  if(!touched)fail('Brush missed the vertices. Enlarge it or subdivide first.')
  return fromMesh(lib,p,ix)
}
function checked(m){
  const status=m.status()
  if(status!=='NoError'&&status!==0)fail('Invalid solid ('+status+'). Check winding, holes and joins.')
  const n=m.numTri()
  if(!n||!(m.volume()>1e-9))fail('Empty solid. Check dimensions, cuts and intersections.')
  if(n>MAX_TRI)fail(n+' triangles. Limit 20000. Reduce segments or array count.')
  return n
}
function compact(m){
  const {vertProperties,triVerts}=m.getMesh()
  return pack(vertProperties,triVerts)
}
export function buildModel(lib,request){
  const {source,library={},inputs=[],strokes=[],materials={}}=request
  if(typeof source!=='string'||source.length>16000)fail('Line 1: limit 16000 characters.')
  const M=lib.Manifold,api={},pool=new Map(),shown=[],start=performance.now()
  let last,steps=0,work=0,line=1
  const budget=()=>{
    if(performance.now()-start>3200)fail('Model time limit. Reduce detail.')
    if(lib.HEAPU8.byteLength>128*1024*1024)fail('Geometry memory exceeded 128 MiB. Use fewer parts.')
  }
  const get=id=>pool.get(id)||fail('Expected a shape from this program.')
  const obj=id=>get(id).m||fail('Extrude a polygon before using it as a solid.')
  const keep=(m,props={})=>{
    const n=checked(m)
    budget()
    if((work+=n)>480000)fail('Too many intermediate triangles. Simplify the program.')
    const id='@'+pool.size
    pool.set(id,{...props,m,line});last=id;return id
  }
  function command(name,params,fn){
    const keys=params.split(' ')
    api[name]=(args,kw,where)=>{
      line=where.line;budget()
      if(++steps>720)fail('Limit 720 modelling operations.')
      if(args.length>keys.length&&params!=='*')fail('Too many arguments to '+name+'.')
      for(const [k,v] of Object.entries(kw)){
        const i=keys.indexOf(k)
        if(i<0||i<args.length&&args[i]!==undefined)fail('Unknown or repeated '+name+' argument '+k+'.')
        args[i]=v
      }
      return fn(...args)
    }
  }
  const solid=(name,keys,fn)=>command(name,keys,(...args)=>keep(fn(...args)))
  const change=(name,keys,fn)=>command(name,'shape '+keys,(id,...args)=>keep(fn(obj(id),...args),get(id)))
  command('box','w h d',(w,h=w,d=w)=>{
    const dims=Array.isArray(w)?size(w):size([w,h,d])
    return keep(M.cube(dims,true),{box:dims})
  })
  solid('sphere','r n',(r,n=40)=>M.sphere(positive(r),circle(n)))
  solid('cylinder','r h top n',(r,h,top=r,n=48)=>yUp(M.cylinder(positive(h),positive(r),num(top,0,2400),circle(n),true)))
  solid('torus','r tube n sides',(r,tube,n=56,sides=24)=>{
    if(positive(r)<=positive(tube))fail('Ring radius must exceed tube radius.')
    return yUp(lib.CrossSection.circle(tube,circle(sides)).translate([r,0]).revolve(circle(n)))
  })
  command('polygon','points',points=>{const id='@'+pool.size;pool.set(id,{ring:outline(points)});return id})
  const profile=a=>pool.get(a)?.ring||outline(a)
  solid('extrude','points depth twist',(a,d,t=0)=>new lib.CrossSection([profile(a)]).extrude(positive(d),Math.ceil(Math.abs(num(t,-720,720))/12),t,[1,1],true))
  solid('revolve','points angle n',(a,t=360,n=64)=>yUp(new lib.CrossSection([profile(a)]).revolve(circle(n),num(t,1,360))))
  solid('loft','sections',rings=>loft(lib,rings))
  solid('sweep','points path',(a,b)=>sweep(lib,profile(a),b))
  solid('relief','heights width depth height base',(rows,w,d,h,b=.2)=>relief(lib,rows,positive(w),positive(d),positive(h),positive(b)))
  solid('text','value height depth',(s,h=2,d=.3)=>lettering(lib,s,positive(h),positive(d)))
  for(const name of ['union','difference','intersection'])command(name,'*',(...a)=>{
    const ids=a.flat()
    if(ids.length<2||ids.length>96)fail('Combine 2–96 solids.')
    const pieces=ids.map(obj)
    if(pieces.reduce((s,m)=>s+m.numTri(),0)>65000)fail('Cut or combine fewer faces at once.')
    return keep(M[name](pieces),{material:get(ids[0]).material})
  })
  change('move','x y z',(m,x,y,z)=>m.translate(vec(Array.isArray(x)?x:[x,y,z])))
  change('rotate','x y z',(m,x,y,z)=>m.rotate(vec(Array.isArray(x)?x:[x,y,z])))
  change('scale','size',(m,s)=>m.scale(size(s)))
  change('mirror','normal',(m,n)=>dot(vec(n),n)>0?m.mirror(n):fail('Mirror needs an axis.'))
  change('array','count step angle',(m,n,v=origin,t=0)=>{
    count(n,1,96);vec(v);num(t)
    if(n*m.numTri()>40000)fail('Array too dense.')
    return M.union(Array.from({length:n},(_,i)=>m.rotate([0,t*i,0]).translate(mul(v,i))))
  })
  change('subdivide','n',(m,n=2)=>m.numTri()*count(n,2,12)**2<=MAX_TRI?m.refine(n):fail('Subdivision exceeds 20000 triangles.'))
  change('smooth','n',(m,n=2)=>m.numTri()*count(n,2,5)**2<=MAX_TRI?m.smoothOut(180,1).refine(n):fail('Too many faces to smooth.'))
  command('bevel','shape radius',(id,r)=>{
    const m=obj(id),{min,max}=m.boundingBox(),s=sub(max,min)
    if(positive(r)*2>=Math.min(...s))fail('Bevel too wide for this shape.')
    if(get(id).box&&get(id).box.every((v,i)=>Math.abs(v-s[i])<1e-5)){
      const ball=M.sphere(r,16)
      return keep(M.hull(Array.from({length:8},(_,i)=>ball.translate(s.map((v,k)=>i&(1<<k)?max[k]-r:min[k]+r)))),{material:get(id).material})
    }
    if(m.numTri()>5000)fail('Bevel before adding detail.')
    return keep(m.smoothOut(35,Math.min(.95,r*4/Math.min(...s))).refine(2),{material:get(id).material})
  })
  change('shell','wall',(m,r)=>{
    const {min,max}=m.boundingBox(),s=sub(max,min),c=mul(add(max,min),.5)
    if(positive(r)*2>=Math.min(...s))fail('Shell wall exceeds the available space.')
    return m.subtract(m.translate(mul(c,-1)).scale(s.map(v=>1-2*r/v)).translate(c))
  })
  change('twist','degrees',(m,t)=>deform(m,([x,y,z],u)=>{
    const a=(u-.5)*num(t,-720,720)*rad
    return [Math.cos(a)*x+Math.sin(a)*z,y,Math.cos(a)*z-Math.sin(a)*x]
  }))
  change('taper','top',(m,t)=>deform(m,([x,y,z],u)=>[x*(1+(positive(t)-1)*u),y,z*(1+(t-1)*u)]))
  change('bend','degrees',(m,t)=>deform(m,([x,y,z],u,d)=>{
    const a=num(t,-300,300)*rad
    if(!a)return [x,y,z]
    const r=d[1]/a
    if(Math.abs(r)<=d[0]/2)fail('Bend is too tight for this width.')
    return [(r+x)*Math.cos(y/r)-r,(r+x)*Math.sin(y/r),z]
  }))
  change('noise','amount frequency',(m,a,f=1)=>deform(m,([x,y,z])=>{
    const k=num(f,.001,100),d=num(a,-100,100)
    return [x+d*Math.sin(k*(y+z)),y+d*Math.sin(k*(x-z)),z+d*Math.cos(k*(x+y))]
  }))
  change('sculpt','mode at radius power',(m,mode,at,r,p=.35)=>brush(lib,m,mode,at,r,p))
  command('material','shape name',(id,name)=>keep(obj(id),{...get(id),material:label(name)}))
  command('joint','shape pivot axis degrees',(id,pivot,axis=up,degrees=0)=>{
    if(!Math.hypot(...vec(axis)))fail('Joint axis is zero.')
    return keep(obj(id),{...get(id),joint:{pivot:vec(pivot),axis:unit(axis),degrees:num(degrees)}})
  })
  command('show','shape name material',(id,name='Part '+(shown.length+1),material)=>{
    if(shown.length>=96)fail('Limit 96 parts.')
    const q=get(id);shown.push({...q,m:obj(id),name:label(name),material:label(material??q.material??'ceramic')});return id
  })
  function capture(){
    if(!shown.length&&last)shown.push({...get(last),name:'Body',material:get(last).material||'ceramic'})
  }
  command('capture','',capture)
  command('layer','index name material move',(i,name,material,move=origin)=>{
    capture()
    const q=shown[count(i,0,shown.length-1)]
    q.name=label(name);q.material=label(material);q.m=q.m.translate(vec(move))
    if(q.joint)q.joint={...q.joint,pivot:add(q.joint.pivot,move)}
  })
  command('use','ref part',(ref,i)=>{
    const parts=(ref==='import'?inputs:library[ref]?.parts)
    if(!Array.isArray(parts))fail('No Model item '+String(ref).slice(0,40)+'.')
    const selected=i===undefined?parts:[parts[count(i,0,parts.length-1)]]
    const shapes=selected.map(part=>{const {p,ix}=unpack(part);return fromMesh(lib,p,ix)})
    return keep(shapes.length===1?shapes[0]:M.union(shapes),{material:label(selected[0].material),joint:i!==undefined&&ref!=='import'?selected[0].joint:null})
  })
  try{
    const parsed=compile(source)
    if(!parsed.ok)throw parsed
    // A given source rebuilds the same geometry when undoing, reopening or reprinting.
    let seed=171
    const run=createRun(parsed.program,{api,random:()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296),now:()=>0,
      limits:{string:4096,collection:2800,depth:24}})
    let state
    for(let i=0;i<100;i++){budget();state=run.step(500);if(state!=='running')break}
    if(state!=='done')throw Object.assign(Error(run.error?.message||(state==='waiting'?'Waiting is not allowed.':'50000 interpreter steps exceeded.')),{line:run.error?.line||run.line})
    capture()
    if(!shown.length)fail('Create a solid or use show(shape).')
    if(!Array.isArray(strokes)||strokes.length>48)fail('Limit 48 brush strokes.')
    for(const {part,mode,at,r,power} of strokes){
      const q=shown[count(part,0,shown.length-1)]
      q.m=brush(lib,q.m,mode,at,r,power);budget()
    }
    let triangles=0
    const parts=shown.map(({m,name,material,joint,line:l})=>{
      line=l;budget()
      if((triangles+=checked(m))>MAX_TRI)fail('Displayed parts exceed 20000 triangles.')
      const part={name,material,...compact(m)}
      if(joint)part.joint=joint
      if(m.numTri()>300){
        const far=m.simplify(bounds([part]).span*.004)
        if(far.numTri()>0&&far.numTri()<m.numTri()*.8&&far.genus()===m.genus()&&Math.abs(far.volume()/m.volume()-1)<.04)part.far=compact(far)
      }
      return part
    })
    const report=inspectModel(parts,shown,materials,request.substance)
    budget()
    return {parts,triangles,...report}
  }catch(e){throw Error('Line '+(e.line||line)+': '+String(e.message||e).slice(0,260))}
}
