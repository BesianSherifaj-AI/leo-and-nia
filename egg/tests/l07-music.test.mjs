import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {openApp} from '../web/deskapps.js'
import {musicCommand} from '../web/band.js'

test('Music action box plays the owner score and reports unsupported text',()=>{
  const s=createWorld()
  musicCommand(s,'Nia',{action:'studio',abc:'C8 | Z',title:'Test'})
  musicCommand(s,'You',{action:'stop'})
  assert.match(openApp(s,'You','music','play'),/Playing/)
  assert.equal(s.tune.over,undefined)
  assert.match(openApp(s,'You','music','stop'),/Stopped/)
  assert.throws(()=>openApp(s,'You','music','nonsense'),/Play.*Stop/i)
})

test('resident playback uses their own draft and pause stops it',()=>{
  const s=createWorld()
  musicCommand(s,'Leo',{action:'write',abc:'C8 | Z',title:'Leo draft'})
  musicCommand(s,'Nia',{action:'write',abc:'D8 | Z',title:'Nia draft'})
  assert.match(openApp(s,'Leo','music','play'),/Leo draft/)
  assert.match(openApp(s,'Leo','music','stop'),/Stopped/)
  assert.match(openApp(s,'Nia','music','play'),/Nia draft/)
  assert.match(openApp(s,'Nia','music','pause'),/Paused at the start/)
})

test('pause stops playback at the start with honest feedback',()=>{
  const s=createWorld()
  musicCommand(s,'Nia',{action:'write',abc:'D8 | Z',title:'Nia draft'})
  openApp(s,'Nia','music','play')
  assert.equal(openApp(s,'Nia','music','pause'),'Paused at the start: this player cannot hold its place yet')
  assert.equal(s.tune.over,true)
})
