// Linear HDR until the last pass, including the resident's offscreen JPEG.
import * as T from './vendor/three.module.min.js'

const vertexShader=`varying vec2 uv0;
void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}`
const depth=`
varying vec2 uv0;
uniform sampler2D zMap;
uniform vec2 px,fine,clip,projection;
uniform bool ortho,snap;
float distanceAt(vec2 uv){
  float z=textureLod(zMap,uv,0.).x;
  return ortho?mix(clip.x,clip.y,z):clip.x*clip.y/(clip.y-z*(clip.y-clip.x));
}
vec3 surface(vec2 uv){
  if(snap)uv=(floor(uv/fine)+.5)*fine;
  float z=distanceAt(uv);
  return vec3((uv*2.-1.)*projection*(ortho?1.:z),-z);
}`

// Integrate the visible arc in each view-aligned slice. The shorter depth
// derivative avoids inventing normals between the silhouette and the wall.
const horizon=depth+`
uniform int slices;
vec3 slope(vec3 p,vec2 uv,vec2 stepUV){
  vec3 a=p-surface(uv-stepUV),b=surface(uv+stepUV)-p;
  return abs(a.z)<abs(b.z)?a:b;
}
float arc(float h,float a){
  return .25*(cos(a)+2.*h*sin(a)-cos(2.*h-a));
}
void main(){
  vec2 uv=(floor(uv0/px)+.5)*px;
  vec3 p=surface(uv);
  float z=-p.z;
  if(z>min(clip.y*.99,80.)){gl_FragColor=vec4(1.,z,0.,1.);return;}
  vec3 n=normalize(cross(slope(p,uv,vec2(px.x,0.)),slope(p,uv,vec2(0.,px.y))));
  vec3 v=ortho?vec3(0.,0.,1.):normalize(-p);
  float radius=clamp(z*.083,.03,.44);
  float span=clamp(radius/(2.*px.y*projection.y*(ortho?1.:z)),4.,92.);
  // A fixed interleaved pattern has no temporal noise or history trails.
  float j=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float sum=0.;
  for(int i=0;i<4;i++){
    if(i>=slices)break;
    float phi=(float(i)+j)*3.14159265/float(slices);
    vec2 axis=vec2(cos(phi),sin(phi));
    vec3 b=normalize(cross(vec3(axis,0.),v)),t=cross(v,b);
    vec3 q=n-b*dot(n,b);
    float a=atan(dot(q,t),max(1e-5,dot(q,v)));
    vec2 h=vec2(-1.);
    for(int k=0;k<4;k++){
      float f=(float(k)+.65+.35*j)*.25;
      vec2 d=round(axis*(1.25+span*f*f))*px;
      for(int side=0;side<2;side++){
        vec2 s=uv+(side==0?-d:d);
        vec3 l=surface(s)-p;
        float r2=dot(l,l);
        float c=dot(l,v)*inversesqrt(max(r2,1e-8));
        float fade=smoothstep(.08,1.,r2/(radius*radius));
        h[side]=max(h[side],mix(c-.035,-1.,fade));
      }
    }
    vec2 angle=acos(clamp(h,-1.,1.));
    sum+=length(q)*(arc(max(-angle.x,a-1.570796),a)+arc(min(angle.y,a+1.570796),a));
  }
  gl_FragColor=vec4(clamp(sum/float(slices),.12,1.),z,0.,1.);
}`

