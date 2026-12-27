import test from 'node:test'
import assert from 'node:assert/strict'
import {installNodeModeller} from './lab/node-modeller.mjs'
import {runModel} from '../web/modellerRun.js'
import {modelSeparation} from '../web/workFeedback.js'
import {modelContext} from '../web/modeller.js'

test('Model keeps command IDs separate from titles and author names',()=>{
  const asset={ref:'a1',name:'Tower by the sea',by:'Leo',data:{model:{}}}
  const s={work:{shelf:{a1:asset}}}
  assert.deepEqual(modelContext(s,'Leo').library,[{id:'a1',title:'Tower by the sea',by:'Leo'}])
})

test('Node trials run the real Model worker and enforce its interpreter budget',async t=>{
  t.after(installNodeModeller())
  const model=await runModel({source:'show(box(3, 2, 1), "Brick", "oak")'})
  assert.equal(model.parts[0].name,'Brick')
  assert.equal(model.triangles,12)
  assert.ok(model.sprite)
  assert.equal(await modelSeparation(model),undefined)
  const gap=await runModel({source:'a = box(2, 2, 2)\nb = move(a, 0, 3, 0)\nshow(union(a, b), "Two", "oak")'})
  assert.match(await modelSeparation(gap),/1\.00 to 2\.00/)
  const post=await runModel({source:'a = cylinder(8, 100, 4, 24)\nb = move(sphere(14, 24), 0, 114, 0)\nshow(union(a, b), "Top", "oak")'})
  assert.match(await modelSeparation(post),/50\.00 to 100\.00/)
  await assert.rejects(runModel({source:'while True:\n    a = 1'}),/50000 interpreter steps exceeded/)
})
