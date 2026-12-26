// One cell is one unit here. Joinery, hardware and the printer share the same geometry.
import {foliage} from './blockplants.js'
import {solidGeometry} from './shapes3d.js'
import * as T from './vendor/three.module.min.js'
const V=T.Vector3,PI=Math.PI
const geo=(p,n,t,ix,c)=>{
  const g=new T.BufferGeometry()
  for(const [name,a,stride] of [['position',p,3],['normal',n,3],['uv',t,2],['color',c,3]])if(a)g.setAttribute(name,new T.Float32BufferAttribute(a,stride))
  g.setIndex(ix)
  return g
}

// Six inset faces, twelve chamfers and eight corners use the same 24 vertices.
// Interpolating their normals gives a soft highlight without subdividing every edge.
export function easedBox(w=1,h=1,d=1,r=.012,mask=0){
  const size=[w/2,h/2,d/2],p=[],n=[],t=[],ix=[],corners=[]
  r=Math.min(r,...size.map(x=>x*.46))
  function tri(i,j,k){
    const a=new V().fromArray(p,3*i),b=new V().fromArray(p,3*j),c=new V().fromArray(p,3*k)
    if(b.sub(a).cross(c.sub(a)).dot(a)<0)ix.push(i,k,j)
    else ix.push(i,j,k)
  }
  for(let i=0;i<8;i++){
    const dir=[0,1,2].map(a=>(i>>a)&1?1:-1)
    corners[i]=[]
    for(let a=0;a<3;a++){
      const s=dir.map((v,b)=>v*(size[b]-(a===b?0:r)))
      corners[i].push(p.length/3);p.push(...s);n.push(...dir.map((v,b)=>a===b?v:0))
      t.push(.5+(a===0?-s[2]:s[0])*(a===1?1:dir[a]),.5+(a===1?-s[2]*dir[a]:s[1]))
    }
    if(r)tri(...corners[i])
  }
  for(let a=0;a<3;a++){
    const b=(a+1)%3,c=(a+2)%3
    for(let i=0;i<8;i++)if(!(i>>a&1)){
      const j=i|1<<a
      if(r){tri(corners[i][b],corners[i][c],corners[j][c]);tri(corners[i][b],corners[j][c],corners[j][b])}
    }
    for(let sign=0;sign<2;sign++){
      if(mask & (1<<[[3,1],[5,4],[0,2]][a][sign]))continue
      const i=sign<<a,q=[i,i|1<<b,i|1<<b|1<<c,i|1<<c].map(k=>corners[k][a])
      tri(q[0],q[1],q[2]);tri(q[0],q[2],q[3])
    }
  }
  return geo(p,n,t,ix)
}

// Bake each subassembly once. Every instance keeps only its transform and tint.
export function joinPieces(list){
  const p=[],n=[],t=[],ix=[],colors=[],v=new V(),c=new T.Color()
  for(const [g,color='#ffffff'] of list){
    const {position:P,normal:N,uv:uv,color:C}=g.attributes,base=p.length/3
    c.set(color)
    for(let i=0;i<P.count;i++){
      v.fromBufferAttribute(P,i);p.push(v.x,v.y,v.z)
      v.fromBufferAttribute(N,i);n.push(v.x,v.y,v.z)
      if(uv)t.push(uv.getX(i),uv.getY(i));else t.push(0,0)
      if(C)colors.push(c.r*C.getX(i),c.g*C.getY(i),c.b*C.getZ(i));else colors.push(c.r,c.g,c.b)
    }
    if(g.index)for(const i of g.index.array)ix.push(base+i)
    else for(let i=0;i<P.count;i++)ix.push(base+i)
    g.dispose()
  }
  return geo(p,n,t,ix,colors)
}

