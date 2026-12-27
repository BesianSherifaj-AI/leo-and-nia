import * as T from './vendor/three.module.min.js'
import {lamp as pointLamp} from './lamps.js'
import {loadModel} from './glb.js'
import {createDesktop,portrait,activity,clock} from './desktop.js'
import {typingKey} from './deskkeys.js'
import {stations} from './places.js'

// One draw for all keycaps. Upload only the vertices of keys that actually move.
function keyboard(nodes,root,keep){
  const pos=[],uv=[],normals=[],indices=[],spans=new Map()
  let material
  for(const key of Object.values(nodes).filter(n=>/^key_\d+$/.test(n.name))){
    const mesh=key.children.find(m=>m.isMesh),g=mesh.geometry,start=pos.length
    const {position,normal,uv:coords}=g.attributes,base=start/3
    material=mesh.material
    for(let i=0;i<position.count;i++){
      pos.push(position.getX(i)+key.position.x,position.getY(i)+key.position.y,position.getZ(i)+key.position.z)
      normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));uv.push(coords.getX(i),coords.getY(i))
    }
    for(const i of g.index.array)indices.push(base+i)
    spans.set(key.name,[start,pos.length]);key.visible=false
  }
  if(!material)return ()=>{}
  const geo=keep(new T.BufferGeometry()),vertices=new T.Float32BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',vertices);geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices)
  const mesh=new T.Mesh(geo,material);mesh.castShadow=mesh.receiveShadow=true;root.add(mesh)
  let previous
  function depress(name,d){
    if(!spans.has(name))return
    const [start,end]=spans.get(name)
    for(let i=start+1;i<end;i+=3)vertices.array[i]=pos[i]-d
    vertices.addUpdateRange(start,end-start);vertices.needsUpdate=true
  }
  return k=>{
    if(previous&&previous!==k?.name)depress(previous,0)
    if(k)depress(k.name,k.depth)
    previous=k?.name
  }
}
function monitor(keep,w,h){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
  const map=keep(new T.CanvasTexture(canvas))
  Object.assign(map,{flipY:false,colorSpace:T.SRGBColorSpace,anisotropy:8,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true})
  return map
}
// Somebody who stands at the desk has the chair beside them. It rolls there in a curve
// behind their legs, and back under them when they sit down.
export function chairWish(people){
  const at=stations.computer[0]
  let wish=0
  for(const p of Object.values(people||{})){
    if(p.away)continue
    const near=Math.hypot(p.x-at.x,p.z-at.z)<.92
    if(p.seated==='computer'||p.seatAnchor?.desk&&(p.action?.op!=='stand'||p.sitProgress>.45)||near&&p.motor?.stool>.02)return 0
    if(near)wish=1
  }
  return wish
}
export function chairPlace(u){
  return {x:.64*u,z:.70+.5*Math.sin(Math.PI*u**.8)-.03*u,turn:-.75*u}
}
export function createDesk({holder,keep}){
  const main=monitor(keep,1920,1080),side=monitor(keep,540,960),desktop=createDesktop(main.image)
  const mean=new T.Color('#405573'),light=pointLamp(0xb6d5ff,.08,1.45,2)
  const lamp=pointLamp(0xffdcb4,.09,1.24,2)
  light.position.set(0,1.10,.005);lamp.position.set(.405,1.409,.074);holder.add(light,lamp)
  holder.userData.screenMean=mean
  let press,led,last,sideKey,chair,aside,reading=false,nextRead=-1
  const fans=[],sample=document.createElement('canvas');sample.width=12;sample.height=7
  const ctx=sample.getContext('2d',{willReadFrequently:true})
  // Asynchronous downsampling avoids a full GPU readback on the render thread.
  function measure(t){
    if(reading||nextRead>t||typeof createImageBitmap!=='function')return
    reading=true;nextRead=t+1.5
    createImageBitmap(main.image,{resizeWidth:12,resizeHeight:7,resizeQuality:'low'}).then(img=>{
      ctx.drawImage(img,0,0);img.close()
      const data=ctx.getImageData(0,0,12,7).data,v=new T.Color()
      mean.setRGB(0,0,0)
      for(let i=0;i<data.length;i+=4)mean.add(v.setRGB(data[i]/255,data[i+1]/255,data[i+2]/255,T.SRGBColorSpace))
      mean.multiplyScalar(1/84)
      light.color.copy(mean).multiplyScalar(3);light.intensity=.34
    }).catch(()=>{}).finally(()=>{reading=false})
  }
  const done=loadModel('/models/computer.glb?v=8',keep).then(({root,nodes})=>{
    holder.add(root)
    for(const [name,map] of [['screen',main],['portrait',side]]){
      const mesh=nodes[name].children.find(m=>m.isMesh)
      mesh.material=keep(new T.MeshBasicMaterial({map,toneMapped:false,color:new T.Color(1.16,1.16,1.16)}))
      mesh.castShadow=false
    }
    press=keyboard(nodes,root,keep);chair=nodes.chair
    for(const name of ['fan_0','fan_1','fan_2'])fans.push(nodes[name])
    root.traverse(m=>{if(m.material?.name==='activity')led=m.material})
  })
  function update(s){
    const t=s.time||0,since=last===undefined?0:Math.max(0,Math.min(2,t-last)),dt=Math.min(.1,since)
    last=t
    const off=s.desk?.ui?.off,busy=!off&&activity(s)!=='Idle'
    light.visible=!off
    if(led){
      led.emissive.set(busy?'#f1ac60':'#86cdc6')
      led.emissiveIntensity=off?0:busy?1.35:.45
    }
    if(!s.paused&&!off)for(const fan of fans)fan.rotateZ(-dt*(busy?4.4:1.8))
    press?.(typingKey(s))
    if(chair){
      const wish=chairWish(s.people)
      aside=aside===undefined?wish:Math.abs(wish-aside)<.002?wish:aside+(wish-aside)*(1-Math.exp(-since*6.5))
      const c=chairPlace(aside);chair.position.set(c.x,0,c.z);chair.rotation.y=c.turn
    }
    if(desktop.update(s)){main.needsUpdate=true;measure(t)}
    const id=[s.desk?.rev,clock(s),s.screen?.id,s.printer?.done,busy,s.monitor?.error,s.monitor?.out,s.monitor?.running?Math.floor(t*3):0].join('/')
    if(id!==sideKey){sideKey=id;portrait(side.image,s);side.needsUpdate=true}
  }
  return {done,update,mean,desktop}
}
