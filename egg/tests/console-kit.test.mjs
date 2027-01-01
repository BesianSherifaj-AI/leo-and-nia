import test from 'node:test'
import assert from 'node:assert/strict'
import {createKit,plug,unplug,status,setPower,button,frame} from '../web/world/console-kit.js'

function rig(){
  const s=createKit()
  for(const [id,a,b] of [['lead1','console.power','supply.2'],['lead2','supply.1','tv.power'],
    ['controller','pad.out','console.pad'],['display','console.video','tv.video']]){
    assert.ok(plug(s,id,0,a));assert.ok(plug(s,id,1,b))
  }
  for(const device of ['supply','console','tv'])setPower(s,device,true)
  return s
}
function tap(s,key,who='Leo'){
  const fired=button(s,who,key,true)
  button(s,who,key,false)
  return fired
}
test('incompatible plugs, occupied ports and occupied cable ends are refused without mutation',()=>{
  const s=createKit()
  assert.ok(plug(s,'lead1',0,'supply.1'))
  const before=structuredClone(s)
  for(const attempt of [['display',0,'pad.out'],['lead2',1,'supply.1'],['lead1',0,'tv.power'],
    ['controller',3,'pad.out'],['unknown',0,'tv.power'],['lead1',1,'bad'],['lead1',1,'supply.2']])assert.equal(plug(s,...attempt),false)
  assert.deepEqual(s,before)
  assert.equal(frame(s).mode,'off')
})
test('power and video are separate, disconnect blanks the screen without losing progress',()=>{
  const s=rig()
  assert.equal(frame(s).rows[4],'@..#*')
  tap(s,'right')
  for(const [id,port,mode] of [['display','tv.video','no-signal'],['lead2','tv.power','off'],['lead1','supply.2','no-signal']]){
    assert.ok(unplug(s,id,1))
    assert.deepEqual(frame(s),{mode,rows:[]})
    assert.ok(plug(s,id,1,port))
    assert.equal(frame(s).rows[4],'.@.#*')
  }
  setPower(s,'supply',false)
  assert.equal(tap(s,'right'),false)
  assert.equal(status(s).video,false)
  setPower(s,'supply',true)
  setPower(s,'console',false)
  assert.equal(frame(s).mode,'no-signal')
})
test('two residents share a physical edge, held contacts survive replug and reload',()=>{
  let s=rig()
  assert.ok(button(s,'Nia','up',true))
  assert.equal(button(s,'Nia','up',true),false)
  assert.equal(button(s,'Leo','up',true),false)
  button(s,'Nia','up',false)
  unplug(s,'controller',0)
  assert.equal(button(s,'Leo','down',true),false)
  s=JSON.parse(JSON.stringify(s))
  assert.equal(status(s).controller,false)
  plug(s,'controller',0,'pad.out')
  for(const key of ['up','down']){
    assert.equal(button(s,'Leo',key,true),false)
    button(s,'Leo',key,false)
  }
  assert.equal(s.game.y,3)
  assert.ok(tap(s,'up'))
  assert.equal(s.game.y,2)
})
for(const who of ['Leo','Nia'])test(who+' can navigate, light three beacons, win and restart',()=>{
  let s=rig()
  assert.equal(tap(s,'left',who),false)
  assert.equal(tap(s,'light',who),false)
  const play=keys=>keys.split(' ').forEach(k=>assert.ok(tap(s,k,who),k))
  play('right right')
  assert.equal(tap(s,'right',who),false)
  play('up up light')
  assert.equal(tap(s,'light',who),false)
  s=JSON.parse(JSON.stringify(s))
  play('down right right down light up up up up light')
  const f=frame(s)
  assert.equal(f.mode,'won');assert.equal(f.score,3)
  assert.equal(f.rows[2][2],'+')
  assert.equal(f.rows[0][4],'@')
  assert.equal(tap(s,'down',who),false)
  play('restart')
  assert.deepEqual(frame(s),frame(rig()))
})
