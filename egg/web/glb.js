// Reads the uncompressed GLB files in web/models. Everything from one file is loaded once
// and shared, so a hundred trees need one download and one geometry each.
import * as T from './vendor/three.module.min.js'

const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4},arrays={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}
const files=new Map()
async function read(url){
  const response=await fetch(url);if(!response.ok)throw Error('No model at '+url)
  const buffer=await response.arrayBuffer(),view=new DataView(buffer)
  if(view.getUint32(0,true)!==0x46546c67)throw Error('Not a model: '+url)
  const length=view.getUint32(12,true),json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,length))),start=20+length+8
  return {json,buffer,start}
}
// `keep` remembers what has to be freed with the scene.
export async function loadModel(url,keep=v=>v){
  if(!files.has(url)){
    const file=read(url);files.set(url,file)
    // A failed download is not remembered. The next caller asks again.
    file.catch(()=>{if(files.get(url)===file)files.delete(url)})
  }
  const {json:j,buffer,start}=await files.get(url)
  const span=i=>{const v=j.bufferViews[i];return [start+(v.byteOffset||0),v.byteLength,v.byteStride]}
  const accessor=i=>{
    const a=j.accessors[i],[at,,stride]=span(a.bufferView),A=arrays[a.componentType],n=sizes[a.type],from=at+(a.byteOffset||0),step=stride||n*A.BYTES_PER_ELEMENT
    const out=new A(a.count*n)
    if(step===n*A.BYTES_PER_ELEMENT)out.set(new A(buffer.slice(from,from+a.count*step)))
    else for(let k=0;k<a.count;k++)out.set(new A(buffer.slice(from+k*step,from+k*step+n*A.BYTES_PER_ELEMENT)),k*n)
    return new T.BufferAttribute(out,n,!!a.normalized)
  }
  const images=await Promise.all((j.images||[]).map(q=>{const [at,size]=span(q.bufferView);return createImageBitmap(new Blob([new Uint8Array(buffer,at,size)],{type:q.mimeType}),{colorSpaceConversion:'none',premultiplyAlpha:'none'})}))
  const texture=(t,color)=>{
    if(!t)return null
    const m=keep(new T.Texture(images[j.textures[t.index].source]));m.flipY=false;m.wrapS=m.wrapT=T.RepeatWrapping;m.anisotropy=8;m.colorSpace=color?T.SRGBColorSpace:T.NoColorSpace;m.needsUpdate=true;return m
  }
  const materials=(j.materials||[]).map(m=>{
    const p=m.pbrMetallicRoughness||{},c=p.baseColorFactor||[1,1,1,1],rough=texture(p.metallicRoughnessTexture)
    const out=keep(new T.MeshStandardMaterial({name:m.name||'',color:new T.Color(c[0],c[1],c[2]),map:texture(p.baseColorTexture,true),roughness:p.roughnessFactor??1,metalness:Math.min(.85,p.metallicFactor??1),roughnessMap:rough,metalnessMap:rough,
      normalMap:texture(m.normalTexture),emissive:new T.Color(...(m.emissiveFactor||[0,0,0])),emissiveMap:texture(m.emissiveTexture,true),emissiveIntensity:m.extensions?.KHR_materials_emissive_strength?.emissiveStrength??1,side:m.doubleSided?T.DoubleSide:T.FrontSide}))
    if(m.alphaMode==='BLEND')Object.assign(out,{transparent:true,opacity:c[3],depthWrite:false})
    if(m.alphaMode==='MASK')out.alphaTest=m.alphaCutoff??.5
    out.userData.shared=true;return out
  })
  const plain=keep(new T.MeshStandardMaterial())
  const meshes=(j.meshes||[]).map(m=>m.primitives.map(p=>{
    const g=keep(new T.BufferGeometry()),a=p.attributes
    g.setAttribute('position',accessor(a.POSITION));if(a.NORMAL!==undefined)g.setAttribute('normal',accessor(a.NORMAL));if(a.TEXCOORD_0!==undefined)g.setAttribute('uv',accessor(a.TEXCOORD_0))
    if(p.indices!==undefined)g.setIndex(accessor(p.indices));if(a.NORMAL===undefined)g.computeVertexNormals()
    g.userData.shared=true;return {geometry:g,material:materials[p.material]||plain}
  }))
  const nodes={}
  const build=i=>{
    const q=j.nodes[i],g=new T.Group();g.name=q.name||'';nodes[g.name]=g
    if(q.matrix)g.applyMatrix4(new T.Matrix4().fromArray(q.matrix));else{if(q.translation)g.position.fromArray(q.translation);if(q.rotation)g.quaternion.fromArray(q.rotation);if(q.scale)g.scale.fromArray(q.scale)}
    if(q.mesh!==undefined)for(const p of meshes[q.mesh]){const m=new T.Mesh(p.geometry,p.material);m.castShadow=!p.material.transparent;m.receiveShadow=true;g.add(m)}
    for(const k of q.children||[])g.add(build(k))
    return g
  }
  const root=new T.Group();for(const i of j.scenes[j.scene||0].nodes)root.add(build(i))
  root.updateMatrixWorld(true)
  return {root,nodes}
}
// The parts of one node as plain geometry, ready for instancing.
export function pieces(node){
  const out=[];node.traverse(m=>{if(m.isMesh)out.push({geometry:m.geometry,material:m.material})});return out
}
