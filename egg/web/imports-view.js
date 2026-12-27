import * as T from './vendor/three.module.min.js'
import {loadMade,readMadeMesh} from './imports.js'
import {drawingError} from './recovery.js'

const attribute=(data,size,normalize=false)=>new T.BufferAttribute(data,size,normalize)
const short=(v,max)=>Math.round(Math.max(-1,Math.min(1,v))*max)

function model(data){
  const g=new T.BufferGeometry()
  g.setAttribute('position',attribute(data.positions,3))
  g.computeVertexNormals()
  g.setAttribute('normal',attribute(Int8Array.from(g.attributes.normal.array,v=>short(v,127)),3,true))
  g.setAttribute('position',attribute(Int16Array.from(data.positions,v=>short(v*2,32767)),3,true))
  g.setAttribute('color',attribute(data.colors,3,true))
  g.setAttribute('uv',attribute(data.uv||new Uint8Array(data.positions.length*2/3),2))
  g.computeBoundingBox();g.computeBoundingSphere()
  return {geometry:g,scale:.5}
}

function box(t){
  const geometry=new T.BoxGeometry(2*t.half[0],2*t.half[1],2*t.half[2])
  const n=geometry.attributes.position.count,c=new Uint8Array(n*3),uv=geometry.attributes.uv
  const photo=t.made.kind==='image',all=t.appearance==='block texture'
  for(let i=0;i<n;i++){
    const face=Math.floor(i/4),image=photo&&(all||face===4||face===5&&t.appearance==='poster')
    c.set(image?[255,255,255]:photo?[105,63,36]:[49,59,65],i*3)
    // Unpainted sides pick the white border of the image texture.
    if(!image)uv.setXY(i,-.5,-.5)
    else uv.setXY(i,.006+.988*uv.getX(i),.006+.988*uv.getY(i))
  }
  geometry.setAttribute('color',attribute(c,3,true));geometry.clearGroups()
  return {geometry,scale:1}
}

async function thumbnail(blob,w,h,withBorder){
  if(!withBorder){
    const k=Math.min(1,512/Math.max(w||512,h||512))
    const bitmap=await createImageBitmap(blob,{resizeWidth:Math.max(1,Math.round((w||512)*k)),
      resizeHeight:Math.max(1,Math.round((h||512)*k))})
    return {object:bitmap,close:()=>bitmap.close()}
  }
  const k=Math.min(1,510/Math.max(w,h)),width=Math.max(1,Math.round(w*k)),height=Math.max(1,Math.round(h*k))
  const bitmap=await createImageBitmap(blob,{resizeWidth:width,resizeHeight:height})
  try{
    const canvas=new OffscreenCanvas(width+2,height+2),ctx=canvas.getContext('2d')
    ctx.fillStyle='white';ctx.fillRect(0,0,width+2,height+2);ctx.drawImage(bitmap,1,1)
    return {object:canvas,close(){}}
  }finally{bitmap.close()}
}

export function createMadeView(gl,scene,parent,headers){
  const entries=new Map(),photos=new Map()
  const white=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1)
  white.needsUpdate=true;white.colorSpace=T.SRGBColorSpace
  const base=new T.MeshStandardMaterial({vertexColors:true,map:white,roughness:.67,side:T.DoubleSide,alphaTest:.05})
  const warm=box({half:[.01,.01,.01],made:{kind:'audio'}}).geometry
  const sample=new T.Mesh(warm,base),camera=new T.PerspectiveCamera(50,1,.1,10),warmScene=new T.Scene()
  camera.position.z=2;warmScene.fog=scene.fog;warmScene.environment=scene.environment;warmScene.add(sample)
  try{gl.compile(warmScene,camera,scene)}finally{sample.removeFromParent();warm.dispose()}

  function photo(asset){
    const key=asset.hash
    if(!photos.has(key)){
      const cancel=new AbortController(),slot={users:0,cancel}
      slot.wait=loadMade(asset,{headers,signal:cancel.signal}).then(r=>r.blob())
        .then(blob=>thumbnail(blob,asset.width,asset.height,true)).then(pic=>{
          if(cancel.signal.aborted){pic.close();return null}
          const texture=new T.Texture(pic.object)
          texture.colorSpace=T.SRGBColorSpace
          texture.needsUpdate=true
          slot.dispose=()=>{texture.dispose();pic.close()}
          return texture
        })
      photos.set(key,slot)
    }
    const slot=photos.get(key)
    slot.users++
    return {wait:slot.wait,release(){
      if(--slot.users===0){slot.cancel.abort();slot.dispose?.();photos.delete(key)}
    }}
  }

  async function acquire(t,signal,photoRef){
    let piece,picture,texture
    try{
      if(t.made.kind==='audio')return {...box(t),texture:white,close(){}}
      if(photoRef){
        texture=await photoRef.wait
        if(!texture)return null
        return {...box(t),texture,close(){}}
      }
      const response=await loadMade(t.made,{headers,signal})
      const decoded=readMadeMesh(await response.arrayBuffer())
      piece=model(decoded)
      if(decoded.image)picture=await thumbnail(new Blob([decoded.image],{type:decoded.mime}),null,null,false)
      if(picture){
        texture=new T.Texture(picture.object)
        texture.colorSpace=T.SRGBColorSpace;texture.needsUpdate=true
        texture.flipY=false;texture.wrapS=T.RepeatWrapping;texture.wrapT=T.RepeatWrapping
      }
      return {...piece,texture:texture||white,close(){texture?.dispose();picture?.close()}}
    }catch(e){
      piece?.geometry.dispose();if(!photoRef)texture?.dispose();picture?.close()
      throw e
    }
  }

  function lookup(t){
    const key=t.made.hash+(t.made.kind==='mesh'?'':'/'+t.appearance+'/'+t.half.join('/'))
    if(!entries.has(key)){
      const cancel=new AbortController(),photoRef=t.made.kind==='image'?photo(t.made):null,entry={users:0,cancel,photoRef}
      entry.wait=acquire(t,cancel.signal,photoRef).then(data=>{
        if(!data)return null
        if(cancel.signal.aborted){data.geometry.dispose();data.close();return null}
        entry.data=data
        return data
      }).catch(e=>{if(!cancel.signal.aborted)drawingError('Imported '+t.id,e);return null})
      entries.set(key,entry)
    }
    return [key,entries.get(key)]
  }

  function make(t){
    const root=new T.Group(),[key,entry]=lookup(t),material=base.clone()
    let active=true
    parent.add(root);entry.users++
    entry.wait.then(data=>{
      if(!active||!data)return
      material.map=data.texture
      const mesh=new T.Mesh(data.geometry,material)
      mesh.userData.thing=t.id
      if(t.made.kind==='mesh')mesh.scale.setScalar(data.scale*t.madeSize)
      root.add(mesh)
    })
    return {root,material,dispose(){
      if(!active)return
      active=false;root.removeFromParent();material.dispose()
      if(--entry.users===0){entry.cancel.abort();entry.photoRef?.release();entry.data?.geometry.dispose();entry.data?.close();entries.delete(key)}
    }}
  }
  return {make,dispose(){base.dispose();white.dispose()}}
}
