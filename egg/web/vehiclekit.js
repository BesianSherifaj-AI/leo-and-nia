// Trim follows the dimensions of the saved primitives. No change to grip,
// seat, steering, travel, or the pivots used for rolling and spinning.
import * as T from './vendor/three.module.min.js'
import {easedBox,joinPieces} from './masonry.js'
import {workshopPart} from './machineview.js'
const pi=Math.PI,half=pi/2,brite=0xf1e7d7,black=0x25282b,steel=0xb7bab7,grey=0x555c5f
function fitting(name){
  const list=[],add=(g,c)=>list.push([g,c])
  const box=(w,h,d,x,y,z,r,c)=>add(easedBox(w,h,d,r).translate(x,y,z),c)
  if(name==='wheel'){
    const g=workshopPart('wheel',{ports:{}})
    // Keep the chosen sidewall paint independently of the machined hub.
    const tire=[],hub=[],color=g.attributes.color
    for(let j=0;j<g.index.count;j+=3){
      const a=g.index.array[j],v=g.attributes.position
      const bucket=Math.hypot(v.getY(a),v.getZ(a))>.327&&color.getX(a)<.08?tire:hub
      bucket.push(a,g.index.array[j+1],g.index.array[j+2])
    }
    const paint=g.clone();paint.setIndex(tire);paint.deleteAttribute('color')
    g.setIndex(hub)
    return [[paint],[g,0xffffff]]
  }
  if(name==='rotor'){
    for(let j=0;j<3;j++)add(easedBox(.117,.23,.445,.052).translate(0,0,.267).rotateZ(.35).rotateY(j*pi*2/3))
    add(new T.CylinderGeometry(.073,.106,.94,20),grey)
    add(new T.CylinderGeometry(.056,.056,.07,8).translate(0,.458,0),steel)
  }else if(name==='steering'){
    add(new T.TorusGeometry(.436,.064,10,40))
    for(let i=0;i<3;i++)add(easedBox(.337,.074,.049,.017).translate(.241,0,0).rotateZ(i*2*pi/3),steel)
    add(new T.CylinderGeometry(.108,.111,.21,24).rotateX(half),black)
  }else if(name==='propeller'){
    for(const s of [-1,1]){
      add(new T.SphereGeometry(.5,16,10).scale(.718,.474,.347).rotateY(s*.46).translate(0,s*.252,0))
      box(.464,.026,.238,0,.454*s,0,.013,0xe4b754)
    }
    add(new T.CylinderGeometry(.412,.409,.972,22).rotateX(half).scale(1,.117,1),steel)
  }else if(name==='wing'){
    const shape=new T.Shape()
    shape.moveTo(-.495,0);shape.bezierCurveTo(-.495,.56,-.185,.684,.495,-.15)
    shape.bezierCurveTo(.39,-.256,-.495,-.819,-.495,0)
    add(new T.ExtrudeGeometry(shape,{depth:.978,bevelEnabled:true,bevelSize:.005,bevelThickness:.011,bevelSegments:2}).translate(0,0,-.489).rotateY(-half))
    for(const s of [-1,1])box(.018,.51,.563,.443*s,.056,-.104,.008,brite)
  }else if(name==='hull'){
    const pts=[[.004,-.5],[.27,-.477],[.419,-.431],[.481,-.377],[.5,-.26],[.481,-.09],[.365,.226],[.16,.445],[.09,.49],[.003,.5]]
    add(new T.LatheGeometry(pts.map(p=>new T.Vector2(...p)),36).rotateX(half))
    for(let i=0;i<3;i++)add(new T.TorusGeometry(.443+.018*i,.012,6,36).translate(0,0,-.413+.015*i),grey)
    for(const s of [-1,1]){
      box(.027,.108,.35,s*.452,.04,-.058,.006,0xb43a22)
      add(new T.TorusGeometry(.134,.024,7,24).rotateY(half).scale(1,1,.211).translate(.441*s,.105,-.123),steel)
    }
    add(new T.CylinderGeometry(.118,.179,.088,24).rotateX(-half).translate(0,0,-.456),grey)
  }else if(name==='body'||name==='hood'){
    box(.99,.99,.994,0,0,0,.131)
    if(name==='body'){
      box(.965,.154,.995,0,-.33,0,.047,black)
      for(const s of [-1,1]){
        box(.91,.102,.043,0,-.18,s*.478,.023,steel)
        box(.04,.05,.81,.479*s,.184,0,.019,0x8c3125)
        box(.124,.18,.029,.354*s,.121,.482,.019,0x9c291a)
      }
      box(.456,.414,.063,0,.074,-.468,.047,black)
      for(let j=-4;j<=4;j++)box(.016,.324,.028,j*.046,.074,-.488,.007,steel)
    }else{
      for(const s of [-1,1])for(let j=-2;j<=2;j++)box(.169,.036,.027,.292*s,.495,.067*j,.012,black)
      box(.017,.044,.766,.497,0,.008,steel)
    }
  }else if(name==='seat'||name==='back'){
    box(.968,.946,.927,0,0,0,.169)
    for(const s of [-1,1])box(.144,.919,.965,s*.424,0,0,.071)
    for(let j=-2;j<=2;j++)box(.019,.959,.932,.123*j,0,0,.009,0x463228)
    for(const s of [-1,1])box(.013,.957,.936,.331*s,0,0,.006,0x987354)
  }else if(name==='lamp'){
    add(new T.SphereGeometry(.484,24,16))
    add(new T.TorusGeometry(.422,.065,8,28).translate(0,0,-.117),steel)
    add(new T.TorusGeometry(.317,.018,6,28).translate(0,0,-.347),grey)
  }else if(name==='robot'){
    box(.978,.974,.963,0,0,0,.106)
    box(.778,.456,.06,0,.11,-.462,.029,black)
    for(let j=-3;j<=3;j++)box(.066,.04,.027,j*.093,-.264,-.48,.013,grey)
    for(const s of [-1,1])box(.051,.576,.51,.467*s,0,0,.023,grey)
  }else box(1,1,1,0,0,0,.054)
  const a=list.filter(q=>q[1]==null),b=list.filter(q=>q[1]!=null)
  return [[joinPieces(a)],...(b.length?[[joinPieces(b),0xffffff]]:[])]
}
export function vehicleKit(keep){
  const cache=new Map(),mat=keep(new T.MeshStandardMaterial({vertexColors:true,roughness:.38,metalness:.38}))
  mat.userData.shared=true
  return (p,t)=>{
    const car=t.does?.includes('drive'),plane=t.does?.includes('fly')
    let name
    if(p.shape==='wheel'&&p.size[1]<Math.min(p.size[0],p.size[2])*.5)name=p.name==='rotor'?'rotor':null
    else if(p.shape==='wheel'&&p.moves==='roll')name='wheel'
    else if(p.shape==='ring'&&p.name==='steering wheel')name='steering'
    else if(p.shape==='box'){
      name=car&&['wing','tail','body','hood','seat','back','propeller','head'].includes(p.name)?p.name:'box'
      if(name==='tail')name='wing'
      if(name==='head'||name==='body'&&t.size!=='ride')name='robot'
    }else if(p.shape==='tube'&&plane&&p.name==='body')name='hull'
    else if(p.shape==='ball'&&p.glow&&car)name='lamp'
    if(!name)return
    if(!cache.has(name))cache.set(name,fitting(name).map(([geometry,c])=>{
      keep(geometry);geometry.userData.shared=true
      return {geometry,material:c?mat:{name:'paint'}}
    }))
    return cache.get(name)
  }
}

