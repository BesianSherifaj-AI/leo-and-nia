// Convert world geometry to metres in a self-contained, Y-up GLB.
import * as T from './vendor/three.module.min.js'
import {isMachine,thingSize} from './things.js'
import {exportGLB} from './modellerIO.js'
import {shade} from './modellerMesh.js'
import {patternCanvas,paintBoard} from './ink.js'

const limit=12_000_000
const fail=m=>{throw Error(m)}
const pad=n=>(n+3)&~3

function glb(parts){
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],
    buffers:[],bufferViews:[],accessors:[]}
  let offset=0
  const chunks=[]
  function bytes(array){
    if(offset+array.byteLength>limit)fail('GLB exceeds 12 MB.')
    const i=doc.bufferViews.push({buffer:0,byteLength:array.byteLength,byteOffset:offset})-1
    chunks.push(new Uint8Array(array.buffer,array.byteOffset,array.byteLength))
    offset+=pad(array.byteLength)
    return i
  }
  function field(a,type,extra={}){
    const count=a.length/({VEC2:2,VEC3:3,SCALAR:1}[type])
    return doc.accessors.push({bufferView:bytes(a),componentType:a instanceof Uint32Array?5125:5126,type,count,...extra})-1
  }
  for(const part of parts){
    const {positions,indices,colors,uv,image,mime}=part
    const min=[Infinity,Infinity,Infinity],max=min.map(v=>-v)
    for(let i=0;i<positions.length;i++){
      const k=i%3,v=positions[i]
      if(!Number.isFinite(v))fail('The object has invalid vertex coordinates.')
      min[k]=Math.min(min[k],v)
      max[k]=Math.max(max[k],v)
    }
    const attributes={POSITION:field(positions,'VEC3',{min,max})}
    if(colors)attributes.COLOR_0=field(colors,'VEC3')
    const pbr={baseColorFactor:[...(part.color||[1,1,1]),1],metallicFactor:part.metal??0,roughnessFactor:part.rough??.65}
    if(uv&&image?.byteLength){
      attributes.TEXCOORD_0=field(uv,'VEC2')
      doc.images=[{bufferView:bytes(new Uint8Array(image)),mimeType:mime}]
      doc.textures=[{source:0}]
      pbr.baseColorTexture={index:0}
    }
    const material=doc.materials.push({pbrMetallicRoughness:pbr})-1
    const primitive={attributes,material}
    if(indices)primitive.indices=field(indices,'SCALAR')
    doc.scenes[0].nodes.push(doc.nodes.length)
    doc.nodes.push({name:part.name,mesh:doc.meshes.length})
    doc.meshes.push({primitives:[primitive]})
  }
  if(!parts.length)fail('No mesh geometry is available for this thing.')
  doc.buffers.push({byteLength:offset})
  const json=new TextEncoder().encode(JSON.stringify(doc)),length=pad(json.length)
  const out=new Uint8Array(28+length+offset)
  new Uint32Array(out.buffer,0,5).set([0x46546c67,2,out.length,length,0x4e4f534a])
  out.fill(32,20,20+length);out.set(json,20)
  new Uint32Array(out.buffer,20+length,2).set([offset,0x004e4942])
  let at=28+length
  for(const chunk of chunks){out.set(chunk,at);at+=pad(chunk.byteLength)}
  return out
}

function geometryPart(g,matrix,name,mat){
  const a=g.attributes.position,positions=new Float32Array(a.count*3),p=new T.Vector3()
  for(let i=0;i<a.count;i++)p.fromBufferAttribute(a,i).applyMatrix4(matrix).toArray(positions,i*3)
  const mirrored=matrix.determinant()<0
  const indices=g.index?Uint32Array.from(g.index.array):mirrored?Uint32Array.from({length:a.count},(_,i)=>i):undefined
  if(mirrored)indices.reverse()
  const attr=g.attributes.color
  let colors
  if(attr){
    colors=new Float32Array(attr.count*3)
    for(let i=0;i<attr.count;i++)p.fromBufferAttribute(attr,i).toArray(colors,i*3)
  }
  return {name,positions,indices,colors,color:mat?.color?.toArray(),metal:mat?.metalness,rough:mat?.roughness}
}

