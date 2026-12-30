import * as T from './vendor/three.module.min.js'
import {pond,tarn,trees,treeMask} from './places.js'
import {Batch,rock,seed,tau} from './fieldstone.js'

const {sin,cos}=Math
const segments=152
const angleStep=tau/segments
export const shore=a=>pond.r+.131*sin(3*a)+.109*sin(7*a-.3)+.06*sin(13*a+.3)+.047*cos(23*a)+.027*sin(47*a)
export const pondShelfLimit=pond.r-.15,pondFloorRadius=pond.r-.64
const shelf=a=>Math.min(shore(a)-.08,pondShelfLimit)
const lip=Array.from({length:segments},(_,i)=>{
  const a=i*angleStep,d=shelf(a)-.02
  return new T.Vector2(d*cos(a),d*sin(a))
})

export function pondOpening(){
  // Overlap the shallow bank ring so the terrain and basin meet all around the pond.
  return new T.Path(lip.map(p=>new T.Vector2(pond.x+p.x,-pond.z-p.y)))
}

function reeds(b,x,z,h,cattail,ground){
  const {rand:r}=b
  const leaf=[[.132,.211,.038],[.198,.289,.077],[.237,.264,.051],[.157,.193,.023],[.295,.239,.07]]
  for(let i=0;i<13;i++){
    const a=r()*tau,u=cos(a),v=sin(a),width=.009+.013*r()
    const bend=.15+.51*r(),l=h*(.43+.53*r()),c=leaf[i%5]
    let last
    const roots=[-1,1].map(side=>ground?ground(x+.048*u+side*width*.73*v,z+.048*v-side*width*.73*u)+.006:0)
    for(let j=0;j<=5;j++){
      const f=j/5,d=.048+f*f*bend*l,y=l*f*(1-.78*bend*f*f)
      const blade=width*(1-f**3)*(.73+.46*f),row=[]
      for(const [k,side] of [-1,1].entries()){
        row.push(b.point(x+d*u+side*blade*v,y-.016+roots[k]*(1-f),z+d*v-side*blade*u,
          c,(.42+.8*f)*(1+side*.14),0,0,0,-.01-.93*y*y))
      }
      if(last)b.bridge(last,row)
      last=row
    }
  }
  if(!cattail)return
  const lean=r()*.17-.078
  let last
  for(const [y,w,c] of [[-.02,.012,[.047,.073,.012]],[h-.22,.007,[.26,.32,.07]],[h-.21,.021,[.087,.033,.009]],
    [h-.185,.025,[.134,.054,.016]],[h-.018,.022,[.123,.049,.013]],[h,.004,[.173,.096,.037]],[h+.067,.001,[.302,.214,.116]]]){
    const row=[]
    for(let j=0;j<=7;j++){
      const a=j*tau/7
      const X=x+cos(a)*w+lean*y*y,Z=z+sin(a)*w+.042*y
      row.push(b.point(X,ground&&y===-.02?ground(X,Z)-.01:y,Z,c,1,0,0,0,-.01-.72*y*y))
    }
    if(last)b.bridge(last,row)
    last=row
  }
}

function lily(b,x,z,w,flower){
  const r=b.rand,turn=tau*r(),s=.56+.68*r()
  const pigment=[.088,.154,.032],rim=[.164,.209,.046]
  const vein=[.182,.243,.056]
  const middle=b.point(x,.021,z,pigment,s*.48,0,0,0,-1.2)
  let prev
  for(let j=0;j<=36;j++){
    const a=turn+(tau-.247)*j/36,u=cos(a),v=sin(a)
    const y=.023+.003*sin(4*a)+.003*cos(a)
    const row=[middle]
    for(const f of [.49,.94,1]){
      row.push(b.point(x+u*w*f*(.96+.054*sin(a*5)),y+f*.002,z+v*w*f*.9,f===1?rim:j%4?pigment:vein,s*(j%4?.97:.73),0,0,0,-1.2))
    }
    if(prev)b.bridge(prev,row)
    prev=row
  }
  if(!flower)return
  x+=cos(turn)*w*.91;z+=sin(turn)*w*.82
  const tip=r()<.48?[1.16,1.03,.935]:[1.08,.438,.512]
  for(let j=0;j<23;j++){
    const a=j*2.4,u=cos(a),v=sin(a),l=.091-.003*j,h=.033+.0023*j
    let last
    for(const f of [0,.47,.8,1]){
      const row=[],d=l*f,w=.021*sin(f*Math.PI)
      for(const side of [-1,0,1]){
        row.push(b.point(x+d*u+w*side*v,.035+f*f*h+.007*Math.abs(side),z+d*v-w*side*u,
          f<.3?[.89,.42,.042]:tip,.66+.39*f,0,0,0,-1.2))
      }
      if(last)b.bridge(last,row)
      last=row
    }
  }
}

