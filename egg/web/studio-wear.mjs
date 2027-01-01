// Changes of clothes and hair for the detailed Studio bodies. The approved GLB carries one fixed set of
// clothes with no skin below it. models/studio/<who>.bin holds the skin of the same sculpture with its
// underwear fixed to it, and <who>-<garment>.bin the seat of each wardrobe piece on this body. The cloth
// itself, its cut and its dyes come from the wardrobe files. The GLB stays byte for byte as approved.
import * as T from './vendor/three.module.min.js'
import {byId} from './garmentList.js'
import {selection,slot} from './garmentState.js'
import {previewGarment} from './wardrobe.js'
import {createHair} from './hair.js'
import {savedHairStyle} from './hair-choice.js'
import {floatInputs} from './picture-inputs.js'
import {looks} from './cast.js'

const need=(ok,why)=>{if(!ok)throw Error('studio wear: '+why)}
const types={i1:Int8Array,u1:Uint8Array,i2:Int16Array,u2:Uint16Array}
const files=new Map()
export function parseWear(buffer){
  const view=new DataView(buffer),size=view.getUint32(0,true),base=4+size
  const head=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,size))),data={}
  for(const [name,[type,at,count]] of Object.entries(head.arrays))data[name]=new types[type](buffer,base+at,count)
  return {...head,data}
}
function load(name){
  if(!files.has(name))files.set(name,fetch(new URL('./models/studio/'+name+'.bin',import.meta.url),{mode:'same-origin',credentials:'omit',redirect:'error'}).then(async r=>{
    need(r.ok,'file '+name)
    return parseWear(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  }).catch(e=>{files.delete(name);throw e}))
  return files.get(name)
}
const metres=a=>{const out=new Float32Array(a.length);for(let i=0;i<a.length;i++)out[i]=a[i]/10000;return out}
function seat(g,{position,normal,skinIndex,skinWeight}){
  g.setAttribute('position',new T.BufferAttribute(metres(position),3))
  g.setAttribute('normal',new T.BufferAttribute(normal,3,true))
  g.setAttribute('skinIndex',new T.BufferAttribute(new Float32Array(skinIndex),4))
  g.setAttribute('skinWeight',new T.BufferAttribute(skinWeight,4,true))
  return g
}

// Which pieces a saved look asks for. The Studio clothes stay on wherever nothing else covers them.
export const studioPieces=Object.freeze(['tee','hoodie','jeans','chinos','sneakers','knit-top','pullover','slim-jeans',
  'summer-dress','boots','training-shirt','training-shorts'])
export function studioOutfit(who,look={}){
  const base=looks[who==='nia'?'Nia':'Leo'],nia=who==='nia'
  const saved=look.wear?.ids?.filter(id=>studioPieces.includes(id))
  if(saved?.length){
    const r=selection(saved,look.wear.colours)
    if(r.ok)return {ids:saved,colours:r.wear?.colours||{}}
  }
  const sport=look.outfit==='sporty',evening=look.outfit==='evening',ids=[],colours={}
  const add=(id,color)=>{ids.push(id);if(color)colours[id]={color}}
  const dyed=k=>look[k]&&look[k]!==base[k]?look[k]:null
  if(sport){add('training-shirt',dyed('shirt'));add('training-shorts',dyed('pants'));add('sneakers')}
  else if(evening){
    add(nia?'summer-dress':'pullover',dyed('shirt')||'#273243')
    if(!nia)add('chinos',dyed('pants')||'#3a3735')
  }else{
    if(dyed('shirt'))add(nia?'knit-top':'tee',dyed('shirt'))
    if(dyed('pants'))add(nia?'slim-jeans':'jeans',dyed('pants'))
  }
  return {ids,colours}
}

function cloth(mesh){
  const m=mesh.material,compile=m.onBeforeCompile,key=m.customProgramCacheKey
  m.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    // The pattern stays drawn on the original cut. The sleeve tape belongs to the other shoulders.
    shader.uniforms.sleeveTape={value:new T.Vector4()}
    shader.vertexShader='attribute vec3 cutAt;\n'+shader.vertexShader.replace('cutPoint=position;','cutPoint=cutAt;')
  }
  m.customProgramCacheKey=()=>key.call(m)+'-studio'
}
function skinMaterial(){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.77,name:'Studio skin'})
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(.018,.014,.012);')
      .replace('#include <aomap_fragment>','#include <aomap_fragment>\nreflectedLight.directSpecular*=.54;reflectedLight.indirectSpecular*=.49;')
  }
  m.customProgramCacheKey=()=>'studio-skin-1'
  return m
}

