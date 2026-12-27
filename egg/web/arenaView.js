import * as T from './vendor/three.module.min.js'
import {lamp as pointLamp} from './lamps.js'
import {equipment} from './arenaKit.js'
import {siteOf} from './places.js'

const pi=Math.PI, sin=Math.sin,cos=Math.cos
const xyz=(r,a,y)=>[sin(a)*r,y,-cos(a)*r]
const steel=0x293036,oak=0xb67848,trim=0xe9bb72,ink=0x15272e
const team=[0x18a7c4,0xf26442]
const rootAt=(parent,x,y,z)=>{
  const o=new T.Group();o.position.set(x,y,z);parent.add(o);return o
}
function canvas(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h
  const t=new T.CanvasTexture(c)
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=4
  return [c.getContext('2d'),t]
}
function pad(g,game){
  const c=g.canvas.width,u=c/10
  g.save();g.translate(c/2,c/2);g.scale(u,u)
  const gradient=g.createRadialGradient(0,-1,.1,0,0,5)
  gradient.addColorStop(0,'#39767a');gradient.addColorStop(.82,'#23535c');gradient.addColorStop(.84,'#1a414b');gradient.addColorStop(1,'#162931')
  g.fillStyle=gradient;g.fillRect(-5,-5,10,10)
  function line(color,width,...points){
    g.beginPath();g.strokeStyle=color;g.lineWidth=width
    for(const p of points)if(p.length===3)g.arc(...p,0,2*pi);else g.lineTo(...p)
    g.stroke()
  }
  for(let i=-5;i<6;i++){
    line('#132d383f',.012,[i,-5],[i,5])
    line('#9ad0ca27',.012,[-5,i],[5,i])
  }
  const white='#e9e1bf'
  line(white,.042,[0,0,4.18]);line('#91bfb6',.012,[0,0,4.29])
  line(white,.025,[0,0,.85]);line(white,.04,[0,0,4.91])
  for(let i=0;i<24;i++){
    const a=pi*i/12,r=4.38
    line(white,.014,[4.32*sin(a),4.32*cos(a)],[r*sin(a),r*cos(a)])
  }
  for(const i of [-1,1]){
    const color=i<0?'#60daf1':'#ff845b'
    line(color,.08,[i*1.36,-.45],[i*1.36,.45])
    if(['football','basketball','tennis'].includes(game)){
      line(white,.036,[0,-2.4],[i*3.8,-2.4],[i*3.8,2.4],[0,2.4],[0,-2.4])
      line(white,.024,[i*3.8,-1.15],[i*2,-1.15],[i*2,1.15],[i*3.8,1.15])
    }
  }
  g.restore()
  const data=g.getImageData(0,0,c,c),d=data.data
  let seed=4
  for(let i=0;i<d.length;i+=4){
    seed=Math.imul(1664525,seed)+1013904223|0
    const v=(seed>>27)*.56
    d[i]+=v;d[i+1]+=v;d[i+2]+=v
  }
  g.putImageData(data,0,0)
}
function panel(g,m){
  const bg=g.createLinearGradient(0,0,1536,0)
  for(const [x,c] of [[0,'#123341'],[.42,'#0b1721'],[.58,'#0b1721'],[1,'#452528']])bg.addColorStop(x,c)
  g.fillStyle=bg;g.fillRect(0,0,1536,352)
  function text(value,x,y,size,color='#e7eee7',max=470){
    g.fillStyle=color;g.font='bold '+size+'px Arial';g.textAlign='center';g.fillText(value,x,y,max)
  }
  const left=Math.ceil(m?.left||0),time=Math.floor(left/60)+':'+String(left%60).padStart(2,'0')
  text((m?.game||'ARENA').toUpperCase(),768,80,58)
  text(m?(m.phase==='ended'?(m.winner==null?'DRAW':'FINAL'):time):'OPEN',768,214,98,'#ffd391')
  text(m?m.phase.toUpperCase()+'   '+m.round+' / '+m.rounds:'CHOOSE A GAME',768,301,37)
  for(let i=0;i<2;i++){
    const x=268+1000*i,color=i?'#ff966e':'#6ae0fa'
    g.fillStyle=color;g.fillRect(x-202,31,404,7)
    text((m?.players[i]||['BLUE','CORAL'][i]).toUpperCase(),x,104,56,color,400)
    text(m?.score[i]??'–',x,284,172)
  }
}
// Instance the repeating timber, risers, handrails and lamps. One draw per material and shape.
export function createArena(scene){
  const root=rootAt(scene,0,0,0),sets=new Map(),world=new T.Object3D()
  root.visible=false
  const box=new T.BoxGeometry(),tube=new T.CylinderGeometry(1,1,1,10),sphere=new T.SphereGeometry(1,16,10)
  const standard=new T.MeshStandardMaterial({roughness:.68}),brass=new T.MeshStandardMaterial({metalness:.67,roughness:.32})
  const lamp=new T.MeshBasicMaterial({color:0xffcf88,toneMapped:false})
  function batch(shape,mat,color,pos,size,angle=0,pitch=0,rotation){
    const key=shape.id+'-'+mat.id
    if(!sets.has(key))sets.set(key,{shape,mat,rows:[]})
    world.position.set(...pos);world.scale.set(...size)
    if(rotation)world.quaternion.copy(rotation);else world.rotation.set(pitch,angle,0,'YXZ')
    world.updateMatrix()
    sets.get(key).rows.push([world.matrix.clone(),new T.Color(color)])
  }
  const block=(p,d,c=steel,y=0,tilt=0,mat=standard)=>batch(box,mat,c,p,d,y,tilt)
  function strut(a,b,r=.032,c=steel,mat=standard){
    const A=new T.Vector3(...a),B=new T.Vector3(...b),v=B.clone().sub(A)
    const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.clone().normalize())
    batch(tube,mat,c,A.lerp(B,.5).toArray(),[r,v.length(),r],0,0,q)
  }
  function mesh(parent,geo,mat,x=0,y=0,z=0){
    const o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.receiveShadow=true;parent.add(o);return o
  }
  function finish(parent){
    for(const {shape,mat,rows} of sets.values()){
      const o=new T.InstancedMesh(shape,mat,rows.length)
      rows.forEach(([matrix,color],i)=>{o.setMatrixAt(i,matrix);o.setColorAt(i,color)})
      o.castShadow=o.receiveShadow=mat!==lamp;parent.add(o)
    }
    sets.clear()
  }
  const [g,map]=canvas(1024,1024),[score,display]=canvas(1536,352)
  const [pool,lightMap]=canvas(128,128)
  const halo=pool.createRadialGradient(64,64,0,64,64,64)
  halo.addColorStop(0,'#ffab4f');halo.addColorStop(.32,'#ff9b3468');halo.addColorStop(1,'#ff7f2200')
  pool.fillStyle=halo;pool.fillRect(0,0,128,128)
  const spill=new T.MeshBasicMaterial({map:lightMap,transparent:true,depthWrite:false,blending:T.AdditiveBlending})
  const lights=[]
  function poolAt(x,y,z,w,d){lights.push([x,y,z,w,d])}
  const mat=new T.MeshStandardMaterial({map,roughness:.74,bumpMap:map,bumpScale:.002})
  mesh(root,new T.CircleGeometry(5,128),mat,0,.019).rotation.x=-pi/2
  mesh(root,new T.CylinderGeometry(5.02,5.05,.036,128),new T.MeshStandardMaterial({color:ink}),0,-.001)
  mesh(root,new T.PlaneGeometry(5.9,1.35),new T.MeshBasicMaterial({map:display,toneMapped:false}),0,2.68,-6.56)
  block([0,2.66,-6.7],[6.17,1.58,.25],ink)
  block([0,1.89,-6.55],[6.05,.022,.03],trim)
  for(const side of [-1,1]){
    block([side*2.55,1.95,-6.8],[.16,3.9,.23])
    block([side*2.55,.14,-6.8],[.42,.28,.48])
  }
  // Radial decking. Dark joints remain visible even in grazing light.
  for(let i=0;i<152;i++){
    const a=i*pi/76
    block(xyz(5.51,a,-.039),[.226,.092,1.04],i%3===0?0x80533b:0x936044,-a)
  }
  for(const side of [-1,1]){
    const a0=.50,a1=1.98
    for(let j=0;j<4;j++){
      const r=6.28+j*.79,h=.10+.37*j
      for(let i=0;i<19;i++){
        const a=side*(a0+(a1-a0)*(i+.5)/19),w=r*(a1-a0)/19
        block(xyz(r,a,h/2-.025),[w+.03,h+.048,.825],0x6e4a38,-a)
        block(xyz(r,a,h),[w+.02,.048,.802],oak,-a)
        if(i===8||i===9){
          block(xyz(r+.19,a,h+.105),[w,.19,.38],0x945839,-a)
          block(xyz(r-.012,a,h+.16),[w*.78,.051,.035],0xffffff,-a,0,lamp)
          poolAt(...xyz(r-.2,a,h+.028),.59,.42)
          continue
        }
        const cloth=i%4===j?0x716b5e:0x57554e
        block(xyz(r+.11,a,h+.2),[w*.63,.35,.28],steel,-a)
        block(xyz(r+.09,a,h+.378),[w-.021,.085,.47],oak,-a)
        block(xyz(r+.06,a,h+.44),[w-.045,.079,.416],cloth,-a)
        block(xyz(r+.34,a,h+.585),[w-.02,.50,.071],oak,-a,-.14)
        block(xyz(r+.29,a,h+.638),[w-.054,.34,.062],cloth,-a,-.14)
      }
    }
    for(const a of [a0,a1,a0+8*(a1-a0)/19,a0+10*(a1-a0)/19]){
      for(let j=0;j<5;j++){
        const r=5.96+j*.78,h=.95+j*.37
        strut(xyz(r,side*a,h-.94),xyz(r,side*a,h))
        if(j<4)strut(xyz(r,side*a,h),xyz(r+.78,side*a,h+.37),.037)
      }
    }
    for(let j=0;j<12;j++){
      const a=side*(a0+j*(a1-a0)/12),b=a+side*(a1-a0)/12
      strut(xyz(9.03,a,1.2),xyz(9.03,a,2.35))
      for(const h of [1.86,2.35])strut(xyz(9.03,a,h),xyz(9.03,b,h),.026)
    }
  }
  // Swept timber soffit with rising tips and forked supports.
  const height=(r,a)=>4.45+.16*a*a-.15*(r-7.3)
  const roof=(r,a,d=0)=>xyz(r,a,height(r,a)+d)
  const verts=[],colors=[],uv=[],faces=[]
  for(let j=0;j<28;j++){
    const color=new T.Color([0xa86c39,0xab713c,0xc5844a,0xbe8043][j%4])
    for(let i=0;i<=96;i++){
      const a=-2.03+4.06*i/96
      for(const d of [0,.986]){
        const r=5.16+(j+d)*4.34/28,v=verts.length/3
        verts.push(...roof(r,a))
        uv.push(a*2.6,j+d);colors.push(color.r,color.g,color.b)
        if(i&&d)faces.push(v-3,v-2,v,v-3,v,v-1)
      }
    }
  }
  const canopy=new T.BufferGeometry()
  canopy.setAttribute('position',new T.Float32BufferAttribute(verts,3))
  canopy.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  canopy.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  canopy.setIndex(faces);canopy.computeVertexNormals()
  const [wood,grain]=canvas(256,64)
  grain.wrapS=grain.wrapT=T.RepeatWrapping
  standard.map=grain
  wood.fillStyle='#f7ede5';wood.fillRect(0,0,256,64)
  for(let j=0;j<120;j++){
    wood.fillStyle='rgba(61,28,14,.12)';wood.fillRect(j*173%256,j*13%64,17+(j*87%101),.7)
  }
  const cedar=new T.MeshStandardMaterial({vertexColors:true,map:grain,side:T.DoubleSide,emissive:0xec862d,emissiveMap:grain})
  mesh(root,canopy,cedar).castShadow=true
  for(let i=0;i<116;i++){
    const a=-2.03+4.06*(i+.5)/116
    block(roof(5.19,a,-.125),[.184,.019,.036],0xffffff,-a,0,lamp)
    for(const r of [5.16,9.49])block(roof(r,a),[r*.036,.24,.078],steel,-a)
    if(i%4===0)block(roof(7.32,a,-.12),[.063,.132,4.31],0x583626,-a,-.15)
  }
  for(const side of [-1,1])for(const z of [.38,1.08,1.8]){
    const a=z*side,h=height(9,a)
    const fork=xyz(9.23,a,h-1.39)
    strut(xyz(9.23,a,0),fork,.135)
    for(const d of [-.16,.16]){
      const branch=xyz(8.62,a+d*.54,h-.55)
      strut(fork,branch,.102)
      strut(branch,roof(6.15,a+d,-.12),.072)
      strut(branch,roof(9.25,a+d,-.08),.065)
    }
    strut(fork,roof(9.23,a,-.16),.08)
    strut(roof(9.36,a,-.17),roof(5.26,a,-.17),.09)
    const p=roof(5.72,a,-.37)
    strut(roof(5.72,a),p,.051)
    block(p,[.93,.42,.23],steel,-a,.5)
    for(let i=-2;i<3;i++)for(let j=0;j<2;j++){
      block([p[0]+cos(a)*i*.157-sin(a)*.14,p[1]-.14+j*.149,p[2]+sin(a)*i*.157+cos(a)*.14],[.121,.116,.053],0xffffff,-a,.5,lamp)
    }
  }
  // Gong, mallet, entrance beacons and equipment shelf.
  for(const side of [-1,1]){
    const x=3.82+side*.51
    block([x,.69,3.76],[.07,1.38,.09],oak)
    block([x,.055,3.76],[.125,.11,.64],oak)
    strut([3.82+side*.19,1.27,3.76],[3.82+side*.13,1.08,3.76],.011)
    for(let i=0;i<4;i++){
      const z=5.8+i*.92
      block([side*1.52,.27,z],[.12,.54,.12])
      block([side*1.52,.47,z],[.127,.083,.127],0xffffff,0,0,lamp)
      block([side*1.52,.531,z],[.148,.039,.148])
      poolAt(side*1.43,.025,z,1.94,1.85)
    }
  }
  block([3.82,1.32,3.76],[1.19,.10,.1],oak)
  for(const [r,d,c] of [[.385,.055,0xcb802e],[.34,.066,0xe7a639],[.112,.093,0xba731a],[.076,.128,0xffbb4d]])
    batch(tube,brass,c,[3.82,.767,3.76],[r,d,r],0,pi/2)
  strut([4.31,.28,3.99],[4.01,.72,3.99],.019,oak)
  batch(sphere,standard,ink,[4.01,.72,3.99],[.06,.06,.06])
  finish(root)
  const shelf=rootAt(root,-5.79,0,2.51)
  shelf.scale.setScalar(.86)
  shelf.rotation.y=1.02
  const rack=rootAt(shelf,4.52,0,-3.44)
  for(const x of [-5.59,-3.44])block([x,.88,3.44],[.095,1.76,.57],oak)
  for(const y of [.17,.77,1.65])block([-4.52,y,3.44],[2.1,.075,.62],oak)
  block([-4.52,.88,3.14],[2.14,1.52,.049],ink)
  for(let i=0;i<2;i++){
    const x=-5.15+i*.67
    for(const dx of [-.12,.12]){
      batch(sphere,standard,team[i],[x+dx,.50,3.51],[.105,.148,.132])
      block([x+dx,.327,3.51],[.167,.17,.174],team[i])
    }
    batch(sphere,standard,team[i],[x,1.01,3.48],[.182,.199,.183])
    block([x,1.015,3.635],[.25,.115,.056],ink)
    strut([-3.96+i*.2,.37,3.48],[-3.96+i*.2,1.36,3.48],.061,team[i])
  }
  finish(rack)
  for(const side of [-1,1]){
    for(let j=0;j<3;j++){
      const r=7.2+j*.82,h=.18+.35*j
      for(let i=0;i<10;i++){
        const a=side*(2.15+.56*i/10)
        block(xyz(r,a,h/2-.02),[r*.079,h,.83],0x835137,-a)
        block(xyz(r,a,h+.18),[r*.07,.37,.24],steel,-a)
        block(xyz(r,a,h+.39),[r*.073,.14,.45],oak,-a)
        block(xyz(r+.26,a,h+.64),[r*.072,.5,.088],oak,-a,-.15)
        block(xyz(r+.204,a,h+.69),[r*.069,.32,.068],0x655f5a,-a,-.15)
      }
      const a=side*2.71
      strut(xyz(r,a,h),xyz(r,a,h+.9))
      if(j)strut(xyz(r-.82,a,h+.55),xyz(r,a,h+.9),.04)
      block(xyz(r,a,h+.04),[.20,.055,.11],0xffffff,-a,0,lamp)
    }
    if(side===1)for(let j=0;j<15;j++){
      const x=(j-7)*.18
      block([x,.002,7.4],[.176,.018,3.48],j%3===1?0x876043:0x906a4d)
    }
  }
  finish(root)
  const pools=new T.InstancedMesh(new T.PlaneGeometry(),spill,lights.length)
  lights.forEach(([x,y,z,w,d],i)=>{
    world.position.set(x,y,z);world.scale.set(w,d,1)
    world.rotation.set(-pi/2,0,0);world.updateMatrix();pools.setMatrixAt(i,world.matrix)
  })
  root.add(pools)
  const wash=pointLamp(0xffb974,0,14,2)
  wash.position.set(0,2.55,-3.88);root.add(wash)
  const glow=pointLamp(0xffdfaa,0,15,2)
  glow.position.set(0,5.3,-.6);root.add(glow)
  const kit=equipment(scene,root)
  let last='',skin
  function update(s,bodies){
    const site=siteOf(s)
    root.visible=!!site&&!s.practiceRoom
    if(root.visible){
      root.position.set(site.x,0,site.z)
      root.rotation.y=site.yaw||0
    }
    kit.update(s,root.visible?s.arena?.match:null,bodies)
    if(!root.visible)return
    const hour=s.sky?.light??s.sky?.hour??12
    const night=Math.min(1,Math.max(0,hour-17,7-hour))
    glow.intensity=45+night*63;wash.intensity=25+night*53
    spill.opacity=night*.31;pools.visible=night>0
    cedar.emissiveIntensity=.047+night*.51
    standard.emissive.setHex(0xcf7735);standard.emissiveIntensity=night*.035
    const m=s.arena?.match,game=m?.game||'open'
    const k=[game,m?.id,m?.event,Math.ceil(m?.left||0)].join('/')
    if(k!==last){last=k;panel(score,m);display.needsUpdate=true}
    if(game!==skin){skin=game;pad(g,game);map.needsUpdate=true}
  }
  function dispose(){
    kit.dispose()
    root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();if(o.isInstancedMesh)o.dispose()})
    root.removeFromParent();map.dispose();display.dispose();grain.dispose();lightMap.dispose()
  }
  return {update,dispose,head:kit.head}
}
