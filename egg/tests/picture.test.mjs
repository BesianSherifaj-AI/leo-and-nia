import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import {direction,daylight,snapShadow,litRender,soft} from '../web/light.js'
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
test('the small shadow map gets a blended edge for four reads at whole steps',()=>{
  const small=soft.slice(soft.indexOf('<=800.'),soft.indexOf('float gap'))
  assert.equal(small.match(/textureLod\(/g).length,4)
  assert.match(small,/q=\(floor\(at\)\+\.5\)\*texel/)
  assert.match(small,/mix\(mix\(lit\.x,lit\.y,f\.x\),mix\(lit\.z,lit\.w,f\.x\),f\.y\)/)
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

import {inFrame,createVisibility,behindWall} from '../web/visibility.js'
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
test('only views fully covered by the solid rear wall suppress distant batches',()=>{
  const c=new T.PerspectiveCamera(40,16/9,.1,200)
  c.position.set(0,1.57,1.83)
  c.lookAt(0,1.37,.15);c.updateMatrixWorld()
  assert.ok(behindWall(c))
  c.lookAt(1.2,1.37,.15);c.updateMatrixWorld()
  assert.ok(!behindWall(c))
  c.lookAt(0,4,0);c.updateMatrixWorld()
  assert.ok(!behindWall(c))
  c.lookAt(0,1.4,6);c.updateMatrixWorld()
  assert.ok(!behindWall(c))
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
    assert.deepEqual(m.instanceMatrix.updateRanges,[{start:0,count:48}])
    assert.deepEqual(m.instanceColor.updateRanges,[{start:0,count:9}])
    throw Error('stopped')
  }),/stopped/)
  assert.equal(m.count,12)
  assert.equal(m.instanceMatrix.array,original)
  assert.equal(m.instanceColor.array,colours)
  assert.equal(m.instanceMatrix.updateRanges.length,0)
  assert.equal(m.instanceColor.updateRanges.length,0)
  camera.position.x=100;camera.updateMatrixWorld()
  cull.draw(camera,new T.Vector3(0,1,0),()=>assert.equal(m.visible,false))
  assert.equal(m.visible,true)
})

import {compactShader,variant,castAs} from '../web/picture-prepare.js'
import {packLayer,activeShapes} from '../web/picture-shapes.js'
import {simple} from '../web/picture-paint.js'

test('a missing nested feature preserves its fallback and explicit authored flags',()=>{
  const src='#define STANDARD\n#define USE_MAP\n'+' '.repeat(25000)+
    '\n#ifdef USE_ICE\n#if FOO\nfloat missing;\n#endif // nested\n#else\nfloat fallback;\n#endif\n#ifdef USE_MAP\nfloat mapped;\n#endif\n'
  const out=compactShader(src)
  assert.doesNotMatch(out,/missing/)
  assert.match(out,/fallback/)
  assert.match(out,/mapped/)
  assert.equal(compactShader('vanilla'), 'vanilla')
})
test('near and far faces sharing a material prepare distinct inputs',()=>{
  const m=new T.MeshPhysicalMaterial(),g=new T.BufferGeometry()
  m.name='Neck'
  const attr=new T.Float32BufferAttribute([.1,.2,.3],3)
  g.morphAttributes.position=[attr]
  const a=new T.SkinnedMesh(g,m),b=new T.SkinnedMesh(new T.BufferGeometry(),m)
  a.morphTargetInfluences[0]=.61
  assert.notEqual(variant(a,m),variant(b,m))
  assert.equal(g.morphAttributes.position[0],attr)
  assert.equal(a.morphTargetInfluences.length,1)
  assert.equal(a.morphTargetInfluences.reduce((x,y)=>x+y,0),.61)
})
test('a prepared shadow has the side and cutout Three gives it while drawing',()=>{
  const map=new T.Texture(),cloth=new T.MeshPhysicalMaterial({map,alphaTest:.4}),d=new T.MeshDepthMaterial()
  assert.equal(castAs(d,cloth).side,T.BackSide)
  assert.equal(d.map,map);assert.equal(d.alphaTest,.4)
  cloth.side=T.DoubleSide;assert.equal(castAs(d,cloth).side,T.DoubleSide)
  cloth.shadowSide=T.FrontSide;assert.equal(castAs(d,cloth).side,T.FrontSide)
  const own=new T.RawShaderMaterial({side:T.BackSide})
  assert.equal(castAs(own,cloth),own);assert.equal(own.side,T.BackSide,'our own shadow shader keeps its state')
})
test('expression palettes retain negative and very small nonzero shapes',()=>{
  const out=new Float32Array(8)
  assert.equal(activeShapes([0,-.5,0,.25,0],out),2)
  assert.deepEqual([...out.slice(0,4)],[1,-.5,3,.25])
  assert.equal(activeShapes([.000001],out),1)
  assert.ok(out[1]>0)
  assert.equal(activeShapes([],out),0)
})
test('pose packing preserves signed millimetres and interleaved normal offsets',()=>{
  const values=new Uint16Array(16)
  packLayer(values,0,new T.Float32BufferAttribute([.001,-.035,0,.003,.001,.005],3),8,T.DataUtils.toHalfFloat)
  packLayer(values,4,new T.Float32BufferAttribute([0,.5,0,-1,0,0],3),8,T.DataUtils.toHalfFloat)
  assert.ok(Math.abs(T.DataUtils.fromHalfFloat(values[1])+.035)<.00004)
  assert.equal(T.DataUtils.fromHalfFloat(values[12]),-1)
  assert.ok(Math.abs(T.DataUtils.fromHalfFloat(values[8])-.003)<.000004)
  assert.equal(values[7],0)
})
test('ordinary paint never replaces a custom finish, skin or a normal map',()=>{
  const m=new T.MeshStandardMaterial(),o=new T.Mesh(new T.BoxGeometry(),m)
  assert.ok(simple(m,o))
  m.normalMap=new T.Texture()
  assert.ok(!simple(m,o))
  m.normalMap=null;m.onBeforeCompile=()=>{}
  assert.ok(!simple(m,o))
  assert.ok(!simple(new T.MeshPhysicalMaterial(),new T.SkinnedMesh()))
})