// Downsample actual emitters. A white wall, face or drawing alone has no
// energy in this pass. Filter at quarter resolution to keep the blur cheap.
const sources=`
varying vec2 uv0;
uniform vec2 px;
uniform sampler2D hdr;
uniform bool spread;
void main(){
  if(spread){
    vec3 sum=texture2D(hdr,uv0).rgb;
    for(int j=0;j<12;j++){
      float f=float(j),ang=2.399963*f;
      vec2 offset=vec2(cos(ang),sin(ang))*px*(3.+f*1.65);
      sum+=texture2D(hdr,uv0+offset).rgb;
    }
    gl_FragColor=vec4(sum/13.,1.);
    return;
  }
  vec3 light=vec3(0.);
  for(int j=0;j<4;j++){
    vec2 off=vec2((j%2==0)?-1.:1.,j<2?-1.:1.);
    vec4 c=texture2D(hdr,uv0+px*off);
    light+=min(c.rgb,vec3(8.))*max(0.,1.-c.a)*smoothstep(.45,1.35,max(c.r,max(c.g,c.b)));
  }
  gl_FragColor=vec4(light*.25,1.);
}`
// Half a step of fixed noise before the 8-bit canvas rounds. Slow gradients (sky, fog, a lit wall)
// otherwise show their single brightness steps as bands. It never moves from picture to picture.
const ditherNoise=`
float ditherStep(vec2 p){return (fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))))-.5)/255.;}`
const output=depth+ditherNoise+`
uniform sampler2D hdr,contact,halo;
uniform bool glow,cutout,dither;
uniform float soften;
uniform float focusDistance;
uniform float focusStrength;
uniform bool focusManual;
uniform float exposure;
uniform int curve;
uniform bool useAO;
#include <tonemapping_pars_fragment>
float visibility(float z){
  vec2 at=uv0/(2.*px)-.5,base=floor(at),f=fract(at);
  vec2 acc=vec2(0.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 i=vec2(float(x),float(y));
    vec2 p=texture2D(contact,(base+i+.5)*2.*px).rg;
    vec2 delta=i-f;
    float dz=(p.y-z)/max(.009,z*.018);
    float w=exp2(-1.05*dot(delta,delta)-dz*dz);
    acc+=vec2(p.x,1.)*w;
  }
  return (acc.x+.002)/(acc.y+.002);
}
// A straight midsection keeps wood and skin hue stable. Ease the brightest
// channel into a shoulder before gradually losing chroma at paper white.
vec3 printFilm(vec3 c){
  c=max(c,vec3(0.));
  float peak=max(max(c.r,c.g),c.b);
  float d=max(0.,peak-.38);
  float white=.38+.61*d/(.61+d);
  if(peak>.38)c=mix(c*(white/peak),vec3(white),d/(d+3.5));
  return c*(.86+.16*smoothstep(0.,.26,c))+.00165;
}
vec3 lens(vec3 sharp,float z){
  if(focusDistance<=0.)return sharp;
  // A bounded circle of confusion in sensor space. Reject foreground
  // samples while blurring behind a face so its outline stays clean.
  float power=focusStrength*(focusManual?1.:1.-smoothstep(2.2,4.8,focusDistance));
  float coc=max(0.,abs(focusDistance-z)-.16)/z*.0054*power;
  float radius=min(8.,coc/px.y);
  if(radius<.55)return sharp;
  vec4 sum=vec4(sharp,1.);
  for(int i=0;i<12;i++){
    float a=2.399963*float(i);
    vec2 p=uv0+px*vec2(cos(a),sin(a))*radius*sqrt((float(i)+.5)/12.);
    float w=smoothstep(.65,.92,distanceAt(p)/z);
    sum+=vec4(textureLod(hdr,p,0.).rgb,1.)*w;
  }
  return mix(sharp,sum.rgb/sum.w,smoothstep(.55,1.6,radius));
}
// Resolve subpixel contrast within this frame. No history can cross an
// occlusion or leave behind a lip, moving fingertip or strand of hair.
vec3 resolveEdge(vec3 centre){
  if(soften<=0.)return centre;
  vec3 x=textureLod(hdr,uv0+vec2(fine.x,0.),0.).rgb+textureLod(hdr,uv0-vec2(fine.x,0.),0.).rgb;
  vec3 y=textureLod(hdr,uv0+vec2(0.,fine.y),0.).rgb+textureLod(hdr,uv0-vec2(0.,fine.y),0.).rgb;
  vec3 luma=vec3(.22,.7,.08);
  vec2 lap=abs(vec2(dot(x-2.*centre,luma),dot(y-2.*centre,luma)));
  float contrast=max(lap.x,lap.y)/(.07+dot(centre,luma));
  vec3 stripe=mix(y,x,smoothstep(-.04,.04,lap.x-lap.y))*.5;
  return mix(centre,stripe,soften*smoothstep(.14,1.2,contrast));
}
void main(){
  float z=distanceAt(uv0);
  vec3 c=lens(resolveEdge(texture2D(hdr,uv0).rgb),z);
  float coverage=cutout?texture2D(hdr,uv0).a:1.;
  if(cutout)c/=max(.0001,coverage);
  // Hair leaves an alpha of 0 behind, see hair.js.
  if(useAO)c*=mix(1.,visibility(z),cutout?.82:.08+.74*smoothstep(.06,.55,texture2D(hdr,uv0).a));
  if(glow)c+=texture2D(halo,uv0).rgb*.105;
  c=max(c*exposure,vec3(0.));
  if(curve==1)c=AgXToneMapping(c);
  else if(curve==2)c=ACESFilmicToneMapping(c);
  else if(curve==3)c=NeutralToneMapping(c);
  else c=printFilm(c);
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,.975)+vec3(.003,.001,-.002)*smoothstep(.28,.84,l);
  gl_FragColor=vec4(c,coverage);
  #include <colorspace_fragment>
  if(dither)gl_FragColor.rgb+=ditherStep(gl_FragCoord.xy);
  if(cutout)gl_FragColor.rgb*=coverage;
}`
const shrink=ditherNoise+`
varying vec2 uv0;
uniform sampler2D big;
uniform vec2 bigSize,shrinkScale;
void main(){
  vec2 at=uv0*bigSize;
  vec2 low=ceil(at-shrinkScale-.5),high=floor(at+shrinkScale-.5);
  vec4 sum=vec4(0.);
  for(int y=0;y<6;y++)for(int x=0;x<6;x++){
    vec2 p=low+vec2(float(x),float(y));
    if(p.x>high.x||p.y>high.y)continue;
    vec2 k=cos((p+.5-at)/shrinkScale*1.5707963);
    k*=k;
    sum+=vec4(texelFetch(big,ivec2(clamp(p,vec2(0.),bigSize-1.)),0).rgb,1.)*k.x*k.y;
  }
  gl_FragColor=vec4(sum.rgb/sum.w,1.);
#include <colorspace_fragment>
  gl_FragColor.rgb+=ditherStep(gl_FragCoord.xy);
}`

