import test from 'node:test'
import assert from 'node:assert/strict'
import music,{keyNumber} from '../web/apps/music.js'
import {musicCommand,stepBand,hearing} from '../web/band.js'
import {judge} from './music_judge.mjs'
import {playingFingers} from '../web/fingering.js'

test('the host can replay a public arrangement, open a named version and mix it from the desk',()=>{
  const s={time:2}
  musicCommand(s,'Nia',{action:'write',abc:'C8 | Z',title:'Check'})
  musicCommand(s,'Nia',{action:'save'})
  musicCommand(s,'Nia',{action:'studio'})
  const send=(type,r)=>{assert.equal(type,'music');musicCommand(s,'You',r)}
  const click=(x,y)=>music.host.pointer({x,y,type:'pointerdown'},s.desk.doc,send)
  click(1390,64)
  assert.equal(s.tune.over,true)
  click(100,219)
  assert.equal(s.desk.doc.title,'Check')
  click(1240,68)
  assert.equal(s.tune.author,'Nia')
  assert.equal(s.tune.by,'You')
  click(240,545)
  assert.ok(Math.abs(s.musicLevels.piano-.5)<.01)
  s.time+=8;stepBand(s)
  assert.equal(s.desk.doc.playing,false)
  assert.equal(keyNumber('a'),60)
  assert.equal(keyNumber('W'),61)
  assert.equal(keyNumber('k'),72)
  assert.equal(keyNumber('Enter'),null)
})
test('live host events are bounded and include releases',()=>{
  const s={time:0}
  const req={action:'key',instrument:'piano',source:'unit',midi:60,velocity:.7}
  assert.throws(()=>musicCommand(s,'Nia',req),/keyboard/)
  for(let i=0;i<25;i++){
    musicCommand(s,'You',req);musicCommand(s,'You',{...req,velocity:0})
  }
  assert.equal(s.musicKeys.length,48)
  assert.equal(s.musicKeys.at(-1).velocity,0)
})
test('live performers can join a studio playback without moving the speaker track’s hands',()=>{
  const s={time:0}
  musicCommand(s,'Leo',{action:'studio',abc:'[CEG]8|Z'})
  musicCommand(s,'Nia',{action:'join',abc:'C8',instrument:'piano'})
  s.time=s.tune.at+.1
  assert.equal(playingFingers(s,'Leo').length,0)
  assert.equal(playingFingers(s,'Nia').length,1)
  assert.match(hearing(s),/Leo \+ Nia/)
})
test('the offline judge runs the real parser and shared clock at a non-integer beat length',()=>{
  const abc='Q:108\nV:RH\nC8 | Z\nV:LH\nC,8 | Z'
  const result=judge([{abc,by:'Leo',instrument:'piano'},{abc:'Q:108\nC8|Z',by:'Nia',instrument:'voice'}])
  assert.equal(result.metrics.notes,3)
  assert.equal(result.metrics.bars,2)
  assert.equal(result.metrics.dissonantPairs,0)
  assert.deepEqual(result.issues,[])
  assert.throws(()=>judge([{abc:'z10',by:'Leo'}]),/beats/)
})


test('a chosen sound plays on a physical note block and a chip and old numeric chip calls survive',async()=>{
  const {freshGrid,place,press,dig}=await import('../web/grid.js')
  const {program}=await import('../web/chips.js')
  const {powerStep}=await import('../web/power.js')
  const s={time:0,world:[],people:{},items:{},minds:{},sky:{hour:12},grid:freshGrid()}
  assert.equal(place(s,-30,0,-60,'note',0,7),'')
  assert.equal(place(s,-31,0,-60,'chip',0,0),'')
  musicCommand(s,'Leo',{action:'sound',sound:'Ice',controls:{wave:'sine'}})
  musicCommand(s,'Nia',{action:'sound',sound:'Ice',block:'-30,0,-60'})
  press(s,-30,0,-60)
  assert.equal(s.grid.shots[0].value.patch.wave,'sine')
  assert.equal(s.grid.shots[0].value.midi,61)
  assert.ok(program(s,'-31,0,-60','Probe','play(7,"Ice")\nplay(8)','Leo').ok)
  powerStep(s,.11)
  assert.equal(s.grid.shots[1].value.patch.wave,'sine')
  assert.equal(s.grid.shots[2].value,8)
  dig(s,-30,0,-60)
  assert.deepEqual(s.grid.blockSounds,{})
})

