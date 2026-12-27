import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {musicCommand,arrangement,stepBand,hearing} from '../web/band.js'
import {recording,sampler} from '../web/sampler.js'
import {samples} from '../web/samples/bank.js'
import {levelOf} from '../web/performance.js'

const state=()=>({time:0,people:{Leo:{x:0,z:0},Nia:{x:0,z:0}}})
const command=(s,action,fields={},name='Leo')=>musicCommand(s,name,{action,...fields})

test('the packed bank fits, has complete byte ranges, velocity layers and alternates',()=>{
  const files=new Map()
  for(const q of samples){
    if(!files.has(q.file))files.set(q.file,fs.readFileSync(new URL('../web/samples/'+q.file,import.meta.url)))
    const bytes=files.get(q.file)
    assert.ok(q.offset+q.size<=bytes.length)
    assert.equal(bytes.toString('ascii',q.offset,q.offset+4),'OggS')
  }
  assert.ok([...files.values()].reduce((n,f)=>n+f.length,0)<24.85e6)
  assert.equal(new Set(samples.map(q=>q.instrument)).size,19)
  assert.equal(new Set([.27,.64,1].map(v=>recording('piano',61,v).file)).size,3)
  assert.notEqual(recording('drums',38,.3).offset,recording('drums',38,.94).offset)
  assert.equal(recording('clap',90,.8).instrument,'clap')
  assert.ok(recording('violin',72,.65).loop)
})

