import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {inflateSync} from 'node:zlib'
import * as T from '../web/vendor/three.module.min.js'
import {createWear} from '../web/wardrobe.js'
import {motionMap} from '../web/wearMotion.js'

test('twenty independently posed residents share the same fabric and weave',async t=>{
  const file=new URL('../web/models/wear/tee.bin',import.meta.url)
  const data=await readFile(file)
  const packed=inflateSync(data)
  const {bones}=JSON.parse(packed.toString('utf8',4,4+packed.readUInt32LE(0)))
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(String(url),file.href)
    return new Response(data)
  })
  function resident(i){
    const joints=bones.map(name=>Object.assign(new T.Bone(),{name}))
    const skeleton=new T.Skeleton(joints)
    skeleton.byName=Object.fromEntries(joints.map(b=>[b.name,b]))
    const {lowerarm_l:left,lowerarm_r:right}=skeleton.byName
    left.matrixWorld.makeTranslation(0,i%2?1:-1,0)
    right.matrixWorld.makeTranslation(0,-1,0)
    return createWear({who:'leo',skeleton,body:{model:new T.Group()}})
  }
  const cast=Array.from({length:20},(_,i)=>resident(i))
  t.after(()=>cast.forEach(wardrobe=>wardrobe.dispose()))
  await Promise.all(cast.map((w,i)=>w.set(['tee'],{tee:i%2?'#334455':'#882233'})))
  const material=cast[0].meshes[0].material
  const rows=new Set()
  for(const [i,w] of cast.entries()){
    w.update(1/60)
    const top=w.meshes[0]
    assert.equal(top.material,material)
    const near=top.geometry,detail=i%2?'mid':'far'
    w.setDetail(detail)
    const alternate=top.geometry
    assert.notEqual(alternate,near)
    w.setDetail('near');assert.equal(top.geometry,near)
    w.setDetail(detail);assert.equal(top.geometry,alternate)
    const row=top.geometry.attributes.seamAO.getX(0)>>8
    assert.ok(row>0&&!rows.has(row))
    rows.add(row)
    const start=row*motionMap.image.width*4
    assert.equal(motionMap.image.data[start+8],i%2)
    assert.equal(motionMap.image.data[start+9],0)
    // The old palm slots now track shoulder and elbow on a shirt.
    // The skirt still needs the original hand anchors and row width.
    assert.equal(motionMap.image.width,13)
    assert.equal(motionMap.image.data[start+12+4*4+1],i%2?1:-1)
    assert.equal(motionMap.image.data[start+12+9*4+1],-1)
  }
  let drops=0
  material.addEventListener('dispose',()=>drops++)
  for(const w of cast.slice(1))w.dispose()
  assert.equal(drops,0)
  cast[0].dispose()
  assert.equal(drops,1)
  assert.ok(motionMap.image.data.every(x=>x===0))
})

