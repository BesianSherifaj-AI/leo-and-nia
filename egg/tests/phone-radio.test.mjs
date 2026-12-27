import assert from 'node:assert/strict'
import {makeRig} from './rig.js'
import {runDevices} from '../web/circuits.js'
import {phoneAction} from '../web/phone.js'

const s=makeRig()
s.minds={Leo:{}};s.people.Leo.hand={...s.people.Leo}
const tap=cmd=>phoneAction(s,'Leo',cmd)
assert(tap('take').ok)
s.things.pop()
assert(!tap('radio 100 1').ok)
assert(tap('radio 7 0.5 -0.3').ok)
const tick=()=>runDevices(s,.11).signals.car.rx
assert.equal(tick().out,.5)
assert.equal(tick().out2,-.3)
s.items[s.people.Leo.held].x+=30
assert.equal(tick().out,0)
assert(tap('radio off').ok)
assert.equal(tick().out,0)
console.log('PASS · phone drives a powered receiver on channel 7, range and off enforced')
