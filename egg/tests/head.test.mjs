import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {skinMaterial,eyeMaterial,tintExposedSkin} from '../web/skin.js'
import {createComplexion} from '../web/complexion.js'
import {whiskers,maxWhiskers} from '../web/whiskers.js'
import * as T from '../web/vendor/three.module.min.js'
import {collarUV,farMotion,fitFrames,oralAperture} from '../web/head.js'
import {look} from '../web/cast.js'
import {proportions} from '../web/headlook.js'

// Head2 ends at a 48-point ring. Weld UV duplicates and check both
// boundary cycles. The matching body edge is exercised in body.test.mjs.
function collar(g,bin,p,name){
  const view=i=>g.bufferViews[g.accessors[i].bufferView].byteOffset
  const pos=view(p.attributes.POSITION),idx=view(p.indices)
  assert.equal(g.accessors[p.indices].componentType,5123)
  const points=Array.from({length:g.accessors[p.attributes.POSITION].count},(_,i)=>
    [0,4,8].map(o=>Math.round(bin.readFloatLE(pos+i*12+o)*1e6)))
  const edges=new Map()
  for(let i=0;i<g.accessors[p.indices].count;i+=3){
    const tri=[0,2,4].map(o=>points[bin.readUInt16LE(idx+i*2+o)])
    for(let j=0;j<3;j++){
      const a=tri[j],b=tri[(j+1)%3]
      const key=[String(a),String(b)].sort().join('|')
      edges.set(key,(edges.get(key)||0)+1)
    }
  }
  assert.ok(edges.size>500)
  const border=new Map()
  for(const [edge,count] of edges){
    if(count===2)continue
    assert.equal(count,1,edge)
    const [a,b]=edge.split('|')
    for(const [x,y] of [[a,b],[b,a]])border.set(x,[...border.get(x)||[],y])
  }
  for(const adjacent of border.values())assert.equal(adjacent.length,2)
  const ring=points.slice(-48).map(String)
  assert.equal(new Set(ring).size,48)
  for(const [i,a] of ring.entries())assert.ok(border.get(a).includes(ring[(i+1)%48]))
  assert.equal(Math.min(...points.map(p=>p[1])),name==='nia'?1461000:1472000)
  const open=new Set([...edges.keys()].filter(k=>edges.get(k)===1))
  for(const [i,a] of ring.entries())open.delete([a,ring[(i+1)%48]].sort().join('|'))
  for(const m of g.meshes){
    if(!m.name.startsWith('Near_')||m.name==='Near_Neck')continue
    const face=m.primitives[0],o=view(face.attributes.POSITION),i=view(face.indices)
    const keys=Array.from({length:g.accessors[face.attributes.POSITION].count},(_,v)=>
      [0,4,8].map(k=>Math.round(bin.readFloatLE(o+12*v+k)*1e6)).join())
    for(let j=0;j<g.accessors[face.indices].count;j+=3){
      const tri=[0,2,4].map(k=>keys[bin.readUInt16LE(i+j*2+k)])
      for(let k=0;k<3;k++)open.delete([tri[k],tri[(k+1)%3]].sort().join('|'))
    }
  }
  assert.equal(open.size,0,'all upper neck edges meet the head')
}

