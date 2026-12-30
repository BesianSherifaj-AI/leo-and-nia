// One vertex-colour batch per finish. Only keys, hammers and pedals move.
// The note map is shared with the worker and the hand rig.
import * as T from './vendor/three.module.min.js'
import {nextTask} from './picture-tasks.js'
import {layouts,placement,pianoStool} from './fingering.js'
import {musicianSeat} from './motion/props.js'

const pi=Math.PI,up=new T.Vector3(0,1,0)
const ebony=0x211c1a,ivory=0xeee5d2,brass=0xbb8c47,silver=0xbab6ae,walnut=0x855134,dark=0x56301c,red=0x872729
const group=parent=>{const g=new T.Group();parent.add(g);return g}

// A small repeating quarter-sawn veneer, shared by all timber surfaces.
function finishes(keep){
  const w=256,h=128,data=new Uint8Array(w*h*4)
  let seed=419
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5
  const rings=Array.from({length:h},noise)
  for(let i=0;i<w;i++){
    const x=i*2*pi/w
    for(let j=0;j<h;j++){
      const v=j+3*Math.sin(x+j*.08)+1.6*Math.sin(2*x-j*.055)+.6*Math.sin(4*x+j*.1)
      const y=Math.floor(v),r=rings[y&127]*(y+1-v)+rings[(y+1)&127]*(v-y)
      const a=Math.min(255,190+52*r+17*Math.sin(v*.39)+10*Math.sin(v*1.4)+noise()*27)
      data.set([a,a,a,255],(i+j*w)*4)
    }
  }
  const map=keep(new T.DataTexture(data,w,h))
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true
  const finish=(roughness,metalness=0,other={})=>keep(new T.MeshStandardMaterial({roughness,metalness,vertexColors:true,...other}))
  return {wood:finish(.34,0,{map}),satin:finish(.53),metal:finish(.3,.48),keys:finish(.29)}
}

// Bake static trim directly into typed attributes rather than leaving a scene
// graph with a node for each tuning pin, lug, key guide or stretcher.
function builder(root,mats,keep){
  const chunks={},v=new T.Vector3(),q=new T.Quaternion(),n=new T.Vector3(),c=new T.Color()
  const cube=new T.BoxGeometry(),edge=moulding(.015,.042,.036,.63),tube=new T.CylinderGeometry(1,1,1,8),disc=new T.CylinderGeometry(1,1,1,32)
  function add(kind,geo,color,x,y,z,a=1,b=1,d=1,rot=null){
    // Sight records mesh identities at setup. Keep them stable while filling batches.
    if(!chunks[kind]){
      const mesh=new T.Mesh(keep(new T.BufferGeometry()),mats[kind])
      mesh.visible=false;mesh.castShadow=mesh.receiveShadow=true;root.add(mesh)
      chunks[kind]={mesh,p:[],n:[],c:[],u:[],i:[]}
    }
    const chunk=chunks[kind]
    const start=chunk.p.length/3,{position,normal}=geo.attributes
    c.setHex(color)
    if(rot?.isQuaternion)q.copy(rot)
    else q.setFromEuler(new T.Euler(...(rot||[0,0,0])))
    for(let k=0;k<position.count;k++){
      v.fromBufferAttribute(position,k);v.set(v.x*a,v.y*b,v.z*d).applyQuaternion(q)
      n.fromBufferAttribute(normal,k);n.set(n.x/a,n.y/b,n.z/d).normalize().applyQuaternion(q)
      chunk.p.push(v.x+x,v.y+y,v.z+z);chunk.n.push(n.x,n.y,n.z)
      const shade=geo.attributes.color?.getX(k)??1
      const ao=shade*(kind==='wood'&&b>.3?(.79+.21*(position.getY(k)+.5)):1)
      chunk.c.push(c.r*ao,c.g*ao,c.b*ao)
      if(kind==='wood'){
        const horizontal=a>=b
        chunk.u.push((horizontal?v.x:v.y)+v.z+x,(horizontal?v.y:v.x)*3+v.z*2+y)
      }
    }
    if(geo.index)for(const k of geo.index.array)chunk.i.push(start+k)
    else for(let k=0;k<position.count;k++)chunk.i.push(start+k)
  }
  function box(color,x,y,z,a,b,d,kind='satin',rot){add(kind,kind==='wood'&&a+b+d>.4?edge:cube,color,x,y,z,a,b,d,rot)}
  function rod(color,p1,p2,r,kind='metal',smooth=false){
    const a=new T.Vector3(...p1),b=new T.Vector3(...p2),axis=b.clone().sub(a),mid=a.add(b).multiplyScalar(.5)
    const length=axis.length()
    add(kind,smooth?disc:tube,color,mid.x,mid.y,mid.z,r,length,r,new T.Quaternion().setFromUnitVectors(up,axis.normalize()))
  }
  function slab(shape,z,depth,col,kind='wood',bevel=.002){
    const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:!!bevel,bevelThickness:bevel,bevelSize:bevel,bevelSegments:1,curveSegments:8})
    add(kind,g,col,0,0,z);g.dispose()
  }
  function* finish(){
    for(const a of Object.values(chunks)){
      const g=a.mesh.geometry
      for(const [name,data] of [['position',a.p],['normal',a.n],['color',a.c],['uv',a.u]])if(data.length){g.setAttribute(name,new T.Float32BufferAttribute(data,name==='uv'?2:3));yield}
      g.setIndex(a.i)
      a.mesh.visible=true
      yield
    }
    cube.dispose();tube.dispose();disc.dispose();edge.dispose()
  }
  return {box,rod,slab,finish,add}
}

