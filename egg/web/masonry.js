// One cell is one unit here. Joinery, hardware and the printer share the same geometry.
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
export function architecture(k,near=true,mask=0,open=false,continuous=false){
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
  else if(f==='slab'){
    if(near){
      box(0,-.283,0,.996,.434,.996,'#e9e6e2')
      box(0,-.033,0,1,.066,1,'#ffffff',mat,.008)
    }else box(0,-.25,0,1,.5,1)
  }
  else if(f==='stair'||f==='corner stair'){
    for(let i=0;i<3;i++){
      box(0,i/3-1/3-.019,-i/6,1,1/3-.038,1-i/3,grain[i])
      box(0,(i+1)/3-.519,-i/6,1,.038,1-i/3,'#f7eddf',mat,.007)
      if(near)box(0,(i+1)/3-.548,.496-i/3,1,.014,.008,'#584333',mat,.002)
      if(f==='corner stair'&&i)box(-i/6,i/3-1/3,.5-i/6,1-i/3,1/3,i/3,grain[i])
    }
  }
  else if(f==='wall')box(0,0,0,1,1,.24,undefined,mat,near?.003:0)
  else if(f==='beam'){
    box(0,.34,0,1,.32,.34)
    if(near)for(const x of [-.407,.407])for(const z of [-.17,.17])
      add(new T.CylinderGeometry(.028,.028,.016,8).rotateX(PI/2).translate(x,.34,z),0x76472d)
  }
  else if(f==='pillar'){
    box(0,0,0,.356,1,.356)
    for(const s of [-1,1])box(0,s*.454,0,.38,.092,.38,'#e6ded3')
  }
  else if(f==='arch'){
    const p=[[-.493,-.493],[-.347,-.493],[-.347,-.02]]
    for(let j=1;j<=20;j++)p.push([-.347*Math.cos(j*PI/20),.347*Math.sin(j*PI/20)-.02])
    add(prism([...p,[.347,-.493],[.493,-.493],[.493,.493],[-.493,.493]],.36))
    if(near)for(let i=0;i<11;i++){
      const a=i*PI/11+.008,b=(i+1)*PI/11-.008
      const edge=(r,t)=>[Math.cos(t)*r,Math.sin(t)*r-.02],outer=i===5?.498:.457
      const shape=[edge(.352,a),edge(outer,a),edge(outer,b),edge(.352,b)]
      add(prism(shape,.395,.003),grain[(i+2)%4])
    }
  }
  else if(f==='roof slope'||f==='ridge'){
    const slope=f==='roof slope',angle=Math.atan(slope?1:2),n=near?3:1
    // Cut the tile bed below the roof line. Both ends of a course sit on
    // the same pitch, including where the next cell continues uphill.
    const g=prism([[-.494,-.495],[.494,-.495],slope?[-.494,.435]:[0,.435]],.999,.004)
    if(slope)g.rotateY(-PI/2)
    if(mask===64)add(g,0xffffff,'lining')
    else if(!slope||mask!==32)add(g,'#795841')
    else g.dispose()
    for(const side of slope?[1]:[-1,1]){
      const plane=(x,v,h,w,len,t,c,mat)=>{
        const tile=easedBox(w,t,len,near?.005:0)
        tile.translate(x,h,v).rotateX(angle)
        if(!slope)tile.rotateY(side*PI/2)
        tile.translate(...(slope?[0,0,0]:[side*.25,0,0]))
        // Mitre the fascia at the cell boundaries, including the eaves.
        const p=tile.attributes.position
        for(let j=0;j<p.count;j++)p.setXYZ(j,...[p.getX(j),p.getY(j),p.getZ(j)].map(v=>Math.max(-.5,Math.min(.5,v))))
        add(tile,c,mat)
      }
      const span=slope?Math.SQRT2:Math.sqrt(1.25)
      if(slope&&mask===32)plane(0,0,-.066,1,span-.025,.064,'#715545','trim')
      for(let i=0;i<n;i++){
        const v=span*((i+.5)/n-.5),count=near?3:1
        for(let j=0;j<count;j++){
          const x=(j+.5)/count-.5
          plane(x,v,-.021,1/count-.003,span/n,.037,grain[(3*i+j)%4])
          if(near)plane(x-.126,v,-.004,.038,span/n-.008,.017,'#ebd9cf')
        }
        if(near)plane(0,v+span/n*.5-.012,-.006,.996,.021,.009,'#ad8072')
      }
      for(const s of [-1,1]){
        plane(s*.468,0,-.071,.063,span-.009,.087,'#493d36','trim')
        plane(s*.497,0,-.033,.006,span-.009,.046,'#736155','trim')
      }
    }
  }
  else if(f==='window'||f==='pane'){
    if(f==='window'){
      for(const s of [-1,1]){
        box(.466*s,0,0,.068,1,.14,'#c4b8a9',mat==='wood'?'stile':mat)
        box(0,.466*s,0,.864,.068,.14,'#c4b8a9')
        box(.423*s,0,0,.026,.864,.081,'#272c2d','trim',.004)
        box(0,.423*s,0,.82,.026,.081,'#272c2d','trim',.004)
        if(near){
          box(.441*s,0,0,.018,.86,.155,'#483f35','trim',.002)
          box(0,.441*s,0,.872,.018,.155,'#483f35','trim',.002)
        }
      }
      box(0,-.474,0,1,.052,.16,'#928578')
      if(near)for(const side of [-1,1])box(0,-.466,side*.072,.904,.009,.015,'#d2bf95','trim',.003)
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
      box(0,.48,0,.18,.04,.18,'#dbc6aa')
      if(near)for(const y of [-.19,.25])for(const s of [-1,1]){
        add(new T.CylinderGeometry(.021,.021,.014,8).rotateX(PI/2).translate(0,y,s*.077),0x777773,'trim')
      }
      for(let d=0;d<4;d++)if(mask>>d&1||!mask&&d%2){
        for(const y of [-.19,.25])add(easedBox(.46,.12,.075,r).translate(.27,y,0).rotateY((1-d)*PI/2))
      }
    }else{
      const g=[]
      const rail=(x,y,z,w,h,d,c)=>g.push([easedBox(w,h,d,r).translate(x,y,z),c])
      for(const y of [-.393,.44])rail(0,y,0,.998,.1,.12)
      for(let i=0;i<(gate?5:6);i++)rail((i-(gate?2:2.5))/(gate?5:6),.023,0,gate?.146:.035,.75,.045)
      if(!gate&&near){
        rail(0,.485,0,1,.03,.12,'#ebebea')
        for(let j=0;j<6;j++)for(const y of [-.326,.371])rail((j-2.5)/6,y,0,.058,.043,.064,'#8d8f90')
      }
      if(gate){
        for(const side of [-1,1]){
          rail(.348,.24,side*.047,.182,.041,.046,brass)
          if(side>0)for(const y of [-.32,.352]){
            rail(-.342,y,.037,.273,.067,.022,iron)
            g.push([new T.CylinderGeometry(.023,.023,.104,10).translate(-.467,y,.046),brass])
          }
        }
        g.push([easedBox(.055,1.044,.027,.005).rotateZ(-.845).translate(0,.025,-.037),'#ae8562'])
      }
      const model=joinPieces(g)
      if(open&&gate)model.translate(.5,0,0).rotateY(-PI/2).translate(-.45,0,0)
      add(model)
    }
  }
  else if(f==='trapdoor'){
    const g=[]
    for(let i=0;i<5;i++)g.push([easedBox(.20,.12,.996,r).translate((i-2)*.2,-.44,0),grain[i%4]])
    if(near)for(const x of [-.328,.328]){
      g.push([easedBox(.064,.022,.61,.004).translate(x,-.375,.17),'#5b5447'])
      for(const z of [-.06,.33])g.push([new T.CylinderGeometry(.016,.016,.009,8).translate(x,-.361,z),'#ceb888'])
    }
    const door=joinPieces(g)
    if(open)door.translate(0,.44,-.44).rotateX(PI/2).translate(0,0,.44)
    add(door)
  }
  else if(f==='curtain'){
    const g=new T.PlaneGeometry(1,1,near?48:12,4),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i)
      p.setZ(i,(.054-.032*y)*Math.cos(x*12*PI+.35*y)+.009*Math.cos(26*PI*x))
      if(y<-.49)p.setY(i,y+.006*(1+Math.cos(x*12*PI)))
    }
    if(near){
      add(new T.CylinderGeometry(.017,.017,1,12).rotateZ(PI/2).translate(0,.474,0),0xaa875e,'trim')
      for(let j=0;j<6;j++)add(new T.TorusGeometry(.037,.006,5,12).rotateY(PI/2).translate((j-2.5)/6,.454,0),0xa2896b,'trim')
    }
    g.computeVertexNormals();add(g,undefined,'cloth')
  }
  else if(f==='awning'){
    add(easedBox(1,.033,1.058,.009).rotateX(Math.atan(.4)).translate(0,.287,0),undefined,'cloth')
    if(near)for(const x of [-.436,.436]){
      add(easedBox(.034,.033,1.048,.005).rotateX(Math.atan(.4)).translate(x,.253,0),iron,'trim')
      box(x,.026,.474,.035,.089,.035,iron,'trim')
    }
    box(0,.033,.49,1,.12,.02,undefined,'cloth')
  }
  else if(f==='pipe'){
    const tube=new T.LatheGeometry([[.103,-.5],[.125,-.5],[.125,.5],[.103,.5],[.103,-.5]].map(p=>new T.Vector2(...p)),near?24:10)
    add(tube)
    for(const y of [-.38,.38]){
      const collar=new T.LatheGeometry([[.125,-.052],[.142,-.041],[.148,-.031],[.148,.031],[.142,.041],[.125,.052]].map(p=>new T.Vector2(...p)),near?24:10)
      add(collar.translate(0,y,0),0xe0bc85,'trim')
      if(near)for(const d of [-1,1])add(new T.TorusGeometry(.147,.005,5,24).rotateX(PI/2).translate(0,y+.024*d,0),0x54463e,'trim')
    }
  }
  else if(f==='chain'){
    for(let i=0;i<6;i++){
      const y=(i-2.5)*.149
      add(new T.TorusGeometry(.076,.018,near?8:4,near?24:8).scale(.74,1.35,1).rotateY(i%2*PI/2).translate(0,y,0),grain[i%4])
    }
  }
  else if(f==='gutter'){
    const curve=new T.LatheGeometry([[.147,-.5],[.162,-.5],[.162,.5],[.147,.5],[.147,-.5]].map(p=>new T.Vector2(...p)),near?24:8,0,PI)
    add(curve.rotateZ(-PI/2).translate(0,.478,0))
    for(const z of [-.157,.157])add(new T.CylinderGeometry(.019,.019,1,10).rotateZ(PI/2).translate(0,.478,z),0xccccce)
    if(near)for(const x of [-.356,.356])add(new T.TorusGeometry(.165,.01,5,24,PI).rotateY(PI/2).rotateX(PI).translate(x,.478,0),0x43484a,'trim')
  }
  else if(f==='plant box'){
    for(const s of [-1,1]){
      box(s*.454,-.2,0,.092,.6,1);box(0,-.2,s*.454,.816,.6,.092)
    }
    for(const s of [-1,1]){
      box(.448*s,.062,0,.104,.074,1,'#ebc8ad')
      box(0,.062,.448*s,.793,.074,.104,'#ebc8ad')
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
    const y=seat?-.073:.42
    box(0,y,0,1,seat?.146:.16,1,'#ffffff',mat,near?.026:0)
    if(near)for(const s of [-1,1])box(0,y-.036,s*.498,.978,.011,.004,'#ae9075',mat,.001)
    if(seat)for(const x of [-.39,.39])for(const z of [-.39,.39]){
      box(x,-.32,z,.106,.36,.106)
      if(near)box(x,-.472,z,.109,.045,.109,iron,'trim')
    }
  }
  else if(f==='path'){
    box(0,-.445,0,1,.11,1,'#888886')
    box(0,-.368,0,.995,.056,.984,undefined,mat,.008)
  }
  else if(f==='water')add(easedBox(1,.88,1,0,mask).translate(0,-.06,0),undefined,'water')
  else if(mat==='glass')add(easedBox(1,1,1,0,mask))
  else if(mat==='light'&&near&&!k.version){
    box(0,0,0,1,1,1,'#ffffff',mat,.028)
    for(const a of [-.478,.478])for(const b of [-.478,.478]){
      box(0,a,b,.984,.044,.044,iron,'trim',.005)
      box(a,0,b,.044,.984,.044,iron,'trim',.005)
      box(a,b,0,.044,.044,.984,iron,'trim',.005)
    }
  }
  else if(continuous&&mat==='brick')add(easedBox(1,1,1,0,mask))
  else if(near&&!continuous&&mat==='wood'&&/plank|deck|parquet|floor/.test(k.name)){
    for(let i=0;i<4;i++)box(0,(i-1.5)/4,0,1,.25,1,grain[i],mat,.0045)
  }
  else if(near&&mat==='brick')bricks(add)
  else if(k.name==='grass'){
    box(0,-.045,0,1,.91,1,'#967456','soil')
    box(0,.44,0,1.006,.12,1.006)
    if(near)add(tufts(),'#789347','leaf')
  }
  else if(near&&!continuous&&(mat==='tile'||k.family==='floor'&&mat!=='wood')){
    for(const x of [-.25,.25])for(const z of [-.25,.25])box(x,0,z,.5,1,.5,grain[(x<0?1:0)+(z<0?2:0)],mat,.009)
  }
  else if(!near&&(mask===47||mask===31))add(new T.PlaneGeometry(1,1).rotateX(mask===47?-PI/2:PI/2).translate(0,mask===47?.5:-.5,0))
  else box(0,0,0,1,1,1,undefined,mat,!near?0:mat==='stone'?.003:mat==='wood'&&continuous?0:r)
  return [...parts].map(([name,list])=>[name,joinPieces(list)])
}

function bricks(add){
  add(easedBox(.982,.997,.982,.002),'#baaa94','mortar')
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
