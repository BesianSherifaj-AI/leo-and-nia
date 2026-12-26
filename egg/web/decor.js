import {blockGeometry,detailPieces} from './blocks.js'
// Everything the residents use and everything they have made, plus sky, weather
// and light. Procedural and display-only. It reads the state and never edits it.
import * as T from './vendor/three.module.min.js'
import {solids,plot,hoop,gallerySlots,lots} from './places.js'
import {createOutside} from './outside.js'
import {paintPiece} from './ink.js'
import {cellPoint} from './build.js'
import {winner} from './activities.js'
import {createFurniture} from './furniture.js'
import {createHeavens,aimAt} from './heavens.js'
import {createOrchard} from './orchard.js'
import {porchFrame,shades} from './house-details.js'
import {updateHouse,windowGlass} from './conservatory.js'
import {material} from './materials.js'
import {cropGeometry,makePlanter} from './crops.js'
import {createLand} from './land.js'

const PI=Math.PI,TAU=PI*2,clamp=T.MathUtils.clamp,lerp=T.MathUtils.lerp,smooth=T.MathUtils.smoothstep
const v3=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),col=c=>new T.Color(c)
// hour, zenith, horizon, light, light strength, ambient sky, ambient strength
const skies=[[0,'#0a1230','#1c2a55','#9db8ff',.5,'#8fa3dd',.62],[5,'#1a2652','#5a5684','#b9b4ff',.5,'#a7a9dc',.7],
  [6.6,'#5d86c4','#ffb98d','#ffc795',1.2,'#ffe3cf',1.35],[9,'#6db4e4','#e6f3f1','#ffefd9',1.94,'#f6fbff',1.95],
  [15,'#5aa9e2','#dff0f3','#fff1dc',1.98,'#f6fbff',2],[17.8,'#6f94cf','#ffcf9a','#ffc488',1.7,'#ffe9d4',1.62],
  [19.4,'#39437f','#ee8372','#ff9d74',.9,'#d9b7d0',1.02],[20.8,'#101a40','#303b6d','#9db8ff',.5,'#94a5dd',.66],[24,'#0a1230','#1c2a55','#9db8ff',.5,'#8fa3dd',.62]]
  .map(([h,a,b,c,i,d,j])=>({h,top:col(a),low:col(b),sun:col(c),power:i,sky:col(d),fill:j}))
const looks={
  day:{room:1,lamp:'#ffd9a0',lampPower:7,hang:'#fff0d8',hangPower:26,ring:'#ffe6bd'},
  cozy:{room:.66,lamp:'#ff9a4a',lampPower:26,hang:'#ffb56b',hangPower:30,ring:'#ff9d52'},
  party:{room:.5,lamp:'#ff4fa0',lampPower:22,hang:'#b48cff',hangPower:34,ring:'#ff5fb0'},
  ocean:{room:.56,lamp:'#35d6e8',lampPower:20,hang:'#5cc4ff',hangPower:36,ring:'#36c9e6'},
  sunset:{room:.72,lamp:'#ff6f61',lampPower:20,hang:'#ffa07a',hangPower:34,ring:'#ff7d66'},
  stars:{room:.4,lamp:'#8f7bff',lampPower:16,hang:'#8ea0ff',hangPower:22,ring:'#7f86ff'}
}
for(const l of Object.values(looks))for(const k of ['lamp','hang','ring'])l[k]=col(l[k])