// A small bevel breaks up straight highlights even in the eye camera.
// The recess at the back of a key receives less ambient light than its lip.
function moulding(width,height,depth,back){
  const g=new T.BoxGeometry(1,1,1,3,3,3),{position:p,normal:n}=g.attributes
  const colours=[],r=[width,height,depth]
  for(let i=0;i<p.count;i++){
    const a=[p.getX(i),p.getY(i),p.getZ(i)],normal=new T.Vector3()
    const corner=a.filter(x=>Math.abs(x)>.45).length
    for(let j=0;j<3;j++){
      const edge=Math.abs(a[j])>.45,sign=Math.sign(a[j])
      normal.setComponent(j,edge?sign:0)
      a[j]=sign*(.5-r[j]+(edge?r[j]/Math.sqrt(corner):0))
    }
    normal.normalize()
    const value=(.67+.33*(a[2]+.5))*(a[1]>0?1:back)*(normal.y<0?.68:1)
    colours.push(value,value,value)
    p.setXYZ(i,...a);n.setXYZ(i,normal.x,normal.y,normal.z)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colours,3))
  return g
}

// One instanced draw for both key colours. Presses rotate about a pivot behind
// the fallboard. The physical top at rest is given by layouts[id].notes.
function keyboard(root,id,mats,keep){
  const l=layouts[id],piano=id==='piano',acc=id==='accordion',count=l.max-l.min+1
  const geo=keep(moulding(.045,.047,.009,.74)),keys=keep(new T.InstancedMesh(geo,mats.keys,count))
  const hammers=piano&&keep(new T.InstancedMesh(keep(moulding(.12,.27,.21,.46)),mats.keys,count))
  const pedals=piano&&keep(new T.InstancedMesh(keep(moulding(.21,.23,.078,.87)),mats.metal,3))
  keys.receiveShadow=keys.castShadow=true;root.add(keys)
  if(piano){root.add(hammers,pedals);hammers.castShadow=true}
  const dummy=new T.Object3D(),prev=new Map(),color=new T.Color()
  function stamp(mesh,i,c,x,y,z,w,h,d,rot=0){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(rot,0,0);dummy.updateMatrix()
    if(c)mesh.setColorAt(i,color.setHex(c))
    mesh.setMatrixAt(i,dummy.matrix);mesh.instanceMatrix.needsUpdate=true
  }
  function update(active,pedal=false){
    for(let m=l.min;m<=l.max;m++){
      const i=m-l.min,age=active?.get(m),on=age!=null,hit=on&&age<.06
      const state=(on?1:0)+(hit?2:0)
      if(prev.get(m)===state)continue
      const init=!prev.has(m);prev.set(m,state)
      const {at:[x,y,z],black:b}=l.notes[m][0],size=l.step*(b?.56:.958),c=init&&(b?0x171514:ivory)
      if(acc)stamp(keys,i,c,b?.188:.202,y,z-.006-(on?.006:0),b?.053:.087,size,.012)
      else{
        const len=(b?.094:.15)*(piano?1:.84),depth=piano?.112:.006
        const thick=b?.018:.022
        // Keep the contact point 9 mm below rest on both key lengths.
        const center=depth+len/2,travel=.009-(z-center)*.063
        stamp(keys,i,c,x,y-thick/2-(on?travel:0),center,size,thick,len,on?.063:0)
      }
      if(piano)stamp(hammers,i,init&&[0xddc197,0xe2c395,0xe7c99d,0xe1c296][i%4],(i-43.5)*.0148,1.028+(hit?.009:0),hit?-.102:-.067,.0128,.032,.053,hit?-.34:-.25)
    }
    if(piano&&prev.get('pedal')!==pedal){
      for(let j=0;j<3;j++)stamp(pedals,j,brass,(j-1)*.076,.071-(pedal&&j===2?.009:0),.113,.032,.014,.116,pedal&&j===2?.17:.05)
      prev.set('pedal',pedal)
    }
  }
  update()
  return update
}
// The seat top is also an IK landmark. Round the cushion inward, retaining the exact height.
function upholsteredSeat(box,rod,add,z,w){
  musicianSeat((color,x,y,at,a,h,d,kind)=>{
    if(kind==='wood')return box(color,x,y,at,a,h,d,kind)
    const seat=moulding(.025,.24,.059,.74)
    add('satin',seat,0x482f26,x,y,at,a,h,d)
    seat.dispose()
    for(const side of [-1,1]){
      const x1=side*(a/2-.003),z1=at+side*(d/2-.003)
      rod(0x865c43,[-a/2+.017,y,z1],[a/2-.017,y,z1],.0027,'satin')
      rod(0x865c43,[x1,y,at-d/2+.02],[x1,y,at+d/2-.02],.0027,'satin')
      box(0x6b422c,side*(a/2-.055),.148,at,.03,.034,.232,'wood')
      for(const j of [-1,1])box(brass,side*(a/2-.055),.021,at+j*.108,.046,.028,.046,'metal')
    }
  },z,w)
}
function* upright({box,rod,add}){
  upholsteredSeat(box,rod,add,pianoStool.depth,pianoStool.width)
  const timber=(...args)=>box(...args,'wood')
  // Case, floating lower panel, soundboard, key bed and fallboard.
  timber(dark,0,.63,-.303,1.416,1.19,.048)
  timber(walnut,0,.378,-.006,1.35,.57,.052)
  timber(0x754327,0,.37,.021,1.24,.483,.008)
  for(const y of [.116,.619])timber(dark,0,y,.027,1.272,.009,.009)
  const cheek=new T.Shape()
  cheek.moveTo(-.262,.771);cheek.lineTo(-.26,.824)
  cheek.bezierCurveTo(-.215,.843,-.102,.809,-.071,.933)
  cheek.lineTo(.045,.933);cheek.lineTo(.047,.771);cheek.closePath()
  const panel=new T.ExtrudeGeometry(cheek,{depth:.037,bevelSize:.003,bevelThickness:.003,bevelSegments:1})
  for(const s of [-1,1]){
    add('wood',panel,0x865034,s*.695-.0185,0,0,1,1,1,[0,pi/2,0])
    timber(walnut,s*.697,.643,-.133,.051,1.219,.388)
    timber(dark,s*.668,.375,.048,.051,.629,.052)
    timber(0x744127,s*.686,.387,.229,.053,.576,.069)
    timber(dark,s*.686,.083,.222,.067,.077,.085)
    timber(walnut,s*.686,.075,-.006,.07,.078,.557)
    timber(walnut,s*.68,.754,.152,.077,.113,.251)
    timber(0x643921,s*.642,.758,.187,.051,.052,.161)
    timber(dark,s*.69,1.045,.064,.046,.405,.034)
    for(const z of [-.239,.214])rod(brass,[s*.689-.021,.028,z],[s*.689+.021,.028,z],.027)
  }
  panel.dispose()
  timber(dark,0,.075,-.036,1.348,.103,.057)
  timber(walnut,0,.695,.117,1.43,.079,.325)
  timber(0x63391f,0,.744,.159,1.36,.021,.222)
  timber(0x56301b,0,.651,.258,1.359,.011,.023)
  timber(walnut,0,.806,.082,1.344,.055,.068)
  timber(dark,0,.844,.062,1.34,.018,.068)
  timber(dark,0,1.237,-.112,1.448,.029,.405)
  timber(walnut,0,1.261,-.119,1.486,.024,.427)
  timber(0x744121,0,.85,.079,1.33,.009,.074)
  box(0x362018,0,.78,.111,1.32,.011,.014)
  for(const side of [-1,1]){
    box(brass,side*.593,.819,.119,.057,.009,.006,'metal')
    for(const j of [-1,1])rod(0x64503a,[side*.593+j*.019,.819,.121],[side*.593+j*.019,.819,.124],.0022)
    box(brass,side*.687,.102,.264,.047,.009,.004,'metal')
    box(0x563321,side*.64,.375,.025,.012,.501,.011,'wood')
  }
  box(brass,0,.686,.281,1.401,.002,.002,'metal')
  box(red,0,.78,.114,1.28,.009,.01)
  yield
  // Cast plate, bass crossing, strings, pin block and hammer action.
  box(0x745033,0,1.012,-.17,1.334,.43,.032,'metal')
  for(const y of [.925,1.19,1.212])box(brass,0,y,-.133,1.34,.013,.028,'metal')
  for(const x of [-.65,-.36,.143,.644]){
    rod(brass,[x-.045,.866,-.115],[x,1.206,-.11],.012)
    rod(silver,[x,1.2,-.11],[x,1.2,-.09],.007)
  }
  for(const y of [.873,.944,.982])box(y===.944?red:0x53301c,0,y,-.002,1.321,.012,.019)
  for(const x of [-.632,-.33,.116,.632])box(brass,x,.93,.012,.013,.182,.019,'metal')
  for(let i=0;i<88;i++){
    if(i&&i%22===0)yield
    const x=(i-43.5)*.0148,bass=i<24,h=1.172-.055*Math.abs(Math.sin(i*.05))
    for(let j=0;j<(bass?1:2);j++){
      const xx=x+(j-.5)*.005
      rod(bass?0xcd7542:silver,[xx+(bass?.129:-.039),.873,-.124],[xx,h,-.122],bass?.00155:.00076)
      rod(0xc5b498,[xx,h+.011*j,-.145],[xx,h+.011*j,-.115],.00355)
    }
    box(0x98633b,x,1.021,-.039,.011,.014,.013,'satin',[-.25,0,0])
    box(0xc29861,x,.982,-.039,.0055,.094,.008,'satin',[-.55,0,0])
    box(i%2?0xd4b487:0xcda677,x,.919,-.018,.011,.107,.029,'satin',[-.12,0,0])
    box(0xefe0c4,x,.907,.008,.012,.016,.019)
    box(0x7b1e1b,x,.895,.011,.01,.006,.012)
    box(0xe4bf80,x,.96,.003,.011,.019,.016)
    box(red,x,h-.019,-.134,.015,.012,.006)
  }
  for(const y of [.87,.973]){
    box(0x24160f,0,y,-.024,1.32,.008,.013)
    box(brass,0,y+.004,-.018,1.318,.004,.009,'metal')
  }
  for(let i=0;i<16;i++){
    const x=(i-7.5)*.083
    rod(silver,[x,.927,.001],[x,.927,.015],.0038)
  }
  for(const x of [-.076,0,.076]){
    box(brass,x,.081,.035,.047,.062,.003,'metal')
    box(ebony,x,.077,.014,.042,.046,.049)
    rod(brass,[x,.061,.065],[x,.091,.042],.012)
    for(const k of [-1,1])rod(0xb28b52,[x,.081+k*.027,.037],[x,.081+k*.027,.04],.0028)
    box(brass,x,.078,.048,.018,.022,.046,'metal')
  }
}

