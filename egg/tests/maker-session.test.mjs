import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {session} from './lab/hub-lamp.mjs'
import {makerInput} from '../web/makerInput.js'
import {compile} from '../web/strokes.js'
import {checkMarks} from '../web/checkMarks.js'

const request=(text,rev=0)=>({do:'workshop',workshop:{rev,ops:[{op:'sheet',text}]}})
test('the computer stays open after fabrication, sw=1 moves a real hand and reports the measured lamp',async()=>{
  const s=createWorld(),{seen,actions}=await session(s)
  for(const c of seen)console.log(c.app,c.done.at(-1)?.slice(0,190))
  assert.equal(seen.length,6)
  assert.match(seen[1].workshop.summary,/In hand: t1.*[\s\S]*t1.sw switch=0.*Step control/)
  assert.deepEqual(actions.map(j=>j.ops[0].op),Array(4).fill('control'))
  for(const [i,c] of seen.slice(2).entries())assert.match(c.done.at(-1),i%2?/lp lamp dark/:/lp lamp lit at 100%/)
  assert.notEqual(s.minds.Leo.doing?.kind,'computer')
  assert.ok(makerInput(s,'Leo',request('print("ok")',1)).request.do==='run')
})
test('fill without area keeps the sky, a broken entry names its position and leaves the group usable',()=>{
  const row={strokes:[{part:'sky',d:'group',group:[{d:'M0 12H150',fill:'#2d1b4e'},{d:'M bad'},{d:'M0 13H150',fill:'#332244'}]}]}
  checkMarks(row,'Nia')
  const ops=compile(row.strokes)
  assert.equal(ops.length,2)
  assert.equal(ops[0].strokes.color,'#2d1b4e')
  assert.equal(ops[0].strokes.fill,null)
  assert.match(ops[0].notice,/sky: entry 2/)
  console.log(ops[0].notice)
})

test('two reachable switches require an ID and a Python assignment stays ambiguous',()=>{
  const s=createWorld()
  for(const id of ['t1','t2']){
    s.things.push({id,v:2,parts:[{id:'sw',kind:'switch'}],done:1,links:[]})
  }
  Object.assign(s.people.Leo,{held:'t1',heldLeft:'t2'})
  assert.match(makerInput(s,'Leo',request('sw=1')).message,/t1.sw or t2.sw/)
  assert.equal(makerInput(s,'Leo',request('t1.sw 1')).action.thing,'t1')
  s.things.pop()
  assert.match(makerInput(s,'Leo',{do:'run',program:'sw=1'}).message,/Python assignment or hand control/)
})
test('a plan in a program or sheet reaches the metric editor privately',()=>{
  const s=createWorld()
  const program='room 20 20 8 6 2.5 / wall 16 17 24 17 2.5 / door 20 23 1.4 2.2 / window 24 20 1.4 1.2 .9'
  for(const order of [{do:'run',program},request(program)]){
    assert.match(makerInput(s,'Leo',order).message,/Editor check only.*21 pieces/)
    assert.equal(s.plans?.length||0,0)
    assert.ok(!s.preview)
  }
})
test('a bad fill sweep leaves the other group entries intact',()=>{
  const twice='M0 0H10V10H0Z M0 0H10V10H0Z'
  const ops=compile([{part:'sky',group:[{d:'M1 1H4'},{d:twice,fill:'red'}]}])
  assert.equal(ops.length,1)
  assert.match(ops[0].notice,/entry 2/)
})
