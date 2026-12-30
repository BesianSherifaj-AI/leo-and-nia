import test from 'node:test'
import assert from 'node:assert/strict'
import {mindDetails,rememberPerception} from '../web/mind-details.js'

test('latest perception keeps its actual time and never replaces a newer one',()=>{
  const m={}
  rememberPerception(m,'saw','a blue cup',1000)
  rememberPerception(m,'heard','Leo said hello',2000)
  rememberPerception(m,'saw','an older view',1500)
  assert.deepEqual(mindDetails(m).perception,{kind:'heard',text:'Leo said hello',at:2000})
})
test('only defined steps and waiting orders are shown, with orders first',()=>{
  assert.deepEqual(mindDetails({}).action,{now:'',next:''})
  assert.deepEqual(mindDetails({doing:{see:'old view'}}).perception,{kind:'noticed',text:'old view',at:null})
  const m={doing:{job:{text:'walk to the desk'},jobs:[{do:'look',to:'desk'}]},orders:[]}
  assert.deepEqual(mindDetails(m).action,{now:'walk to the desk',next:'look desk'})
  m.orders=[{state:'waiting',must:true,text:'Come here'}]
  assert.deepEqual(mindDetails(m).action,{now:'walk to the desk',next:'Come here'})
})