// Sample the actual strip triangles in the angular sector under a prop.
function basinGround(b,rows,center){
  const pos=b.pos
  function height(i,j,k,x,z){
    i*=3;j*=3;k*=3
    const ux=pos[j]-pos[i],uz=pos[j+2]-pos[i+2],vx=pos[k]-pos[i],vz=pos[k+2]-pos[i+2]
    const dx=x-pos[i],dz=z-pos[i+2],area=ux*vz-uz*vx
    const u=(dx*vz-dz*vx)/area,v=(ux*dz-uz*dx)/area
    if(u>=-1e-8&&v>=-1e-8&&u+v<=1+1e-8)return pos[i+1]+u*(pos[j+1]-pos[i+1])+v*(pos[k+1]-pos[i+1])
  }
  return (x,z)=>{
    const i=Math.floor(((Math.atan2(z,x)+tau)%tau)/angleStep),a=lip[i],c=lip[(i+1)%segments]
    const turf=(c.x-a.x)*(z-a.y)-(c.y-a.y)*(x-a.x)<0?-.018:-Infinity
    for(let row=1;row<rows.length;row++){
      const outer=rows[row-1],inner=rows[row]
      const y=height(outer[i],inner[i],outer[i+1],x,z)??height(outer[i+1],inner[i],inner[i+1],x,z)
      if(y!==undefined)return Math.max(y,turf)
    }
    const last=rows.at(-1)
    return Math.max(height(last[i],center,last[i+1],x,z)??-.018,turf)
  }
}

