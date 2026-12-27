import test from 'node:test'
import assert from 'node:assert/strict'
import {deskDecisions} from '../web/deskdecision.js'
import {createWorld,tick} from '../web/engine.js'
import {createLife,named} from '../web/life.js'

test('resident credentials stay outside public fields, captions and later decisions',()=>{
  const guard=deskDecisions(),secret='fixture-only\"credential'
  guard.know('Nia',secret)
  const opening=guard.clean('Nia',{text:'Private '+secret+'.'})
  const later=guard.clean('Nia',{note:JSON.stringify({text:secret}),edits:[{text:secret}],lesson:secret})
  assert.equal(opening.text,'Private [private].')
  assert.equal(later.note,JSON.stringify({text:'[private]'}))
  assert.equal(later.edits[0].text,'[private]')
  assert.equal(later.lesson,'[private]')
  assert.equal(guard.clean('Nia',{[secret]:true})[secret],undefined)
  assert.equal(guard.clean('Leo',secret),secret)
  guard.forget('Nia')
  assert.equal(guard.clean('Nia',secret),secret)
})

test('an exact private typing step survives, and its words are never public',()=>{
  const guard=deskDecisions(),secret='fixture-only-password'
  guard.know('Leo',secret)
  const steps=[{op:'type',text:secret+'\n',private:true},{op:'run',command:secret}]
  const answer=guard.clean('Leo',{do:'pc',steps,say:secret,nextStep:secret},true)
  assert.deepEqual(answer,{do:'pc',steps:[steps[0],{op:'error',why:'Use the password only in a private type step.'}],say:'[private]',nextStep:'[private]'})
  assert.equal(guard.clean('Leo',{do:'pc',steps},false).steps[0].text,'[private]\n')
})

test('each resident can choose the other desk from the activity menu',async()=>{
  const s=createWorld(),want={Leo:'nia',Nia:'leo'},seen=new Set()
  for(const mind of Object.values(s.minds))mind.initiative=true
  const life=createLife(s,{
    ready:()=>true,demo:()=>false,model:()=>({ready:true,sees:false}),engaged:()=>false,changed(){},
    async brain(kind,c){
      if(kind!=='choose')return {mode:'later',seconds:90}
      const target=want[c.name]+' computer'
      assert.ok(c.options.includes(named.computer))
      assert.ok(c.targetsByActivity.computer.includes(target))
      seen.add(c.name)
      return {do:named.computer,target}
    }
  })
  const matched=()=>Object.entries(want).every(([n,pc])=>s.people[n].seated==='computer'&&s.people[n].seatAnchor?.pc===pc)
  for(let i=0;i<840&&!matched();i++){
    tick(s,.05);life.step(.05)
    await Promise.resolve()
  }
  assert.deepEqual([...seen].sort(),['Leo','Nia'])
  assert.ok(matched())
  for(const [n,pc] of Object.entries(want))assert.equal(s.minds[n].doing?.pick,pc+' computer')
})
