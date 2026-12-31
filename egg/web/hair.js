import * as T from './vendor/three.module.min.js'
import {clipSize,clipTile,clippedRoots} from './hair-filter.js'
import {hairMotion} from './hair-motion.js'
import {floatInputs} from './picture-inputs.js'
import {fibreVertex,fibreFragment,hairLight} from './hair-shader.js'

import {hairStyles as styles,savedHairStyle} from './hair-choice.js'
import {cropped,draped} from './hair-comb.js'
const clamp=T.MathUtils.clamp
const smooth=T.MathUtils.smoothstep
let serial=0,atlas,clippings
function clipAtlas(){
  if(!clippings){
    clippings=new T.DataTexture(clipTile(),clipSize,clipSize,T.RGFormat)
    clippings.wrapS=clippings.wrapT=T.RepeatWrapping
    clippings.magFilter=T.LinearFilter
    clippings.minFilter=T.LinearMipmapLinearFilter
    clippings.generateMipmaps=true
    clippings.needsUpdate=true
  }
  return clippings
}
export function prepareHair(){
  clipAtlas()
  return lockAtlas()
}
// A single linear-data atlas is shared by all grooms and colourways.
function lockAtlas(){
  if(typeof document==='undefined')return null
  if(!atlas){
    atlas=new T.TextureLoader().loadAsync(new URL('./models/hair-locks.png?v=4',import.meta.url).href).then(packed=>{
      // The base level is followed by the authored mips in a single strip.
      const {width,height}=packed.image
      const base=height*2/3
      const canvas=document.createElement('canvas')
      canvas.width=width;canvas.height=height
      const context=canvas.getContext('2d',{willReadFrequently:true})
      context.drawImage(packed.image,0,0)
      packed.dispose()
      const levels=[]
      for(let w=width,h=base,x=0,y=0;;){
        levels.push({data:context.getImageData(x,y,w,h).data,width:w,height:h})
        if(w===1&&h===1)break
        if(y===0)y=base
        else x+=w
        w=Math.max(1,w>>1);h=Math.max(1,h>>1)
      }
      const map=new T.DataTexture(levels[0].data,width,base,T.RGBAFormat)
      map.mipmaps=levels
      map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
      map.anisotropy=4;map.needsUpdate=true
      return map
    }).catch(error=>{atlas=null;throw error})
  }
  return atlas
}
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

// The guide bake needs the chosen cut, not a decoded skeleton. Start the
// two default grooms beside their GLBs and transfer each result only once.
const pendingGrooms=new Map()
const guideURL=person=>new URL('./models/hair-'+person+'.bin?v=11',import.meta.url).href
export function prefetchGroom(person,style){
  const key=person+'/'+style
  const job=reserve().then(async()=>{
    let worker
    try{
      worker=new Worker(new URL('./hair-worker.js',import.meta.url),{type:'module'})
      return await request(worker,{url:guideURL(person),style,seed:0,beard:0,low:false})
    }finally{worker?.terminate();release()}
  }).catch(()=>null)
  pendingGrooms.set(key,job)
  return ()=>{if(pendingGrooms.get(key)===job)pendingGrooms.delete(key)}
}

