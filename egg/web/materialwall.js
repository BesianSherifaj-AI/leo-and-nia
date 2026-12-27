// The rack sits between the fabricator and telescope, facing into the room.
import * as T from './vendor/three.module.min.js'
import {easedBox} from './masonry.js'
import {catalogueIds,lookup,useMaterials,opticalBatch} from './material-data.js'
import {batchGeometry,batchMaterial,material,setSurfaceWeather,writeSurface} from './materials.js'

export function contactPatch(parent,keep,size=.15){
  const c=document.createElement('canvas')
  c.width=c.height=96
  const ctx=c.getContext('2d'),g=ctx.createRadialGradient(48,48,0,48,48,48)
  g.addColorStop(0,'rgba(16,10,0,.95)');g.addColorStop(.24,'rgba(16,10,0,.52)');g.addColorStop(1,'rgba(16,10,0,0)')
  ctx.fillStyle=g;ctx.fillRect(0,0,96,96)
  const m=keep(new T.MeshBasicMaterial({transparent:true,map:keep(new T.CanvasTexture(c)),depthWrite:false}))
  const patch=new T.Mesh(keep(new T.PlaneGeometry(size,size)),m)
  patch.rotation.x=-Math.PI/2
  patch.raycast=()=>{}
  parent.add(patch)
  return patch
}
export function samplePair(parent,keep){
  const plate=new T.Mesh(keep(easedBox(.184,.018,.166,.006)))
  const ball=new T.Mesh(keep(new T.SphereGeometry(.071,48,32)),plate.material)
  plate.position.set(-.032,.009,0)
  ball.position.set(-.032,.089,0)
  for(const m of [plate,ball]){
    m.castShadow=m.receiveShadow=true;parent.add(m)
  }
  plate.material.dispose()
  const contact=contactPatch(parent,keep);contact.position.set(-.032,.01825,0)
  return {ball,plate,contact,set(m){
    for(const o of [ball,plate]){o.material=m;o.castShadow=!m.transparent}
  }}
}
export function createMaterialWall(parent,keep){
  const root=new T.Group(),samples=[]
  root.position.set(6.24,.815,.153)
  root.rotation.y=-Math.PI/2
  parent.add(root)
  const nut=material('walnut',{scale:.55,indoor:true}),brass=material('brass',{indoor:true})
  function piece(w,h,d,x,y,z,m=nut){
    const o=new T.Mesh(keep(easedBox(w,h,d,.004)),m)
    o.position.set(x,y,z);o.receiveShadow=true
    root.add(o);return o
  }
  piece(1.01,.972,.048,0,.486,0)
  for(const side of [-1,1]){
    piece(.034,1.8,.053,side*.495,.085,0)
    piece(.013,.973,.015,side*.48,.486,.028,brass)
  }
  piece(1.025,.031,.243,0,0,.092)
  piece(1,.014,.055,0,.962,.02,brass)
  const tile=keep(easedBox(.053,.062,.021,.004))
  for(const clear of [false,true,'thin']){
    const ids=catalogueIds.filter(id=>opticalBatch(lookup(id))===clear)
    const m=keep(batchMaterial(clear))
    m.surfaceUniforms.surfaceRain={value:0}
    const mesh=new T.InstancedMesh(keep(batchGeometry(tile,ids.length)),m,ids.length)
    const matrix=new T.Matrix4()
    ids.forEach((id,i)=>{
      const j=catalogueIds.indexOf(id)
      mesh.setMatrixAt(i,matrix.makeTranslation((j%16-7.5)*.058,.893-Math.floor(j/16)*.069,.037))
      writeSurface(mesh,i,id)
    })
    mesh.userData.samples=ids;mesh.receiveShadow=true
    samples.push(keep(mesh));root.add(mesh)
  }
  const stand=new T.Group()
  stand.position.set(-.28,.016,.122);root.add(stand)
  const pair=samplePair(stand,keep)
  const label=document.createElement('canvas');label.width=768;label.height=144
  const tex=keep(new T.CanvasTexture(label))
  tex.colorSpace=T.SRGBColorSpace
  const card=new T.Mesh(keep(new T.PlaneGeometry(.592,.111)),keep(new T.MeshBasicMaterial({map:tex,toneMapped:false})))
  card.position.set(.132,.115,.033);root.add(card)
  const ctx=label.getContext('2d')
  let last,shown,lastRecipe
  function update(s){
    useMaterials(s)
    setSurfaceWeather(s.sky?.weather==='rain'?1:0,true,s.time,s.sky?.light??s.sky?.hour)
    root.visible=!s.practiceRoom
    const rev=s.materialRev||0
    if(last===rev&&s.materialSample?.recipe===lastRecipe)return
    lastRecipe=s.materialSample?.recipe
    last=rev
    const d=s.materialSample?.recipe??lookup('brass')
    const m=material(d,{indoor:true,preview:true})
    shown?.dispose();shown=m
    pair.set(m);pair.ball.userData.sample=pair.plate.userData.sample=card.userData.sample=d.id
    ctx.fillStyle='#222824';ctx.fillRect(0,0,768,144)
    ctx.fillStyle='#dbb779';ctx.font='bold 22px sans-serif'
    ctx.fillText('MATERIAL LIBRARY     /     '+catalogueIds.length+' SAMPLES',24,32)
    ctx.fillStyle='#f6f0e4';ctx.font='500 48px sans-serif';ctx.fillText(d.name,22,89,718)
    ctx.font='23px sans-serif';ctx.fillText(Math.round(d.density)+' kg/m³    ·    '+d.sound+'    ·    '+d.heat+' W/mK',24,126)
    tex.needsUpdate=true
  }
  update({})
  return {update,pick(ray){
    if(!root.visible||!parent.visible)return
    const hit=ray.intersectObjects([...samples,pair.ball,pair.plate,card],false)[0]
    if(hit)return {distance:hit.distance,kind:'material',id:hit.object.userData.samples?.[hit.instanceId]??hit.object.userData.sample,point:hit.point}
  },dispose(){shown?.dispose();root.removeFromParent()}}
}
