import test from 'node:test'
import assert from 'node:assert/strict'
import {B} from '../web/grid.js'
import {pond,makers} from '../web/places.js'
import {flameLight,hearthGeometry} from '../web/hearth.js'
import {quarryGeometry} from '../web/quarry.js'
import {pondBank,shore,waterGeometry} from '../web/pondview.js'
import {guideLines} from '../web/boundaries.js'

test('the guide follows the real block edges, even west of zero',()=>{
  const people={Leo:{x:-18.14,z:2.21,action:{op:'walk'}},Nia:{away:true,action:{op:'blocks'}}}
  assert.deepEqual(guideLines(false,people),[])
  const perimeter=guideLines(true,people)
  assert.equal(perimeter.length/6,2*(2*makers.half/B+1))
  assert.equal(Math.min(...perimeter.filter((_,i)=>i%3===0)),makers.x-makers.half)
  people.Leo.action.op='blocks'
  const local=guideLines(false,people)
  assert.equal(local.length/6,22)
  assert.ok(local.every((v,i)=>i%3===1?v===0:Number.isInteger(v/B)))
  assert.ok(local.every((v,i)=>i%3===1||Math.abs(v-(i%3?2:-18))<=2.5))
  assert.deepEqual(guideLines(true,people),perimeter)
})

test('light motion and intensity are continuous, bounded and display-clock driven',()=>{
  let previous=flameLight(0,1),min=Infinity,max=0
  for(let i=1;i<=720;i++){
    const a=flameLight(i/60,1)
    assert.ok(Math.abs(previous.power-a.power)<.18)
    assert.ok(Math.hypot(a.x-previous.x,a.z-previous.z,a.y-previous.y)<.012)
    assert.ok(a.power>flameLight(i/60,0).power)
    min=Math.min(min,a.power);max=Math.max(max,a.power);previous=a
  }
  assert.ok(min>6&&max<10&&max-min>1)
  assert.deepEqual(previous,flameLight(12,1))
})

test('hearth, bank and quarry fit compact indexed batches with valid attributes',()=>{
  let bytes=0
  for(const build of [hearthGeometry,pondBank,quarryGeometry,waterGeometry]){
    const g=build(),p=g.attributes.position
    assert.ok(g.index.array instanceof Uint16Array)
    assert.ok(g.index.array.every(v=>v<p.count))
    bytes+=g.index.array.byteLength
    for(const a of Object.values(g.attributes)){
      assert.equal(a.count,p.count)
      assert.ok(a.array.every(Number.isFinite))
      bytes+=a.array.byteLength
    }
    g.computeBoundingBox()
    if(build===hearthGeometry){
      assert.ok(g.attributes.detail.array.some(v=>v>2))
      assert.ok(g.boundingBox.min.y<0&&g.boundingBox.max.y<.63)
    }
    if(build===quarryGeometry){
      for(const [x,z] of [[-1.9,1.4],[1.9,1.7]]){
        assert.ok(p.array.some((v,i)=>i%3===0&&Math.hypot(v-x,p.getZ(i/3)-z)<.31&&p.getY(i/3)>.4))
      }
    }
    if(build===pondBank)assert.ok(g.attributes.detail.array.some(v=>v<-.3&&v>=-1))
    if(build===waterGeometry)assert.ok(g.attributes.normal.getY(0)>.99)
    g.dispose()
  }
  assert.ok(bytes<4500000,bytes)
})

test('pond bank is continuous and stays inside its original gravel footprint',()=>{
  let min=Infinity,max=0
  for(let i=0;i<=512;i++){
    const d=shore(i*Math.PI/256)
    min=Math.min(min,d);max=Math.max(max,d)
  }
  assert.ok(max-min>.4)
  assert.ok(min>pond.r-.43&&max<pond.r+.43)
  assert.ok(Math.abs(shore(0)-shore(2*Math.PI))<1e-6)
})
