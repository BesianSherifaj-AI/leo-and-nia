import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {exportImported} from '../web/deskexport.js'
import {importModel} from '../web/modellerIO.js'
import {createLinuxDesktop} from '../web/linuxdesktop.js'
import * as T from '../web/vendor/three.module.min.js'

function sample(){
  return {name:'Blue block',id:'t432',size:'table',parts:[{name:'Block',at:[5,5,5],
    size:[5,2,3],tilt:[0,0,0],shape:'box',color:'#123abc'}]}
}

function read(data){
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
  const h=new Uint32Array(bytes.buffer,0,5)
  assert.deepEqual([...h.slice(0,3)],[0x46546c67,2,bytes.length])
  const doc=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+h[3])))
  return {doc,bytes,offset:28+h[3]}
}

test('a local Egg gadget exports in metres with real dimensions, material and editable geometry',async()=>{
  const t=sample(),source=JSON.stringify(t)
  const {data,path}=await exportImported({things:[t]},'Leo',{name:'t432',path:'world/blue.glb'})
  const {doc,bytes}=read(data)
  assert.equal(path,'/drive/world/blue.glb')
  assert.equal(doc.materials.length,1)
  assert.ok(doc.materials[0].pbrMetallicRoughness.baseColorFactor[2]>.4)
  const [part]=importModel(bytes.buffer)
  assert.equal(part.name,'Block')
  const extent=doc.accessors[0].max.map((x,i)=>x-doc.accessors[0].min[i])
  assert.deepEqual(extent.map(v=>Math.round(v*1000)),[310,124,186])
  assert.equal(JSON.stringify(t),source)
  for(const path of ['/drive/world/../bad.glb','/drive/private/test.glb','world/blue.png'])
    await assert.rejects(exportImported({things:[t]},'Leo',{name:t.name,path}),/drive\/world/)
})

test('export keeps local placement, edit scale and separate instances, independent of the room pose',async()=>{
  const root=new T.Group(),thing=sample()
  const blocks=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),2)
  root.position.set(11,20,-3)
  root.rotation.y=.6
  root.scale.setScalar(2)
  root.add(blocks)
  blocks.setMatrixAt(0,new T.Matrix4().makeTranslation(-2,0,0))
  blocks.setMatrixAt(1,new T.Matrix4().makeTranslation(2,0,0))
  blocks.setColorAt(1,new T.Color('#0000ff'))
  const {data}=await exportImported({things:[thing]},'Nia',{name:thing.id},{modelRoot:()=>root})
  const {doc}=read(data)
  assert.equal(doc.meshes.length,2)
  assert.deepEqual(doc.meshes.map(m=>doc.accessors[m.primitives[0].attributes.POSITION].min[0]),[-5,3])
  assert.deepEqual(doc.materials[1].pbrMetallicRoughness.baseColorFactor,[0,0,1,1])
  blocks.count=513
  await assert.rejects(exportImported({things:[thing]},'Nia',{name:thing.id},{modelRoot:()=>root}),/512 parts/)
  blocks.geometry.dispose();blocks.material.dispose();blocks.dispose()
})

test('resident bring pins existing assets and re-exports a colored mesh to the occupied machine',async t=>{
  const s=createWorld(),calls=[]
  const pc='nia',p=s.people.Leo
  p.seated='computer';p.seatAnchor={pc,desk:true}
  const existing='b'.repeat(64)
  s.madeAssets[existing]={hash:existing,name:'Existing'}
  const asset={hash:'a'.repeat(64),name:'Triangle',format:'mesh',kind:'mesh',triangles:1,bytes:64,
    surface:.5,volume:null,bounds:[1,1,0],sourceSize:.4}
  const mesh=new ArrayBuffer(64),v=new DataView(mesh)
  v.setUint32(0,0x45474d31);v.setUint32(4,1,true)
  for(const [i,x,y] of [[0,-.5,-.5],[1,.5,-.5],[2,-.5,.5]]){
    const at=16+i*16
    v.setFloat32(at,x,true);v.setFloat32(at+4,y,true);v.setUint8(at+12+i,255)
  }
  t.mock.method(globalThis,'fetch',async(url,{headers})=>{
    assert.equal(url,'/made/'+asset.hash)
    assert.equal(headers.fixture,true)
    return new Response(mesh)
  })
  const desktop=createLinuxDesktop(s,{api:async(route,payload)=>{
    assert.equal(route,'resident-pc')
    calls.push(payload)
    return payload.op==='bring'?{ok:true,asset}:{ok:true}
  },headers:{fixture:true}})
  t.after(()=>desktop.close())
  const result=await desktop.run('Leo',[{op:'bring',path:'/drive/world/triangle.obj',size:.3},
    {op:'export',name:'Triangle',path:'world/export.glb'}])
  assert.equal(result.ok,true,(await desktop.context('Leo')).linux.text)
  assert.deepEqual(calls[0].used,[existing])
  const sent=calls[1]
  assert.equal(sent.pc,'nia')
  assert.equal(sent.path,'/drive/world/export.glb')
  const {bytes,doc,offset}=read(sent.data)
  const primitive=doc.meshes[0].primitives[0]
  const a=doc.accessors[primitive.attributes.COLOR_0]
  const color=new Float32Array(bytes.buffer,offset+doc.bufferViews[a.bufferView].byteOffset,9)
  assert.deepEqual([...color],[1,0,0,0,1,0,0,0,1])
  assert.ok(Math.abs(doc.accessors[0].max[0]-.15)<1e-6)
  assert.ok(!JSON.stringify(s).includes(sent.data))
})