// `writes(index)` tells the guard of the preview how often this module has changed one of its index lists.
export async function createStudioWear({who,scene,meshes,target,body,prepare}){
  const base=await load(who),{data}=base,outfit=meshes[0],hairMesh=meshes[3],skin=outfit.skeleton
  need(base.who===who&&base.joints.length===53&&data.part.length===outfit.geometry.attributes.position.count,'other body')
  need(base.joints.every((k,i)=>skin.bones[i].userData.profileName===k),'joints')
  const own=looks[who==='nia'?'Nia':'Leo'],counts=new Map(),full=new Map()
  for(const m of [outfit,hairMesh])full.set(m.geometry.index,m.geometry.index.array.slice())
  // The list keeps its length. A hidden triangle becomes a point.
  function rewrite(index,keep){
    const from=full.get(index),to=index.array
    let same=true
    for(let i=0;i<from.length;i+=3){
      const on=keep(from[i])
      for(let k=i;k<i+3;k++){const v=on?from[k]:0;if(to[k]!==v){to[k]=v;same=false}}
    }
    if(same)return
    index.needsUpdate=true;counts.set(index,(counts.get(index)||0)+1)
  }
  let layer=null,pieces=[],key='[]',ticket=0,dead=false,ready=Promise.resolve(true),styleKey='',hairs=[],hairTicket=0,ownEye=null
  let failed=[]
  function under(){
    if(layer)return layer
    const g=seat(new T.BufferGeometry(),data)
    g.setAttribute('color',new T.BufferAttribute(data.color,3,true))
    g.setIndex(new T.BufferAttribute(data.index.slice(),1));floatInputs(g)
    layer=new T.SkinnedMesh(g,skinMaterial());layer.name='Studio skin'
    layer.bind(skin,outfit.bindMatrix);finish(layer)
    return layer
  }
  function finish(m){
    m.frustumCulled=false;m.castShadow=m.receiveShadow=true;m.userData.name=outfit.userData.name
    return m
  }
  async function garment(id,v){
    const g=byId.get(id),long=slot(g)==='top'&&v.sleeve&&v.sleeve!==g.style
    const [mesh,fit]=await Promise.all([previewGarment(id,who,v),load(who+'-'+id+(long?'-sleeve':''))])
    need(fit.vertices===mesh.geometry.attributes.position.count,'cut '+id)
    mesh.geometry.setAttribute('cutAt',mesh.geometry.attributes.position)
    seat(mesh.geometry,fit.data);cloth(mesh)
    const m=finish(new T.SkinnedMesh(mesh.geometry,mesh.material))
    m.name='Wear_'+id;m.bind(skin,outfit.bindMatrix)
    return {id,mesh:m,hide:fit.data.hide,zones:g.hides,top:slot(g)==='top',bottom:slot(g)==='bottom'}
  }
  // Where a shirt ends, all the way round the hips. What a pair of trousers has above that edge is never
  // seen, and would only push through the shirt when the hips move.
  const hips=new T.Vector3().setFromMatrixPosition(skin.boneInverses[skin.bones.indexOf(target.Pelvis)].clone().invert())
  const turn=(x,z)=>Math.min(23,Math.floor((Math.atan2(x-hips.x,z-hips.z)/Math.PI+1)*12))
  function hem(position,use){
    const edge=new Float32Array(24).fill(Infinity)
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i)
      if(Math.abs(x)>.235||Math.abs(y-hips.y)>.25||use&&!use(i))continue
      const k=turn(x,position.getZ(i));edge[k]=Math.min(edge[k],y)
    }
    // Neighbouring directions share the higher edge, so no gap opens at a slanted hem.
    return edge.map((y,k)=>Math.max(y,edge[(k+1)%24],edge[(k+23)%24])+.015)
  }
  const above=(edge,p,i)=>p.getY(i)>edge[turn(p.getX(i),p.getZ(i))]
  const release=list=>{for(const {mesh} of list){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.userData.print?.dispose();mesh.material.dispose()}}
  function show(next){
    const covered=new Set(next.flatMap(p=>p.zones)),zone=['shirt','pants','shoes']
    release(pieces);pieces=next
    const {part}=data
    const fixed=outfit.geometry.attributes.position,top=next.find(p=>p.top),bottom=next.find(p=>p.bottom)
    const edge=top?hem(top.mesh.geometry.attributes.position):bottom&&!covered.has('shirt')?hem(fixed,i=>part[i]===0):null
    rewrite(outfit.geometry.index,v=>!covered.has(zone[part[v]])&&!(top&&part[v]===1&&above(edge,fixed,v)))
    if(edge&&bottom){
      const g=bottom.mesh.geometry,p=g.attributes.position,kept=[]
      for(let i=0,a=g.index.array;i<a.length;i+=3)if(![a[i],a[i+1],a[i+2]].every(v=>above(edge,p,v)))kept.push(a[i],a[i+1],a[i+2])
      g.setIndex(new T.BufferAttribute(new Uint16Array(kept),1))
    }
    if(!next.length){layer?.removeFromParent();return}
    const hide=next.map(p=>p.hide)
    for(const [k,name] of [['shirt','hide_shirt'],['pants','hide_pants'],['shoes','hide_boots']])if(!covered.has(k))hide.push(data[name])
    const g=under().geometry,all=data.index,to=g.index.array
    let n=0
    for(let t=0;t<all.length/3;t++){
      if(hide.some(h=>h[t>>3]>>(t&7)&1))continue
      for(let k=0;k<3;k++)to[n++]=all[3*t+k]
    }
    g.setDrawRange(0,n);g.index.needsUpdate=true
    outfit.parent.add(layer,...next.map(p=>p.mesh))
  }
  async function staged(list){
    if(!prepare||!list.length)return
    const group=new T.Group();group.add(...list);await prepare(group)
  }
  function setClothes(look){
    const {ids,colours}=studioOutfit(who,look),sig=JSON.stringify([ids,colours])
    if(sig===key)return ready
    key=sig
    const mine=++ticket
    return ready=(async()=>{
      const next=[]
      try{
        for(const p of await Promise.allSettled(ids.map(id=>garment(id,{color:byId.get(id).colours[0],...colours[id]}))))
          if(p.status==='fulfilled')next.push(p.value);else throw p.reason
        // Keep the previous outfit until the new one can be drawn.
        await staged([...next.map(p=>p.mesh),...(next.length&&!layer?[under()]:[])])
        if(dead||mine!==ticket){release(next);return false}
        show(next);failed=[]
        return true
      }catch(e){
        release(next)
        if(mine===ticket){key='';failed=['clothes'];console.warn('Keeping the last complete outfit.',e)}
        return false
      }
    })()
  }
  // The groom was combed for the earlier heads. Carry its frame onto this skull.
  function headFrame(list){
    const over=new T.Matrix4().fromArray(list),anchor=slot=>slot.anchor||slot
    const sources=[target.Head,target.Chest],bones=sources.map(anchor),[head,spine_03]=bones
    return {bone:head,bones:{head,spine_03,hand_l:anchor(target['Hand.L']),hand_r:anchor(target['Hand.R'])},model:scene,root:body.root,
      skeleton:{bones,boneInverses:sources.map(b=>skin.boneInverses[skin.bones.indexOf(b)].clone().multiply(over))}}
  }
  const dropHair=list=>{for(const h of list)h.dispose()}
  function eyes(h){
    h.meshes[0].traverse(m=>{
      if(!m.isMesh||m.userData.ownEye)return
      m.userData.ownEye=true;m.userData.name=outfit.userData.name
      const before=m.onBeforeRender,after=m.onAfterRender
      let saved=null
      m.onBeforeRender=function(gl,world,camera,...rest){
        before.call(this,gl,world,camera,...rest)
        // Nobody sees their own hair from inside.
        if(camera===ownEye){saved=m.geometry.instanceCount;m.geometry.instanceCount=0}
      }
      m.onAfterRender=function(...args){
        if(saved!==null){m.geometry.instanceCount=saved;saved=null}
        after.apply(this,args)
      }
    })
  }
  async function setHair(look){
    const style=savedHairStyle(look.style)||own.style,natural=style===own.style
    const beard=look.beard===true?14:Math.max(0,Math.min(20,Number(look.beard)||0))
    const colour=look.hair||own.hair,sig=[style,beard].join('/')
    if(sig===styleKey){
      for(const h of hairs)h.setLook({hair:colour,roots:look.roots,shirt:look.shirt})
      return
    }
    styleKey=sig
    const mine=++hairTicket,next=[]
    try{
      const common={hair:colour,skin:look.skin||own.skin,roots:look.roots,shirt:look.shirt,headwear:null}
      if(!natural&&style!=='bald')next.push(await createHair({who,look:{...common,style,beard:0},head:headFrame(base.hair)}))
      if(beard>2)next.push(await createHair({who,look:{...common,style:'bald',beard},head:headFrame(base.beard)}))
      for(const h of next){h.setVisible(false);eyes(h)}
      if(dead||mine!==hairTicket)return dropHair(next)
      if(prepare)for(const h of next){h.setVisible(true);await prepare(h.meshes[0]);h.setVisible(false)}
      if(dead||mine!==hairTicket)return dropHair(next)
      dropHair(hairs);hairs=next
      for(const h of hairs)h.setVisible(true)
      rewrite(hairMesh.geometry.index,()=>natural)
    }catch(e){dropHair(next);if(mine===hairTicket){styleKey='';console.warn('Keeping previous hair',e)}}
  }
  return {
    get unsupported(){return failed},get ready(){return ready},
    writes:a=>counts.get(a)||0,
    setLook(look){setHair(look);return setClothes(look)},
    async start(look){await Promise.all([setHair(look),setClothes(look)])},
    setDetail(level){for(const h of hairs)h.setDetail(level)},
    hideHead(camera){ownEye=camera},
    update(dt,p,info){for(const h of hairs)h.update(dt,p,info)},
    dispose(){dead=true;ticket++;hairTicket++;dropHair(hairs);hairs=[];release(pieces);pieces=[];layer?.removeFromParent();layer?.geometry.dispose();layer?.material.dispose()}
  }
}