export function carvedGeometry(voxels){
  // Greedy rectangles per slice. A solid 8^3 cube still costs just twelve triangles.
  const p=[],n=[],t=[],ix=[]
  const filled=v=>v.every(i=>i>=0&&i<8)&&voxels[v[0]+8*v[2]+64*v[1]]==='1'
  for(let a=0;a<3;a++)for(const sign of [-1,1])for(let z=0;z<8;z++){
    const b=(a+1)%3,c=(a+2)%3,mask=new Uint8Array(64),q=[0,0,0]
    for(let j=0;j<64;j++){
      q[a]=z;q[b]=j%8;q[c]=j>>3
      if(!filled(q))continue
      q[a]+=sign;if(!filled(q))mask[j]=1
    }
    for(let i=0;i<64;i++)if(mask[i]){
      let w=1,h=1
      while(i%8+w<8&&mask[i+w])w++
      outer:while((i>>3)+h<8){
        for(let x=0;x<w;x++)if(!mask[i+8*h+x])break outer
        h++
      }
      for(let y=0;y<h;y++)mask.fill(0,i+y*8,i+y*8+w)
      const k=p.length/3
      for(const [x,y] of [[0,0],[w,0],[w,h],[0,h]]){
        q[a]=z+(sign>0?1:0);q[b]=i%8+x;q[c]=(i>>3)+y;p.push(...q.map(v=>v/8-.5))
        n.push(a===0?sign:0,a===1?sign:0,a===2?sign:0)
        t.push((a===0?8-q[2]:q[0])/8,(a===1?8-q[2]:q[1])/8)
      }
      if(sign>0)ix.push(k,k+1,k+2,k,k+2,k+3)
      else ix.push(k,k+2,k+1,k,k+3,k+2)
    }
  }
  return geo(p,n,t,ix)
}

