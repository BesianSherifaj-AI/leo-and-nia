// One coloured mesh serves on the machine, on the tray and in a hand. The
// slice is taken from its actual triangles, including holes and separate parts.
import {material,knownSurface} from './materials.js'
import * as T from './vendor/three.module.min.js'
import * as blocks from './blocks.js'
import {vehicleKit,vehicleMounts} from './vehiclekit.js'
import {easedBox} from './masonry.js'
import {kinds} from './grid.js'
import {colours,materials} from './forms.js'
import {solidGeometry,printForm} from './shapes3d.js'
import {machineView} from './workview.js'
import {isMachine} from './things.js'

const pi=Math.PI,unit=[1,1,1],v3=(...p)=>new T.Vector3(...p)
export function batch(){
  const arrays=[],v=v3(),n=v3(),c=new T.Color()
  let vertices=0,elements=0
  function add(g,tint,at=[0,0,0],size=unit,rot=[0,0,0],matrix){
    const m=matrix||new T.Matrix4().compose(v3(...at),new T.Quaternion().setFromEuler(new T.Euler(...rot)),v3(...size))
    const {position,normal,color}=g.attributes
    if(!position||!normal)return
    arrays.push({position,normal,color,tint:new T.Color(tint),index:g.index?.array,m})
    vertices+=position.count;elements+=g.index?.count||position.count
  }
  function bake(){
    const g=new T.BufferGeometry(),p=new Float32Array(vertices*3),norm=new Float32Array(vertices*3),rgb=new Float32Array(vertices*3)
    const indices=vertices>65535?new Uint32Array(elements):new Uint16Array(elements)
    let a=0,b=0
    for(const {position,normal,color,tint,index,m} of arrays){
      const nm=new T.Matrix3().getNormalMatrix(m)
      for(let i=0;i<position.count;i++){
        const offset=(a+i)*3
        v.fromBufferAttribute(position,i).applyMatrix4(m).toArray(p,offset)
        n.fromBufferAttribute(normal,i).applyNormalMatrix(nm).toArray(norm,offset)
        if(color)c.fromBufferAttribute(color,i).multiply(tint).toArray(rgb,offset)
        else tint.toArray(rgb,offset)
      }
      if(index)for(let i=0;i<index.length;i++)indices[b++]=a+index[i]
      else for(let i=0;i<position.count;i++)indices[b++]=a+i
      a+=position.count
    }
    for(const [name,array] of [['position',p],['normal',norm],['color',rgb]])g.setAttribute(name,new T.BufferAttribute(array,3))
    g.setIndex(new T.BufferAttribute(indices,1))
    return g
  }
  return {add,bake}
}

function relief(lines,add){
  // Rasterise erasers as well as strokes, then turn horizontal runs of
  // identical pigment into raised ribs on a solid ceramic plaque.
  const w=192,h=96,canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  const g=canvas.getContext('2d',{willReadFrequently:true})
  g.lineCap='round'
  for(const [u,v,x,y,color,width,style] of lines){
    g.globalCompositeOperation=style==='eraser'?'destination-out':'source-over'
    g.strokeStyle=color;g.lineWidth=Math.max(1,width*w)
    g.beginPath();g.moveTo(u*w,v*h);g.lineTo(x*w,y*h);g.stroke()
  }
  const data=g.getImageData(0,0,w,h).data
  const value=i=>data[i*4+3]>85?(data[i*4]<<16)+(data[i*4+1]<<8)+data[i*4+2]:-1
  const cube=new T.BoxGeometry()
  add(cube,0xede2ce,[w/2,h/2,0],[w+6,h+6,6])
  for(let y=0;y<h;y++)for(let x=0;x<w;){
    let end=x+1
    const color=value(y*w+x)
    while(end<w&&value(y*w+end)===color)end++
    if(color>=0)add(cube,color,[(x+end)*.5,h-y-.5,4.5],[end-x,1,3.4])
    x=end
  }
}

