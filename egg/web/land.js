import {countryside} from './country.js'
import {oldLots,belt} from './valley.js'
// Walking and building use the same zero plane as the oak floor. Relief begins
// beyond the boundary. A single survey mask guides the paving, snow and seed.
import {clearRoads} from './vehicleroadview.js'
import * as T from './vendor/three.module.min.js'
import {land,pond,tarn,surveySpan,pitch,boardSpots,lots,makers,campfire,landmarks} from './places.js'
import {material} from './materials.js'
import {pondOpening,pondShelfLimit} from './pondview.js'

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
function survey(c,w,site){
  // Red is gravel coverage, green is cleared ground, blue is short grass.
  const k=w/surveySpan
  c.translate(w/2,w/2);c.scale(k,k);c.fillStyle='#000';c.fillRect(-surveySpan/2,-surveySpan/2,surveySpan,surveySpan)
  c.lineCap='round';c.lineJoin='round'
  function route(points){
    c.beginPath()
    points.forEach(([x,z],i)=>{
      if(!i)return c.moveTo(x,z)
      const p=points[i+1]
      if(!p){
        if(points.length===2&&Math.hypot(x-points[0][0],z-points[0][1])>4){
          const [u,v]=points[0]
          return c.bezierCurveTo(u*.67+x*.33+.75,v*.67+z*.33-.22,u*.3+x*.7-.81,v*.3+z*.7+.28,x,z)
        }
        return c.lineTo(x,z)
      }
      c.quadraticCurveTo(x,z,(x+p[0])/2,(z+p[1])/2)
    })
    c.stroke()
  }
  for(const [width,colour] of [[2.11,'#103000'],[1.57,'#4a8900'],[1.16,'#9bdd00'],[.71,'#dbff00']]){
    c.lineWidth=width;c.strokeStyle=colour
    for(const r of rings){
      c.beginPath()
      for(let i=0;i<=220;i++){
        const a=tau*i/220,d=r+.24*sin(a*11+r)+.09*sin(a*33+r)
        c.lineTo(d*sin(a),d*cos(a))
      }
      c.closePath();c.stroke()
    }
    for(const path of walks)route(path)
    for(const l of lots.slice(0,oldLots)){
      const r=Math.hypot(l.x,l.z),a=rings.findLast(q=>q<r)
      route([[l.x/r*a,l.z/r*a],[l.x/r*(r-4.4),l.z/r*(r-4.4)]])
    }
  }
  for(const l of lots.slice(0,oldLots)){
    c.save();c.translate(l.x,l.z);c.rotate(-l.yaw)
    c.fillStyle='#04ffce';c.beginPath();c.roundRect(-4.3,-4.3,8.6,8.6,1.2);c.fill();c.restore()
  }
  const h=makers.half
  c.fillStyle='#04ffed';c.beginPath();c.roundRect(makers.x-h-.44,makers.z-h-.44,2*h+.88,2*h+.88,.64);c.fill()
  function patch({x,z},r,colour){
    const g=c.createRadialGradient(x,z,r*.7,x,z,r)
    g.addColorStop(0,colour);g.addColorStop(1,colour+'00')
    c.fillStyle=g;c.beginPath();c.arc(x,z,r,0,tau);c.fill()
  }
  patch(campfire,3.35,'#d7ff00');patch(landmarks.quarry,4.4,'#baff00')
  patch(landmarks.hilltop,2.2,'#3dff00');patch(boardSpots[1],3.2,'#d1ff00')
  if(site)patch(site,9.5,'#04ffce')
  patch(tarn,tarn.r+1.36,'#71ff00')
  patch(pond,pond.r+.83,'#71ff00')
  c.fillStyle='#04ff00'
  c.fillRect(pitch.x-pitch.rx-1,pitch.z-pitch.rz-1,2*pitch.rx+2,2*pitch.rz+2)
  c.fillRect(-1.95,6.6,3.9,4.6)
  c.beginPath();c.arc(0,0,7.46,0,tau);c.fill()
}

