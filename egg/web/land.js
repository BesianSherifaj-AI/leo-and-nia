// Walking and building use the same zero plane as the oak floor. Relief begins
// beyond the boundary. A single survey mask guides the paving, snow and seed.
import * as T from './vendor/three.module.min.js'
import {land,pond,pitch,boardSpots,lots,makers,campfire,landmarks} from './places.js'
import {material} from './materials.js'

const tau=Math.PI*2,{sin,cos}=Math,rings=[25,36.5,47.5],edge=land.edge
const walks=[
  [[0,8],[0,14.4]],[[0,11.6],[-3.4,13],[-5.4,13.6],[-8.6,14.8],[-12,16]],
  [[-3.6,13],[-8,10.2],[-11,6.5]],[[0,11.8],[5,12.4],[10,10.6],[12.6,9.2]],
  [[12.4,8.8],[14.4,2],[17,-6],[18.6,-9.4]],[[18.6,-9.4],[8,-16],[-2,-21],[-6,-23.6]],
  [[-12.6,17],[-14,19.6],[-15.2,20]],[[-6,-24],[-7,-24.4]],[[0,25.6],[0,60]]
]
function random(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}
function survey(c,w){
  // Red is gravel coverage, green is cleared ground, blue marks the survey paint.
  const k=w/128
  c.translate(w/2,w/2);c.scale(k,k);c.fillStyle='#000';c.fillRect(-64,-64,128,128)
  c.lineCap='round';c.lineJoin='round'
  function route(points){
    c.beginPath()
    points.forEach(([x,z],i)=>{
      if(!i)return c.moveTo(x,z)
      const p=points[i+1]
      if(!p)return c.lineTo(x,z)
      c.quadraticCurveTo(x,z,(x+p[0])/2,(z+p[1])/2)
    })
    c.stroke()
  }
  for(const [width,colour] of [[2.04,'#345900'],[1.72,'#86c300'],[1.43,'#ceff00'],[1.16,'#ffff00']]){
    c.lineWidth=width;c.strokeStyle=colour
    for(const r of rings){c.beginPath();c.arc(0,0,r,0,tau);c.stroke()}
    for(const path of walks)route(path)
    for(const l of lots){
      const r=Math.hypot(l.x,l.z),a=rings.findLast(q=>q<r)
      route([[l.x/r*a,l.z/r*a],[l.x/r*(r-4.4),l.z/r*(r-4.4)]])
    }
  }
  for(const l of lots){
    c.save();c.translate(l.x,l.z);c.rotate(-l.yaw)
    c.fillStyle='#56ff00';c.beginPath();c.roundRect(-4.3,-4.3,8.6,8.6,1.2);c.fill()
    c.strokeStyle='#56ff98';c.lineWidth=.13;c.setLineDash([.5,.42])
    c.beginPath();c.roundRect(-3.85,-3.85,7.7,7.7,.9);c.stroke();c.restore()
  }
  const h=makers.half
  c.fillStyle='#1eff00';c.beginPath();c.roundRect(makers.x-h-.6,makers.z-h-.6,2*h+1.2,2*h+1.2,1.2);c.fill()
  c.strokeStyle='#1eff82';c.lineWidth=.052
  for(let i=0;i<=h*2;i++){
    route([[makers.x-h+i,makers.z-h],[makers.x-h+i,makers.z+h]])
    route([[makers.x-h,makers.z-h+i],[makers.x+h,makers.z-h+i]])
  }
  function patch({x,z},r,colour){
    const g=c.createRadialGradient(x,z,r*.7,x,z,r)
    g.addColorStop(0,colour);g.addColorStop(1,colour+'00')
    c.fillStyle=g;c.beginPath();c.arc(x,z,r,0,tau);c.fill()
  }
  patch(campfire,3.35,'#d7ff00');patch(landmarks.quarry,4.4,'#baff00')
  patch(landmarks.hilltop,2.2,'#3dff00');patch(boardSpots[1],3.2,'#d1ff00')
  patch(pond,pond.r+1.36,'#acff00')
  c.fillStyle='#04ff00'
  c.fillRect(pitch.x-pitch.rx-1,pitch.z-pitch.rz-1,2*pitch.rx+2,2*pitch.rz+2)
  c.fillRect(-1.95,6.6,3.9,4.6)
  c.beginPath();c.arc(0,0,7.46,0,tau);c.fill()
}

