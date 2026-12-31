import {printerSummary} from './deskglance.js'
import * as T from './vendor/three.module.min.js'
import {lamp as pointLamp} from './lamps.js'
import {loadModel} from './glb.js'
import {createDesktop,portrait,activity,clock} from './desktop.js'
import {typingKey} from './deskkeys.js'
import {chairPlace,deskDistance,deskLabel,deskSolid,seatPC,selectedScreen} from './deskstations.js'
import {createScreenLease} from './desklease.js'
import {compactDesk} from './deskmodel.js'
import {t as translate} from './lang.js'

// The mean colour of a screen lights its desk. Reading pixels that lie on the graphics card
// waits until all its work is done, also for new shaders. A small worker does that waiting.
export function meanReader(make=()=>new Worker(new URL('./screen-mean-worker.js',import.meta.url),{type:'module'})){
  let worker,bad=false,serial=0
  const jobs=new Map()
  function fail(){
    bad=true;worker?.terminate();worker=null
    const waiting=[...jobs.values()];jobs.clear()
    for(const no of waiting)no.no(Error('No worker for the screen'))
  }
  return {get bad(){return bad},read:bitmap=>new Promise((ok,no)=>{
    const id=++serial;jobs.set(id,{ok,no})
    try{
      if(!worker){
        worker=make()
        worker.onmessage=({data})=>{const job=jobs.get(data.id);jobs.delete(data.id);job?.ok(data.data)}
        worker.onerror=fail
      }
      worker.postMessage({id,bitmap},[bitmap])
    }catch{bitmap.close();fail()}
  })}
}
const reader=meanReader()
// Gives the 12 by 7 pixels of a canvas. Only without a worker does the page itself read them.
export async function screenPixels(image,context,away=reader){
  const small=()=>createImageBitmap(image,{resizeWidth:12,resizeHeight:7,resizeQuality:'low'})
  if(!away.bad)try{return await away.read(await small())}catch(e){if(!away.bad)throw e}
  const img=await small(),ctx=context()
  ctx.drawImage(img,0,0);img.close()
  return ctx.getImageData(0,0,12,7).data
}