function* strings(id,{box,rod,slab,add}){
  const l=layouts[id],bass=id==='bass',body=new T.Shape()
  // The neck lies along -X so the same geometry can hang in a cradle or
  // rotate into playing position. The sound hole cuts through the top.
  body.moveTo(.291,0)
  if(!bass){
    for(const s of [1,-1]){
      if(s===1){
        body.bezierCurveTo(.29,.158,.157,.225,.051,.175)
        body.bezierCurveTo(-.056,.122,-.045,.109,-.116,.137)
        body.bezierCurveTo(-.212,.176,-.234,.046,-.23,0)
      }else{
        body.bezierCurveTo(-.234,-.046,-.212,-.176,-.116,-.137)
        body.bezierCurveTo(-.045,-.109,-.056,-.122,.051,-.175)
        body.bezierCurveTo(.157,-.225,.29,-.158,.291,0)
      }
    }
  }else{
    body.bezierCurveTo(.287,.147,.158,.201,.018,.13)
    body.bezierCurveTo(-.113,.078,-.259,.174,-.283,.117)
    body.bezierCurveTo(-.295,.07,-.112,.101,-.134,.01)
    body.bezierCurveTo(-.093,-.07,-.235,-.068,-.214,-.116)
    body.bezierCurveTo(-.178,-.177,-.075,-.083,.01,-.131)
    body.bezierCurveTo(.151,-.21,.291,-.15,.291,0)
  }
  slab(body,bass?.005:-.054,bass?.043:.101,bass?0x702d1d:0x68381a)
  if(!bass){
    // Edge binding, the bridge saddle and six individually seated pins.
    slab(body,.047,.0008,ivory,'satin',.0032)
    box(ivory,.14,0,.065,.004,.079,.004)
    const hole=new T.Path();hole.absarc(-.022,0,.046,0,2*pi,true);body.holes.push(hole)
    slab(body,.048,.003,0xe0a768,'wood',.001)
    rod(0x160d09,[-.022,0,.049],[-.022,0,.0516],.046,'satin',true)
    for(const [r,col] of [[.057,ebony],[.055,ivory],[.053,0x693711],[.05,ivory],[.048,ebony]]){
      const geo=new T.TorusGeometry(r,.00098,4,48)
      add('satin',geo,col,-.022,0,.052);geo.dispose()
    }
    const pick=new T.Shape()
    pick.moveTo(.02,.051);pick.bezierCurveTo(.121,.068,.092,.141,-.037,.085)
    pick.bezierCurveTo(-.078,.066,-.061,.046,-.057,.046)
    pick.bezierCurveTo(-.037,.066,-.002,.064,.02,.051)
    slab(pick,.052,.001,0x3b1f15,'satin',0)
  }else{
    for(const x of [-.032,.048]){
      box(ebony,x,0,.056,.029,.083,.015)
      for(const y of [-.0195,-.0065,.0065,.0195])rod(silver,[x,y,.063],[x,y,.065],.003)
    }
    for(const [x,y] of [[.066,.081],[.117,.1],[.163,.114]]){
      rod(0x151514,[x,y,.049],[x,y,.066],.014,'satin',true)
      rod(silver,[x,y,.066],[x,y,.068],.011,'metal',true)
    }
  }
  const nut=l.bridge-l.scale
  box(walnut,(nut-.1)/2,0,.029,-nut-.1,.057,.042,'wood')
  box(0x35261e,(nut-.105)/2,0,.055,-nut-.105,.056,.012,'wood')
  box(0xdba969,nut-.067,0,.037,.135,.079,.026,'wood')
  box(bass?silver:dark,l.bridge,0,.058,.032,.147,.013,bass?'metal':'wood')
  box(ivory,nut,0,.063,.006,.055,.008)
  for(let j=1;j<=l.frets;j++){
    const x=l.bridge-l.scale*2**(-j/12)
    box(silver,x,0,.061,.0015,.056,.002,'metal')
    if([3,5,7,9,12,15,17,19,21].includes(j))rod(ivory,[x-.009,0,.061],[x-.009,0,.062],.003)
    if(j%4===0)yield
  }
  for(let i=0;i<l.tuning.length;i++){
    const y=(l.tuning.length/2-.5-i)*l.spacing,x=nut-.025-(i%(l.tuning.length/2))*.036,s=y>0?1:-1
    rod(bass?silver:ivory,[l.bridge+.008,y,.063],[l.bridge+.008,y,.069],.0028)
    rod(silver,[l.bridge,y,.066],[nut,y,.066],bass?.00115:.00065)
    rod(silver,[nut,y,.066],[x,s*.024,.055],.0009)
    rod(silver,[x,s*.024,.032],[x,s*.024,.061],.005)
    rod(silver,[x,s*.033,.04],[x,s*.051,.04],.002)
    box(silver,x,s*.05,.04,.018,.007,.012,'metal')
    yield
  }
}

