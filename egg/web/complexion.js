// The worker measures physical causes once. All viewers then see the same cooling,
// drying and tear progress, including a viewer joining after the effort stopped.
const unit=x=>Number.isFinite(x)?Math.min(1,Math.max(0,x)):0
const choice=x=>Number.isFinite(x)&&x>=0?unit(x):null
const curve=x=>{x=unit(x);return x*x*(3-2*x)}
const follow=(x,y,dt,tau)=>Math.abs(x-y)<.0001?y:y+(x-y)*Math.exp(-dt/tau)
const keys=['blush','pale','sweat','watery','tears'], response=[.38,.36,.55,.18,.29]

export function stepComplexion(s,p,dt){
  if(!(dt>0&&Number.isFinite(dt))||p.away)return
  const f=p.face,m=p.motor,warm=Number.isFinite(p.sense?.warm)?p.sense.warm:21.5
  const arms=unit(m?.left?.effort)**2+unit(m?.right?.effort)**2
  const work=p.asleep?0:unit(.8*unit(m?.drive)**2+.42*arms)
  const hot=curve((warm-26)/11),cold=curve((14-warm)/19)
  if(!f?.skin&&!hot&&!cold&&work<.01&&!keys.some(k=>choice(f?.[k])!=null))return
  const face=p.face??={}, a=face.skin??={load:0,blush:0,pale:0,sweat:0,watery:0,tears:0,flow:0}
  // Residual heat builds over many strides. Rain feeds a separate wetness sensor.
  const target=unit(hot+work*(1-.5*cold))
  a.load=follow(unit(a.load),target,dt,target>a.load?11:22)
  const automatic=[.72*curve((a.load-.055)/.82),.62*cold*(1-a.load),curve((a.load-.23)/.68),0,0]
  let held=0
  for(let i=0;i<keys.length;i++){
    const key=keys[i], override=choice(face[key]), to=override??automatic[i], x=unit(a[key])
    // Remember releases until the chosen fade reaches the body's current level.
    const fading=override!=null||((a.held||0)&(1<<i))&&Math.abs(x-to)>.001
    if(fading)held|=1<<i
    const tau=fading?(face.skinEase>0?face.skinEase/3:response[i])
      :i===2?(x<to?3:12):i===1?4:1.5
    a[key]=follow(x,to,dt,tau)
  }
  a.held=held
  a.flow=a.tears>.001?(a.flow||0)+dt*a.tears:0
  if(!held&&!a.load&&!cold&&!keys.some(k=>a[k]>0))delete face.skin
}

// Preserve the iris rim, the loader's corneal refraction and its world-space glints.
// The atlas pupil ends near .05 and the limbus starts just beyond .105.
function eye(shader,state,who){
  const sample=/texture2D\(\s*map\s*,\s*refracted\s*\+\s*\.5\s*\)/
  if(!sample.test(shader.fragmentShader))return
  const edge=shader.fragmentShader.includes('uniform vec2 closure;')?'.118':'.106'
  shader.uniforms.eyeFilm={value:state}
  shader.uniforms.globeRadius={value:who==='nia'?16.33*1.16:15.55*1.012}
  shader.uniforms.pupilScale=shader.uniforms.irisScale||{value:1}
  shader.fragmentShader=`uniform vec4 eyeFilm;
    uniform float globeRadius, pupilScale;
    vec2 pupilUv(vec2 p){
      float r = length(p*vec2(2.,1.));
      float diameter = 1.85+3.45*eyeFilm.x;
      // Invert the small-angle compression in the refracted atlas.
      float edge = asin(.5*diameter/globeRadius)*.31831*pupilScale*1.17;
      float source = r<edge ? .048*r/edge : .048+(r-edge)*(${edge}-.048)/(${edge}-edge);
      return .5 + p*(r>=${edge} ? 1. : source/max(.00001,r));
    }
  `+shader.fragmentShader.replace(sample,'texture2D(map,pupilUv(refracted))')
    .replace('#include <opaque_fragment>',`
      float water = max(eyeFilm.y,eyeFilm.z);
      outgoingLight += irradiance*water*(.002+.013*sky+.26*spill+.18*bounce)*lid;
      #include <opaque_fragment>`)
}

