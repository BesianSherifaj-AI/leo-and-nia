import test from 'node:test'
import assert from 'node:assert/strict'
import {opened} from '../web/curtain.js'
const names=['Leo','Nia'],at=(more={})=>opened({world:true,names,ready:()=>false,first:null,now:5000,start:0,...more})
test('the curtain waits for the world and the people in it',()=>{
  assert.equal(at(),false)
  assert.equal(at({ready:()=>true,world:false}),false)
  assert.equal(at({ready:()=>true,names:undefined}),false)
  assert.equal(at({ready:()=>true}),true)
})
test('people out of view, simple bodies and an empty Egg do not hold it',()=>{
  const one=n=>n==='Leo'
  assert.equal(at({ready:one,first:4000}),false)
  assert.equal(at({ready:one,first:1500}),true)
  assert.equal(at({simple:true}),true)
  assert.equal(at({names:[]}),true)
})
test('it always opens after half a minute',()=>assert.equal(at({world:false,now:30001}),true))
