// The sky as it really stands over the place of this PC: every bright star at its true position,
// the constellations, the Moon with its seas and its phase, the planets and the Milky Way.
// The numbers come from the simulation, so eyes, telescope and stream see the same sky.
import * as T from './vendor/three.module.min.js'
import {stars,figures,deepSky,horizon} from './sky.js'

const PI=Math.PI,RAD=PI/180,FAR=134,v3=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
// Azimuth from north to east and height, as a direction in the world. North is -Z.
export const aimAt=(az,alt,out=v3())=>out.set(Math.sin(az*RAD)*Math.cos(alt*RAD),Math.sin(alt*RAD),-Math.cos(az*RAD)*Math.cos(alt*RAD))
const equator=(ra,dec)=>v3(Math.cos(dec*RAD)*Math.cos(ra*15*RAD),Math.cos(dec*RAD)*Math.sin(ra*15*RAD),Math.sin(dec*RAD))
const tint=bv=>{const c=new T.Color();const t=Math.max(-.3,Math.min(1.9,bv??.5));if(t<.3)c.setRGB(.66+.5*(t+.3),.78+.34*(t+.3),1);else if(t<.8)c.setRGB(1,.98-.12*(t-.3),.98-.5*(t-.3));else c.setRGB(1,.9-.28*(t-.8),.72-.42*(t-.8));return c}
// Seas and craters: longitude, latitude, size in degrees, darkness.
const seas=[[-16,33,19,.8],[18,28,11,.8],[31,9,13,.8],[59,17,7,.9],[51,-8,11,.7],[35,-15,6,.7],[-17,-21,11,.65],[-39,-24,6.5,.8],[-55,12,20,.7],[-48,30,15,.65],[-30,-3,12,.55],[-4,13,6,.45],[3,2,6,.4],[0,56,16,.45],[-32,55,11,.4],[-23,-11,9,.55],[42,18,5,.4]]
const craters=[[-11,-43,2.4,1],[-20,10,2.6,.95],[-38,8,1.4,.95],[-47,24,1.2,1],[-9,52,2.6,-.6],[-2,-9,3.2,.25],[-14,-58,5,.2],[60,-9,3,.3],[26,-11,2.6,.25],[-3,-13,2.8,.2],[40,-21,2.4,.2],[-68,-5,4.4,-.6],[17,-41,3.4,.15],[33,47,2.2,.3],[44,47,2.2,.3]]
function moonMap(texture){
  let seed=7;const rand=()=>((seed=(seed*16807)%2147483647)/2147483647)
  const map=texture(2048,1024,(c,W,H)=>{
    const at=(lon,lat)=>[(lon+180)/360*W,(90-lat)/180*H],deg=W/360
    c.fillStyle='#cfcac0';c.fillRect(0,0,W,H)
    for(let i=0;i<2600;i++){const x=rand()*W,y=rand()*H,r=2+rand()*rand()*22;c.globalAlpha=.05;c.fillStyle=i%2?'#fff8ea':'#8d887e';c.beginPath();c.arc(x,y,r,0,7);c.fill()}
    for(const [lon,lat,r,k] of seas)for(let i=0;i<46;i++){const a=rand()*7,d=Math.sqrt(rand())*r*.72,[x,y]=at(lon+d*Math.cos(a)/Math.cos(lat*RAD),lat+d*Math.sin(a)),q=r*deg*(.2+rand()*.26),g=c.createRadialGradient(x,y,q*.2,x,y,q);g.addColorStop(0,'rgba(86,86,90,.5)');g.addColorStop(1,'rgba(86,86,90,0)');c.globalAlpha=Math.min(.6,k*.42);c.fillStyle=g;c.beginPath();c.ellipse(x,y,q/Math.cos(lat*RAD),q,0,0,7);c.fill()}
    for(let i=0;i<900;i++){const lon=rand()*360-180,lat=Math.asin(rand()*2-1)/RAD,[x,y]=at(lon,lat),r=(.25+rand()*rand()*1.7)*deg*(lat<0?1.15:.8);c.globalAlpha=.22;c.lineWidth=r*.25;c.strokeStyle='#f6f1e5';c.beginPath();c.ellipse(x,y,r/Math.cos(lat*RAD),r,0,0,7);c.stroke();c.fillStyle='#77736b';c.globalAlpha=.12;c.fill()}
    for(const [lon,lat,r,k] of craters){
      const [x,y]=at(lon,lat),q=r*deg;c.globalAlpha=1
      if(k>.9)for(let i=0;i<54;i++){const a=rand()*7,l=q*(2.5+rand()*rand()*(lon===-11?26:9)),g=c.createLinearGradient(x,y,x+l*Math.cos(a),y+l*Math.sin(a));g.addColorStop(0,'rgba(255,252,240,.3)');g.addColorStop(1,'rgba(255,252,240,0)');c.strokeStyle=g;c.lineWidth=1+rand()*4;c.beginPath();c.moveTo(x,y);c.lineTo(x+l*Math.cos(a),y+l*Math.sin(a));c.stroke()}
      c.fillStyle=k<0?'rgba(70,70,74,.75)':'rgba(255,252,242,'+(.35+k*.5)+')';c.beginPath();c.ellipse(x,y,q*.5/Math.cos(lat*RAD),q*.5,0,0,7);c.fill()
    }
    c.globalAlpha=1
  })
  map.wrapS=T.RepeatWrapping;map.offset.x=.25;return map
}
const discs={Mercury:[7,'#b9aa98'],Venus:[22,'#fff4d6'],Mars:[9,'#e07b4a'],Jupiter:[42,'#e8d3b0'],Saturn:[18,'#ecd9a4'],Uranus:[3.6,'#a8e4e6'],Neptune:[2.3,'#7ea2ff']}