for(const name of ['nia','leo'])test(name+' head rig, budgets and maps',()=>{
  const raw=readFileSync(new URL('../web/models/head-'+name+'.glb',import.meta.url))
  assert.equal(raw.readUInt32LE(8),raw.length)
  assert.ok(raw.length<=13e6)
  const len=raw.readUInt32LE(12),g=JSON.parse(raw.subarray(20,20+len)),bin=raw.subarray(28+len)
  let bytes=name==='leo'?512*512*4*4/3:0,near=0,far=0,farBytes=0
  const names=new Set()
  for(const m of g.meshes){
    const p=m.primitives[0],n=g.accessors[p.attributes.POSITION].count
    const count=g.accessors[p.indices].count
    const targets=[...(p.targets||[]),...Object.values(m.extras?.eggDeformations||{})]
    if(m.name.startsWith('Near_'))near+=count/3
    else {far+=count/3;assert.equal(targets.length,0)}
    if(m.name==='Near_Neck'){
      far+=count/3
      collar(g,bin,p,name)
      assert.ok(Math.abs(g.accessors[p.attributes.POSITION].min[1]-(name==='nia'?1.461:1.472))<1e-6)
      assert.ok(!Object.keys(m.extras.eggDeformations||{}).some(k=>k.startsWith('outfit_')))
      bytes+=Math.max(0,28-targets.length)*16*n
    }
    if(['Near_Lash','Near_Head','Near_Head_1','Near_Brow','Far_Head'].includes(m.name))bytes+=n*16 // paired-pose attributes
    if(m.name==='Near_Head'){
      assert.equal(m.extras.targetNames.length,67)
      for(const k of m.extras.targetNames)names.add(k)
      assert.ok(n<=8192)
    }
    if(m.name==='Far_Head')farBytes=n*87*16 // one shared position-only palette
    for(const t of targets)assert.equal(g.accessors[t.POSITION].count,n)
    // r180 uploads a 4-float texel for position and another for a morph normal.
    const stride=targets.some(t=>t.NORMAL!=null)?2:1
    const width=Math.min(16384,n*stride)
    bytes+=width*Math.ceil(n*stride/width)*targets.length*16+n*52+count*2
  }
  if(name==='leo'){
    // Include the highest beard slider, not just the default density.
    near+=maxWhiskers
    bytes+=maxWhiskers*(3*4+3*4+4*4+4+4*4)+18
  }
  assert.ok(near>=25000&&near<=45000)
  assert.ok(far<4000)
  assert.equal([...names].filter(k=>k.startsWith('viseme_')).length,15)
  for(const key of ['mouthSmileLeft','eyeBlinkRight','jawOpen','viseme_FF','viseme_aa'])assert.ok(names.has(key))
  let faceSize=0
  for(const image of g.images){
    const b=g.bufferViews[image.bufferView],offset=b.byteOffset
    assert.equal(bin.toString('ascii',offset+8,offset+12),'WEBP')
    const type=bin.toString('ascii',offset+12,offset+16)
    let w,h
    if(type==='VP8X'){
      w=1+bin.readUIntLE(offset+24,3);h=1+bin.readUIntLE(offset+27,3)
    }else{
      assert.equal(type,'VP8 ')
      w=bin.readUInt16LE(offset+26)&16383;h=bin.readUInt16LE(offset+28)&16383
    }
    faceSize=Math.max(faceSize,w)
    bytes+=Math.min(w,2048)*Math.min(h,2048)*4*4/3
  }
  assert.equal(faceSize,4096)
  const roots=readFileSync(new URL('../web/models/head-roots-'+name+'.bin',import.meta.url))
  assert.equal(roots.length,512*256)
  assert.ok(roots.includes(0)&&roots.some(v=>v>192))
  bytes+=roots.length*4/3 // R8 root coverage with mipmaps
  bytes+=256*64+128*128*4*4/3 // bone texture and shared pore tile
  console.log(name,near,far,raw.length,'file bytes, estimated',Math.ceil(bytes),'high GPU bytes')
  assert.ok(bytes<70e6)
  assert.ok(farBytes>0&&bytes+farBytes<75e6)
  console.log(name,'with animated far palette',Math.ceil(bytes+farBytes),'bytes')
})

test('the back collar samples throat pigment without disturbing the upper mapping or bind',()=>{
  const position=new T.Float32BufferAttribute([.059,1.48,0,-.059,1.48,0,.06,1.54,0],3)
  const uv=new T.Float32BufferAttribute([.71,.984,.29,.984,.81,.866],2)
  const original=[...position.array]
  collarUV({position,uv})
  assert.deepEqual([...position.array],original)
  assert.ok(uv.getX(0)<.64&&uv.getX(1)>.30)
  assert.ok(Math.abs(uv.getX(2)-.81)<1e-6)
})

test('the far mesh inherits motion by bind point and leaves the scalp fixed',()=>{
  const mesh=(name,points)=>{
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(points,3))
    const o=new T.SkinnedMesh(g)
    o.name=name
    return o
  }
  const a=mesh('Near_Head',[1,2,3,4,5,6]),b=mesh('Far_Head',[4,5,6,7,8,9])
  a.geometry.morphAttributes.position=[new T.Float32BufferAttribute([0,0,0,1,3,2],3)]
  a.morphTargetDictionary={eyeBlinkLeft:0}
  farMotion([a,b])
  assert.equal(b.morphTargetDictionary.eyeBlinkLeft,0)
  assert.deepEqual([...b.geometry.morphAttributes.position[0].array],[1,3,2,0,0,0])
  assert.equal(b.geometry.morphTargetsRelative,true)
})