export function vehicleMounts(parent,t){
  if(!t.does?.includes('drive'))return
  const parts=t.parts.slice(0,t.done??t.parts.length),base=parts.find(p=>p.name==='body')
  if(!base)return
  if(t.done!=null&&t.done<t.parts.length)return
  const rods=[]
  function brace(a,b,r,c){
    const v=new T.Vector3(...a),w=new T.Vector3(...b),d=w.clone().sub(v)
    if(!d.lengthSq())return
    const g=new T.CylinderGeometry(r,r,d.length(),10)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()))
    rods.push([g.translate(...v.lerp(w,.5).sub(new T.Vector3(5,0,5)).toArray()),c])
  }
  for(const p of parts){
    if(p.moves==='roll'){
      const [x,y,z]=p.at
      const a=[base.at[0]+(x-base.at[0])*.55,y,z]
      brace(p.at,a,.152,steel)
      const top=[base.at[0]+(x-base.at[0])*.79,base.at[1],z]
      brace(a,top,.124,black)
      for(let i=1;i<=4;i++)brace(a.map((v,j)=>v+(top[j]-v)*i/7),a.map((v,j)=>v+(top[j]-v)*(i+.28)/7),.158,steel)
      for(const s of [-1,1])brace(a,[base.at[0],base.at[1],z+s*.45],.086,grey)
    }
    if(p.name==='propeller')brace(p.at,[base.at[0],base.at[1],base.at[2]],.183,steel)
    if(p.name==='seat'&&t.does.includes('fly'))brace(p.at,base.at,.421,grey)
    if(p.name==='steering wheel')brace(p.at,[p.at[0],base.at[1],p.at[2]-.75],.087,grey)
  }
  // The caller immediately merges stationary untextured meshes.
  for(const [geo,c] of rods){
    const m=new T.Mesh(geo,new T.MeshStandardMaterial({color:c}))
    parent.add(m)
  }
}