const noise=`
uniform sampler2D grain, survey, sward, pitchLawn;
uniform float windTime, wet, snowCover;
float fleck(vec2 p){return texture2D(grain,p).r;}
vec2 mapPath(vec2 p){
  vec2 warp=vec2(fleck(p*.009),fleck(p*.009+vec2(.711,.537)))-.5;
  return .5+(p+warp*.59)*vec2(1.,-1.)/${surveySpan}.;
}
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
      vec3 mask=texture2D(survey,mapPath(p)+(chaff-.5)*.0012).rgb;
      float path=smoothstep(.10,.95,mask.r+(grit-.59)*.62)*(.73+.24*clump);
      float dry=clamp(.24+(fleck(p*.0038)-.5)*.73+(clump-.5)*.47+.08*chaff,0.,1.);
      vec3 grass=mix(vec3(.065,.133,.035),vec3(.306,.251,.073),dry);
      vec3 grassTips=texture2D(sward,p*.368).rgb;
      grass=mix(grass,grassTips*vec3(.54,.91,.57),.57);
      // Dry ridges and cooler hollows flow across the old survey line.
      float reach=smoothstep(47.,76.,length(p));
      vec2 bed=p+vec2(2.3*sin(p.y*.21)+3.4*cos(p.x*.14),sin(p.x*.13)*3.6);
      float hay=smoothstep(.39,.64,fleck(bed*.00054)+.14*(chaff-.5));
      float sunburn=smoothstep(.44,.63,fleck(bed*.00032+vec2(.16,.6)));
      vec3 summer=mix(grass*vec3(.68,1.05,.89),grass*vec3(1.28,1.14,.81),hay);
      summer=mix(summer,vec3(.365,.253,.091)*(.57+.9*grassTips.g),sunburn*.36);
      grass=mix(grass,summer,reach);
      grass*=.63+.48*clump+.31*chaff+.18*(flint-.5);
      vec3 gravel=mix(vec3(.095,.061,.026),vec3(.47,.358,.217),grit);
      vec3 lawn=grassTips*vec3(.48,.76,.45)+vec3(.028,.052,.016);
      diffuseColor.rgb=mix(mix(grass,gravel,path),lawn*(.91+.14*clump),mask.b);
      vec2 fieldPos=p-vec2(${pitch.x}.0,${pitch.z}.0);
      vec2 outer=abs(fieldPos)-vec2(${pitch.rx},${pitch.rz}.0);
      float fringe=max(outer.x,outer.y);
      if(fringe<1.)diffuseColor.rgb=mix(texture2D(pitchLawn,.5+fieldPos/vec2(17.,-12.)).rgb,
        diffuseColor.rgb,smoothstep(.16,1.,fringe+.25*(grit-.55)));
      float fire=distance(p,vec2(${campfire.x},${campfire.z}))+.28*(grit-.52);
      diffuseColor.rgb=mix(vec3(.043,.039,.035)*(.44+grit),diffuseColor.rgb,smoothstep(.57,1.09,fire));
      vec2 quarry=p-vec2(${landmarks.quarry.x}.0,${landmarks.quarry.z}.0);
      if(dot(quarry,quarry)<15.){
        float bed=length((quarry-vec2(0.,.03))*vec2(.74,1.))+.58*(grit-.53);
        diffuseColor.rgb=mix(gravel*vec3(1.23,1.28,1.39),diffuseColor.rgb,smoothstep(.87,2.58,bed));
        float sand=distance(quarry,vec2(-1.9,1.4))+.49*(grit-.54);
        float oxide=distance(quarry,vec2(1.9,1.7))+.45*(grit-.54);
        diffuseColor.rgb=mix(vec3(.64,.48,.28)*(.49+grit),diffuseColor.rgb,smoothstep(.47,1.13,sand));
        diffuseColor.rgb=mix(vec3(.183,.034,.018)*(.49+grit),diffuseColor.rgb,smoothstep(.44,1.04,oxide));
      }
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.81,.88)*(.89+.18*chaff),snowCover*(1.-.26*path-.30*(1.-smoothstep(.16,1.,fringe))));
      diffuseColor.rgb*=.84+.21*drift(p);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
      vec3 sx=cross(dy,normal),sy=cross(normal,dx);
      float det=dot(dx,sx);
      float bump=.005*(grit+clump*.5+grassTips.g*(1.-path))*(1.-.85*wet);
      vec3 gradient=dFdx(bump)*sx+dFdy(bump)*sy;
      normal=normalize(max(abs(det),1.e-9)*normal-sign(det)*gradient);
    `)
  }
  return mat
}