// Distances on the undeformed face are in mm, measured down from the eye line.
// Moving this coordinate with the vertices keeps the wet rim on the lower lid.
const surface=`
  float filmLight = 0., glossWet = 0.;
  {
  float x = abs(vCheek.x), y = vCheek.y;
  float front = smoothstep(-45.,-7.,vCheek.z);
  if(skinTone.x+skinTone.y>0.){
    float cheek = patchSkin(vec2(x-41.,y-23.+.22*(x-41.)),vec2(28.,20.));
    float nose = patchSkin(vec2(x,y-34.),vec2(16.,11.));
    float ear = smoothstep(63.,78.,x)*(1.-smoothstep(30.,56.,abs(y-7.)));
    float flush = skinTone.x*min(1.,front*(.095+.91*cheek+.38*nose)+.41*ear);
    vec3 base = diffuseColor.rgb;
    float value = dot(base,vec3(.24,.65,.11));
    vec3 pale = mix(base,vec3(value),.29)*vec3(1.13,1.19,1.19);
    float fade = (1.-smoothstep(53.,91.,y))*smoothstep(-99.,-19.,vCheek.z);
    diffuseColor.rgb = mix(base,pale,skinTone.y*fade)*mix(vec3(1.),vec3(1.15,.71,.77),flush);
  }
  if(skinTone.z>0.){
    float width = max(.09,.55*fwidth(vCheek.y));
    float brow = patchSkin(vec2(x,y+38.),vec2(56.,21.));
    float temple = patchSkin(vec2(x-56.,y+8.),vec2(14.,38.));
    float nose = patchSkin(vec2(x,y-18.),vec2(14.,27.));
    float damp = front*skinTone.z*min(1.,brow+.72*temple+.81*nose);
    glossWet = .83*damp;
    if(damp>.06){
      // A stable, jittered field of individual beads, strongest near the hairline.
      vec2 grid = mat2(.96,-.28,.28,.96)*vCheek.xy/5.2;
      vec3 h = fract(floor(grid).xyx*vec3(.1031,.1030,.0973));
      h += dot(h,h.yzx+33.33);
      vec3 seed = fract((h.xxy+h.yzz)*h.zyx);
      float bead = smoothstep(seed.z,seed.z+.38,damp);
      vec2 delta = (fract(grid)-.17-.66*seed.xy)*vec2(5.2,4.1);
      float r = (.16+.59*seed.x)*bead;
      float drop = bead*(1.-smoothstep(r-width,r+width,length(delta)));
      float sparkle = 1.-smoothstep(0.,.38+width,length(delta+vec2(.17,.21)));
      filmLight += drop*(.012+.083*sparkle)*min(1.,.43/width);
      glossWet = max(glossWet,.78*drop);
      diffuseColor.rgb *= 1.-.14*drop;
    }
  }
  if(skinTone.w+eyeFilm.y+eyeFilm.z>0.){
    float side = step(0.,vCheek.x);
    float water = mix(eyeFilm.z,eyeFilm.y,side);
    float dx = x-eyeCentre.x;
    float lid = 4.33+.55*(eyeCentre.x-29.)-.015*dx*dx-.05*dx;
    float line = abs(y-lid);
    float width = max(.12,.5*fwidth(y));
    float rim = water*front*(1.-smoothstep(9.,14.,abs(dx)));
    float pool = rim*(1.-smoothstep(.12,.72+width,line));
    filmLight += pool*(.055+.14*(1.-smoothstep(0.,.25+width,line)));
    glossWet = max(glossWet,pool);
    // Capillary overflow pools at the lower lid, then advances down each cheek.
    if(skinTone.w>0.){
      float progress = max(0.,eyeFilm.w*mix(.42,.56,side)-mix(.19,.04,side));
      float run = fract(progress);
      float lead = 4.+78.*run*(.43+.57*run);
      float h = max(0.,y-4.);
      float path = mix(-6.,-3.2,side)+.12*h+2.2*sin(h*.09)-.0017*h*h+.43*sin(h*.35+side);
      float d = dx-path;
      float tip = length(vec2(d,(y-lead)*.73));
      float trail = 1.-smoothstep(.2,.77+.19*sin(h*.8)+width,abs(d));
      float head = 1.-smoothstep(.25,1.11+width,tip);
      float wet = front*skinTone.w*smoothstep(2.8,5.,y)*(1.-smoothstep(57.,79.,y));
      float reach = progress>=1. ? 1. : 1.-smoothstep(lead-1.,lead+.5,y);
      float track = wet*max(.68*trail*reach,head);
      float glint = 1.-smoothstep(.04,.53+width,length(vec2(d+.33,y-lead+.48)));
      float edge = 1.-smoothstep(.04,.36+width,abs(d+.39));
      float sheen = .67+.33*sin(h*.44+side);
      filmLight += track*(.015+.069*edge*sheen+.32*glint)*min(1.,.75/width);
      glossWet = max(glossWet,track);
      diffuseColor.rgb *= 1.-.19*track;
    }
  }
  roughnessFactor = mix(roughnessFactor,.15,glossWet);
  }
  #include <metalnessmap_fragment>`

