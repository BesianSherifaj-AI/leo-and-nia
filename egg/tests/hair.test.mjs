import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import {grow,readGroom} from '../web/hair-worker.js'
import {comb} from '../web/hair-comb.js'
import {hairMotion} from '../web/hair-motion.js'
import {createHair} from '../web/hair.js'
import {look,styles} from '../web/cast.js'

assert.equal(Object.hasOwn(look({}),'beard'),false)
assert.equal(look({style:'bald',beard:true}).beard,14)
assert.equal(look({beard:3.5}).beard,3.5)
assert.equal(look({beard:70}).beard,54)
assert.equal(look({beard:'oops'}).beard,0)

const files={}
function checkShoulders({data,k,attr,clusters,strands}){
  const sides=[new Set(),new Set()]
  for(let i=clusters;i<clusters+strands;i++){
    const tag=attr[4*i+3]
    if(tag!==124&&tag!==252)continue
    for(let j=0;j<k;j++){
      const q=4*(i*k+j),x=data[q]/32,y=data[q+1]/32,z=data[q+2]/32
      // Sample four neighbouring 30 mm zones directly below each ear.
      if(y< -65&&y> -110&&Math.abs(z)<60)sides[+(x>0)].add(Math.floor((z+60)/30))
      if(tag!==252||y>=-140||y<=-220)continue
      // Locks crossing the shoulder must turn forward as the shirt rounds out.
      assert.ok(Math.abs(x)>60&&Math.abs(x)<134)
      assert.ok(z>=-22+.94*(-y-140)&&(-y<180||z>30))
    }
  }
  for(const zones of sides)assert.equal(zones.size,4)
}

function checkTie({data,attr,k,clusters,strands}){
  // Intersect the gathered guides at the tie and below it. Include the
  // shader's 4.2 mm half-width at the tie. Fine flyaways are free.
  function span(z){
    const xs=[]
    for(let i=0;i<clusters+strands;i++){
      if(attr[4*i]===144||(i>=clusters&&attr[4*i+2]<65))continue
      for(let j=1;j<k;j++){
        const q=4*(i*k+j),a=data[q-2]/32,b=data[q+2]/32
        if(a>z&&b<=z&&data[q+1]>0)xs.push((data[q-4]*(z-b)+data[q]*(a-z))/(32*(a-b)))
      }
    }
    assert.ok(xs.length>450)
    return Math.max(...xs)-Math.min(...xs)
  }
  const tie=span(-125)+8.4
  assert.ok(Math.abs(tie-35)<1,'tie width '+tie)
  assert.ok(span(-150)>tie)
}

