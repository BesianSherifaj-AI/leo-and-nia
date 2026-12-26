import * as T from './vendor/three.module.min.js'
import {material} from './materials.js'
import {mergeGeometries} from './vendor/BufferGeometryUtils.js'
import {workshop} from './joinery-parts.js'
import {makers,landmarks} from './places.js'

const {sin,cos,PI}=Math,tau=2*PI

function paintedOak(c,w,h){
  let seed=317
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  c.fillStyle='#c49867';c.fillRect(0,0,w,h)
  const knots=[[76,121,12],[293,29,6],[439,64,8]]
  for(let i=0;i<176;i++){
    const y=rand()*h,offset=rand()*4
    c.beginPath()
    for(let x=0;x<=w+15;x+=15){
      let v=y+2*sin(x*.024+y*.03)+.9*cos(y*.04+x*.05)+.4*sin(x*.19+offset)
      for(const [a,b,r] of knots)if(Math.abs(x-a)<77&&Math.abs(y-b)<40)v+=Math.sign(y-b)*r*Math.exp(-(((y-b)/17)**2+((x-a)/31)**2))
      c.lineTo(x,v)
    }
    c.lineWidth=.31+rand()*.76
    c.strokeStyle=rand()<.63?'rgba(82,42,13,.14)':'rgba(255,244,212,.35)'
    c.stroke()
  }
  for(const [x,y,r] of knots){
    c.beginPath();c.ellipse(x,y,r,r*.47,.13,0,tau);c.fillStyle='#714324ad';c.fill()
    c.strokeStyle='#5c351f97';c.lineWidth=1.8;c.stroke()
  }
  // Draw the lettering with a round brush. The two coats leave a fine pale lip.
  const build=new Path2D('M74 112L78 46 M77 47C122 38 120 72 79 76 C126 68 125 118 74 112 M127 69Q121 118 139 112Q155 111 155 70L154 112 M173 71L171 111 M174 52L174 53 M194 45L190 111 M241 44L239 112 M240 78C204 47 194 131 232 107L239 99')
  const here=new Path2D('M276 44L272 111 M274 87C294 56 308 65 302 110 M323 91Q356 88 351 76C342 55 311 80 324 106 Q336 119 349 105 M369 70L367 112 M369 88Q378 63 392 70 M404 91Q436 87 432 76C423 55 391 80 405 106 Q416 119 433 105')
  c.lineWidth=9;c.lineCap='round';c.lineJoin='round'
  for(const [word,offset] of [[build,-6],[here,6]]){
    c.save();c.translate(offset,1.8);c.strokeStyle='#e2bd87';c.stroke(word)
    c.translate(0,-1.8);c.strokeStyle='#2d372e';c.stroke(word);c.restore()
  }
  for(let i=0;i<800;i++){
    c.fillStyle=i%2?'#ffe6ac36':'#3d1d091c';c.fillRect(rand()*w,rand()*h,rand()*4,.5+rand())
  }
}

function sign(site,make){
  const {group,box,cyl,mesh,keep,texture,bake}=make
  const stake=group(site,makers.x+makers.half+.6,0,makers.z)
  stake.rotation.y=PI/2
  const upright=group(stake,0,.44,0),post=workshop(upright,keep)
  upright.rotation.z=PI/2
  post.box(material('oak',{color:0x926338,wear:.46}),0,0,0,.95,.101,.103,.006)
  post.finish()
  const bracket=group(stake)
  box(bracket,0x554d40,0,.075,0,.11,.17,.114)
  box(bracket,0x5e5647,0,.844,0,.113,.044,.116)
  const map=texture(512,160,paintedOak)
  const face=keep(new T.MeshStandardMaterial({map,roughness:.83}))
  const contour=[[-.633,-.186],[-.377,-.193],[.12,-.19],[.63,-.19],[.641,-.177],[.64,.18],[.621,.19],[-.63,.187],[-.641,.163],[-.642,-.169]]
  const shape=new T.Shape(contour.map(p=>new T.Vector2(...p)))
  const board=new T.ExtrudeGeometry(shape,{depth:.093,bevelSegments:2,bevelThickness:.009,bevelSize:.009})
  mesh(bracket,board,0x85542c,0,1.05,-.0465)
  const faces=[]
  for(const d of [-1,1]){
    const faceplate=new T.ShapeGeometry(shape),p=faceplate.attributes.position
    for(let i=0;i<p.count;i++)faceplate.attributes.uv.setXY(i,.5+p.getX(i)/1.3,.5+p.getY(i)/.4)
    faces.push(faceplate.rotateY(d<0?PI:0).translate(0,1.05,d*.0568))
    for(const x of [-.567,.567]){
      const dark=cyl(bracket,0x66442e,x,1.056,d*.057,.022,.021,.002,16);dark.rotation.x=PI/2
      const head=cyl(bracket,0x474642,x,1.056,d*.06,.015,.015,.009,12);head.rotation.x=PI/2
      box(bracket,0x272923,x,1.056,d*.065,.019,.003,.002).rotation.z=x
    }
  }
  mesh(stake,mergeGeometries(faces),face,0,0,0,false)
  bake(bracket)
}

