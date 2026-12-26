import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from '../web/vendor/three.module.min.js'
import {createFurniture} from '../web/furniture.js'
import {createFittings} from '../web/joinery.js'
import {surfaces,solids,pots,tops} from '../web/places.js'

const close=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,a+' differs from '+b)
const scene=new T.Group(),parts={},fx=new T.Group(),room=new T.Group()
const contacts=[],keep=v=>v,contact=(o,x,z)=>contacts.push([o,x,z])
const fittings=createFittings({scene,make:{keep,contact}})
// Accepts every drawing call. The desk and the printer paint their displays here.
const ctx=new Proxy({},{get:(_,k)=>k==='measureText'?()=>({width:8}):k==='getImageData'?()=>({data:[]}):()=>({addColorStop(){}}),set:()=>true})
const texture=()=>({image:{getContext:()=>ctx}})
const glow=g=>{const q=new T.Sprite();g.add(q);return q}
// Use the real legacy GLBs locally. The canvas and image decoder do no painting in Node.
const nativeFetch=globalThis.fetch,nativeBitmap=globalThis.createImageBitmap,nativeDocument=globalThis.document
globalThis.document={createElement:()=>({getContext:()=>ctx})}
globalThis.fetch=async url=>new Response(await readFile(new URL('../web'+url,import.meta.url)))
globalThis.createImageBitmap=async()=>({})
const furniture=createFurniture({room,parts,texture,keep,contact,glow,fx})
try{await furniture.done}finally{
  globalThis.fetch=nativeFetch
  if(nativeBitmap)globalThis.createImageBitmap=nativeBitmap
  else delete globalThis.createImageBitmap
}
test.after(()=>{if(nativeDocument)globalThis.document=nativeDocument;else delete globalThis.document})
const nodes=furniture.nodes
const bounds=o=>new T.Box3().setFromObject(o,true)
const state=()=>({time:51,sky:{hour:14.25},people:{},scope:{az:68,alt:27}})

test('measured surfaces and floor contacts',()=>{
  for(const key of ['table','bench']){
    const q=surfaces[key],b=bounds(fittings[key])
    close(b.min.y,0)
    close(b.max.y,q.top)
    close(b.min.x,q.x-q.rx)
    close(b.max.x,q.x+q.rx)
    close(b.min.z,q.z-q.rz)
    close(b.max.z,q.z+q.rz)
  }
  for(const [x,z] of pots)assert.ok(contacts.some(([o,u,v])=>o===fittings.plants&&x===u&&z===v))
  close(bounds(fittings.plants).min.y,0)
  close(bounds(parts.chest).max.y,solids.chest.top)
  close(bounds(parts.telescope).min.y,0)
  const door=bounds(parts.entrance)
  close(door.min.x,-1.14)
  close(door.max.x,1.14)
  close(door.max.y,3.14)
  // The desk and the printer have their own builders. Both must stand on the floor in this room.
  for(const name of ['computer','fabricator']){
    let count=0;parts[name].traverse(o=>{if(o.isMesh)count++})
    assert.ok(count>5,name+' has parts')
    const low=bounds(parts[name]).min.y
    assert.ok(low<.03&&low>-.1,name+' stands on the floor')
  }
})

test('cutting board supports objects, sink is open, pot sits on the hob',()=>{
  parts.kitchen.updateWorldMatrix(true,true)
  const top=(x,z)=>new T.Raycaster(new T.Vector3(x,2,z),new T.Vector3(0,-1,0)).intersectObject(parts.kitchen)[0].point.y
  const b=tops.kitchen
  for(const dx of [-.16,0,.16])for(const dz of [-.2,0,.2])close(top(b.x+dx,b.z+dz),b.top)
  assert.ok(top(solids.kitchen.x-.32,solids.kitchen.z+.06)<.8)
  close(bounds(nodes.kitchen.pot).min.y,solids.kitchen.top+.016)
})

test('clock hands, optical axis, lid hinge and paired door follow the world',()=>{
  const s=state()
  s.people.Leo={x:.1,z:6.2}
  s.boxOpen=52
  furniture.animate(s,3,1)
  close(nodes.clock.minute.rotation.z,-Math.PI/2)
  close(nodes.clock.hour.rotation.z,-14.25*Math.PI/6)
  const v=nodes.telescope.tube.getWorldDirection(new T.Vector3())
  close(Math.atan2(v.x,-v.z)*180/Math.PI,s.scope.az)
  close(Math.asin(v.y)*180/Math.PI,s.scope.alt)
  close(nodes.chest.lid.rotation.x,-1.75)
  assert.ok(bounds(nodes.chest.lid).max.y>.94)
  close(nodes.door.left.rotation.y,-nodes.door.right.rotation.y)
  assert.ok(nodes.door.left.rotation.y<-1.50)
  assert.ok(bounds(nodes.door.left).min.x>=-1.14)
  s.locked=true;s.time=53
  furniture.animate(s,3,4)
  close(nodes.door.left.rotation.y,0)
  close(nodes.chest.lid.rotation.x,0)
  assert.equal(nodes.light.color.getHex(),0xff4a35)
  s.locked=false;s.people.Leo.z=7.3
  furniture.animate(s,3,7)
  assert.ok(nodes.door.left.rotation.y>1.5)
  assert.ok(bounds(nodes.door.right).max.x<=1.14)
})

test('actual ingredients, broth, browning, steam and removal',()=>{
  const s=state(),k=nodes.kitchen
  s.pot={parts:['water','basil','tomato'],state:'raw',at:35}
  const saved=structuredClone(s)
  furniture.animate(s,.1,8)
  assert.deepEqual(s,saved)
  assert.ok(k.bits.visible&&k.broth.visible&&k.flame.visible)
  assert.ok(fx.children.some(q=>q.visible&&q.material.opacity>0))
  const colors=k.bits.instanceColor
  assert.ok(colors.getY(0)>colors.getX(0)&&colors.getX(1)>colors.getY(1))
  const fresh=colors.getX(1),revision=colors.version
  furniture.animate(s,.1,9)
  assert.equal(colors.version,revision)
  s.pot.state='burnt'
  furniture.animate(s,.1,10)
  assert.ok(colors.getX(1)<fresh*.1&&!k.broth.visible)
  s.pot={parts:['water'],state:'raw',at:51}
  furniture.animate(s,.1,11)
  assert.ok(!k.bits.visible&&k.broth.visible)
  s.pot=null
  furniture.animate(s,.1,12)
  assert.ok(!k.bits.visible&&!k.broth.visible&&!k.flame.visible)
  assert.ok(fx.children.every(q=>!q.visible))
})

test('rigid parts are batched, finite and below the geometry budget',()=>{
  let calls=0,triangles=0
  for(const root of [scene,parts.porch,parts.chest,parts.telescope,parts.kitchen])root.traverse(m=>{
    if(!m.isMesh)return
    calls++
    const g=m.geometry
    triangles+=(g.index?.count??g.attributes.position.count)/3*(m.isInstancedMesh?m.instanceMatrix.count:1)
    for(const k of ['position','normal'])assert.ok(g.attributes[k].array.every(Number.isFinite))
  })
  console.log({calls,triangles})
  assert.ok(calls<=58&&triangles<57000)
})
