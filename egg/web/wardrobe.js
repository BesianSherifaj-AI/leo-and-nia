import * as T from './vendor/three.module.min.js'
import {byId} from './garmentList.js'
import {selection,slot} from './garmentState.js'
import {tailorMaterial,borrowFabric,returnFabric} from './garmentFabric.js'
import {motionSlot} from './wearMotion.js'
export {garments,wear} from './garmentState.js'

import {wearCoverage} from './wearCoverage.js'
import {uncovered} from './curtain.js'
import {nextTask} from './picture-tasks.js'
import {floatInputs} from './picture-inputs.js'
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
        rows.push({n:n+8,count,indices});n+=8+count*(meta.stride||20)+indices*2
      }
      if(n!==data.byteLength)throw Error('Truncated garment '+id)
      return {meta,rows,data}
    }).catch(e=>{pending.delete(id);throw e})
    pending.set(id,task)
  }
  return pending.get(id)
}
function unpack(file,row,bones,spec,long,omitTop,coveredBoot,underCoat,roll,actor=0){
  const {data,rows,meta}=file,{n,count,indices}=rows[row]
  const remap=meta.bones.map(k=>bones.findIndex(b=>b.name===k))
  const stride=meta.stride||20,raw=new Uint8Array(data,n,count*stride),p=new Int16Array(data,n,count*stride/2)
  const maps=Array.from({length:4},()=>new Int8Array(count*4))
  const index=new Uint16Array(data,n+count*stride,indices)
  const a=new Float32Array(count*3),normal=new Int8Array(count*3),color=new Uint8Array(count*3)
  const joints=new Uint8Array(count*4),weights=new Uint8Array(count*4),trim=new Float32Array(count*2)
  const ao=new Uint16Array(count)
  const base=new T.Color(spec.color||meta.colours[0]),palette=[base,base.clone().multiplyScalar(meta.cut==="trainer"?.42:.69),
    new T.Color('#b99561'),new T.Color(meta.fabric==='denim'?'#b48252':'#f0ead7').lerp(base,meta.cut==='trainer'?.1:meta.fabric==='denim'?.69:.93),base.clone().multiplyScalar(.91),new T.Color('#252637')]
  if(meta.cut==='trainer'||meta.cut==='boot'){
    const white=meta.cut==='trainer'
    const colours=white?['#b8ab97','#f6f3ea','#fffdf5','#827e78']:['#261d19','#76442b','#39231b','#251912']
    palette.push(...colours.map(c=>new T.Color(c)),base.clone().multiplyScalar(white?.76:1.30))
    if(white)palette.push(new T.Color('#783631'))
  }
  const shades=palette.map(c=>c.toArray().map(x=>Math.round(Math.min(x,1)*255)))
  for(let i=0,k=0;i<count;i++,k+=stride){
    const rgb=shades[raw[k+9]]
    for(let j=0;j<3;j++){
      a[3*i+j]=p[k/2+j]/10000
      normal[3*i+j]=raw[k+6+j];color[3*i+j]=rgb[j]
    }
    for(let j=0;j<4;j++){
      const b=remap[raw[k+10+j]]
      if(b<0&&raw[k+14+j])throw Error('Missing joint for '+meta.id)
      joints[4*i+j]=b;weights[4*i+j]=raw[k+14+j]
    }
    trim[2*i]=raw[k+18]/255;trim[2*i+1]=raw[k+19]&15
    ao[i]=256*actor+255-(raw[k+19]>>4)*11
    if(stride===36)for(let pose=0;pose<4;pose++){
      const start=k+20+pose*4
      for(let c=0;c<4;c++)maps[pose][4*i+c]=raw[start+c]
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
  for(let pose=0;pose<4;pose++)geo.setAttribute('drape'+pose,new T.BufferAttribute(maps[pose],4,true))
  geo.setAttribute('seamAO',new T.BufferAttribute(ao,1))
  geo.setIndex(new T.BufferAttribute(ids,1))
  floatInputs(geo)
  return geo
}

function fitted(id,v){
  const g=byId.get(id)
  return asset(g&&slot(g)==='top'&&v?.sleeve&&v.sleeve!==g.style?id+'-sleeve':id)
}
export async function previewGarment(id,who,v={}){
  const file=await fitted(id,v),g=file.meta
  const bones=g.bones.map(name=>({name}))
  const geo=unpack(file,who==='nia'?3:0,bones,v,(v.sleeve||g.style)==='long',false,false,false,false)
  const mat=tailorMaterial({...g,fitHeight:who==='nia'?.875:.938},v,null)
  return new T.Mesh(geo,mat)
}

export function createWear({who,skeleton,body}){
  const meshes=[],parts=body.parts||[],model=skeleton.model||body.model
  const motion=new T.Vector4(),old=new Map(),pose=motionSlot()
  const mix=new T.Vector4(),reachSides=new T.Vector4()
  const inverse=new T.Matrix4(),points=Array.from({length:10},()=>new T.Vector3())
  const from=new T.Vector3(),to=new T.Vector3()
  const joints=names=>['l','r'].flatMap(side=>['thigh','calf','foot',...names].map(k=>skeleton.byName?.[k+'_'+side]))
  const shirtJoints=joints(['upperarm','lowerarm'])
  const palms=['hand_l','middle_01_l','hand_r','middle_01_r'].map(k=>skeleton.byName?.[k])
  const hands=palms.map(()=>new T.Vector3()),gait=new T.Vector4(),support=new T.Vector4()
  let skirt=false,walk=0,hidden=false
  const fixedBase=parts.some(p=>p.o.geometry.hasAttribute('_shorts'))
  const hide=new Set(),head=new Set(['eyes','head'])
  let ticket=0,key='',ready=Promise.resolve(),dead=false,detail=0,headOn=true,entries=[],prepare
  let levels=[]
  let prevX=0,prevZ=0,vx=0,vz=0,initial=true
  const level=lod=>lod+(who==='nia'?3:0)
  function contact(joints){
    inverse.copy(model.matrixWorld).invert()
    for(let i=0;i<joints.length;i++)if(joints[i])points[i].setFromMatrixPosition(joints[i].matrixWorld).applyMatrix4(inverse)
  }
  const coverage=fixedBase?wearCoverage(parts,skeleton,who):null
  // The joined sports suit has a separate piping mesh outside its shader.
  // It must follow the same coverage as the layer it trims.
  const binding=model.getObjectByName?.('Near_Hem')
  function applyMasks(){
    // The body owns visibility and runs its corrective seam on detail
    // changes. Suppress just the resident's covered triangles, even in depth.
    binding?.geometry.setDrawRange(0,meshes.length?0:Infinity)
    coverage?.refresh()
    for(const {o,role} of parts){
      if(o.name.startsWith('Mid_')&&parts.some(p=>p.role===role&&p.o.name.startsWith('Near_')&&p.o.visible))o.visible=false
      if(hide.has(role)){
        if(!old.has(o))old.set(o,o.visible)
        o.visible=false
      }
    }
    for(const mesh of meshes)mesh.visible=headOn||!head.has(mesh.userData.slot)
  }
  function release(list){
    for(const m of list){
      m.removeFromParent();m.geometry.dispose();returnFabric(m.material)
    }
  }
  function clear(){
    release(meshes)
    meshes.length=0
    levels=[]
    for(const [o,on] of old)o.visible=o.name.startsWith('Far_')?detail===2:o.name.startsWith('Near_')?detail!==2:on
    old.clear();hide.clear()
  }
  function shape({file,v,inside,omitTop},lod=detail){
    const long=(v.sleeve||file.meta.style)==='long'
    return unpack(file,level(lod),skeleton.bones,v,long,omitTop,false,false,inside?.cut==='roll',pose.row)
  }
  async function readyLevels(cache,list){
    await uncovered()
    for(let lod=0;lod<3;lod++)for(let i=0;i<list.length;i++){
      if(cache[lod]?.[i])continue
      await nextTask()
      if(dead||cache!==levels)return
      const row=cache[lod]??=[]
      row[i]??=shape(list[i],lod)
    }
  }
  async function replace(next,mine=ticket){
    const fresh=[]
    const start=detail
    for(const {file,v,inside,omitTop} of next){
      const g=file.meta,geo=shape({file,v,inside,omitTop})
      const m=new T.SkinnedMesh(geo,borrowFabric({...g,fitHeight:who==='nia'?.875:.938},v,inside))
      m.name='Wear_'+(g.base||g.id);m.userData.slot=slot(g)
      m.bind(skeleton,new T.Matrix4());m.frustumCulled=false
      m.receiveShadow=m.castShadow=true;fresh.push(m)
    }
    // The live renderer skips an unprepared material on its first frames.
    // Keep the complete previous outfit until the replacements can draw.
    if(prepare&&fresh.length){
      const staging=new T.Group()
      staging.add(...fresh)
      try{await prepare(staging)}catch(error){release(fresh);throw error}
      if(dead||mine!==ticket){release(fresh);return false}
      if(start!==detail){release(fresh);return replace(next,mine)}
    }
    clear();entries=next
    skirt=next.some(e=>e.file.meta.cut==='summer')
    initial=true
    const long=next.some(({file:{meta:g},v,omitTop})=>!omitTop&&g.hides.includes('shirt')&&(v.sleeve||g.style)==='long')
    coverage?.set(long,next)
    if(!fixedBase)for(const {file} of next)for(const k of file.meta.hides)hide.add(k)
    for(const m of fresh){model.add(m);meshes.push(m)}
    levels[detail]=fresh.map(m=>m.geometry)
    if(typeof window!=='undefined')readyLevels(levels,next).catch(e=>console.warn('Clothing detail:',e.message))
    applyMasks()
    return true
  }
  function set(ids=[],colours={}){
    if(dead)return Promise.resolve(false)
    const r=selection(ids,colours)
    if(!r.ok)return Promise.resolve(false)
    if(fixedBase){
      ids=[...ids]
      const covered=ids.flatMap(id=>byId.get(id).hides)
      for(const [zone,id] of [['shirt',who==='nia'?'knit-top':'tee'],['pants',who==='nia'?'slim-jeans':'jeans'],['shoes',who==='nia'?'boots':'sneakers']])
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
      file:await fitted(g.id,spec(g)),v:spec(g),inside:g===outer&&shirt?{...spec(shirt),cut:shirt.cut}:null,
      omitTop:!!outer&&slot(g)==='full'
    }))).then(next=>{
      if(dead||mine!==ticket)return false
      return replace(next,mine)
    }).catch(e=>{if(mine===ticket)key='';console.warn('Keeping the last complete outfit.',e);return false})
    return ready
  }
  function update(dt,p={}){
    if(!meshes.length)return
    const bone=skeleton.byName
    // The angle between posed limb and trunk selects the recorded fold fields.
    const angle=(a,b)=>{
      const p=bone?.[a],q=bone?.[b]
      if(!p||!q)return 0
      const d=to.setFromMatrixPosition(q.matrixWorld).sub(from.setFromMatrixPosition(p.matrixWorld))
      return Math.acos(T.MathUtils.clamp(-d.y/Math.max(.0001,d.length()),-1,1))
    }
    const legL=angle('thigh_l','calf_l'),legR=angle('thigh_r','calf_r')
    const leg=Math.max(legL,legR)
    const left=angle('upperarm_l','lowerarm_l'),right=angle('upperarm_r','lowerarm_r')
    const smooth=T.MathUtils.smoothstep
    const x=p.x||0,z=p.z||0,t=Math.max(0,Math.min(.1,dt||0)),d=motion
    let visible=!p.away
    for(let node=model;node;node=node.parent)if(node.visible===false)visible=false
    const distance=Math.hypot(x-prevX,z-prevZ)
    const reset=initial||hidden||distance>Math.max(.45,t*7)
    hidden=!visible;initial=false
    const damp=(old,target,tau)=>reset?target:old+(target-old)*(-Math.expm1(-t/tau))
    // Cuff take-up follows the upper arm, independently of stride and elbow.
    const take=(old,a)=>{
      const target=1-smooth(a,1.15,2.48)
      if(reset)return target
      const max=t*.48
      return old+T.MathUtils.clamp(target-old,-max,max)
    }
    reachSides.set(smooth(left,.54,2.45),smooth(right,.54,2.45),take(reachSides.z,left),take(reachSides.w,right))
    // Sit progress exists on both sides of the seated flag. It is continuous
    // while the resident lowers onto the bench and gets back up.
    const bench=p.sitProgress||(p.seated||p.ground?1:0)
    const sit=p.sitProgress?smooth(bench,.055,.97):bench*smooth(leg,.46,1.22)
    // A runner lifts one knee steeply. Only bilateral flexion loads the lap.
    const squat=bench?0:Math.max(smooth(p.crouch||0,.09,.49),smooth(Math.min(legL,legR),1.03,1.56))
    const reach=(reachSides.x+reachSides.y)*.5
    const run=smooth(leg,.12,.78)*(1-Math.max(sit,squat))
    mix.set(sit,squat,reach,run)
    const dx=reset?0:x-prevX,dz=reset?0:z-prevZ
    prevX=x;prevZ=z
    const yaw=p.yaw||0,a=Math.cos(yaw),b=Math.sin(yaw)
    if(reset){vx=vz=0;d.set(0,0,0,bench)}
    // Keep spring integration stable at low frame rates.
    const steps=Math.max(1,Math.ceil(t*60)),h=t/steps,rate=t?1/(60*t):0
    for(let i=0;i<steps;i++){
      vx+=h*(-87*d.x-12*vx+30*(a*dx+b*dz)*rate)
      vz+=h*(-98*d.y-13*vz+34*(a*dz-b*dx)*rate)
      d.x+=vx*h;d.y+=vz*h;d.z+=h*(Math.abs(vx)+Math.abs(vz))*17
    }
    d.w=damp(d.w,bench,.067)
    contact(shirtJoints)
    if(skirt){
      for(let i=0;i<4;i++)if(palms[i])hands[i].setFromMatrixPosition(palms[i].matrixWorld).applyMatrix4(inverse)
      // Only speed changes the fullness. A passing foot changes the bias of
      // the folds, never the choice of cut or which joints supply contact.
      const current=p.action
      const moving=current?.op==='walk'||current?.op==='go'
      const speed=reset?(current?.runSpeed||(moving?(current.run?3:1.5):0)):(t?distance/t:0)
      const target=bench||p.crouch>.01?0:smooth(speed,.10,1.13)
      walk=reset?target:walk+T.MathUtils.clamp(target-walk,-t/.5,t/.4)
      if(walk<1e-7)walk=0
      const delta=(points[1].z-points[0].z)-(points[6].z-points[5].z)
      gait.x=smooth(walk,0,1)
      gait.z=smooth(Math.max(bench,(p.crouch||0)*2),0,.28)
      gait.w=damp(gait.w,current?.run?1:smooth(speed,1.85,2.9),.083)
      if(gait.w<.0001)gait.w=0
      // Contact takes up the cloth promptly. Retain the pocket over a
      // descending knee for a fraction of a second instead of snapping flat.
      for(let side=0;side<2;side++){
        const hip=points[5*side],knee=points[5*side+1]
        const dz=knee.z-hip.z,height=hip.y-knee.y,ix=2*side
        const oldZ=support.getComponent(ix),oldH=support.getComponent(ix+1)
        support.setComponent(ix,damp(oldZ,dz,dz>oldZ?.010:.124))
        support.setComponent(ix+1,damp(oldH,height,height<oldH?.011:.112))
      }
      gait.y=damp(gait.y,T.MathUtils.clamp(delta/.325,-1,1),.061)
    }
    coverage?.contact(points,reachSides)
    pose.write(mix,motion,reachSides,points,gait,skirt?hands:null,support,p.crouch||0)
  }
  function setLook(look){
    const saved=look.wear?.ids?.filter(id=>byId.has(id))
    if(!fixedBase||saved?.length)return set(saved,look.wear?.colours)
    // The new body has no legacy cloth meshes. Keep the saved preset and dyes.
    const nia=who==='nia',sport=look.outfit==='sporty',evening=look.outfit==='evening'
    const shirt=sport?'training-shirt':evening?(nia?'summer-dress':'pullover'):nia?'knit-top':'tee'
    const pants=sport?'training-shorts':evening?'chinos':nia?'slim-jeans':'jeans'
    const shoes=sport||!nia?'sneakers':'boots'
    const dye=(k,fallback)=>look[k]===body.defaults?.[k]?fallback:look[k]
    const ids=evening&&nia?[shirt,shoes]:[shirt,pants,shoes]
    return set(ids,{[shirt]:dye('shirt',evening?'#273243':undefined),
      [pants]:dye('pants',evening?'#3a3735':undefined)})
  }
  return {meshes,set,update,applyMasks,setLook,setPreparation(fn){prepare=fn},get ready(){return ready},
    setHead(on){headOn=on;applyMasks()},
    setDetail(name){
      const lod=name==='far'?2:name==='mid'?1:0
      if(lod===detail)return
      detail=lod
      const row=levels[lod]??=[]
      // Keep the CPU geometry and release the outgoing GPU buffers.
      for(let i=0;i<entries.length;i++){
        const old=meshes[i].geometry
        meshes[i].geometry=row[i]??=shape(entries[i],lod)
        old.dispose()
      }
    },
    dispose(){dead=true;ticket++;clear();pose.dispose();coverage?.dispose();entries=[]}}
}