function prism(points,depth,bevel=.007){
  const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)))
  return new T.ExtrudeGeometry(shape,{bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:1,depth:depth-2*bevel}).translate(0,0,-depth/2+bevel)
}
const brass='#be9360',iron='#4a4e4d',brown='#633f25'
const grain=['#ffffff','#ede8e3','#f6f0e9','#e4dbd0']
export function profile(k){
  const f=k.family,m=k.material||k.name
  if(k.clear||f==='glass')return 'glass'
  if(k.glow)return 'light'
  if(f==='wood'||m==='wood'||m==='plank'||m==='oak'||m==='walnut')return 'wood'
  if(m==='terracotta')return 'tile'
  if(f==='brick'||m==='brick')return 'brick'
  if(f==='metal'||m==='metal'||m==='gold')return 'metal'
  if(f==='fabric'||m==='cloth')return 'cloth'
  if(f==='roof'||m==='tile')return 'tile'
  if(f==='floor'&&/parquet|wood|oak/.test(k.name))return 'wood'
  if(['sand','grass','leaves','dirt','soil'].includes(m)||f==='nature')return 'earth'
  return 'stone'
}
const distinct=new Set(['grass','parquet','leaves','bamboo','cobblestone','gravel','shingle'])
export const surfaceDetail=k=>distinct.has(k.name)?k.name:''
export function architecture(k,near=true,mask=0,open=false){
  const parts=new Map(),f=k.form||'cube',mat=profile(k),r=near?.012:0
  function add(g,c='#ffffff',m=mat){
    if(!parts.has(m))parts.set(m,[])
    parts.get(m).push([g,c])
  }
  function box(x,y,z,w,h,d,c,m,bevel=r){
    add(easedBox(w,h,d,bevel).translate(x,y,z),c,m)
  }
  function pole(x,y,z,d,h,c,m){
    add(new T.CylinderGeometry(d/2,d/2,h,near?20:8).translate(x,y,z),c,m)
  }
  if(k.assets&&k.ref)add(solidGeometry(k.assets,k.ref))
  else if(k.voxels)add(carvedGeometry(k.voxels))
  else if(f==='slab')box(0,-.25,0,1,.5,1)
  else if(f==='stair'||f==='corner stair'){
    for(let i=0;i<3;i++){
      box(0,i/3-1/3,-i/6,1,1/3,1-i/3,grain[i])
      if(f==='corner stair'&&i)box(-i/6,i/3-1/3,.5-i/6,1-i/3,1/3,i/3,grain[i])
    }
  }
  else if(f==='wall')box(0,0,0,1,1,.24)
  else if(f==='beam')box(0,.34,0,1,.32,.34)
  else if(f==='pillar')box(0,0,0,.38,1,.38)
  else if(f==='arch'){
    const p=[[-.493,-.493],[-.347,-.493],[-.347,-.02]]
    for(let j=1;j<=20;j++)p.push([-.347*Math.cos(j*PI/20),.347*Math.sin(j*PI/20)-.02])
    add(prism([...p,[.347,-.493],[.493,-.493],[.493,.493],[-.493,.493]],.36))
  }
  else if(f==='roof slope'||f==='ridge'){
    const slope=f==='roof slope'
    const g=prism([[-.49,-.49],[.49,-.49],slope?[-.49,.485]:[0,.485]],.998)
    if(slope)g.rotateY(-PI/2)
    add(g)
    if(slope&&near)for(let i=0;i<4;i++){
      const z=(i-1.5)/4
      add(easedBox(.999,.028,.354,.006).rotateX(PI/4).translate(0,.012-z,z),grain[i])
    }
  }
  else if(f==='window'||f==='pane'){
    if(f==='window'){
      for(const s of [-1,1]){box(.464*s,0,0,.072,1,.145);box(0,.464*s,0,.856,.072,.16)}
      if(near)for(const s of [-1,1]){box(.422*s,0,0,.02,.851,.065,iron,'trim');box(0,.422*s,0,.83,.02,.065,iron,'trim')}
      box(0,0,0,.84,.84,.044,'#c6e3e2','glass')
    }else{
      add(easedBox(1,1,.08,0,mask),'#ffffff','glass')
      // A perimeter gasket only where a panel run ends.
      for(const side of [-1,1]){
        if(!(mask&(side<0?8:2)))box(side*.478,0,0,.044,1,.109,'#343737','trim',.004)
        if(!(mask&(side<0?32:16)))box(0,side*.478,0,1,.044,.109,'#343737','trim',.004)
      }
    }
  }
  else if(f==='railing'||f==='fence'||f==='gate'){
    const fence=f==='fence',gate=f==='gate'
    if(fence){
      box(0,-.02,0,.15,.96,.15)
      box(0,.48,0,.18,.04,.18)
      for(let d=0;d<4;d++)if(mask>>d&1||!mask&&d%2){
        for(const y of [-.19,.25])add(easedBox(.46,.12,.075,r).translate(.27,y,0).rotateY((1-d)*PI/2))
      }
    }else{
      const g=[]
      const rail=(x,y,z,w,h,d,c)=>g.push([easedBox(w,h,d,r).translate(x,y,z),c])
      for(const y of [-.393,.44])rail(0,y,0,.998,.1,.12)
      for(let i=0;i<(gate?5:6);i++)rail((i-(gate?2:2.5))/(gate?5:6),.023,0,gate?.146:.035,.75,.045)
      if(gate)rail(.385,.24,-.065,.14,.04,.03,brass)
      const model=joinPieces(g)
      if(open&&gate)model.translate(.5,0,0).rotateY(-PI/2).translate(-.45,0,0)
      add(model)
    }
  }
  else if(f==='trapdoor'){
    const g=[]
    for(let i=0;i<5;i++)g.push([easedBox(.20,.12,.996,r).translate((i-2)*.2,-.44,0),grain[i%4]])
    const door=joinPieces(g)
    if(open)door.translate(0,.44,-.44).rotateX(PI/2).translate(0,0,.44)
    add(door)
  }
  else if(f==='curtain'){
    const g=new T.PlaneGeometry(1,1,near?48:12,4),p=g.attributes.position
    for(let i=0;i<p.count;i++)p.setZ(i,.03*Math.cos(p.getX(i)*12*PI))
    g.computeVertexNormals();add(g,undefined,'cloth')
  }
  else if(f==='awning'){
    add(easedBox(1,.04,1.07,.009).rotateX(Math.atan(.4)).translate(0,.29,0),undefined,'cloth')
    box(0,.033,.49,1,.12,.02,undefined,'cloth')
  }
  else if(f==='pipe'){
    const tube=new T.LatheGeometry([[.103,-.5],[.125,-.5],[.125,.5],[.103,.5],[.103,-.5]].map(p=>new T.Vector2(...p)),near?24:10)
    add(tube)
    for(const y of [-.38,.38])pole(0,y,0,.292,.06,iron,'trim')
  }
  else if(f==='chain'){
    for(let i=0;i<6;i++)add(new T.TorusGeometry(.076,.018,near?6:4,near?16:8).scale(.74,1.42,1).rotateY(i%2*PI/2).translate(0,(i-2.5)/6,0))
  }
  else if(f==='gutter'){
    for(let i=0;i<9;i++)add(easedBox(1,.019,.067,.004).translate(0,-.155,0).rotateX((i-4)*PI/9).translate(0,.48,0))
  }
  else if(f==='plant box'){
    for(const s of [-1,1]){
      box(s*.454,-.2,0,.092,.6,1);box(0,-.2,s*.454,.816,.6,.092)
    }
    box(0,-.235,0,.82,.53,.82,brown,'soil')
    for(let i=0;i<(near?27:9);i++){
      const a=i*2.4,b=Math.sqrt((i+.5)/(near?27:9))*.34
      const h=.31+.26*Math.sin(31.6*i)**2-.28*b,lean=.2+b*2
      const leaf=new T.SphereGeometry(.5,6,4).scale(.145,h,.034).rotateZ(lean).rotateY(-a)
      leaf.translate(-Math.cos(a)*b,.04+.39*h*Math.cos(lean),-Math.sin(a)*b)
      add(leaf,['#607b39','#90a755','#4e6836','#829453'][i%4],'leaf')
    }
  }
  else if(f==='table top'||f==='shelf'||f==='seat'){
    const seat=f==='seat'
    box(0,seat?-.073:.42,0,1,seat?.146:.16,1)
    if(seat)for(const x of [-.39,.39])for(const z of [-.39,.39])box(x,-.32,z,.106,.36,.106)
  }
  else if(f==='path'){
    box(0,-.445,0,1,.11,1,'#888886')
    box(0,-.368,0,.995,.056,.984,undefined,mat,.008)
  }
  else if(f==='water')add(easedBox(1,.88,1,0,mask).translate(0,-.06,0),undefined,'water')
  else if(mat==='glass')add(easedBox(1,1,1,0,mask))
  else if(near&&k.name==='leaves'){
    box(0,0,0,.977,.977,.977,'#b4c6a5')
    add(foliage(joinPieces))
  }
  else if(near&&k.name==='parquet'){
    box(0,-.026,0,1,.948,1)
    for(const x of [-.25,.25])for(const z of [-.25,.25])for(let j=0;j<4;j++){
      const board=easedBox(.498,.052,.124,.0035).translate(0,0,(j-1.5)*.125)
      if(x*z>0)board.rotateY(PI/2)
      add(board.translate(x,.474,z),grain[j])
    }
  }
  else if(near&&(k.name==='cobblestone'||k.name==='gravel')){
    box(0,-.025,0,1,.95,1,'#cec9bf')
    const n=k.name==='gravel'?6:3
    for(let i=0;i<n*n;i++){
      const h=.06+.01*Math.cos(i*1.8)
      box((i%n+.5)/n-.5,.5-h/2-.006*Math.sin(i)**2,((i/n|0)+.5)/n-.5,
        .978/n,h,.974/n,grain[i%4],mat,.048)
    }
  }
  else if(near&&k.name==='bamboo'){
    for(let i=0;i<7;i++)box((i-3)/7,0,0,1/7,1,1,grain[i%4],mat,.009)
  }
  else if(near&&k.name==='shingle'){
    box(0,-.038,0,1,.924,1)
    for(let row=0;row<4;row++)for(let i=0;i<3;i++)
      add(easedBox(.331,.039,.247,.005).rotateX(-.14).translate((i-1)/3,.463,(row-1.5)/4),grain[(i+row)%4])
  }
  else if(near&&mat==='wood'&&/plank|deck|parquet|floor/.test(k.name)){
    for(let i=0;i<3;i++)box(0,(i-1.5)/4,0,1,.25,1,grain[i],mat,.0045)
    for(let i=0;i<4;i++)box(0,.375,(i-1.5)/4,1,.25,.25,grain[i],mat,.0045)
  }
  else if(near&&mat==='brick')bricks(add)
  else if(k.name==='grass'){
    box(0,-.045,0,1,.91,1,'#967456','soil')
    box(0,.44,0,1.006,.12,1.006)
    if(near)add(tufts(),'#789347','leaf')
  }
  else if(near&&(mat==='tile'||k.family==='floor'&&mat!=='wood')){
    for(const x of [-.25,.25])for(const z of [-.25,.25])box(x,0,z,.5,1,.5,grain[(x<0?1:0)+(z<0?2:0)],mat,.009)
  }
  else if(!near&&(mask===47||mask===31))add(new T.PlaneGeometry(1,1).rotateX(mask===47?-PI/2:PI/2).translate(0,mask===47?.5:-.5,0))
  else box(0,0,0,1,1,1,undefined,mat,!near?0:mat==='stone'?.006:r)
  return [...parts].map(([name,list])=>[name,joinPieces(list)])
}

