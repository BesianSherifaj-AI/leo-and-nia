// A bed has one indexed mesh per planted variety. The simulation supplies the
// fraction grown and the water level. Rebuild only after sowing or harvesting.
import * as T from './vendor/three.module.min.js'
import {material} from './materials.js'
import {workshop} from './joinery-parts.js'

const tau=Math.PI*2,{sin,cos}=Math
const vec=(x,y,z)=>new T.Vector3(x,y,z)
const radial=(a,r,h=0)=>vec(r*cos(a),h,r*sin(a))
export function makePlanter(root,keep){
  const {add,box,rod,finish}=workshop(root,keep)
  const oak=material('teak',{color:0xa5744b,scale:1.66}),metal=material('brass')
  const earth=material('soil',{color:0x523829,scale:.42})
  for(const side of [-1,1]){
    for(let j=0;j<3;j++){
      box(oak,0,.095+j*.159,side*.378,2.06,.155,.039,.004)
      box(oak,side*1.025,.095+j*.159,0,.038,.155,.74,.004)
    }
    box(oak,0,.503,side*.37,2.1,.034,.06,.005)
    box(oak,side*1.021,.503,0,.058,.034,.682,.004)
    for(const sign of [-1,1]){
      box(oak,sign*.981,.248,side*.325,.066,.49,.064,.004)
      for(const y of [.087,.404])rod(metal,[sign*.981,y,side*.396],[sign*.981,y,side*.402],.009,.009,8)
    }
  }
  for(let i=-1;i<=1;i++)box(oak,i*.48,.478,0,.017,.042,.706,.002)
  box(earth,0,.442,0,2.005,.056,.736)
  // Rounded ridges of potting soil and small aggregate, even before sowing.
  const furrows=new T.PlaneGeometry(1.991,.698,52,18).rotateX(-Math.PI/2)
  const p=furrows.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i)
    p.setY(i,.473+.011*Math.abs(Math.sin(z*16))+.004*Math.cos(z*25+x*66)+.003*Math.sin(i*75.69))
  }
  furrows.computeVertexNormals()
  add(earth,furrows)
  const fleck=material('limestone',{color:0xad976d,scale:.36})
  for(let i=0;i<64;i++){
    const x=.98*Math.sin(137.13*i),z=.345*Math.cos(62.7*i),r=.003+.005*(.5+.5*Math.sin(65*i))
    add(i%4?earth:fleck,new T.SphereGeometry(r,5,3),x,.48+.011*Math.abs(Math.sin(z*16)),z)
  }
  finish()
}

