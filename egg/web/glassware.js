// Dimensions in metres. The wall and the drink have separate boundaries.
import * as T from './vendor/three.module.min.js'
import {captureFoot} from './thin-glass.js'
import {material} from './materials.js'
import {easedBox} from './masonry.js'

const forms={
  tumbler:{base:.018,wall:.0022,finish:'borosilicate',profile:[
    [.043,0],[.045,.001],[.046,.004],[.046,.016],[.0467,.117],[.0467,.123]]},
  wine:{base:.085,wall:.0014,finish:'borosilicate',profile:[
    [.041,0],[.043,.0008],[.042,.002],[.035,.0034],[.019,.0044],[.009,.007],
    [.005,.012],[.0036,.022],[.0035,.068],[.0039,.075],[.006,.081],[.013,.085],
    [.024,.09],[.034,.097],[.041,.107],[.045,.119],[.046,.133],[.045,.15],
    [.042,.167],[.037,.187],[.035,.195]]},
  jar:{base:.009,wall:.003,finish:'borosilicate',profile:[
    [.047,0],[.051,.001],[.054,.005],[.055,.013],[.055,.107],[.0545,.116],
    [.052,.123],[.047,.13],[.044,.134],[.0435,.136],[.0435,.138],
    [.0457,.1387],[.0463,.1394],[.0463,.1403],[.0457,.141],[.0435,.1418],
    [.0435,.145],[.0456,.1457],[.0461,.1463],[.0461,.1471],[.0456,.1478],
    [.0436,.1485],[.0436,.151],[.0455,.1516],[.046,.1524],[.046,.154]]},
  bottle:{base:.012,wall:.0032,finish:'bottleglass',profile:[
    [.029,0],[.033,.001],[.035,.004],[.0355,.009],[.0355,.159],[.035,.169],
    [.033,.178],[.03,.187],[.024,.197],[.019,.207],[.015,.217],[.013,.23],
    [.012,.24],[.012,.267],[.0145,.268],[.015,.27],[.015,.276],[.014,.278]]}
}

// Radius of the inner wall at the height of the liquid surface.
function radiusAt(rows,y){
  const hi=rows.findIndex(point=>point[1]>=y)
  if(hi<1)return rows[hi<0?rows.length-1:0][0]
  const [r0,y0]=rows[hi-1],[r1,y1]=rows[hi]
  return T.MathUtils.lerp(r0,r1,(y-y0)/(y1-y0))
}

function shell(rows,segments,inner=false){
  const g=new T.LatheGeometry(rows.map(([r,y])=>new T.Vector2(r,y)),segments)
  const edge=[]
  for(let i=0;i<=segments;i++){
    for(const [,,lip=0,foot=0,stem=0] of rows)edge.push(lip,foot,+inner,stem)
  }
  g.setAttribute('glassEdge',new T.Float32BufferAttribute(edge,4))
  return g
}

