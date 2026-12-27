import {drawingError} from './recovery.js'
// Draws the free shapes. One instanced mesh per outline and material. The pattern of wood,
// stone or brick is laid on in real size, so a small knob and a long wall both look right.
import {material as namedSurface,knownSurface} from './materials.js'
import * as T from './vendor/three.module.min.js'
import {finishFor,visibleForms} from './planFinish.js'
import {frameOf,colours,materials} from './forms.js'
import {compileSolid} from './solids.js'

const PI=Math.PI,col=c=>new T.Color(c)
function prism(points,depth=1){
  // A flat outline in x and y, pulled out along z, with hard edges.
  const s=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y))),g=new T.ExtrudeGeometry(s,{depth,bevelEnabled:false,curveSegments:24});g.translate(0,0,-depth/2);return g
}
function soft(g,angle=.6){
  // Smooth where the surface bends gently, hard at real edges.
  g=g.index?g.toNonIndexed():g;g.computeVertexNormals()
  const p=g.attributes.position,n=g.attributes.normal,map=new Map(),v=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),out=new Float32Array(n.count*3),key=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(q=>Math.round(q*1e4)).join()
  for(let i=0;i<p.count;i++){const k=key(i);if(!map.has(k))map.set(k,[]);map.get(k).push(i)}
  for(let i=0;i<p.count;i++){a.fromBufferAttribute(n,i);v.set(0,0,0);for(const j of map.get(key(i))){b.fromBufferAttribute(n,j);if(a.dot(b)>Math.cos(angle))v.add(b)}v.normalize();out.set([v.x,v.y,v.z],i*3)}
  g.setAttribute('normal',new T.BufferAttribute(out,3));return g
}
const stairs=n=>{const pts=[[-.5,-.5]];for(let i=0;i<n;i++){const x=-.5+i/n,y=-.5+(i+1)/n;pts.push([x,y],[x+1/n,y])}pts.push([.5,-.5]);const g=prism(pts.slice().reverse());g.rotateY(PI/2);return g}
const geometry={
  box:()=>new T.BoxGeometry(1,1,1),ball:()=>new T.SphereGeometry(.5,40,26),tube:()=>new T.CylinderGeometry(.5,.5,1,44),cone:()=>new T.ConeGeometry(.5,1,44),
  pyramid:()=>{const g=new T.ConeGeometry(Math.SQRT1_2,1,4,1);g.rotateY(PI/4);return soft(g,.2)},
  dome:()=>{const g=new T.SphereGeometry(.5,40,16,0,PI*2,0,PI/2);g.scale(1,2,1);g.translate(0,-.5,0);return g},
  ramp:()=>{const g=prism([[-.5,-.5],[.5,-.5],[-.5,.5]]);g.rotateY(-PI/2);return g},
  roof:()=>prism([[-.5,-.5],[.5,-.5],[0,.5]]),
  arch:()=>{const p=[[-.5,-.5],[-.34,-.5],[-.34,.06]];for(let i=1;i<24;i++){const a=PI-i*PI/24;p.push([.34*Math.cos(a),.06+.3*Math.sin(a)])}p.push([.34,.06],[.34,-.5],[.5,-.5],[.5,.5],[-.5,.5]);return soft(prism(p),.5)},
  ring:()=>{const g=new T.TorusGeometry(.4,.1,18,56);g.scale(1,1,5);return g}
}
export function printForm(f,solids){
  if(f.shape==='custom')return solidGeometry(solids,f.ref)
  return f.shape==='stairs'?stairs(Math.max(2,Math.min(40,Math.round(f.h/.25)))):(geometry[f.shape]||geometry.box)()
}
export function solidGeometry(solids,ref,detail){
  const {positions,normals,indices,colors,uv}=compileSolid(solids,ref).mesh(detail)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(positions,3))
  g.setAttribute('normal',new T.BufferAttribute(normals,3))
  if(colors)g.setAttribute('color',new T.BufferAttribute(colors,3))
  if(uv)g.setAttribute('uv',new T.BufferAttribute(uv,2))
  g.setIndex(new T.BufferAttribute(indices,1))
  g.computeBoundingBox();g.computeBoundingSphere()
  g.userData.shared=true
  return g
}
export function createShapes(parent,{texture,keep}){
  const shade=(c,a)=>{c.fillStyle='rgba(24,26,32,'+a+')'},light=(c,a)=>{c.fillStyle='rgba(255,255,255,'+a+')'},R=Math.random
  const base=draw=>{const t=texture(256,256,c=>{c.fillStyle='#fff';c.fillRect(0,0,256,256);draw(c)});t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;return t}
  const speck=(c,n,a,q)=>{for(let i=0;i<n;i++){shade(c,R()*a);const w=1+R()*q;c.fillRect(R()*256,R()*256,w,w)}}
  const maps={
    plain:base(c=>{speck(c,700,.035,4)}),
    wood:base(c=>{for(let i=0;i<4;i++){const y=i*64;shade(c,.02+.07*R());c.fillRect(0,y,256,64);for(let j=0;j<16;j++){c.strokeStyle='rgba(60,30,10,'+(.05+R()*.13)+')';c.lineWidth=.6+R()*1.3;const q=y+4+R()*56;c.beginPath();c.moveTo(0,q);c.bezierCurveTo(80,q+R()*8-4,170,q+R()*8-4,256,q);c.stroke()}shade(c,.4);c.fillRect(0,y,256,2);light(c,.35);c.fillRect(0,y+2,256,1.4);shade(c,.36);c.fillRect((i*97+40)%256,y,2,64)}}),
    stone:base(c=>{for(let i=0;i<60;i++){shade(c,.02+R()*.075);c.beginPath();c.ellipse(R()*256,R()*256,12+R()*36,8+R()*22,R()*3,0,7);c.fill()}speck(c,900,.13,3);c.strokeStyle='rgba(30,30,36,.2)';for(let i=0;i<5;i++){c.lineWidth=.7+R();c.beginPath();let x=R()*256,y=R()*256;c.moveTo(x,y);for(let j=0;j<5;j++)c.lineTo(x+=R()*46-23,y+=R()*46-23);c.stroke()}}),
    brick:base(c=>{c.fillStyle='#e9e2d6';c.fillRect(0,0,256,256);for(let r=0;r<8;r++)for(let i=-1;i<4;i++){const x=i*64+(r%2)*32,y=r*32,q=205+R()*50;c.fillStyle='rgb('+q+','+(q-5)+','+(q-8)+')';c.beginPath();c.roundRect(x+2.5,y+2.5,59,27,3);c.fill();shade(c,.12);c.fillRect(x+4,y+26,56,2.6);for(let j=0;j<10;j++){shade(c,R()*.09);c.fillRect(x+5+R()*52,y+5+R()*20,1+R()*4,1+R()*3)}}}),
    metal:base(c=>{for(let i=0;i<700;i++){R()<.5?shade(c,R()*.05):light(c,R()*.3);c.fillRect(R()*256-30,R()*256,30+R()*120,1)}}),
    cloth:base(c=>{for(let i=0;i<256;i+=4){shade(c,i%8?.05:.1);c.fillRect(i,0,2,256);c.fillRect(0,i,256,2)}}),
    grass:base(c=>{speck(c,2600,.16,4);for(let i=0;i<900;i++){light(c,R()*.2);c.fillRect(R()*256,R()*256,1.6,5+R()*6)}})
  }
  // Object space, three directions, blended at the edges. `reach` is how many metres one picture covers.
  function real(m,reach){
    m.userData.reach={value:1/reach}
    m.onBeforeCompile=q=>{
      q.uniforms.reach=m.userData.reach
      q.vertexShader=q.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vLocal;varying vec3 vSide;').replace('#include <begin_vertex>','#include <begin_vertex>\nvec3 size_=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));vLocal=position*size_+instanceMatrix[3].xyz*.37;vSide=normalize(normal/size_);')
      q.fragmentShader=q.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vLocal;varying vec3 vSide;uniform float reach;').replace('#include <map_fragment>','vec3 w_=pow(abs(normalize(vSide)),vec3(6.));w_/=w_.x+w_.y+w_.z;diffuseColor*=texture2D(map,vLocal.zy*reach)*w_.x+texture2D(map,vLocal.xz*reach)*w_.y+texture2D(map,vLocal.xy*reach)*w_.z;')
    }
    m.customProgramCacheKey=()=>'real';return keep(m)
  }
  const std=(o,reach=2)=>real(new T.MeshStandardMaterial({roughness:.75,...o}),reach)
  const mats={plain:std({map:maps.plain,roughness:.62}),wood:std({map:maps.wood,roughness:.66},1.4),stone:std({map:maps.stone,roughness:.95},2.6),brick:std({map:maps.brick,roughness:.9},1.6),metal:std({map:maps.metal,roughness:.27,metalness:.82},1.5),
    cloth:std({map:maps.cloth,roughness:1},.5),grass:std({map:maps.grass,roughness:1},1.3),glass:keep(new T.MeshStandardMaterial({transparent:true,opacity:.34,roughness:.04,metalness:.15,side:T.DoubleSide,depthWrite:false})),
    water:keep(new T.MeshStandardMaterial({transparent:true,opacity:.74,roughness:.05,metalness:.2,depthWrite:false})),glow:keep(new T.MeshBasicMaterial({toneMapped:false}))}
  for(const id of ['wood','stone','brick','metal','cloth','grass','glass','water'])mats[id]=namedSurface(id,{color:0xffffff})
  mats.model=keep(new T.MeshStandardMaterial({vertexColors:true,roughness:.4,metalness:.15}))
  const shapes_=new Map(),geo=k=>{if(!shapes_.has(k)){const [name,n]=k.split('#');const g=keep(n?stairs(+n):(geometry[name]||geometry.box)());g.userData.shared=true;shapes_.set(k,g)}return shapes_.get(k)}
  const buckets=new Map(),m=new T.Matrix4(),glows=new Map(),white=col('#fff'),tint=col('#fff')
  const custom=new Map(),errors=new Map()
  let mark=null
  function build(s){
    const groups=new Map(),used=new Set(),shelf=s.work?.shelf||s.work?.solids
    glows.clear();errors.clear()
    for(const f of visibleForms(s))try{
      if(!f||typeof f.shape!=='string')throw Error('missing shape')
      let shape=f.shape==='stairs'?'stairs#'+Math.max(2,Math.min(40,Math.round(f.h/.25))):f.shape
      if(shape==='custom'){
        shape+='@'+f.ref
        if(errors.has(f.ref))continue
        if(!used.has(shape)){
          const row=shelf?.[f.ref],old=custom.get(shape)
          if(!row||!old||old.row!==row&&old.signature!==JSON.stringify(row)){
            try{
              const g=solidGeometry(shelf,f.ref)
              old?.g.dispose()
              custom.set(shape,{g,row,signature:JSON.stringify(row)})
            }catch(e){errors.set(f.ref,e.message);drawingError('Shape '+f.id+' ('+f.ref+')',e);continue}
          }
          used.add(shape)
        }
      }
      if(knownSurface(f.mat)&&(!Object.hasOwn(mats,f.mat)||s.materials?.[f.mat]))mats[f.mat]=namedSurface(f.mat)
      const k=shape+'|'+(!f.ghost&&custom.get(shape)?.g.attributes.color?'model':finishFor(f,mats,keep,s))
      if(!groups.has(k))groups.set(k,[])
      frameOf(f)
      groups.get(k).push(f)
    }catch(e){drawingError('Shape '+f?.id,e)}
    for(const [key,entry] of custom)if(!used.has(key)){entry.g.dispose();custom.delete(key)}
    for(const [k,b] of buckets)if(!groups.has(k)){b.removeFromParent();b.dispose();buckets.delete(k)}
    for(const [k,list] of groups){
      let b=buckets.get(k)
      const [shape,mat]=k.split('|'),geometry=custom.get(shape)?.g||geo(shape)
      if(!b||b.room<list.length||b.geometry!==geometry||b.material!==mats[mat]){
        b?.removeFromParent();b?.dispose();const room=Math.max(16,2**Math.ceil(Math.log2(list.length+1)))
        b=new T.InstancedMesh(geometry,mats[mat],room);b.room=room;b.frustumCulled=false;b.castShadow=!mats[mat].transparent&&mat!=='glow';b.receiveShadow=mat!=='glow';b.setColorAt(0,white);b.userData.forms=[];parent.add(b);buckets.set(k,b)
      }
      list.forEach((f,i)=>{
        const {R}=frameOf(f);m.set(R[0]*f.w,R[1]*f.h,R[2]*f.d,f.x,R[3]*f.w,R[4]*f.h,R[5]*f.d,f.y,R[6]*f.w,R[7]*f.h,R[8]*f.d,f.z,0,0,0,1)
        b.setMatrixAt(i,m);b.setColorAt(i,mat==='model'||mats[mat].userData.surface!==undefined&&!materials.includes(mat)?white:tint.set(colours[f.color]||'#fff'))
        if(!f.ghost&&f.mat==='glow')glows.set(f.id,[f.x,f.y,f.z,colours[f.color]||'#fff',Math.min(1.3,.4+f.w*f.h*f.d)])
      })
      b.userData.forms=list.map(f=>f.id);b.count=list.length;b.instanceMatrix.needsUpdate=true;b.instanceColor.needsUpdate=true;b.computeBoundingSphere()
    }
  }
  return {glows,buckets,errors,animate(s){
    const now=(s.materialRev||0)+'/'+(s.formRev||0)+'/'+(s.forms?.length||0)+'/'+(s.work?.rev||0)
    if(s.preview===this.preview&&now===mark&&s.forms===this.list&&(!errors.size||this.lastWork===s.work))return false
    this.preview=s.preview;mark=now;this.list=s.forms;this.lastWork=s.work;build(s);return true
  },dispose(){
    for(const b of buckets.values()){b.removeFromParent();b.dispose()}
    for(const {g} of custom.values())g.dispose()
    custom.clear();buckets.clear()
  }}
}
