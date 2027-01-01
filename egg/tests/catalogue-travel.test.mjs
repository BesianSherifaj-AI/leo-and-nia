// Read the residents' examples and advice from the same catalogue they search.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {compile} from '../web/agent.js'
import {god} from '../web/god.js'

const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync(new URL('../knowledge.sql',import.meta.url),'utf8'))
const rows=(sql,...args)=>db.prepare(sql).all(...args)
const ids=['drive','garage','passenger','ride','road']
const example=id=>JSON.parse(rows('select example from topic where id=?',id)[0].example)
function act(s,step,who='Leo'){
  const {ops,bad,result}=compile(s,who,step)
  if(!ops?.length)return {ok:!bad,text:result}
  const p=s.people[who]
  enqueue(s,who,ops)
  for(let i=0;i<4800&&(p.action||p.queue.length);i++)tick(s,.05)
  assert.ok(!p.action&&!p.queue.length,JSON.stringify(step))
  const last=s.minds[who].practice.at(-1)
  return {ok:last.ok,text:last.result}
}
function done(s,step,who){
  const result=act(s,step,who)
  assert.ok(result.ok,result.text)
  return result.text
}
for(const id of ids)test(id+' guide runs from an empty world',()=>{
  const s=createWorld()
  const procedure=rows('select * from procedure where subject=? order by position',id)
  assert.deepEqual(JSON.parse(procedure.at(-1).step),example(id))
  for(const r of procedure)assert.ok(done(s,JSON.parse(r.step)).includes(r.feedback),r.feedback)
  const car=s.things[0]
  if(id==='garage')assert.deepEqual([car.vehicle,car.by,car.x,car.z],['electric','Leo',5,30])
  if(id==='passenger'||id==='ride'){
    assert.equal(car[id==='ride'?'rider':'passenger'],'Leo')
    assert.equal(s.people.Leo.ride,car.id)
    assert.equal(done(s,{do:'get off'}),'Stepped out of Tide electric')
    assert.equal(s.people.Leo.ride,null)
  }
  if(id==='drive')assert.ok(Math.hypot(car.x-5,car.z-23)<.2&&Math.abs(car.v)<.05)
  if(id==='road'){
    const road=s.roads.at(-1)
    assert.deepEqual([road.by,road.points,road.width],['Leo',[[3,28],[3,32]],1.2])

  }
  const indexed=rows('select * from search where id=?',id)[0]
  for(const {word} of rows('select word from alias where machine=?',id))assert.ok(Object.values(indexed).some(v=>String(v).includes(word)),word)
})

test('refusals match the engine exactly and each recovery works',()=>{
  const seen=[]
  function refused(s,id,step,message,who){
    assert.deepEqual(act(s,step,who),{ok:false,text:message})
    const matching=rows('select machine,says from fault where instr(lower(?),lower(says))>0 order by length(says) desc',message)
    assert.deepEqual([matching[0]?.machine,matching[0]?.says],[id,message])
    seen.push(id+'|'+message)
  }
  const s=createWorld(),garage=example('garage'),ride=example('ride'),passenger=example('passenger'),drive=example('drive'),road=example('road')
  refused(s,'drive',drive,'Get on something first')
  refused(s,'ride',ride,'There is nothing like that to ride')
  refused(s,'garage',{...garage,x:99999},'Choose a spot on the land.')
  done(s,garage)
  god(s,{}).give('Leo','apple')
  refused(s,'ride',ride,'Free both hands to board.')
  done(s,{do:'drop'})
  done(s,ride)
  done(s,{do:'drive',command:'boot'})
  refused(s,'drive',drive,'Close the boot first.')
  done(s,{do:'drive',command:'boot'})
  done(s,passenger,'Nia')
  refused(s,'drive',drive,'Only the driver can steer.','Nia')
  done(s,drive)
  // Whoever sits there is named before the recorded words.
  const w=createWorld(),says=' already has that seat.'
  done(w,garage)
  done(w,ride)
  assert.deepEqual(act(w,ride,'Nia'),{ok:false,text:'Leo'+says})
  assert.equal(rows('select machine from fault where instr(?,says)>0','Leo'+says)[0]?.machine,'ride')
  seen.push('ride|'+says)
  done(w,passenger,'Nia')
  const t=createWorld()
  done(t,{...garage,kind:'kart',x:9})
  refused(t,'passenger',{...passenger,what:'Comet kart'},'There is only one seat.')
  done(t,garage)
  done(t,passenger)
  const u=createWorld()
  refused(u,'road',{...road,points:[[3,28]]},'Give a start and end.')
  refused(u,'road',{...road,points:[[3,28],[3,28]]},'Road points are too close together.')
  refused(u,'road',{...road,kind:'lamp'},'Give one location.')
  done(u,{...road,kind:'lamp',points:[[3,28]]})
  done(u,road)
  const recorded=ids.flatMap(id=>rows('select says from fault where machine=?',id).map(r=>id+'|'+r.says))
  assert.deepEqual(seen.sort(),recorded.sort())
})