function* marimba({box,rod}){
  for(const [key,[{at:[x,y,z],black:b}]] of Object.entries(layouts.marimba.notes)){
    const size=.245-(key-48)*.0028
    box([0x914721,0x753416,0x9d502c][key%3],x,y-.011,z,.039,.022,size,'wood')
    rod(brass,[x,.446,z],[x,y-.044,z],.0175,'metal',true)
    rod(0x24170d,[x,y-.043,z],[x,y-.041,z],.015,'satin',true)
    for(const sign of [-1,1])rod(ebony,[x,y-.002,z+sign*size*.335],[x,y+.0008,z+sign*size*.335],.0026,'satin')
    yield
  }
  for(const z of [-.2,0,.22])box(dark,0,.822,z,1.024,.082,.027,'wood')
  for(const s of [-1,1]){
    box(walnut,s*.505,.849,.01,.042,.097,.514,'wood')
    box(ebony,s*.462,.435,0,.044,.812,.046,'metal')
    box(ebony,s*.462,.058,0,.053,.047,.44,'metal')
    for(const z of [-.18,.18])rod(ebony,[s*.462-.015,.03,z],[s*.462+.015,.03,z],.03,'satin')
  }
  box(ebony,0,.3,0,.96,.034,.036,'metal')
}
function* synth({box,rod}){
  box(0x363635,0,.794,0,.646,.075,.289)
  box(ebony,0,.846,-.06,.632,.052,.148)
  for(const s of [-1,1])box(walnut,s*.33,.828,0,.019,.111,.3,'wood')
  for(let i=0;i<2;i++)for(let j=0;j<11;j++){
    const x=(j-5)*.048+.03,z=-.089+i*.063
    rod(0x161614,[x,.871,z],[x,.894,z],.013,'satin',true)
    box(i&&j<3?0xe78438:ivory,x,.895,z,.002,.002,.011,'satin',[0,j*.7,0])
    box(j%3?0x969894:0xf45121,x,.874,z+.021,.009,.003,.004)
    if(j%3===2)yield
  }
  for(let i=0;i<2;i++)box(0x817d72,-.282+i*.037,.832,.067,.023,.026,.05)
  box(0x1e5864,-.267,.874,-.059,.067,.003,.035)
  for(let i=0;i<8;i++)box(0xc3e3d2,-.29+i*.006,.877,-.06,.002,.001,.003+.012*Math.abs(Math.sin(i)))
  yield
}
function* accordion({box,rod}){
  for(const s of [-1,1]){
    box(0x521c17,s*.182,.716,0,.14,.455,.26)
    for(const y of [.501,.93])box(silver,s*.182,y,0,.142,.008,.261,'metal')
  }
  for(let j=0;j<21;j++){
    const x=(j-10)*.011
    box(0x2c1816,x,.716,0,.011,.394,.232)
    box(j%2?0x693022:0x572b1f,x,.716,0,.006,.411,.247)
    box(0x9e8767,x,.716,.125,.003,.418,.004,'metal')
    yield
  }
  for(let i=0;i<4;i++)for(let j=0;j<14;j++){
    const x=-.219+i*.024,y=.559+j*.023+i*.006
    rod(ivory,[x,y,.128],[x,y,.139],.006,'satin')
    if(j%4===3)yield
  }
  for(let i=0;i<17;i++){
    const y=.529+i*.023
    box(ebony,.135,y,.132,.039,.012,.004)
    box(0xc4b494,.135,y,.135,.038,.003,.004,'metal',[0,0,i%2?.13:-.13])
    if(i%4===3)yield
  }
  for(const s of [-1,1]){
    box(brass,s*.244,.715,.131,.002,.407,.002,'metal')
    box(brass,s*.119,.715,.131,.002,.407,.002,'metal')
    box(brass,s*.182,.519,.132,.125,.002,.003,'metal')
    box(brass,s*.182,.912,.132,.125,.002,.003,'metal')
  }
  for(const s of [-1,1]){
    rod(ebony,[s*.177,.519,-.098],[s*.161,.561,-.24],.016,'satin')
    rod(ebony,[s*.161,.561,-.24],[s*.18,.907,-.118],.016,'satin')
  }
}
function* drums({rod,box,add}){
  upholsteredSeat(box,rod,add,.57,.35)
  const at=m=>layouts.drums.notes[m][0].at
  function* tripod(x,y,z){
    rod(silver,[x,.115,z],[x,y,z],.008)
    for(let i=0;i<3;i++){
      const x1=x+.165*Math.sin(2*pi*i/3),z1=z+.165*Math.cos(2*pi*i/3)
      rod(silver,[x,.177,z],[x1,.018,z1],.006)
      rod(ebony,[x1,.003,z1],[x1,.026,z1],.014,'satin')
      yield
    }
  }
  for(const [m,r,h] of [[38,.153,.122],[45,.161,.245],[50,.121,.15]]){
    const [x,y,z]=at(m)
    yield* tripod(x,y-h,z)
    rod(m===38?0x959898:0x703421,[x,y-h,z],[x,y,z],r,m===38?'metal':'wood',true)
    rod(ivory,[x,y,z],[x,y+.003,z],r-.008,'satin',true)
    for(const j of [y-h,y-.016])rod(silver,[x,j,z],[x,j+.015,z],r+.003,'metal',true)
    for(let i=0;i<8;i++){
      const xx=x+r*Math.cos(i*pi/4),zz=z+r*Math.sin(i*pi/4)
      rod(silver,[xx,y-h,zz],[xx,y,zz],.004)
      for(const y1 of [y-.038,y-h+.025]){
        rod(ebony,[xx,y1-.009,zz],[xx,y1+.009,zz],.008,'satin')
        rod(silver,[xx,y1-.006,zz],[xx,y1+.006,zz],.009)
      }
      if(i%2===1)yield
    }
  }
  rod(0x783f29,[0,.254,-.27],[0,.254,.074],.246,'wood',true)
  for(const z of [-.27,.074]){
    rod(silver,[0,.254,z-.009],[0,.254,z+.009],.253,'metal',true)
    rod(z<0?ebony:ivory,[0,.254,z-.01],[0,.254,z+.01],.236,'satin',true)
  }
  for(let j=0;j<10;j++){
    const x=.244*Math.sin(j*pi/5),y=.254+.244*Math.cos(j*pi/5)
    rod(silver,[x,y,-.271],[x,y,.075],.007)
  }
  box(ebony,0,.043,.203,.065,.017,.18,'satin',[.27,0,0])
  rod(silver,[0,.055,.183],[0,.261,.14],.005)
  rod(ivory,[0,.261,.116],[0,.261,.166],.025,'satin')
  for(const [m,r] of [[42,.145],[49,.193],[51,.215]]){
    const [x,y,z]=at(m)
    yield* tripod(x,y+.025,z)
    for(const offset of m===42?[0,-.028]:[0]){
      rod(brass,[x,y+offset,z],[x,y+offset+.004,z],r,'metal',true)
      rod(brass,[x,y+offset+.004,z],[x,y+offset+.012,z],r*.32,'metal',true)
    }
    rod(ebony,[x,y+.015,z],[x,y+.033,z],.014,'satin')
    yield
  }
}
function* stand(id,{box,rod}){
  if(id==='synth'){
    for(const s of [-1,1]){
      rod(ebony,[s*.237,.023,0],[-s*.237,.744,0],.016)
      for(const y of [.017,.742])rod(ebony,[s*.237,y,-.141],[s*.237,y,.141],.016)
      yield
    }
  }else if(id==='accordion'){
    box(dark,0,.459,0,.526,.056,.321,'wood')
    for(const s of [-1,1])for(const z of [-.119,.119]){box(walnut,s*.218,.219,z,.034,.438,.034,'wood');yield}
  }else{
    rod(ebony,[0,.021,-.105],[0,.737,-.105],.012)
    for(const s of [-1,1]){
      rod(ebony,[0,.136,-.105],[s*.168,.015,.12],.014)
      rod(ebony,[s*.075,.084,-.105],[s*.075,.084,.107],.012)
      rod(ebony,[s*.075,.084,.107],[s*.075,.147,.107],.012)
      rod(ebony,[s*.034,.729,-.105],[s*.034,.729,.06],.011)
      yield
    }
    rod(ebony,[0,.136,-.105],[0,.015,-.23],.014)
  }
}