let bytes=Math.ceil(1024*512*4*4/3)
for(const who of ['nia','leo']){
  const bin=readFileSync(new URL('../web/models/hair-'+who+'.bin',import.meta.url))
  assert.ok(bin.byteLength<=2_000_000)
  const source=files[who]=readGroom(bin.buffer.slice(bin.byteOffset,bin.byteOffset+bin.byteLength))
  assert.equal(source.center.length,3)
  assert.ok(source.center.every(Number.isFinite))
  for(const cut of [...styles.filter(k=>k!=='bald'),'beard']){
    const g=comb(source,cut)
    assert.ok(g.n>=1000&&g.n<=3000&&g.k<=24)
    const primary=cut===(who==='nia'?'long':'short')
    const b=grow(source,{style:cut,low:!primary,beard:cut==='beard'?10:0})
    assert.ok(b.rest.every(Number.isFinite))
    assert.equal(b.data.length,b.width*b.rows*4)
    assert.equal(b.attr.length,4*(b.strands+b.clusters))
    if(!primary){
      assert.equal(b.strands,0)
      const near=grow(source,{style:cut,beard:cut==='beard'?10:0})
      if(who==='nia'&&(cut==='curly'||cut==='halfup'))checkShoulders(near)
      if(who==='nia'&&cut==='ponytail')checkTie(near)
      assert.deepEqual(near.rest,b.rest)
      assert.ok(near.data.some(v=>v!==0))
      if(cut!=='beard')assert.ok(near.rim.vertices.every(Number.isFinite))
      continue
    }
    assert.equal(b.fly,300)
    if(cut==='short'){
      const {k,xyz,n,info}=g
      let top=0,sides=0
      for(let i=768;i<n;i++){
        if(info[4*i]&1)continue
        const start=3*i*k,x=Math.abs(xyz[start])/32,y=xyz[start+1]/32
        let length=0
        for(let j=start+3;j<start+3*k;j+=3)length+=Math.hypot(xyz[j]-xyz[j-3],xyz[j+1]-xyz[j-2],xyz[j+2]-xyz[j-1])/32
        if(x<42&&y>78){top++;assert.ok(length>=35&&length<=45)}
        if(x>53&&y<16){sides++;assert.ok(Math.abs(length-12)<.1)}
      }
      assert.ok(top>500&&sides>150)
    }
    // The soft pass relies on monotonically ordered layers in one draw.
    let prior=255
    for(let i=4*b.clusters+2;i<b.attr.length;i+=4){
      const layer=b.attr[i]
      if(layer===84)continue
      assert.ok(layer<=prior)
      prior=layer
    }
    assert.equal(prior,121)
    const strokes=b.rim.stroke
    const singles=strokes.filter((v,i)=>i%3===2&&v===0).length/8
    assert.equal(singles,cut==='long'?450:250)
    if(cut==='long'){
      checkShoulders(b)
      // The ear reaches 74 mm from the midline on the fitted head.
      // Include the transported half-width of each card, not just its guide.
      const {k,data,attr,clusters,strands}=b,axes=(clusters+strands)*k*4
      let edge=0
      for(let i=clusters;i<clusters+strands;i++){
        const seed=(.75487766*(i-clusters)+.13)%1
        const layer=attr[4*i+2],front=attr[4*i+3]>=128
        const width=8.3*(.58+.76*seed)*(layer>210?1.1*1.47:layer>145?.74:.35)
        for(let j=0;j<k;j++){
          const q=4*(i*k+j),x=Math.abs(data[q])/32,y=data[q+1]/32,z=data[q+2]/32
          if(y>-40&&y<12)edge=Math.max(edge,x+width*Math.abs(data[axes+q])/32000)
          // A front guide routed behind the shoulder can reappear through the shirt.
          if(front&&attr[4*i+3]!==252&&layer>90&&y< -140&&y> -220)assert.ok(z>=46)
          // A cheek tendril must not double back across the face.
          if(j&&front&&x>40&&y> -68&&y< -12&&z>28)assert.ok(data[q+1]<data[q-3])
        }
      }
      assert.ok(edge>85&&edge<=114,'eye-level envelope '+edge)
      const p=b.rim.vertices
      for(let i=0;i<43;i++){
        const width=Math.abs(p[6*i]-p[6*i+3])
        assert.ok(width<=.002)
        if(i>=3&&i<=36)assert.ok(width>=.001)
      }
      assert.equal(strokes.filter((v,i)=>i%3===2&&v>0&&v<=8).length/16,144)
      assert.equal(strokes.filter((v,i)=>i%3===2&&v>=9).length/20,28)
    }
    bytes+=b.data.byteLength+b.attr.byteLength+b.scalp.byteLength+144*8*16+Math.ceil(b.clusters*b.k/1024)*8192+768*16+1408*3*2
    const fringe=b.rim.index.length/3
    bytes+=Object.values(b.rim).reduce((sum,a)=>sum+a.byteLength,0)+b.rim.vertices.byteLength+b.fly*4
    const tri=b.strands*4*(b.k-1)+b.clusters*2*Math.min(b.k-1,who==='nia'?14:10)+1408+fringe+14*b.fly
    assert.ok(tri>=30000&&tri<=(who==='nia'?82000:90000),who+' near '+tri)
    assert.equal(b.rest.length,(who==='nia'?64:24)*8*3)
    assert.ok(b.rim.vertices.every(Number.isFinite))
    for(const headwear of ['hat','hood']){
      const covered=grow(source,{style:cut,headwear})
      assert.equal(covered.fly,0)
      assert.notDeepEqual(covered.rest,b.rest)
      assert.ok(covered.rest.every(Number.isFinite))
    }
    assert.ok(b.data.some(v=>v!==0))
    for(let i=0;i<b.attr.length;i+=4)assert.ok(b.attr[i]<=144)
    const a=grow(source,{style:cut,low:true})
    assert.deepEqual(a.rest,b.rest)
    assert.deepEqual(a.data.subarray(0,b.clusters*b.k*4),b.data.subarray(0,b.clusters*b.k*4))
  }
}
assert.ok(bytes<40_000_000)
assert.throws(()=>readGroom(new ArrayBuffer(24)),/format/)
const model=new T.Group(),bone=new T.Group(),chest=new T.Group(),hand=new T.Group()
model.add(chest,hand);chest.add(bone);hand.position.set(2,2,2)
const head={bone,model,bones:{head:bone,spine_03:chest,hand_l:hand}}
const rest=grow(files.nia,{style:'long',low:true}).rest
const map={image:{data:new Float32Array(144*8*4)}}
const sim=hairMotion(head,bone,rest,map,'long')
const tick=(alive=true,wind=0)=>sim.update(1/60,{}, {alive,wind})
tick()
const initial=map.image.data.slice()
bone.rotation.y=.45
tick(true,{x:.6,z:-.2})
assert.notDeepEqual(map.image.data,initial)
const paused=map.image.data.slice()
bone.rotation.x=.5
for(let i=0;i<6;i++)tick(false,2)
assert.deepEqual(map.image.data,paused)
tick()
assert.notDeepEqual(map.image.data,paused)
for(let j=0;j<144;j++)assert.deepEqual(Array.from(map.image.data.subarray(j*32,j*32+3)),[0,0,0])
bone.rotation.set(0,0,0)
for(let i=0;i<180;i++)tick()
const still=map.image.data.slice()
for(let i=0;i<6;i++)tick()
assert.deepEqual(map.image.data,still)
hand.position.set(.095,-.195,.114)
tick()
assert.notDeepEqual(map.image.data,still)
assert.ok(map.image.data.every(Number.isFinite))
// A constant translation changes neither the shape nor the forces.
const walker=new T.Group(),walkMap={image:{data:new Float32Array(144*8*4)}}
const walk=hairMotion({model:walker,bones:{}},walker,rest,walkMap,'long')
for(let j=0;j<180;j++)walk.update(1/60,{}, {alive:true,wind:0})
const standing=walkMap.image.data.slice()
for(let j=0;j<180;j++){
  walker.position.z+=.021
  walk.update(1/60,{}, {alive:true,wind:0})
}
const travel=Math.max(...walkMap.image.data.map((v,i)=>Math.abs(v-standing[i])))
assert.ok(travel<.003,'steady translation drift '+travel)
// The same weather must not blow through a closed room.
const airFrame=new T.Group()
function inWind(x,wind,garmentClearance=0){
  const data=new Float32Array(144*8*4)
  const flow=hairMotion({model:airFrame,bones:{}},airFrame,rest,{image:{data}},'long')
  flow.update(1/60,{x,z:0},{s:{sky:{wind}},garmentClearance})
  return data
}
assert.deepEqual(inWind(0,0),inWind(0,2))
assert.notDeepEqual(inWind(9,0),inWind(9,2))
assert.notDeepEqual(inWind(0,0),inWind(0,0,.025))
const crop=grow(files.leo,{style:'short',low:true}).rest
const shortMap={image:{data:new Float32Array(144*8*4)}}
const short=hairMotion(head,bone,crop,shortMap,'short')
hand.position.set(1,2,3)
short.update(1/60,{}, {alive:true})
const untouched=shortMap.image.data.slice()
hand.position.fromArray(crop,21).multiplyScalar(1.1)
short.update(1/60,{}, {alive:true})
assert.notDeepEqual(shortMap.image.data,untouched)
assert.ok(shortMap.image.data.every(v=>Math.abs(v)<=.00901))