function renderedParts(root,thingId){
  root.updateWorldMatrix(true,true)
  const inverse=root.matrixWorld.clone().invert().premultiply(new T.Matrix4().makeScale(...root.scale)),parts=[]
  let triangles=0
  const instance=new T.Matrix4()
  function visit(mesh,selected=false){
    if(!selected&&!mesh.visible)return
    if(mesh.isLOD){
      if(mesh.levels.length)visit(mesh.levels[0].object,true)
      return
    }
    for(const child of mesh.children)visit(child)
    const g=mesh.geometry
    if(!mesh.isMesh||!g?.attributes.position||(thingId&&mesh.userData.thing!==thingId))return
    const count=mesh.isInstancedMesh?mesh.count:1
    triangles+=count*(g.index?.count??g.attributes.position.count)/3
    if(triangles>60000||parts.length+count>512)fail('Rendered object exceeds 60,000 triangles or 512 parts.')
    const base=new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)
    for(let i=0;i<count;i++){
      if(mesh.isInstancedMesh)mesh.getMatrixAt(i,instance)
      const part=geometryPart(g,mesh.isInstancedMesh?base.clone().multiply(instance):base,mesh.name,mesh.material)
      if(mesh.instanceColor){
        const color=new T.Color()
        mesh.getColorAt(i,color)
        part.color=color.multiply(mesh.material.color).toArray()
      }
      parts.push(part)
    }
  }
  visit(root,true)
  return parts
}

async function assembledParts(s,t){
  const parent=new T.Group(),solids=s.work?.solids||s.work?.shelf,local={...t,x:0,y:0,z:0,yaw:0}
  if(t.vehicle){
    const {vehicleView}=await import('./vehicleview.js')
    const view=vehicleView(parent,local,solids)
    try{
      view.update({...local,turned:0},s.time||0)
      return renderedParts(view.root,t.id)
    }finally{view.dispose()}
  }
  const {machineView}=await import('./workview.js')
  const view=machineView(parent,local,solids)
  try{
    if(view.errors.length)fail('Could not export '+view.errors[0].part+'. '+view.errors[0].text)
    view.root.scale.setScalar(t.editScale||1)
    return renderedParts(view.root)
  }finally{view.dispose()}
}

async function printedParts(t){
  const print=t.printed,model=print.assets?.[print.ref]?.data?.model,span=print.span*(t.editScale||1)
  if(model){
    const origin=[model.box.center[0],model.box.lo[1],model.box.center[2]],scale=span/model.box.span
    return model.parts.map(part=>{
      const {positions,indices}=shade(part),f=part.finish
      for(let i=0;i<positions.length;i++)positions[i]=(positions[i]-origin[i%3])*scale
      return {positions,indices,name:part.name,color:new T.Color(f.color).toArray(),metal:f.metal,rough:f.rough}
    })
  }
  const {printGeometry}=await import('./printslice.js')
  const geometry=printGeometry(print,{},span)
  try{
    if(geometry.index.count>180000)fail('Printed object exceeds 60,000 triangles.')
    return [geometryPart(geometry,new T.Matrix4(),t.name)]
  }finally{geometry.dispose()}
}

// A simple gadget can also be exported before the first viewer has seen it.
function gadgetParts(t){
  if(!t.parts?.length)fail('The rendered geometry for this thing is unavailable.')
  const scale=thingSize(t)*(t.editScale||1)/10
  const shapes={box:()=>new T.BoxGeometry(),ball:()=>new T.SphereGeometry(.5,20,14),
    cone:()=>new T.ConeGeometry(.5,1,22),tube:()=>new T.CylinderGeometry(.5,.5,1,22),
    ring:()=>new T.TorusGeometry(.4,.1,10,28),wheel:()=>new T.CylinderGeometry(.5,.5,1,24).rotateZ(Math.PI/2)}
  return t.parts.slice(0,t.done??t.parts.length).map(q=>{
    if(!Object.hasOwn(shapes,q.shape))fail('The rendered mesh for this part is unavailable.')
    const [x,y,z]=q.at,[w,h,d]=q.size
    const kind=q.shape==='wheel'&&h<w*.5&&h<d*.5?'tube':q.shape
    const g=shapes[kind]()
    const m=new T.Matrix4().makeRotationFromEuler(new T.Euler(...q.tilt.map(T.MathUtils.degToRad)))
    m.scale(new T.Vector3(w,h,kind==='ring'?Math.max(w,h)*.9:d).multiplyScalar(scale))
    m.setPosition((x-5)*scale,y*scale,(z-5)*scale)
    try{return geometryPart(g,m,q.name,{color:new T.Color(q.color)})}finally{g.dispose()}
  })
}