test('performance feel survives save, scales both hands and pedal, keeps triplets, resumes on a rest',()=>{
  const s=state()
  const abc='Q:96\nK:C\nV:top\n!ped!C ^F z2 !ped-up!z4 | Z | (3CDE z6 |\nV:low instrument=bass\nC,8 | Z | C,8 |'
  const result=command(s,'write',{abc,title:'Timing probe',swing:1,tempo:120,touch:.5})
  assert.match(result,/Outside key.*F#4 bar 1/)
  command(s,'save')
  const restored=JSON.parse(JSON.stringify(s))
  const d=restored.songbook.drafts.Leo,a=arrangement(d)
  assert.equal(a.length,6)
  const notes=a.notes.filter(q=>q[5]==='top')
  assert.ok(Math.abs(notes[1][0]-1/3)<.001)
  assert.ok(Math.abs(notes[0][2]+notes[0][6].pedal-1)<.001)
  assert.ok(Math.abs(notes[3][0]-4-1/6)<.001)
  assert.equal(notes[0][3],.34)
  command(restored,'studio',{bar:2})
  assert.equal(restored.tune.length,4)
  restored.time=restored.tune.at+.2
  assert.match(hearing(restored),/bar 2 of 3.*rest/)
  restored.time+=4
  stepBand(restored)
  assert.match(hearing(restored),/Quiet.*Ends on/)
  assert.throws(()=>command(s,'studio',{bar:4}),/start bar/)
  assert.throws(()=>command(s,'write',{abc,touch:NaN}),/touch/)
})

test('recorded instruments use the studio and independent voice faders',()=>{
  const s=state()
  command(s,'write',{abc:'V:A instrument=flute\nC8 |\nV:B instrument=flute\nE8 |'})
  assert.throws(()=>command(s,'play'),/studio/)
  command(s,'studio')
  s.time=s.tune.at+.1
  command(s,'mix',{instrument:'flute',voice:'A',level:0})
  assert.equal(levelOf(s.musicLevels,s.tune.notes[0]),0)
  assert.doesNotMatch(hearing(s),/C4/)
  assert.match(hearing(s),/E4/)
  command(s,'mix',{instrument:'flute',level:0})
  assert.match(hearing(s),/rest/)
})

import {playOn} from '../web/band.js'
import {family,floorAt,perspective,wildlife} from '../web/worldsound.js'
import {performPart,fromBar} from '../web/performance.js'
import {parseABC} from '../web/notes.js'

test('keyboard recording, overdub, independent level, version round trip and speaker locations',()=>{
  const s=state(),host=(a,q)=>command(s,a,q,'You')
  const key=(midi,velocity)=>host('key',{instrument:'piano',midi,velocity})
  host('record',{title:'Room test'})
  s.time=.12;key(69,.6)
  s.time=.55;key(69,0)
  host('stop');host('save')
  host('record',{overdub:true})
  s.time=s.tune.at+.32;key(60,.48)
  s.time+=.55;host('stop')
  assert.equal(s.desk.doc.notes.length,2)
  assert.equal(s.desk.doc.notes[1][5],'take-2')
  assert.equal(s.desk.doc.notes[1][2],.55)
  host('mix',{instrument:'piano',voice:'take-2',level:.47})
  host('save')
  assert.equal(s.songbook.songs[0].versions.length,2)
  const loaded=JSON.parse(JSON.stringify(s))
  loaded.musicLevels={}
  playOn(loaded,'Leo','Room test','phone')
  assert.equal(loaded.tune.device,'phone')
  assert.equal(loaded.tune.notes.length,2)
  assert.equal(loaded.musicLevels['piano/take-2'],.47)
  assert.throws(()=>playOn(loaded,'Leo','Room test','radio'),/Switch on/)
  loaded.things=[{id:'box',on:true,parts:[{kind:'speaker'}]}]
  playOn(loaded,'Leo','Room test','radio','box')
  assert.equal(loaded.tune.radio,'box')
  loaded.things[0].on=false
  stepBand(loaded)
  assert.ok(loaded.tune.over)
  command(loaded,'open',{title:'Room test',version:1})
  assert.equal(arrangement(loaded.songbook.drafts.Leo).notes.length,1)
})
test('freezing and layering ABC leaves saved source intact, bar crossings carry offsets',()=>{
  const s=state()
  command(s,'write',{abc:'K:Am\nA8- | A4 z4 |',title:'Held'})
  command(s,'save');command(s,'record')
  command(s,'layer',{abc:'Z | E8 |',instrument:'cello',voice:'bow'})
  command(s,'save')
  assert.equal(s.songbook.songs[0].versions[0].parts[0].abc,'K:Am\nA8- | A4 z4 |')
  const q=fromBar(arrangement(s.songbook.drafts.Leo),2)
  assert.equal(q.notes.length,2)
  assert.equal(q.notes.find(n=>n[4]==='piano')[6].seek,2.5)
  assert.equal(q.notes.find(n=>n[4]==='cello')[5],'bow')
})
test('swing differs from triplets in another voice, incompatible joins are explicit, pause is quiet',()=>{
  const q=performPart(parseABC('Q:120\nV:A\n(3CDE z6 |\nV:B\nC E z6 |'),{swing:1})
  assert.ok(Math.abs(q.notes.find(n=>n[5]==='B'&&n[1]===64)[0]-1/3)<.001)
  const s=state()
  command(s,'play',{abc:'C8 | Z |',swing:1})
  s.time=s.tune.at+.1
  assert.throws(()=>command(s,'join',{abc:'C8',instrument:'clap'},'Nia'),/swing/)
  s.paused=true;assert.match(hearing(s),/Quiet/)
})
test('surface, glass, weather and proximity respond to actual state',()=>{
  assert.equal(family({base:'brass'}),'metal')
  assert.equal(floorAt({}, {x:-3.1,z:3.1}),'fabric')
  assert.equal(floorAt({blocks:{'2,0,2':['glass']}},{x:1,y:.5,z:1}),'glass')
  assert.equal(floorAt({sky:{weather:'snow'}},{x:12,z:8}),'snow')
  const sheltered=perspective({x:0,z:9},{x:0,z:5})
  assert.ok(sheltered.hz<2000&&sheltered.gain<perspective({x:0,z:9},{x:0,z:13}).gain)
  assert.ok(perspective({x:1,z:9},{x:0,z:5},null,true).hz>sheltered.hz)
  assert.equal(wildlife(1,'clear'),'crickets')
  assert.equal(wildlife(9,'rain'),'')
  assert.equal(wildlife(7,'clear'),'songbird')
})

test('a lazy key shares its download and a failed pack can recover after backoff',async t=>{
  let count=0
  const ac={currentTime:0,async decodeAudioData(data){return {length:data.byteLength,numberOfChannels:1}}}
  const row={file:'test.bin',offset:0,size:8}
  t.mock.method(console,'warn',()=>{})
  t.mock.method(globalThis,'fetch',async()=>({ok:++count>1,status:503,arrayBuffer:async()=>new ArrayBuffer(8)}))
  const bank=sampler(ac)
  assert.equal(count,0)
  const result=bank.request(row)
  assert.equal(result,bank.request(row))
  assert.equal(await result,undefined)
  assert.equal(bank.request(row),undefined)
  assert.equal(count,1)
  ac.currentTime=9
  assert.equal((await bank.request(row)).length,8)
  assert.equal(count,2)
  assert.deepEqual(bank.stats().failed,[])
  assert.equal(bank.stats().keys,1)
})
test('driven vehicles have an engine sound, a bicycle has none',async()=>{
  const {hasEngine}=await import('../web/worldsound.js'),{models}=await import('../web/vehicle.js')
  for(const kind in models)assert.equal(hasEngine({vehicle:kind,rider:'Leo'}),kind!=='bicycle')
  assert.equal(hasEngine({kind:'car'}),true);assert.equal(hasEngine({parts:[]}),false)
})
