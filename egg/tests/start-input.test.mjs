import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createPictureGate} from '../web/picture-gate.js'

const gate=createPictureGate()
for(const hz of [60,90,120,144,165,240]){
  const render=createPictureGate()
  let count=0
  for(let i=0;i<hz*10;i++)if(render(Math.round(i*10000/hz)/10))count++
  assert.equal(count,600,'ten seconds at '+hz+' Hz')
}
assert.equal(gate(0),true)
assert.equal(gate(16),false)
assert.equal(gate(16.7),true)
assert.equal(gate(33.4),true)

const waiting=createPictureGate()
assert.equal(waiting(0),true)
assert.equal(waiting(16.7,true),false)
assert.equal(waiting(33.4,true),false)
assert.equal(waiting(50.1,true),true)
assert.equal(waiting(66.8,true),false)
assert.equal(waiting(83.5,false),true)

const mixed=createPictureGate()
assert.equal(mixed(0),true)
assert.equal(mixed(8,true),false)
assert.equal(mixed(16.7,true),false)
assert.equal(mixed(25,true),false)
assert.equal(mixed(33.4,true),true)
assert.equal(mixed(50.1,true),false)
assert.equal(mixed(66.8,true),false)
assert.equal(mixed(83.5,true),true)

const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8')
const hud=readFileSync(new URL('../web/hud.js',import.meta.url),'utf8')
const panels=readFileSync(new URL('../web/panels.js',import.meta.url),'utf8')
assert.ok(app.indexOf('drive(dt)')<app.indexOf('pictures(now'), 'movement input stays ahead of the picture gate')
assert.match(app,/else if\(asleep\)\{scene\.render\(/)
assert.match(app,/scene\.picture\?\.loading/)
assert.match(app,/now-lastPicture/)
assert.doesNotMatch(hud,/root\.client(?:Width|Height)/)
assert.match(hud,/resume\(\)\{resize\.observe\(root\)\}/)
assert.match(hud,/resize\.disconnect\(\)/)
assert.match(panels,/log\.scrollTop=Number\.MAX_SAFE_INTEGER/)
console.log('start input pictures', '60 fps cap and two input skips passed')
