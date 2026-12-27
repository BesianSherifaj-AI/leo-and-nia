import * as T from './vendor/three.module.min.js'
import {gazeAngles} from './express.js'
import {boardGrid} from './arenaBoard.js'

const pi=Math.PI,colors=[0x087798,0xd34c32]
const white=0xe9e4cb,black=0x20252b
const group=(root,x=0,y=0,z=0)=>{
  const g=new T.Group();root.add(g);g.position.set(x,y,z);return g
}
function clear(root){
  root.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
  root.clear()
}
function part(parent,geo,color,x,y,z,roughness=.57){
  const m=new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness}))
  parent.add(m);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;return m
}
const box=(g,c,x,y,z,w,h,d)=>part(g,new T.BoxGeometry(w,h,d),c,x,y,z)
const egg=(g,c,x,y,z,w,h,d)=>{
  const o=part(g,new T.SphereGeometry(1,20,14),c,x,y,z,.44)
  o.scale.set(w,h,d);return o
}
const disc=(g,c,x,y,z,r,h)=>part(g,new T.CylinderGeometry(r,r,h,32),c,x,y,z)
function kit(parent,i){
  const set=group(parent),c=colors[i],helmet=group(set),gloves=[]
  for(const sign of [-1,1]){
    const g=group(set)
    egg(g,c,0,0,0,.097,.103,.112)
    egg(g,c,-sign*.058,-.032,.012,.045,.052,.081)
    disc(g,black,0,0,.105,.078,.073).rotation.x=pi/2
    disc(g,c,0,0,.12,.081,.036).rotation.x=pi/2
    disc(g,white,0,0,.086,.079,.009).rotation.x=pi/2
    gloves.push(g)
    egg(helmet,c,sign*.105,0,.016,.043,.116,.099)
    egg(helmet,black,sign*.14,-.002,.012,.016,.063,.063)
    egg(helmet,c,sign*.143,-.005,.012,.017,.049,.05)
    egg(helmet,c,sign*.10,-.076,-.062,.033,.035,.064)
  }
  egg(helmet,c,0,.101,0,.148,.074,.164)
  egg(helmet,c,0,.081,-.097,.128,.035,.051)
  egg(helmet,c,0,.017,.097,.139,.115,.064)
  const sword=group(set)
  egg(sword,c,0,0,0,.066,.069,.068)
  const blade=disc(sword,0x79dfcb,0,0,-.309,.053,.49);blade.rotation.x=pi/2
  disc(sword,c,0,0,-.105,.109,.048).rotation.x=pi/2
  egg(sword,0xffc763,0,0,-.55,.058,.058,.058)
  disc(sword,black,0,0,.001,.027,.194).rotation.x=pi/2
  egg(sword,c,0,0,.097,.043,.043,.043)
  const update=(p,f,game,bodies,name)=>{
    update.nameOf=name
    set.visible=!!p&&!!f
    if(!set.visible)return
    helmet.position.set(p.x,p.y+1.608-p.crouch,p.z)
    const eyes=bodies?.eyes(name,new T.Vector3())
    const aim=gazeAngles(p,eyes||undefined)
    helmet.rotation.set(aim.headPitch,-aim.headYaw,0,'YXZ')
    if(eyes)helmet.position.copy(eyes).add(new T.Vector3(0,.001,.092).applyQuaternion(helmet.quaternion))
    helmet.scale.set(.94,.96,.91)
    for(const [j,key] of ['left','hand'].entries()){
      const hand=p[key],g=gloves[j],el=p.elbows?.[j?'right':'left']
      g.visible=game==='boxing'||game==='duel'
      g.position.copy(hand)
      if(el)g.lookAt(el.x,el.y,el.z)
      else g.rotation.y=-p.yaw
    }
    sword.visible=game==='fencing'
    if(sword.visible){sword.position.copy(p[f.side||'left']);sword.rotation.y=-p.yaw}
  }
  update.head=on=>{helmet.visible=on}
  return update
}
function ends(g,game){
  if(game==='tennis'){
    for(const z of [-1.89,1.89])disc(g,black,0,.44,z,.035,.88)
    for(let i=0;i<=9;i++)box(g,i===9?white:black,0,.08+i*.08,0,.014,i===9?.045:.009,3.78)
    for(let j=-18;j<=18;j++)box(g,black,0,.42,j*.1,.01,.72,.008)
  }
  for(const side of [-1,1]){
    const x=side*3.45,c=colors[side===1?0:1]
    if(game==='football'){
      for(const z of [-1.12,1.12]){
        disc(g,white,x,.68,z,.037,1.36)
        box(g,c,x+side*.38,.035,z,.76,.07,.07)
      }
      box(g,white,x,1.39,0,.075,.075,2.31)
      for(let i=-9;i<=9;i++)box(g,white,x+side*.38,.695,i*.12,.012,1.56,.012).rotation.z=side*.5
    }
    if(game==='archery'){
      disc(g,black,x+side*.12,.74,0,.055,1.48)
      for(const [i,r] of [.8,.62,.45,.30,.20,.065].entries())
        disc(g,[white,black,0x19749b,0xd24c38,0xfbc548,black][i],x-side*.012*i,1.45,0,r,.023).rotation.z=pi/2
    }
    if(game==='basketball'){
      disc(g,black,x+side*.8,1.48,0,.07,2.96)
      box(g,black,x+side*.65,2.73,0,.4,.08,.12)
      box(g,white,x+side*.5,2.85,0,.07,1.02,1.65)
      box(g,c,x+side*.45,2.71,0,.031,.55,.72)
      box(g,white,x+side*.425,2.71,0,.03,.49,.65)
      part(g,new T.TorusGeometry(.4,.025,8,36),0xea5a2e,x,2.45,0).rotation.x=pi/2
      const net=part(g,new T.CylinderGeometry(.4,.26,.43,14,4,true),white,x,2.23,0)
      net.material.wireframe=true
    }
  }
}
function table(root,grid){
  box(root,0x77462b,0,.789,0,1.11,.055,1.11)
  box(root,0xcaa16b,0,.754,0,1.085,.014,1.085)
  box(root,0x4d3427,0,.719,0,.98,.056,.98)
  for(const dx of [-1,1])for(const dz of [-1,1]){
    const leg=part(root,new T.CylinderGeometry(.051,.032,.71,12),0x78472c,dx*.393,.357,dz*.393)
    leg.rotation.set(-dz*.093,0,dx*.093)
    disc(root,0xc79a50,dx*.425,.025,dz*.425,.034,.05)
  }
  for(const [j,row] of grid.entries())for(let i=0;i<8;i++){
    const x=(3.5-j)*.127,z=(i-3.5)*.127,ch=row[i],type=ch.toLowerCase()
    box(root,(i+j)%2?0x977056:0xf5d5a6,x,.82,z,.127,.016,.127)
    if(ch==='.')continue
    const c=ch===type?0x132735:0xfff8d6
    disc(root,c,x,.844,z,.046,.032)
    if(type==='m')continue
    disc(root,0xc79a50,x,.858,z,.043,.007)
    const h=({p:.048,r:.071,b:.088,n:.08,q:.104,k:.12})[type]
    part(root,new T.CylinderGeometry(.018,.034,h,14),c,x,.854+h/2,z)
    disc(root,c,x,.851+h,z,.031,.012)
    if(type==='p')egg(root,c,x,.875+h,z,.025,.025,.025)
    if(type==='b'){
      egg(root,c,x,.88+h,z,.025,.037,.025)
      disc(root,0xc79a50,x,.917+h,z,.008,.017)
    }
    if(type==='k'||type==='q'){
      part(root,new T.CylinderGeometry(.039,.021,.033,12),c,x,.87+h,z)
      if(type==='k'){
        box(root,c,x,.907+h,z,.012,.052,.012)
        box(root,c,x,.916+h,z,.012,.011,.038)
      }else for(let k=0;k<6;k++)egg(root,0xc79a50,x+.03*Math.cos(k*pi/3),.893+h,z+.03*Math.sin(k*pi/3),.009,.011,.009)
    }
    if(type==='n'){
      const d=ch===type?-1:1
      egg(root,c,x,.867+h,z,.025,.043,.023).rotation.z=d*.25
      box(root,c,x+d*.021,.891+h,z,.068,.029,.034).rotation.z=-d*.36
      for(const u of [-1,1])box(root,c,x-.009*d,.913+h,z+u*.013,.013,.022,.011)
    }
    if(type==='r'){
      disc(root,c,x,.867+h,z,.039,.029)
      for(let k=0;k<4;k++)box(root,c,x+.029*Math.cos(k*pi/2),.89+h,z+.029*Math.sin(k*pi/2),.017,.021,.017)
    }
  }
}
// Bake static court furniture into a single indexed draw per surface.
function batchField(root){
  const groups=new Map()
  for(const o of root.children){
    const key=o.material.wireframe?'wire':'solid'
    if(!groups.has(key))groups.set(key,{p:[],n:[],c:[],idx:[]})
    const {p,n,c,idx}=groups.get(key),offset=p.length/3
    o.updateMatrix()
    const geo=o.geometry.applyMatrix4(o.matrix)
    const {position,normal}=geo.attributes
    p.push(...position.array);n.push(...normal.array)
    for(let i=0;i<position.count;i++)c.push(o.material.color.r,o.material.color.g,o.material.color.b)
    for(const v of geo.index.array)idx.push(offset+v)
  }
  clear(root)
  for(const [key,{p,n,c,idx}] of groups){
    const geo=new T.BufferGeometry()
    for(const [name,values] of [['position',p],['normal',n],['color',c]])geo.setAttribute(name,new T.Float32BufferAttribute(values,3))
    geo.setIndex(idx)
    const o=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,wireframe:key==='wire',roughness:.55}))
    o.castShadow=o.receiveShadow=true;root.add(o)
  }
}
export function equipment(scene,root){
  const players=group(scene),wear=[kit(players,0),kit(players,1)],field=group(root)
  const ball=egg(scene,0xffb334,0,0,0,1,1,1),arrow=group(scene)
  disc(arrow,0x52dacc,0,-.24,0,.014,.48);disc(arrow,0xff883d,0,0,0,.052,.034)
  let prev=''
  return {
    head(name,visible){for(const f of wear)if(f.nameOf===name)f.head(visible)},
    update(s,m,bodies){
      const game=m?.game,gear=m?.gear||m?.fighters
      const grid=m?.grid||m?.board&&boardGrid(m.board)
      const key=game+(grid?.join('')||'')
      if(prev!==key){
        clear(field);prev=key
        if(grid)table(field,grid)
        else ends(field,game)
        if(field.children.length)batchField(field)
      }
      let b=m?.ball||m?.prep?.ball
      const hit=m?.rebound,dt=hit?s.time-hit.at:1
      if(!b&&dt>=0&&dt<.65){
        const y=hit.y+hit.vy*dt-4.905*dt*dt
        if(y>=hit.r)b={x:hit.x+hit.vx*dt,y,z:hit.z+hit.vz*dt,r:hit.r}
      }
      ball.visible=!!b&&game!=='archery';arrow.visible=!!b&&game==='archery'
      if(ball.visible){ball.position.copy(b);ball.scale.setScalar(b.r);ball.material.color.setHex(game==='tennis'?0xcfe943:game==='football'?white:0xf69534)}
      if(ball.visible&&dt>=0&&dt<.08)ball.scale.x*=.62+dt*4.75
      if(arrow.visible){arrow.position.copy(b);arrow.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(b.vx,b.vy,b.vz).normalize())}
      wear.forEach((fn,i)=>fn(s.people[m?.players[i]],['countdown','play','timeout','break'].includes(m?.phase)&&gear?.[i],game,bodies,m?.players[i]))
    },
    dispose(){clear(players);clear(arrow);ball.geometry.dispose();ball.material.dispose();scene.remove(players,ball,arrow)}
  }
}