function buildBank(flat,plain=false){
  const b=new Batch(7438),r=b.rand
  const rows=[]
  for(const [gap,y,colour] of [[.48,-.057,[.19,.159,.072]],[.28,-.016,[.18,.143,.076]],
    [.19,.034,[.146,.106,.053]],[.06,.028,[.082,.054,.026]],[-.08,-.002,[.069,.047,.019]],
    [-.38,flat?-.008:-.54,[.213,.166,.078]],[-.89,flat?-.008:-.57,[.124,.133,.054]],[-1.51,flat?-.011:-.59,[.082,.091,.041]]]){
    const row=[]
    for(let i=0;i<=segments;i++){
      const a=i%segments*tau/segments,d=flat?shore(a)+gap:gap===-.38?pondFloorRadius:gap===-.08?shelf(a):shore(a)+gap
      row.push(b.point(d*cos(a),y+(gap>0?.026:.003)*sin(a*29)+.005*cos(a*61),d*sin(a),
        colour,plain?1:.65+.61*r(),3,0,0,-2))
    }
    if(rows.length)b.bridge(rows.at(-1),row)
    rows.push(row)
  }
  let center
  if(!flat){
    const last=rows.at(-1)
    center=b.point(0,-.61,0,[.082,.091,.041],1,3,0,0,-2)
    for(let i=0;i<segments;i++)b.indices.push(last[i],center,last[i+1])
  }
  if(plain)return b.finish()
  const ground=flat?null:basinGround(b,rows,center)
  function shoreRock(x,y,z,w,h,d,a,colour,options){
    const start=b.pos.length
    rock(b,x,ground?ground(x,z)+h*.65:y,z,w,h,d,a,colour,options)
    if(ground){
      for(let i=start;i<start+(options?.chip?5:9)*3;i+=3){
        b.pos[i+1]=Math.min(b.pos[i+1],ground(b.pos[i],b.pos[i+2])-.006)
      }
    }
  }
  // Discontinuous skerries separated by bare mud and sedge.
  for(const center of [.17,.91,1.52,2.44,3.32,3.67,4.81,5.57]){
    for(let i=0;i<7;i++){
      const a=center+(r()-.5)*.47,d=shore(a)+r()*.6-.36,q=(.105+r()*.241)*(1-i*.081)
      shoreRock(d*cos(a),.022,d*sin(a),q,q*(.32+.41*r()),q*.73,a+1.06,
        i%2?[.59,.65,.71]:[.82,.88,.93])
    }
  }
  for(let j=0;j<384;j++){
    const a=tau*r(),d=shore(a)+r()*.78-.39,q=.013+.066*r()**3
    shoreRock(d*cos(a),.002,d*sin(a),q*1.24,q*.64,q,a,[.55,.59,.59],{chip:true})
  }
  for(const [center,count] of [[.53,6],[1.91,4],[2.92,8],[3.93,11],[4.42,10],[5.29,7],[6,3]]){
    for(let j=0;j<count;j++){
      const a=center+(r()-.5)*.52,d=shore(a)+r()*.49-.36
      reeds(b,d*cos(a),d*sin(a),.6+.45*r(),j%3!==0,ground)
    }
  }
  for(let i=0;i<116;i++){
    const a=tau*r(),d=shore(a)+r()*.239+.09
    reeds(b,d*cos(a),d*sin(a),.123+.25*r(),false,ground)
  }
  for(const [a,d,n] of [[.42,2.87,9],[1.91,2.53,10],[3.46,2.97,9],[4.66,1.81,6],[5.11,2.95,7]]){
    for(let j=0;j<n;j++){
      const q=.249*Math.sqrt(j),t=j*2.4+a
      lily(b,d*cos(a)+q*cos(t),d*sin(a)+q*sin(t),.113+r()*.113,j%6===0)
    }
  }
  return b.finish()
}
export const pondBank=()=>buildBank(false)
export const tarnBank=()=>buildBank(true)

// One small angular silhouette of the real grove instead of a second camera.
// A felled tree must also disappear from the water.
export function silhouettes(ctx,w,h,felled,origin=pond){
  const r=seed(213)
  ctx.clearRect(0,0,w,h)
  trees.forEach(({x,z,k,h:height},id)=>{
    if(felled?.has(id))return
    const dx=x-origin.x,dz=z-origin.z,d=Math.hypot(dx,dz)
    if(d>39)return
    const t=(k*7.31)%1,slim=t>.73,H=height*(t<.42?1.29:slim?2.52:1.66)
    const X=w*(.5+Math.atan2(dz,dx)/tau),Y=h*H/Math.sqrt(H*H+d*d)
    const R=w*Math.atan(H*(slim?.12:.41)/d)/tau
    ctx.fillStyle='#39462c'
    for(const u of [X,...(X<R?[X+w]:X>w-R?[X-w]:[])]){
      ctx.fillRect(u-.046*R,h-Y*.61,Math.max(1,.092*R),Y*.61)
      for(let i=0;i<28;i++){
        const a=i*2.4,f=Math.sqrt(r()),l=.12+.23*r()
        ctx.fillStyle=i%3?'#445032':'#626739'
        ctx.beginPath()
        ctx.ellipse(u+.78*R*f*cos(a),h-Y*(.664+.273*f*sin(a)),l*R,l*.47*Y,0,0,tau);ctx.fill()
      }
    }
  })
}