function canopy(inner,make){
  const {group,keep}=make
  const roof=group(inner,0,3.16,-4.2),metal=group(roof),oak=material('oak',{color:0xa87d51,wear:.3})
  roof.rotation.x=.16
  const pillars=group(inner,0,1.535,-4.45),wood=workshop(roof,keep),supports=workshop(pillars,keep)
  pillars.rotation.z=PI/2
  const sheet=workshop(metal,keep),steel=material('steel',{color:0x68736d,wear:.42})
  for(const x of [-2.2,2.2]){
    supports.box(oak,0,-x,0,3.10,.121,.122,.007)
    supports.box(oak,-1.456,-x,0,.16,.144,.144,.005)
    for(const end of [-1,1])supports.rod(oak,[1.235,-x,0],[1.533-end*.06,-x,end*.33],.038,.038,8)
  }
  supports.finish()
  for(let i=0;i<8;i++)wood.box(oak,0,-.005,(i-3.5)*.152,4.85,.037,.149,.003)
  for(const x of [-2.2,-1.10,0,1.10,2.2])wood.box(oak,x,-.068,0,.093,.092,1.225,.004)
  wood.box(oak,0,-.096,-.231,4.811,.103,.102,.005)
  wood.finish()
  sheet.box(steel,0,.022,0,4.9,.015,1.25)
  for(let i=-6;i<=6;i++){
    const x=i*.407
    sheet.box(steel,x,.043,0,.011,.032,1.25)
    sheet.box(steel,x,.06,0,.018,.005,1.25)
  }
  for(const d of [-1,1]){
    sheet.box(steel,0,.002,d*.621,4.9,.058,.012)
    sheet.box(steel,d*2.445,.004,0,.011,.055,1.23)
    sheet.rod(steel,[-2.451,-.026,d*.626],[2.451,-.026,d*.626],.007,.007,8)
  }
  sheet.finish()
  metal.children[0].castShadow=false
}

export function fixtures(site,inner,make){
  sign(site,make)
  canopy(inner,make)
}

// All cloth, bound straw and coiled cane start as regular grids. Curve them in
// place, keeping the cloth's UVs fixed to the weave even where a corner lifts.
function drape(cols,rows,point,count=1,textured=false){
  const g=new T.BufferGeometry(),n=(cols+1)*(rows+1)*count
  const p=new T.BufferAttribute(new Float32Array(3*n),3),index=new Uint16Array(cols*rows*6*count)
  const uv=textured?new T.BufferAttribute(new Float32Array(2*n),2):null
  let a=0,k=0
  for(let t=0;t<count;t++)for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++,a++){
    p.setXYZ(a,...point(i/cols,j/rows,t));uv?.setXY(a,i/cols,1-j/rows)
    if(i&&j){
      const b=a-cols-1
      index[k++]=b-1;index[k++]=a-1;index[k++]=b
      index[k++]=b;index[k++]=a-1;index[k++]=a
    }
  }
  g.setAttribute('position',p);g.setIndex(new T.BufferAttribute(index,1))
  if(uv)g.setAttribute('uv',uv)
  g.computeVertexNormals()
  return g
}

function clothPoint(u,v){
  const x=2*u-1,z=1.5*v-.75
  const edge=Math.max(x**6,(z/.75)**6)
  const crease=sin(16*x+4*cos(6*z))*sin(z*9+4)+.49*cos(37*z+6*x)
  const lift=.055*Math.exp(-((x+.84)**2+(z-.635)**2)*61)
  const y=-.008+.002*crease+edge*(.006+.008*crease)+lift
  return [x+.013*edge*sin(z*23),y,z+.012*edge*cos(x*17)]
}

