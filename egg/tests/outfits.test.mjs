import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade} from '../web/engine.js'
import {scene,compile} from '../web/agent.js'
import {god} from '../web/god.js'
import {rig,mind} from './life-rig.js'

test('host wardrobe survives reload and keeps the selected colours',()=>{
  const s=createWorld(),host=god(s,{})
  assert.equal(s.cast.Leo.look.outfit,'casual')
  host.edit('Leo',{look:{outfit:'sporty',shirt:'#123456',pants:'#234567'}})
  const saved=upgrade(JSON.parse(JSON.stringify(s)))
  assert.equal(saved.cast.Leo.look.outfit,'sporty')
  assert.equal(scene(saved,'Leo').outfit,'sporty')
  god(saved,{}).edit('Leo',{look:{outfit:'evening'}})
  const {outfit,shirt,pants}=saved.cast.Leo.look
  assert.deepEqual([outfit,shirt,pants],['evening','#123456','#234567'])
  assert.equal(saved.cast.Nia.look.outfit,'casual')
  assert.equal(compile(saved,'Leo',{do:'wear',outfit:'unknown'}).bad,true)
})

test('a resident chooses their own outfit and the next observation confirms it',async()=>{
  const m=mind({choose:c=>c.name==='Nia'&&c.outfit==='casual'?{do:'own steps',idea:'Change outfit'}:{do:'nothing',minutes:2},
    act:{steps:[{do:'wear',outfit:'evening'}],then:'finished'}})
  const {s,run}=rig({brain:m.brain})
  const before=s.castRev||0
  await run(5)
  assert.equal(s.cast.Nia.look.outfit,'evening')
  assert.equal(s.cast.Leo.look.outfit,'casual')
  assert.equal(s.castRev,before+1)
  assert.equal(scene(s,'Nia',{targets:[]}).outfit,'evening')
})

test('face notes stay in the private field in both observation modes',()=>{
  const s=createWorld()
  s.minds.Nia.faceNote='Private eyebrow study'
  for(const attention of [undefined,{targets:[]}]){
    const own=scene(s,'Nia',attention)
    assert.match(own.faceMemory,/Private eyebrow study/)
    assert.doesNotMatch(own.shows,/Private eyebrow study/)
    assert.doesNotMatch(JSON.stringify(scene(s,'Leo',attention)),/Private eyebrow study/)
  }
})
