import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {parts,partSpec} from '../web/circuits.js'
import {machineView} from '../web/workview.js'
import {printGeometry} from '../web/printslice.js'
import {carData,remoteData} from './rig.js'

const stock=Object.keys(parts).filter(k=>k!=='custom').map(kind=>({id:kind,kind}))
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b)
test('catalogue meshes fit the hardware, share buffers and release them',()=>{
  const parent=new T.Group()
  const m=machineView(parent,{id:'bench',parts:[...stock,{id:'large',kind:'wheel',size:'large'}]})
  assert.deepEqual(m.errors,[])
  const seen=new Set(),released=new Set()
  let bytes=0
  for(const [id,r] of m.records){
    assert.deepEqual(r.node.scale.toArray(),partSpec(r.part).size)
    r.node.traverse(o=>{
      if(!o.isMesh)return
      assert.equal(o.userData.part,id)
      const g=o.geometry
      if(seen.has(g))return
      seen.add(g)
      g.addEventListener('dispose',()=>released.add(g))
      for(const a of [g.index,...Object.values(g.attributes)])bytes+=a.array.byteLength
      const {position,normal}=g.attributes
      assert.ok(g.index.array.every(j=>j<position.count))
      assert.ok(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite))
      assert.equal(position.count,normal.count)
    })
    const bounds=new T.Box3().setFromObject(r.node,true)
    for(const p of [bounds.min,bounds.max])assert.ok(p.divide(r.node.scale).toArray().every(v=>Math.abs(v)<=.511),id)
  }
  assert.equal(m.records.get('wheel').mesh.geometry,m.records.get('large').mesh.geometry)
  console.log('Stock geometry bytes',bytes)
  assert.ok(bytes<8*1024*1024)
  m.dispose()
  assert.equal(parent.children.length,0)
  assert.deepEqual(released,seen)
})

test('controls keep pivots, travel, light response and smoke reset',()=>{
  const m=machineView(new T.Group(),{parts:stock})
  const pivot=id=>m.records.get(id).node.children.find(c=>c.isGroup)
  m.update({controls:{joystick:{x:-.8,y:.2},lever:1,slider:.5,button:1},signals:{lamp:{lit:.6},wheel:{smoke:true}}})
  close(pivot('joystick').position.y,-.123)
  close(pivot('joystick').rotation.x,-.12)
  close(pivot('joystick').rotation.z,.48)
  close(pivot('lever').rotation.z,-.6)
  close(pivot('slider').position.x,.18)
  close(pivot('button').position.y,-.13)
  close(pivot('lamp').children[0].material.emissiveIntensity,1.8)
  const wheel=m.records.get('wheel')
  assert.notEqual(wheel.mesh.material,wheel.normal)
  m.update({})
  assert.equal(wheel.mesh.material,wheel.normal)
  close(pivot('button').position.y,0)
  close(pivot('lamp').children[0].material.emissiveIntensity,0)
  m.dispose()
})

test('vehicle and remote preserve measured poses, connections, saved data and printed span',()=>{
  for(const data of [carData(),remoteData()]){
    const saved=JSON.stringify(data),m=machineView(new T.Group(),data)
    assert.deepEqual(m.errors,[])
    m.update({x:3,y:1,z:2,yaw:.43})
    for(const {a,b} of data.links){
      const p=m.ports.get(a),q=m.ports.get(b)
      if(p.port.type==='shaft')close(p.point.distanceTo(q.point),0)
    }
    const id=data.parts[0].id
    m.update({done:1,pose:{[id]:{x:4,y:5,z:6,qx:0,qy:0,qz:0,qw:1}}})
    assert.deepEqual(m.records.get(id).node.position.toArray(),[4,5,6])
    assert.equal([...m.records.values()].filter(r=>r.node.visible).length,1)
    const g=printGeometry({thing:data,span:.15})
    g.computeBoundingBox()
    close(Math.max(...g.boundingBox.getSize(new T.Vector3()).toArray()),.15)
    assert.ok(g.attributes.color.array.some(c=>c<.25))
    g.dispose()
    m.dispose()
    assert.equal(JSON.stringify(data),saved)
  }
})

test('user solids keep their own geometry, paint and dimensions',()=>{
  const solids={fixture:{root:'base',nodes:[{id:'base',op:'box',size:[.1,.02,.05]}]}}
  const part={id:'insert',kind:'custom',ref:'fixture',size:[.21,.014,.05]}
  const m=machineView(new T.Group(),{kind:'solid',parts:[part]},solids)
  assert.deepEqual(m.errors,[])
  const {node,mesh}=m.records.get(part.id)
  assert.equal(mesh.material.color.getHex(),0x237f99)
  assert.deepEqual(node.scale.toArray(),part.size)
  assert.equal(m.ports.size,0)
  m.dispose()
})

test('simultaneous views share stock geometry but own independent lamp state',()=>{
  const parts=[{kind:'wheel',id:'w'},{kind:'lamp',id:'l'}]
  const a=machineView(new T.Group(),{parts}),b=machineView(new T.Group(),{parts})
  const g=a.records.get('w').mesh.geometry
  assert.equal(g,b.records.get('w').mesh.geometry)
  const p=g.attributes.position
  let outer=0,disposed=0
  for(let i=0;i<p.count;i++)outer=Math.max(outer,Math.hypot(p.getY(i),p.getZ(i)))
  assert.ok(outer>=.498&&outer<=.501,String(outer))
  g.addEventListener('dispose',()=>disposed++)
  a.update({signals:{l:{lit:1}}})
  const lens=m=>m.records.get('l').node.children.find(c=>c.isGroup).children[0].material
  close(lens(a).emissiveIntensity,3)
  close(lens(b).emissiveIntensity,0)
  a.dispose()
  assert.equal(disposed,0)
  b.dispose()
  assert.equal(disposed,1)
})
