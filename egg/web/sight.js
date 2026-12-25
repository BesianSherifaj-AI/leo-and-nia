// Grounded sight assist for the Egg. A second pass uses the same camera and
// opaque geometry as the resident JPEG. The nearest surface at each sample
// writes its object ID. No labels are painted over the image sent to the model.
import * as T from './vendor/three.module.min.js'

const W=512,H=360,STRIDE=8 // Separate IDs enough to tolerate readback rounding.
const round=x=>Math.round(x*100)/100
const xyz=p=>({x:round(p.x),y:round(p.y),z:round(p.z)})
const slots=['held','heldLeft','belt']
const halfHeight={apple:.11,pen:.035,eraser:.07,spray:.10,cube:.26,ball:.16,orange:.12,block:.15}
const supports={bench:[-3,-1.5,.95,.375,.5],tray:[0,-3.97,2,.24,.72],table:[3.45,1.05,.95,.5,.78]}

export function createSight(gl,scene,{people,objects,fixtures,tray,bench,table,plants,spans,floor,parts={},effects}){
  const target=new T.WebGLRenderTarget(W,H,{depthBuffer:true})
  const bytes=new Uint8Array(W*H*4)
  const black=new T.Color(0)
  const ignore=new T.MeshBasicMaterial({visible:false})
  const materials=[], labels=[], ids=new WeakMap()
  function register(label,roots=[]){
    const id=labels.length
    labels.push(label)
    materials.push(new T.MeshBasicMaterial({
      color:new T.Color().setRGB(id*STRIDE/255,0,0),fog:false,toneMapped:false
    }))
    for(const root of roots)root.traverse(m=>{if(m.isMesh)ids.set(m,id)})
  }
  register(null) // Unnamed scenery still blocks sight.
  for(const [id,{g}] of Object.entries(objects))register(id,[g])
  for(const [id,{root}] of Object.entries(people))register(id,[root])
  // The back and edges of the frame aren't a view of the drawing surface.
  register('board',fixtures.children.filter(o=>o.material?.map))
  register('tray',[tray]); register('bench',[bench]); register('table',[table])
  register('plants',[plants]); register('floor',[floor])
  register('wall',spans.map(o=>o.g))
  for(const id of ['piano','garden','game','lamp','telescope','hoop','gallery'])if(parts[id])register(id,[parts[id]])

  function measure(camera,s,name){
    const previous=gl.getRenderTarget(),background=scene.background
    const shadows=gl.shadowMap.autoUpdate, originals=[],shown=effects?.visible
    try{
      scene.background=black
      // Snow, sparks and glows have no identity and must not write into the ID image.
      if(effects)effects.visible=false
      gl.shadowMap.autoUpdate=false
      scene.traverseVisible(m=>{
        if(!m.isMesh)return
        originals.push([m,m.material])
        // Shadow decals and spray speckles belong to the surface below.
        m.material=m.material.transparent||m.isInstancedMesh?ignore:materials[ids.get(m)??0]
      })
      gl.setRenderTarget(target)
      gl.render(scene,camera)
      bytes.fill(0)
      gl.readRenderTargetPixels(target,0,0,W,H,bytes)
      if(gl.getContext().isContextLost())throw Error('Resident camera unavailable')
    }finally{
      for(const [m,material] of originals)m.material=material
      scene.background=background
      if(effects)effects.visible=shown
      gl.shadowMap.autoUpdate=shadows
      gl.setRenderTarget(previous)
    }

    // Coordinates are in the resident's image. WebGL readback starts at bottom left.
    const counts=labels.map(()=>({pixels:0,x:0,y:0,left:0,center:0,right:0}))
    for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i+=4){
      const k=Math.round(bytes[i]/STRIDE)
      if(!k||!counts[k])continue
      const count=counts[k]
      count.pixels++; count.x+=x; count.y+=y
      if(x<W/3)count.left++
      else if(x<W*2/3)count.center++
      else count.right++
    }
    const visible={}
    labels.forEach((id,i)=>{
      const c=counts[i], pixels=c.pixels
      if(!id||id===name||pixels<(people[id]?80:objects[id]?9:30))return
      const x=c.x/pixels/W, y=c.y/pixels/H
      const broad=id==='plants'||id==='wall'||id==='floor'
      const bearing=broad?['left','center','right'].filter(side=>c[side]>=pixels*.15).join(' + '):
        x<.4?'left':x>.6?'right':'center'
      const elevation=y<1/3?'lower':y>2/3?'upper':'middle'
      const hit=visible[id]={bearing,elevation,pixels,at:round(s.time)}
      // Positions support navigation only after there is actual image evidence.
      const p=s.people[id]
      if(p)Object.assign(hit,xyz({...p,y:p.y+1.18-p.crouch}))
      else if(s.items[id])Object.assign(hit,xyz(s.items[id]))
    })
    for(const [id,hit] of Object.entries(visible)){
      if(!s.items[id])continue
      const item=s.items[id]
      if(Object.values(s.people).some(p=>p.pocket===id)){delete visible[id];continue}
      const carrier=Object.keys(s.people).find(n=>slots.some(slot=>s.people[n][slot]===id))
      if(!carrier){
        hit.carriedBy=null
          if(visible.floor&&Math.abs(item.y-halfHeight[id])<.004&&Math.hypot(item.vx||0,item.vy||0,item.vz||0)<.035)
            hit.supportedBy='floor'
        // A co-visible prop and support still need actual, settled contact.
        for(const [surface,[x,z,rx,rz,top]] of Object.entries(supports)){
          if(visible[surface] && Math.abs(item.x-x)<=rx && Math.abs(item.z-z)<=rz &&
             Math.abs(item.y-halfHeight[id]-top)<.004 &&
             Math.hypot(item.vx||0,item.vy||0,item.vz||0)<.04)hit.supportedBy=surface
        }
      }
      else if(carrier===name||visible[carrier])hit.carriedBy=carrier
    }
    return visible
  }

  return {measure,dispose(){
    target.dispose();ignore.dispose()
    for(const material of materials)material.dispose()
  }}
}

