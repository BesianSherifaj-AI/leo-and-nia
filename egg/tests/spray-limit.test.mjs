import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'

test('spray paint stops growing: at the limit the oldest dot goes and the new order is still done',()=>{
  const s=createWorld(),run=(list,seconds)=>{enqueue(s,'Leo',list);for(let i=0;i<60*seconds;i++)tick(s,1/60)}
  run([{op:'look',target:'tray'},{op:'approach',target:'spray'},{op:'take',target:'spray'}],20)
  assert.equal(s.people.Leo.held,'spray')
  // An older save may already hold more than the limit. It loads whole.
  s.paint=Array.from({length:6100},(_,i)=>({x:i,y:.011,z:0,nx:0,ny:1,nz:0,r:.19,color:'#334455',item:null}))
  run([{op:'spray',target:'floor',color:'#55bb22'},{op:'spray',target:'floor',color:'#aa2211'}],12)
  assert.equal(s.paint.length,6000)
  assert.deepEqual(s.paint.slice(-2).map(d=>d.color),['#55bb22','#aa2211'])
  assert.equal(s.paint[0].x,102)
})