test('tooth light tracks separation including asymmetric speech and closure',()=>{
  const g=new T.BufferGeometry(),p=[],aa=[],skew=[]
  for(const x of [-13,0,13]){
    for(const s of [1,-1]){
      p.push(x/1000,1.539,.1395)
      aa.push(0,s>0?.003:-.01,0)
      skew.push(0,s>0?x*.0005:0,0)
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.morphAttributes.position=[aa,skew].map(a=>new T.Float32BufferAttribute(a,3))
  const weights=[0,0],out=new T.Vector3()
  const read=oralAperture({geometry:g,morphTargetDictionary:{viseme_aa:0},morphTargetInfluences:weights},'nia')
  read(out);assert.equal(out.length(),0)
  weights[0]=.5;read(out)
  assert.ok(out.distanceTo(new T.Vector3(6.5,6.5,6.5))<1e-5)
  weights[0]=0;weights[1]=1;read(out)
  assert.equal(out.x,0);assert.ok(out.z>6)
})

test('host profiles keep only fitted fields and validated cosmetics',()=>{
  const a=look({face:{jaw:-2,eyes:.7,other:77},makeup:{lids:'red',lips:'#ab3456'},roots:'#685535'})
  assert.deepEqual(a.face,{jaw:-1,eyes:.7})
  assert.deepEqual(a.makeup,{lips:'#ab3456'})
  assert.equal(a.roots,'#685535')
  assert.deepEqual(proportions(a.face,{}).slice(0,5),[-1,0,0,0,.7])
  const balanced=proportions(Array(12).fill(.5),{})
  assert.ok(balanced.slice(0,8).every(x=>x===0))
  assert.deepEqual(proportions(null,{}),Array(12).fill(0))
})

test('frame fitting seats wide temples once and ignores custom narrow glasses',()=>{
  const mesh=new T.Mesh(new T.BufferGeometry())
  const p=new T.Float32BufferAttribute([.089,1.6,.038,-.069,1.6,.153],3)
  mesh.geometry.setAttribute('position',p)
  mesh.name='Wear_glasses'
  fitFrames(mesh,'nia')
  const fitted=[...p.array]
  assert.ok(Math.abs(p.getX(0)-.068886)<1e-6)
  assert.ok(Math.abs(p.getX(1)+.063342)<1e-6)
  fitFrames(mesh,'nia')
  assert.deepEqual([...p.array],fitted)
  mesh.geometry=mesh.geometry.clone()
  fitFrames(mesh,'leo')
  assert.deepEqual([...mesh.geometry.attributes.position.array],fitted)
})

test('skin swatches specify the full palette for both resident rigs',()=>{
  const swatch=JSON.parse(readFileSync(new URL('../web/models/tone.json',import.meta.url)))
  for(const name of ['nia','leo']){
    const regions=swatch.regions[name]
    assert.equal(regions.face,swatch[name])
    for(const key of ['face','neck','forearm','hand'])assert.match(regions[key],/^#[0-9a-f]{6}$/)
  }
})

test('tapered beard roots track a moving skin triangle and retain constant length',()=>{
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([.03,1.52,.1,.05,1.52,.1,.04,1.5,.1],3))
  g.setAttribute('normal',new T.Float32BufferAttribute([0,0,1,0,0,1,0,0,1],3))
  g.setAttribute('skinIndex',new T.Uint8BufferAttribute(new Uint8Array(12),4))
  g.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0],4))
  g.setIndex([0,1,2])
  g.morphAttributes.position=[new T.Float32BufferAttribute([0,.01,0,0,.01,0,0,.01,0],3)]
  const face=new T.SkinnedMesh(g)
  face.bind(new T.Skeleton([new T.Bone()]),new T.Matrix4())
  const beard=whiskers(face),mesh=beard.mesh
  const {position,tip}=mesh.geometry.attributes
  const y=position.getY(0),version=position.version
  assert.ok(position.count>20&&position.count<=maxWhiskers)
  face.morphTargetInfluences[0]=.75
  beard.update()
  assert.ok(Math.abs(position.getY(0)-y-.0075)<1e-6)
  beard.update()
  assert.equal(position.version,version+1)
  for(let i=0;i<tip.count;i++){
    const length=Math.hypot(tip.getX(i),tip.getY(i),tip.getZ(i))
    assert.ok(length>=.003&&length<=.005)
  }
  beard.setDensity(-1)
  assert.ok(mesh.geometry.instanceCount<tip.count/2)
  beard.setDensity(1)
  assert.equal(mesh.geometry.instanceCount,tip.count)
  face.morphTargetInfluences[0]=0
  beard.update()
  assert.equal(position.getY(0),y)
})