function asBase64(bytes){
  if(bytes.length>limit)fail('Export exceeds 12 MB.')
  let value=''
  for(let i=0;i<bytes.length;i+=8192)value+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(value)
}
async function png(canvas){
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
  if(!blob)fail('Could not encode the picture as PNG.')
  return new Uint8Array(await blob.arrayBuffer())
}
async function fromDrive(t,headers){
  const {loadMade,readMadeMesh}=await import('./imports.js')
  const response=await loadMade(t.made,{headers})
  if(!response.ok)fail('Imported source is unavailable.')
  if(t.made.kind==='image'){
    if(t.made.format==='png')return new Uint8Array(await response.arrayBuffer())
    const bitmap=await createImageBitmap(await response.blob())
    try{
      const canvas=document.createElement('canvas')
      canvas.width=bitmap.width;canvas.height=bitmap.height
      canvas.getContext('2d').drawImage(bitmap,0,0)
      return await png(canvas)
    }finally{bitmap.close()}
  }
  if(t.made.kind!=='mesh')fail('Export a model or a picture.')
  const mesh=readMadeMesh(await response.arrayBuffer())
  const scale=t.madeSize*(t.editScale||1),tint=new T.Color(t.madePaint||'#ffffff').toArray()
  const positions=Float32Array.from(mesh.positions,v=>v*scale)
  const colors=Float32Array.from(mesh.colors,(v,i)=>v/255*tint[i%3])
  return glb([{...mesh,positions,colors,name:t.name}])
}

export async function exportImported(s,n,step,{headers,modelRoot}={}){
  const name=String(step.name||step.target||'').trim()
  if(!name)fail('Name the thing or picture to export.')
  const same=v=>v!=null&&String(v).toLowerCase()===name.toLowerCase()
  const thing=s.things?.find(t=>same(t.id))||s.things?.find(t=>same(t.name))
  const drawing=[...(s.gallery||[]),...(s.album||[])].find(g=>same(g.id)||same(g.title))
  const model=Object.values(s.work?.shelf||{}).find(g=>g.data?.model&&(same(g.ref)||same(g.name)))?.data.model
  const isBoard=same('board')||same('garden board')
  let data,ext='glb'
  if(thing?.made){
    data=await fromDrive(thing,headers)
    if(thing.made.kind==='image')ext='png'
  }else if(thing){
    const root=modelRoot?.(thing.id)
    const parts=root&&renderedParts(root,thing.vehicle?thing.id:undefined)
    if(parts?.length)data=glb(parts)
    else if(thing.printed)data=glb(await printedParts(thing))
    else if(thing.vehicle||isMachine(thing))data=glb(await assembledParts(s,thing))
    else data=glb(gadgetParts(thing))
  }else if(model)data=new Uint8Array(exportGLB(model))
  else if(drawing?.lines||isBoard){
    ext='png'
    if(isBoard){
      const c=document.createElement('canvas')
      c.width=2048;c.height=1024
      const ctx=c.getContext('2d')
      ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height)
      paintBoard(c,same('board')?s.lines:s.boards.garden.lines)
      data=await png(c)
    }else data=await png(patternCanvas(drawing.lines,2048))
  }else fail('No thing, model or picture with that name was found.')
  const fallback=name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100)
  const path=(step.path||'/drive/world/'+fallback+'.'+ext).replace(/^world\//,'/drive/world/')
  if(!path.startsWith('/drive/world/')||path.split('/').some(x=>x==='..'||x==='.')||path.includes('\\')||!path.toLowerCase().endsWith('.'+ext))
    fail('Use a .'+ext+' path below /drive/world.')
  return {path,data:asBase64(data)}
}