export function createHeavens(parent,{texture,keep,dot}){
  const root=new T.Group();parent.add(root)
  const turning=new T.Group();turning.matrixAutoUpdate=false;root.add(turning)
  const uniforms={power:{value:0},scale:{value:1},reach:{value:3.6}}
  // ---------- Stars ----------
  const pos=new Float32Array(stars.length*3),colour=new Float32Array(stars.length*3),mag=new Float32Array(stars.length)
  stars.forEach((q,i)=>{equator(q.ra,q.dec).multiplyScalar(FAR).toArray(pos,i*3);const c=tint(q.bv);colour.set([c.r,c.g,c.b],i*3);mag[i]=q.mag})
  const geo=keep(new T.BufferGeometry());geo.setAttribute('position',new T.BufferAttribute(pos,3));geo.setAttribute('tint',new T.BufferAttribute(colour,3));geo.setAttribute('mag',new T.BufferAttribute(mag,1))
  const starMat=keep(new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false,
    vertexShader:'attribute vec3 tint;attribute float mag;uniform float scale;varying vec3 c;varying float a;void main(){c=tint;float b=pow(10.,-.4*(mag-1.));a=clamp(.5+b*.9,.45,1.6);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=scale*clamp(1.7+3.3*pow(b,.42),2.1,11.);}',
    fragmentShader:'uniform float power;varying vec3 c;varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;float g=smoothstep(1.,.0,d);gl_FragColor=vec4(c*(g*g*.55+smoothstep(.45,.1,d)),1.)*a*power;\n#include <colorspace_fragment>\n}'}))
  const points=new T.Points(geo,starMat);
  // Stars keep their size on every screen, however many pixels it has.
  let base=1;points.onBeforeRender=r=>{uniforms.scale.value=base*(r.getRenderTarget()?.height||r.domElement.height)/820}
  points.frustumCulled=false;points.renderOrder=-8;turning.add(points)
  const path=[];for(const list of Object.values(figures))for(const [a,b] of list)if(stars[a]&&stars[b])path.push(...equator(stars[a].ra,stars[a].dec).multiplyScalar(FAR).toArray(),...equator(stars[b].ra,stars[b].dec).multiplyScalar(FAR).toArray())
  const lineGeo=keep(new T.BufferGeometry());lineGeo.setAttribute('position',new T.Float32BufferAttribute(path,3))
  const figure=new T.LineSegments(lineGeo,keep(new T.LineBasicMaterial({color:'#8fb4ff',transparent:true,opacity:0,depthWrite:false,fog:false,blending:T.AdditiveBlending})));figure.frustumCulled=false;figure.renderOrder=-9;turning.add(figure)
  // ---------- Clusters, nebulas and galaxies: faint for the naked eye, clear in the telescope ----------
  const clouds=deepSky.map((q,k)=>{
    const g=new T.Group(),at=equator(q.ra,q.dec).multiplyScalar(FAR),wide=Math.max(3,Array.isArray(q.size)?q.size[0]:q.size||10)/60*RAD*FAR,m=keep(new T.SpriteMaterial({map:dot,color:/nebula/i.test(q.kind)?(/orion/i.test(q.name)?'#ff9fb6':'#8fe0c9'):/galaxy/i.test(q.kind)?'#ffe9c8':'#cfdcff',transparent:true,depthWrite:false,fog:false,blending:T.AdditiveBlending,opacity:0}))
    const s=new T.Sprite(m);s.scale.set(wide*1.5,wide*(/galaxy/i.test(q.kind)?.55:1.4),1);m.rotation=k*1.3;g.add(s);g.position.copy(at)
    if(/cluster/i.test(q.kind)){
      const n=/globular/i.test(q.kind)?160:46,p=new Float32Array(n*3),c=new Float32Array(n*3),w=new Float32Array(n),side=v3().crossVectors(at,v3(0,0,1)).normalize(),up=v3().crossVectors(side,at).normalize();let seed=k*977+13;const rand=()=>((seed=(seed*16807)%2147483647)/2147483647)
      for(let i=0;i<n;i++){const a=rand()*7,r=wide*.5*(n>100?rand()*rand():Math.sqrt(rand()));side.clone().multiplyScalar(r*Math.cos(a)).addScaledVector(up,r*Math.sin(a)).toArray(p,i*3);const t=tint(rand()*1.2-.2);c.set([t.r,t.g,t.b],i*3);w[i]=(q.mag||6)+2+rand()*3}
      const b=keep(new T.BufferGeometry());b.setAttribute('position',new T.BufferAttribute(p,3));b.setAttribute('tint',new T.BufferAttribute(c,3));b.setAttribute('mag',new T.BufferAttribute(w,1));const z=new T.Points(b,starMat);z.frustumCulled=false;z.visible=false;g.add(z);g.userData.dust=z
    }
    turning.add(g);return {g,m,q}
  })
  // ---------- Moon, Sun and planets ----------
  const ball=keep(new T.SphereGeometry(1,64,40))
  const moonMat=keep(new T.ShaderMaterial({uniforms:{map:{value:moonMap(texture)},light:{value:v3(0,0,1)},power:{value:1},shift:{value:.25}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false,
    vertexShader:'varying vec3 n;varying vec2 u;uniform float shift;void main(){n=normalize(mat3(modelMatrix)*normal);u=vec2(uv.x+shift,uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'uniform sampler2D map;uniform vec3 light;uniform float power;varying vec3 n;varying vec2 u;void main(){float d=dot(normalize(n),light);float s=smoothstep(-.02,.22,d)*(.55+.45*max(d,0.));vec3 c=texture2D(map,u).rgb;c=pow(c,vec3(1.5))*1.35;gl_FragColor=vec4(c*(s+.012)*power,1.);\n#include <colorspace_fragment>\n}'}))
  const moon=new T.Mesh(ball,moonMat);moon.frustumCulled=false;moon.renderOrder=-6;root.add(moon)
  const halo=new T.Sprite(keep(new T.SpriteMaterial({map:dot,color:'#cfd9ff',transparent:true,depthWrite:false,fog:false,blending:T.AdditiveBlending,opacity:0})));halo.renderOrder=-7;root.add(halo)
  const bands=texture(16,256,(c,w,h)=>{for(let y=0;y<h;y++){const t=y/h,k=.5+.5*Math.sin(t*31)+.4*Math.sin(t*13+1);c.fillStyle=k>.72?'#b98a5e':k>.4?'#e3c9a2':'#f6e8cf';c.fillRect(0,y,w,1)}})
  const planets=Object.fromEntries(Object.entries(discs).map(([name,[size,c]])=>{
    const g=new T.Group(),star=new T.Sprite(keep(new T.SpriteMaterial({map:dot,color:c,transparent:true,depthWrite:false,fog:false,blending:T.AdditiveBlending}))),body=new T.Mesh(ball,keep(new T.MeshBasicMaterial({color:name==='Jupiter'?'#ffffff':c,map:name==='Jupiter'?bands:null,fog:false,toneMapped:false})))
    const r=FAR*size/206265/2;body.scale.setScalar(r);star.renderOrder=body.renderOrder=-5;g.add(star,body)
    if(name==='Saturn'){const ring=new T.Mesh(keep(new T.RingGeometry(1.3,2.25,64)),keep(new T.MeshBasicMaterial({color:'#d9c48f',side:T.DoubleSide,fog:false,transparent:true,opacity:.85})));ring.rotation.x=1.2;body.add(ring)}
    g.userData={star,body,r};root.add(g);return [name,g]
  }))
  const basis=new T.Matrix4(),x=v3(),y=v3(),z=v3(),sunAt=v3(0,-1,0),dir=v3(),pole=v3(0,1,0),frame=new T.Matrix3()
  let turned=''
  // `lens` is the width of the view in degrees when somebody looks through the telescope.
  function animate(s,dark,cloudy,camera,{lens=0,lines=false}={}){
    const k=s.sky;if(!k.sun||camera==null){root.visible=false;return}
    root.visible=true;root.position.copy(camera)
    const id=(k.lst||0).toFixed(4)+k.lat
    if(id!==turned){
      turned=id;const h=(ra,dec,out)=>{const q=horizon(ra,dec,k.lst,k.lat??45);return aimAt(q.az,q.alt,out)}
      h(0,0,x);h(6,0,y);h(0,90,z);pole.copy(z);basis.makeBasis(x,y,z);turning.matrix.copy(basis);turning.matrixWorldNeedsUpdate=true;frame.setFromMatrix4(basis).transpose()
    }
    aimAt(k.sun.az,k.sun.alt,sunAt)
    const clear=1-Math.min(1,cloudy),night=clear*T.MathUtils.smoothstep(dark,.35,.95),close=lens>0
    uniforms.power.value=night*(close?1.25:1);base=close?1.9:1.45;points.visible=night>.01
    figure.visible=lines&&night>.01;figure.material.opacity=.34*night
    for(const {g,m,q} of clouds){const big=close&&lens<20;m.opacity=night*(big?/cluster/i.test(q.kind)?.12:.62:(q.mag||6)<4.6?.13:.03);if(g.userData.dust)g.userData.dust.visible=big&&night>.01}
    // The Moon at its true size in the telescope. For the naked eye it is drawn larger, as it feels.
    const up=k.moon&&k.moon.alt>-3;moon.visible=halo.visible=!!up&&clear>.02
    if(up){
      aimAt(k.moon.az,k.moon.alt,dir);const r=FAR*.2591*RAD*(close?1:2.6);moon.position.copy(dir).multiplyScalar(FAR*.98);moon.scale.setScalar(r)
      moon.up.copy(pole);moon.lookAt(root.position)
      const away=sunAt.clone().addScaledVector(dir,-sunAt.dot(dir)).normalize(),lit=k.moon.lit??.5,a=Math.acos(T.MathUtils.clamp(2*lit-1,-1,1));moonMat.uniforms.light.value.copy(dir).multiplyScalar(-Math.cos(a)).addScaledVector(away,Math.sin(a)).normalize()
      moonMat.uniforms.power.value=clear*(.42+.75*dark)*(close?1.15:1.25);halo.position.copy(moon.position);halo.scale.setScalar(r*(close?0:11));halo.material.opacity=night*.26*lit
    }
    for(const [name,g] of Object.entries(planets)){
      const q=k.planets?.find(p=>p.name===name),{star,body,r}=g.userData,seen=q&&q.alt>-1&&clear>.02&&(night>.05||q.mag<-3.5);g.visible=!!seen;if(!seen)continue
      aimAt(q.az,q.alt,g.position).multiplyScalar(FAR*.96);const near=close&&lens<3,b=Math.pow(10,-.4*(q.mag-1));body.visible=near;star.visible=!near
      star.scale.setScalar(FAR*(close?lens*RAD*.02:.0085)*Math.min(2.4,.75+.5*Math.pow(b,.4)));star.material.opacity=Math.min(1,(q.mag>4?.25:.95)*Math.max(night,.25*clear));if(near){body.up.copy(pole);body.lookAt(root.position);body.scale.setScalar(r)}
    }
  }
  return {root,animate,frame,sunAt,moon}
}
