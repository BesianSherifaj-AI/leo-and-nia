import * as T from './vendor/three.module.min.js'
import {hairMotion} from './hair-motion.js'
import {fibreVertex,fibreFragment} from './hair-shader.js'

const styles=['short','long','bob','curly','spiky','bun','cap','bald']
const clamp=T.MathUtils.clamp
const smooth=T.MathUtils.smoothstep
let serial=0
// Joining a crowd must not start a worker and a full bake per resident at once.
const waiting=[]
let busy=0
function reserve(){
  if(busy<2){busy++;return Promise.resolve()}
  return new Promise(resolve=>waiting.push(resolve))
}
function release(){
  if(waiting.length)waiting.shift()()
  else busy--
}

function request(worker,job){
  const id=++serial
  return new Promise((resolve,reject)=>{
    worker.onmessage=({data})=>{
      if(data.id!==id)return
      if(data.error)reject(Error(data.error))
      else resolve(data.out)
    }
    worker.onerror=e=>reject(Error(e.message||'Hair worker failed'))
    worker.postMessage({...job,id})
  })
}

function strip(bundle,shell){
  const {k,attr,clusters,strands,style}=bundle
  const spans=style==='long'||style==='curly'?14:style==='cap'?6:10
  const max=shell?Math.min(k-1,spans):k-1
  const geo=new T.InstancedBufferGeometry(),points=[],indices=[]
  for(let i=0;i<=max;i++){
    const t=Math.round(i*(k-1)/max)/(k-1)
    points.push(-1,t,0,1,t,0)
    const j=2*i
    if(i<max)indices.push(j,j+1,j+2,j+2,j+1,j+3)
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('fiber',new T.InstancedBufferAttribute(shell?attr.subarray(0,clusters*4):attr.subarray(clusters*4),4))
  if(!shell){
    for(let j=0;j<2*max;j+=4)indices.push(j,j+1,j+4,j+4,j+1,j+5)
    geo.setDrawRange(0,max*6)
  }
  geo.setIndex(indices)
  geo.instanceCount=shell?clusters:strands
  return geo
}

function scalp(points){
  const geo=new T.BufferGeometry(),ids=[]
  for(let i=0;i<points.length/3-64;i++){
    const j=i%64===63?i-63:i+1
    ids.push(i,j,i+64,i+64,j,j+64)
  }
  const shade=new Float32Array(points.length/3*4)
  for(let i=0;i<points.length/3;i++){
    const v=.89+.09*Math.sin(i*5.81)+.02*Math.cos(i*2.17)
    shade.set([v,v,v,i>=704?.06:1],4*i)
  }
  geo.setAttribute('color',new T.BufferAttribute(shade,4))
  geo.setAttribute('position',new T.BufferAttribute(points,3))
  geo.setIndex(ids)
  geo.computeVertexNormals()
  return geo
}

function clothCap(group,color){
  const m=new T.MeshStandardMaterial({color,roughness:.92,side:T.DoubleSide})
  const dome=new T.Mesh(new T.SphereGeometry(1,24,8,0,Math.PI*2,0,1.38),m)
  dome.scale.set(.092,.118,.122)
  dome.position.y=.012
  const bill=new T.Mesh(new T.SphereGeometry(1,20,5),m)
  bill.scale.set(.079,.004,.072)
  bill.position.set(0,.032,.111)
  bill.rotation.x=.08
  const stud=new T.Mesh(new T.SphereGeometry(.008,8,4),m)
  stud.position.y=.128
  group.name='Canvas cap'
  const seam=new T.Mesh(new T.TorusGeometry(1,.012,4,32),m)
  seam.rotation.x=Math.PI/2
  seam.scale.set(.0908,.1202,.092)
  seam.position.y=.035
  group.add(dome,bill,stud,seam)
  for(let j=0;j<6;j++){
    const line=[],a=j*Math.PI/3
    for(let i=0;i<12;i++){
      const v=1.38*i/11
      line.push(new T.Vector3(.092*Math.sin(v)*Math.sin(a),.012+.118*Math.cos(v),.122*Math.sin(v)*Math.cos(a)))
    }
    group.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(line),12,.00072,3,false),m))
  }
  for(const mesh of [dome,bill,stud])mesh.castShadow=mesh.receiveShadow=true
}