const primitive={
  tube:()=>new T.CylinderGeometry(.5,.5,1,28),cone:()=>new T.ConeGeometry(.5,1,28),
  wheel:()=>primitive.tube().rotateZ(pi/2),ring:()=>new T.TorusGeometry(.4,.1,12,32),
  ball:()=>new T.SphereGeometry(.5,24,16),box:()=>easedBox(1,1,1,.035)
}
const spin=dir=>dir>3?[dir===4?pi/2:-pi/2,0,0]:[0,-dir*pi/2,0]
function blockGeo(id){
  return blocks.blockGeometry(id,'near',true)
}
export function addSupports(add,model,dimensions){
  if(!model?.posts?.length)return
  const cube=new T.BoxGeometry(),scale=dimensions.map((v,i)=>v/model.box.size[i])
  for(const [x,y,z,w,h] of model.posts){
    const at=[x,y,z].map((v,i)=>(v-model.box.center[i])*scale[i])
    add(cube,0x90bac4,at,[w,h,w].map((v,i)=>v*scale[i]))
  }
}
export function printGeometry(a,kit={},span=a.span,printing=false){
  const {add,bake}=batch()
  if(a.block){
    const geo=blockGeo(a.block),tint=0xffffff
    const side=Math.ceil(Math.cbrt(a.count))
    for(let i=0;i<a.count;i++)add(geo,tint,[i%side*1.03,Math.floor(i/(side*side))*1.03,Math.floor(i/side)%side*1.03])
  }else if(a.kind==='drawing')relief(a.lines,add)
  else if(a.kind==='solid'){
    const model=a.assets[a.ref]?.data?.model
    if(printing&&model)addSupports(add,model,model.box.size)
    add(solidGeometry(a.assets,a.ref),model?0xffffff:0x3c9897,[0,0,0],model?.box.size||unit)
  }
  else if(a.kind==='build'){
    const cache=new Map(),box=primitive.box()
    for(const [x,y,z,id,dir=0] of a.cells){
      const k=kinds[id]
      if(!cache.has(id))cache.set(id,k&&(k.form!=='cube'||k.part||k.family==='brick'||k.family==='wood')?blocks.blockGeometry(id,a.cells.length>160?'far':'near',true):box)
      const g=cache.get(id)
      add(g,g!==box?0xffffff:k?.color||(/^#/.test(id)?id:0xaaa9a4),[x+.5,y+.5,z+.5],unit,spin(dir))
    }
    for(const f of a.forms){
      const rot=[f.tilt||0,-(f.turn||0),f.roll||0].map(x=>x*pi/180)
      const tint=!materials.includes(f.mat)&&knownSurface(f.mat)?.color||colours[f.color]
      add(printForm(f,a.assets),tint,[f.x*2,f.y*2,f.z*2],[f.w*2,f.h*2,f.d*2],[...rot,'YXZ'])
    }
  }else if(isMachine(a.thing)){
    const machine=machineView(new T.Group(),a.thing,a.assets)
    machine.root.updateMatrixWorld(true)
    machine.root.traverseVisible(m=>{if(m.isMesh)add(m.geometry,m.material.color,null,null,null,m.matrixWorld)})
    machine.dispose()
  }else{
    const fittings=vehicleKit(g=>g),mounts=new T.Group()
    vehicleMounts(mounts,a.thing)
    for(const m of mounts.children)add(m.geometry,m.material.color,[5,0,5])
    for(const p of a.thing.parts){
      const rot=p.tilt.map(x=>x*pi/180),[w,h,d]=p.size
      const shape=p.shape==='wheel'&&h<Math.min(w,d)*.5?'tube':p.shape
      const detail=kit[shape]||fittings(p,a.thing)
      const size=[w,h,!detail&&shape==='ring'?Math.max(w,h)*.9:d]
      if(detail)for(const q of detail)add(q.geometry,q.material.name==='paint'?p.color:q.material.color,p.at,size,rot)
      else add((primitive[shape]||primitive.box)(),p.color,p.at,size,rot)
    }
  }
  const g=bake()
  g.computeBoundingBox()
  const box=g.boundingBox,center=box.getCenter(v3()),size=box.getSize(v3()),scale=span/Math.max(size.x,size.y,size.z,1e-4)
  g.translate(-center.x,-box.min.y,-center.z).scale(scale,scale,scale)
  return g
}

// Intersect every straddling triangle with y, then stitch matching endpoints.
// Disconnected contours use travel moves with the heater off.
export function outline(g,y){
  const p=g.attributes.position.array,ix=g.index.array,ends=new Map(),edges=[]
  let distance=0
  function edge(i,j){
    const a=p[i+1],b=p[j+1]
    if((a<y)===(b<y))return
    const t=(y-a)/(b-a),x=p[i]+(p[j]-p[i])*t,z=p[i+2]+(p[j+2]-p[i+2])*t
    const key=Math.round(x*1e5)*1e7+Math.round(z*1e5)
    let point=ends.get(key)
    if(!point){point={x,z,list:[]};ends.set(key,point)}
    return point
  }
  for(let n=0;n<ix.length;n+=3){
    const i=ix[n]*3,j=ix[n+1]*3,k=ix[n+2]*3
    if((p[i+1]<y)===(p[j+1]<y)&&(p[j+1]<y)===(p[k+1]<y))continue
    const a=edge(i,j),b=edge(j,k),c=edge(k,i),start=a||b,stop=c||b
    if(start===stop)continue
    const e={start,stop}
    start.list.push(e);stop.list.push(e);edges.push(e)
  }
  const path=[],loops=[]
  let prev
  for(const first of edges){
    if(first.seen)continue
    let edge=first,from=edge.start
    const loop=[]
    while(edge){
      loop.push(from)
      const to=edge.start===from?edge.stop:edge.start
      if(prev&&prev!==from){
        distance+=Math.hypot(from.x-prev.x,from.z-prev.z)
        path.push({a:prev,b:from,distance,travel:true})
      }
      distance+=Math.hypot(from.x-to.x,from.z-to.z);path.push({a:from,b:to,distance})
      edge.seen=true;from=prev=to;edge=to.list.find(e=>!e.seen)
    }
    if(from===first.start&&loop.length>=3)loops.push(loop)
  }
  const at=t=>{
    const d=t*distance
    let lo=0,hi=path.length-1
    if(hi<0)return {x:0,z:0,travel:true}
    while(lo<hi){const mid=(lo+hi)>>1;if(path[mid].distance<d)lo=mid+1;else hi=mid}
    const {a,b,distance:end,travel}=path[lo],start=path[lo-1]?.distance||0,u=(d-start)/(end-start||1)
    return {x:a.x+(b.x-a.x)*u,z:a.z+(b.z-a.z)*u,travel:!!travel}
  }
  at.cap=()=>layerCap(loops,y)
  return at
}
// Close the current cut. Nested contours alternate between solid islands and
// holes, so a pipe or an arch never gets a solid rectangular lid.
function layerCap(loops,y){
  if(!loops.length||loops.length>256||loops.reduce((n,r)=>n+r.length,0)>6000)return null
  const contours=loops.map(loop=>{
    const points=loop.map(q=>new T.Vector2(q.x,q.z))
    return {points,area:Math.abs(T.ShapeUtils.area(points)),holes:[],depth:0}
  }).sort((a,b)=>b.area-a.area)
  function inside({x,y},ring){
    let odd=false
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[i],b=ring[j]
      if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)odd=!odd
    }
    return odd
  }
  for(let i=1;i<contours.length;i++){
    const child=contours[i]
    for(let j=i-1;j>=0;j--){
      const parent=contours[j]
      if(!inside(child.points[0],parent.points))continue
      child.depth=parent.depth+1
      if(child.depth%2)parent.holes.push(child.points)
      break
    }
  }
  const vertices=[]
  for(const {depth,points,holes} of contours)if(depth%2===0){
    const triangles=T.ShapeUtils.triangulateShape(points,holes),coords=points.concat(...holes)
    for(const tri of triangles)for(const i of tri)vertices.push(coords[i].x,y,coords[i].y)
  }
  if(!vertices.length)return null
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.computeVertexNormals();return g
}
export function sliceMaterial(){
  const m=material('pla',{color:0xffffff,scale:.15,indoor:true}).clone()
  m.vertexColors=true;m.side=T.DoubleSide
  m.customProgramCacheKey=()=> 'egg-print-slice-1'
  const finish=m.onBeforeCompile.bind(m)
  const plane=m.userData.plane={value:100},heat=m.userData.heat={value:1}
  m.onBeforeCompile=q=>{
    finish(q)
    q.uniforms.plane=plane;q.uniforms.heat=heat
    q.vertexShader='varying float buildY;\n'+q.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nbuildY=position.y;')
    q.fragmentShader='varying float buildY;uniform float plane,heat;\n'+q.fragmentShader
      .replace('#include <clipping_planes_fragment>','if(buildY>plane)discard;\n#include <clipping_planes_fragment>')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=heat*vec3(4.2,.82,.065)*(1.-smoothstep(.0014,.009,plane-buildY)); diffuseColor.rgb*=.946+.054*sin(buildY*2850.)*(1.-smoothstep(.6,2.7,fwidth(buildY)*2850.));')
  }
  return m
}