// Growth remains continuous in the renderer. Only a change of plant structure needs a new mesh.
export const cropStage=grown=>grown<.22?0:grown<.57?1:grown<.82?2:3
export function cropGeometry(seed,grown=1){
  const stage=cropStage(grown),ripe=stage===3

  const pos=[],colors=[],idx=[],tone=new T.Color()
  let key=seed.length*7919
  const rng=()=>((key=key*16807%2147483647)/2147483647)
  function sheet(m,n,point,color){
    const first=pos.length/3,tint=new T.Color(color)
    for(let j=0;j<=n;j++)for(let i=0;i<=m;i++){
      const [p,k]=point(i/m,j/n)
      pos.push(p.x,p.y,p.z)
      tone.copy(tint).multiplyScalar(k)
      colors.push(tone.r,tone.g,tone.b)
      if(i&&j){
        const b=first+j*(m+1)+i
        idx.push(b-m-2,b-m-1,b,b-m-2,b,b-1)
      }
    }
  }
  function stem(from,to,r,color=0x647333){
    const axis=to.clone().sub(from).normalize()
    const side=axis.clone().cross(vec(0,0,1)).normalize(),front=side.clone().cross(axis)
    sheet(6,1,(u,v)=>{
      const a=u*tau
      return [from.clone().lerp(to,v).addScaledVector(side,cos(a)*r).addScaledVector(front,sin(a)*r),.67+.32*v]
    },color)
  }
  function bulb(p,r,h,color,flutes=0,taper=0){
    sheet(r<.013?5:flutes?16:10,r<.013?4:8,(u,v)=>{
      const a=u*tau,b=(v-.5)*Math.PI,rad=r*cos(b)*(1+flutes*cos(8*a))*(1+taper*sin(b))
      return [p.clone().add(radial(a,rad,h*sin(b))),.64+.43*v+.06*sin(7*a)]
    },color)
  }
  function leaf(p,a,len,width,rise,colour,fold=.17,teeth=0){
    const tint=colour||[0x43551e,0x64772f,0x768940,0x50662b][Math.floor(rng()*4)]
    sheet(width<.01?2:4,width<.01?4:teeth?12:6,(u,t)=>{
      const along=t*len,arch=sin(Math.PI*t),side=u*2-1
      const span=width*(.015+Math.pow(Math.max(0,arch),.73))*(1+teeth*cos(t*6*tau))
      const y=t*rise+len*fold*arch+span*(.29*Math.abs(side)+.12*side*cos(t*4))
      const q=p.clone().add(radial(a,along,y)).add(radial(a+Math.PI/2,side*span))
      return [q,(.57+.42*t)*(u===.5?1.2:1)+.08*side]
    },tint)
  }
  function frill(p,n,len,rise,c){
    for(let j=0;j<n;j++)leaf(p,j*tau/n,len,.19*len,rise,c,.07)
  }
  function sunflower(x,z,h){
    const top=vec(x,h,z)
    stem(vec(x,-.016,z),top,.009)
    for(let j=0;j<7;j++)leaf(vec(x,h*(.21+.097*j),z),j*2.4,.133-j*.006,.05,.01-rng()*.066,0x687836,.29,.04)
    if(stage<2){bulb(top,.024,.037,0x638232);return}
    bulb(top,.044,.049,0x675129)
    for(let j=0;j<31;j++){
      const a=j*2.4,r=.073+rng()*.027
      sheet(4,5,(u,t)=>{
        const b=a+(u-.5)*.37*sin(t*2.96)
        const w=.023+t*r
        return [top.clone().add(vec(w*cos(b),w*sin(b),-.031+.016*sin(t*4)+.015*j/31)),.65+.44*t]
      },j%3===0?0xe39718:0xf7bc32)
    }
    for(let i=0;i<52;i++){
      const a=i*2.4,r=.0053*Math.sqrt(i)
      bulb(top.clone().add(vec(cos(a)*r,sin(a)*r,-.045+r*r*7)),.004,.004,i%3?0x623516:0x935825)
    }
  }
  if(!stage){
    // Cotyledons spread before the crown or fruit develops.
    const n=['carrot','onion','basil','strawberry','potato','tulip'].includes(seed)?9:3
    for(let i=0;i<n;i++){
      const x=(i%3-1)*.142,z=n===9?(Math.floor(i/3)-1)*.18:0
      const tip=vec(x+.02*rng(),.116+.04*rng(),z)
      stem(vec(x,0,z),tip,.005)
      for(const d of [0,Math.PI])leaf(tip,i*2.4+d,.094,.033,.027,0x6f963f,.4)
      leaf(tip,i*2.4+1.5,.05,.018,.079,0x96b857)
    }
    return geometry()
  }
  if(seed==='sunflower'){sunflower(-.088,.116,.95);sunflower(.087,-.108,.76)}
  if(seed==='tomato')for(const x of [-.102,.102]){
    stem(vec(x,0,.051),vec(x,.78,.051),.005,0x926634)
    let start=vec(x,0,0)
    for(let i=0;i<9;i++){
      const a=i*2.4+x*7,p=vec(x+.026*cos(a),.083*(i+1),.024*sin(a))
      stem(start,p,.005);start=p
      const end=p.clone().add(radial(a,.127,.025))
      stem(p,end,.0026)
      for(let j=0;j<6;j++)leaf(p.clone().lerp(end,.28+.13*j),a+(j%2?-1:1)*1.1,.059,.022,-.036*rng(),0,.25,.17)
      if(i%3===0){
        const tie=vec(x,p.y,.051)
        stem(p,tie,.003,0xb89459)
        for(let j=0;j<5;j++)leaf(p.clone().lerp(end,.17*j),a+(j%2?1:-1)*.72,.076,.027,-.032,0,.36,.12)
      }
      if(i%2===1&&stage>=2){
        const q=p.clone().add(radial(a+1.9,.062,-.033))
        stem(p,q,.003);bulb(q,ripe?.042:.027,ripe?.04:.026,ripe?(i>5?0xda6224:0xb53115):0x839739,.045)
        frill(q.clone().add(vec(0,.038,0)),6,.024,-.008,0x556128)
      }
    }
  }
  if(seed==='pumpkin'){
    for(let i=0;i<13;i++)leaf(vec(0,0,0),i*2.4,.18,.077,.05,0,.41,.13)
    if(stage>=2){
      const f=ripe?1:.59
      bulb(vec(.01,.125*f,0),.13*f,.105*f,ripe?0xcb621a:0x708642,.13)
      stem(vec(.01,.22*f,0),vec(-.015,.269*f,.01),.014,0x726238)
    }
  }
  if(seed==='corn')for(let i=0;i<4;i++){
    const x=i%2?.1:-.1,z=i<2?.14:-.14,h=.69+.23*rng(),p=vec(x,h,z)
    stem(vec(x,0,z),p,.01)
    for(let j=0;j<9;j++)leaf(vec(x,.1+j*h*.087,z),j*2.4,.176,.022,.124*rng(),0x748435,.54)
    if(stage>=2)bulb(vec(x+.026,h*.54,z),.033,.109,0x97a039)
    if(stage>=2)for(let j=0;j<7;j++)stem(p,p.clone().add(radial(j,.035,.082*rng())),.002,0xd8af5c)
  }
  if(seed==='lavender')for(let i=0;i<28;i++){
    const a=i*2.4,p=radial(a,.155*rng(),.25+.19*rng())
    stem(radial(a,.065),p,.0019,0x6e8051)
    for(let j=0;j<8;j++)leaf(p.clone().multiplyScalar(.23+.067*j),j*2.4,.044,.006,.064,0x687e59)
    if(stage>=2)for(let j=0;j<7;j++)bulb(p.clone().add(radial(j,.007,j*.012)),.009,.012,j%3?0x80549e:0xa283b8)
  }
  for(let i=0;i<9;i++){
    const x=(i%3-1)*.137,z=(Math.floor(i/3)-1)*.197,p=vec(x,0,z)
    if(seed==='onion'||seed==='carrot'){
      const carrot=seed==='carrot'
      if(stage>=2)bulb(p,carrot?.026:.038,carrot?.083:.042,carrot?0xd56d27:i%2?0x963952:0xdbc181,0,carrot?.49:0)
      for(let j=0;j<6;j++){
        const a=j*2.4,q=p.clone().add(radial(a,.05,.135+rng()*.13))
        if(carrot){
          stem(p,q,.002)
          for(let k=0;k<6;k++)leaf(p.clone().lerp(q,.46+.09*k),a+(k%2?1:-1),.031,.007,.025,0,.17,.15)
        }else leaf(p,a,.069,.009,.18+rng()*.133,0x798954,.5)
      }
    }
    if(seed==='basil'||seed==='potato'||seed==='strawberry'){
      const berry=seed==='strawberry',h=(berry?.072:.15)+rng()*.079
      const top=vec(x,h,z)
      stem(p,top,.003)
      for(let j=0;j<9;j++)leaf(p.clone().lerp(top,.27+j*.087),j*2.4+i,.068,.033,.016-rng()*.043,seed==='basil'?0x5c842e:0,.41,berry?.12:0)
      if(berry&&stage>=2){
        const q=vec(x+.026,.052,z-.052)
        stem(top,q,.002);bulb(q,.027,.033,ripe?0xc83227:0xb3bb76,.02,.33)
        frill(vec(q.x,.081,q.z),6,.02,-.004,0x5c7733)
      }else if(stage>=2&&seed==='potato'&&i%2)frill(top,5,.019,.005,0xe6d9e7)
    }
    if(seed==='tulip'){
      const h=.26+rng()*.2,top=vec(x,h,z)
      stem(p,top,.004)
      for(let j=0;j<4;j++)leaf(p,j*2.4,.085,.018,.16+rng()*.11,0x597447,.36)
      if(stage>=2)for(let j=0;j<6;j++)leaf(top,j*tau/6,.021,.026,.084,[0xc65438,0xe0a62a,0xb85271][i%3],.13)
    }
  }
  return geometry()
  function geometry(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(idx);g.computeVertexNormals()
    return g
  }
}