function shaders(bundle,offsets,paths,pigment,shell){
  const {style,k,clusters}=bundle
  const wide=style==='beard'?.004:['long','bob','curly'].includes(style)?.014:.011
  const uniforms=Object.assign(T.UniformsUtils.clone(T.UniformsLib.lights),{
    paths:{value:paths},offsets:{value:offsets},first:{value:shell?0:clusters},knots:{value:k},
    pixels:{value:1080},widthScale:{value:shell?wide:1},pigment:{value:pigment},
    msaa:{value:1},fullness:{value:1},curveMix:{value:1}
  })
  const mat=new T.ShaderMaterial({uniforms,defines:shell?{UNDERCOAT:1}:{},lights:true,
    vertexShader:fibreVertex,fragmentShader:fibreFragment,side:T.DoubleSide,alphaToCoverage:true})
  mat.name=shell?'Inner locks':'Hair fibres'
  return mat
}

function texture(data,w,h,integer){
  const map=new T.DataTexture(data,w,h,integer?T.RGBAIntegerFormat:T.RGBAFormat,integer?T.ShortType:T.FloatType)
  if(integer)map.internalFormat='RGBA16I'
  else map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

function mount(bundle,head,quality,group,pigment,chestBind){
  const {data,width,rows,strands,style,k}=bundle
  // A crowd or low-quality page uploads only the compact inner layer.
  const smallRows=Math.ceil(bundle.clusters*k/width)
  const shellPaths=texture(data.subarray(0,smallRows*width*4),width,smallRows,true)
  const paths=strands?texture(data,width,rows,true):null
  const offsets=texture(new Float32Array(144*8*4),8,144,false)
  const facial=style==='beard',low=quality==='low'
  const baseColor=new T.Color(),screen=new T.Vector2(),center=new T.Vector3()
  const shell=new T.Mesh(strip(bundle,true),shaders(bundle,offsets,shellPaths,pigment,true))
  const detail=strands?new T.Mesh(strip(bundle,false),shaders(bundle,offsets,paths,pigment,false)):null
  const layer=new T.Group()
  const motion=facial?null:hairMotion(head,group,bundle.rest,offsets,style,chestBind)
  let far=false
  layer.name='Groom '+style
  for(const mesh of [shell,detail]){
    if(!mesh)continue
    mesh.name=mesh.material.name
    mesh.receiveShadow=true;mesh.frustumCulled=false
    mesh.raycast=()=>{}
    layer.add(mesh)
    const u=mesh.material.uniforms
    if(['long','curly','bob'].includes(style)){
      mesh.material.defines.DRAPED=1
      u.inChest={value:motion.inChest}
      u.fromChest={value:motion.frame}
    }
    mesh.onBeforeRender=(gl,scene,camera)=>{
      const rt=gl.getRenderTarget()
      u.pixels.value=rt?.height||gl.getDrawingBufferSize(screen).y
      u.msaa.value=(rt?rt.samples:gl.getContext().getContextAttributes()?.antialias)?1:0
      const dist=center.setFromMatrixPosition(mesh.matrixWorld).distanceTo(camera.position)/mesh.matrixWorld.getMaxScaleOnAxis()
      const fade=far||low?1:smooth(dist,6,8)
      if(mesh===detail){
        const ratio=(1-fade)/(1+4.3*smooth(dist,2.95,5.6))
        // Retain all resolvable fibres. Below a pixel, sample the same
        // distribution with a smaller prefix, conserving projected width.
        const px=.00010*u.pixels.value*camera.projectionMatrix.elements[5]/(2*Math.max(.05,dist))
        const resolved=quality==='cinema'?1:clamp((px/.405)**2,.10,1)
        const scale=resolved*(quality==='medium'?.53:1)
        // Both index grids use the same strand texture.
        const full=(k-1)*6
        u.curveMix.value=smooth(px,.163,.21)
        if(px>.163)mesh.geometry.setDrawRange(0,full)
        else mesh.geometry.setDrawRange(full,full/2)
        mesh.geometry.instanceCount=Math.floor(strands*ratio*scale)
        u.widthScale.value=Math.min(18,1/Math.max(.04,ratio*scale))
      }else u.fullness.value=far||low?1:smooth(dist,2.45,4.2)
    }
  }
  // The lower-density inner layer also casts the moving silhouette.
  shell.castShadow=true
  shell.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide})
  shell.customDepthMaterial.customProgramCacheKey=()=>shell.material.defines.DRAPED?'hair-drape':'hair-cut'
  shell.customDepthMaterial.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,shell.material.uniforms)
    shader.vertexShader=(shell.material.defines.DRAPED?'#define DRAPED\n':'')+'#define UNDERCOAT\n#define HAIR_DEPTH\n'+fibreVertex.replace('#include <shadowmap_pars_vertex>','')
      .replace('#include <shadowmap_vertex>','vHighPrecisionZW = gl_Position.zw;')
      .replace('#include <common>','#include <common>\nvarying vec2 vHighPrecisionZW;')
  }
  if(!facial){
    const roots=new T.Mesh(scalp(bundle.scalp),new T.MeshStandardMaterial({roughness:.98,side:T.DoubleSide,vertexColors:true,alphaToCoverage:true,alphaTest:.26}))
    roots.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`
        float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(diffuseColor.a<.55 && diffuseColor.a<.55*noise)discard;
        #include <alphatest_fragment>`)
    }
    roots.name='Hair roots'
    roots.castShadow=roots.receiveShadow=true
    roots.material.color=baseColor
    layer.add(roots)
  }
  group.add(layer)
  return {
    color(){baseColor.copy(pigment).multiplyScalar(.62)},
    setDetail(level){
      const next=level==='far'
      if(next&&!far&&paths)paths.dispose()
      if(!next&&far&&paths)paths.needsUpdate=true
      far=next
      if(detail)detail.visible=!far
    },
    update:motion?.update||(()=>{}),
    dispose(){layer.removeFromParent();layer.traverse(o=>{o.geometry?.dispose();o.material?.dispose();o.customDepthMaterial?.dispose()})
      paths?.dispose();shellPaths.dispose();offsets.dispose()}
  }
}

