import * as T from './vendor/three.module.min.js'
import {lamp as pointLamp} from './lamps.js'
import {campfire} from './places.js'
import {Batch,rock,seed,tau} from './fieldstone.js'

const {sin,cos,PI}=Math
const oak=[.67,.64,.58],cut=[.85,.81,.75],coal=[.056,.053,.049]

// The long axis goes from the foot to the sawn end. Only the outer arc
// keeps its bark. Flat cuts have straight grain and a separate UV seam.
function log(b,foot,end,radius,seat,roll=0){
  const {rand:r}=b,axis=end.clone().sub(foot).normalize()
  const side=new T.Vector3(axis.z,0,-axis.x).normalize(),up=axis.clone().cross(side)
  const section=[],n=seat?24:11
  for(let i=0;i<n;i++){
    const a=seat?tau*i/n:roll+PI*(.14+.72*i/(n-1))
    const k=radius*(.96+.09*r())
    section.push([cos(a)*k,Math.min(sin(a)*k,seat?.84*radius:radius),r()-.5])
  }
  if(!seat)section.push([-.1*radius,-.53*radius,.1])
  const point=new T.Vector3(),N=section.length
  function sample(i,t){
    const [u,v,f]=section[i%N],q=1-.044*t+.043*sin(4*t+f)
    const flat=seat&&v>=.82*radius
    return point.copy(foot).lerp(end,t).addScaledVector(side,u*q).addScaledVector(up,flat?.818*radius:v*q)
      .addScaledVector(axis,(t===0||t===1)?radius*(.06*f+(seat?0:.10*sin(i*7))):0)
  }
  const start=seat?0:r()*.42
  const cutStart=section.findIndex(p=>p[1]>=.82*radius)
  let last,sawn
  for(const t of [0,.035,.22,.46,.64,.79,.94,1]){
    const row=[],plane=[],burn=seat?0:T.MathUtils.smoothstep(t+.16*(r()-.5),.045,.51)
    for(let i=0;i<=N;i++){
      const p=sample(i,t),[u,v,f]=section[i%N]
      const edge=seat&&v>=.82*radius,face=!seat&&i>=n-1
      const shade=seat?.72+.24*v/radius:.43-.422*burn
      if(edge)plane.push(b.point(p.x,p.y,p.z,cut,.72,2,.139+u*.165/radius,.39+t*.222))
      row.push(b.point(p.x,p.y,p.z,face?[1.32,1.22,1.08]:oak,shade*(1+f*.17),1,
        start+i/N*(seat?1:.53),t,seat?0:burn*(.45+.55*r())))
    }
    if(last){
      if(!seat)b.bridge(last,row)
      else{
        b.bridge(last.slice(0,cutStart+1),row.slice(0,cutStart+1));b.bridge(sawn,plane)
        b.bridge(last.slice(cutStart+plane.length-1),row.slice(cutStart+plane.length-1))
      }
    }
    last=row;sawn=plane
  }
  for(const t of [0,1]){
    const p=t?end:foot,C=t&&!seat?coal:cut
    const m=b.point(p.x,p.y,p.z,C,.81,2,.5,.5)
    const cap=[]
    for(let i=0;i<=N;i++){
      const v=sample(i,t),[x,y]=section[i%N]
      cap.push(b.point(v.x,v.y,v.z,C,.81,2,.5+.444*x/radius,.5+.444*y/radius))
      if(i)b.indices.push(m,cap[i-t],cap[i-1+t])
    }
  }
}