function locate(root,[x,y,z,yaw,roll=0,mirror=1]){
  root.position.set(x,y,z);root.rotation.set(0,yaw,roll,'YXZ');root.scale.x=mirror
}
export function createInstruments({room,parts,keep,contact}){
  const mats=finishes(keep),items=[],active=new Map()
  const jobs=['piano','guitar','bass','accordion','marimba','drums','synth']
  function* build(id){
    const root=group(room),l=layouts[id],b=builder(root,mats,keep)
    root.name=id;parts[id]=root
    root.visible=false
    if(id==='piano')yield* upright(b)
    else if(l.tuning)yield* strings(id,b)
    else yield* ({accordion,drums,marimba,synth})[id](b)
    yield
    yield* b.finish()
    const play=['piano','synth','accordion'].includes(id)?keyboard(root,id,mats,keep):null
    locate(root,l.home)
    let base=root
    if(l.portable){
      base=group(room)
      const frame=builder(base,mats,keep)
      yield* stand(id,frame);yield* frame.finish()
      base.position.set(l.home[0],0,l.home[2]);base.rotation.y=l.home[3]
    }
    root.visible=true;base.visible=true
    contact(base,0,0,id==='piano'?2.38:id==='drums'?1.97:id==='marimba'?1.7:1.03,id==='piano'?1.23:1.05)
    if(id==='piano'){
      contact(base,0,-.092,2.21,.82)
      for(const side of [-1,1])contact(base,side*.682,.137,.39,.74)
    }
    items.push({root,id,play})
  }
  // Covered pages only animate ten times a second. Let preparation run
  // between those frames, even when the room clock is paused.
  let job=build(jobs.shift())
  function buildSlice(){
    if(job){
      const until=performance.now()+2
      let step
      do{step=job.next()}while(!step.done&&performance.now()<until)
      if(step.done)job=jobs.length?build(jobs.shift()):null
    }
  }
  function update(s){
    buildSlice()
    for(const map of active.values())map.clear()
    const tune=s.tune
    let pedal=false
    if(tune&&!tune.over&&!tune.studio){
      const now=s.time-tune.at
      for(const [t,m,d,,id='piano',,o] of tune.notes){
        if(t>now)break
        if(o?.studio||o?.count)continue
        if(o?.pedal&&id==='piano'&&now>=t+d&&now<t+d+o.pedal)pedal=true
        if(now>=t+d)continue
        if(!active.has(id))active.set(id,new Map())
        active.get(id).set(m,now-t)
      }
    }
    for(const {root,id,play} of items){
      locate(root,placement(s,id))
      play?.(active.get(id),pedal)
    }
  }
  update.ready=()=>!job
  update.dispose=()=>{job=null;jobs.length=0}
  update.prepare=async()=>{while(job){await nextTask();buildSlice()}}
  return update
}
