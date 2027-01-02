import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

test('garden next uses the offered bed and never takes a seed from speech',()=>{
  const check=spawnSync('py',['-3.11','-B','-X','utf8','-c',`
import hands, resident
c=dict(agency=2,options=['plant tomato in bed 3','water bed 1 (corn, thirsty)','harvest bed 2 (onion, ripe)','finished here'])
_,text,fields,_=hands.request('step',c)
assert all('{"next":"'+o+'"}' in text for o in c['options'])
assert 'tomato' in fields['next']['enum']
assert not hands.plant_choices(['plant tomato in bed 1','plant tomato in bed 2'])
def read(**raw):
    return resident._read('step',c,raw,hands.obj(**fields,say=hands.words(80)),'say',None,lambda t:t)
assert read(next='Tomato')['next']==c['options'][0]
assert 'next' not in read(say='Bed three tomato.')
for o in c['options']: assert read(next=o)['next']==o
for bad in ['corn','tomato corn','plant tomato in bed 1']:
    try: read(next=bad)
    except ValueError: continue
    raise AssertionError(bad)
`],{cwd:'egg',stdio:'inherit'})
  assert.equal(check.status,0,check.error?.message)
})
