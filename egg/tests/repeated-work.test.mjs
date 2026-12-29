import test from 'node:test'
import assert from 'node:assert/strict'
import {rig,mind} from './life-rig.js'
import {send} from '../web/engine.js'

const words='I can see the chair now and the empty space beside the table looks wide enough.'
assert.equal(words.length,79)
async function sequence({interrupt=false,different=false,explicit=false,requested=false,secret=false}={}){
  let turns=0,chosen=false
  const fake=mind({
    choose:c=>c.name==='Leo'&&!chosen?(chosen=true,{do:'own steps',idea:'Look around the room'}):{do:'nothing',minutes:20},
    act:()=>{
      turns++
      if(interrupt&&turns===2)send(s,'Room','How is it going?')
      const step=explicit?{do:'say',text:words}:{do:'turn',degrees:30}
      return {say:explicit?'':different&&turns===2?words+'!':words,steps:[step],then:turns===2?'finished':'keep going'}
    }
  })
  const {s,run,life}=rig({brain:fake.brain})
  s.settings.auto=!requested
  if(requested)life.order('Leo',{text:'Repeat the line at each turn',soft:requested==='ask',secret})
  s.minds.Nia.initiative=false
  const yaw=s.people.Leo.yaw
  await run(22)
  assert.equal(turns,2)
  if(!explicit)assert.ok(Math.abs(Math.cos(s.people.Leo.yaw-yaw)-.5)<.04)
  if(secret)assert.ok(!s.chat.some(r=>r.from==='Leo'&&r.channel==='Room'))
  return s.chat.filter(r=>r.from==='Leo'&&r.channel===(secret?'Leo':'Room')).map(r=>r.text)
}
test('two autonomous turns still move twice and speak the same aside once',async()=>{
  assert.deepEqual(await sequence(),[words])
})
test('a new input makes the same words eligible again',async()=>{
  assert.deepEqual(await sequence({interrupt:true}),[words,words])
})
test('a changed sentence is delivered',async()=>{
  assert.deepEqual(await sequence({different:true}),[words,words+'!'])
})
test('deliberate say steps are never merged',async()=>{
  assert.deepEqual(await sequence({explicit:true}),[words,words])
})
for(const requested of ['ask','order','private'])test('repeated words retained for '+requested,async()=>{
  assert.deepEqual(await sequence({requested,secret:requested==='private'}),[words,words])
})