export function hearthGeometry(){
  const b=new Batch(1973),r=b.rand
  // The ash skirt disappears under the ground in ragged patches.
  let last
  for(const [rad,y,colour] of [[.692,-.049,[.31,.33,.37]],[.587,-.012,[.085,.106,.142]],[.555,.009,[.092,.103,.132]],[.51,.018,[.32,.38,.49]],[.37,.039,[.43,.48,.56]],[.24,.05,coal],[.001,.06,coal]]){
    const row=[]
    for(let j=0;j<=56;j++){
      const a=j*tau/56,q=rad*(1+.074*sin(a*5)+.032*sin(a*13))
      const x=q*cos(a),z=q*sin(a)
      row.push(b.point(x,y+r()*.012,z,colour,.61+r()*.49,3,.5+.4*x,.5+.4*z,rad<.4?.7:0))
    }
    if(last)b.bridge(last,row)
    last=row
  }
  const stones=[[.68,.77,.87],[.39,.42,.46],[.54,.63,.75],[.85,.83,.77]]
  for(let i=0;i<14;i++){
    const a=tau*(i+r()*.157)/14,d=.597+r()*.064,h=.054+r()*.086
    rock(b,d*cos(a),h*.42,d*sin(a),.138+.073*r(),h,.119+.056*r(),a+PI/2+r()*.35,stones[i%4],{soot:true})
  }
  for(let i=0;i<214;i++){
    const a=tau*r(),outer=i>=116,d=outer?.64+.46*r():.46*Math.sqrt(r()),q=(.012+r()**2*.05)*(outer?.54:1)
    const hot=!outer&&d<.399&&r()>.27
    rock(b,d*cos(a),outer?-.006:.052+.048*(1-d/.46),d*sin(a),q,q*.73,q*.76,a,
      outer?stones[i%4]:hot?coal:[.19,.22,.27],{chip:true,heat:hot?2.6:0})
  }
  for(let i=0;i<6;i++){
    const a=tau*i/6+.16*r(),l=.405+.059*r(),t=a+2.36
    log(b,new T.Vector3(cos(a)*l,.102+r()*.032,sin(a)*l),
      new T.Vector3(cos(t)*.123,.31+r()*.176,sin(t)*.123),.077+r()*.034,false,i*2.12)
  }
  for(const [a,l] of [[.35,1.5],[3.5,1.5],[4.9,1.6]]){
    const mid=new T.Vector3(2.05*sin(a),.178,2.05*cos(a)),v=new T.Vector3(cos(a),.012,-sin(a))
    log(b,mid.clone().addScaledVector(v,-l/2),mid.clone().addScaledVector(v,l/2),.222,true)
  }
  return b.finish()
}

export function flameLight(t,dark){
  const sway=sin(3.51*t)+.54*sin(6.31*t+.8)+.32*sin(9.16*t)
  return {x:.043*sway,y:.706+.045*sin(t*4.04),z:.044*cos(2.84*t+.7),
    power:(1.63+6.56*dark)*(1+.078*sway+.037*sin(t*2.05))}
}

export function createHearth(site,make,surface){
  const {mesh,keep,group}=make,pit=group(site,campfire.x,0,campfire.z)
  const solid=surface.batch('hearth',pit,surface.mat,hearthGeometry)
  solid.name='Fire ring, logs and embers'
  for(const [a,l] of [[.35,1.5],[3.5,1.5],[4.9,1.6]]){
    const shade=group(pit,2.05*sin(a),0,2.05*cos(a));shade.rotation.y=a
    make.contact(shade,0,0,l*1.53,.78)
  }
  const fire=pointLamp(0xffc381,0,13,1.7)
  pit.add(fire)
  const flames=flameSheets(keep)
  mesh(pit,flames.g,flames.mat,0,0,0,false).renderOrder=3
  return {pit,update(t,dark){
    const a=flameLight(t,dark)
    fire.position.set(a.x,a.y,a.z);fire.intensity=a.power
    flames.uniforms.clock.value=t;flames.uniforms.dusk.value=dark
  }}
}

