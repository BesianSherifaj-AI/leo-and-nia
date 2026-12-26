import test from 'node:test'
import assert from 'node:assert/strict'
import {goalFor} from '../web/life.js'
import {rig,mind} from './life-rig.js'
import {moveReceipt} from '../web/moves.js'

test('a resident sees measured movement before choosing whether to save it',async()=>{
  const keys=[{t:.6,values:{leftElbow:32,soft:.7}}]
  const turns=[{name:'Lift',keys},{cmd:'keep',name:'Lift',replace:false}]
  const m=mind({moves:()=>({see:'',moves:[turns.shift()],then:turns.length?'keep going':'finished',say:''})})
  const {s,life,run}=rig({brain:m.brain})
  s.settings.auto=false
  life.direct('Nia',goalFor('dance','',{host:true}))
  await run(12)
  const records=m.asked.filter(([kind])=>kind==='moves').map(([,c])=>c.movement)
  assert.equal(records.length,2)
  assert.equal(records[0].draft,null)
  assert.ok(records[0].peers.includes('Leo'))
  assert.deepEqual(records[1].keys,keys)
  assert.equal(records[1].actual.length,1)
  assert.deepEqual(records[1].mine,[])
  assert.match(records[1].libraryStatus,/not saved/)
  assert.match(moveReceipt(s,'Nia'),/saved as Lift/)
  assert.doesNotMatch(moveReceipt(s,'Leo'),/Lift/)
  assert.deepEqual(s.moves.map(({by,name,keys})=>({by,name,keys})),[{by:'Nia',name:'Lift',keys}])
})
test('a performed phrase keeps the chosen tempo',async()=>{
  const m=mind({phrase:{bpm:83,notes:['C4 1'],then:'finished',title:'One',say:''}})
  const {s,life,run}=rig({brain:m.brain})
  s.settings.auto=false
  life.direct('Leo',goalFor('music','',{host:true}))
  await run(30)
  assert.equal(s.tune.bpm,83)
})

test('one private note uses the thought turn, and a new piece resets it',async()=>{
  const replies=[{mode:'attend',edits:[{slot:0,text:'An idea'}]},
    {bpm:96,notes:['D4 1'],then:'keep going'},{then:'finished',notes:[]}]
  const m=mind({phrase:()=>replies.shift()})
  const {s,life,run}=rig({brain:m.brain})
  s.settings.auto=false
  life.direct('Leo',goalFor('music','',{host:true}))
  await run(30)
  assert.deepEqual(m.asked.filter(([kind])=>kind==='phrase').map(([,c])=>!!c.considered),[false,true,false])
  assert.equal(s.tune.bpm,96)
})