function strip(bundle,shell,fly=false){
  const {k,attr,clusters,strands,style}=bundle
  const spans=style==='long'||style==='curly'?14:style==='cap'?6:10
  const max=fly?7:shell?Math.min(k-1,spans):k-1
  const geo=new T.InstancedBufferGeometry(),points=[],indices=[]
  for(let i=0;i<=max;i++){
    const t=fly?i/max:Math.round(i*(k-1)/max)/(k-1)
    points.push(-1,t,0,1,t,0)
    const j=2*i
    if(i<max)indices.push(j,j+1,j+2,j+2,j+1,j+3)
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('fiber',new T.InstancedBufferAttribute(shell?attr.subarray(0,clusters*4):attr.subarray((clusters+(fly?strands-bundle.fly:0))*4),4))
  geo.setIndex(indices)
  floatInputs(geo)
  geo.instanceCount=shell?clusters:fly?bundle.fly:strands
  return geo
}

function scalp(points,style,painted){
  const geo=new T.BufferGeometry(),ids=[]
  for(let i=0;i<points.length/3-64;i++){
    const j=i%64===63?i-63:i+1
    ids.push(i,j,i+64,i+64,j,j+64)
  }
  const shade=new Float32Array(points.length/3*4)
  const parted=draped(style)
  const edge=[1,.93,.65,.035]
  for(let i=0;i<points.length/3;i++){
    let v=.89+.09*Math.sin(i*5.81)+.02*Math.cos(i*2.17)
    if(parted){
      // A slight root highlight in the narrow part where skin would
      // scatter light back through the first few millimetres of hair.
      const x=points[3*i],z=points[3*i+2]
      const part=.0043+.042*z+.0015*Math.sin(100*z)
      v+=.81*Math.exp(-(((x-part)/.006)**2))*smooth(z,-.023,.032)
    }
    if(painted){
      // Use physical distance, since the brow rows are closer together.
      const edgeIndex=(704+i%64)*3
      const mm=1000*Math.hypot(...[0,1,2].map(c=>points[i*3+c]-points[edgeIndex+c]))
      // Smooth the fitted nape edge across adjacent guides. Its mesh
      // vertices follow individual locks along the clipper line.
      let offset=0
      if(!parted&&points[edgeIndex+2]<-.025){
        const col=i%64
        for(const k of [-2,-1,1,2])offset+=points[(704+(col+k+64)%64)*3+1]-points[edgeIndex+1]
        offset*=200*smooth(-points[edgeIndex+2],.025,.062)*smooth(mm,0,8)
      }
      shade.set([.86,.86,.86,(mm-offset)/12],4*i)
    }else shade.set([v,v,v,edge[Math.max(0,Math.floor(i/64)-8)]],4*i)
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

function shaders(bundle,offsets,paths,pigment,shell,locks,roots){
  const {style,k,clusters}=bundle
  const wide=style==='beard'?.00065:draped(style)?(bundle.volume?.012:.014):.011
  const uniforms=Object.assign(T.UniformsUtils.clone(T.UniformsLib.lights),{
    locks:{value:locks},rootTint:{value:roots},axes:{value:(bundle.strands+clusters)*k},paths:{value:paths},offsets:{value:offsets},first:{value:shell?0:clusters},knots:{value:k},
    pixels:{value:1080},widthScale:{value:shell?wide:1},pigment:{value:pigment},
    msaa:{value:1},fullness:{value:1},simplified:{value:0},sampleEnd:{value:0},volume:{value:+bundle.volume}
  })
  const defines=shell?{UNDERCOAT:1}:{}
  if(bundle.layered)defines.LAYERED=1
  if(style==='ponytail')defines.PONYTAIL=1
  if(style==='short')defines.SCISSOR=1
  if(style==='beard')defines.BEARD=1
  else if(cropped(style))defines.CROP=1
  const mat=new T.ShaderMaterial({uniforms,defines,lights:true,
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

function mount(bundle,head,quality,group,pigment,chestBind,locks,rootTint){
  const {data,width,rows,strands,style,k}=bundle
  // A crowd or low-quality page uploads only the compact inner layer.
  const smallRows=Math.ceil(bundle.clusters*k/width)
  const shellPaths=texture(data.subarray(0,smallRows*width*4),width,smallRows,true)
  const paths=strands?texture(data,width,rows,true):null
  const offsets=texture(new Float32Array(144*8*4),8,144,false)
  const facial=style==='beard',low=quality==='low'
  const baseColor=new T.Color(),screen=new T.Vector2(),center=new T.Vector3()
  const shell=new T.Mesh(strip(bundle,true),shaders(bundle,offsets,shellPaths,pigment,true,locks,rootTint))
  const detail=strands?new T.Mesh(strip(bundle,false),shaders(bundle,offsets,paths,pigment,false,locks,rootTint)):null
  const extra=[]
  // The instance buffer is packed in ascending layer order. Use one
  // transparent draw for all three layers so sorting cannot reverse them.
  if(bundle.layered&&detail)for(const fly of [false,true]){
    if(fly&&!bundle.fly)continue
    const mat=shaders(bundle,offsets,paths,pigment,false,locks,rootTint)
    mat.name=fly?'Flyaways':'Soft edges'
    mat.defines[fly?'FLY':'SOFT']=1
    if(fly)mat.uniforms.first.value+=strands-bundle.fly
    const mesh=new T.Mesh(fly?strip(bundle,false,true):detail.geometry,mat)
    mesh.renderOrder=fly?6:4
    extra.push(mesh)
  }
  const layer=new T.Group()
  const motion=facial?null:hairMotion(head,group,bundle.rest,offsets,style,chestBind)
  let far=false,fringe
  layer.name='Groom '+style
  for(const mesh of [shell,detail,...extra]){
    if(!mesh)continue
    mesh.name=mesh.material.name
    mesh.receiveShadow=true;mesh.frustumCulled=false
    // Fibres write their depth, or the lens would blur them with the landscape behind. Screen-space
    // occlusion takes every step between two fibres for a crease, so an alpha of 0 tells it to skip hair.
    Object.assign(mesh.material,{blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.ZeroFactor,
      blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.ZeroFactor})
    if(extra.includes(mesh))Object.assign(mesh.material,{
      transparent:true,depthWrite:false,forceSinglePass:true,alphaToCoverage:false,
      blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,blendDstAlpha:T.OneFactor})
    mesh.raycast=()=>{}
    layer.add(mesh)
    const u=mesh.material.uniforms
    if(draped(style)){
      mesh.material.defines.DRAPED=1
      u.inChest={value:motion.inChest}
      u.fromChest={value:motion.frame}
    }
    mesh.onBeforeRender=(gl,scene,camera)=>{
      const rt=gl.getRenderTarget()
      u.pixels.value=rt?.height||gl.getDrawingBufferSize(screen).y
      u.msaa.value=(rt?rt.samples:gl.getContext().getContextAttributes()?.antialias)?1:0
      const dist=center.setFromMatrixPosition(mesh.matrixWorld).distanceTo(camera.position)/mesh.matrixWorld.getMaxScaleOnAxis()
      // Bodies switch at eight metres from the feet. The head distance
      // above is in model space and can still leave hundreds of cards.
      const bodyFade=dist>5&&head.root?smooth(camera.position.distanceTo(head.root.position),7,7.9):0
      const fade=far||low?1:Math.max(bodyFade,smooth(dist,6,8))
      if(mesh!==shell){
        // The upper bound applies even to a full-screen face. The last
        // band fades continuously when its instances leave the draw.
        const fraction=(1-fade)/(1+.58*smooth(dist,bundle.layered?2:2.8,5.6))
        const scale=fraction*(quality==='medium'?.70:1)
        u.simplified.value=bundle.volume?smooth(dist,1.25,2):0
        u.sampleEnd.value=mesh.material.defines.FLY?bundle.fly*scale*(1-smooth(dist,2,3.1)):strands*scale
        mesh.geometry.instanceCount=Math.ceil(u.sampleEnd.value)
        u.widthScale.value=Math.min(1.36,1/Math.max(.16,scale))
      }else{
        // Alpha-to-coverage reuses sample masks on overlapping fibres.
        // Fill the interior as their projected width falls below a pixel.
        u.simplified.value=fade
        const interior=bundle.volume?.84:0
        u.fullness.value=far||low?1:Math.max(interior,fade,smooth(dist,3.7,6.2))
      }
    }
  }
  // The lower-density inner layer also casts the moving silhouette.
  shell.castShadow=true
  shell.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide})
  // The depth pass needs the same crop taper over the brow. A broad
  // shadow ribbon there looks like another, squared-off hairline.
  shell.customDepthMaterial.defines={...shell.customDepthMaterial.defines,...shell.material.defines,HAIR_DEPTH:1}
  shell.customDepthMaterial.customProgramCacheKey=()=>'hair-depth-'+style
  shell.customDepthMaterial.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,shell.material.uniforms)
    shader.vertexShader=fibreVertex.replace('#include <shadowmap_pars_vertex>','')
      .replace('#include <shadowmap_vertex>','vHighPrecisionZW = gl_Position.zw;')
      .replace('#include <common>','#include <common>\nvarying vec2 vHighPrecisionZW;')
  }
  if(!facial){
    const painted=bundle.layered||cropped(style)
    const roots=new T.Mesh(scalp(bundle.scalp,style,painted),new T.MeshStandardMaterial({roughness:.98,side:T.DoubleSide,vertexColors:true,alphaTest:.26}))
    // Blend this continuous edge over the head before drawing fibres.
    // Four discrete sample masks otherwise leave bands at the nape.
    roots.renderOrder=1
    shell.renderOrder=2
    if(detail)detail.renderOrder=3
    Object.assign(roots.material,{blending:T.CustomBlending,
      blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
      blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor})
    if(painted){
      // The skull supplies depth. A translucent lining must leave no
      // depth step where the last few percent of coverage fade out.
      Object.assign(roots.material,{transparent:true,depthWrite:false,forceSinglePass:true})
      roots.material.blendSrcAlpha=T.ZeroFactor
      roots.material.blendDstAlpha=T.OneMinusSrcAlphaFactor
      roots.material.defines={PAINTED:1}
      if(draped(style))roots.material.defines.PARTED=1
    }
    if(style==='fade')roots.material.defines.HIGH_FADE=1
    roots.material.onBeforeCompile=shader=>{
      shader.uniforms.lockMap={value:cropped(style)?clipAtlas():locks}
      if(draped(style))shader.fragmentShader=hairLight+'\n'+shader.fragmentShader
      shader.vertexShader='varying vec3 scalpP;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nscalpP=position;').replace('#include <project_vertex>',`#include <project_vertex>
        #if defined(PAINTED) && !defined(PARTED)
          // The lining follows the skull, the skin of a bowed neck follows its muscles
          // and would show through it. Behind the ears the lining comes a little nearer.
          float nape=smoothstep(.018,.055,-position.z);
          gl_Position=projectionMatrix*vec4(mvPosition.xyz*(1.-.012*nape/max(.1,length(mvPosition.xyz))),1.);
        #endif`)
      shader.fragmentShader='uniform sampler2D lockMap; varying vec3 scalpP;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
        float a=atan(scalpP.x,scalpP.z);
        #ifdef PAINTED
          #ifdef PARTED
            float flow=a*.099+.027*scalpP.y*sin(4.*a)+.26*scalpP.y;
            float gap=abs(scalpP.x-.0044-.037*scalpP.z-.001*sin(97.*scalpP.z));
            float top=scalpP.z-.14*gap+.003*sin(gap*64.+scalpP.z*28.);
            flow=mix(flow,top,smoothstep(.045,.083,scalpP.y));
            float across=flow*62.;
            vec2 uv=vec2(.012+.099*fract(across),.22+.09*sin(scalpP.y*38.));
            vec4 track=texture2D(lockMap,uv);
            float strand=.5+.5*sin(179.*across+4.*sin(across*8.));
            strand=mix(strand,.5,smoothstep(.003,.028,fwidth(across)));
          #else
            ${clippedRoots}
            // Match the mean of the old liner without projecting long
            // strands or repeating oscillators onto a clipped fade.
            float relief=clipped*.66+tufts*1.12;
            vec2 track=vec2(.40,.445)-relief*.52;
            float strand=.5-relief;
          #endif
          diffuseColor.rgb*=.37+.72*track.r+.35*track.g+.29*strand;
          float mm=12.*diffuseColor.a;
          float side=smoothstep(.68,1.36,abs(a));
          float fuzz=2.7*(track.g-.5)+2.1*(strand-.5)+1.4*sin(17.*a+.47)+.8*sin(36.*a);
          #ifndef PARTED
            fuzz*=1.-.72*side;
          #endif
          float density=smoothstep(.0,12.,mm+fuzz);
          #ifdef PARTED
            // Broad, staggered groups still read when the tiny hairs
            // on the forehead project to less than a pixel.
            float brow=1.-smoothstep(.32,.84,abs(a));
            float tufts=1.65*sin(24.*a+.7*sin(17.*a))+1.05*sin(46.*a+.4);
            tufts-=2.25*(1.-smoothstep(.025,.16,abs(a)));
            density=mix(density,smoothstep(-.6,20.,mm+1.5*fuzz+tufts),brow);
          #else
            float low=1.-smoothstep(-.035,.04,scalpP.y);
            density*=1.-(.34+.44*low)*side*(1.-smoothstep(1.,40.,mm));
            float height=scalpP.y+side*(.0031*sin(4.*a+.2)+.0016*sin(9.*a-.62)+.007*tufts);
            #ifdef HIGH_FADE
              density*=smoothstep(-.058,.042,height);
            #else
              density*=.28+.72*smoothstep(-.044,.035,height);
              float back=smoothstep(.024,.066,-scalpP.z);
              float rise=.56*height+.44*(mm*.00087-.060);
              float taper=smoothstep(-.074,.012,rise);
              density=mix(density,taper*(1.57-.57*taper)*smoothstep(.0,14.,mm),.69*back);
            #endif
            density+=(clipped*.158+tufts*.03)*low*side*min(1.,7.*min(density,1.-density));
          #endif
          diffuseColor.a=mix(.13*smoothstep(.0,10.,mm),1.,density);
          #ifdef HIGH_FADE
            diffuseColor.a*=smoothstep(-.059,-.024,scalpP.y);
          #endif
          if(diffuseColor.a<.002)discard;
        #else
          vec2 st=vec2(a*1.59155+.8*scalpP.y*sin(a),scalpP.y*14.);
          vec4 track=texture2D(lockMap,vec2(.019+.084*fract(st.x*5.),.14+.175*fract(st.y)));
          diffuseColor.rgb*=.98+.82*track.r+.37*track.g;
          diffuseColor.a*=.99+.01*track.a;
          if(diffuseColor.a<.06)discard;
          diffuseColor.a=smoothstep(.02,1.,diffuseColor.a);
        #endif
      `).replace('#include <opaque_fragment>', `
        #ifdef PAINTED
          // The painted share follows the sky, or the lining glows brown
          // between dark locks once the camera opens up in the evening.
          float liningDay=1.;
          #if NUM_HEMI_LIGHTS > 0
            liningDay=mix(.26,1.,smoothstep(.055,.57,dot(hemisphereLights[0].skyColor,vec3(.2126,.7152,.0722))));
          #endif
          #ifndef PARTED
            outgoingLight*=mix(.62,1.,liningDay);
          #else
            liningDay=1.;
          #endif
          outgoingLight+=diffuseColor.rgb*(.12+.28*track.g+.08*strand)*liningDay;
          #ifdef PARTED
            float dyeLevel=max(diffuse.r,max(diffuse.g,diffuse.b));
            outgoingLight=hairLight(outgoingLight,diffuse,dyeLevel)*.72;
          #else
            // Keep the lining close in value to the short scissor cut.
            float temples=side*smoothstep(-.032,.021,height);
            vec3 combed=diffuseColor.rgb*(.74+temples*(.12+.52*track.g+.31*strand))*liningDay;
            outgoingLight=mix(outgoingLight,combed,.72);
          #endif
        #endif
        gl_FragColor=vec4(outgoingLight,diffuseColor.a);
      `)
    }
    roots.name='Hair roots'
    // The opaque head already casts this outline. Only the arched
    // locks should throw an additional shadow onto the forehead.
    roots.receiveShadow=true
    roots.material.color=baseColor
    layer.add(roots)
    if(bundle.rim){
      const {vertices,colors,index}=bundle.rim
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.BufferAttribute(vertices,3))
      g.setAttribute('color',new T.BufferAttribute(colors,3,true))
      g.setIndex(new T.BufferAttribute(index,1))
      g.computeVertexNormals()
      fringe=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
      fringe.name='Fine hairline'
      fringe.receiveShadow=true
      fringe.material.color=baseColor
      fringe.renderOrder=3
      if(bundle.rim.stroke){
        g.setAttribute('stroke',new T.BufferAttribute(bundle.rim.stroke,3))
        fringe.renderOrder=5
        const mat=fringe.material
        if(draped(style))mat.defines={...mat.defines,PARTED:1}
        Object.assign(mat,{transparent:true,depthWrite:false,forceSinglePass:true})
        mat.onBeforeCompile=shader=>{
          shader.uniforms.lockMap={value:locks}
          shader.uniforms.rootFade=shell.material.uniforms.simplified
          if(draped(style))shader.fragmentShader=hairLight+'\n'+shader.fragmentShader
          shader.vertexShader='attribute vec3 stroke; varying vec3 row;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            `#include <begin_vertex>
            row=stroke;
            #ifdef PARTED
              // Leave room on each side of the seam for its pixel filter.
              if(stroke.z<-.5){
                transformed.x+=stroke.x*.0023;
                row.x*=4.;
              }
            #endif`)
          shader.fragmentShader='uniform sampler2D lockMap; uniform float rootFade; varying vec3 row;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
            float u=row.x*.5+.5;
            vec4 tex=texture2D(lockMap,vec2((mod(max(0.,row.z-1.),8.)+u)*.125,row.y*.5));
            float alpha=1.-smoothstep(.63,1.,abs(row.x));
            vec2 pixel=fwidth(row.xy);
            if(row.z>8.5){
              float col=row.z-9.+u;
              float taper=smoothstep(.0,1.4,col)*(1.-smoothstep(12.,14.,col));
              alpha=taper*smoothstep(.0,.17,row.y)*(1.-smoothstep(.68,1.,row.y));
              alpha*=1.-.58*smoothstep(2.,6.,col)*smoothstep(.24,.56,row.y);
              float beam=exp(-54.*pow2(row.y-.37+.044*sin(col*.63)));
              outgoingLight=outgoingLight*(.79+.6*tex.r+.44*tex.g)+
                diffuseColor.rgb*(.30+.30*tex.g+.38*beam);
            }else if(row.z<-.5){
              // Integrate the narrow part over the pixel, fading out
              // the root pattern once its period falls below two pixels.
              float footprint=max(.84,1.62*pixel.x);
              float overlap=min(row.x+.5*footprint,.83)-max(row.x-.5*footprint,-.83);
              float phase=row.y*243.+row.x*1.9+1.3*sin(row.y*64.);
              float detail=1.-smoothstep(.003,.009,pixel.y);
              float taper=smoothstep(.0,.032,row.y)*(1.-smoothstep(.37,.69,row.y));
              alpha=max(0.,overlap)/footprint*taper*(.385-.09*detail*sin(phase));
              outgoingLight=vec3(.245,.131,.082)*(.66+.34*alpha);
            }else if(row.z>.5){
              outgoingLight*=.55+.82*tex.r+.69*tex.g;
              // Three staggered rows overlap five or more times. Each
              // represents a few roots, never an opaque patch of scalp.
              float resolved=1.-smoothstep(.018,.085,pixel.y);
              alpha*=smoothstep(.01,.67,tex.a)*(1.-smoothstep(.34,.96,row.y));
              alpha*=(.032+.087*resolved)*(.29+.71*smoothstep(.0,.35,row.y));
            }else{
              #ifdef PARTED
                float footprint=max(.52,1.35*pixel.x);
                float overlap=min(row.x+.5*footprint,.83)-max(row.x-.5*footprint,-.83);
                alpha=max(0.,overlap)/footprint;
              #else
                alpha*=min(1.,.54/max(.01,pixel.x));
              #endif
              alpha*=.76*(1.-smoothstep(.38,1.,row.y));
            }
            #ifdef PARTED
              if(row.z>=0.){
                float dyeLevel=max(diffuse.r,max(diffuse.g,diffuse.b));
                outgoingLight=hairLight(outgoingLight,diffuse,dyeLevel)*.85;
              }
            #endif
            gl_FragColor=vec4(outgoingLight,alpha*(1.-smoothstep(.23,1.,rootFade)));
          `)
        }
      }
      layer.add(fringe)
    }
  }
  group.add(layer)
  return {
    color(){baseColor.copy(rootTint).lerp(pigment,bundle.layered?.67:.31).multiplyScalar(bundle.layered?.94:.76)},
    setDetail(level){
      const next=level==='far'
      if(next&&!far&&paths)paths.dispose()
      if(!next&&far&&paths)paths.needsUpdate=true
      far=next
      if(detail)detail.visible=!far
      if(fringe)fringe.visible=!far
      for(const mesh of extra)mesh.visible=!far
    },
    update:motion?.update||(()=>{}),
    dispose(){layer.removeFromParent();layer.traverse(o=>{o.geometry?.dispose();o.material?.dispose();o.customDepthMaterial?.dispose()})
      paths?.dispose();shellPaths.dispose();offsets.dispose()}
  }
}

export async function createHair({who,look={},quality='high',head}){
  const person=who.toLowerCase()==='nia'?'nia':'leo'
  const url=guideURL(person)
  const bone=head.bone||head.bones.head,group=new T.Group(),pigment=new T.Color(),rootTint=new T.Color()
  group.name='Strand hair'
  // Take the bone as it was when the groom was made. The body sizes the head afterwards, and hair that
  // measures the enlarged bone keeps its old size while the skull grows through it.
  const at=head.skeleton?.bones.indexOf(bone)??-1
  const bind=at<0?bone.matrixWorld.clone().invert().multiply(head.model.matrixWorld):head.skeleton.boneInverses[at].clone()
  const chest=head.bones.spine_03||head.model
  // The shirt and groom were sampled in the same file frame. A fitted
  // torso may already be taller when the hair worker starts.
  const chestIndex=head.skeleton?.bones.indexOf(chest)??-1
  const chestRest=chestIndex<0?chest.matrixWorld.clone().invert().multiply(head.model.matrixWorld)
    :head.skeleton.boneInverses[chestIndex].clone()
  bone.add(group)
  let dead=false,level='near',key,revision=0,parts=[],cap=null
  const current={style:person==='nia'?'long':'short',...look}
  function tint(){
    const hex=current.hair
    pigment.set(!hex||hex===(person==='nia'?'#30212b':'#49312b')?(person==='nia'?'#3c281e':'#201713'):hex)
    if(/^#[a-f0-9]{6}$/i.test(current.roots))rootTint.set(current.roots)
    else rootTint.copy(pigment).multiplyScalar(.54)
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
    if(next.style&&next.hair&&next.skin){current.roots=next.roots;current.headwear=next.headwear}
    Object.assign(current,next)
    tint()
    const cut=savedHairStyle(current.style)
    const style=styles.includes(cut)?cut:'short'
    const beard=current.beard===true?14:clamp(Number(current.beard)||0,0,20)
    const face=JSON.stringify(current.face||{})
    const seed=current.face?Array.from(face).reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619),13):0
    const id=[style,beard,seed,current.headwear].join('/')
    if(key===id)return
    key=id
    const version=++revision,outputs=[]
    if(style==='bald'&&beard<=2){clear();return}
    const prime=person+'/'+style
    const cached=!seed&&!beard&&!current.headwear&&quality!=='low'&&pendingGrooms.get(prime)
    if(cached){
      pendingGrooms.delete(prime)
      const result=await cached
      if(result)outputs.push(result)
    }
    const bake=!outputs.length
    if(bake)await reserve()
    let worker
    try{
      if(dead||revision!==version)return
      if(bake)worker=new Worker(new URL('./hair-worker.js',import.meta.url),{type:'module'})
      if(bake)for(const cut of [style,...(beard>2?['beard']:[])]){
        if(cut==='bald')continue
        outputs.push(await request(worker,{url,style:cut,seed,beard,headwear:current.headwear,low:quality==='low'}))
        if(dead||revision!==version)return
      }
      const locks=await lockAtlas()
      if(dead||revision!==version)return
      clear()
      if(outputs.length){
        const matrix=bind.clone().multiply(new T.Matrix4().makeTranslation(...outputs[0].center))
        matrix.decompose(group.position,group.quaternion,group.scale)
      }
      for(const b of outputs){
        const chestBind=chestRest.clone().multiply(new T.Matrix4().makeTranslation(...b.center))
        parts.push(mount(b,head,quality,group,pigment,chestBind,locks,rootTint))
      }
      if(style==='cap'){cap=new T.Group();group.add(cap);clothCap(cap,current.shirt||'#374448')}
      tint();for(const p of parts)p.setDetail(level)
    }finally{worker?.terminate();if(bake)release()}
  }
  try{await change(look)}catch(error){group.removeFromParent();clear();throw error}
  return {meshes:[group],
    setLook(next){return change(next).catch(e=>{key=null;console.warn('Keeping previous hair',e)})},
    setDetail(next){level=next;for(const part of parts)part.setDetail(level)},
    setVisible(on){group.visible=on},
    update(dt,p,info){if(!dead&&group.visible&&info?.alive!==false)for(const part of parts)part.update(dt,p,info)},
    dispose(){dead=true;revision++;group.removeFromParent();clear()}}
}
