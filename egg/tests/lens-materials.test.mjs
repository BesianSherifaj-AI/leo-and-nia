import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshStandardMaterial} from '../web/vendor/three.module.min.js'
import {lensesFor} from '../web/model-batch.js'

test('rebuilding a glowing gadget any number of times keeps one material per colour',()=>{
  const kept=new Set(),keep=m=>{kept.add(m);return m}
  const plain=keep(new MeshStandardMaterial({vertexColors:true})),lenses=lensesFor(()=>plain,keep)
  const red=lenses('#ff0000')
  for(let i=0;i<50;i++)assert.equal(lenses('#ff0000'),red)
  const blue=lenses('#0000ff')
  assert.equal(kept.size,3)
  assert.equal(red.emissive.getHexString(),'ff0000')
  assert.equal(blue.emissive.getHexString(),'0000ff')
  assert.equal(red.emissiveIntensity,.9)
  assert.equal(red.vertexColors,true)
  assert.notEqual(plain,red)
  assert.equal(plain.emissive.getHexString(),'000000')
})
