// Draws the block world. Every kind of block is one instanced mesh, and only cells that
// changed are touched, so thousands of blocks with running machines stay cheap.
import * as T from './vendor/three.module.min.js'
import {B,kinds,dirs,key,spot} from './grid.js'

const PI=Math.PI,col=c=>new T.Color(c)
const turns=[[0,0,0],[0,-PI/2,0],[0,PI,0],[0,PI/2,0],[PI/2,0,0],[-PI/2,0,0]].map(r=>new T.Quaternion().setFromEuler(new T.Euler(...r)))
const looks={wood:'log',plank:'plank',brick:'brick',stone:'stone',dirt:'soil',grass:'soil',sand:'soil',leaves:'leaf',gold:'metal'}

// A unit block for an entire instanced batch. Keep the simple six faces at a distance.
// The middle panel sits below its rim. Grooves change both depth and silhouette lighting.
export function blockGeometry(kind,detail='near'){
  if(!detail||detail==='far')return new T.BoxGeometry()
  const wood=['rug','lot','plank','wood','log'].includes(kind),brick=kind==='brick'
  const pos=[],uv=[],index=[],edges=[],r=wood?.037:.026,lip=.5-r
  for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
    const face=pos.length/3,u=axis===0?2:0,v=axis===1?2:1,hand=axis===2?sign:-sign
    const grain=wood
    const xs=grain?[-.5,-lip,-.422,-.14,.17,.422,lip,.5]:brick?[-.5,-lip,-.44,.44,lip,.5]:[-.5,-lip,lip,.5]
    const rows=[[-.5,0],[-lip,0]]
    if(grain){
      rows.push([-.422,.009])
      for(const [y,d,w] of [[-.281,.003,.008],[-.085,.002,.007],[.217,.004,.011]]){
        for(const s of [-1,0,1])rows.push([y+w*s,.009+(s?0:d),y,-s*d/(2*w)])
      }
      rows.push([.422,.009])
    }else if(brick)for(const y of [-.25,0,.25])rows.push([y-.02,0],[y,.018],[y+.02,0])
    rows.push([lip,0],[.5,0])
    for(const [j,[y,depth,line,slope]] of rows.entries())for(const [i,x] of xs.entries()){
      const a=Math.abs(x)===.5,b=Math.abs(y)===.5,t=r/Math.sqrt(1+Number(a)+Number(b))
      const cut=Math.abs(x)>=lip?0:depth
      const wave=line===undefined?0:.014*Math.sin(x*7+line*29)+.006*Math.cos(x*17-line*14)
      const p=[0,0,0],n=[0,0,0],k=face+j*xs.length+i
      p[axis]=sign*(lip+t-cut);p[u]=hand*(a?Math.sign(x)*(lip+t):x);p[v]=b?Math.sign(y)*(lip+t):y+wave
      pos.push(...p);uv.push(x+.5,y+.5)
      if(a||b){
        n[axis]=sign;n[u]=a?hand*Math.sign(x):0;n[v]=b?Math.sign(y):0
        edges.push([k,...n.map(q=>q*t/r)])
      }else if(slope&&Math.abs(x)<=.422){
        // The narrow groove and the wide flat next to it should not share an
        // area-weighted normal: use their mean slope at the lip of the cut.
        n[axis]=sign;n[v]=slope
        edges.push([k,...n.map(q=>q/Math.hypot(1,slope))])
      }
      if(i&&j)index.push(k-xs.length-1,k-xs.length,k,k-xs.length-1,k,k-1)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(index);geo.computeVertexNormals()
  for(const [i,x,y,z] of edges)geo.attributes.normal.setXYZ(i,x,y,z)
  return geo
}

// Keep the source order intact: decor animates newly placed pieces by instance index.
// One near and one far batch suffice even when a mesh contains several distant lots.
export function detailPieces(mesh,nearGeometry){
  const farGeometry=mesh.geometry,layers=mesh.layers.mask
  const eye=new T.Vector3(),previous=new T.Vector3(Infinity,0,0),m=new T.Matrix4(),color=new T.Color()
  const near=[],far=[],batches=[]
  let version=-1,tint=-1,count=-1
  function batch(geo){
    const b=new T.InstancedMesh(geo,mesh.material,mesh.instanceMatrix.count)
    b.castShadow=mesh.castShadow;b.receiveShadow=mesh.receiveShadow;b.frustumCulled=false
    b.layers.mask=layers;mesh.add(b);batches.push(b)
  }
  function fill(b,list){
    b.visible=true;b.count=list.length
    for(const [i,k] of list.entries()){
      mesh.getMatrixAt(k,m);b.setMatrixAt(i,m)
      if(mesh.instanceColor){mesh.getColorAt(k,color);b.setColorAt(i,color)}
    }
    b.instanceMatrix.needsUpdate=true
    if(b.instanceColor)b.instanceColor.needsUpdate=true
  }
  mesh.addEventListener('dispose',()=>{
    for(const b of batches){b.removeFromParent();b.dispose()}
  })
  return camera=>{
    if(!camera)return
    mesh.worldToLocal(eye.copy(camera.position||camera)).floor().addScalar(.5)
    if(eye.equals(previous)&&version===mesh.instanceMatrix.version&&tint===mesh.instanceColor?.version&&count===mesh.count)return
    previous.copy(eye);version=mesh.instanceMatrix.version;tint=mesh.instanceColor?.version;count=mesh.count
    const a=mesh.instanceMatrix.array
    near.length=far.length=0
    for(let i=0;i<count;i++){
      const j=16*i+12,d=(a[j]-eye.x)**2+(a[j+1]-eye.y)**2+(a[j+2]-eye.z)**2
      ;(d<64?near:far).push(i)
    }
    if(!near.length||!far.length){
      mesh.layers.mask=layers;mesh.geometry=near.length?nearGeometry:farGeometry
      for(const b of batches)b.visible=false
    }else{
      if(!batches.length){batch(nearGeometry);batch(farGeometry)}
      mesh.layers.mask=0;fill(batches[0],near);fill(batches[1],far)
    }
  }
}

export function createBlocks(parent,{texture,keep}){
  // ---------- Surfaces ----------
  const surface=(draw,clear)=>texture(128,128,c=>{if(!clear){c.fillStyle='#fff';c.fillRect(0,0,128,128)}draw(c)})
  const shade=(c,a)=>{c.fillStyle='rgba(20,24,30,'+a+')'},edge=c=>{c.strokeStyle='rgba(20,24,30,.26)';c.lineWidth=5;c.strokeRect(0,0,128,128);c.strokeStyle='rgba(255,255,255,.35)';c.lineWidth=2;c.strokeRect(5,5,118,118)}
  const noise=(c,n,a,size)=>{for(let i=0;i<n;i++){shade(c,Math.random()*a);const q=1+Math.random()*size;c.fillRect(Math.random()*128,Math.random()*128,q,q)}}
  const maps={
    smooth:surface(c=>{noise(c,260,.05,5);edge(c)}),
    plank:surface(c=>{for(let i=0;i<4;i++){shade(c,.03+.05*(i%2));c.fillRect(0,i*32,128,32);shade(c,.32);c.fillRect(0,i*32,128,2);c.fillRect((i*47+20)%128,i*32,2,32);for(let j=0;j<5;j++){shade(c,.09);c.fillRect(Math.random()*90,i*32+4+Math.random()*24,20+Math.random()*30,1)}}}),
    log:surface(c=>{for(let i=0;i<42;i++){shade(c,.05+Math.random()*.16);c.fillRect(i*3+Math.random()*2,0,1+Math.random()*2,128)}for(let i=0;i<3;i++){shade(c,.16);c.beginPath();c.ellipse(20+i*40,30+i*34,5,9,0,0,7);c.fill()}}),
    brick:surface(c=>{for(let r=0;r<4;r++)for(let i=-1;i<3;i++){shade(c,.02+Math.random()*.16);c.fillRect(i*64+(r%2)*32+3,r*32+3,58,26)}c.fillStyle='rgba(255,255,255,.4)';for(let r=0;r<=4;r++)c.fillRect(0,r*32-2,128,4);for(let r=0;r<4;r++)for(let i=0;i<3;i++)c.fillRect(i*64+(r%2)*32-2,r*32,4,32)}),
    stone:surface(c=>{for(let i=0;i<34;i++){shade(c,.03+Math.random()*.1);c.beginPath();c.ellipse(Math.random()*128,Math.random()*128,8+Math.random()*20,5+Math.random()*11,Math.random()*3,0,7);c.fill()}noise(c,200,.14,3)}),
    soil:surface(c=>{noise(c,900,.13,5)}),
    leaf:surface(c=>{noise(c,420,.34,11);c.fillStyle='rgba(255,255,255,.2)';for(let i=0;i<120;i++)c.fillRect(Math.random()*128,Math.random()*128,5,5)}),
    metal:surface(c=>{const g=c.createLinearGradient(0,0,128,128);g.addColorStop(0,'#fff');g.addColorStop(.5,'#cfcfcf');g.addColorStop(1,'#fff');c.fillStyle=g;c.fillRect(0,0,128,128);edge(c)}),
    glass:surface(c=>{c.fillStyle='rgba(255,255,255,.2)';c.fillRect(0,0,128,128);c.strokeStyle='rgba(255,255,255,.95)';c.lineWidth=8;c.strokeRect(0,0,128,128);c.fillStyle='rgba(255,255,255,.5)';c.beginPath();c.moveTo(24,60);c.lineTo(60,24);c.lineTo(72,24);c.lineTo(24,72);c.fill()},true)
  }
  const std=(map,more)=>keep(new T.MeshStandardMaterial({map,roughness:.78,...more}))
  const cube=keep(new T.BoxGeometry(1,1,1)),mats=Object.fromEntries(Object.entries(maps).map(([k,m])=>[k,k==='glass'?keep(new T.MeshStandardMaterial({map:m,transparent:true,roughness:.1,metalness:.1,depthWrite:false,side:T.DoubleSide})):std(m,k==='metal'?{metalness:.72,roughness:.28}:{})]))
  mats.ice=keep(new T.MeshStandardMaterial({map:maps.smooth,transparent:true,opacity:.78,roughness:.06,metalness:.05}))
  const painted=keep(new T.MeshStandardMaterial({vertexColors:true,roughness:.7})),lit=keep(new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})),shine=keep(new T.MeshBasicMaterial({map:maps.smooth,toneMapped:false}))

  // ---------- Models of parts, looking north (-Z), one cell is one unit ----------
  function model(list){
    const pos=[],nor=[],colr=[],ix=[],m=new T.Matrix4(),q=new T.Quaternion(),v=new T.Vector3(),n3=new T.Matrix3()
    for(const [shape,at,size,color,tilt=[0,0,0]] of list){
      const g=shape==='tube'?new T.CylinderGeometry(.5,.5,1,14):shape==='cone'?new T.ConeGeometry(.5,1,12):shape==='ball'?new T.SphereGeometry(.5,12,9):new T.BoxGeometry(1,1,1),c=col(color),base=pos.length/3
      m.compose(new T.Vector3(...at),q.setFromEuler(new T.Euler(...tilt.map(d=>d*PI/180))),new T.Vector3(...size));n3.getNormalMatrix(m)
      for(let i=0;i<g.attributes.position.count;i++){v.fromBufferAttribute(g.attributes.position,i).applyMatrix4(m);pos.push(v.x,v.y,v.z);v.fromBufferAttribute(g.attributes.normal,i).applyMatrix3(n3).normalize();nor.push(v.x,v.y,v.z);colr.push(c.r,c.g,c.b)}
      for(const i of g.index.array)ix.push(base+i);g.dispose()
    }
    if(!pos.length)return null
    const g=keep(new T.BufferGeometry());g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('color',new T.Float32BufferAttribute(colr,3));g.setIndex(ix);return g
  }
  const F=-.5,grey='#6b7075',iron='#b6bdc2',dark='#33383d',red='#ff5a3c',off='#5a1d18',warm='#ffd98a'
  const post=(on,x,z)=>[[['box',[x,F+.27,z],[.09,.26,.09],'#8a6b4a']],[['box',[x,F+.43,z],[.12,.12,.12],on?red:off]]]
  // Each entry returns [body parts, glowing parts] for off and on.
  const parts={
    lever:on=>[[['box',[0,F+.08,0],[.34,.16,.44],'#7a7f83'],['box',[0,F+.34,on?-.15:.15],[.09,.52,.09],'#8a6b4a',[on?-32:32,0,0]]],[['ball',[0,F+.58,on?-.3:.3],[.15,.15,.15],on?red:'#7c3b33']]],
    button:on=>[[['box',[0,F+.05,0],[.5,.1,.5],grey],['box',[0,F+(on?.1:.16),0],[.3,on?.08:.16,.3],'#c7b69a']],on?[['box',[0,F+.145,0],[.2,.02,.2],red]]:[]],
    plate:on=>[[['box',[0,F+(on?.02:.05),0],[.86,on?.04:.1,.86],on?'#97907f':'#b9b2a3']],[]],
    sensor:on=>[[['box',[0,0,0],[1,1,1],'#3a6f7c'],['box',[0,0,-.46],[.7,.7,.12],dark]],[['ball',[0,0,-.5],[.34,.34,.18],on?'#7ff6ff':'#12363d']]],
    daylight:on=>[[['box',[0,-.2,0],[1,.6,1],'#8a6b4a'],['box',[0,.13,0],[.9,.06,.9],'#2f4f86']],on?[['box',[0,.17,0],[.62,.02,.62],'#9fd1ff']]:[]],
    clock:on=>[[['box',[0,0,0],[1,1,1],'#a8893c'],['tube',[0,0,-.49],[.74,.06,.74],'#f4efe4',[90,0,0]],['box',[0,.12,-.53],[.05,.28,.03],dark],['box',[.1,0,-.53],[.22,.05,.03],dark]],[['ball',[0,.5,0],[.2,.2,.2],on?warm:'#4a3a16']]],
    battery:()=>[[['box',[0,-.05,0],[1,.9,1],'#3a3f45'],['box',[0,-.1,0],[1.01,.42,1.01],'#b5342a'],['tube',[-.22,.45,0],[.2,.12,.2],'#d9a93a'],['tube',[.22,.45,0],[.2,.12,.2],iron]],[['box',[0,-.1,-.51],[.1,.3,.02],warm,[0,0,-20]]]],
    torch:on=>[[['box',[0,F+.26,0],[.1,.52,.1],'#8a6b4a']],[['ball',[0,F+.58,0],[.2,.24,.2],on?red:off]]],
    repeater:on=>{const a=post(on,0,-.26),b=post(on,0,.18);return [[['box',[0,F+.07,0],[.94,.14,.94],'#c9b7ae'],['cone',[0,F+.15,-.02],[.2,.24,.05],'#8c1d1d',[-90,0,0]],...a[0],...b[0]],[...a[1],...b[1]]]},
    and:on=>{const a=post(on,0,-.28),b=post(on,-.28,.12),c=post(on,.28,.12);return [[['box',[0,F+.07,0],[.94,.14,.94],'#7fa3b8'],...a[0],...b[0],...c[0]],[...a[1],...b[1],...c[1]]]},
    observer:on=>[[['box',[0,0,0],[1,1,1],grey],['box',[0,.04,-.49],[.8,.62,.06],dark],['box',[-.2,.14,-.53],[.18,.14,.03],iron],['box',[.2,.14,-.53],[.18,.14,.03],iron]],[['box',[0,0,.505],[.24,.24,.02],on?red:off]]],
    lamp:on=>[on?[]:[['box',[0,0,0],[.98,.98,.98],'#8a5a26']].concat(cage('#4b3b2c')),on?[['box',[0,0,0],[.96,.96,.96],'#ffe3a0']].concat(cage('#d79a4c')):[]],
    piston:()=>[[['box',[0,0,.13],[1,1,.74],'#8f949a'],['box',[0,0,-.38],[1,1,.24],'#c9a266']],[]],
    sticky:()=>[[['box',[0,0,.13],[1,1,.74],'#8f949a'],['box',[0,0,-.36],[1,1,.2],'#c9a266'],['box',[0,0,-.48],[.92,.92,.05],'#7fc25a']],[]],
    'piston out':()=>[[['box',[0,0,.13],[1,1,.74],'#8f949a'],['box',[0,0,-.36],[.26,.26,.3],iron]],[]],
    head:()=>[[['box',[0,0,-.38],[1,1,.24],'#c9a266'],['box',[0,0,.2],[.26,.26,.94],iron]],[]],
    'head sticky':()=>[[['box',[0,0,-.35],[1,1,.2],'#c9a266'],['box',[0,0,-.47],[.92,.92,.06],'#7fc25a'],['box',[0,0,.2],[.26,.26,.94],iron]],[]],
    door:on=>[on?[['box',[-.44,0,.42],[.14,1,.9],'#94632f'],['box',[-.35,0,.72],[.05,.1,.1],'#d9a93a']]:[['box',[0,0,0],[1,1,.14],'#94632f'],['box',[0,.02,0],[.6,.6,.16],'#a9763d'],['box',[.38,0,-.1],[.1,.1,.06],'#d9a93a'],['box',[.38,0,.1],[.1,.1,.06],'#d9a93a']],[]],
    note:on=>[[['box',[0,0,0],[1,1,1],'#8a4f7d'],['box',[0,.49,0],[.84,.04,.84],'#5e3355'],['box',[.12,.53,-.06],[.05,.04,.42],'#f4efe4'],['ball',[.02,.53,.14],[.22,.06,.16],'#f4efe4']],on?[['box',[0,.52,0],[.9,.01,.9],'#ff9be4']]:[]],
    motor:on=>[[['box',[0,0,.08],[1,1,.84],'#5f6b76'],['tube',[0,0,-.4],[.62,.16,.62],iron,[90,0,0]],['box',[0,.44,.08],[.7,.16,.5],dark]],[['box',[0,.53,.08],[.4,.02,.2],on?'#8dff9a':'#1d3a22']]],
    fan:()=>[[['box',[0,0,.2],[1,1,.6],'#a9c4cf'],['box',[0,.46,-.3],[1,.08,.4],'#7d98a3'],['box',[0,-.46,-.3],[1,.08,.4],'#7d98a3'],['box',[.46,0,-.3],[.08,1,.4],'#7d98a3'],['box',[-.46,0,-.3],[.08,1,.4],'#7d98a3']],[]],
    blades:()=>[[['box',[0,0,-.3],[.78,.16,.05],'#f4efe4',[24,0,0]],['box',[0,0,-.3],[.16,.78,.05],'#f4efe4',[0,24,0]],['ball',[0,0,-.32],[.2,.2,.14],dark]],[]],
    belt:on=>[[['box',[0,-.05,0],[1,.9,1],'#3b4045'],['box',[0,.43,0],[.86,.1,1],'#24272b'],['box',[.47,.45,0],[.06,.14,1],iron],['box',[-.47,.45,0],[.06,.14,1],iron]],[-.3,.1].flatMap(z=>[['box',[-.14,.485,z],[.34,.01,.1],on?'#ffd23c':'#6b6440',[0,40,0]],['box',[.14,.485,z],[.34,.01,.1],on?'#ffd23c':'#6b6440',[0,-40,0]]])],
    launcher:()=>[[['box',[0,0,.06],[1,1,.88],'#73675c'],['tube',[0,0,-.4],[.56,.22,.56],dark,[90,0,0]],['tube',[0,0,-.5],[.36,.04,.36],'#ff8a3c',[90,0,0]]],[]],
    rocket:()=>[[['box',[.1,F+.3,0],[.04,.6,.04],'#8a6b4a'],['tube',[0,F+.42,0],[.2,.44,.2],'#d14b62'],['cone',[0,F+.72,0],[.26,.2,.26],'#f0c02e']],[]],
    spring:()=>[[['box',[0,-.36,0],[1,.28,1],'#3f7d46'],['tube',[0,-.1,0],[.5,.3,.5],iron],['tube',[0,.08,0],[.4,.2,.4],dark],['box',[0,.34,0],[1,.32,1],'#6fbf73']],[]],
    dial:on=>[[['box',[0,F+.06,0],[.72,.12,.72],'#3b4854'],['tube',[0,F+.17,0],[.5,.1,.5],'#d9dee2'],['box',[0,F+.23,-.13],[.07,.04,.2],red]],on?[['tube',[0,F+.13,0],[.6,.03,.6],'#7ff6ff']]:[]],
    compare:on=>{const a=post(on,0,-.28);return [[['box',[0,F+.07,0],[.94,.14,.94],'#8d7fb8'],['cone',[0,F+.16,.14],[.4,.06,.36],'#f4efe4',[-90,0,0]],...a[0]],a[1]]},
    counter:on=>[[['box',[0,0,0],[1,1,1],'#3e6f5a'],['box',[0,.06,.5],[.84,.6,.03],'#10201a'],['box',[0,.06,-.5],[.3,.3,.03],on?red:off]],[]],
    toggle:on=>[[['box',[0,0,0],[1,1,1],'#a86f4e'],['box',[0,.5,0],[.7,.04,.4],'#4b3b2c'],['box',[on?.16:-.16,.55,0],[.24,.1,.3],'#f4efe4']],[['box',[0,0,-.505],[.24,.24,.02],on?red:off]]],
    display:()=>[[['box',[0,0,.04],[1,1,.92],'#1d2a33'],['box',[0,0,-.43],[1,1,.06],'#33434f'],['box',[0,0,-.465],[.88,.72,.02],'#07130f']],[]],
    chip:on=>[[['box',[0,-.06,0],[.96,.88,.96],'#234b3f'],['box',[0,.4,0],[.6,.1,.6],'#15181b'],...[-.2,0,.2].flatMap(q=>[['box',[.41,.39,q],[.22,.03,.07],'#d9a93a'],['box',[-.41,.39,q],[.22,.03,.07],'#d9a93a'],['box',[q,.39,.41],[.07,.03,.22],'#d9a93a'],['box',[q,.39,-.41],[.07,.03,.22],'#d9a93a']])],[['box',[.18,.46,-.18],[.08,.02,.08],on?'#8dff9a':'#7a2a20']]],
    chest:on=>[[['box',[0,-.16,.02],[.92,.56,.72],'#9a6a35'],['box',[0,-.16,.02],[.95,.08,.75],'#5c3d1e'],['box',[-.34,-.16,.02],[.09,.58,.76],'#c9a24a'],['box',[.34,-.16,.02],[.09,.58,.76],'#c9a24a'],...(on?[['box',[0,.36,.42],[.94,.7,.16],'#a87540',[-14,0,0]],['box',[-.34,.36,.42],[.1,.72,.18],'#c9a24a',[-14,0,0]],['box',[.34,.36,.42],[.1,.72,.18],'#c9a24a',[-14,0,0]]]:[['box',[0,.2,.02],[.94,.18,.74],'#a87540'],['box',[-.34,.2,.02],[.1,.2,.77],'#c9a24a'],['box',[.34,.2,.02],[.1,.2,.77],'#c9a24a'],['box',[0,.08,-.36],[.16,.2,.06],'#f0d27a']])],[]],
    sign:()=>[[['box',[0,-.3,0],[.08,.42,.08],'#7c5335'],['box',[0,.14,0],[.98,.62,.07],'#c79a63'],['box',[0,.44,0],[1,.05,.09],'#7c5335'],['box',[0,-.16,0],[1,.05,.09],'#7c5335']],[]],
    sapling:()=>[[['box',[0,F+.25,0],[.07,.5,.07],'#7c5335'],['ball',[0,F+.62,0],[.5,.4,.5],'#5fae4e'],['ball',[.16,F+.42,.08],[.28,.22,.28],'#79c465']],[]],
    flower:()=>[[['box',[0,F+.24,0],[.04,.48,.04],'#4c9a4f'],['ball',[.09,F+.18,0],[.2,.05,.1],'#5fae4e'],...[0,72,144,216,288].map(a=>['ball',[.11*Math.cos(a*PI/180),F+.54,.11*Math.sin(a*PI/180)],[.17,.07,.17],'#ffffff'])],[['ball',[0,F+.57,0],[.12,.1,.12],'#ffd23c']]],
    torchlight:()=>[[['box',[0,F+.3,0],[.09,.6,.09],'#6a4a2c'],['tube',[0,F+.6,0],[.2,.1,.2],dark]],[['ball',[0,F+.74,0],[.2,.28,.2],'#ffc46b']]],
    ladder:()=>[[['box',[-.34,0,.42],[.09,1,.09],'#a87b48'],['box',[.34,0,.42],[.09,1,.09],'#a87b48'],...[-.36,-.12,.12,.36].map(y=>['box',[0,y,.42],[.68,.07,.07],'#c1935b'])],[]],
    dot:()=>[[],[['box',[0,F+.035,0],[.3,.05,.3],'#ffffff']]],arm:()=>[[],[['box',[0,F+.03,-.32],[.16,.04,.36],'#ffffff']]],rise:()=>[[],[['box',[0,0,-.48],[.16,1,.04],'#ffffff']]]
  }
  function cage(c){const out=[];for(const a of [-.47,.47])for(const b of [-.47,.47])out.push(['box',[a,b,0],[.08,.08,1.01],c],['box',[a,0,b],[.08,1.01,.08],c],['box',[0,a,b],[1.01,.08,.08],c]);return out}

  // ---------- Buckets ----------
  const buckets=new Map(),matrix=new T.Matrix4(),white=col('#ffffff')
  function bucket(id){
    let b=buckets.get(id);if(b)return b
    const [type,name,state]=id.split(':'),list=[]
    if(type==='cube')list.push([cube,mats[name]])
    else if(type==='near')list.push([keep(blockGeometry(name)),mats[name]])
    else if(type==='glow')list.push([cube,shine])
    else{const [body,glow]=parts[name](state==='1').map(model);if(body)list.push([body,painted]);if(glow)list.push([glow,lit])}
    b={id,list,keys:[],at:new Map(),room:0,meshes:[],fresh:false};buckets.set(id,b);return b
  }
  function grow(b,n){
    const room=Math.max(32,b.room);let next=room;while(next<n)next*=2
    if(next===b.room)return
    b.meshes=b.list.map(([geo,mat],i)=>{
      const m=new T.InstancedMesh(geo,mat,next),old=b.meshes[i];m.frustumCulled=false;m.castShadow=mat!==lit&&mat!==shine&&!mat.transparent;m.receiveShadow=mat!==lit&&mat!==shine
      m.setColorAt(0,white);if(old){m.instanceMatrix.array.set(old.instanceMatrix.array);m.instanceColor.array.set(old.instanceColor.array);old.removeFromParent();old.dispose()}
      parent.add(m);return m
    });b.room=next
  }
  function add(id,k,m,c){
    const b=bucket(id);let i=b.at.get(k)
    if(i===undefined){i=b.keys.length;if(i>=b.room)grow(b,i+1);b.keys.push(k);b.at.set(k,i)}
    for(const q of b.meshes){q.setMatrixAt(i,m);q.setColorAt(i,c)}b.fresh=true
  }
  function drop(id,k){
    const b=buckets.get(id),i=b?.at.get(k);if(i===undefined)return
    const last=b.keys.length-1,moved=b.keys[last]
    if(i!==last){for(const q of b.meshes){q.getMatrixAt(last,matrix);q.setMatrixAt(i,matrix);q.instanceColor.array.copyWithin(i*3,last*3,last*3+3)}b.keys[i]=moved;b.at.set(moved,i)}
    b.keys.pop();b.at.delete(k);b.fresh=true
  }

  // ---------- Which model a cell shows ----------
  const worn=new Map(),glows=new Map(),fans=new Map(),p=new T.Vector3(),one=new T.Vector3(B,B,B),tint=new Map()
  const cubes=new Map(),eye=new T.Vector3(Infinity,Infinity,Infinity)
  const detailed=(x,y,z)=>(eye.x-x)**2+(eye.y-y)**2+(eye.z-z)**2<16**2
  let cells={}
  const at=(x,y,z)=>cells[key(x,y,z)],solid=c=>c&&kinds[c[0]]?.solid
  const live=['#3a0c0e','#ff3a26'].map(col)
  function shadeOf(kind,x,y,z){const q=(x*7+y*13+z*5&3),id=kind+q;if(!tint.has(id))tint.set(id,col(kinds[kind].color).offsetHSL(0,0,(q-1.5)*.012));return tint.get(id)}
  function wear(k){
    for(const id of worn.get(k)||[])drop(id[0],id[1])
    worn.delete(k);glows.delete(k);fans.delete(k);cubes.delete(k)
    const c=cells[k];if(!c)return
    const [x,y,z]=spot(k),[kind,dir=0,on=0]=c,K=kinds[kind];if(!K)return
    p.set((x+.5)*B,(y+.5)*B,(z+.5)*B)
    const ids=[],put=(id,m,colour=white,tag=k)=>{add(id,tag,m,colour);ids.push([id,tag])},turned=d=>matrix.compose(p,turns[d],one)
    if(kind==='light'){put('glow:x',turned(0),shadeOf(kind,x,y,z));glows.set(k,[p.x,p.y,p.z,'#ffe9a0',1])}
    else if(kind==='wire'){
      const level=on/15,colour=live[0].clone().lerp(live[1],on?.35+.65*level:0);put('part:dot',turned(0),colour)
      for(let d=0;d<4;d++){
        const [a,,b]=dirs[d],n=at(x+a,y,z+b),up=at(x+a,y+1,z+b),down=at(x+a,y-1,z+b),roof=solid(at(x,y+1,z))
        const climb=!roof&&solid(n)&&up?.[0]==='wire'
        if(n&&(n[0]==='wire'||kinds[n[0]]?.part)||climb||!solid(n)&&down?.[0]==='wire')put('part:arm',turned(d),colour,k+'#'+d)
        if(climb)put('part:rise',turned(d),colour,k+'^'+d)
      }
    }
    else if(K.part||K.plant||K.climb||['torchlight','head','sign'].includes(kind)){
      let name=kind,d=K.dir||kind==='lever'||kind==='head'?dir:0,state=on?1:0,colour=white
      if(kind==='lever'&&d>3)d=0
      if((kind==='piston'||kind==='sticky'))name=on?'piston out':kind,state=0
      if(kind==='head'){const [a,b,e]=dirs[dir];name=at(x-a,y-b,z-e)?.[0]==='sticky'?'head sticky':'head';state=0}
      if(kind==='door')d=solid(at(x+1,y,z))||solid(at(x-1,y,z))?0:solid(at(x,y,z+1))||solid(at(x,y,z-1))?1:0
      if(kind==='ladder')d=[0,1,2,3].find(q=>solid(at(x-dirs[q][0],y,z-dirs[q][2])))??0
      if(kind==='flower')colour=col(['#e86a92','#ffd25a','#8fb7ff','#ffffff'][(x*5+z*3)&3])
      if(kind==='note')colour=white
      put('part:'+name+':'+state,turned(d),colour)
      if(kind==='fan'){put('part:blades:0',turned(d),white,k+'*');fans.set(k,{q:turns[d],at:p.clone(),on:!!on})}
      if(on&&['lamp','torch'].includes(kind)||kind==='torchlight')glows.set(k,[p.x,p.y+(kind==='lamp'?0:.05),p.z,kind==='torch'?'#ff5a3c':'#ffcf87',kind==='lamp'?1.1:kind==='torch'?.42:.8])
    }
    else if(kind==='glass'||kind==='ice')put('cube:'+kind,turned(0),shadeOf(kind,x,y,z))
    else{
      const near=detailed(x,y,z)
      put((near?'near:':'cube:')+(looks[kind]||'smooth'),turned(0),shadeOf(kind,x,y,z))
      cubes.set(k,{x,y,z,near})
    }
    worn.set(k,ids)
  }
  let seen=0
  function refresh(s){
    const news=s.news;if(!news||news.n===seen&&cells===s.blocks)return false
    seen=news.n
    if(news.all&&!news.done||cells!==s.blocks){
      for(const k of [...worn.keys()])if(!s.blocks[k]){cells=s.blocks;wear(k)}
      cells=s.blocks;for(const k in cells)wear(k)
    }else{
      const list=new Set()
      for(const k of news.list){list.add(k);const [x,y,z]=spot(k);for(const [a,b,c] of dirs)for(const e of [-1,0,1]){const n=key(x+a,y+b+(b?0:e),z+c),q=cells[n]?.[0];if(q==='wire'||q==='door'||q==='ladder')list.add(n)}}
      for(const k of list)wear(k)
    }
    news.done=true;news.list=[]
    return true
  }
  // ---------- Every frame ----------
  const angles=new Map(),q=new T.Quaternion(),axis=new T.Vector3(),centre=new T.Vector3(),turn=new T.Matrix4(),back=new T.Matrix4(),result=new T.Matrix4(),rest=new Map()
  let moving=new Set()
  function animate(s,dt,time,camera){
    // Crossing a metre boundary only transfers cells in the changed distance band.
    if(camera){
      const {x,y,z}=camera.position||camera
      const a=Math.floor(x)/B+.5,b=Math.floor(y)/B+.5,c=Math.floor(z)/B+.5
      if(a!==eye.x||b!==eye.y||c!==eye.z){
        eye.set(a,b,c)
        const changed=[]
        for(const [k,r] of cubes)if(detailed(r.x,r.y,r.z)!==r.near)changed.push(k)
        for(const k of changed)wear(k)
      }
    }
    refresh(s)
    const now=new Set()
    for(const [k,r] of Object.entries(s.spin||{})){
      let a=angles.get(k);if(a===undefined)a=r.angle
      a+=r.speed*.9*dt;const gap=r.angle-a;a=Math.abs(gap)>1.2?r.angle:a+gap*Math.min(1,dt*5);angles.set(k,a)
      const [x,y,z]=spot(k);centre.set((x+.5)*B,(y+.5)*B,(z+.5)*B);axis.set(...dirs[r.dir]);q.setFromAxisAngle(axis,a)
      turn.makeRotationFromQuaternion(q).setPosition(centre);back.makeTranslation(-centre.x,-centre.y,-centre.z);turn.multiply(back)
      for(const t of r.cells){now.add(t);for(const [id,tag] of worn.get(t)||[]){const b=buckets.get(id),i=b.at.get(tag);if(i===undefined)continue;const mark=id+'|'+tag;if(!rest.has(mark)){b.meshes[0].getMatrixAt(i,matrix);rest.set(mark,{m:matrix.clone(),k:t})}result.multiplyMatrices(turn,rest.get(mark).m);for(const e of b.meshes)e.setMatrixAt(i,result);b.fresh=true}}
    }
    // A group that came to rest sits exactly in the grid again.
    for(const t of moving)if(!now.has(t))wear(t)
    if(moving.size)for(const [mark,v] of rest)if(!now.has(v.k))rest.delete(mark)
    for(const k of angles.keys())if(!s.spin?.[k])angles.delete(k)
    moving=now
    for(const [k,f] of fans)if(f.on&&!now.has(k)){const b=buckets.get('part:blades:0'),i=b.at.get(k+'*');q.setFromAxisAngle(axis.set(0,0,1),time*16).premultiply(f.q);result.compose(f.at,q,one);for(const e of b.meshes)e.setMatrixAt(i,result);b.fresh=true}
    for(const b of buckets.values())if(b.fresh){b.fresh=false;for(const m of b.meshes){m.count=b.keys.length;m.visible=m.count>0;m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true}}
  }
  // The first block or the ground on a line of sight, cell by cell.
  function hit(from,dir,far=90){
    const c=[from.x,from.y,from.z].map(v=>Math.floor(v/B)),d=[dir.x,dir.y,dir.z],o=[from.x,from.y,from.z],step=d.map(Math.sign),next=d.map((v,i)=>v?((c[i]+(v>0?1:0))*B-o[i])/v:Infinity),size=d.map(v=>v?Math.abs(B/v):Infinity);let face=1,t=0
    while(t<far){
      if(c[1]>=0&&c[1]<44&&cells[key(...c)]){const side=[0,0,0];side[face]=-step[face];return {cell:c,next:c.map((v,i)=>v+side[i]),t}}
      if(c[1]<0)return {ground:true,next:[c[0],0,c[2]],t}
      face=next[0]<next[1]?next[0]<next[2]?0:2:next[1]<next[2]?1:2;t=next[face];next[face]+=size[face];c[face]+=step[face]
    }
    return null
  }
  return {animate,hit,glows,get size(){return worn.size},dispose(){for(const b of buckets.values())for(const m of b.meshes)m.dispose()}}
}