// All the plumes, smoke and flying coals share one transparent draw.
// Tip the sheets back with elevation so the fire has a footprint from above.
function flameSheets(keep){
  const r=seed(882),positions=[],uv=[],plume=[],index=[]
  function sheet(x,y,z,w,h,id,kind){
    const i=positions.length/3
    for(let j=0;j<4;j++){
      positions.push(x,y,z);uv.push(j%2,Math.floor(j/2));plume.push(w,h,id,kind)
    }
    index.push(i,i+1,i+2,i+2,i+1,i+3)
  }
  sheet(0,.36,0,1.35,2.31,2,1)
  for(let i=0;i<10;i++){
    const a=i*2.4,q=i*.027
    sheet(q*cos(a),.077+.085*r(),q*sin(a),.304+.144*r(),1.01+.17*r()-q*2.1,i,0)
  }
  for(let i=0;i<29;i++)sheet(.29*(r()-.5),.21,.34*(r()-.5),.003+.005*r(),.009+.021*r(),i+.1,2)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('plume',new T.Float32BufferAttribute(plume,4))
  g.setIndex(index);g.boundingSphere=new T.Sphere(new T.Vector3(0,1.24,0),1.85)
  const random=Uint8Array.from({length:128*128*4},()=>r()*256)
  const noise=keep(new T.DataTexture(random,128,128))
  noise.magFilter=T.LinearFilter;noise.minFilter=T.LinearMipmapLinearFilter
  noise.wrapS=noise.wrapT=T.RepeatWrapping;noise.generateMipmaps=true;noise.needsUpdate=true
  const uniforms={noiseField:{value:noise},clock:{value:0},dusk:{value:0}}
  const mat=keep(new T.ShaderMaterial({name:'Hearth flame sheets',transparent:true,premultipliedAlpha:true,depthWrite:false,uniforms,
    // Reduce the post pass's occlusion mask where fire covers an opaque edge.
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
    vertexShader:`
      uniform float clock;
      attribute vec4 plume;
      varying vec4 q;
      varying float fade;
      void main(){
        vec3 p=position;
        float id=plume.z,t=clock;
        q=vec4(uv,id,plume.w);
        vec3 eye=cameraPosition-modelMatrix[3].xyz;
        vec3 right=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
        float tilt=clamp(normalize(eye).y,0.,1.);
        vec3 up=mix(vec3(0.,1.,0.),vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y)*.51+vec3(0.,.83,0.),tilt*tilt);
        fade=1.;
        if(plume.w>1.5){
          float age=fract(t*(.47+.32*fract(id*.36))+id*.382);
          fade=smoothstep(0.,.14,age)*(1.-smoothstep(.35,1.,age));
          p.x+=age*(.35+.35*sin(id*6.8)+.113*sin(6.*t+id));
          p.z+=age*(.27*cos(id*3.6)+.065*cos(t*5.+id));
          p.y+=age*(1.+.86*fract(id*.672));
        }else{
          p.y+=plume.y*uv.y*(.061*sin(3.1*t+id*3.)+.056*sin(5.75*t-id));
          p.x+=uv.y*(.083+.042*sin(t*3.11)+.039*sin(t*4.5+id)+plume.w*.35);
        }
        p+=right*(uv.x-.5)*plume.x+up*plume.y*uv.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader:`
      uniform sampler2D noiseField;
      uniform float clock,dusk;
      varying vec4 q;
      varying float fade;
      vec4 eddy(vec2 p){return texture2D(noiseField,(p+q.z*8.72)/128.)-.5;}
      void main(){
        float x=q.x*2.-1.,h=q.y,t=clock;
        if(q.w>1.5){
          float a=fade*max(0.,1.-dot(vec2(x,2.*h-1.),vec2(x,2.*h-1.)));
          gl_FragColor=vec4(vec3(9.,3.1,.36)*a,.48*a);
          return;
        }
        vec2 stream=vec2(x*2.27,h*5.32-t*(3.04+.41*sin(q.z)));
        vec4 a=eddy(stream+vec2(t*.44,0.));
        vec4 b=eddy(stream*2.27+a.xy*.74+vec2(-t*.62,-t*.45));
        vec4 c=eddy(stream*5.16+b.zw);
        float warp=.73*a.r+.39*b.r+.17*c.g;
        float axis=x-(.32+.37*h)*warp-.13*h*sin(7.*h-3.*t+q.z);
        float gate=smoothstep(0.,.093,h)*(1.-smoothstep(.81,1.,h))*(1.-smoothstep(.78,1.,abs(x)));
        if(q.w>.5){
          float fog=max(0.,.59-abs(axis)+.32*a.g+.27*b.b+.22*c.r);
          float smoke=gate*fog*(.18-.084*dusk);
          float haze=gate*smoothstep(.09,.46,c.g)*max(0.,.53-h)*.049;
          gl_FragColor=vec4(vec3(.42,.423,.41)*smoke*(1.-.64*dusk)+haze,smoke+haze);
          return;
        }
        float fuel=.59-.702*h+.47*a.b+.31*b.g+.195*c.r;
        float depth=fuel-abs(axis);
        float shell=smoothstep(-.14,.16,depth);
        float hot=smoothstep(.02,.48,depth+.28*b.b+.15*c.g);
        float alpha=gate*(.11*shell+.52*smoothstep(-.041,.072,depth));
        vec3 colour=mix(vec3(1.72,.43,.012),vec3(3.65,2.75,.245),hot);
        colour+=vec3(1.01,1.04,.313)*hot*hot;
        gl_FragColor=vec4(colour*alpha*(.48+.29*dusk),alpha*(.64+.33*dusk));
      }
    `}))
  return {g,mat,uniforms}
}
