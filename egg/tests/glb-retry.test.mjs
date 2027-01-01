import test from 'node:test'
import assert from 'node:assert/strict'
import {loadModel} from '../web/glb.js'

function model(){
  const json=new TextEncoder().encode(JSON.stringify({scenes:[{nodes:[0]}],nodes:[{name:'cup'}]}).padEnd(64))
  const out=new Uint8Array(28+json.length),view=new DataView(out.buffer)
  view.setUint32(0,0x46546c67,true);view.setUint32(12,json.length,true);out.set(json,20)
  return out.buffer
}
test('a model that failed to download is asked for again, a good one is fetched once',async t=>{
  let calls=0,down=true
  t.mock.method(globalThis,'fetch',async()=>{calls++;return down?{ok:false}:{ok:true,arrayBuffer:async()=>model()}})
  // Two callers at once share one request, also when it fails.
  const both=await Promise.allSettled([loadModel('/models/cup.glb'),loadModel('/models/cup.glb')])
  assert.deepEqual(both.map(r=>r.status),['rejected','rejected']);assert.equal(calls,1)
  down=false
  assert.ok((await loadModel('/models/cup.glb')).nodes.cup)
  await loadModel('/models/cup.glb')
  assert.equal(calls,2)
})