export async function createHair({who,look={},quality='high',head}){
  const person=who.toLowerCase()==='nia'?'nia':'leo'
  const url=new URL('./models/hair-'+person+'.bin?v=3',import.meta.url).href
  const bone=head.bone||head.bones.head,group=new T.Group(),pigment=new T.Color()
  group.name='Strand hair'
  // Take the bone as it was when the groom was made. The body sizes the head afterwards, and hair that
  // measures the enlarged bone keeps its old size while the skull grows through it.
  const at=head.skeleton?.bones.indexOf(bone)??-1
  const bind=at<0?bone.matrixWorld.clone().invert().multiply(head.model.matrixWorld):head.skeleton.boneInverses[at].clone()
  const chest=head.bones.spine_03||head.model
  const chestRest=chest.matrixWorld.clone().invert().multiply(head.model.matrixWorld)
  bone.add(group)
  let dead=false,level='near',key,revision=0,parts=[],cap=null
  const current={style:person==='nia'?'long':'short',...look}
  function tint(){
    const hex=current.hair
    pigment.set(!hex||hex===(person==='nia'?'#30212b':'#49312b')?(person==='nia'?'#442b1e':'#30211a'):hex)
    for(const part of parts)part.color()
    if(cap)cap.children[0].material.color.set(current.shirt||'#374448')
  }
  function clear(){
    parts.forEach(p=>p.dispose());parts=[]
    if(cap){
      cap.removeFromParent()
      cap.children[0].material.dispose()
      for(const m of cap.children)m.geometry.dispose()
      cap=null
    }
  }
  async function change(next){
    if(dead)return
    Object.assign(current,next)
    tint()
    const style=styles.includes(current.style)?current.style:'short'
    const beard=current.beard===true?14:clamp(Number(current.beard)||0,0,54)
    const face=JSON.stringify(current.face||{})
    const seed=current.face?Array.from(face).reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619),13):0
    const id=[style,beard,seed].join('/')
    if(key===id)return
    key=id
    const version=++revision,outputs=[]
    if(style==='bald'&&beard<=2){clear();return}
    await reserve()
    let worker
    try{
      if(dead||revision!==version)return
      worker=new Worker(new URL('./hair-worker.js',import.meta.url),{type:'module'})
      for(const cut of [style,...(beard>2?['beard']:[])]){
        if(cut==='bald')continue
        outputs.push(await request(worker,{url,style:cut,seed,beard,low:quality==='low'}))
        if(dead||revision!==version)return
      }
      clear()
      if(outputs.length){
        const matrix=bind.clone().multiply(new T.Matrix4().makeTranslation(...outputs[0].center))
        matrix.decompose(group.position,group.quaternion,group.scale)
      }
      for(const b of outputs){
        const chestBind=chestRest.clone().multiply(new T.Matrix4().makeTranslation(...b.center))
        parts.push(mount(b,head,quality,group,pigment,chestBind))
      }
      if(style==='cap'){cap=new T.Group();group.add(cap);clothCap(cap,current.shirt||'#374448')}
      tint();for(const p of parts)p.setDetail(level)
    }finally{worker?.terminate();release()}
  }
  try{await change(look)}catch(error){group.removeFromParent();clear();throw error}
  return {meshes:[group],
    setLook(next){return change(next).catch(e=>{key=null;console.warn('Keeping previous hair',e)})},
    setDetail(next){level=next;for(const part of parts)part.setDetail(level)},
    setVisible(on){group.visible=on},
    update(dt,p,info){if(!dead&&group.visible&&info?.alive!==false)for(const part of parts)part.update(dt,p,info)},
    dispose(){dead=true;revision++;group.removeFromParent();clear()}}
}
