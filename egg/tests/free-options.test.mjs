// The free choice pushes toward nothing: a new order every time, and one entry per interrupted activity.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mind,rig} from './life-rig.js'

async function questions(seed,tasks=[]){
  const m=mind({choose:{do:'doing nothing',minutes:1,posture:'keep'}}),{s,run}=rig({brain:m.brain,seed})
  s.minds.Nia.initiative=false
  s.minds.Leo.tasks.push(...tasks.map((q,i)=>({id:'own'+i,status:'paused',sourceKind:'resident',sourceName:'Leo',from:null,must:false,...q})))
  await run(400)
  return m.asked.filter(([kind,c])=>kind==='choose'&&c.name==='Leo').map(([,c])=>c.options)
}
test('drawing does not always stand first, and the same world repeats its order',async()=>{
  const lists=await questions(5)
  assert.ok(lists.length>=4,'questions: '+lists.length)
  assert.ok(new Set(lists.map(q=>q[0])).size>1,lists.map(q=>q[0]).join(', '))
  assert.ok(new Set(lists.map(q=>q.join('|'))).size>1)
  for(const list of lists){assert.equal(new Set(list).size,list.length);assert.ok(list.includes('drawing or painting'))}
  assert.deepEqual(await questions(5),lists)
})
test('three interrupted drawings come back as one, the latest',async()=>{
  const state=kind=>({kind,mine:true,log:[],at:0,fails:0,step:0,turn:0,looks:0})
  const [list]=await questions(5,[{text:'drawing “a”',state:state('draw'),left:1},{text:'drawing “c”',state:state('draw'),left:9},
    {text:'building “b”',state:state('build'),left:2},{text:'drawing “d”',state:state('draw'),left:4}])
  assert.deepEqual(list.filter(q=>q.startsWith('go on with: ')).sort(),['go on with: building “b”','go on with: drawing “c”'])
})