export function pass(fragmentShader,uniforms){
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    vertexShader,fragmentShader,uniforms,depthWrite:false,depthTest:false,toneMapped:false
  }))
  mesh.frustumCulled=false
  const camera=new T.Camera()
  return {mesh,camera,draw(gl,target){gl.setRenderTarget(target);gl.render(mesh,camera)},
    dispose(){mesh.material.dispose();mesh.geometry.dispose()}}
}

export function createPost(gl,cutout=false){
  const u={cutout:{value:cutout},dither:{value:false},px:{value:new T.Vector2()},fine:{value:new T.Vector2()},snap:{value:false},clip:{value:new T.Vector2()},projection:{value:new T.Vector2()},
    hdr:{value:null},zMap:{value:null},contact:{value:null},ortho:{value:false},slices:{value:3},
    spread:{value:false},soften:{value:0},halo:{value:null},glow:{value:false},focusDistance:{value:0},focusStrength:{value:1},focusManual:{value:false},
    useAO:{value:true},toneMappingExposure:{value:1},exposure:{value:1},curve:{value:0}}
  const ao=pass(horizon,u),final=pass(output,u),emitters=pass(sources,u)
  const float=gl.extensions.has('EXT_color_buffer_float')||gl.extensions.has('EXT_color_buffer_half_float')
  const type=float?T.HalfFloatType:T.UnsignedByteType
  let target,half,eyes,bright,halo,fineTarget,shrinkPass,resolve=true
  function fine(w,h){
    fineTarget??=new T.WebGLRenderTarget(1,1,{type:T.UnsignedByteType,colorSpace:T.SRGBColorSpace,depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false})
    fineTarget.texture.colorSpace=T.SRGBColorSpace
    fineTarget.setSize(w,h)
    return fineTarget
  }
  function shrinker(){
    shrinkPass??=pass(shrink,{big:{value:null},bigSize:{value:new T.Vector2()},shrinkScale:{value:new T.Vector2()}})
    return shrinkPass
  }
  function frame(w,h,q,capture){
    const samples=Math.min(q.samples,gl.capabilities.maxSamples)
    let rt=capture?eyes:target
    if(!rt||rt.samples!==samples){
      rt?.dispose()
      rt=new T.WebGLRenderTarget(w,h,{type,samples,depthTexture:new T.DepthTexture(w,h,T.UnsignedIntType)})
      if(capture)eyes=rt
      else target=rt
    }
    rt.setSize(w,h)
    return rt
  }
  function contact(w,h){
    half??=new T.WebGLRenderTarget(1,1,{type,format:T.RGFormat,depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter})
    half.setSize(Math.ceil(w/2),Math.ceil(h/2))
    return half
  }
  function bloom(w,h){
    bright??=new T.WebGLRenderTarget(1,1,{type,depthBuffer:false})
    halo??=new T.WebGLRenderTarget(1,1,{type,depthBuffer:false})
    w=Math.ceil(w/4);h=Math.ceil(h/4)
    bright.setSize(w,h);halo.setSize(w,h)
  }
  function buffers(w,h,q,inner){
    const targets=[frame(inner?.[0]||w,inner?.[1]||h,q,false)]
    if(q.slices&&float)targets.push(contact(w,h))
    if(q.probe&&float){bloom(w,h);targets.push(bright,halo)}
    if(inner)targets.push(fine(inner[0],inner[1]))
    return targets
  }
  function finish(input,camera,q,exposure,dest,run,focus=0,out=null,strength=1,manual=false){
    const {width:W,height:H}=input,w=out?.w||W,h=out?.h||H
    u.px.value.set(1/w,1/h)
    u.fine.value.set(1/W,1/H);u.snap.value=!!out
    u.clip.value.set(camera.near,camera.far)
    u.ortho.value=!!camera.isOrthographicCamera
    const m=camera.projectionMatrix.elements
    u.projection.value.set(1/m[0],1/m[5])
    u.hdr.value=input.texture;u.zMap.value=input.depthTexture
    // Only the pass that draws the canvas: residents' eyes, thumbnails and the larger in-between picture stay exact.
    u.dither.value=!cutout&&!dest&&!out
    u.exposure.value=exposure;u.slices.value=q.slices
    u.useAO.value=!!q.slices&&float
    u.soften.value=resolve&&!cutout?(q.slices===0?.35:q.slices===2?.28:.19):0
    if(u.useAO.value){
      contact(w,h)
      run('gtao',()=>ao.draw(gl,half))
      u.contact.value=half.texture
    }else if(!dest&&half){half.dispose();half=null;u.contact.value=null}
    u.focusDistance.value=focus;u.focusStrength.value=strength;u.focusManual.value=manual
    u.glow.value=q.probe&&float
    if(u.glow.value){
      bloom(w,h)
      u.halo.value=halo.texture
      run('bloom',()=>{
        u.spread.value=false;emitters.draw(gl,bright)
        u.spread.value=true;u.hdr.value=bright.texture;emitters.draw(gl,halo)
        u.hdr.value=input.texture
      })
    }else if(!dest&&bright){
      bright.dispose();halo.dispose();bright=halo=null;u.halo.value=null
    }
    run('finish',()=>{
      if(!out)return final.draw(gl,dest)
      const target=fine(W,H),pass=shrinker()
      final.draw(gl,target)
      const su=pass.mesh.material.uniforms
      su.big.value=target.texture
      su.bigSize.value.set(W,H)
      su.shrinkScale.value.set(W/w,H/h)
      pass.draw(gl,null)
    })
  }
  return {frame,finish,buffers,passes:[ao,emitters,final],setResolve(on){resolve=!!on},setCurve(name){u.curve.value=({agx:1,aces:2,neutral:3})[name]||0},
    // A program made in the middle of a picture is skipped for that picture: the first one would be black.
    warmFine(){
      const old=gl.getRenderTarget(),last=shrinker()
      try{
        gl.setRenderTarget(fineTarget);gl.compile(final.mesh,final.camera)
        gl.setRenderTarget(null);gl.compile(last.mesh,last.camera)
      }finally{gl.setRenderTarget(old)}
    },
    release(){fineTarget?.dispose();fineTarget=null},
    info(){return {hdr:float,samples:target?.samples??eyes?.samples??0,focus:u.focusDistance.value,bytes:[target,eyes,half,bright,halo,fineTarget].reduce((n,t)=>n+(t?t.width*t.height*(t===half?4:t===bright||t===halo?8:t===fineTarget?4:(float?12:8)*(1+t.samples)):0),0)}},
    dispose(){target?.dispose();eyes?.dispose();half?.dispose();bright?.dispose();halo?.dispose();fineTarget?.dispose();shrinkPass?.dispose();emitters.dispose();ao.dispose();final.dispose()}}
}
