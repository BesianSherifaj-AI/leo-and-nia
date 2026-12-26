import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {apply,context} from '../web/workshop.js'

function edit(s,text){
  return apply(s,'You',{rev:context(s,'You').rev,ops:[{op:'sheet',text}]})
}
test('test and blocked fabrication report every open signal and usable sheet commands',()=>{
  const setup='new assembly Controls; add bat battery; add joy joystick; add a motor; add b motor; add c servo; add d lamp; add e lamp; add tx transmitter; add cpu chip'
  const s=createWorld(),r=edit(s,setup+'; test; save; build')
  assert.equal(r.ok,false)
  assert.equal(r.job,undefined)
  assert.equal(s.work.drafts.You,undefined)
  const summary=context(s,'You').summary
  for(const pin of ['a.in','b.in','c.in','d.in','e.in','tx.in','tx.in2','cpu.in','cpu.in2']){
    const command='wire joy.'+(pin.endsWith('2')?'y':'x')+' '+pin
    assert.ok(r.text.includes(command),r.text)
    assert.ok(summary.includes(command))
  }
  assert.match(r.text,/power bat tx/)
  const draft=edit(s,setup+'; test')
  assert.ok(draft.ok)
  const commands=draft.faults.map(f=>f.text.split('Example: ')[1])
  assert.ok(commands.every(Boolean))
  assert.ok(commands.every(q=>draft.text.includes(q)))
  const fixed=edit(s,commands.join('; ')+'; test; save; build')
  assert.ok(fixed.ok,fixed.text)
  assert.ok(fixed.job)
  assert.deepEqual(fixed.faults,[])
})
test('a spare radio channel and unused chip inputs are reported without stopping the build',()=>{
  const r=edit(createWorld(),'new assembly Radio; add bat battery; add k button; add tx transmitter; add u chip; power bat k tx u; wire k.out tx.in; test; save; build')
  assert.ok(r.ok,r.text)
  assert.ok(r.job)
  assert.deepEqual(r.faults.map(f=>f.part+'.'+f.port),['tx.in2','u.in','u.in2'])
  assert.ok(r.faults.every(f=>f.code==='spare'&&f.text.includes('optional')))
})
test('missing sources are explicit and no pin or battery is invented',()=>{
  const r=edit(createWorld(),'new assembly Bare; add tx transmitter; test')
  assert.match(r.text,/Add a signal output first, then wire ID.PIN tx.in/)
  assert.match(r.text,/Add a battery first, then power BATTERY_ID tx/)
})
