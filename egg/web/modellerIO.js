// Local file import is host-only. The Linux printer accepts just STL in mm.
import {Matrix4,Vector3,Quaternion} from './vendor/three.module.min.js'
import {MAX_TRI,pack,unpack,shade,fail,vec,sub,unit,cross,xyz} from './modellerMesh.js'
const pad=n=>(n+3)&~3
const GLB=0x46546c67,JSON_TYPE=0x4e4f534a,BIN=0x004e4942
const MAX_BYTES=4000000
export function exportSTL(model){
  const rows=model.parts.map(unpack),n=rows.reduce((s,m)=>s+m.ix.length/3,0)
  const out=new ArrayBuffer(84+n*50),v=new DataView(out)
  v.setUint32(80,n,true)
  let k=84
  for(const {p,ix} of rows)for(let i=0;i<ix.length;i+=3){
    const tri=[0,1,2].map(j=>xyz(p,ix[i+j]).map(x=>x*10))
    const normal=unit(cross(sub(tri[1],tri[0]),sub(tri[2],tri[0])))
    for(const x of [normal,...tri].flat()){v.setFloat32(k,x,true);k+=4}
    k+=2
  }
  return out
}
export function exportGLB(model){
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],accessors:[],bufferViews:[],buffers:[]}
  let offset=0
  const bytes=[]
  function field(a,type,extra={}){
    bytes.push(new Uint8Array(a.buffer))
    const bufferView=doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:a.byteLength})-1
    offset+=pad(a.byteLength)
    return doc.accessors.push({bufferView,type,componentType:a instanceof Float32Array?5126:5125,count:a.length/(type==='VEC3'?3:1),...extra})-1
  }
  for(const [i,part] of model.parts.entries()){
    const {positions,normals,indices}=shade(part)
    const POSITION=field(positions.map(v=>v/100),'VEC3',{min:part.lo.map(x=>x/100),max:part.hi.map(x=>x/100)})
    const NORMAL=field(normals,'VEC3')
    doc.scenes[0].nodes.push(i);doc.nodes.push({mesh:i,name:part.name})
    doc.meshes.push({primitives:[{attributes:{POSITION,NORMAL},indices:field(indices,'SCALAR'),material:i}]})
    const f=part.finish,rgb=[1,3,5].map(k=>(parseInt(f.color.slice(k,k+2),16)/255)**2.2)
    doc.materials.push({name:part.material,pbrMetallicRoughness:{baseColorFactor:[...rgb,1],metallicFactor:f.metal,roughnessFactor:f.rough}})
  }
  doc.buffers.push({byteLength:offset})
  const json=new TextEncoder().encode(JSON.stringify(doc)),len=pad(json.length)
  const buffer=new ArrayBuffer(28+len+offset),u=new Uint8Array(buffer)
  new Uint32Array(buffer,0,5).set([GLB,2,buffer.byteLength,len,JSON_TYPE])
  u.fill(32,20,20+len);u.set(json,20)
  new Uint32Array(buffer,20+len,2).set([offset,BIN])
  let start=28+len
  for(const a of bytes){u.set(a,start);start+=pad(a.length)}
  return buffer
}
export function importPrintSTL(stl,material){
  if(typeof stl!=='string'||stl.length>4*Math.ceil(MAX_BYTES/3))fail('Use an STL file up to 4 MB.')
  const buffer=Uint8Array.from(atob(stl),c=>c.charCodeAt(0)).buffer
  const [part]=importModel(buffer,{stlOnly:true})
  part.material=material
  return [part]
}
// Test exact welded edges before 16-bit packing can hide a crack from Manifold.
function checkSTLEdges(ix){
  const edges=new Map()
  for(let i=0;i<ix.length;i++){
    const a=ix[i],b=ix[i%3===2?i-2:i+1],key=a+','+b
    if(a===b||edges.has(key))fail('Broken STL shell. Check repeated edges and face winding.')
    edges.set(key,b+','+a)
  }
  for(const reverse of edges.values())if(!edges.has(reverse))fail('Open or broken shell. A manifold STL needs two faces per edge.')
}
export function importModel(buffer,{stlOnly=false}={}){
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength>MAX_BYTES||buffer.byteLength<28)fail('Use a GLB or STL up to 4 MB.')
  const v=new DataView(buffer),u=i=>v.getUint32(i,true),f=i=>v.getFloat32(i,true),out=[]
  if(stlOnly&&u(0)===GLB)fail('The printer needs an STL file in millimetres.')
  let total=0
  function part(name,material,p,ix){
    if(out.length>=96||(total+=ix.length/3)>MAX_TRI)fail('Limit 96 layers and 20000 triangles.')
    // Weld normal and UV seams for solid operations. Winding is checked again in the worker.
    const map=new Map(),points=[],tri=[]
    for(const id of ix){
      if(!Number.isInteger(id)||id<0||id>=p.length/3)fail('Bad file index.')
      const q=xyz(p,id),key=q.join(',')
      if(!map.has(key)){map.set(key,points.length/3);points.push(...q)}
      tri.push(map.get(key))
    }
    if(stlOnly)checkSTLEdges(tri)
    out.push({name:String(name||'Layer').slice(0,40),material,...pack(points,tri)})
  }
  if(u(0)!==GLB){
    if((buffer.byteLength<84||84+50*u(80)!==buffer.byteLength)&&
       /^\s*solid\b/i.test(new TextDecoder().decode(buffer.slice(0,64)))){
      const p=[],ix=[]
      for(const row of new TextDecoder().decode(buffer).split(/\r?\n/)){
        const words=row.trim().split(/\s+/)
        if(words[0].toLowerCase()!=='vertex')continue
        if(words.length!==4)fail('Invalid ASCII STL vertex.')
        if(ix.length>=MAX_TRI*3)fail('STL exceeds '+MAX_TRI+' triangles.')
        ix.push(ix.length);p.push(...vec(words.slice(1).map(x=>Number(x)/10)))
      }
      part('STL','ceramic',p,ix)
      return out
    }
    if(buffer.byteLength<84||84+50*u(80)!==buffer.byteLength)fail('Expected binary STL in mm or uncompressed GLB.')
    if(u(80)>MAX_TRI)fail('STL exceeds '+MAX_TRI+' triangles.')
    const p=[],ix=[]
    for(let j=0;j<u(80);j++)for(let i=0;i<9;i++){p.push(f(96+50*j+4*i)/10);if(i%3===0)ix.push(ix.length)}
    part('STL','ceramic',p,ix)
    return out
  }
  const length=u(12),base=28+length
  if(u(4)!==2||u(8)!==buffer.byteLength||u(16)!==JSON_TYPE||base>buffer.byteLength||u(base-4)!==BIN||u(base-8)+base!==buffer.byteLength)fail('Invalid GLB chunks.')
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,length)))
  if(doc.buffers?.length!==1||doc.buffers[0].uri||doc.images?.some(i=>i.uri)||doc.extensionsRequired?.length||doc.skins?.length)fail('Use static, self-contained, uncompressed GLB.')
  function read(id,n){
    const a=doc.accessors[id],b=doc.bufferViews[a.bufferView]
    if(a.type!==(n===1?'SCALAR':'VEC3')||a.sparse||b.buffer!==0||!Number.isInteger(a.count)||a.count<1||a.count>60000)fail('Unsupported GLB accessor.')
    const size=n===3?(a.componentType===5126?4:0):({5125:4,5123:2,5121:1})[a.componentType]
    const offset=(b.byteOffset||0)+(a.byteOffset||0),stride=b.byteStride||size*n
    if(!size||!Number.isInteger(offset)||offset<0||!Number.isInteger(stride)||stride<size*n||offset+(a.count-1)*stride+n*size>buffer.byteLength-base)fail('GLB buffer range.')
    return Array.from({length:a.count*n},(_,i)=>{
      const k=base+offset+Math.floor(i/n)*stride+i%n*size
      return n===3?f(k):size===4?u(k):size===2?v.getUint16(k,true):v.getUint8(k)
    })
  }
  let visited=0
  function visit(id,parent,depth){
    if(depth>32||++visited>256)fail('GLB node limit or cycle.')
    const node=doc.nodes[id],m=new Matrix4()
    if(node.matrix)m.fromArray(vec(node.matrix,16))
    else m.compose(new Vector3(...vec(node.translation||[0,0,0])),new Quaternion(...vec(node.rotation||[0,0,0,1],4)),new Vector3(...vec(node.scale||[1,1,1])))
    m.premultiply(parent)
    if(node.mesh!=null)for(const prim of doc.meshes[node.mesh].primitives){
      if((prim.mode??4)!==4)fail('Only triangle meshes are printable.')
      const p=read(prim.attributes.POSITION,3),ix=prim.indices==null?Array.from({length:p.length/3},(_,i)=>i):read(prim.indices,1)
      for(let i=0;i<p.length;i+=3)new Vector3().fromArray(p,i).applyMatrix4(m).multiplyScalar(100).toArray(p,i)
      if(m.determinant()<0)ix.reverse()
      const mat=doc.materials?.[prim.material],rgb=mat?.pbrMetallicRoughness?.baseColorFactor
      const color=rgb?'#'+rgb.slice(0,3).map(x=>Math.round(255*Math.min(1,Math.max(0,x))**(1/2.2)).toString(16).padStart(2,'0')).join(''):'ceramic'
      part(node.name,color,p,ix)
    }
    for(const child of node.children||[])visit(child,m,depth+1)
  }
  for(const id of doc.scenes[doc.scene||0].nodes)visit(id,new Matrix4(),0)
  if(!out.length)fail('The GLB has no printable objects.')
  return out
}