// A square metre never moves with the viewer. Near and far patches share the
// same first tufts, so the short blades remain when finer blades come in.
export function meadowTile(){
  // Size these once. Pushing three large JS arrays here delayed the first frame.
  const size=(11520+14*8)*9
  const pos=new Float32Array(size),colors=new Float32Array(size),normals=new Float32Array(size)
  const rng=random(8765),colour=new T.Color()
  let offset=0
  function vertex(x,y,z,c,f){
    pos[offset]=x;pos[offset+1]=y;pos[offset+2]=z
    colors[offset]=c.r*f;colors[offset+1]=c.g*f;colors[offset+2]=c.b*f
    normals[offset+1]=1;offset+=3
  }
  for(let i=0;i<1152;i++){
    const px=(rng()-.5)*6,pz=(rng()-.5)*6,stem=.057+.063*rng()
    const dry=rng()
    for(let j=0;j<10;j++){
      const a=tau*rng(),vx=cos(a),vz=sin(a),r=Math.sqrt(rng())*.178
      const x=px+r*vx,z=pz+r*vz,h=.03+(stem-.03)*rng(),w=.0038+rng()*.004,lean=r*.29
      colour.set(dry<.31?0x597234:dry<.73?0x7b8b42:dry<.87?0xb7a45b:0x899448)
      vertex(x-w*vz,0,z+w*vx,colour,.68)
      vertex(x+w*vz,0,z-w*vx,colour,.68)
      vertex(x+vx*lean,h,z+vz*lean,colour,1.36)
    }
  }
  // Small drifts of daisies, poppies and pollen-heavy dry seed spikes.
  for(let i=0;i<14;i++){
    const x=6*rng()-3,z=6*rng()-3,h=.091+.083*rng(),r=.009+rng()*.012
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
  for(const [name,array] of [['position',pos],['normal',normals],['color',colors]])geo.setAttribute(name,new T.BufferAttribute(array,3))
  return geo
}
export function meadow(parent,uniforms,keep,quality){
  const tile=keep(meadowTile()),thin=keep(new T.BufferGeometry())
  for(const [name,attribute] of Object.entries(tile.attributes))thin.setAttribute(name,attribute)
  thin.setDrawRange(0,3*2180)
  const mat=keep(new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}))
  const pondCutout={value:new T.Vector3(pond.x,pond.z,pondShelfLimit+.02)}
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms,{pondCutout})
    s.vertexShader=noise+'varying float lightness; varying vec2 meadowSite;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 site=(instanceMatrix*vec4(transformed,1.)).xz;
      float clip=texture2D(survey,mapPath(site)).g;
      float wind=sin(windTime*1.55+dot(site,vec2(.93,1.28)))+.4*sin(windTime*3.1+site.x*4.3);
      float height=1.-smoothstep(.025,.87,clip);
      height*=1.-smoothstep(19.,29.,distance(site,cameraPosition.xz));
      float density=fleck(site*.031);
      transformed.x+=wind*position.y*.2;
      transformed.y=position.y*height*(.72+.28*density)*(1.-.76*snowCover)-.019;
      meadowSite=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xz;
      lightness=(.8+density*.52)*(.91-.24*wet)+snowCover*.62;
    `)
    s.fragmentShader='varying float lightness; varying vec2 meadowSite; uniform vec3 pondCutout;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if(distance(meadowSite,pondCutout.xy)<pondCutout.z)discard;
      diffuseColor.rgb*=lightness;
      totalEmissiveRadiance+=diffuseColor.rgb*.019;
    `).replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
  }
  const tiles=[tile,thin].map(g=>{
    const m=new T.InstancedMesh(g,mat,144)
    m.userData.shotDetail=true
    parent.add(m);m.frustumCulled=false;m.receiveShadow=true;m.count=0;return m
  })
  const vp=new T.Matrix4(),frustum=new T.Frustum(),sphere=new T.Sphere(new T.Vector3(),4.37),matrix=new T.Matrix4()
  const near=quality==='low'?0:quality==='medium'?10:16,far=quality==='low'?14:28
  const previous=new T.Matrix4()
  function update(camera){
    if(!camera)return
    const eye=camera.position
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    if(vp.equals(previous))return
    previous.copy(vp)
    for(const t of tiles)t.count=0
    if(eye.y>18||camera.isOrthographicCamera)return
    frustum.setFromProjectionMatrix(vp)
    const u=Math.round(eye.x/6),v=Math.round(eye.z/6)
    for(let i=u-5;i<=u+5;i++)for(let j=v-5;j<=v+5;j++){
      const x=i*6,z=j*6,r=x*x+z*z
      if(r<9||r>(edge+3)**2)continue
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
  if(r<=edge+6)return -.018
  const ridges=Math.sin(a*4+r*.029)*.26+Math.cos(a*9-r*.079)*.14+sin(19*a+r*.38)*.088+cos(53*a-r*.46)*.042+sin(103*a+r)*.016
  const rise=Math.max(0,r-edge-6)
  const flank=.076+.021*sin(3*a+.024*r)+.030*sin(.104*r+a*4)+.014*cos(r*.219-a*6)+ridges*.105
  return -.018+rise*flank+Math.min(1,rise*.08)*(.52+.41*cos(9*a+r*.05))
}
export function foothills(){
  const n=240,m=44,geo=new T.PlaneGeometry(1,1,n,m),pos=geo.attributes.position
  for(let j=0;j<=m;j++){
    const r=edge+1.6+(273-edge)*(.47*j/m+.53*(j/m)**2)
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
  const wall=new T.InstancedMesh(geo,material('limestone',{color:0xd5bb97,scale:.67}),4800)
  let k=0
  for(let j=0;j<4;j++){
    const count=800-j*15
    for(let i=0;i<count;i++){
      const a=tau*(i+j*.37)/count,r=edge+.46+.075*rng()
      if(j>0&&sin(9*a)+cos(17*a)+.41*sin(51*a)<-.74+j*.26)continue
      dummy.position.set(r*sin(a),.089+j*.18+.022*rng(),r*cos(a))
      dummy.scale.set(.567+.084*rng(),.101+.037*rng(),.248+.08*rng()-.021*j)
      dummy.rotation.set((rng()-.5)*.19,a+.16*rng(),(rng()-.5)*.12)
      dummy.updateMatrix();wall.setMatrixAt(k,dummy.matrix)
      wall.setColorAt(k++,c.setScalar(.53+.47*rng()))
    }
  }
  const perimeter=k,stones=[]
  // Broken runs of fieldstone, set back from the wheel tracks.
  for(const [start,end,side] of [[-.57,-.43,1],[.065,.24,-1],[.84,1.02,1],[1.54,1.71,-1],
    [2.7,2.92,-1],[-2.83,-2.63,1],[-1.48,-1.34,1],[-.96,-.75,-1]]){
    for(let j=0;j<3;j++)for(let a=start+.0017*j;a<end;a+=.0041){
      const r=belt(a)+side*(4.32+.12*sin(a*35))
      const tilt=Math.atan2(belt(a+.001)-belt(a-.001),.002*r)
      if(j>0&&(a-start<.008||end-a<.008||rng()<.04))continue
      dummy.position.set(r*sin(a),.07+j*.165+.027*rng(),r*cos(a))
      dummy.scale.set(.215+.051*rng(),.089+.042*rng(),.179+.071*rng())
      dummy.rotation.set((rng()-.5)*.17,a-tilt+.1*rng(),(rng()-.5)*.19)
      dummy.updateMatrix()
      const tone=.35+.55*rng()
      stones.push({x:dummy.position.x,z:dummy.position.z,matrix:dummy.matrix.clone(),
        color:new T.Color(tone*(.91+.18*rng()),tone,tone*(.84+.28*rng()))})
    }
  }
  wall.clearPlots=occupied=>{
    k=perimeter
    for(const stone of stones){
      if(occupied(stone.x,stone.z))continue
      wall.setMatrixAt(k,stone.matrix);wall.setColorAt(k++,stone.color)
    }
    wall.count=k;wall.instanceMatrix.needsUpdate=wall.instanceColor.needsUpdate=true
  }
  wall.count=k;wall.receiveShadow=true;wall.frustumCulled=false;parent.add(wall)
  return wall
}

function groundMap(name,keep){
  const map=keep(new T.TextureLoader().load(new URL(name+'.webp',import.meta.url).href))
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.MirroredRepeatWrapping
  map.anisotropy=4
  return map
}
// Beyond the modeled foothills an original, keyed landscape forms the final
// skyline. A small parallax offset keeps it distant even from the outer lots.
function horizon(parent,{mesh,keep},map,sward,sun){
  const mat=keep(new T.MeshBasicMaterial({map,fog:false,side:T.DoubleSide}))
  const blue=new T.Color(.365,.489,.58),air={value:new T.Color()},haze={value:.08},sunward={value:new T.Vector3(0,1,0)}
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{air,haze,sunward,grassland:{value:sward}})
    // Project both meshes through the same cylinder. The join stays continuous
    // when a high camera sees the sloping ground behind the stone wall.
    s.vertexShader='varying vec3 hillside;\n'+s.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      hillside=(modelMatrix*vec4(transformed,1.)).xyz;
    `)
    s.fragmentShader='varying vec3 hillside;uniform vec3 air,sunward;uniform float haze;uniform sampler2D grassland;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      vec3 ray=hillside-cameraPosition;
      vec2 dir=normalize(ray.xz);
      vec2 delta=cameraPosition.xz*.17;
      float offset=dot(dir,delta);
      float reach=sqrt(284.*284.-dot(delta,delta)+offset*offset)-offset;
      vec2 hit=delta+reach*dir;
      float v=.5+(cameraPosition.y+ray.y*reach/max(.1,length(ray.xz))-24.)/93.;
      vec2 uv=vec2(atan(hit.x,hit.y)*.95492966,clamp(v,.01,.99));
      vec3 range=texture2D(map,uv).rgb;
      if(range.r>.61 && range.g>.7 && range.b>.76)discard;
      float r=length(hillside.xz);
      float transition=smoothstep(${edge+2}.,${edge+60}.,r);
      // Steep views land below the panorama. Shade the actual fields there,
      // with curved orchard rows instead of stretching the last line of pixels.
      vec2 pasture=hillside.xz;
      pasture+=vec2(8.*sin(pasture.y*.048)+6.*cos(pasture.x*.12),11.*sin(pasture.x*.039)+13.*cos(pasture.y*.061));
      float contour=pasture.x+.32*pasture.y+3.*sin(pasture.y*.078)+.44*hillside.y;
      float stripe=sin(contour*2.92);
      float plots=sin(pasture.x*.031+pasture.y*.014)+.41*cos(pasture.y*.083)+.39*sin(pasture.y*.06-pasture.x*.087);
      float cover=smoothstep(-.61,.59,plots);
      vec3 field=texture2D(grassland,hillside.xz*.119).rgb;
      float rows=stripe*(1.-smoothstep(.6,2.3,fwidth(contour)));
      vec3 normalHill=normalize(cross(dFdx(hillside),dFdy(hillside)));
      float slope=dot(normalHill*sign(normalHill.y),sunward);
      vec3 terrace=field*vec3(.57,.93,.51)*(.83+.23*slope+.07*rows);
      vec3 crop=mix(vec3(.115,.151,.056),vec3(.237,.188,.074),cover);
      crop*=.63+field.g*1.67+.22*slope+.12*rows;
      terrace=mix(terrace,crop,smoothstep(${edge+4}.,${edge+93}.,r));
      float beyond=smoothstep(.012,.197,v);
      vec3 edge=mix(terrace,range,(.12+.88*transition)*beyond);
      float distanceMist=mix(.07,.145,smoothstep(35.,205.,length(ray)));
      diffuseColor.rgb=mix(diffuseColor.rgb*edge,air,clamp(distanceMist+haze,0.,.92));
    `)
  }
  const hill=mesh(parent,foothills(),mat,0,-.02,0,false)
  hill.receiveShadow=false
  const ridge=mesh(parent,new T.CylinderGeometry(284,284,93,144,1,true),mat,0,24,0,false)
  ridge.receiveShadow=false
  return (eye,{dark,wet,snowy},fog)=>{
    if(eye)ridge.position.set(eye.x*.83,24,eye.z*.83)
    air.value.copy(fog).lerp(blue,.27*(1-dark))
    if(sun)sunward.value.copy(sun.position).sub(sun.target.position).normalize()
    haze.value=.50*wet+.48*snowy+.026*dark
    mat.color.setRGB(1.16,1.09,1.02).multiplyScalar(Math.pow(1-.8*dark,2))
  }
}

