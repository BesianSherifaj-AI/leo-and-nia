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
  assert.equal(openApp(s,'Nia','music','pause'),'Paused at the start: this player cannot hold its place yet. Play will start from the beginning.')
  assert.equal(s.tune.over,true)
})

test('idle pause leaves the editor and an empty recording untouched',()=>{
  const s=createWorld()
  openApp(s,'You','music')
  musicCommand(s,'You',{action:'record',title:'In progress'})
  const recording=s.musicRecording,desk=s.desk,revision=s.musicRev
  assert.equal(openApp(s,'You','music','pause'),'Nothing is playing')
  assert.equal(s.musicRecording,recording)
  assert.equal(s.desk,desk)
  assert.equal(s.musicRev,revision)
})

test('pause stops backing playback while the recorded take stays open for more notes',()=>{
  const s=createWorld()
  musicCommand(s,'You',{action:'studio',abc:'C8 | Z',title:'Backing'})
  musicCommand(s,'You',{action:'record',overdub:true,title:'In progress'})
  musicCommand(s,'You',{action:'key',midi:62,velocity:80,instrument:'piano'})
  s.time+=.2
  musicCommand(s,'You',{action:'key',midi:62,velocity:0,instrument:'piano'})
  const recording=s.musicRecording
  assert.ok(recording.notes.length)
  const draft=s.songbook.drafts.You,notes=structuredClone(recording.notes),score=s.desk.doc
  assert.match(openApp(s,'You','music','pause'),/Paused at the start/)
  assert.equal(s.tune.over,true)
  assert.equal(s.musicRecording,recording)
  assert.deepEqual(recording.notes,notes)
  assert.equal(s.songbook.drafts.You,draft)
  assert.equal(s.desk.doc.recording,true)
  assert.equal(s.desk.doc.playing,false)
  assert.equal(s.desk.doc,score)
  musicCommand(s,'You',{action:'key',midi:64,velocity:80,instrument:'piano'})
  s.time+=.2
  musicCommand(s,'You',{action:'key',midi:64,velocity:0,instrument:'piano'})
  assert.equal(recording.notes.length,notes.length+1)
})

test('pause and replay retain the open score when the owner has a different draft',()=>{
  const s=createWorld()
  musicCommand(s,'You',{action:'write',abc:'D8 | Z',title:'Owner draft'})
  musicCommand(s,'Nia',{action:'studio',abc:'C8 | Z',title:'Open score'})
  const first=s.tune.id
  assert.match(openApp(s,'You','music','play'),/Playing.*Open score/)
  assert.notEqual(s.tune.id,first)
  assert.match(openApp(s,'You','music','pause'),/Paused at the start/)
  assert.equal(s.desk.doc.title,'Open score')
  assert.equal(s.desk.doc.playing,false)
  assert.match(openApp(s,'You','music','play'),/Playing.*Open score/)
  assert.equal(s.tune.title,'Open score')
})

test('a resident can pause their part of a shared performance',()=>{
  const s=createWorld()
  musicCommand(s,'You',{action:'studio',abc:'C8 | C8 | Z',title:'Shared score'})
  musicCommand(s,'Nia',{action:'join',abc:'C8',instrument:'piano'})
  assert.ok(s.tune.players.includes('Nia'))
  const desk=s.desk
  assert.match(openApp(s,'Nia','music','pause'),/^Left the performance/)
  assert.ok(!s.tune.players.includes('Nia'))
  assert.notEqual(s.tune.over,true)
  assert.equal(s.desk.doc.title,desk.doc.title)
  assert.equal(s.desk.doc.playing,true)
})