test('neutral shoulder and leg maps follow the arms without compounding their tint',()=>{
  for(const name of ['Shoulders','Legs']){
    const m=new T.MeshPhysicalMaterial({map:new T.Texture()})
    m.name=name
    for(const tone of ['#d39d80','#dea18c','#dea18c']){
      const arm=skinMaterial({maps:{map:m.map},role:'arms',tone})
      tintExposedSkin(m,tone,'high')
      assert.ok(m.color.equals(arm.color))
      assert.equal(m.userData.folds.length,12)
      arm.dispose()
    }
    m.dispose()
  }
})

test('skin and eye patches preserve Three skinning and use the physical light pass',()=>{
  const a=skinMaterial({maps:{name:'Head'}}),b=skinMaterial()
  assert.notEqual(a.userData.folds,b.userData.folds)
  assert.equal(a.userData.folds.length,12)
  for(const m of [a,eyeMaterial(null)]){
    const s={...T.ShaderLib.physical,uniforms:{}}
    m.onBeforeCompile(s)
    assert.ok(s.vertexShader.includes('#include <skinning_vertex>'))
    assert.ok(s.fragmentShader.includes('#include <lights_fragment_begin>'))
    assert.ok(s.fragmentShader.includes(m===a?'vec3 softN':'vec2 refracted'))
    if(m===a)assert.ok(s.fragmentShader.includes('dxLight*projected.x'))
    assert.ok(s.fragmentShader.includes('#include <opaque_fragment>'))
    m.dispose()
  }
  b.dispose()
})

test('names vary twelve controls independently of casting order and preserve the originals',async()=>{
  const {faceSliders}=await import('../web/head.js')
  assert.deepEqual(faceSliders('Leo'),{})
  assert.deepEqual(faceSliders('nia'),{})
  const values=Array.from({length:20},(_,i)=>faceSliders('Guest '+i))
  assert.equal(new Set(values.map(v=>JSON.stringify(v))).size,20)
  for(const face of values){
    assert.equal(Object.keys(face).length,12)
    assert.ok(Object.values(face).every(x=>Math.abs(x)<=1))
  }
  assert.deepEqual(values[2],faceSliders('Guest 2'))
})

test('different corneal shading keeps separate programs and the same pupil control',()=>{
  const eyes=[false,true].map(nia=>eyeMaterial(null,nia))
  assert.notEqual(eyes[0].customProgramCacheKey(),eyes[1].customProgramCacheKey())
  for(const [i,material] of eyes.entries()){
    material.name='Eye'
    createComplexion({who:i?'nia':'leo',meshes:[{material}]})
    const shader={...T.ShaderLib.physical,uniforms:{}}
    material.onBeforeCompile(shader)
    assert.ok(shader.fragmentShader.includes('pupilUv(refracted)'))
    assert.equal(shader.fragmentShader.includes('float oblique='),Boolean(i))
    material.dispose()
  }
})

test('excitation and light alter the pupil, explicit size wins and the iris edge stays fixed',()=>{
  const material=eyeMaterial(null)
  material.name='Eye'
  const body={who:'nia',meshes:[{material}]}
  const skin=createComplexion(body),shader={...T.ShaderLib.physical,uniforms:{}}
  material.onBeforeCompile(shader)
  assert.ok(shader.fragmentShader.includes('pupilUv(refracted)'))
  const pupil=(hour,face={})=>{
    for(let i=0;i<10;i++)skin.update({face},{alive:true,dt:1,s:{sky:{hour}}})
    return shader.uniforms.eyeFilm.value[0]
  }
  const day=pupil(12)
  assert.ok(pupil(23)>day)
  assert.ok(pupil(12,{pulse:1})>day)
  assert.ok(Math.abs(pupil(12,{pulse:1,pupil:.12})-.12)<.001)
  assert.equal(shader.uniforms.irisScale.value,1)
  material.dispose()
})
