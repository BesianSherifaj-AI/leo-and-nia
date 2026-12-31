// Worker photography and the legacy controller's separate ID pass. Labels
// stay outside the scene so they cannot hide ink or identify a hidden object.
import * as T from './vendor/three.module.min.js'
import {frameImage} from './eyeframe.js'
import {readTarget} from './eye-read.js'
import {msg} from './lang.js'

const W=512,H=360,STRIDE=8 // Separate IDs enough to tolerate readback rounding.
const rad=Math.PI/180
export const verticalField=(horizontal,aspect=W/H)=>2*Math.atan(Math.tan(horizontal*rad/2)/aspect)/rad

// One JPEG per decision. Both focal lengths are real projections from the
// midpoint of the eye bones. A crop of the wide pixels cannot resolve print.
export function eyeSheet(camera,request,draw){
  const {view,optic}=request,around=view==='around',scope=view==='telescope'
  const source=optic?({phone:'Phone lens',camera:'Camera',mirror:'Mirror'}[view]||''):''
  const result=document.createElement('canvas')
   const w=request.width||W,h=request.height||w*H/W,gap=6,band=scope?0:23
  result.width=scope?w:w*2+gap;result.height=(around?2:1)*(h+band)
  const ctx=result.getContext('2d',{alpha:false,willReadFrequently:true}),jobs=[]
  ctx.fillStyle='#10191f';ctx.fillRect(0,0,result.width,result.height)
  ctx.fillStyle='#f0f5f7';ctx.font='600 15px sans-serif'
  const origin=camera.position.clone(),rotation=camera.rotation.clone(),{fov,near}=camera
  const detail=Math.max(6,Math.min(88,request.field|| (view==='closer'?18:36))),zoom=Math.max(.7,Math.min(8,Number(request.zoom)||1))
  try{
    for(let i=0;i<(scope?1:around?4:2);i++){
      camera.rotation.copy(rotation)
      if(around)camera.rotation.set(0,rotation.y-i*Math.PI/2,0,'YXZ')
      if(optic){
        camera.position.copy(optic)
        camera.rotation.set(optic.pitch,-optic.yaw,0,'YXZ')
        camera.near=optic.near||near
      }
      const field=around?90:i?detail:110,optical=optic?.field*(i ? .52 : 1)
      if(!scope)camera.fov=verticalField(Math.min(field,optical||field)/zoom,camera.aspect)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      const tile=draw(camera,i),x=i%2*(w+gap),y=Math.floor(i/2)*(h+band)+band
      const title=around?['Ahead','Right','Behind','Left'][i]:i?'Centre detail':'Wide view'
      const paste=tile=>{
        const pixels=tile?.failure?tile.pixels:tile
        const label=tile?.failure==='blank'?String(i?msg('Centre detail could not be drawn'):msg('Wide view could not be drawn')):
          tile?.failure==='retry'?String(msg('Wide view: capture failed')):
          tile?.failure?String(i?msg('Centre detail: read failed'):msg('Wide view: read failed')):title
        if(!scope)ctx.fillText(source?source+'  /  '+label:label,x+10,y-6)
        if(!pixels)return
        if(!pixels?.byteLength){ctx.drawImage(pixels,x,y);return}
        const image=ctx.createImageData(w,h),stride=w*4
        for(let row=0;row<h;row++){
          const src=pixels.subarray(row*stride,(row+1)*stride),off=(h-1-row)*stride
          if(optic?.mirror){
            const src32=new Uint32Array(src.buffer,src.byteOffset,w)
            new Uint32Array(image.data.buffer,off,w).set(src32.reverse())
          }else image.data.set(src,off)
        }
        ctx.putImageData(image,x,y)
        if(scope){
          ctx.fillStyle='#000';ctx.beginPath();ctx.rect(0,0,w,h)
          ctx.arc(w/2,h/2,h/2-2,0,2*Math.PI,true);ctx.fill('evenodd')
        }
      }
      if(tile?.then)jobs.push(tile.then(paste))
      else paste(tile)
    }
    if(request.frameInfo)return jobs.length?Promise.all(jobs).then(()=>result):result
    if(!jobs.length)return result.toDataURL('image/jpeg',.93)
    return Promise.all(jobs).then(()=>new Promise((resolve,reject)=>{
      result.toBlob(blob=>{
        if(!blob)return reject(Error('Eye image unavailable'))
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error)
        reader.readAsDataURL(blob)
      },'image/jpeg',.94)
    }))
  }catch(error){
    for(const job of jobs)job.catch(()=>{})
    throw error
  }finally{
    camera.position.copy(origin);camera.rotation.copy(rotation)
    camera.fov=fov;camera.near=near
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
  }
}

// Queue the draws before returning to the simulation. Keep the wide target
// and camera so a blank wide tile can be drawn and read once more.
export async function captureField(gl,scene,picture,camera,request,frame,{worker=false,redraw}={}){
  const {width,height}=frame,tiles=[],pending=[]
  const wide=!worker&&request.view!=='around'&&request.view!=='telescope'?frame.clone():null
  const read=(target,tile)=>{
    const stats={path:null,nonBlack:null}
    tile.reads.push(stats)
    return readTarget(gl,target,new Uint8Array(width*height*4),{stats})
  }
  try{
    let image=await eyeSheet(camera,{...request,width,height},(cam,i)=>{
      const target=i===0&&wide?wide:frame
      const wideCamera=i===0&&wide?cam.clone():null
      picture.render(scene,cam,i?0:1/60,target)
      if(worker)return readTarget(gl,target,new Uint8Array(width*height*4))
      const tile={reads:[]}
      tiles.push(tile)
      const failed=(failure,pixels)=>({failure:tile.failure=failure,pixels})
      const pixels=pending[i]=wide?read(target,tile).catch(()=>null):read(target,tile)
      if(!wide)return pixels
      if(i)return pixels.then(async first=>{
        if(!first)return failed('read')
        if(tile.reads[0].nonBlack!==0)return first
        await pending[0]
        return tiles[0].reads[0].nonBlack===0?failed('blank',first):first
      })
      return pixels.then(async first=>{
        if(!first)return failed('read')
        if(tile.reads[0].nonBlack!==0)return first
        if(!await pending[1])return first
        const failure=tiles[1].reads[0].nonBlack===0?'blank':'retry'
        try{
          if(redraw)redraw(wideCamera,wide)
          else picture.render(scene,wideCamera,0,wide)
          const retry=await read(wide,tile)
          return tile.reads[1].nonBlack>0?retry:failed(failure,retry)
        }catch{return failed(failure,first)}
      })
    })
    if(request.frameInfo)image=await frameImage(image,request.frameInfo,request.frameSize)
    return {image,tiles}
  }finally{wide?.dispose()}
}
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