function bricks(add){
  add(easedBox(.982,.977,.982,.002).translate(0,-.01,0),'#baaa94','mortar')
  for(let j=0;j<4;j++)for(let i=0;i<2;i++){
    add(easedBox(.457,.024,.222,.004).translate((i-.5)*.47,.488,(j-1.5)*.233),grain[(i+j)%4])
  }
  for(let side=0;side<4;side++)for(let i=0;i<5;i++){
    // Alternate courses run right to the boundary so two half bricks read as one.
    const pieces=i%2?[[-.378,.244],[0,.488],[.378,.244]]:[[-.25,.488],[.25,.488]]
    for(const [x,w] of pieces){
      const g=easedBox(w,.188,.031,.005).translate(x,(i-2)*.2,-.4845).rotateY(side*PI/2)
      add(g,grain[(i*3+side+(Math.abs(x)>.3?0:Math.round((x+.5)*8)))%4])
    }
  }
}

function tufts(){
  const p=[],n=[],t=[],ix=[]
  for(let i=0;i<112;i++){
    const x=((i*73)%113)/113-.5+.013*Math.sin(i*23),h=.035+.095*(Math.sin(i*43)*.5+.5),a=(i%4)*PI/2
    for(const [dx,y,z] of [[-.015,.49,.489],[.011,.49,.489],[.004,.475-h*.34,.524],[.021*Math.cos(i),.49-h,.542]]){
      p.push((x+dx)*Math.cos(a)+z*Math.sin(a),y,z*Math.cos(a)-(x+dx)*Math.sin(a));n.push(Math.sin(a),.3,Math.cos(a));t.push(x+.5,y)
    }
    const k=4*i;ix.push(k,k+1,k+2,k+1,k+3,k+2)
  }
  for(let i=0;i<120;i++){
    const x=.48*Math.cos(i*23.74),z=.48*Math.sin(i*32.38),k=p.length/3
    const a=i*4.64,c=Math.cos(a),s=Math.sin(a),h=.065+.119*Math.abs(Math.cos(i*1.37))
    for(const [u,y,lean] of [[-.012,.492,0],[.012,.492,0],[.002,.50+h,.071]]){
      p.push(x+u*c+lean*s,y,z+u*s-lean*c);n.push(s,.41,-c);t.push(x+.5,z+.5)
    }
    ix.push(k,k+1,k+2)
  }
  return geo(p,n,t,ix)
}
// Split only decorated kinds. Keep the same index order and share all vertex buffers.
export function splitFaces(g,faces){
  const lists={},n=g.attributes.normal,ix=g.index.array,v=new V(),t=new V()
  for(let i=0;i<ix.length;i+=3){
    v.set(0,0,0)
    for(let j=0;j<3;j++)v.add(t.fromBufferAttribute(n,ix[i+j]))
    const x=Math.abs(v.x),y=Math.abs(v.y),z=Math.abs(v.z)
    const id=y>x&&y>z?(v.y>0?'up':'down'):x>z?(v.x>0?'east':'west'):(v.z>0?'south':'north')
    ;(lists[faces[id]?id:'base']??=[]).push(ix[i],ix[i+1],ix[i+2])
  }
  return Object.entries(lists).map(([name,indices])=>{
    const part=new T.BufferGeometry()
    for(const [attr,buf] of Object.entries(g.attributes))part.setAttribute(attr,buf)
    part.setIndex(indices)
    return [part,faces[name]]
  })
}