// One draw for all keycaps. Upload only the vertices of keys that actually move.
function keyboard(nodes,root,keep,shadow){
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
  const mesh=new T.Mesh(geo,material);mesh.castShadow=shadow;mesh.receiveShadow=true;root.add(mesh)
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
export function chairWish(people,pc='leo',s){
  let wish=0
  for(const p of Object.values(people||{})){
    if(p.away)continue
    const near=deskDistance(p,pc,s)<.92
    if(seatPC(p)===pc&&(p.seated==='computer'||p.action?.op!=='stand'||p.sitProgress>.45)||near&&p.motor?.stool>.02)return 0
    if(near)wish=1
  }
  return wish
}
export {chairPlace}
export const deskModel=keep=>loadModel('/models/computer.glb?v=8',keep)
export function createDesk({holder,keep,pc='leo',assetHeaders,model=deskModel(keep)}){
  const main=monitor(keep,1920,1080),side=monitor(keep,540,960),desktop=createDesktop(main.image)
  const mean=new T.Color('#405573'),light=pointLamp(0xb6d5ff,.08,1.45,2)
  const lamp=pointLamp(0xffdcb4,.09,1.24,2)
  light.position.set(0,1.10,.005);lamp.position.set(.405,1.409,.074);holder.add(light,lamp)
  holder.userData.screenMean=mean
  let press,led,last,sideKey,chair,aside,reading=false,nextRead=-1,input,disposed=false,unsent=false,redrawAt=-1
  let setupRequired=false
  const fans=[],sample=document.createElement('canvas');sample.width=12;sample.height=7
  const ctx=sample.getContext('2d',{willReadFrequently:true})
  function measure(t){
    if(!light||reading||nextRead>t||typeof createImageBitmap!=='function')return
    reading=true;nextRead=t+1.5
    screenPixels(main.image,()=>ctx).then(data=>{
      if(disposed)return
      const v=new T.Color()
      mean.setRGB(0,0,0)
      for(let i=0;i<data.length;i+=4)mean.add(v.setRGB(data[i]/255,data[i+1]/255,data[i+2]/255,T.SRGBColorSpace))
      mean.multiplyScalar(1/84)
      light.color.copy(mean).multiplyScalar(3);light.intensity=.34
    }).catch(()=>{}).finally(()=>{reading=false})
  }
  const done=model.then(source=>{
    if(disposed)return
    const {root,nodes}=pc==='nia'?compactDesk(source,keep):source
    holder.add(root)
    for(const [name,map] of [['screen',main],['portrait',side]]){
      const mesh=nodes[name].children.find(m=>m.isMesh)
      mesh.material=keep(new T.MeshBasicMaterial({map,toneMapped:false,color:new T.Color(1.16,1.16,1.16)}))
      mesh.castShadow=false
    }
    press=keyboard(nodes,root,keep,pc==='leo');chair=nodes.chair
    if(pc==='leo'){
      for(const name of ['fan_0','fan_1','fan_2'])fans.push(nodes[name])
      root.traverse(m=>{if(m.material?.name==='activity')led=m.material})
    }
  })
  const display=main.image.getContext('2d'),sub=side.image.getContext('2d')
  const viewBox=new T.Box3(),frustum=new T.Frustum(),projection=new T.Matrix4()
  function status(g,w,h,label){
    g.fillStyle='#0d1622';g.fillRect(0,0,w,h)
    g.fillStyle='#bcd4ee';g.textAlign='center';g.font='600 '+Math.round(w*.048)+'px sans-serif'
    g.fillText(label,w*.5,h*.5,w*.9)
  }
  const lease=createScreenLease(pc,{headers:assetHeaders,onFrame(img){
    display.drawImage(img,0,0,1920,1080);main.needsUpdate=true;measure(last)
  },onStatus(label){
    setupRequired=label==='Linux setup required'
    status(display,1920,1080,translate(label));main.needsUpdate=true
  }})
  function inView(camera,at){
    if(!camera||!press||!holder.visible||!holder.parent?.visible||camera.position.x<=at.x-.1546)return false
    camera.updateMatrixWorld()
    if(camera.isOrthographicCamera&&camera.matrixWorld.elements[8]<=.001)return false
    viewBox.min.set(at.x-.155,1.105-.19925,at.z-.3542)
    viewBox.max.set(at.x-.154,1.105+.19925,at.z+.3542)
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    return frustum.intersectsBox(viewBox)
  }
  function update(s,camera){
    const at=deskSolid(pc,s)
    holder.visible=!!at
    if(!at){lease.update(false);return}
    holder.position.set(at.x,0,at.z)
    const t=s.time||0,since=last===undefined?0:Math.max(0,Math.min(2,t-last)),dt=Math.min(.1,since)
    last=t
    const row=s.pcs?.[pc],chosen=selectedScreen(s,pc)
    const linux=chosen==='linux'||!chosen&&!!assetHeaders&&!setupRequired
    const view=pc==='leo'?s:Object.assign(Object.create(s),{desk:row?.desk,monitor:row?.monitor,screen:row?.screen,work:row?.work})
    const off=!linux&&view.desk?.ui?.off,busy=!off&&!linux&&activity(view)!=='Idle'
    if(light)light.visible=!off
    if(led){
      led.emissive.set(busy?'#f1ac60':'#86cdc6')
      led.emissiveIntensity=off?0:busy?1.35:.45
    }
    if(!s.paused&&!off)for(const fan of fans)fan.rotateZ(-dt*(busy?4.4:1.8))
    press?.(typingKey(s,pc,true))
    if(chair){
      const wish=chairWish(s.people,pc,s)
      aside=aside===undefined?wish:Math.abs(wish-aside)<.002?wish:aside+(wish-aside)*(1-Math.exp(-since*6.5))
      const c=chairPlace(aside,pc);chair.position.set(c.x,0,c.z);chair.rotation.y=c.turn
    }
    if(input!==linux){
      input=linux;sideKey=null
      if(linux){
        status(display,1920,1080,translate('Connecting to Linux'));main.needsUpdate=true
        status(sub,540,960,deskLabel(pc)+' · '+translate('Linux'));side.needsUpdate=true
      }else{lease.clear();desktop.invalidate()}
    }
    const seen=inView(camera,at)
    if(linux){lease.update(seen);return}
    // A picture nobody can see stays off the graphics card. Its colour still lights the desk.
    if((seen||!camera||t>=redrawAt||t<redrawAt-2)&&desktop.update(view)){unsent=true;redrawAt=t+2;measure(t)}
    if(unsent&&(seen||!camera)){unsent=false;main.needsUpdate=true}
    const id=[view.desk?.rev,clock(view),view.screen?.id,view.desk?.app==='printer'?printerSummary(view):view.printer?.done,busy,view.monitor?.error,view.monitor?.out,view.monitor?.running?Math.floor(t*3):0].join('/')
    if(id!==sideKey){sideKey=id;portrait(side.image,view);side.needsUpdate=true}
  }
  return {done,update,mean,desktop,setPreview:lease.setPreview,dispose(){disposed=true;lease.clear()}}
}
