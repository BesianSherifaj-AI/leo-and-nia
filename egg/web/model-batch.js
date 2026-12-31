// Indexed batches preserve small bevels and keep fixed trim in the same draw.
import * as T from './vendor/three.module.min.js'
import {easedBox} from './masonry.js'
import {material} from './materials.js'
const unit=[1,1,1],v3=(...p)=>new T.Vector3(...p)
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


export function finishesFor(keep){
  const table=new Map()
  return name=>{
    if(!table.has(name)){
      // A small glazed object has a continuous surface. The tile map includes grout.
      const m=keep(material(name==='ceramic'?'plastic':name,{color:0xffffff,wear:.19,scale:.39}).clone())
      if(name==='ceramic')m.roughness=.22
      m.vertexColors=true
      if(name==='steel'||name==='brass'){
        m.metalness=.62
        // Turned metal is smooth. The full tile relief glitters under a lamp.
        const f=m.surfaceUniforms?.surfaceFinish?.value.clone()
        if(f){f.x*=.12;f.y=0;m.surfaceUniforms={...m.surfaceUniforms,surfaceFinish:{value:f},surfaceWear:{value:.03}}}
        m.anisotropy=0
      }
      table.set(name,m)
    }
    return table.get(name)
  }
}

// One glowing lens per colour, shared by every gadget. A copy per gadget stayed on
// the graphics card after the gadget was rebuilt or taken away.
export function lensesFor(finishes,keep){
  const table=new Map()
  return color=>{
    let m=table.get(color)
    if(!m){
      m=keep(finishes('plastic').clone())
      m.emissive.set(color);m.emissiveIntensity=.9
      table.set(color,m)
    }
    return m
  }
}

// Coordinates stay in the builder's local frame. Merge only pieces with the same finish.
export function modelBatch(){
  const groups=new Map(),up=v3(0,1,0)
  let kind='plastic'
  function finish(name){kind=name}
  function add(g,c,at,size,rot,matrix){
    if(!groups.has(kind))groups.set(kind,batch())
    groups.get(kind).add(g,c,at,size,rot,matrix)
  }
  function box(c,x,y,z,w,h,d,r=.04,rot){add(easedBox(w,h,d,r),c,[x,y,z],unit,rot)}
  function rod(c,a,b,r,top=r,n=16){
    const p=v3(...a),axis=v3(...b).sub(p),g=new T.CylinderGeometry(top,r,axis.length(),n)
    p.addScaledVector(axis,.5)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize()))
    add(g,c,p.toArray())
  }
  function lathe(c,x,y,z,section,rot,n=32){
    add(new T.LatheGeometry(section.map(p=>new T.Vector2(...p)),n),c,[x,y,z],unit,rot)
  }
  function loop(c,x,y,z,r,t,rot=[Math.PI/2,0,0],n=32){
    add(new T.TorusGeometry(r,t,6,n),c,[x,y,z],unit,rot)
  }
  function oval(c,x,y,z,w,h,d,rot,n=16){add(new T.SphereGeometry(1,n,Math.ceil(n*.65)),c,[x,y,z],[w,h,d],rot)}
  function pipe(c,pts,r,n=14){add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>v3(...p))),n,r,6,false),c)}
  function build(){return Array.from(groups,([name,g])=>[name,g.bake()])}
  function mount(parent,keep,materials=finishesFor(keep)){
    const list=[]
    for(const [name,geometry] of build()){
      const m=new T.Mesh(keep(geometry),materials(name))
      m.castShadow=m.receiveShadow=true;parent.add(m);list.push(m)
    }
    return list
  }
  return {add,finish,box,rod,lathe,loop,oval,pipe,build,mount}
}
