import * as T from './vendor/three.module.min.js'
import {spotLamp} from './lamps.js'
import {drawScreen,phoneDisplays} from './phonescreen.js'
import {alignPhone,seatPhone} from './phonegrip.js'
import {validPicture} from './messages.js'

const TAU=2*Math.PI
const finish=(color,metalness=0,roughness=.4)=>new T.MeshStandardMaterial({color,metalness,roughness})
function outline(w,h,r){
  const p=new T.Shape(),x=w/2-r,y=h/2-r
  p.moveTo(x,-h/2)
  for(const [a,b,i] of [[x,-y,-1],[x,y,0],[-x,y,1],[-x,-y,2]])p.absarc(a,b,r,i*TAU/4,(i+1)*TAU/4,false)
  return p
}
function opticalGlass(){
  const c=document.createElement('canvas')
  c.width=c.height=128
  const g=c.getContext('2d'),r=g.createRadialGradient(61,67,3,64,64,63)
  for(const [at,col] of [[0,'#030609'],[.25,'#050a0c'],[.29,'#234050'],[.39,'#172538'],[.49,'#0c0e1c'],[.53,'#23373c'],[.55,'#070c11'],[.84,'#0d141a'],[.9,'#25373d'],[1,'#071015']])r.addColorStop(at,col)
  g.fillStyle=r;g.fillRect(0,0,128,128)
  const h=g.createLinearGradient(24,0,90,120)
  h.addColorStop(0,'#b4dff277');h.addColorStop(.38,'#9cbacc10');h.addColorStop(.4,'#0000')
  g.fillStyle=h;g.fillRect(0,0,128,128)
  g.fillStyle='#def8ff99';g.beginPath();g.ellipse(54,54,6,3,.8,0,TAU);g.fill()
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace
  return new T.MeshBasicMaterial({map})
}
// A seeded satin grain in the metal, independent of animation time.
function anodized(){
  const size=256,bytes=new Uint8Array(size*size*2*4)
  let seed=41
  for(let i=0;i<bytes.length;i+=4){
    seed=Math.imul(seed,1664525)+1013904223|0
    const x=((i/4)%size+.5)/size-.5,y=(Math.floor(i/4/size)+.5)/(size*2)-.5
    const sheen=44*Math.exp(-(((y-.42*x-.19)/.22)**2))
    // Baked occlusion in the small seam under the raised camera surround.
    const u=Math.max(0,Math.abs(x*.075-.0165)-.008),v=Math.max(0,Math.abs(y*.156-.048)-.015)
    const occlusion=92*Math.exp(-Math.max(0,Math.hypot(u,v)-.0086)/.0017)
    bytes[i]=bytes[i+1]=bytes[i+2]=Math.min(255,142+sheen+45*y+(seed>>>26)-occlusion);bytes[i+3]=255
  }
  const map=new T.DataTexture(bytes,size,size*2)
  map.offset.set(.5,.5);map.repeat.set(1/.075,1/.156);map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true
  return map
}
function phoneModel(){
  const root=new T.Group(),black=finish(0x0e171c,.42,.24),rim=finish(0xd0dcdb,.54,.21),shell=finish(0x235656,.18,.4)
  root.name='Handset'
  shell.map=anodized()
  const canvas=document.createElement('canvas'),texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4
  const screen=new T.MeshBasicMaterial({map:texture,toneMapped:false})
  function mesh(geo,mat,x,y,z){
    const part=new T.Mesh(geo,mat)
    part.position.set(x,y,z);part.castShadow=mat!==screen;part.receiveShadow=true
    root.add(part);return part
  }
  function slab(mat,w,h,r,thick,z,x=0,y=0,b=.00035){
    const geo=new T.ExtrudeGeometry(outline(w-b*2,h-b*2,r-b),{depth:thick-2*b,bevelSegments:2,bevelSize:b,bevelThickness:b,curveSegments:5})
    return mesh(geo,mat,x,y,z-thick/2+b)
  }
  slab(shell,.075,.156,.011,.009,0,0,0,.0012)
  slab(rim,.0743,.1553,.0106,.0011,.0039)
  slab(black,.0739,.1549,.0103,.0011,.00452)
  const face=new T.ShapeGeometry(outline(.0705,.149,.009),10),uv=face.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setXY(i,.5+uv.getX(i)/.0705,.5+uv.getY(i)/.149)
  mesh(face,screen,0,0,.00513)
  slab(black,.009,.00064,.00031,.00028,.00515,0,.076,.00009)
  for(const [x,y,h] of [[.0376,.015,.016],[-.0376,.021,.022],[-.0376,-.001,.01]]){
    const key=slab(rim,.0036,h,.00165,.0014,0,x,y)
    key.rotation.y=Math.PI/2
  }
  const port=slab(black,.009,.003,.00145,.0005,0,0,-.078,.00015)
  port.rotation.x=Math.PI/2
  for(const sign of [-1,1])for(let i=0;i<5;i++)mesh(new T.CylinderGeometry(.00068,.00068,.00045,10),black,sign*(.011+.0026*i),-.078,0)
  slab(rim,.0742,.1552,.0108,.00057,-.00431,0,0,.00022)
  slab(shell,.0728,.1538,.0103,.00097,-.0044,0,0,.00032)
  slab(rim,.034,.048,.0094,.0028,-.00594,.0165,.048,.00069)
  const island=finish(0x235656,.36,.3),barrel=finish(0x43585d,.5,.21)
  slab(island,.033,.047,.009,.0031,-.006,.0165,.048,.00068)
  const glass=opticalGlass()
  function disc(x,y,z,r,depth,m){
    const part=mesh(new T.CylinderGeometry(r,r,depth,36),m,x,y,z)
    part.rotation.x=Math.PI/2
  }
  for(const y of [.038,.058]){
    disc(.021,y,-.00827,.00915,.0023,barrel);disc(.021,y,-.0086,.00862,.0021,black)
    disc(.021,y,-.0097,.0078,.0002,glass)
  }
  const led=new T.MeshBasicMaterial({color:0xfff1da})
  disc(.007,.048,-.00768,.0032,.00065,rim);disc(.007,.048,-.00812,.0026,.0004,led)
  let light,stamp,photo,img
  function refresh(d){
    const key=[d.time,d.on,d.battery,d.charge,d.app,d.screen,d.count,d.ringing,d.silent,d.background,d.chat,d.rows?.map(r=>r.seen).join()].join('|')
    if(key===stamp&&photo===d.image)return
    stamp=key
    if(photo!==d.image){
      photo=d.image;img=null
      if(validPicture(photo)){
        const next=new Image()
        next.onload=()=>{if(photo===next.src){img=next;stamp=null;refresh(d)}}
        next.src=photo
      }
    }
    drawScreen(canvas,d,img);texture.needsUpdate=true
  }
  return {root,update(s,d,person){
    const q=s.items[d.id],sign=person?.held===d.id?1:-1
    root.visible=!!q&&!q.hidden&&!person?.away
    if(!root.visible)return
    root.position.copy(q)
    if(person){
      alignPhone(root.rotation,person,sign);seatPhone(root,sign)
    }else {
      root.rotation.set(d.faceDown?Math.PI/2:-Math.PI/2,0,0)
      if(!d.faceDown)root.position.y+=.0038
    }
    const age=s.time-d.buzz
    if(age>=0&&age<.42)root.translateX(Math.sin(age*112)*.0012*(1-age/.42))
    shell.color.set(d.color);island.color.copy(shell.color).multiplyScalar(.65);refresh(d)
    if(d.torch&&!light){
      light=spotLamp(0xffefda,3,8,.52,.55)
      light.position.set(.007,.048,-.01);light.target.position.set(.007,.048,-1)
      root.add(light,light.target)
    }
    if(light)light.visible=!!d.torch
  },dispose(){
    photo=null;shell.map.dispose();glass.map.dispose();texture.dispose();root.removeFromParent()
    root.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});light?.dispose()
  }}
}
export function createPhones(scene,prepare){
  const models=new Map()
  // A new material is skipped until its first GPU preparation completes.
  // Warm one handset offstage so it appears the instant the palm closes.
  let spare
  function prime(){
    if(!prepare||spare)return
    spare=phoneModel()
    prepare(spare.root).catch(e=>console.warn('Handset preparation',e.message))
  }
  prime()
  return {camera(cam,s,name,kind){
    const p=s.people[name],root=models.get(p.held)?.root||models.get(p.heldLeft)?.root
    if(!root?.visible)throw Error('Hold the phone to use its camera.')
    const selfie=kind==='selfie'
    cam.position.copy(root.position).add(new T.Vector3(selfie?0:.021,selfie?.069:.058,selfie?.006:-.0105).applyQuaternion(root.quaternion))
    cam.fov=selfie?74:64
    cam.quaternion.copy(root.quaternion)
    if(selfie)cam.rotateY(Math.PI)
  },update(s,heldBy,pockets){
    const displays=s.phoneDisplays||phoneDisplays(s)
    for(const [id,d] of Object.entries(displays)){
      if(pockets.has(id)||!s.items[id])continue
      let model=models.get(id)
      if(!model){
        model=spare||phoneModel();spare=null
        models.set(id,model);scene.add(model.root)
        prime()
      }
      model.update(s,d,s.people[heldBy.get(id)])
    }
    for(const [id,m] of models)if(!displays[id]||!s.items[id]||pockets.has(id)){m.dispose();models.delete(id)}
  },dispose(){spare?.dispose();spare=null;for(const m of models.values())m.dispose();models.clear()}}
}
