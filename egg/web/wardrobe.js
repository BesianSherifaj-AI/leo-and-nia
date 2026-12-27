import * as T from './vendor/three.module.min.js'
import {byId} from './garmentList.js'
import {selection,slot} from './garmentState.js'
import {tailorMaterial} from './garmentFabric.js'
export {garments,wear} from './garmentState.js'

const pending=new Map()
async function asset(id){
  if(!pending.has(id)){
    const task=fetch(new URL('./models/wear/'+id+'.bin',import.meta.url)).then(async r=>{
      if(!r.ok)throw Error('Missing garment '+id)
      const data=await new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()
      const v=new DataView(data),len=v.getUint32(0,true)
      const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,len)))
      if(meta.id!==id)throw Error('Wrong garment '+id)
      let n=len+4
      const rows=[]
      for(let i=0;i<6;i++){
        const count=v.getUint32(n,true),indices=v.getUint32(n+4,true)
        rows.push({n:n+8,count,indices});n+=8+count*20+indices*2
      }
      if(n!==data.byteLength)throw Error('Truncated garment '+id)
      return {meta,rows,data}
    }).catch(e=>{pending.delete(id);throw e})
    pending.set(id,task)
  }
  return pending.get(id)
}
function unpack(file,row,bones,spec,long,omitTop,coveredBoot,underCoat,roll){
  const {data,rows,meta}=file,{n,count,indices}=rows[row]
  const remap=meta.bones.map(k=>bones.findIndex(b=>b.name===k))
  const raw=new Uint8Array(data,n,count*20),p=new Int16Array(data,n,count*10)
  const index=new Uint16Array(data,n+count*20,indices)
  const a=new Float32Array(count*3),normal=new Int8Array(count*3),color=new Uint8Array(count*3)
  const joints=new Uint8Array(count*4),weights=new Uint8Array(count*4),trim=new Float32Array(count*2)
  const base=new T.Color(spec.color||meta.colours[0]),palette=[base,base.clone().multiplyScalar(.69),
    new T.Color('#b99561'),new T.Color(meta.fabric==='denim'?'#ae764b':'#d7c7aa').lerp(base,.83),base.clone().multiplyScalar(.91),new T.Color('#252637')]
  const shades=palette.map(c=>c.toArray().map(x=>Math.round(x*255)))
  for(let i=0,k=0;i<count;i++,k+=20){
    const rgb=shades[raw[k+9]]
    for(let j=0;j<3;j++){
      a[3*i+j]=p[i*10+j]/10000
      normal[3*i+j]=raw[k+6+j];color[3*i+j]=rgb[j]
    }
    for(let j=0;j<4;j++){
      const b=remap[raw[k+10+j]]
      if(b<0&&raw[k+14+j])throw Error('Missing joint for '+meta.id)
      joints[4*i+j]=b;weights[4*i+j]=raw[k+14+j]
    }
    trim[2*i]=raw[k+18]/255;trim[2*i+1]=raw[k+19]
    if(underCoat&&raw[k+19]===3){
      const u=.17*T.MathUtils.smoothstep(a[3*i+1],.53,.72)
      a[3*i]*=1-u*.58
      a[3*i+2]=T.MathUtils.lerp(a[3*i+2],.015,u)
    }
    // A long sleeve has no turned short cuff inside it. Taper that part
    // of the shared sleeve cap into the extension before skinning.
    if(long&&raw[k+19]===0&&a[3*i+1]>1.12&&Math.abs(a[3*i])>.19&&meta.hides.includes('shirt')){
      const sign=Math.sign(a[3*i]),x=Math.abs(a[3*i]),y=a[3*i+1]
      const t=((x-.196)*.185+(1.387-y)*.21)/.0783
      const u=.36*T.MathUtils.smoothstep(t,.37,.70)
      a[3*i]=sign*T.MathUtils.lerp(x,.196+.185*t,u)
      a[3*i+1]=T.MathUtils.lerp(y,1.387-.21*t,u)
      a[3*i+2]=T.MathUtils.lerp(a[3*i+2],.023,u)
    }
    if(coveredBoot&&meta.cut==='boot'&&a[3*i+1]>.09){
      const u=.68*T.MathUtils.smoothstep(a[3*i+1],.09,.12)
      a[3*i]=T.MathUtils.lerp(a[3*i],Math.sign(a[3*i])*.103,u)
      a[3*i+2]=T.MathUtils.lerp(a[3*i+2],.016,u)
      if(a[3*i+1]>.14)a[3*i+1]=.14+.16*(a[3*i+1]-.14)
    }
  }
  let ids=index
  if(meta.hides.includes('shirt')||omitTop||spec.print){
    ids=new Uint16Array(index.length)
    let used=0
    for(let i=0;i<index.length;i+=3){
      const k=trim[index[i]*2+1]
      if(!long&&k===1||long&&k===8||omitTop&&k!==2&&k!==3||spec.print&&k===7||k===9&&!roll)continue
      ids[used++]=index[i];ids[used++]=index[i+1];ids[used++]=index[i+2]
    }
    ids=ids.subarray(0,used)
  }
  const geo=new T.BufferGeometry()
  for(const [name,arr,size,norm] of [['position',a,3],['normal',normal,3,true],['color',color,3,true],['trim',trim,2],
    ['skinIndex',joints,4],['skinWeight',weights,4,true]])geo.setAttribute(name,new T.BufferAttribute(arr,size,norm))
  geo.setIndex(new T.BufferAttribute(ids,1))
  return geo
}