const noise=`
uniform sampler2D grain, survey, sward;
uniform float windTime, wet, snowCover;
float fleck(vec2 p){return texture2D(grain,p).r;}
float drift(vec2 p){
  vec2 q=p*.006+vec2(.0014,.0003)*windTime;
  return smoothstep(.32,.7,fleck(q)+.29*fleck(q*2.03)-.15);
}
`
function turf(uniforms,keep){
  const mat=keep(new T.MeshStandardMaterial({roughness:.9,map:uniforms.survey.value}))
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    s.vertexShader='varying vec2 field;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfield=position.xz;')
    s.fragmentShader=noise+'varying vec2 field;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      vec2 p=field;
      float clump=fleck(p*.023), chaff=fleck(p*.128), flint=fleck(p*.52);
      float grit=flint*.56+chaff*.36+fleck(p*1.9)*.24;
      vec3 mask=texture2D(survey,.5+p*vec2(1.,-1.)/128.+(chaff-.5)*.001).rgb;
      float path=smoothstep(.02,.98,mask.r+(grit-.56)*.42);
      float dry=clamp(.46+(fleck(p*.0038)-.5)*1.4+(clump-.5)*.73+.11*chaff,0.,1.);
      vec3 grass=mix(vec3(.079,.105,.025),vec3(.385,.292,.103),dry);
      vec3 grassTips=texture2D(sward,p*.368).rgb;
      grass=mix(grass,grassTips*vec3(1.04,.99,.87),.69);
      grass*=.54+.54*clump+.32*chaff+.18*(flint-.5);
      vec3 gravel=mix(vec3(.26,.181,.109),vec3(.64,.544,.385),grit);
      diffuseColor.rgb=mix(grass,gravel,path);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.81,.88)*(.89+.18*chaff),snowCover*(1.-.26*path));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.7,.51),mask.b);
      diffuseColor.rgb*=.84+.21*drift(p);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
      vec3 sx=cross(dy,normal),sy=cross(normal,dx);
      float det=dot(dx,sx);
      float bump=.009*(grit+clump*.5+grassTips.g*(1.-path))*(1.-.85*wet);
      vec3 gradient=dFdx(bump)*sx+dFdy(bump)*sy;
      normal=normalize(max(abs(det),1.e-9)*normal-sign(det)*gradient);
    `)
  }
  return mat
}

// A square metre never moves with the viewer. Near and far patches share the
// same first tufts, so the short blades remain when finer blades come in.
export function meadowTile(){
  const pos=[],colors=[],normals=[],rng=random(8765),colour=new T.Color()
  function vertex(x,y,z,c,f){
    pos.push(x,y,z);colors.push(c.r*f,c.g*f,c.b*f);normals.push(0,1,0)
  }
  for(let i=0;i<1152;i++){
    const px=(rng()-.5)*6,pz=(rng()-.5)*6,stem=.064+.128*rng()
    const dry=rng()
    for(let j=0;j<10;j++){
      const a=tau*rng(),vx=cos(a),vz=sin(a),r=rng()*.11
      const x=px+r*vx,z=pz+r*vz,h=stem*(.44+.76*rng()),w=.006+rng()*.008,lean=r*.69
      colour.set(dry<.27?0x787637:dry<.51?0xb29c50:dry<.78?0xbba65e:0x7c883e)
      vertex(x-w*vz,0,z+w*vx,colour,.36)
      vertex(x+w*vz,0,z-w*vx,colour,.36)
      vertex(x+vx*lean,h,z+vz*lean,colour,1.42)
    }
  }
  // Small drifts of daisies, poppies and pollen-heavy dry seed spikes.
  for(let i=0;i<70;i++){
    const x=6*rng()-3,z=6*rng()-3,h=.14+.21*rng(),r=.014+rng()*.018
    colour.set(0x787535)
    vertex(x-.004,0,z,colour,.5);vertex(x+.004,0,z+.003,colour,.5);vertex(x,h,z,colour,1.1)
    colour.set(i%11===0?0xb43d22:i%4===0?0xe6af45:0xefe7c9)
    const center=new T.Color(0xe8b540)
    for(let j=0;j<7;j++){
      const a=tau*j/7
      vertex(x,h,z,center,1.05)
      for(const t of [a-.35,a+.35])vertex(x+r*cos(t),h+.009+r*.56*sin(t),z+r*sin(t),colour,1.24)
    }
  }
  const geo=new T.BufferGeometry()
  for(const [name,array] of [['position',pos],['normal',normals],['color',colors]])geo.setAttribute(name,new T.Float32BufferAttribute(array,3))
  return geo
}
function meadow(parent,uniforms,keep,quality){
  const tile=keep(meadowTile()),thin=keep(new T.BufferGeometry())
  for(const [name,attribute] of Object.entries(tile.attributes))thin.setAttribute(name,attribute)
  thin.setDrawRange(0,3*2180)
  const mat=keep(new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}))
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    s.vertexShader=noise+'varying float lightness;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 site=(instanceMatrix*vec4(transformed,1.)).xz;
      float clip=texture2D(survey,.5+site*vec2(1.,-1.)/128.).g;
      float wind=sin(windTime*1.55+dot(site,vec2(.93,1.28)))+.4*sin(windTime*3.1+site.x*4.3);
      float height=1.-smoothstep(.06,.82,clip);
      height*=1.-smoothstep(19.,29.,distance(site,cameraPosition.xz));
      float density=fleck(site*.031);
      transformed.x+=wind*position.y*.2;
      transformed.y=position.y*height*(.52+density)*(1.-.76*snowCover)-.022;
      lightness=(.65+density*.53)*(.91-.24*wet)+snowCover*.62;
    `)
    s.fragmentShader='varying float lightness;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      diffuseColor.rgb*=lightness;
    `).replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
  }
  const tiles=[tile,thin].map(g=>{
    const m=new T.InstancedMesh(g,mat,144)
    parent.add(m);m.frustumCulled=false;m.receiveShadow=true;m.count=0;return m
  })
  const vp=new T.Matrix4(),frustum=new T.Frustum(),sphere=new T.Sphere(new T.Vector3(),4.37),matrix=new T.Matrix4()
  const near=quality==='low'?0:quality==='medium'?10:16,far=quality==='low'?14:28
  function update(camera){
    if(!camera)return
    const eye=camera.position
    for(const t of tiles)t.count=0
    if(eye.y>18||camera.isOrthographicCamera)return
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const u=Math.round(eye.x/6),v=Math.round(eye.z/6)
    for(let i=u-5;i<=u+5;i++)for(let j=v-5;j<=v+5;j++){
      const x=i*6,z=j*6,r=x*x+z*z
      if(r<9||r>65*65)continue
      const dist=(eye.x-x)**2+(eye.z-z)**2
      if(dist>far*far)continue
      sphere.center.set(x,.14,z)
      if(!frustum.intersectsSphere(sphere))continue
      const t=tiles[dist<near*near?0:1]
      matrix.makeRotationY((i*3+j)*Math.PI/2).setPosition(x,0,z)
      t.setMatrixAt(t.count++,matrix)
    }
    for(const t of tiles)if(t.count)t.instanceMatrix.needsUpdate=true
  }
  return {update,dispose:()=>tiles.forEach(t=>t.dispose())}
}

export function altitude(a,r){
  if(r<=68)return -.018
  const ridges=Math.sin(a*4+r*.029)*.26+Math.cos(a*9-r*.079)*.14+sin(19*a+r*.38)*.088+cos(53*a-r*.46)*.042+sin(103*a+r)*.016
  const rise=Math.max(0,r-68)
  return -.018+rise*(.068+.027*sin(.147*r)+.015*sin(r*.278)+ridges*.106)
}
function foothills(){
  const n=344,m=40,geo=new T.PlaneGeometry(1,1,n,m),pos=geo.attributes.position
  for(let j=0;j<=m;j++){
    const r=63.6+87*j/m
    for(let i=0;i<=n;i++){
      const a=tau*i/n,h=altitude(a,r)
      pos.setXYZ(j*(n+1)+i,sin(a)*r,h,cos(a)*r)
    }
  }
  geo.computeVertexNormals()
  return geo
}

function drystone(parent,keep){
  const geo=keep(new T.DodecahedronGeometry(1,0)),p=geo.attributes.position
  const c=new T.Color(),dummy=new T.Object3D(),rng=random(6721)
  for(let i=0;i<p.count;i++)for(let j=0;j<3;j++){
    const v=p.getComponent(i,j)
    p.setComponent(i,j,Math.sign(v)*Math.pow(Math.abs(v),.35))
  }
  geo.computeVertexNormals()
  const wall=new T.InstancedMesh(geo,material('limestone',{color:0xe3cba5,scale:.67}),3010)
  let k=0
  for(let j=0;j<4;j++){
    const count=784-j*21
    for(let i=0;i<count;i++){
      const a=tau*(i+j*.37)/count,r=edge+.46+.075*rng()
      dummy.position.set(r*sin(a),.089+j*.18+.022*rng(),r*cos(a))
      dummy.scale.set(.277+.034*rng(),.101+.037*rng(),.248+.08*rng()-.021*j)
      dummy.rotation.set((rng()-.5)*.19,a+.16*rng(),(rng()-.5)*.12)
      dummy.updateMatrix();wall.setMatrixAt(k,dummy.matrix)
      wall.setColorAt(k++,c.setScalar(.53+.47*rng()))
    }
  }
  wall.count=k;wall.receiveShadow=true;wall.frustumCulled=false;parent.add(wall)
  return wall
}

function groundMap(name,keep){
  const map=keep(new T.TextureLoader().load(new URL('./models/'+name+'.webp',import.meta.url).href))
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.MirroredRepeatWrapping
  map.anisotropy=4
  return map
}
// Beyond the modeled foothills an original, keyed landscape forms the final
// skyline. A small parallax offset keeps it distant even from the outer lots.
function horizon(parent,{mesh,keep},map,sward){
  const mat=keep(new T.MeshBasicMaterial({map,fog:false,side:T.DoubleSide}))
  const air={value:new T.Color()},haze={value:.08}
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{air,haze,grassland:{value:sward}})
    // Project both meshes through the same cylinder. The join stays continuous
    // when a high camera sees the sloping ground behind the stone wall.
    s.vertexShader='varying vec3 hillside;\n'+s.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      hillside=(modelMatrix*vec4(transformed,1.)).xyz;
    `)
    s.fragmentShader='varying vec3 hillside;uniform vec3 air;uniform float haze;uniform sampler2D grassland;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      vec3 ray=hillside-cameraPosition;
      vec2 dir=normalize(ray.xz);
      vec2 delta=cameraPosition.xz*.17;
      float offset=dot(dir,delta);
      float reach=sqrt(199.*199.-dot(delta,delta)+offset*offset)-offset;
      vec2 hit=delta+reach*dir;
      float v=.5+(cameraPosition.y+ray.y*reach/max(.1,length(ray.xz))-17.)/65.;
      vec2 uv=vec2(atan(hit.x,hit.y)*.95492966,v);
      vec3 range=texture2D(map,uv).rgb;
      if(range.r>.61 && range.g>.7 && range.b>.76)discard;
      float nearHills=1.-smoothstep(65.,98.,length(hillside.xz));
      vec3 fields=texture2D(grassland,hillside.xz*.043).rgb;
      range=mix(range,fields*vec3(.76,.84,.59),nearHills*.61);
      diffuseColor.rgb=mix(diffuseColor.rgb*range,air,haze);
    `)
  }
  const hill=mesh(parent,foothills(),mat,0,-.02,0,false)
  hill.receiveShadow=false
  const ridge=mesh(parent,new T.CylinderGeometry(199,199,65,144,1,true),mat,0,17,0,false)
  ridge.receiveShadow=false
  return (eye,{dark,wet,snowy},fog)=>{
    if(eye)ridge.position.set(eye.x*.83,17,eye.z*.83)
    air.value.copy(fog)
    haze.value=.088+.54*wet+.45*snowy+.045*dark
    mat.color.setRGB(1.16,1.09,1.02).multiplyScalar(Math.pow(1-.8*dark,2))
  }
}

export function createLand({parent,make,quality}){
  const {keep,texture,mesh}=make
  const mask=texture(1536,1536,survey)
  mask.colorSpace=T.NoColorSpace;mask.anisotropy=1
  const rng=random(4329),bytes=new Uint8Array(128*128)
  for(let i=0;i<bytes.length;i++)bytes[i]=rng()*256
  const grain=keep(new T.DataTexture(bytes,128,128,T.RedFormat))
  grain.wrapS=grain.wrapT=T.RepeatWrapping
  grain.magFilter=T.LinearFilter;grain.minFilter=T.LinearMipmapLinearFilter
  grain.generateMipmaps=true;grain.needsUpdate=true
  const sward=groundMap('sward',keep)
  const uniforms={sward:{value:sward},grain:{value:grain},survey:{value:mask},windTime:{value:0},wet:{value:0},snowCover:{value:0}}
  const vista=groundMap('hill-country',keep)
  const background=horizon(parent,make,vista,sward),birds=swifts(parent,make)
  const ground=mesh(parent,new T.CircleGeometry(64,160).rotateX(-Math.PI/2),turf(uniforms,keep),0,-.018,0,false)
  const grass=meadow(parent,uniforms,keep,quality),wall=drystone(parent,keep)
  function update(camera,time,state,fog){
    background(camera?.position,state,fog);birds(time,state)
    uniforms.windTime.value=time;uniforms.wet.value=state.wet;uniforms.snowCover.value=state.snowy
    grass.update(camera)
  }
  return {ground,wall,maps:[mask,grain,sward],update,dispose(){grass.dispose();wall.dispose()}}
}


// Small, distant swifts. The leading edge banks with the turn and the wingtips
// fold back on the upstroke. The entire flock is a single draw.
function swifts(parent,make){
  const p=[],flock=7
  for(let i=0;i<flock;i++)for(const d of [-1,1])
    p.push(0,0,-.111,d*.142,.046,-.023,0,0,.06,0,0,.06,d*.142,.046,-.023,d*.336,.011,.072)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  const clock={value:0},wing=make.keep(new T.MeshBasicMaterial({color:0x413b33,side:T.DoubleSide}))
  wing.onBeforeCompile=s=>{
    s.uniforms.flight=clock
    s.vertexShader='uniform float flight;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float i=floor(float(gl_VertexID)/12.);
      float phase=flight*(.128+.003*i)+.05*sin(i*8.);
      float flap=sin(flight*15.+i*3.)*smoothstep(-.83,.16,sin(flight*1.8+i));
      float tip=abs(position.x);
      transformed.y+=tip*(flap*.36+position.x*.45);
      transformed.z+=tip*tip*max(0.,flap);
      transformed.xz=mat2(sin(phase),cos(phase),-cos(phase),sin(phase))*transformed.xz;
      transformed+=vec3(43.*sin(phase)+4.*sin(i*5.),12.+1.45*cos(phase*4.+i),38.*cos(phase)+i*.97);
    `)
  }
  const m=make.mesh(parent,geo,wing,0,0,0,false)
  m.frustumCulled=false;m.receiveShadow=false
  return (t,state)=>{clock.value=t;m.visible=state.dark<.67&&state.wet<.38&&state.snowy<.17}
}