export function groundGeometry(){
  const turf=new T.Shape()
  turf.absarc(0,0,edge+2,0,tau)
  turf.holes.push(pondOpening())
  return new T.ShapeGeometry(turf,120).rotateX(-Math.PI/2)
}

export function createLand({parent,make,quality,sun}){
  const {keep,texture,mesh}=make
  const mask=texture(2560,2560,(c,w)=>survey(c,w))
  mask.colorSpace=T.NoColorSpace;mask.anisotropy=1
  const rng=random(4329),bytes=new Uint8Array(128*128)
  for(let i=0;i<bytes.length;i++)bytes[i]=rng()*256
  const grain=keep(new T.DataTexture(bytes,128,128,T.RedFormat))
  grain.wrapS=grain.wrapT=T.RepeatWrapping
  grain.magFilter=T.LinearFilter;grain.minFilter=T.LinearMipmapLinearFilter
  grain.generateMipmaps=true;grain.needsUpdate=true
  const sward=groundMap('./models/sward',keep)
  const uniforms={sward:{value:sward},grain:{value:grain},survey:{value:mask},windTime:{value:0},wet:{value:0},snowCover:{value:0}}
  uniforms.pitchLawn={value:groundMap('./textures/park-turf',keep)}
  const vista=groundMap('./models/hill-country',keep)
  const background=horizon(parent,make,vista,sward,sun),birds=swifts(parent,make)
  const ground=mesh(parent,groundGeometry(),turf(uniforms,keep),0,-.018,0,false)
  const crops=countryside(parent,keep)
  const grass=meadow(parent,uniforms,keep,quality),wall=drystone(parent,keep)
  function update(camera,time,state,fog,s){
    if(s){
      crops(s,wall)
      const a=s.arenaSite,key=a?a.x+','+a.z:''
      if(mask.userData.site!==key){mask.userData.site=key;mask.userData.roads=-1}
      clearRoads(mask,s,(c,w)=>survey(c,w,a))
    }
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