export function createWear({who,skeleton,body}){
  const meshes=[],parts=body.parts||[],model=skeleton.model||body.model
  const motion={value:new T.Vector4(0,0,0,0)},old=new Map(),covered=new Map()
  const inverse=new T.Matrix4(),points={value:Array.from({length:10},()=>new T.Vector3())}
  const joints=['l','r'].flatMap(side=>['thigh','calf','foot','hand','middle_01'].map(k=>skeleton.byName?.[k+'_'+side]))
  const fixedBase=parts.some(p=>p.role==='legs'||p.o.name==='Near_Legs')
  const hide=new Set(),head=new Set(['eyes','head'])
  let ticket=0,key='',ready=Promise.resolve(),dead=false,detail=0,headOn=true,entries=[]
  let prevX=0,prevZ=0,vx=0,vz=0,initial=true
  const level=()=>detail+(who==='nia'?3:0)
  function contact(){
    inverse.copy(model.matrixWorld).invert()
    for(let i=0;i<joints.length;i++)if(joints[i])points.value[i].setFromMatrixPosition(joints[i].matrixWorld).applyMatrix4(inverse)
  }
  function coverSkin(long,next){
    const short=next.some(e=>['shorts','kit'].includes(e.file.meta.cut))
    const sandals=next.some(e=>e.file.meta.cut==='sandal')
    for(const {o,role} of parts){
      if(role!=='arms'&&role!=='legs'&&role!=='shoulders'||role==='arms'&&!long)continue
      if(role==='legs'&&!short&&!sandals){hide.add(role);continue}
      const g=o.geometry,p=g.attributes.position,idx=g.index?.array
      if(!idx)continue
      const keep=[]
      const exposed=role==='arms'?i=>Math.abs(p.getX(i))>.452&&p.getZ(i)>.132:
        role==='legs'?i=>(short&&p.getY(i)<.56||sandals&&p.getY(i)<.11)&&(sandals||p.getY(i)>.084):
        i=>Math.abs(p.getX(i))<.064&&p.getY(i)>1.441||
          !long&&Math.abs(p.getX(i))>.21&&((Math.abs(p.getX(i))-.196)*.185+(1.387-p.getY(i))*.21)>.046
      for(let i=0;i<idx.length;i+=3){
        if(exposed(idx[i])||exposed(idx[i+1])||exposed(idx[i+2]))keep.push(idx[i],idx[i+1],idx[i+2])
      }
      if(!keep.length)continue
      // Retain the original attributes, morph channels and hand articulation.
      const cut=new T.BufferGeometry()
      cut.attributes={...g.attributes};cut.morphAttributes=g.morphAttributes
      cut.morphTargetsRelative=g.morphTargetsRelative;cut.setIndex(keep)
      covered.set(o,g);o.geometry=cut
    }
  }
  function applyMasks(){
    for(const {o,role} of parts){
      if(o.name.startsWith('Mid_')&&parts.some(p=>p.role===role&&p.o.name.startsWith('Near_')&&p.o.visible))o.visible=false
      if(hide.has(role)){
        if(!old.has(o))old.set(o,o.visible)
        o.visible=false
      }
    }
    for(const mesh of meshes)mesh.visible=headOn||!head.has(mesh.userData.slot)
  }
  function clear(){
    for(const m of meshes){
      m.removeFromParent();m.geometry.dispose();m.material.userData.print?.dispose();m.material.dispose()
    }
    meshes.length=0
    for(const [o,on] of old)o.visible=o.name.startsWith('Far_')?detail===2:o.name.startsWith('Near_')?detail!==2:on
    for(const [o,g] of covered){o.geometry.dispose();o.geometry=g}
    covered.clear()
    old.clear();hide.clear()
  }
  function replace(next){
    const fresh=[]
    for(const {file,v,inside,omitTop} of next){
      const g=file.meta,long=(v.sleeve||g.style)==='long'
      const trousers=next.some(e=>['full','bottom'].includes(slot(e.file.meta))&&!['shorts','kit','skirt','gown','bell','summer'].includes(e.file.meta.cut))
      const geo=unpack(file,level(),skeleton.bones,v,long,omitTop,trousers,next.some(e=>['coat','lab'].includes(e.file.meta.cut)),inside?.cut==='roll')
      const m=new T.SkinnedMesh(geo,tailorMaterial(g,v,inside,motion,points))
      if(['bottom','outer','full'].includes(slot(g)))m.onBeforeRender=contact
      m.name='Wear_'+g.id;m.userData.slot=slot(g)
      m.bind(skeleton,new T.Matrix4());m.frustumCulled=false
      m.receiveShadow=m.castShadow=true;fresh.push(m)
    }
    clear();entries=next
    const long=next.some(({file:{meta:g},v,omitTop})=>!omitTop&&g.hides.includes('shirt')&&(v.sleeve||g.style)==='long')
    if(long||fixedBase)coverSkin(long,next)
    for(const {file} of next)for(const k of file.meta.hides)hide.add(k)
    for(const m of fresh){model.add(m);meshes.push(m)}
    applyMasks()
  }
  function set(ids=[],colours={}){
    if(dead)return Promise.resolve(false)
    const r=selection(ids,colours)
    if(!r.ok)return Promise.resolve(false)
    if(fixedBase){
      ids=[...ids]
      const covered=ids.flatMap(id=>byId.get(id).hides)
      for(const [zone,id] of [['shirt','tee'],['pants','jeans'],['shoes','sneakers']])
        if(!covered.includes(zone))ids.push(id)
    }
    const sig=JSON.stringify([ids,r.wear])
    if(sig===key)return ready
    key=sig
    const mine=++ticket
    if(!ids.length){replace([]);return ready=Promise.resolve(true)}
    const list=ids.map(id=>byId.get(id)),outer=list.find(g=>slot(g)==='outer')
    const shirt=list.find(g=>['top','full'].includes(slot(g)))
    const spec=g=>({color:g.colours[0],...r.wear?.colours[g.id]})
    // The closed shell owns the shared chest. The opening uses the chosen
    // lining. Suppress coincident surfaces before sending them to the GPU.
    ready=Promise.all(list.filter(g=>!(outer&&slot(g)==='top')).map(async g=>({
      file:await asset(g.id),v:spec(g),inside:g===outer&&shirt?{...spec(shirt),cut:shirt.cut}:null,
      omitTop:!!outer&&slot(g)==='full'
    }))).then(next=>{
      if(dead||mine!==ticket)return false
      replace(next);return true
    }).catch(e=>{if(mine===ticket)key='';console.warn('Keeping the last complete outfit.',e);return false})
    return ready
  }
  function update(dt,p={}){
    if(!meshes.length)return
    const t=Math.min(.05,Math.max(0,dt||0)),x=p.x||0,z=p.z||0,d=motion.value
    if(initial){prevX=x;prevZ=z;d.w=p.seated||p.ground?1:0;initial=false}
    const dx=T.MathUtils.clamp(x-prevX,-.06,.06),dz=T.MathUtils.clamp(z-prevZ,-.06,.06)
    prevX=x;prevZ=z
    const yaw=p.yaw||0,a=Math.cos(yaw),b=Math.sin(yaw)
    vx+=t*(-87*d.x-12*vx+30*(a*dx+b*dz))
    vz+=t*(-98*d.y-13*vz+34*(a*dz-b*dx))
    d.x+=vx*t;d.y+=vz*t;d.z+=t*(Math.abs(vx)+Math.abs(vz))*17
    d.w+=Math.min(1,t*10)*((p.seated||p.ground?1:0)-d.w)
  }
  function setLook(look){
    if(!fixedBase||look.wear?.ids?.length)return set(look.wear?.ids,look.wear?.colours)
    // The new body has no legacy cloth meshes. Keep the saved preset and dyes.
    const preset=body.outfits?.[look.outfit]
    const [shirt,pants,shoes]=look.outfit==='sporty'?['polo','shorts','sneakers']:
      look.outfit==='evening'?['shirt','trousers','leather-shoes']:['tee','jeans','sneakers']
    const dye=k=>preset&&look[k]===body.defaults?.[k]?preset[k==='shirt'?who:k]:look[k]
    return set([shirt,pants,shoes],{[shirt]:dye('shirt'),[pants]:dye('pants'),[shoes]:preset?.shoes})
  }
  return {meshes,set,update,applyMasks,setLook,get ready(){return ready},
    setHead(on){headOn=on;applyMasks()},
    setDetail(name){
      const lod=name==='far'?2:name==='mid'?1:0
      if(lod===detail)return
      detail=lod
      if(entries.length)replace(entries)
    },
    dispose(){dead=true;ticket++;clear();entries=[]}}
}