export function createDecor({gl,scene,quality='high',sun,rim,hemi,make}){
  const {group,mesh,box,oval,cyl,torus,pipe,bake,contact,texture,keep,rand,scrap}=make
  const wood=0xbf8856,oak=0xd9ab70,charcoal=0x344640,brass=0xd9a94e,cream=0xf6ecd8
  const room=group(scene),outside=group(scene),fx=group(scene)
  const parts={}
  const basic=(c,o={})=>keep(new T.MeshBasicMaterial({color:c,...o}))
  const std=(c,o={})=>keep(new T.MeshStandardMaterial({color:c,roughness:.72,...o}))
  const dummy=new T.Object3D()

  // Soft round dot used for glows, snow, fireflies and dust.
  const dot=texture(64,64,c=>{const g=c.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.35,'rgba(255,255,255,.45)');g.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=g;c.fillRect(0,0,64,64)})
  function glow(parent,color,x,y,z,size){
    const m=keep(new T.SpriteMaterial({map:dot,color,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,opacity:.5}))
    const s=new T.Sprite(m);s.position.set(x,y,z);s.scale.setScalar(size);parent.add(s);return s
  }

  // ---------- Sky, ground and valley ----------
  const skyMat=keep(new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,
    uniforms:{top:{value:col(0)},low:{value:col(0)},sunDir:{value:v3(0,1,0)},sunCol:{value:col(0xffffff)},night:{value:0},frame:{value:new T.Matrix3()},disc:{value:0},aurora:{value:0},cloud:{value:.4},time:{value:0}},
    vertexShader:'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 d;uniform vec3 top,low,sunDir,sunCol;uniform mat3 frame;uniform float night,aurora,cloud,time,disc;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
void main(){vec3 q=normalize(d);float y=max(q.y,0.);vec3 c=mix(low,top,pow(smoothstep(0.,.62,y),.72));
float s=max(dot(q,sunDir),0.);c+=sunCol*((disc>.5?0.:pow(s,900.)*1.6)+pow(s,24.)*.16*(1.-night*.6));if(disc>.5){float r=length(cross(q,sunDir))/.00465;if(s>0.&&r<1.)c=vec3(1.,.93,.78)*(.55+.45*sqrt(1.-r*r));}
vec2 u=q.xz/(y+.16);float vapour=fbm(u*1.89+time*.008);
float k=clamp(smoothstep(.44,.76,vapour)*cloud*1.36,0.,1.)*smoothstep(.03,.18,y);
vec3 vapourLight=mix(low*.75,vec3(1.32,1.28,1.19),smoothstep(.45,.57,vapour)-.42*smoothstep(.63,.81,vapour));
float overcast=smoothstep(.68,1.12,cloud);
c=mix(c,vapourLight*(1.-night*.94)*(1.-.55*max(cloud-.56,0.)),k*.93);
c=mix(c,vec3(.38,.413,.43)*(.41+.52*vapour)*(1.-night*.95),overcast*.88);
if(night>.01){vec3 e=frame*q;vec3 gp=vec3(-.8676,-.1981,.4560),gc=vec3(-.0549,-.8734,-.4838);float b=dot(e,gp),l=dot(e,gc);float w=.1+.07*max(l,0.);
vec2 mu=vec2(atan(dot(e,cross(gp,gc)),l)*3.,b*7.);float cl=fbm(mu*1.7+3.),du=fbm(mu*3.1+11.);float m=exp(-b*b/(w*w))*(.35+.65*smoothstep(-.6,1.,l))*smoothstep(.2,.8,cl)*(1.-.75*smoothstep(.42,.7,du)*exp(-b*b/.004));
c+=night*(1.-k)*m*vec3(.115,.12,.15)*smoothstep(-.02,.25,q.y);}
if(aurora>.01){vec2 a=normalize(q.xz+1e-5);float w=fbm(a*2.6+vec2(time*.03,time*.05));float b=smoothstep(.0,.09,y-.13-w*.22)*smoothstep(.6,.0,y-.13-w*.22);
float r=.55+.45*n(a*30.+vec2(w*9.,time*.5));c+=aurora*b*r*mix(vec3(.12,.95,.55),vec3(.55,.25,.95),smoothstep(.2,.6,y))*.85;}
gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`}))
  const dome=new T.Mesh(keep(new T.SphereGeometry(292,40,24)),skyMat);dome.frustumCulled=false;dome.renderOrder=-10;dome.userData.sky=true;outside.add(dome)

  const valleyLand=createLand({parent:outside,make,quality})
  const deck=group(outside),deckOak=material('teak',{color:0xb4926e,scale:2.4})
  const boards=new T.InstancedMesh(keep(new T.BoxGeometry(3.32,.115,.148)),deckOak,28)
  const tread=new T.Matrix4()
  for(let j=0;j<28;j++)boards.setMatrixAt(j,tread.makeTranslation(0,-.058,6.85+j*.152))
  boards.receiveShadow=true;deck.add(boards)
  const rails=group(deck)
  const beacons=basic(0xeee0b8)
  for(const x of [-1.75,1.75]){
    for(let i=0;i<4;i++){
      const z=7.2+i*1.25
      cyl(rails,0x493e33,x,.26,z,.031,.04,.6,12)
      cyl(rails,0x4c4237,x,.644,z,.052,.052,.019,12)
      cyl(deck,beacons,x,.602,z,.039,.039,.074,12)
    }
    for(const y of [.48,.21])box(rails,0x6d5840,x,y,9.05,.016,.016,3.8)
  }
  bake(rails,false)
  const grove=createOrchard({parent:outside,keep,quality})
  // Finished creations. One draw call for every block in the valley.
  const detailGeo=keep(blockGeometry('rug'))
  let lotsDetail=[]
  const cubeGeo=keep(new T.BoxGeometry(1,1,1)),blockMat=std(0xffffff,{roughness:.66}),shineMat=basic(0xffffff,{fog:true})
  let valley=null,valleyShine=null,valleyKey='',signs=[]
  const glowing=c=>c==='#fff1a8'
  function buildValley(s){
    const key=s.world.map(w=>w.id+':'+w.lot).join()
    if(key===valleyKey)return
    valleyKey=key
    for(const m of [valley,valleyShine])if(m){m.removeFromParent();m.dispose()}
    for(const g of signs){g.sprite.removeFromParent();g.sprite.material.map.dispose();g.sprite.material.dispose()}
    signs=[]
    const solid=[],shine=[]
    for(const w of s.world)for(const c of w.cells)(glowing(c[3])?shine:solid).push([w,c])
    const fill=(list,mat)=>{
      const m=new T.InstancedMesh(cubeGeo,mat,Math.max(1,list.length));m.count=list.length;m.castShadow=mat===blockMat;m.receiveShadow=mat===blockMat;m.frustumCulled=false;m.userData.list=list
      list.forEach(([,c],i)=>m.setColorAt(i,tone(c)))
      outside.add(m);return m
    }
    valley=fill(solid,blockMat);valleyShine=fill(shine,shineMat)
    lotsDetail=[valley,valleyShine].map(m=>detailPieces(m,detailGeo))
    for(const w of s.world){
      const t=lots[w.lot],top=Math.max(...w.cells.map(c=>c[1]))+1
      const tex=new T.CanvasTexture(document.createElement('canvas')),c=tex.image.getContext('2d');tex.image.width=640;tex.image.height=176;tex.colorSpace=T.SRGBColorSpace
      c.font='600 54px "Segoe UI",sans-serif';const name=w.name.slice(0,24),width=Math.min(620,Math.max(c.measureText(name).width,w.ask?300:0)+64)
      c.fillStyle='rgba(17,30,38,.82)';c.beginPath();c.roundRect((640-width)/2,8,width,w.ask?152:100,26);c.fill()
      c.textAlign='center';c.fillStyle='#fff8e6';c.fillText(name,320,76,width-40)
      if(w.ask){c.font='500 38px "Segoe UI",sans-serif';c.fillStyle='#ffcf7a';c.fillText('for '+w.ask.slice(0,24),320,132,width-40)}
      const sprite=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false,fog:false}));sprite.scale.set(5,1.375,1)
      sprite.position.set(t.x,top*plot.size*plot.far+1.4,t.z);fx.add(sprite);signs.push({sprite,w})
    }
    placeValley(s,true)
  }
  const tints=new Map(),tone=c=>{const k=c[3]+((c[0]*7+c[1]*13+c[2]*5)%4);if(!tints.has(k))tints.set(k,col(c[3]).offsetHSL(0,0,(((c[0]*7+c[1]*13+c[2]*5)%4)-1.5)*.011));return tints.get(k)}
  let rising=false
  function placeValley(s,force){
    const fresh=s.world.some(w=>s.time-w.at<3.2)
    if(!force&&!fresh&&!rising)return
    rising=fresh
    const unit=plot.size*plot.far
    for(const m of [valley,valleyShine]){
      if(!m)continue
      m.userData.list.forEach(([w,c],i)=>{
        const t=lots[w.lot],age=clamp((s.time-w.at-c[1]*.16)/1.1,0,1),u=age>=1?1:1-Math.pow(1-age,3)*(1-age*.6)
        const lx=(c[0]-(plot.cells-1)/2)*unit,lz=(c[2]-(plot.cells-1)/2)*unit,C=Math.cos(t.yaw+PI),S=Math.sin(t.yaw+PI)
        dummy.rotation.set(0,t.yaw+PI,0);dummy.position.set(t.x+lx*C+lz*S,-.02+(c[1]+.5)*unit+(1-u)*7,t.z-lx*S+lz*C);dummy.scale.setScalar(Math.max(.001,unit*.985*Math.min(1,u*1.5)));dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix)
      })
      m.instanceMatrix.needsUpdate=true
    }
  }

  // ---------- Room stations ----------
  const piano=parts.piano=group(room,solids.piano.x,0,solids.piano.z)
  {
    const walnut=0x5b3a2a,dark=0x3e281e
    box(piano,walnut,-.17,.62,0,.3,1.24,1.62);box(piano,dark,-.17,1.255,0,.36,.035,1.68)
    box(piano,walnut,.12,.86,0,.36,.09,1.56);box(piano,dark,.13,.4,0,.03,.74,1.5)
    for(const z of [-.77,.77]){box(piano,walnut,.13,.92,z,.4,.14,.07);box(piano,dark,.24,.42,z,.07,.84,.07)}
    box(piano,0xc9a46d,-.005,1.13,0,.02,.2,.62);box(piano,cream,.012,1.14,-.12,.008,.18,.15);box(piano,cream,.012,1.14,.06,.008,.18,.15)
    for(const z of [-.62,.62]){cyl(piano,brass,-.05,1.3,z,.02,.045,.07,12);cyl(piano,cream,-.05,1.4,z,.022,.022,.14,12)}
    bake(piano);contact(piano,-.05,0,1.4,2.6)
  }
  const whiteKeys=new T.InstancedMesh(cubeGeo,std(0xfffaf0,{roughness:.35}),28),blackKeys=new T.InstancedMesh(cubeGeo,std(0x1b1d22,{roughness:.35}),20)
  // Keyboard: left hand of a player facing -X is towards +Z.
  const steps=[0,2,4,5,7,9,11],keys=new Map()
  {let b=0;for(let i=0;i<28;i++){const z=.74-(i+.5)*(1.48/28),m=36+12*Math.floor(i/7)+steps[i%7];keys.set(m,{mesh:whiteKeys,i,x:.17,y:.925,z,s:[.2,.03,.049]});if([0,1,3,4,5].includes(i%7)&&b<20)keys.set(m+1,{mesh:blackKeys,i:b++,x:.13,y:.945,z:z-.0264,s:[.12,.03,.026]})}}
  piano.add(whiteKeys,blackKeys)
  function placeKey(k,down){dummy.rotation.set(0,0,0);dummy.position.set(k.x,k.y-(down?.016:0),k.z);dummy.scale.set(...k.s);dummy.updateMatrix();k.mesh.setMatrixAt(k.i,dummy.matrix);k.down=down;k.mesh.instanceMatrix.needsUpdate=true}
  for(const k of keys.values())placeKey(k,false)
  const pianoGlow=glow(fx,'#ffbe6e',solids.piano.x+.1,1.45,solids.piano.z,1.6)

  const bedBox=parts.garden=group(room,solids.garden.x,0,solids.garden.z)
  makePlanter(bedBox,keep)
  contact(bedBox,0,0,3,1.7)
  const beds=Array.from({length:4},(_,i)=>({g:group(bedBox,-.72+i*.48,.47,-.02),seed:null,wet:mesh(bedBox,keep(new T.PlaneGeometry(.44,.66)),keep(new T.MeshBasicMaterial({color:0x2c1a12,transparent:true,opacity:0,depthWrite:false})),-.72+i*.48,.492,0,false)}))
  for(const b of beds)b.wet.rotation.x=-PI/2
  const botanical=std(0xffffff,{roughness:.69,vertexColors:true,side:T.DoubleSide})
  function plantModel(g,seed){
    mesh(g,cropGeometry(seed),botanical)
  }

  const ring=parts.hoop=group(room,hoop.x,hoop.y,hoop.z)
  {
    const yaw=Math.atan2(hoop.x,-hoop.z);ring.rotation.y=-yaw // local -Z points at the wall
    const back=hoop.r+.13
    box(ring,0xd7d4c6,0,.36,-back,1.16,.8,.035);box(ring,0xb9482e,0,.36,-back+.02,.52,.38,.004);box(ring,0xd7d4c6,0,.36,-back+.022,.45,.31,.005)
    for(const [x,y,w,h] of [[0,.755,1.18,.03],[0,-.035,1.18,.03],[-.575,.36,.03,.8],[.575,.36,.03,.8]])box(ring,0x47362b,x,y,-back+.005,w,h,.05)
    box(ring,charcoal,0,.3,-back-.24,.1,.1,.46);box(ring,0xbd4828,0,0,-back+.07,.12,.05,.14)
    const r=torus(ring,0xbd4828,0,0,0,hoop.r,.017);r.rotation.x=PI/2
    bake(ring)
    const net=[],n=12
    for(let i=0;i<n;i++)for(const d of [-1,1]){let a=i*TAU/n,rr=hoop.r,y=0;for(let j=0;j<4;j++){const b=a+d*TAU/n/2,r2=hoop.r*(1-.13*(j+1)),y2=y-.1;net.push(rr*Math.cos(a),y,rr*Math.sin(a),r2*Math.cos(b),y2,r2*Math.sin(b));a=b;rr=r2;y=y2}}
    const g=keep(new T.BufferGeometry());g.setAttribute('position',new T.Float32BufferAttribute(net,3))
    parts.net=new T.LineSegments(g,keep(new T.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.85})));ring.add(parts.net)
  }

  const game=parts.game=group(room,solids.game.x,0,solids.game.z)
  {
    const base=material('walnut')
    cyl(game,base,0,.035,0,.24,.27,.07,36)
    cyl(game,material('brass'),0,.38,0,.032,.054,.66,24)
    cyl(game,base,0,.719,0,.399,.365,.058,56)
    cyl(game,material('oak'),0,.75,0,.42,.415,.02,64)
    contact(game,0,0,1.25,1.25)
    const map=texture(256,256,c=>{c.fillStyle='#2f4943';c.beginPath();c.roundRect(4,4,248,248,26);c.fill();c.strokeStyle='#f3e4bf';c.lineWidth=5;c.lineCap='round';for(const t of [87,169]){c.beginPath();c.moveTo(t,24);c.lineTo(t,232);c.moveTo(24,t);c.lineTo(232,t);c.stroke()}})
    const face=mesh(game,new T.PlaneGeometry(.58,.58),std(0xffffff,{map,transparent:true}),0,.7625,0,false);face.rotation.x=-PI/2
  }
  const marks=Array.from({length:9},(_,i)=>{
    const g=group(game,(i%3-1)*.19,.775,(Math.floor(i/3)-1)*.19),x=group(g),o=group(g)
    for(const r of [PI/4,-PI/4])box(x,0x287864,0,0,0,.155,.024,.034).rotation.y=r
    const t=torus(o,0xc45639,0,0,0,.052,.016);t.rotation.x=PI/2
    x.visible=o.visible=false
    return {g,x,o}
  })

  const lamp=parts.lamp=group(room,solids.lamp.x,0,solids.lamp.z)
  cyl(lamp,charcoal,0,.02,0,.16,.17,.04,28);cyl(lamp,brass,0,.8,0,.014,.016,1.54,10);contact(lamp,0,0,.8,.8);bake(lamp)
  const shadeMat=keep(material('linen',{color:0xe2d2b5,scale:.34}).clone())
  shadeMat.side=T.DoubleSide;shadeMat.emissiveIntensity=.29
  cyl(lamp,shadeMat,0,1.68,0,.13,.215,.3,32)
  const lampGlow=glow(fx,'#ffb870',solids.lamp.x,1.68,solids.lamp.z,2.1)
  const furniture=createFurniture({room,parts,texture,keep,contact,glow,fx})
  const pane=windowGlass(scene)
  porchFrame(parts.porch,make,pane)
  furniture.done.then(()=>parts.entrance.traverse(m=>{
    if(m.material?.name==='Surface / glass')m.material=pane
  }))
  const heavens=createHeavens(outside,{texture,keep,dot})

  const rugMap=texture(1024,1024,(c,w)=>{
    c.fillStyle='#77452f';c.beginPath();c.roundRect(6,6,w-12,w-12,46);c.fill();c.strokeStyle='#d8b887';c.lineWidth=11;c.beginPath();c.roundRect(26,26,w-52,w-52,34);c.stroke()
    const a=62,b=w-62,q=(b-a)/plot.cells;c.lineWidth=2.4;c.strokeStyle='#f8d9ab77'
    for(let i=0;i<=plot.cells;i++){c.beginPath();c.moveTo(a+i*q,a);c.lineTo(a+i*q,b);c.moveTo(a,a+i*q);c.lineTo(b,a+i*q);c.stroke()}
    c.fillStyle='#d8b887';for(const [x,y] of [[a,a],[b,a],[a,b],[b,b]]){c.beginPath();c.arc(x,y,9,0,TAU);c.fill()}
  })
  const rug=parts.build=group(room)
  const woven=keep(material('wool',{color:0xffffff,scale:.43}).clone())
  Object.assign(woven,{map:rugMap,alphaTest:.45,roughness:.98,polygonOffset:true,polygonOffsetFactor:-1})
  const carpet=mesh(rug,new T.PlaneGeometry(plot.half*2.13,plot.half*2.13),woven,plot.x,.007,plot.z,false);carpet.rotation.x=-PI/2
  const live=new T.InstancedMesh(cubeGeo,blockMat,1000),ghost=new T.InstancedMesh(cubeGeo,keep(new T.MeshBasicMaterial({color:0x6fe0e8,transparent:true,opacity:.085,depthWrite:false})),1000)
  live.castShadow=live.receiveShadow=true;live.count=ghost.count=0;live.frustumCulled=ghost.frustumCulled=false;rug.add(live,ghost)
  live.setColorAt(0,col('#ffffff'))
  const rugDetail=detailPieces(live,detailGeo)
  let plotKey='',pops=[]
  function buildPlot(s){
    const q=s.plot,key=q?q.at+':'+q.done+':'+q.cells.length:''
    if(key!==plotKey){
      const same=q&&plotKey.startsWith(q.at+':'),old=same?Number(plotKey.split(':')[1]):0
      plotKey=key
      if(!q){live.count=ghost.count=0;pops=[];return}
      for(let i=0;i<q.done;i++){
        const p=cellPoint(q.cells[i]);dummy.rotation.set(0,0,0);dummy.position.set(p.x,p.y,p.z);dummy.scale.setScalar(plot.size*.985);dummy.updateMatrix();live.setMatrixAt(i,dummy.matrix);live.setColorAt(i,tone(q.cells[i]))
        if(i>=old)pops.push({i,p,at:s.time+(i-old)*.045})
      }
      live.count=q.done
      const rest=q.cells.slice(q.done)
      rest.forEach((c,i)=>{const p=cellPoint(c);dummy.position.set(p.x,p.y,p.z);dummy.scale.setScalar(plot.size*.8);dummy.updateMatrix();ghost.setMatrixAt(i,dummy.matrix)})
      ghost.count=rest.length
      live.instanceMatrix.needsUpdate=ghost.instanceMatrix.needsUpdate=live.instanceColor.needsUpdate=true
    }
    if(pops.length){
      pops=pops.filter(o=>{
        const t=clamp((s.time-o.at)/.42,0,1),e=t>=1?1:1+2.4*Math.pow(t-1,3)+1.4*Math.pow(t-1,2)
        if(o.i>=live.count)return false
        dummy.rotation.set(0,0,0);dummy.position.set(o.p.x,o.p.y+(1-t)*.3,o.p.z);dummy.scale.setScalar(Math.max(.001,plot.size*.985*e));dummy.updateMatrix();live.setMatrixAt(o.i,dummy.matrix)
        return t<1
      });live.instanceMatrix.needsUpdate=true
    }
  }

  // Framed drawings are textures painted once from the measured strokes.
  const frames=parts.gallery=group(room),canvases=gallerySlots.map(t=>{
    const g=group(frames,t.x,t.y,t.z);g.rotation.y=t.a+PI
    for(const [x,y,w,h] of [[0,.335,1.2,.05],[0,-.335,1.2,.05],[-.575,0,.05,.62],[.575,0,.05,.62]])box(g,brass,x,y,.012,w,h,.045)
    box(g,0x5b4636,0,0,-.012,1.16,.68,.02);bake(g)
    const image=document.createElement('canvas');image.width=768;image.height=432
    const map=keep(new T.CanvasTexture(image));map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
    const sheet=mesh(g,new T.PlaneGeometry(1.1,.62),std(0xffffff,{map,roughness:.95}),0,0,.008,false)
    const plate=box(g,brass,0,-.42,.01,.34,.05,.012)
    return {g,image,map,sheet,plate,id:-1}
  })
  function drawFrames(s){
    canvases.forEach((f,i)=>{
      const piece=s.gallery.find(g=>g.slot===i),id=piece?.id||0
      if(f.id===id)return
      f.id=id;f.g.visible=!!piece
      if(!piece)return
      paintPiece(f.image,piece.lines);f.map.needsUpdate=true
    })
  }

  // ---------- Light ----------
  const lampLight=new T.PointLight(0xffc27a,8,9,1.7);lampLight.position.set(solids.lamp.x+.12,1.72,solids.lamp.z+.1);room.add(lampLight)
  const hang=new T.PointLight(0xffdaab,20,14,1.6);hang.position.set(0,3.46,0);room.add(hang)
  const accents=[0,1].map(()=>{const l=new T.PointLight(0xffffff,0,9,1.6);room.add(l);return l})
  const strip=basic(0xffe6bd,{fog:false})
  const crown=torus(room,strip,0,7.5,0,1.52,.03);crown.rotation.x=PI/2;crown.castShadow=false
  const pendant=group(room,0,0,.4),globeMat=std(0xffffff,{emissive:0xffe2b0,emissiveIntensity:1.15,roughness:.3})
  shades(pendant,keep,globeMat)
  // ---------- Weather and small particles ----------
  const many=3200,span=52,drops=new Float32Array(many*3),home=new Float32Array(many*2),speed=new Float32Array(many)
  for(let i=0;i<many;i++){home[i*2]=rand()*span;home[i*2+1]=rand()*span;drops[i*3+1]=rand()*19;speed[i]=.7+rand()*.6}
  const fallGeo=keep(new T.BufferGeometry());fallGeo.setAttribute('position',new T.BufferAttribute(drops,3))
  const snow=new T.Points(fallGeo,keep(new T.PointsMaterial({map:dot,color:0xffffff,size:.19,transparent:true,depthWrite:false,opacity:.95})))
  const rainPos=new Float32Array(many*6),rainGeo=keep(new T.BufferGeometry());rainGeo.setAttribute('position',new T.BufferAttribute(rainPos,3))
  const rain=new T.LineSegments(rainGeo,keep(new T.LineBasicMaterial({color:0xcfe4f2,transparent:true,opacity:.42,depthWrite:false})))
  const flyPos=new Float32Array(300*3),flyGeo=keep(new T.BufferGeometry());flyGeo.setAttribute('position',new T.BufferAttribute(flyPos,3))
  const flies=new T.Points(flyGeo,keep(new T.PointsMaterial({map:dot,color:0xffe58a,size:.24,transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false})))
  const starPos=new Float32Array(180*3);for(let i=0;i<180;i++){const a=rand()*TAU,t=.15+rand()*1.15,q=6.6;starPos.set([q*Math.cos(t)*Math.sin(a),2.3+5.1*Math.sin(t),q*Math.cos(t)*Math.cos(a)],i*3)}
  const starGeo=keep(new T.BufferGeometry());starGeo.setAttribute('position',new T.BufferAttribute(starPos,3))
  const stars=new T.Points(starGeo,keep(new T.PointsMaterial({map:dot,color:0xdfe4ff,size:.16,transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false})))
  for(const p of [snow,rain,flies,stars]){p.frustumCulled=false;p.visible=false;fx.add(p)}

  const bits=new T.InstancedMesh(keep(new T.PlaneGeometry(1,1)),basic(0xffffff,{side:T.DoubleSide}),260);bits.frustumCulled=false;bits.count=0;bits.setColorAt(0,col('#fff'));fx.add(bits)
  let confetti=[]
  function burst(p,n=60,spread=1){
    for(let i=0;i<n&&confetti.length<260;i++){const a=Math.random()*TAU,u=(.6+Math.random()*1.7)*spread;confetti.push({x:p.x,y:p.y,z:p.z,vx:u*Math.cos(a),vz:u*Math.sin(a),vy:2+Math.random()*2.6,r:Math.random()*6,w:3+Math.random()*8,t:0,s:.028+Math.random()*.03,c:col(['#f4b73c','#e5604d','#35a99b','#7a6bd8','#f5f0df','#ef8fb0'][i%6])})}
  }
  const glyph=text=>texture(64,64,c=>{c.font='600 46px "Segoe UI Symbol","Segoe UI",sans-serif';c.textAlign='center';c.textBaseline='middle';c.lineWidth=7;c.strokeStyle='#1d3038cc';c.strokeText(text,32,34);c.fillStyle='#fff6df';c.fillText(text,32,34)})
  const glyphs={note:[glyph('♪'),glyph('♫')],zed:[glyph('z')],heart:[glyph('♥')]}
  const floats=Array.from({length:14},()=>{const s=new T.Sprite(keep(new T.SpriteMaterial({map:glyphs.note[0],transparent:true,depthWrite:false,fog:false})));s.visible=false;s.scale.setScalar(.2);fx.add(s);return {s,t:9}})
  function floatUp(kind,p,c){
    const f=floats.find(q=>q.t>=2.4);if(!f)return
    f.t=0;f.p={...p};f.k=Math.random()*TAU;f.s.material.map=glyphs[kind][Math.floor(Math.random()*glyphs[kind].length)];f.s.material.color.set(c);f.s.visible=true
  }

  // Hand-held helpers that exist only while they are being used.
  const can=group(room),book=group(room)
  cyl(can,0x3f8f8a,0,0,0,.075,.085,.15,20);pipe(can,0x3f8f8a,.013,[[0,-.03,-.07],[0,.03,-.17],[0,.09,-.24]],6);pipe(can,0x35787a,.01,[[0,.07,.03],[0,.15,.06],[0,.09,.12],[0,-.02,.09]],8);bake(can)
  box(book,0xb5483c,-.075,0,0,.15,.014,.2);box(book,0xb5483c,.075,0,0,.15,.014,.2);box(book,cream,-.07,.01,0,.135,.01,.185);box(book,cream,.07,.01,0,.135,.01,.185);bake(book)
  const streamPos=new Float32Array(30*3),streamGeo=keep(new T.BufferGeometry());streamGeo.setAttribute('position',new T.BufferAttribute(streamPos,3))
  const pour=new T.Points(streamGeo,keep(new T.PointsMaterial({map:dot,color:0xaee3f5,size:.05,transparent:true,depthWrite:false})));pour.frustumCulled=false;fx.add(pour)

  const state={hour:null,snowy:0,wet:0,aurora:0,cloud:.4,look:{room:1,lamp:col('#ffd9a0'),lampPower:7,hang:col('#fff0d8'),hangPower:18,ring:col('#ffe6bd')},lastEvent:null,noteAt:0,zedAt:0,swish:9}
  const mixed={top:col(0),low:col(0),sun:col(0),sky:col(0)},tmp=col(0)
  const spotAt=v3(),texel=v3()
  function light(s,dt,snap,focus,reach){
    const h=(((s.sky.light??s.sky.hour)%24)+24)%24;let i=skies.findIndex(k=>k.h>h);i=i<1?skies.length-1:i
    const a=skies[i-1],b=skies[i],f=smooth(h,a.h,b.h)
    for(const k of ['top','low','sun','sky'])mixed[k].copy(a[k]).lerp(b[k],f)
    const ease=snap?1:1-Math.exp(-dt*1.1),toward=(k,v)=>{state[k]+=(v-state[k])*ease}
    toward('snowy',s.sky.weather==='snow'?1:0);toward('wet',s.sky.weather==='rain'?1:0);toward('aurora',s.sky.weather==='aurora'?1:0);toward('cloud',{rain:1.25,snow:1.05,aurora:.1}[s.sky.weather]??(state.dark>.6?.16:.42))
    const want=looks[s.sky.lights]||looks.day,now=state.look
    for(const k of ['room','lampPower','hangPower'])now[k]+=(want[k]-now[k])*ease
    for(const k of ['lamp','hang','ring'])now[k].lerp(want[k],ease)
    const dark=1-clamp((lerp(a.fill,b.fill,f)-.62)/1.2,0,1),grey=Math.max(state.wet*.55,state.snowy*.28)
    tmp.set('#8d9aa5').multiplyScalar(1-dark*.75)
    skyMat.uniforms.top.value.copy(mixed.top).lerp(tmp,grey);skyMat.uniforms.low.value.copy(mixed.low).lerp(tmp,grey*.8)
    const arc=(h-6)/12*PI,day=h>5.6&&h<19.2,q=s.sky.sun,dir=q?(q.alt>-1.5?aimAt(q.az,q.alt):s.sky.moon?.alt>8?aimAt(s.sky.moon.az,s.sky.moon.alt):v3(.5,.72,.48)):day?v3(-Math.cos(arc)*.8,Math.max(.12,Math.sin(arc)),.55):v3(.5,.72,.48);dir.normalize()
    skyMat.uniforms.sunDir.value.copy(q?aimAt(q.az,q.alt):dir);skyMat.uniforms.frame.value.copy(heavens.frame);dir.y=Math.max(.14,dir.y);dir.normalize();skyMat.uniforms.sunCol.value.copy(mixed.sun);skyMat.uniforms.night.value=smooth(dark,.45,.95);skyMat.uniforms.aurora.value=state.aurora;skyMat.uniforms.cloud.value=state.cloud
    // The room stays readable at every hour. Outside may go properly dark.
    // The shadow box follows what is being looked at and grows with the distance.
    const box=focus.x*focus.x+focus.z*focus.z<36&&reach<15?8:clamp(reach*.75,12,34),cam=sun.shadow.camera,cell=box/8
    if(cam.right!==box){Object.assign(cam,{left:-box,right:box,top:box,bottom:-box,near:.1,far:box*3+8});cam.updateProjectionMatrix();sun.shadow.normalBias=.015*box/8}
    if(box===8)spotAt.set(0,0,0);else spotAt.set(Math.round(focus.x/cell)*cell,0,Math.round(focus.z/cell)*cell)
    sun.position.copy(dir).multiplyScalar(11);if(sun.position.y<4.5)sun.position.y=4.5
    if(box>8)sun.position.multiplyScalar(box/8)
    sun.position.add(spotAt);sun.target.position.copy(spotAt);sun.target.updateMatrixWorld()
    sun.color.copy(mixed.sun);sun.intensity=lerp(a.power,b.power,f)*(1-grey*.6)*lerp(1,now.room,.55)
    hemi.color.copy(mixed.sky).lerp(now.hang,(1-now.room)*.42);hemi.groundColor.set('#f3e9e0').lerp(now.lamp,(1-now.room)*.4)
    hemi.intensity=lerp(a.fill,b.fill,f)*lerp(1,now.room,.72)*(1-grey*.18)
    rim.intensity=lerp(1.26,.42,dark)*lerp(1,now.room,.5);rim.color.copy(mixed.sky)
    hang.color.copy(now.hang).lerp(tmp.set(0xffbc76),dark*.74);hang.intensity=now.hangPower*(.08+1.33*Math.max(dark,1-now.room))
    lampLight.color.copy(now.lamp);lampLight.intensity=now.lampPower*(.35+.65*Math.max(dark,1-now.room))
    shadeMat.emissive.copy(now.lamp);shadeMat.emissiveIntensity=.12+.69*dark;lampGlow.material.color.copy(now.lamp);lampGlow.material.opacity=.16+.34*Math.max(dark,1-now.room)
    globeMat.emissive.copy(now.hang);globeMat.emissiveIntensity=.75+1.95*Math.max(dark,1-now.room);strip.color.copy(now.ring).multiplyScalar(.55+.6*Math.max(dark*.8,1-now.room))
    scene.fog.color.copy(skyMat.uniforms.low.value);scene.fog.density=(.0085+state.wet*.007+state.snowy*.005)/(1+reach/26)
    beacons.color.copy(now.hang).multiplyScalar(.65+2.2*dark)
    shineMat.color.setScalar(1);state.dark=dark
  }
  const held=(p,side='hand')=>v3(p[side].x,p[side].y,p[side].z)
  // Runs for every displayed frame. `time` is the viewer's clock, not the simulation's.
  const wild=createOutside({scene,parent:outside,fx,make,dot})
  // `lens` is set while somebody looks through the telescope.
  function animate(s,dt,time,focus=spotAt,reach=11,camera=null,lens=0){
    furniture.animate(s,dt,time);heavens.animate(s,state.dark||0,s.sky.weather==='rain'?1:s.sky.weather==='snow'?.9:0,camera?.position||null,{lens,lines:!lens&&!!s.show?.figures});skyMat.uniforms.disc.value=lens?1:0;if(lens)skyMat.uniforms.cloud.value=0
    light(s,dt,state.hour===null,focus,reach);grove.update(s.felled,camera,time,state.snowy)
    valleyLand.update(camera,time,state,scene.fog.color)
    updateHouse(scene,time,state.snowy,s.gallery)
    wild.animate(s,dt,time,state.dark,camera?.position);if(camera)dome.position.set(camera.position.x,0,camera.position.z);
    state.hour=s.sky.light??s.sky.hour
    skyMat.uniforms.time.value=time
    const w=s.sky.weather,lit=s.sky.lights
    accents.forEach((l,i)=>{
      if(lit==='party'){l.color.setHSL((time*.17+i*.42)%1,.9,.58);l.intensity=26;l.position.set(3.4*Math.sin(time*.9+i*PI),2.9,3.4*Math.cos(time*.9+i*PI))}
      else if(lit==='ocean'){l.color.set(i?'#2fd0e0':'#2a7de0');l.intensity=15+4*Math.sin(time*1.3+i*2);l.position.set(3*Math.sin(time*.23+i*PI),2.2,3*Math.cos(time*.31+i*2))}
      else l.intensity=0
    })
    if(lit==='party'){strip.color.setHSL((time*.11)%1,.85,.6);globeMat.emissive.setHSL((time*.11+.3)%1,.8,.6)}
    stars.visible=lit==='stars';if(stars.visible){stars.rotation.y=time*.012;stars.material.opacity=.75+.2*Math.sin(time*1.1)}
    snow.visible=w==='snow'||state.snowy>.15;rain.visible=w==='rain'||state.wet>.15
    if(snow.visible||rain.visible){
      const fx0=focus.x,fz0=focus.z,wrap=(v,n)=>((v+n/2)%n+n)%n-n/2
      const fast=rain.visible&&w!=='snow'?13:1.15
      // With the near side of the Egg opened, flakes in front of it would look as if they fell inside.
      const eye=camera?.position,l=eye?Math.hypot(eye.x,eye.y-2,eye.z)||1:1,cut=opened&&eye&&Math.hypot(fx0,fz0)<7.5,ux=cut?-eye.x/l:0,uy=cut?(2-eye.y)/l:0,uz=cut?-eye.z/l:0
      for(let i=0;i<many;i++){
        drops[i*3+1]-=dt*fast*speed[i];if(fast<2){home[i*2]+=Math.sin(time*.7+i)*dt*.22;home[i*2+1]+=Math.cos(time*.6+i*1.7)*dt*.22}
        // The weather surrounds the camera, and never falls inside the Egg.
        const x=wrap(home[i*2]-fx0,span)+fx0,z=wrap(home[i*2+1]-fz0,span)+fz0;let hide=x*x+z*z<54;if(cut&&!hide){const px=x-eye.x,py=drops[i*3+1]-eye.y,pz=z-eye.z,t=px*ux+py*uy+pz*uz;hide=t>0&&t<l&&px*px+py*py+pz*pz-t*t<72}drops[i*3]=hide?9999:x;drops[i*3+2]=z
        if(drops[i*3+1]<-.3)drops[i*3+1]+=19.3
        if(rain.visible){const x=drops[i*3],y=drops[i*3+1],z=drops[i*3+2];rainPos.set([x,y,z,x+.03,y+.42*speed[i],z],i*6)}
      }
      fallGeo.attributes.position.needsUpdate=true;if(rain.visible)rainGeo.attributes.position.needsUpdate=true
      snow.material.opacity=.95*clamp(state.snowy*1.4,0,1);rain.material.opacity=.42*clamp(state.wet*1.4,0,1)
      if(fast>2)snow.visible=false;else rain.visible=false
    }
    flies.visible=w==='fireflies'||w==='clear'&&state.dark>.8
    if(flies.visible){for(let i=0;i<300;i++){const a=i*2.399,r=8.3+(i*37%100)/100*36;flyPos.set([r*Math.sin(a+.12*Math.sin(time*.3+i)),.5+1.5*Math.abs(Math.sin(time*.23+i*1.3)),r*Math.cos(a+.12*Math.cos(time*.27+i))],i*3)}flyGeo.attributes.position.needsUpdate=true;flies.material.opacity=(w==='fireflies'?.95:.45)*(.7+.3*Math.sin(time*2.1))}

    buildPlot(s);buildValley(s);placeValley(s);drawFrames(s)
    rugDetail(camera);for(const update of lotsDetail)update(camera)
    ghost.material.opacity=.075+.03*Math.sin(time*2.2)
    s.garden.forEach((b,i)=>{
      const t=beds[i],id=b?b.seed+b.at:null
      if(t.id!==id){t.id=id;for(const m of [...t.g.children])scrap(m);if(b)plantModel(t.g,b.seed)}
      if(b){const k=.12+.88*Math.pow(b.grown,.8);t.g.scale.set(k,k*(1+.012*Math.sin(time*1.7+i)),k);t.g.rotation.z=.018*Math.sin(time*1.1+i*2);t.wet.material.opacity=.5*b.water}else t.wet.material.opacity=0
    })
    const over=winner(s.game.cells)
    s.game.cells.forEach((c,i)=>{const m=marks[i],won=over?.line?.includes(i);m.x.visible=!!c&&c===(s.game.pair?.[0]||'Leo');m.o.visible=!!c&&!m.x.visible;m.g.position.y=.775+(won?.03+.02*Math.sin(time*6+i):0);m.g.rotation.y=won?time*1.4:0})
    const tune=s.tune,at=tune&&!tune.over?s.time-tune.at:-1,down=new Set(at>=0?tune.notes.filter(([t,,d])=>at>=t&&at<t+Math.max(.1,d*.9)).map(n=>n[1]):[])
    for(const [m,k] of keys){const on=down.has(m)||m===96&&false;if(on!==k.down)placeKey(k,on)}
    pianoGlow.material.opacity=down.size?.24:.0
    if(down.size&&time-state.noteAt>.42){state.noteAt=time;floatUp('note',{x:solids.piano.x+.1,y:1.4,z:solids.piano.z+(Math.random()-.5)},['#ffd27a','#ff9c8a','#8fe0d2','#c9b2ff'][Math.floor(Math.random()*4)])}
    can.visible=book.visible=pour.visible=false
    for(const [n,p] of Object.entries(s.people)){
      if(p.asleep&&time-state.zedAt>.9){state.zedAt=time;floatUp('zed',{x:p.x+.1,y:p.y+1.55-p.crouch,z:p.z},'#dfe9ff')}
      const op=p.action?.op
      if(op==='water'&&p.action.arrived){
        const h=held(p);can.visible=pour.visible=true;can.position.copy(h);can.rotation.set(-.55,-p.yaw,0,'YXZ')
        const tip=v3(0,.09,-.24).applyEuler(can.rotation).add(h)
        for(let i=0;i<30;i++){const q=((time*1.9+i/30)%1);streamPos.set([tip.x+Math.sin(p.yaw)*q*.08+(i%5-2)*.008,tip.y-q*q*.42,tip.z-Math.cos(p.yaw)*q*.08+(i%3-1)*.008],i*3)}streamGeo.attributes.position.needsUpdate=true
      }
      if(op==='write'||op==='blueprint'&&p.action.arrived){const h=held(p,'left');book.visible=true;book.position.copy(h);book.position.y+=.05;book.rotation.set(.5,-p.yaw,0,'YXZ')}
    }
    state.swish+=dt;parts.net.scale.set(1+.1*Math.sin(state.swish*22)*Math.exp(-state.swish*4),1+.45*Math.exp(-state.swish*4)*Math.abs(Math.sin(state.swish*16)),1)
    // React once to new events. Joining late never replays the backlog.
    const last=s.events.at(-1)?.id||0
    if(state.lastEvent===null||last<state.lastEvent)state.lastEvent=last
    for(const e of s.events)if(e.id>state.lastEvent){
      const p=s.people[e.who]
      if(e.kind==='score'){state.swish=0;burst({x:hoop.x,y:hoop.y-.1,z:hoop.z},36,.8)}
      if(e.kind==='fun'&&p)burst({x:p.x,y:1.7,z:p.z},16,.6)
      if(e.kind==='world')burst({x:plot.x,y:1.3,z:plot.z},110,1.3)
      if(e.kind==='game'&&/won/.test(e.text))burst({x:solids.game.x,y:1.4,z:solids.game.z},70)
      if(e.kind==='gallery'&&p)burst({x:p.x,y:1.9,z:p.z+.3},40)
      if(e.kind==='thanks')for(const n of Object.keys(s.minds).slice(0,8))for(let i=0;i<4;i++)setTimeout(()=>{const q=s.people[n];if(q)floatUp('heart',{x:q.x+(Math.random()-.5)*.5,y:1.7,z:q.z},'#ff8fa3')},i*260)
    }
    state.lastEvent=last
    confetti=confetti.filter(c=>{c.t+=dt;c.vy-=4.6*dt;const k=Math.exp(-dt*1.9);c.vx*=k;c.vz*=k;c.vy=Math.max(-1.25,c.vy);c.x+=c.vx*dt;c.y+=c.vy*dt;c.z+=c.vz*dt;return c.y>.01&&c.t<5})
    confetti.forEach((c,i)=>{dummy.position.set(c.x,c.y,c.z);dummy.rotation.set(c.r+c.t*c.w,c.t*c.w*.7,c.r);dummy.scale.set(c.s,c.s*1.7,1);dummy.updateMatrix();bits.setMatrixAt(i,dummy.matrix);bits.setColorAt(i,c.c)})
    bits.count=confetti.length;if(confetti.length){bits.instanceMatrix.needsUpdate=true;bits.instanceColor.needsUpdate=true}
    for(const f of floats){if(f.t>=2.4)continue;f.t+=dt;if(f.t>=2.4){f.s.visible=false;continue}f.s.position.set(f.p.x+.12*Math.sin(f.k+f.t*2.4),f.p.y+f.t*.42,f.p.z);f.s.material.opacity=Math.min(1,f.t*4,(2.4-f.t)*1.4)}
  }
  let opened=false
  function view(kind,inside,camera){
    opened=!inside&&(kind==='Orbit'||kind==='Live')
    if(camera)dome.position.set(camera.position.x,0,camera.position.z)
    // Labels over the valley only help when the camera is outside.
    for(const g of signs)g.sprite.visible=kind==='Valley'
    pendant.visible=!(kind==='Top');crown.visible=kind!=='Top'
    dome.visible=outside.visible
  }
  function dispose(){wild.dispose();grove.dispose();valleyLand.dispose();for(const m of [valley,valleyShine,live,ghost,bits,whiteKeys,blackKeys,boards])m?.dispose()}
  return {parts,room,outside,fx,wild,furniture,heavens,placeMaps:valleyLand.maps,animate,view,dispose,burst,get busy(){return true}}
}