function basket(g,make){
  const {mesh,box,group,pipe,cyl}=make
  const body=group(g,.6,-.009,.3)
  const cane=[0x9c6035,0xbf8446,0xb67a40,0xc48953,0xa96f35]
  function hoop(h,rad,tint,wave=0){
    mesh(body,drape(80,wave?3:5,(u,v)=>{
      const a=tau*u,b=wave?(v-.5)*PI:tau*v
      const r=.206+h*.178+rad*cos(b)+wave*cos(16*a)
      return [r*cos(a),h+rad*sin(b),r*.70*sin(a)]
    }),tint)
  }
  mesh(body,drape(48,1,(u,v)=>{
    const r=.201+.042*v
    return [r*cos(tau*u),v*.245,r*.70*sin(tau*u)]
  }),0x71412a)
  for(let i=0;i<32;i++){
    const a=tau*i/32
    const rib=cyl(body,cane[i%5],.227*cos(a),.128,.159*sin(a),.006,.005,.267,6)
    rib.rotation.set(.124*sin(a),0,-.18*cos(a))
  }
  for(let i=0;i<14;i++)hoop(.017+i*.0141,.0071,cane[i%5],i%2?.006:-.006)
  hoop(.01,.011,0x985d33)
  hoop(.236,.012,0x9a653b)
  // Folded lining peeks out beneath two willow lids.
  function lining(u,t,seam){
    const a=-tau*u,r=.263+.016*t+.008*sin(25*a)*t+seam
    const hem=.061+.011*sin(11*a)+.008*sin(31*a)+.044*Math.max(sin(a+.72),0)**8
    return [r*cos(a),.263-hem*t,r*.7*sin(a)]
  }
  mesh(body,drape(112,2,(u,v)=>lining(u,v,0)),0xe5d4ad)
  for(const v of [.76,.86])mesh(body,drape(112,1,(u,w)=>lining(u,v+w*.048,.001)),0x96332b)
  hoop(.26,.013,0x8f592f)
  hoop(.28,.012,0xc39153)
  mesh(body,drape(40,5,(u,v)=>{
    const a=-tau*u,r=(.251*v)
    return [r*cos(a),.28+.023*(1-v*v)+.002*cos(53*v),r*.7*sin(a)]
  }),0xb47d44)
  for(let i=-13;i<=13;i++){
    const z=i*.012
    mesh(body,drape(32,2,(u,v)=>{
      const t=z+(v-.5)*.012,x=(u-.5)*.496*Math.sqrt(1-(t/.176)**2)
      const y=.282+.023*(1-(x/.251)**2-(t/.176)**2)+.003*sin(PI*v)+.003*cos(218*x+PI*i)
      return [x,y,t]
    }),cane[(i+15)%5])
  }
  pipe(body,0x65452e,.005,[[-.256,.286,0],[-.11,.304,0],[0,.309,0],[.11,.304,0],[.256,.286,0]],16)
  for(const s of [-1,1]){
    box(body,0x73402b,0,.262,.192*s,.043,.095,.01)
    box(body,0xbe9354,0,.246,.199*s,.038,.023,.008)
    for(let i=0;i<2;i++){
      const pts=[]
      for(let j=0;j<=12;j++){
        const a=PI*j/12
        pts.push([.26*cos(a),.246+sin(a)*.305,s*(.004+i*.007)])
      }
      pipe(body,cane[i+2],.008,pts,24)
    }
  }
}

function mug(g,make,x,z,angle,glaze){
  const h=clothPoint((x+1)/2,z/1.5+.5)[1]-.001
  const cup=make.group(g,x,h,z);cup.rotation.y=angle
  const points=[[0,0],[.039,0],[.042,.007],[.048,.096],[.047,.1],[.044,.1],[.041,.084],[.038,.018],[0,.017]]
  make.mesh(cup,new T.LatheGeometry(points.map(p=>new T.Vector2(...p)),24),glaze)
  make.mesh(cup,new T.TorusGeometry(.046,.0031,5,24),0x303a38,0,.1,0).rotation.x=PI/2
  make.cyl(cup,0x4e301d,0,.085,0,.042,.042,.003,24)
  make.pipe(cup,glaze,.007,[[.044,.083,0],[.073,.082,0],[.078,.054,0],[.066,.031,0],[.04,.028,0]],14)
}

export function picnic(site,make,cloth){
  const {group,mesh,bake}=make
  const spot=group(site,landmarks.hilltop.x,0,landmarks.hilltop.z)
  mesh(spot,drape(56,42,clothPoint,1,true),cloth,0,0,0,false)
  const things=group(spot)
  for(const side of [0,1]){
    mesh(things,drape(90,1,(u,v)=>{
      const [x,y,z]=clothPoint(side?u:1-u,side)
      return [x,y-v*.009,z+(side-.5)*.003*v]
    }),0xb4966a)
    const ends=Array.from({length:96},(_,i)=>clothPoint(side,i/96))
    mesh(things,drape(1,3,(u,v,i)=>{
      const [x,y,z]=ends[i],w=(.0039+.001*cos(i*13))*(1-.54*v*v)
      return [x+(side-.5)*v*(.083+.019*sin(i*41)+.012*cos(i*13)),y*(1-v)-v*.013+.004*sin(v*PI+i),z+(u-.5)*(side?-2:2)*w+.009*cos(11*i)*v]
    },ends.length),0xe4ceab)
  }
  basket(things,make)
  mug(things,make,.121,.31,-1.27,0x3e5f5e)
  mug(things,make,-.075,.183,-2.83,0xe1d8bc)
  bake(things)
}
