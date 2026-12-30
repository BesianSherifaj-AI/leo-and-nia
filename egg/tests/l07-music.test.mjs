import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {openApp} from '../web/deskapps.js'
import {musicCommand} from '../web/band.js'
import {deskAction,startTyping} from '../web/deskedit.js'
import {localizeDeskglance} from '../web/deskglance.js'
import {setLanguage} from '../web/lang.js'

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
  assert.equal(openApp(s,'Nia','music','pause'),'Stopped.')
})

test('pause stops playback at the start with honest feedback',()=>{
  const s=createWorld()
  musicCommand(s,'Nia',{action:'write',abc:'D8 | Z',title:'Nia draft'})
  openApp(s,'Nia','music','play')
  assert.equal(openApp(s,'You','music','pause'),'Paused at the start: this player cannot hold its place yet. Play will start from the beginning.')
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
  assert.equal(openApp(s,'You','music','pause'),'Playback stopped. The recording is still open.')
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

test('a resident can type pause on a desk that has never opened',()=>{
  for(const n of ['Leo','Nia']){
    const s=createWorld(),a={}
    assert.equal(deskAction(s,n,a,{do:'open app',name:'music',program:'pause'}),true)
    assert.deepEqual(a.log,['Nothing is playing'])
    assert.equal(a.computerError,undefined)
    assert.equal(s.desk,undefined)
  }
})

test('missing Music parts get plain feedback',()=>{
  const s=createWorld()
  musicCommand(s,'Leo',{action:'write',abc:'C8',title:'Incomplete draft'})
  s.songbook.drafts.Leo.parts=[null]
  assert.throws(()=>openApp(s,'Leo','music','play'),/^Error: Write or open a part first\./)
  assert.throws(()=>musicCommand(s,'Leo',{action:'play',part:1}),/^Error: Choose a part from 1 to 1\./)
  assert.doesNotThrow(()=>musicCommand(s,'Leo',{action:'stop'}))
})

test('pausing a live performance gives no promise to restart it from Music',()=>{
  const s=createWorld()
  musicCommand(s,'Leo',{action:'play',abc:'C8',instrument:'piano',title:'Leo live'})
  assert.equal(openApp(s,'You','music','pause'),'Stopped the performance by Leo. It cannot be resumed from here.')
  assert.equal(s.tune.over,true)
  assert.throws(()=>openApp(s,'You','music','play'),/Write or open a part first/)
})

test('typed stop keeps the displayed score when the owner has a different draft',()=>{
  const s=createWorld()
  musicCommand(s,'You',{action:'write',abc:'D8',title:'Owner draft'})
  musicCommand(s,'Nia',{action:'studio',abc:'C8',title:'Open score'})
  assert.equal(openApp(s,'You','music','stop'),'Stopped.')
  assert.equal(s.desk.doc.title,'Open score')
  assert.equal(s.desk.doc.playing,false)
  assert.match(openApp(s,'You','music','play'),/Playing.*Open score/)
})

test('Music word routes refuse a private computer order without displaying its input',()=>{
  for(const n of ['Leo','Nia']){
    const s=createWorld()
    openApp(s,'You','home')
    musicCommand(s,n,{action:'write',abc:'C8',title:'Secret tune',private:true})
    for(const [name,program] of [['music','play'],['music','/play'],['music','stop'],['music','pause'],['music',''],['terminal','open music'],['home','open music']]){
      const a={secret:true},r={do:'open app',name,program},desk=s.desk
      startTyping(s,n,a,r)
      assert.ok(!s.desk.input)
      deskAction(s,n,a,r)
      assert.match(a.told,/This is private\. Shared publishing is unavailable\./)
      assert.ok(!s.tune)
      assert.equal(s.desk,desk)
    }
  }
})

test('a privately written score stays private after its order ends',()=>{
  for(const n of ['Leo','Nia']){
    const s=createWorld()
    musicCommand(s,n,{action:'write',abc:'C8',title:'Secret tune',private:true})
    assert.throws(()=>openApp(s,n,'music','play'),/This is private\. Shared publishing is unavailable\./)
    assert.doesNotMatch(openApp(s,n,'music','help'),/Secret tune/)
    assert.throws(()=>openApp(s,n,'music','unknown'),error=>!error.message.includes('Secret tune'))
    openApp(s,n,'music','stop')
    assert.doesNotMatch(JSON.stringify(s.desk),/Secret tune/)
    assert.ok(!s.tune)
  }
})

test('unsupported Music commands include one playback hint',()=>{
  const s=createWorld()
  assert.throws(()=>openApp(s,'You','music','play it'),error=>{
    assert.equal((error.message.match(/\bplay, stop or pause\b/gi)||[]).length,1)
    return /^No such Music action\./.test(error.message)
  })
})

test('the host can localize Music replies while resident feedback stays in English',async()=>{
  const s=createWorld(),messages={
    'No such Music action.':'Musikbefehl unbekannt.',
    'Stopped the performance by {player}. It cannot be resumed from here.':'Die Aufführung von {player} wurde beendet.',
    'Type play, stop or pause here, or use Play and Stop inside the Music screen. Pause stops playback without saving its position.':'Musiksteuerung'
  }
  let unknown
  assert.throws(()=>openApp(s,'You','music','play it'),e=>(unknown=e.message,true))
  musicCommand(s,'Leo',{action:'play',abc:'C8',instrument:'piano'})
  const paused=openApp(s,'You','music','pause'),fetch=globalThis.fetch
  globalThis.fetch=async()=>({ok:true,json:async()=>messages})
  try{
    assert.equal(await setLanguage('de',{save:false}),true)
    assert.match(unknown,/^No such Music action\./)
    assert.match(localizeDeskglance(unknown),/^Musikbefehl unbekannt\..*Musiksteuerung$/)
    assert.equal(localizeDeskglance(paused),'Die Aufführung von Leo wurde beendet.')
  }finally{globalThis.fetch=fetch;await setLanguage('en',{save:false})}
})