export function glassVessel(shape,{finish,fill=0,liquid='water',segments=80,contact=false}={}){
  if(!Object.hasOwn(forms,shape))throw Error('Unknown vessel')
  const {profile,wall,base,finish:stock}=forms[shape], [r,h]=profile.at(-1)
  const root=new T.Group(),facets=T.MathUtils.clamp(Math.round(segments)||80,12,128)
  const stockGlass=material(finish||stock,{wear:0,thin:true})
  const outer=shape==='wine'?[[0,.001],[.013,.0023,.1,.09],[.011,.003,.4,.1]]:[[0,0,0,1]]
  for(const [x,y] of profile){
    if(shape==='wine'&&y<.006)continue
    const foot=shape==='wine'?(y<base?.17:0):(y<=base?2-y/base:0)
    const stem=shape==='wine'&&y>.009&&y<.087?1:0
    if(y===h)outer.push([x,h-.0011,0,0])
    const lip=y===h?.87:0
    outer.push([x,y,lip,foot,stem])
    if(shape!=='wine'&&y<base&&profile.find(p=>p[1]>y)?.[1]>base+.006){
      outer.push([radiusAt(profile,base),base,.66,1],[radiusAt(profile,base+.001),base+.001,0,0])
    }
  }
  outer.push([r-wall*.14,h+wall*.32,1],[r-wall*.52,h+wall*.5,1],[r-wall,h+wall*.19,.87])
  const bottom=radiusAt(profile,base)-wall
  const inner=[[0,base,0,.3],[bottom-.003,base,.56,.8],[bottom-.001,base+.001,.83,.44],[bottom,base+.003,0,0]]
  for(const [x,y] of profile)if(y>base+.003){
    if(y===h)inner.push([x-wall,h-.0012,0])
    inner.push([x-wall,y,y===h?.95:0])
  }
  const a=shell(outer,facets),b=shell(inner,facets,true)
  function part(geometry,source,side,order){
    const m=source.clone()
    m.defines.GLASS_SHELL=1
    m.side=side
    const o=new T.Mesh(geometry,m)
    o.renderOrder=order
    root.add(o)
    return o
  }
  // Both shells use outward normals. Explicit order keeps the drink between
  // the far and near walls independent of the camera's sorting heuristic.
  const rear=part(a,stockGlass,T.BackSide,1)
  if(['bottleglass','smoked'].includes(stockGlass.userData.substance)){
    const m=rear.material
    m.defines.ABSORBING_WALL=1
    m.blending=T.CustomBlending
    m.blendSrc=T.ZeroFactor;m.blendDst=T.SrcColorFactor
    m.blendSrcAlpha=T.ZeroFactor;m.blendDstAlpha=T.OneFactor
  }
  part(b,stockGlass,T.BackSide,2)
  if(fill>0){
    const top=base+T.MathUtils.clamp(fill,.045,.96)*(h-base)
    const radius=radiusAt(inner,top)-.0002
    const water=material('water',{wear:0,color:liquid==='juice'?0xe39912:0xc3e7e4})
    const below=inner.filter(([,y])=>y<top-.001).map(([x,y])=>[Math.max(0,x-.0002),y+.00005])
    // Store normalised depth down the liquid column in the unused stem channel.
    const wet=[...below,[radius,top-.0012],[radius,top+.00098,.72],
      [radius-.0012,top+.0002,.35],[radius-.0024,top],[0,top]]
    const fluid=shell(wet.map(([x,y,edge])=>[x,y,edge,0,(y-top)/(top-base)]),facets)
    const body=part(fluid,water,T.DoubleSide,3)
    fluid.userData.opticalCenter=(base+top)*.5
    attachCopy(body)
    if(liquid==='juice')body.material.surfaceUniforms.glassStyle={value:6}
  }
  part(b,stockGlass,T.FrontSide,4)
  const front=part(a,stockGlass,T.FrontSide,5)
  if(shape!=='wine')attachCopy(front)
  else root.add(stemFoot())
  if(contact)root.add(glassContact(shape,T.MathUtils.clamp(fill,0,.96),contact))
  return root
}
// A separate, nearly flat foot avoids the interpolated radial normals of
// a lathe fan. The thin centre admits the wood grain all the way to the stem.
function stemFoot(){
  const m=new T.MeshBasicMaterial({transparent:true,depthWrite:false})
  m.customProgramCacheKey=()=> 'stem-foot'
  m.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 foot;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfoot=position.xz/.043;')
    s.fragmentShader='varying vec2 foot;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
      float r=length(foot);
      float rim=smoothstep(.91,.99,r);
      float shoulder=1.-smoothstep(.01,.057,abs(r-.79));
      float glint=pow(abs(dot(foot,vec2(.74,.672))),10.);
      outgoingLight=mix(vec3(.019,.055,.053),vec3(.95,1.13,1.31),rim)+glint*1.8;
      diffuseColor.a=.052+.29*rim+.12*shoulder+.28*glint;
      #include <opaque_fragment>`)
  }
  const foot=new T.Mesh(new T.CylinderGeometry(.042,.043,.0022,80),m)
  foot.position.y=.0013
  foot.renderOrder=4
  return foot
}
function attachCopy(mesh){
  mesh.material.defines.GLASS_FOOT=1
  mesh.material.surfaceUniforms={...mesh.material.surfaceUniforms,
    footRect:{value:new T.Vector4(0,0,0,0)},footMap:{value:null}}
  mesh.onBeforeRender=captureFoot
}

