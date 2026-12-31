import {drawingError} from './recovery.js'
// Draws the block world. Every kind of block is one instanced mesh, and only cells that
// changed are touched, so thousands of blocks with running machines stay cheap.
import * as T from './vendor/three.module.min.js'
import {B,kinds,dirs,key,spot} from './grid.js'
import {createBuildFX} from './buildfx.js'
import {bindTypes} from './blockkit.js'
import {architecture,joinPieces,profile,splitFaces} from './masonry.js'
import {machinePieces,machineGeometry} from './machineparts.js'
import {sampleBucket,sampleParts,sampleGeometry,sampleAt,moveSample,releaseSample} from './material-mesh.js'
import {finishes} from './blockfinish.js'
export {machineGeometry}


const PI=Math.PI,col=c=>new T.Color(c)
const turns=[[0,0,0],[0,-PI/2,0],[0,PI,0],[0,PI/2,0],[PI/2,0,0],[-PI/2,0,0]].map(r=>new T.Quaternion().setFromEuler(new T.Euler(...r)))
const machines=k=>k&&!k.version&&((k.part||k.plant||k.climb)&&k.form==='cube'||['torchlight','head','sign','chest'].includes(k.name))
export function blockGeometry(kind,detail='near',printed=false){
  const k=kinds[kind]
  if(!k)return legacyGeometry(kind,detail)
  if(machines(k))return machineGeometry(kind)
  // An opaque miniature uses tinted filament for glass and mortar. These
  // surfaces must not inherit the frame or brick pigment a second time.
  return joinPieces(architecture(k,detail!=='far').map(([m,g])=>[g,printed?
    m==='glass'&&k.form==='window'?0x93b3bf:['mortar','soil','leaf','trim'].includes(m)?0xffffff:k.color:0xffffff]))
}

