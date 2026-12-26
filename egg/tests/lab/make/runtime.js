// Pass this expression to shot.py --js on the standard single-person lab page.
(async()=>{
const L=window.lab,{loadHuman}=await import(new URL('../../web/human.js',location.href).href)
const a=L.people[0].body,who=a.who
const check=(p,msg)=>{if(!p)throw new Error(msg)}
function memory(b){
 let geometry=0,morph=0,tex=0,skeleton=0
 const maps=new Map()
 for(const o of b.meshes){
  const g=o.geometry
  for(const attr of [g.index,...Object.values(g.attributes)])if(attr)geometry+=attr.array.byteLength
  const n=g.attributes.position.count*(g.morphAttributes.normal?2:1)
  const px=n>16384?Math.ceil(n/16384)*16384:n
  morph+=16*px*(g.morphAttributes.position?.length||0)
  for(const key of ['map','roughnessMap','normalMap']){
   const t=o.material[key];if(t)maps.set(t.source.uuid,t)
  }
 }
 for(const t of maps.values()){
  let {width:x,height:y}=t.image
  while(x>1||y>1){tex+=x*y*4;x=Math.max(1,x>>1);y=Math.max(1,y>>1)}
  tex+=4
 }
 for(const s of new Set(b.meshes.map(o=>o.skeleton))){
  const n=Math.ceil(Math.sqrt(s.bones.length*4)/4)*4;skeleton+=n*n*16
 }
 return {geometry,morph,tex,skeleton,total:geometry+morph+tex+skeleton}
}
const low=async()=>await loadHuman(who,{}, {quality:'low'})
const base=L.info().textures,b=await loadHuman(who),c=await low(),result={high:memory(a),low:memory(c),baseline:base}
const visible=body=>body.meshes.filter(o=>o.visible).map(o=>o.name)
const skin=body=>body.meshes.find(o=>o.name==='Near_Head')
check(a.shapes.length===67&&Object.keys(a.marks).length===14,'shapes or landmarks')
check(a.bones.head!==b.bones.head&&skin(a).geometry===skin(b).geometry,'clone isolation')
for(const resident of [a,c])for(const cut of ['Short','Long']){
  const g=resident.meshes.find(o=>o.name==='Near_Hair'+cut).geometry
  check(g.attributes._strand?.count===g.attributes.position.count&&g.attributes._strand.itemSize===3,'strand guides')
}
const color=skin(a).material.color.getHex()
b.setLook({skin:'#684131',shirt:'#123456',hair:'#986637',style:'bald'})
check(skin(b).material.color.getHex()!==color&&skin(a).material.color.getHex()===color,'skin tint')
check(!visible(b).some(n=>n.includes('Hair')),'bald')
for(const level of ['far','near']){
  b.setDetail(level)
  b.setHead(false)
  check(visible(b).every(n=>n.toLowerCase().startsWith(level+'_')),'mixed levels')
  check(!visible(b).some(n=>/Head|Hair|Eye|Lash|Brow|Tongue|Teeth/.test(n))&&visible(b).some(n=>n.endsWith('_Neck')),'first person')
  b.setHead(true)
  for(const cut of ['Short','Long']){
    b.setLook({style:cut.toLowerCase()})
    const hair=visible(b).filter(n=>n.includes('Hair'))
    check(hair.length===1&&hair[0].endsWith(cut),'hair switch')
  }
}
for(const m of c.meshes){
  const image=m.material.map?.image
  if(image)check(Math.max(image.width,image.height)<=512,'low resolution')
}
const face=b.meshes.find(m=>m.material.name==='Head'),weight=k=>face.morphTargetInfluences[face.morphTargetDictionary[k]]
for(const [x,y] of [['jawOpen','mouthClose'],['eyeWideLeft','eyeBlinkLeft'],['eyeSquintRight','eyeBlinkRight'],['eyeLookDownRight','eyeBlinkRight']]){
 b.shape(x,.8);b.shape(y,.75);check(Math.abs(weight(x)-.2)<1e-6,'opposing '+x)
 b.shape(y,0);check(Math.abs(weight(x)-.8)<1e-6,'restore '+x)
 b.shape(y,1);b.shape(x,.5);check(weight(x)===0,'reverse '+x)
 b.shape(x,0);b.shape(y,0)
}
result.mixing=true
L.scene.add(b.root,c.root)
const live=[]
for(let i=0;i<20;i++){
 b.setDetail(i%2?'far':'near');c.setDetail(i%2?'near':'far')
 b.setLook({style:i%4>1?'short':'long'})
 b.setHead(i%6!==2)
 L.step(0);live.push(L.info().textures)
}
result.warm=live.slice(0,4);result.stable=live.slice(-4)
b.dispose();c.dispose();L.step(0)
result.released=L.info().textures
const d=await low();L.scene.add(d.root);L.step(0);d.dispose();L.step(0)
result.reloaded=L.info().textures
check(result.released===base&&result.reloaded===base,'resource release')
check(new Set(live.slice(-8)).size===1,'unstable texture count')
check(visible(a).some(n=>n.startsWith('Near_'))&&skin(a).material.color.getHex()===color,'clone changed original')
return result
})()
