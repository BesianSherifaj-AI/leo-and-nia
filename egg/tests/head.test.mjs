import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {skinMaterial,eyeMaterial} from '../web/skin.js'
import * as T from '../web/vendor/three.module.min.js'

// UV seams duplicate vertices. Weld by position and count each side of
// every edge below the head junction, including the cap inside the shirt.
function closedCollar(g,bin,p){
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
      if(Math.min(a[1],b[1])>1460000)continue
      const key=[String(a),String(b)].sort().join('|')
      edges.set(key,(edges.get(key)||0)+1)
    }
  }
  assert.ok(edges.size>500)
  for(const [edge,count] of edges)assert.equal(count,2,edge)
}

for(const name of ['nia','leo'])test(name+' head rig, budgets and maps',()=>{
  const raw=readFileSync(new URL('../web/models/head-'+name+'.glb',import.meta.url))
  assert.equal(raw.readUInt32LE(8),raw.length)
  assert.ok(raw.length<=14e6)
  const len=raw.readUInt32LE(12),g=JSON.parse(raw.subarray(20,20+len)),bin=raw.subarray(28+len)
  let bytes=name==='leo'?512*512*4*4/3:0,near=0,far=0
  const names=new Set()
  for(const m of g.meshes){
    const p=m.primitives[0],n=g.accessors[p.attributes.POSITION].count
    const count=g.accessors[p.indices].count
    const targets=[...(p.targets||[]),...Object.values(m.extras?.eggDeformations||{})]
    if(m.name.startsWith('Near_'))near+=count/3
    else {far+=count/3;assert.equal(targets.length,0)}
    if(m.name==='Near_Neck'){
      far+=count/3
      closedCollar(g,bin,p)
      assert.ok(g.accessors[p.attributes.POSITION].min[1]<(name==='nia'?1.33:1.341))
      for(const k of ['outfit_sporty','outfit_evening','body_neck_l','body_neck_r'])
        assert.ok(m.extras.eggDeformations[k])
    }
    if(m.name==='Near_Head'){
      assert.equal(m.extras.targetNames.length,67)
      for(const k of m.extras.targetNames)names.add(k)
      assert.ok(n<=8192)
    }
    for(const t of targets)assert.equal(g.accessors[t.POSITION].count,n)
    // r180 uploads a 4-float texel for position and another for a morph normal.
    const stride=targets.some(t=>t.NORMAL!=null)?2:1
    const width=Math.min(16384,n*stride)
    bytes+=width*Math.ceil(n*stride/width)*targets.length*16+n*52+count*2
  }
  assert.ok(near>=25000&&near<=40000)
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
  assert.ok(faceSize===2048||faceSize===4096)
  bytes+=256*64
  console.log(name,near,far,raw.length,'file bytes, estimated',Math.ceil(bytes),'high GPU bytes')
  assert.ok(bytes<70e6)
})

test('skin swatches specify the full palette for both resident rigs',()=>{
  const swatch=JSON.parse(readFileSync(new URL('../web/models/tone.json',import.meta.url)))
  for(const name of ['nia','leo']){
    const regions=swatch.regions[name]
    assert.equal(regions.face,swatch[name])
    for(const key of ['face','neck','forearm','hand'])assert.match(regions[key],/^#[0-9a-f]{6}$/)
  }
})

test('skin and eye patches preserve Three skinning and use the physical light pass',()=>{
  const a=skinMaterial(),b=skinMaterial()
  assert.notEqual(a.userData.folds,b.userData.folds)
  for(const m of [a,eyeMaterial(null)]){
    const s={...T.ShaderLib.physical,uniforms:{}}
    m.onBeforeCompile(s)
    assert.ok(s.vertexShader.includes('#include <skinning_vertex>'))
    assert.ok(s.fragmentShader.includes('#include <lights_fragment_begin>'))
    assert.ok(s.fragmentShader.includes(m===a?'vec3 softN':'vec2 refracted'))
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