// A unit block for an entire instanced batch. Keep the simple six faces at a distance.
// The middle panel sits below its rim. Grooves change both depth and silhouette lighting.
function legacyGeometry(kind,detail){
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

export function createBlocks(parent,{texture,keep,release=r=>r.dispose()}){
  const buildFX=createBuildFX(parent,keep,blockGeometry),finish=finishes(texture,keep),lit=keep(new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}))
  const shared=new Map()
  // Batches using the same geometry can share the GPU buffers even with different finishes.
  function architectureList(k,near,mask,open,support,own){
    const signature=[k.assets?k.id:k.voxels||k.form,k.family==='floor',k.name==='grass',!!k.version,profile(k),/plank|deck|parquet|floor/.test(k.name),near,mask,open].join('/')
    let pieces=shared.get(signature)
    if(!pieces){
      pieces=architecture(k,near,mask,open,finish.continuous)
      for(const [,g] of pieces)keep(g)
      shared.set(signature,pieces)
    }
    const list=[]
    for(const [m,g] of pieces){
      if(k.faces&&(Object.keys(k.faces).length||k.base?.paths||k.base?.lines||k.base?.rows)){
        for(const [part,override] of splitFaces(g,k.faces)){
          const face=override||k.base
          const art=face?.paths||face?.lines||face?.rows
          const type=face?kinds[face.material]||face:k
          const mat=finish(face?profile(type):m,type,art?face:null)
          list.push([own(part),mat,face?(art?white:col(face.color)):null])
        }
      }else if(m==='stile')list.push([g,finish('wood',{...k,form:'door'})])
      else if(m==='lining'&&support){
        list.push([g,finish(profile(support),support),col(support.color)])
      }else list.push([g,finish(m,k),['mortar','soil','leaf','trim'].includes(m)||m==='glass'&&k.form==='window'?white:null])
    }
    return list
  }

  // ---------- Buckets ----------
  const buckets=new Map(),matrix=new T.Matrix4(),white=col('#ffffff')
  function bucket(id){
    let b=buckets.get(id);if(b)return b
    const [type,name,state,mask,open,lining]=id.split(':'),list=[],owned=[]
    const own=r=>{owned.push(keep(r));return r}
    if(type==='samples')list.push(sampleParts(own,name))
    else if(type==='arch')list.push(...architectureList(kinds[decodeURIComponent(name)],state==='1',Number(mask),open==='1',lining&&kinds[decodeURIComponent(lining)],own))
    else{
      const [body,glow]=machinePieces(name,state==='1',Number(mask)||0)
      if(body)list.push([own(body),finish(['ladder','sign','chest','door'].includes(name)?'wood':['sapling','flower'].includes(name)?'leaf':'trim',{name}),name==='arm'||name==='dot'||name==='rise'?white:null])
      if(glow)list.push([own(glow),lit])
    }
    b={id,list,owned,keys:[],at:new Map(),room:0,meshes:[],fresh:false};buckets.set(id,b);return b
  }
  function releaseBucket(b){
    for(const m of b.meshes){m.removeFromParent();releaseSample(m);m.dispose()}
    for(const r of b.owned)release(r)
    buckets.delete(b.id)
  }
  function grow(b,n){
    const room=Math.max(32,b.room);let next=room;while(next<n)next*=2
    if(next===b.room)return
    b.meshes=b.list.map(([geo,mat],i)=>{
      const old=b.meshes[i],m=new T.InstancedMesh(sampleGeometry(b,geo,next,old),mat,next);m.frustumCulled=false;m.castShadow=mat!==lit&&!mat.transparent;m.receiveShadow=mat!==lit
      m.setColorAt(0,white);if(old){m.instanceMatrix.array.set(old.instanceMatrix.array);m.instanceColor.array.set(old.instanceColor.array);old.removeFromParent();old.dispose()}
      parent.add(m);return m
    });b.room=next
  }
  function add(id,k,m,c){
    const b=bucket(id);let i=b.at.get(k)
    if(i===undefined){i=b.keys.length;if(i>=b.room)grow(b,i+1);b.keys.push(k);b.at.set(k,i)}
    for(let j=0;j<b.meshes.length;j++){const q=b.meshes[j];q.setMatrixAt(i,m);q.setColorAt(i,b.list[j][2]||c);if(id.startsWith('samples:'))sampleAt(q,i,kinds[cells[k][0]],c)}b.fresh=true
  }
  function drop(id,k){
    const b=buckets.get(id),i=b?.at.get(k);if(i===undefined)return
    const last=b.keys.length-1,moved=b.keys[last]
    if(i!==last){for(const q of b.meshes){moveSample(q,i,last);q.getMatrixAt(last,matrix);q.setMatrixAt(i,matrix);q.instanceColor.array.copyWithin(i*3,last*3,last*3+3)}b.keys[i]=moved;b.at.set(moved,i)}
    b.keys.pop();b.at.delete(k);b.fresh=true
  }

  // ---------- Which model a cell shows ----------
  const worn=new Map(),glows=new Map(),fans=new Map(),p=new T.Vector3(),one=new T.Vector3(B,B,B),tint=new Map()
  // Eight-cell buckets keep metre crossings local, even when the far valley is dense.
  const regions=new Map(),region=(x,z)=>(x>>3)*1024+(z>>3)
  function forgetDetail(k){
    const r=cubes.get(k)
    if(r){const id=region(r.x,r.z),row=regions.get(id);row.delete(k);if(!row.size)regions.delete(id);cubes.delete(k)}
  }
  const cubes=new Map(),eye=new T.Vector3(Infinity,Infinity,Infinity)
  const detailed=(x,y,z)=>(eye.x-x)**2+(eye.y-y)**2+(eye.z-z)**2<16**2
  let cells={}
  const at=(x,y,z)=>cells[key(x,y,z)],solid=c=>c&&kinds[c[0]]?.solid
  const live=['#3a0c0e','#ff3a26'].map(col)
  function shadeOf(kind,x,y,z){const q=((x*73856093^y*19349663^z*83492791)>>>7)&7,id=kind+q;if(!tint.has(id))tint.set(id,col(kinds[kind].color).offsetHSL(0,0,(q-3.5)*.006));return tint.get(id)}
  const full=c=>{
    const k=c&&kinds[c[0]]
    return k?.solid&&!k.clear&&!k.part&&k.form==='cube'&&!c[4]
  }
  function cover(x,y,z){
    // A roof or ledge above an exposed side hides part of the sky.
    let amount=1
    for(let d=0;d<4;d++){
      const [a,,b]=dirs[d]
      if(!full(at(x+a,y,z+b))){
        if(full(at(x+a,y+1,z+b)))return .72
        if(full(at(x+a,y+2,z+b)))amount=.84
        else if(full(at(x+a,y+3,z+b)))amount=Math.min(amount,.90)
      }
    }
    return amount
  }
  function wear(k){
    try{drawCell(k)}catch(e){drawingError('Block '+k,e)}
  }
  function drawCell(k){
    for(const id of worn.get(k)||[])drop(id[0],id[1])
    worn.delete(k);glows.delete(k);fans.delete(k);forgetDetail(k)
    const c=cells[k];if(!c)return
    const [x,y,z]=spot(k),[kind,dir=0,on=0]=c,K=kinds[kind];if(!K)return
    let hidden=0
    if(full(c))for(let i=0;i<6;i++){
      const [a,b,e]=dirs[i]
      if(full(at(x+a,y+b,z+e)))hidden|=1<<i
    }
    if(hidden===63){
      worn.set(k,[])
      return
    }
    p.set((x+.5)*B,(y+.5)*B,(z+.5)*B)
    const ids=[],put=(id,m,colour=white,tag=k)=>{add(id,tag,m,colour);ids.push([id,tag])},turned=d=>matrix.compose(p,turns[d],one)
    if(kind==='wire'){
      const level=on/15,colour=live[0].clone().lerp(live[1],on?.35+.65*level:0);put('part:dot',turned(0),colour)
      for(let d=0;d<4;d++){
        const [a,,b]=dirs[d],n=at(x+a,y,z+b),up=at(x+a,y+1,z+b),down=at(x+a,y-1,z+b),roof=solid(at(x,y+1,z))
        const climb=!roof&&solid(n)&&up?.[0]==='wire'
        if(n&&(n[0]==='wire'||kinds[n[0]]?.part)||climb||!solid(n)&&down?.[0]==='wire')put('part:arm',turned(d),colour,k+'#'+d)
        if(climb)put('part:rise',turned(d),colour,k+'^'+d)
      }
    }
    else if(machines(K)){
      let name=kind,d=K.dir||kind==='lever'||kind==='head'?dir:0,state=on?1:0,colour=white
      if(kind==='lever'&&d>3)d=0
      if((kind==='piston'||kind==='sticky'))name=on?'piston out':kind,state=0
      if(kind==='head'){const [a,b,e]=dirs[dir];name=at(x-a,y-b,z-e)?.[0]==='sticky'?'head sticky':'head';state=0}
      if(kind==='door')d=solid(at(x+1,y,z))||solid(at(x-1,y,z))?0:solid(at(x,y,z+1))||solid(at(x,y,z-1))?1:0
      if(kind==='ladder')d=[0,1,2,3].find(q=>solid(at(x-dirs[q][0],y,z-dirs[q][2])))??0
      if(kind==='flower')colour=col(['#e86a92','#ffd25a','#8fb7ff','#ffffff'][(x*5+z*3)&3])
      if(kind==='note')colour=white
      const section=kind==='door'?Number(at(x,y-1,z)?.[0]==='door')+2*Number(at(x,y+1,z)?.[0]==='door')+4*Number(at(x,y-2,z)?.[0]==='door'):0
      put('part:'+name+':'+state+':'+section,turned(d),colour)
      const motion=({fan:'blades',motor:'spindle',belt:'cleats'})[kind]
      if(motion){const id='part:'+motion+':0';put(id,turned(d),white,k+'*');if(on||motion==='spindle')fans.set(k,{q:turns[d],at:p.clone(),id,motion})}
      if(on&&['lamp','torch'].includes(kind)||kind==='torchlight')glows.set(k,[p.x,p.y+(kind==='lamp'?0:.05),p.z,kind==='torch'?'#ff5a3c':'#ffcf87',kind==='lamp'?1.1:kind==='torch'?.42:.8])
    }
    else{
      const near=detailed(x,y,z),d=K.form==='plant box'&&!K.version?(x*7^z*11)&3:K.dir?dir:0,gate=['gate','trapdoor'].includes(K.form)
      // Interior floors and ceilings dominate large builds. Only these two common masks merit extra draw calls.
      let mask=!near&&!d&&(hidden===47||hidden===31)?hidden:0
      let lining=''
      const below=K.form==='roof slope'&&!K.version&&at(x,y-1,z)
      if(below&&kinds[below[0]]?.family==='wood'&&!kinds[below[0]].version){
        mask=64;lining=':'+encodeURIComponent(below[0])
      }else if(K.form==='roof slope'&&!K.version&&!solid(below)){
        // An exposed eave has a continuous soffit instead of solid infill.
        const [a,,b]=dirs[(d+1)%4]
        if(at(x+a,y,z+b)?.[0]===kind||at(x-a,y,z-b)?.[0]===kind)mask=32
      }
      if(K.form==='fence'||K.clear||K.form==='water')for(let i=0;i<6;i++){
        const [a,b,e]=dirs[i<4?(i+d)%4:i],n=at(x+a,y+b,z+e)
        if(K.form==='fence'?i<4&&solid(n):n?.[0]===kind&&(K.form!=='pane'||(n[1]-d)%2===0&&i!==0&&i!==2))mask|=1<<i
      }
      const id=sampleBucket(K,finish.continuous,mask)||'arch:'+encodeURIComponent(kind)+':'+Number(near)+':'+mask+':'+Number(!!on&&gate)+lining
      const glow=K.glow||K.litColor&&(gate?c[8]:on)
      const tint=glow?col(K.litColor||K.color).multiplyScalar(1.7):shadeOf(kind,x,y,z)
      const light=glow||K.clear?1:cover(x,y,z)
      put(id,turned(d),light===1?tint:tint.clone().multiplyScalar(light))
      if(glow)glows.set(k,[p.x,p.y,p.z,K.litColor||K.color,1])
      cubes.set(k,{x,y,z,near})
      const area=region(x,z);if(!regions.has(area))regions.set(area,new Set());regions.get(area).add(k)
    }
    worn.set(k,ids)
  }
  let seen=0,materialsSeen
  const pending=new Set()
  let incoming=[],cursor=0
  function flush(){
    if(!pending.size&&cursor===incoming.length)return
    const until=performance.now()+2
    let i=0
    for(const k of pending){
      pending.delete(k);wear(k)
      if(++i%8===0&&performance.now()>=until)return
    }
    while(cursor<incoming.length){
      wear(incoming[cursor++])
      if(++i%8===0&&performance.now()>=until)return
    }
    incoming=[];cursor=0
  }
  function refresh(s){
    if(materialsSeen!==s.materialRev){materialsSeen=s.materialRev;tint.clear();bindTypes(s);for(const k of worn.keys())if(cells[k]?.[0]?.startsWith('~'))pending.add(k)}
    const news=s.news;if(!news||news.n===seen&&cells===s.blocks)return false
    bindTypes(s);seen=news.n
    if(news.all&&!news.done||cells!==s.blocks){
      pending.clear()
      cells=s.blocks
      for(const k of worn.keys())if(!cells[k])pending.add(k)
      incoming=Object.keys(cells);cursor=0
    }else{
      for(const k of news.list){
        pending.add(k)
        const [x,y,z]=spot(k)
        for(const [a,b,c] of dirs){
          if(b){
            const n=key(x,y+b,z)
            if(cells[n])pending.add(n)
            if(b===1&&at(x,y+2,z)?.[0]==='door')pending.add(key(x,y+2,z))
          }else for(let e=-3;e<=1;e++){
            const n=key(x+a,y+e,z+c)
            if(cells[n])pending.add(n)
          }
        }
      }
    }
    news.done=true;news.list=[]
    return true
  }
  // ---------- Every frame ----------
  const q=new T.Quaternion(),axis=new T.Vector3(),centre=new T.Vector3(),turn=new T.Matrix4(),back=new T.Matrix4(),result=new T.Matrix4(),rest=new Map()
  let moving=new Set()
  function animate(s,dt,time,camera){
    // Crossing a metre boundary only transfers cells in the changed distance band.
    if(camera){
      const {x,y,z}=camera.position||camera
      const a=Math.floor(x)/B+.5,b=Math.floor(y)/B+.5,c=Math.floor(z)/B+.5
      if(a!==eye.x||b!==eye.y||c!==eye.z){
        const oldX=eye.x,oldZ=eye.z
        eye.set(a,b,c)
        const scan=(x,z)=>{
          for(let i=(x-16)>>3;i<=((x+16)>>3);i++)for(let j=(z-16)>>3;j<=((z+16)>>3);j++){
            const row=regions.get(i*1024+j);if(!row)continue
            for(const k of row){const r=cubes.get(k);if(detailed(r.x,r.y,r.z)!==r.near)pending.add(k)}
          }
        }
        scan(a,c);if(Number.isFinite(oldX))scan(oldX,oldZ)
      }
    }
    finish.weather(s.sky?.weather==='rain',time);refresh(s);flush();buildFX(s)
    const now=new Set()
    for(const [k,r] of Object.entries(s.spin||{})){
      const a=r.angle
      const [x,y,z]=spot(k);centre.set((x+.5)*B,(y+.5)*B,(z+.5)*B);axis.set(...dirs[r.dir]);q.setFromAxisAngle(axis,a)
      turn.makeRotationFromQuaternion(q).setPosition(centre);back.makeTranslation(-centre.x,-centre.y,-centre.z);turn.multiply(back)
      for(const t of r.cells){now.add(t);for(const [id,tag] of worn.get(t)||[]){const b=buckets.get(id),i=b.at.get(tag);if(i===undefined)continue;const mark=id+'|'+tag;if(!rest.has(mark)){b.meshes[0].getMatrixAt(i,matrix);rest.set(mark,{m:matrix.clone(),k:t})}result.multiplyMatrices(turn,rest.get(mark).m);for(const e of b.meshes)e.setMatrixAt(i,result);b.fresh=true}}
    }
    // A group that came to rest sits exactly in the grid again.
    for(const t of moving)if(!now.has(t))wear(t)
    if(moving.size)for(const [mark,v] of rest)if(!now.has(v.k))rest.delete(mark)
    moving=now
    // Only the published simulation clock may advance a belt or impeller.
    const sim=s.time||0
    for(const [k,f] of fans)if(!now.has(k)){
      const b=buckets.get(f.id),i=b.at.get(k+'*')
      if(f.motion==='cleats'){
        p.set(0,0,.0625-((sim*.9/B+.0625)%.125)).applyQuaternion(f.q).add(f.at)
        result.compose(p,f.q,one)
      }else{
        const angle=f.motion==='blades'?sim*16:-(s.spin?.[k]?.angle||0)
        q.setFromAxisAngle(axis.set(0,0,1),angle).premultiply(f.q)
        result.compose(f.at,q,one)
      }
      for(const e of b.meshes)e.setMatrixAt(i,result);b.fresh=true
    }
    for(const b of buckets.values())if(b.fresh){
      if(!b.keys.length){releaseBucket(b);continue}
      b.fresh=false;for(const m of b.meshes){m.count=b.keys.length;m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true}
    }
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
  return {animate,hit,glows,get size(){return worn.size},get waiting(){return incoming.length-cursor+pending.size},dispose(){for(const b of buckets.values())releaseBucket(b)}}
}