// A chain already inside a contact on its first frame must be pushed out
// immediately. Exercise the keyboard, chair back and floor independently.
for(const [x,y,z,seated] of [[-5.71,1.05,-1.15,true],[-5.71,1.05,-1.15,false],[-5.0,1.05,-1.15,true],[0,.24,0,false]]){
  const frame=new T.Group(),line=new Float32Array(24)
  frame.position.set(x,y,z)
  for(let j=0;j<8;j++)line[3*j+1]=-.045*j
  const offsets=new Float32Array(32)
  const solver=hairMotion({model:frame,bones:{}},frame,line,{image:{data:offsets}},'long')
  solver.update(1/60,seated?{seated:'computer'}:x?{action:'type',standing:true}:{ground:true})
  if(x===-5)assert.ok(x+offsets[28]<-5.04)
  else assert.ok(y+line[22]+offsets[29]>=(x?.8:.015))
}

// Exercise the same async factory and replacement lifecycle without WebGL.
let active=0,peak=0
globalThis.Worker=class{
  constructor(){active++;peak=Math.max(active,peak)}
  postMessage(job){queueMicrotask(()=>this.onmessage({data:{id:job.id,out:grow(files.nia,job)}}))}
  terminate(){active--}
}
model.updateMatrixWorld(true)
const hair=await createHair({who:'nia',head,look:{style:'long'},quality:'low'})
const root=hair.meshes[0]
assert.equal(root.parent,bone)
hair.setVisible(false);assert.equal(root.visible,false)
hair.setVisible(true)
for(const style of styles){
  await hair.setLook({style,beard:11,hair:'#b0412f'})
  hair.setDetail('far')
  let triangles=0
  root.traverseVisible(o=>{
    if(o.geometry)triangles+=o.geometry.index.count/3*(o.geometry.instanceCount||1)
  })
  assert.ok(triangles>0&&triangles<=6000,style+' far '+triangles)
}
await hair.setLook({style:'bald',beard:2})
assert.equal(root.children.length,0)
await Promise.all([hair.setLook({style:'tied'}),hair.setLook({style:'bob'})])
assert.equal(root.children[0].name,'Groom bob')
hair.dispose()
assert.equal(root.parent,null)
// Count indexed triangles in both sun maps as well as the beauty pass.
const close=await createHair({who:'nia',head:{...head,root:new T.Group()}})
let passes=0
close.meshes[0].traverseVisible(o=>{if(o.isMesh)passes++})
assert.equal(passes,6)
const detail=close.meshes[0].getObjectByName('Hair fibres').material
assert.equal(detail.depthWrite,true)
const soft=close.meshes[0].getObjectByName('Soft edges')
assert.equal(soft.material.depthWrite,false)
assert.equal(soft.material.transparent,true)
assert.equal(soft.material.forceSinglePass,true)
const fibres=close.meshes[0].getObjectByName('Hair fibres')
assert.equal(soft.geometry,fibres.geometry)
const camera=new T.PerspectiveCamera(),gl={getRenderTarget:()=>({height:1024,samples:4})}
const full=fibres.geometry.instanceCount
camera.position.z=2
fibres.onBeforeRender(gl,null,camera)
assert.equal(fibres.geometry.instanceCount,full)
camera.position.z=4
fibres.onBeforeRender(gl,null,camera)
assert.ok(fibres.geometry.instanceCount>0&&fibres.geometry.instanceCount<full)
// The body can retire the detail layer at 8 m from the feet. The
// last cards must already be transparent before that hard switch.
camera.position.z=7.95
fibres.onBeforeRender(gl,null,camera)
assert.equal(detail.uniforms.sampleEnd.value,0)
assert.equal(fibres.geometry.instanceCount,0)
close.setDetail('far')
assert.ok(!soft.visible&&!fibres.visible)
close.setDetail('near')
assert.ok(soft.visible&&fibres.visible)
assert.equal(close.meshes[0].getObjectByName('Flyaways').geometry.instanceCount,300)
assert.equal(detail.blendSrcAlpha,T.ZeroFactor)
assert.equal(detail.blendDstAlpha,T.ZeroFactor)
assert.equal(detail.uniforms.pigment.value.getHexString(),'3c281e')
// A dye change must reach every layer without rebuilding the groom.
// Otherwise the scalp can show a different colour through the gaps.
const material=name=>close.meshes[0].getObjectByName(name).material
const lining=material('Hair roots'),rim=material('Fine hairline')
assert.equal(lining.defines.PARTED,1)
assert.equal(rim.defines.PARTED,1)
assert.equal(rim.color,lining.color)
for(const hex of ['201b20','d9b36a','b35c33','8a8f98']){
  await close.setLook({style:'long',hair:'#'+hex})
  for(const name of ['Inner locks','Hair fibres','Soft edges','Flyaways']){
    assert.equal(material(name).uniforms.pigment.value.getHexString(),hex)
    assert.equal(material(name).defines.DRAPED,1)
  }
  assert.equal(material('Hair roots'),lining)
  const expected=new T.Color('#'+hex).multiplyScalar((.54*.33+.67)*.94)
  assert.equal(lining.color.getHex(),expected.getHex())
}
await close.setLook({style:'long',hair:'#cc8844',roots:'#35251e'})
assert.equal(detail.uniforms.rootTint.value.getHexString(),'35251e')
await close.setLook({style:'long',hair:'#cc8844',skin:'#eac191'})
assert.notEqual(detail.uniforms.rootTint.value.getHexString(),'35251e')
// The body can already have scaled the head when its hair arrives.
const inverse=new T.Matrix4().makeTranslation(.02,.03,.04)
const scaled=await createHair({who:'leo',quality:'low',head:{...head,skeleton:{bones:[bone],boneInverses:[inverse]}}})
const group=scaled.meshes[0]
assert.ok(group.position.distanceTo(new T.Vector3(...files.nia.center).applyMatrix4(inverse))<1e-6)
assert.equal(group.getObjectByName('Inner locks').material.uniforms.pigment.value.getHexString(),'201713')
scaled.dispose()
let worst=0
for(const style of styles)for(const beard of [0,20]){
  await close.setLook({style,beard})
  let triangles=0
  close.meshes[0].traverseVisible(m=>{
    if(m.isMesh)triangles+=(m.geometry.instanceCount??1)*m.geometry.index.count/3*(m.castShadow?3:1)
  })
  worst=Math.max(worst,triangles)
  assert.ok(triangles<=90000,style+' with shadow maps '+triangles)
  let near=0
  close.meshes[0].traverseVisible(m=>{
    if(m.isMesh)near+=(m.geometry.instanceCount??1)*m.geometry.index.count/3
  })
  assert.ok(near<=90000,style+' near '+near)
  if(style!=='bald')assert.ok(near>=30000)
}
close.dispose()
const crowd=await Promise.all(['short','tied','long','curly'].map(style=>createHair({who:'nia',head,look:{style},quality:'low'})))
assert.equal(peak,2)
for(const part of crowd)part.dispose()
assert.equal(active,0)
console.log('Hair guides, motion, contacts, LOD, lifecycle. Pair payload',bytes,'bytes. Worst pair',2*worst,'triangles. fail 0')
