import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {OrthographicCamera,Vector3,BufferGeometry,Float32BufferAttribute,MeshStandardMaterial} from '../../../../web/vendor/three.module.min.js'
import {wearCoverage} from '../../../../web/wearCoverage.js'
import {previewGarment} from '../../../../web/wardrobe.js'
import {frameGarment,hairPatch} from '../../../../web/wearpanel.js'

test('changing a cut preserves an inherited fit without sending unrelated fields',()=>{
  assert.deepEqual(hairPatch('Guest',{style:'bob'},{style:'fade'}),{style:'fade',body:'woman'})
  assert.deepEqual(hairPatch('Leo',{style:'fade'},{style:'bob'}),{style:'bob'})
  assert.deepEqual(hairPatch('Guest',{style:'short',body:'woman'},{roots:null}),{roots:null})
})

test('real garments fill the catalogue frame without clipping on either fit',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url.protocol,'file:')
    return new Response(await readFile(url))
  })
  for(const fit of ['leo','nia']){
    for(const [id,kind,sleeve] of [['tee','top','short'],['tee','top','long'],['jeans','bottom'],['sneakers','shoes']]){
      const mesh=await previewGarment(id,fit,{sleeve}),camera=new OrthographicCamera(-1,1,1,-1,.01,8)
      camera.position.z=3
      frameGarment(mesh,kind,camera)
      mesh.updateMatrixWorld();camera.updateMatrixWorld()
      const {index,attributes}=mesh.geometry,v=new Vector3()
      let extent=0
      for(let i=0;i<index.count;i++){
        v.fromBufferAttribute(attributes.position,index.getX(i)).applyMatrix4(mesh.matrixWorld).project(camera)
        extent=Math.max(extent,Math.abs(v.x),Math.abs(v.y))
      }
      assert.ok(extent>.85&&extent<.95,fit+' '+id+' projected extent '+extent)
      mesh.geometry.dispose();mesh.material.dispose()
    }
  }
})


test('two sleeves share the frozen geometry and keep independent cut planes',()=>{
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute([.22,1.19,.012],3))
  g.setAttribute('skinIndex',new Float32BufferAttribute([0,0,0,0],4))
  g.setAttribute('skinWeight',new Float32BufferAttribute([1,0,0,0],4))
  const rig={bones:[{name:'upperarm_l'}]}
  function sample(long){
    const o={geometry:g,material:new MeshStandardMaterial()}
    const coverage=wearCoverage([{role:'arms',o}],rig,'leo')
    coverage.refresh()
    coverage.set(long,[{file:{meta:{hides:['shirt'],cut:'pocket'}}}])
    const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <clipping_planes_fragment>'}
    o.material.onBeforeCompile(shader)
    assert.match(shader.fragmentShader,/wearOpening<0/)
    assert.match(shader.vertexShader,/\.020-beyond/)
    assert.equal(g.attributes.wearZone.getX(0),1)
    assert.equal(o.geometry,g)
    coverage.dispose()
    o.material.dispose()
    return shader.uniforms.wearLimits.value
  }
  const a=sample(false),zone=g.getAttribute('wearZone'),b=sample(true)
  assert.equal(a.x,1.1898)
  assert.equal(b.x,.866)
  assert.equal(g.getAttribute('wearZone'),zone)
  g.dispose()
})
