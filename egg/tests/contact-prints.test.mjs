import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Object3D,Scene} from '../web/vendor/three.module.min.js'
import {printShown} from '../web/contact-prints.js'

test('a print keeps its place while hidden and gives it back once its object is gone',()=>{
  const scene=new Scene(),avatar=new Group(),print=new Object3D(),prints=new Set([print])
  scene.add(avatar);avatar.add(print)
  assert.equal(printShown(prints,print,scene),true)
  avatar.visible=false
  assert.equal(printShown(prints,print,scene),false)
  assert.ok(prints.has(print),'hidden is not gone')
  avatar.removeFromParent()
  assert.equal(printShown(prints,print,scene),false)
  assert.equal(prints.size,0,'dropped while hidden')
})

test('a visible print that is taken out of the scene gives its place back',()=>{
  const scene=new Scene(),print=new Object3D(),prints=new Set([print])
  assert.equal(printShown(prints,print,scene),false)
  assert.equal(prints.size,0)
})
