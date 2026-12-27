import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from '../../../../web/vendor/three.module.min.js'
import {compactBody} from '../../../../web/body-atlas.js'
import {bindFibres} from '../../../../web/fibres.js'
import {wearCoverage} from '../../../../web/wearCoverage.js'

const rig={bones:[{name:'upperarm_l'}]}
function arm(){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([.24,1.1,0],3))
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,0,0,0],4))
  g.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0],4))
  g.setAttribute('_musclea',new T.Float32BufferAttribute([.01,0,0,0],4))
  g.morphTargetsRelative=true
  g.morphAttributes.position=[new T.Float32BufferAttribute([.001,0,0],3)]
  return g
}
function compile(m,lib){
  const s={...lib,uniforms:{}}
  m.onBeforeCompile(s)
  assert.equal(s.vertexShader.match(/attribute vec2 wearZone;/g)?.length,1)
  assert.equal(s.fragmentShader.match(/if\(wearOpening<0\.\) discard;/g)?.length,1)
  return s
}
function passes(o,tension){
  const s=compile(o.material,T.ShaderLib.standard)
  for(const m of [o.customDepthMaterial,o.customDistanceMaterial]){
    const d=compile(m,m.isMeshDepthMaterial?T.ShaderLib.depth:T.ShaderLib.distanceRGBA)
    assert.match(d.vertexShader,/transformed\+=bodyDelta\(false\)/)
    assert.match(d.vertexShader,/transformed\+=_musclea/)
    assert.equal(d.uniforms.tension.value,tension)
    assert.equal(d.uniforms.bodyWeights.value,o.morphTargetInfluences)
    assert.equal(d.uniforms.bodyAtlas,s.uniforms.bodyAtlas)
    assert.equal(d.uniforms.wearLimits,s.uniforms.wearLimits)
    assert.equal(d.uniforms.wearCuff,s.uniforms.wearCuff)
    const contact=d.vertexShader.indexOf('wearOpening=dist+')
    assert.ok(contact>d.vertexShader.indexOf('#include <skinning_vertex>'))
    assert.ok(contact<d.vertexShader.indexOf('#include <project_vertex>'))
  }
  return s.uniforms
}

test('shared arm atlas keeps each sleeve, muscle and pose in both shadow passes',()=>{
  const g=arm()
  function resident(long){
    const o=new T.SkinnedMesh(g,new T.MeshStandardMaterial())
    o.name='Near_Arms'
    const tension=new Float32Array(60)
    bindFibres(o,tension)
    const atlas=compactBody(o),depth=o.customDepthMaterial
    const fit=wearCoverage([{o,role:'arms'}],rig,'leo')
    fit.set(long,[])
    fit.refresh()
    assert.equal(o.customDepthMaterial,depth)
    const uniforms=passes(o,tension)
    return {o,fit,atlas,uniforms}
  }
  const a=resident(false),b=resident(true)
  assert.equal(a.o.geometry,b.o.geometry)
  assert.equal(a.uniforms.bodyAtlas.value,b.uniforms.bodyAtlas.value)
  assert.notEqual(a.uniforms.bodyWeights.value,b.uniforms.bodyWeights.value)
  assert.equal(a.uniforms.wearLimits.value.x,1.1898)
  assert.equal(b.uniforms.wearLimits.value.x,.866)
  a.fit.set(true,[])
  b.fit.set(false,[])
  assert.equal(a.uniforms.wearLimits.value.x,.866)
  assert.equal(b.uniforms.wearLimits.value.x,1.1898)
  for(const {o,fit,atlas} of [a,b]){
    let depths=0,points=0
    o.customDepthMaterial.addEventListener('dispose',()=>depths++)
    o.customDistanceMaterial.addEventListener('dispose',()=>points++)
    fit.dispose()
    assert.equal(points,1)
    assert.equal(depths,0)
    atlas.dispose()
    assert.equal(depths,1)
    o.material.dispose()
  }
  g.dispose()
})

test('late compaction and new skin compilers retain a single opening per pass',()=>{
  const g=arm(),base=new T.MeshStandardMaterial(),o=new T.SkinnedMesh(g,base)
  o.name='Near_Arms'
  const tension=new Float32Array(60)
  bindFibres(o,tension)
  const fit=wearCoverage([{o,role:'arms'}],rig,'nia')
  fit.set(true,[])
  fit.refresh()
  const atlas=compactBody(o)
  assert.ok(atlas)
  fit.refresh()
  const a=passes(o,tension)
  assert.equal(a.wearLimits.value.x,.807)
  o.material=new T.MeshStandardMaterial()
  const next=new Float32Array(60)
  bindFibres(o,next)
  atlas.refresh()
  fit.refresh()
  fit.refresh()
  assert.equal(passes(o,next).wearLimits,a.wearLimits)
  fit.dispose()
  atlas.dispose()
  o.material.dispose();base.dispose();g.dispose()
})
