import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import {direction,daylight,snapShadow,litRender} from '../web/light.js'
import {governor,tiers} from '../web/picture.js'

test('sky directions use the astronomical compass and continuous free clock',()=>{
  assert.ok(direction({sun:{alt:0,az:90}}).x>.999)
  assert.ok(direction({sun:{alt:0,az:0}}).z<-.999)
  assert.ok(direction({hour:6}).x>.999&&direction({hour:18}).x<-.999)
  assert.ok(direction({hour:0}).distanceTo(direction({hour:24}))<1e-8)
  for(let i=-100;i<=100;i++){
    const a=daylight(i/100,0,1),b=daylight(i/100,1,1)
    assert.ok(a.exposure>=.7&&b.exposure<1.7&&a.strength>b.strength)
  }
})
test('subtexel motion parallel to the shadow plane stays on the same pixel',()=>{
  const dir=direction({hour:10}),small=new T.Vector3(0,1,0).cross(dir).normalize().multiplyScalar(.0001)
  const a=snapShadow(new T.Vector3(),dir,4,2048),b=snapShadow(small,dir,4,2048)
  assert.ok(a.distanceTo(b)<1e-7)
})
test('the two light shader hooks are scoped even after a failed draw',()=>{
  const before={...T.ShaderChunk}
  assert.throws(()=>litRender(()=>{
    assert.match(T.ShaderChunk.lights_fragment_begin,/daylightShadow/)
    throw Error('draw stopped')
  }),/draw stopped/)
  assert.equal(T.ShaderChunk.shadowmap_pars_fragment,before.shadowmap_pars_fragment)
  assert.equal(T.ShaderChunk.lights_fragment_begin,before.lights_fragment_begin)
})
test('quality has hysteresis and honours the requested ceiling',()=>{
  const g=governor('high')
  for(let i=0;i<20;i++)g.measure(14)
  assert.equal(g.tier,'high')
  for(let i=0;i<4;i++)g.measure(14)
  assert.equal(g.tier,'medium')
  for(let i=0;i<240;i++)g.measure(1)
  assert.equal(g.tier,'high')
  g.set('low')
  for(let i=0;i<240;i++)g.measure(1)
  assert.equal(g.tier,'low')
  assert.equal(tiers.high.samples,4)
})
test('all radiance files are complete RGB9_E5 atlases, each under one MB',()=>{
  for(const name of ['forest','sunset','night']){
    const bytes=readFileSync(new URL('../web/textures/sky/'+name+'.rgb9',import.meta.url))
    assert.equal(bytes.length,384*512*4)
    assert.ok(bytes.readUInt32LE(128*384*4+4)>0)
  }
})

import {inFrame,createVisibility} from '../web/visibility.js'
test('drift accumulates, while zoom and sun changes immediately refresh visibility',()=>{
  const c=new T.PerspectiveCamera(40,1,.1,200),sun=direction({hour:14}),v=createVisibility()
  function changed(){c.updateMatrixWorld();return v.reframe(c,sun)}
  assert.ok(changed())
  c.position.x=.03;assert.ok(!changed())
  c.position.x=.055;assert.ok(changed())
  c.rotation.y=.009;assert.ok(!changed())
  c.rotation.y=.014;assert.ok(changed())
  c.fov++;c.updateProjectionMatrix();assert.ok(changed())
  direction({hour:15},sun);assert.ok(changed())
})
test('offscreen objects casting a visible shadow survive frustum culling',()=>{
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,30)
  camera.updateMatrixWorld()
  const planes=new T.Frustum().setFromProjectionMatrix(camera.projectionMatrix).planes
  const ray=planes.map(p=>-p.normal.x)
  assert.ok(!inFrame(planes,3,0,-5,.2,ray,0))
  assert.ok(inFrame(planes,3,0,-5,.2,ray,4))
  assert.ok(!inFrame(planes,3,2,-5,.2,ray,4))
})
test('compaction restores instance and colour buffers even when the draw fails',()=>{
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,30),outside=new T.Group()
  const m=new T.InstancedMesh(new T.SphereGeometry(.1,24,16),new T.MeshBasicMaterial(),12)
  for(let i=0;i<12;i++){
    m.setMatrixAt(i,new T.Matrix4().makeTranslation(i-6,0,-4))
    m.setColorAt(i,new T.Color(i/12,0,0))
  }
  outside.add(m);m.frustumCulled=false
  const original=m.instanceMatrix.array,colours=m.instanceColor.array,cull=createVisibility()
  cull.set(outside)
  assert.throws(()=>cull.draw(camera,new T.Vector3(0,1,0),()=>{
    assert.equal(m.count,3)
    assert.equal(m.instanceColor.array[3],.5)
    throw Error('stopped')
  }),/stopped/)
  assert.equal(m.count,12)
  assert.equal(m.instanceMatrix.array,original)
  assert.equal(m.instanceColor.array,colours)
})