function head(shader,tone,state,centre){
  shader.uniforms.skinTone={value:tone}
  shader.uniforms.eyeFilm={value:state}
  shader.uniforms.eyeCentre={value:centre}
  const shared='varying vec3 vCheek; uniform vec3 eyeCentre;\n'
  shader.vertexShader=shared+shader.vertexShader.replace('#include <begin_vertex>',`
    vCheek = (position-vec3(0.,eyeCentre.yz))*vec3(1000.,-1000.,1000.);
    #include <begin_vertex>`)
  shader.fragmentShader=shared+`uniform vec4 skinTone; uniform vec4 eyeFilm;
    float patchSkin(vec2 p,vec2 spread){
      vec2 v = p/spread;
      return exp2(-1.45*dot(v,v));
    }
  `+shader.fragmentShader.replace('#include <metalnessmap_fragment>',surface)
    .replace('#include <opaque_fragment>',`
      outgoingLight += irradiance*(filmLight+.013*glossWet);
      #include <opaque_fragment>`)
}

// A replacement face controller can reuse the same loaded body and programs.
const bindings=new WeakMap()
export function createComplexion(body){
  if(bindings.has(body))return bindings.get(body)
  const tone=new Float32Array(4),state=new Float32Array(4)
  const socket=body.rest?.eye_l?.at
  const centre=[Math.abs(socket?.x||.029)*1000,socket?.y||1.6,Math.abs(socket?.z||.12)]
  const seen=new Set()
  for(const mesh of body.meshes||[]){
    const mat=mesh.material, role=mat?.name?.toLowerCase().replace(/\.\d+$/,'')
    if(!mat?.isMeshPhysicalMaterial||seen.has(mat)||!['head','eye','eyel','eyer'].includes(role))continue
    seen.add(mat)
    const compile=mat.onBeforeCompile, cache=mat.customProgramCacheKey()
    mat.customProgramCacheKey=()=>cache+'-complexion1-'+role
    mat.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer)
      if(role==='head')head(shader,tone,state,centre)
      else eye(shader,state,body.who)
    }
    mat.needsUpdate=true
  }
  let hemi,pupil,lastChoice,flow=0
  const skin={update(p,info,v={}){
    const f=p.face||{},a=f.skin||f
    const dt=info.alive?unit(info.dt):0
    // Sample the same fill the viewer actually renders, including the lab,
    // weather, the room's lamps and their transitions. Use sky time without a scene.
    const scene=body.root?.parent
    if(scene&&hemi?.parent!==scene)hemi=scene.children.find(o=>o.isHemisphereLight)
    const h=info.s?.sky?.light??info.s?.sky?.hour??12
    const bright=hemi?unit((hemi.intensity-.45)/.88):curve(Math.min(h-5,21-h)/4)
    // Excitation is supplied by the resident. It never initiates a pose.
    const drive=Math.max(unit(f.pulse),unit(f.laugh),unit(v.eyeWideLeft),unit(v.eyeWideRight))
    const manual=choice(f.pupil),target=manual??unit(.86-.53*bright+.14*drive)
    if(pupil==null||(!info.alive&&manual!==lastChoice))pupil=target
    else if(dt&&!p.asleep){
      const tau=manual!=null&&f.skinEase>0?f.skinEase/3:target<pupil ? .22 : .74
      pupil=follow(pupil,target,dt,tau)
    }
    lastChoice=manual
    tone[0]=unit(a.blush);tone[1]=unit(a.pale);tone[2]=unit(a.sweat);tone[3]=unit(a.tears)
    const water=p.asleep?0:Math.max(unit(a.watery),tone[3])
    state[0]=pupil
    state[1]=water*(1-unit(v.eyeBlinkLeft));state[2]=water*(1-unit(v.eyeBlinkRight))
    // Direct poses (e.g. a still in the lab) have no worker clock.
    flow=tone[3]?(a.flow??(flow?flow+dt*tone[3]:1.1)):0
    state[3]=flow
  }}
  bindings.set(body,skin)
  return skin
}