export function waterGeometry(){
  const p=[],uv=[],idx=[]
  for(const gap of [.22,-.074,-.42,-1.04,-1.91,-3,-4.62]){
    for(let i=0;i<=segments;i++){
      const a=i*tau/segments,d=Math.max(0,shore(a)+gap),k=p.length/3
      p.push(d*cos(a),.012,d*sin(a));uv.push(Math.max(0,-gap),0)
      if(k>segments&&i)idx.push(k-segments-2,k-1,k-segments-1,k-segments-1,k-1,k)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(idx);g.computeVertexNormals()
  return g
}

export function createPond(site,make,finish){
  const {mesh,keep,texture,group}=make
  const rim=group(site,pond.x,0,pond.z)
  finish.batch('pond',rim,finish.mat,pondBank,keep(buildBank(false,true)))
  const grove=texture(768,144,(...a)=>silhouettes(...a))
  grove.wrapS=T.RepeatWrapping
  const r=seed(883),data=Uint8Array.from({length:128*128*4},()=>r()*256)
  const waves=keep(new T.DataTexture(data,128,128))
  waves.wrapS=waves.wrapT=T.RepeatWrapping
  waves.magFilter=T.LinearFilter;waves.minFilter=T.LinearMipmapLinearFilter
  waves.generateMipmaps=true;waves.needsUpdate=true
  const mat=keep(new T.MeshPhongMaterial({name:'Pond ripples',shininess:385,specular:0x333333,transparent:true,depthWrite:true,map:grove}))
  const force={value:1}
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{waveTime:finish.time,waves:{value:waves},force})
    s.vertexShader='varying vec4 lake;\n'+s.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>\n lake=vec4(position.xz,uv.x,step(distance(modelMatrix[3].xz,vec2(${pond.x.toFixed(3)},${pond.z.toFixed(3)})),.1));`)
    s.fragmentShader='varying vec4 lake; uniform sampler2D waves; uniform float waveTime,force;\n'+s.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 p=lake.xy;
        float deep=smoothstep(.03,1.51,lake.z);
        diffuseColor.rgb=mix(vec3(.066,.125,.053),vec3(.014,.047,.028),deep);
        diffuseColor.a=mix(.116,mix(.974,.66,lake.w),smoothstep(.01,1.22,lake.z));
      `)
      .replace('#include <normal_fragment_maps>',`
        vec2 advection=vec2(-.022,.008)*waveTime;
        vec2 a=texture2D(waves,mat2(.037,.021,-.016,.059)*p+advection).rg-.5;
        vec2 b=texture2D(waves,mat2(.068,-.034,.051,.132)*p+advection.yx).ba-.5;
        vec2 wave=(a*.063+b*.046)*force;
        vec3 up=normalize(vec3(wave.x,1.,wave.y));
        normal=mat3(viewMatrix)*up;
      `)
      .replace('#include <opaque_fragment>',`
        vec3 eye=normalize(vViewPosition*mat3(viewMatrix));
        vec3 ray=reflect(-eye,up);
        float angle=.5+atan(ray.z,ray.x)*.15915494;
        vec4 trees=texture2D(map,vec2(angle,clamp(ray.y,.01,.99)));
        float f=pow(1.-max(dot(eye,up),.0),3.);
        vec3 sky=fogColor*mix(vec3(.74,.86,.98),vec3(.34,.54,.83),max(ray.y,.0));
        vec3 sceneLight=mix(sky,trees.rgb*fogColor*1.34,trees.a);
        outgoingLight=mix(outgoingLight,sceneLight,.068+.651*f)+.13*reflectedLight.directSpecular;
        diffuseColor.a=max(diffuseColor.a,.68*f);
        #include <opaque_fragment>
      `)
  }
  const water=mesh(rim,waterGeometry(),mat,0,0,0,false)
  let last=''
  return {rim,water,update(s){
    const snow=s.sky.weather==='snow'
    force.value=snow?.21:s.sky.weather==='rain'?1.65:1;mat.shininess=snow?22:385
    const key=treeMask(s).join()
    if(key!==last){
      last=key
      silhouettes(grove.image.getContext('2d'),grove.image.width,grove.image.height,new Set(treeMask(s)));grove.needsUpdate=true
    }
  }}
}

export function createTarn(site,{group},finish,water){
  // Share ripples with the pond; keep the original flat bank over the uncut ground.
  const inlet=group(site,tarn.x,0,tarn.z)
  inlet.rotation.y=1.87
  inlet.scale.set(tarn.r/pond.r,.92,tarn.r/pond.r)
  inlet.add(new T.Mesh(water.geometry,water.material))
  const bank=finish.batch('tarn',inlet,finish.mat,tarnBank)
  bank.castShadow=false;bank.receiveShadow=true
  return inlet
}