// Project sections of the lathe along the incident light. Accumulate the two
// refracted ray families on the table instead of drawing a repeated glow.
// A single two-channel footprint stores coverage and focused light.
function footprint(shape,fill){
  const {profile,base,wall}=forms[shape],R=profile[0][0],H=profile.at(-1)[1]
  const w=288,h=128,pixels=w*h,flux=new Float32Array(pixels),data=new Uint8Array(pixels*2)
  const length=Math.min(4.44,H*1.19/R),liquid=base+(H-base)*fill
  const unit=w/9,ox=2.6*unit,oy=h/2
  for(let i=0;i<208;i++){
    const y=H*(i+.5)/208,r=radiusAt(profile,y)/R,x=length*y/H
    const slope=(radiusAt(profile,y+.001)-radiusAt(profile,y-.001))/.002
    const thin=y>liquid,ior=thin?1+Math.min(.27,wall/(R*r)*2.73):1.333
    const center=ox+unit*x,edge=unit*r
    for(let u=Math.ceil(center-edge);u<=center+edge;u++){
      const limit=Math.sqrt(Math.max(0,edge*edge-(u-center)**2))
      for(let v=Math.ceil(oy-limit);v<=oy+limit;v++)data[(v*w+u)*2]=255
    }
    for(let j=-131;j<=131;j++){
      const b=j/132,theta=Math.asin(b),angle=2*(theta-Math.asin(b/ior))
      const travel=x/(1+.37*Math.abs(slope))
      const rx=x+travel*(Math.cos(angle)-1)+.23*slope/(1+Math.abs(slope))
      const rz=r*b-travel*Math.sin(angle)+.039*Math.sin(13*y/R+9*b)+.017*Math.sin(26*b)
      const px=ox+unit*(rx*.79+.13),py=oy+unit*(rz+.11*Math.cos(4.18*x)*b)
      const a=Math.floor(px),b0=Math.floor(py)
      if(a<1||a>=w-1||b0<1||b0>=h-1)continue
      const f=px-a,g=py-b0,k=a+b0*w
      const energy=r*length*(.00042+.00023*Math.abs(slope))
      flux[k]+=energy*(1-f)*(1-g)
      flux[k+1]+=energy*f*(1-g)
      flux[k+w]+=energy*(1-f)*g
      flux[k+w+1]+=energy*f*g
    }
  }
  for(let k=w+1;k<pixels-w-1;k++){
    const value=flux[k]*.5+(flux[k+1]+flux[k-1]+flux[k+w]+flux[k-w])*.125
    data[2*k+1]=Math.round(Math.min(1,value*7.4)*255)
  }
  const map=new T.DataTexture(data,w,h,T.RGFormat)
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

// Only request a footprint when the vessel rests on a table or a floor.
function glassContact(shape,fill,options){
  const radius=forms[shape].profile[0][0],bottle=shape==='bottle'
  const m=new T.MeshBasicMaterial({transparent:true,depthWrite:false})
  const map=footprint(shape,fill)
  m.addEventListener('dispose',()=>map.dispose())
  m.customProgramCacheKey=()=> 'glass-contact-3'
  m.onBeforeCompile=shader=>{
    shader.uniforms.footColor={value:new T.Color(bottle?0x62d52c:0xffedce).multiplyScalar(options.power??1)}
    shader.uniforms.absorb={value:bottle?.77:shape==='wine'?.36:.49}
    shader.uniforms.focusMap={value:map}
    shader.vertexShader='varying vec2 footUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfootUV=uv;')
    shader.fragmentShader='varying vec2 footUV;uniform vec3 footColor;uniform float absorb;uniform sampler2D focusMap;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 p=(footUV-.5)*vec2(9.,4.)+vec2(1.9,0.);
      float r=length(p);
      float blur=.69+.27*max(0.,p.x);
      vec2 spread=textureLod(focusMap,footUV,blur).rg;
      float beam=texture(focusMap,footUV).g;
      float shade=absorb*spread.r+.52*(1.-smoothstep(.81,1.18,r));
      shade+=.24*exp(-132.*pow(abs(r-.98),2.));
      // The thin flange under a stem transmits most of the incident light.
      if(absorb<.4)shade*=.13+.87*smoothstep(.78,1.22,r);
      float bright=smoothstep(.23,.92,beam);
      float collar=exp(-87.*pow(abs(r-1.07),2.))*smoothstep(.11,.82,p.x);
      float focus=(bright*.14+.078*spread.g+.082*collar)*smoothstep(.56,1.04,r);
      float feather=textureLod(focusMap,footUV,2.45).g;
      focus=(focus+feather*.25*smoothstep(.26,1.1,r))*(1.-smoothstep(1.47,3.31,r));
      float waist=p.y+.17*p.x;
      float fan=exp(-3.7*pow(abs(p.x-1.24),2.)-13.*waist*waist);
      focus+=fan*(.27+.74*beam);
      float strength=clamp(shade+focus*.53,0.,.93);
      outgoingLight=vec3(.009,.004,.003)+footColor*focus*1.81/max(.05,strength);
      diffuseColor.a=strength;
      #include <opaque_fragment>`)
  }
  const geo=new T.PlaneGeometry(9*radius,4*radius)
  geo.translate(1.9*radius,0,0)
  const mesh=new T.Mesh(geo,m)
  mesh.rotation.x=-Math.PI/2
  mesh.rotation.z=options.angle??-2.33
  mesh.position.y=.0004
  mesh.renderOrder=-2
  mesh.raycast=()=>{}
  return mesh
}

