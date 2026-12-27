import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import {createBlocks,blockGeometry} from '../web/blocks.js'
import {machinePieces} from '../web/machineparts.js'
import {palette} from '../web/grid.js'
import {machineView} from '../web/workview.js'
import {parts,partSpec} from '../web/circuits.js'
import {vehicleKit,vehicleMounts} from '../web/vehiclekit.js'
import {kit,checkThing} from '../web/things.js'
import {gadgets} from '../web/kits.js'
import {printGeometry} from '../web/printslice.js'
import {droneBody} from '../web/printerview.js'

const keep=x=>x
function finite(g){
  const {position,normal}=g.attributes
  assert.ok(position.count&&position.count===normal.count)
  for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite))
  if(g.index)assert.ok(g.index.array.every(i=>i<position.count))
}

test('The 22 standard parts keep their electrical anchors and fit the print pipeline',()=>{
  const list=Object.keys(parts).filter(k=>k!=='custom').map((kind,i)=>({id:kind,kind,at:[i*.4,0,0]}))
  const t={v:2,parts:list,links:[{a:'battery.plus',b:'lever.plus'}]}
  const m=machineView(new T.Group(),t)
  assert.deepEqual(m.errors,[]);assert.equal(m.records.size,list.length)
  for(const p of list){
    const record=m.records.get(p.id),spec=partSpec(p)
    assert.deepEqual(record.node.scale.toArray(),spec.size)
    finite(record.mesh.geometry)
    for(const [k,v] of Object.entries(spec.ports)){
      const point=m.ports.get(p.id+'.'+k).point
      assert.ok(point.distanceTo(new T.Vector3(...p.at).add(new T.Vector3(...v.at)))<1e-6)
    }
  }
  const wire=m.root.children.find(o=>o.isMesh)
  finite(wire.geometry)
  const positions=wire.geometry.attributes.position
  for(const [start,id] of [[0,'battery.plus'],[positions.count-7,'lever.plus']]){
    const center=new T.Vector3()
    for(let i=0;i<7;i++)center.add(new T.Vector3().fromBufferAttribute(positions,start+i))
    assert.ok(center.divideScalar(7).distanceTo(m.ports.get(id).point)<1e-6)
  }
  const rev=positions.version
  m.update({});assert.equal(positions.version,rev)
  m.update({done:0});assert.equal(wire.geometry.drawRange.count,0)
  m.update({signals:{lamp:{lit:.75}},controls:{button:1,lever:1,joystick:{x:.5,y:-.3}}})
  assert.equal(m.records.get('button').node.children[1].position.y,-.13)
  assert.equal(m.records.get('lever').node.children[1].rotation.z,-.6)
  const lens=m.records.get('lamp').node.children[1].children[0]
  assert.ok(lens.material.emissiveIntensity>0)
  m.update({});assert.equal(lens.material.emissiveIntensity,0)
  m.dispose()
  const g=printGeometry({thing:t,span:.38})
  finite(g);g.computeBoundingBox();assert.ok(Math.abs(g.boundingBox.min.y)<1e-6)
})

test('Frozen snapshots cannot spin a fan, run a belt, or advance an attached motor load',()=>{
  const group=new T.Group(),v=createBlocks(group,{keep,texture:()=>new T.Texture()})
  const s={time:1,news:{n:1,all:true},blocks:{'0,0,0':['fan',0,1,0],'1,0,0':['belt',2,1,0],'2,0,0':['motor',0,1,0],'2,0,-1':['oak',0,0,0,1]},
    spin:{'2,0,0':{angle:.374,speed:5,cells:['2,0,-1'],dir:0}}}
  for(let i=0;i<10&&v.size<4;i++)v.animate(s,.016,i)
  const snapshot=()=>group.children.filter(m=>m.count).map(m=>Array.from(m.instanceMatrix.array.subarray(0,16)))
  const rest=snapshot()
  v.animate(s,.1,1000);assert.deepEqual(snapshot(),rest)
  s.time+=.024;v.animate(s,.01,1000)
  const moved=snapshot()
  assert.equal(moved.filter((r,i)=>r.some((n,j)=>n!==rest[i][j])).length,2)
  s.spin['2,0,0'].angle+=.1;v.animate(s,.01,1000)
  assert.equal(snapshot().filter((r,i)=>r.some((n,j)=>n!==moved[i][j])).length,2)
  v.dispose()
})

test('Vehicle struts, rotating fittings, drone and roof tiles have finite real geometry',()=>{
  const pick=vehicleKit(keep)
  for(const design of Object.values(gadgets)){
    const t=checkThing(design),root=new T.Group()
    vehicleMounts(root,t)
    root.traverse(o=>{if(o.isMesh)finite(o.geometry)})
    for(const p of t.parts)for(const {geometry} of pick(p,t)||[])finite(geometry)
  }
  const body=new T.Group();assert.equal(droneBody(body,keep).length,4)
  body.traverse(o=>{if(o.isMesh)finite(o.geometry)})
  for(const name of ['roof slope','ridge','arch','gate','gutter','chain','awning','railing','curtain','beam','pipe','window']){
    const g=blockGeometry(name);finite(g)
    assert.ok(g.attributes.position.array.every(v=>Math.abs(v)<=.50001))
  }
})

test('Fixed machinery stays in the cell in both signal states',()=>{
  for(const name of palette)for(const on of [false,true]){
    // A swinging leaf and a raised lid project out of their closed envelope.
    if(on&&(name==='door'||name==='chest'))continue
    for(const g of machinePieces(name,on).filter(Boolean)){
      assert.ok(g.attributes.position.array.every(v=>Math.abs(v)<=.50001),name)
    }
  }
})

test('All saved kit shapes still resolve to indexed GLB pieces with a paint region',()=>{
  const bytes=readFileSync(new URL('../web/models/parts.glb',import.meta.url))
  const end=20+bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,end))
  assert.equal(bytes.readUInt32LE(8),bytes.length);assert.equal(doc.buffers[0].byteLength,bytes.length-end-8)
  for(const name of kit){
    const node=doc.nodes.find(n=>n.name===(name==='mask'?'skull_free_mask':name))
    const mesh=doc.meshes[node.mesh]
    assert.ok(mesh.primitives.some(p=>doc.materials[p.material].name==='paint'))
    for(const p of mesh.primitives){
      const attrs=doc.accessors[p.attributes.POSITION],ia=doc.accessors[p.indices],view=doc.bufferViews[ia.bufferView]
      assert.equal(attrs.count,doc.accessors[p.attributes.NORMAL].count)
      const pv=doc.bufferViews[attrs.bufferView]
      const points=new Float32Array(bytes.buffer,bytes.byteOffset+end+8+(pv.byteOffset||0)+(attrs.byteOffset||0),attrs.count*3)
      assert.ok(points.every(x=>Math.abs(x)<=.50001),name)
      const I=ia.componentType===5123?Uint16Array:Uint32Array
      const ix=new I(bytes.buffer,bytes.byteOffset+end+8+(view.byteOffset||0)+(ia.byteOffset||0),ia.count)
      assert.ok(ix.every(i=>i<attrs.count))
    }
  }
})