// A cut pane has green side faces. Keep the broad faces clear and ordered.
// With a sill underneath, project the four edges onto it in one draw.
export function glassPane(width,height,{depth=.004,angle,reach=.104,lift=0,finish='windowglass'}={}){
  const root=new T.Group()
  const sheet=material(finish).clone()
  sheet.defines.CUT_PANE=1
  const geo=easedBox(width,height,depth,Math.min(.00088,depth*.23))
  // Only the sheet faces have a perimeter. The bevel carries the highlight.
  const {position,normal,uv}=geo.attributes
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    uv.setXY(i,.5+(normal.getX(i)?z/depth:x/width),.5+(normal.getY(i)?z/depth:y/height))
  }
  const plane=new T.Mesh(geo,sheet)
  plane.position.y=lift+height*.5
  root.add(plane)
  if(Number.isFinite(angle)){
    const dx=reach*Math.cos(angle),dz=-reach*Math.sin(angle)
    const g=new T.PlaneGeometry(width,Math.abs(dz))
    const p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const t=g.attributes.uv.getY(i)
      p.setXYZ(i,p.getX(i)+t*dx,.00031,t*dz)
    }
    const m=new T.MeshBasicMaterial({color:0x1c120b,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true})
    m.customProgramCacheKey=()=> 'pane-shadow'
    m.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec2 castUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\ncastUV=uv;')
      shader.fragmentShader='varying vec2 castUV;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 d=min(castUV,1.-castUV);
        float border=min(d.x,d.y);
        diffuseColor.a=(.061+.52*(1.-smoothstep(.017,.067+castUV.y*.081,border)))*smoothstep(.0,.039,border);
        #include <opaque_fragment>`)
    }
    const shadow=new T.Mesh(g,m)
    shadow.renderOrder=-2
    shadow.raycast=()=>{}
    root.add(shadow)
  }
  return root
}
