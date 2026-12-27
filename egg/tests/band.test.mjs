import test from 'node:test'
import assert from 'node:assert/strict'
import {musicCommand,musicContext,musicDoc,stepBand,hearing,soundNote,arrangement} from '../web/band.js'
import {songBeat,nowPlaying} from '../web/stagebeat.js'
import {createWorld} from '../web/engine.js'
import {goalFor} from '../web/life.js'
import {mind,rig} from './life-rig.js'

function session(){
  const s={serial:0,time:0,people:{Leo:{x:-4.78,y:0,z:.9,yaw:-Math.PI/2},Nia:{x:0,y:0,z:0,yaw:0}}}
  const act=n=>(action,fields)=>musicCommand(s,n,{action,...fields})
  return {s,l:act('Leo'),n:act('Nia'),host:act('You')}
}
const abc='T:Unit score\nQ:120\nK:C\n"C"[CEG]2 z6 | Z |'
test('draft editing is atomic, versions are immutable, new authors retain credit',()=>{
  const {s,l,n}=session()
  assert.equal(hearing(s),'Quiet.')
  assert.match(l('write',{abc}),/2 bars/)
  assert.equal(s.tune,undefined)
  assert.throws(()=>l('edit',{abc:'C10'}),/beats/)
  assert.equal(musicContext(s,'Leo').music.draft.abc,abc)
  l('save')
  n('open',{title:'Unit score'})
  n('voice',{voice:'low',abc:'C,4 z4 | Z',instrument:'bass'})
  n('save')
  assert.throws(()=>l('save'),/latest version/)
  const saved=JSON.parse(JSON.stringify(s.songbook.songs[0]))
  assert.equal(saved.versions[0].parts[0].abc,abc)
  assert.equal(saved.author,'Leo')
  assert.equal(saved.versions[1].by,'Nia')
  l('open',{title:saved.title,version:1})
  assert.equal(arrangement(s.songbook.drafts.Leo).notes.length,3)
  assert.equal(arrangement(s.songbook.drafts.Nia).notes.length,4)
  n('studio')
  assert.equal(s.desk.doc.notes[0][4],'bass')
  assert.equal(s.desk.doc.playing,true)
  assert.match(nowPlaying(s),/Unit score.*Leo/)
})
test('count-in, phase-locked join, partial stop, next turn and end',()=>{
  const {s,l,n,host}=session()
  l('play',{abc,count:2})
  const at=s.tune.at
  assert.equal(at,1.18)
  assert.equal(s.tune.notes[0][0],-1)
  s.time=at+.1
  stepBand(s)
  assert.ok(s.people.Leo.hand||s.people.Leo.left)
  assert.match(n('listen'),/bar 1 of 2/)
  assert.match(n('listen'),/sounding C/)
  assert.throws(()=>n('join',{abc:'Q:90\nZ|C8',instrument:'voice'}),/Match/)
  assert.throws(()=>n('join',{abc:'Q:120\nC8',instrument:'piano'}),/in use/)
  n('join',{abc:'Q:120\nC8',instrument:'clap'})
  assert.equal(s.tune.at,at)
  assert.equal(s.tune.notes.at(-1)[0],2)
  assert.equal(s.tune.notes.at(-1)[6].by,'Nia')
  assert.deepEqual(s.tune.players,['Leo','Nia'])
  n('stop')
  assert.equal(s.tune.over,undefined)
  assert.deepEqual(s.tune.players,['Leo'])
  const end=s.tune.length
  n('turn',{abc:'Q:80\nD8',title:'Second part',instrument:'voice'})
  s.time=at+end+.1
  assert.equal(songBeat(s).bpm,80)
  assert.match(nowPlaying(s),/Second part/)
  s.time=at+s.tune.length
  stepBand(s)
  assert.equal(s.tune.over,true)
  assert.equal(nowPlaying(s),'')
  assert.match(host('stop'),/quiet/)
})
test('named sounds travel with a saved block note, mix changes reach the screen',()=>{
  const {s,l,n}=session()
  l('sound',{sound:'Glass',controls:{wave:'sine',brightness:'warm'}})
  assert.throws(()=>n('sound',{sound:'Glass'}),/owns/)
  const shot=soundNote(s,'Glass',60)
  l('studio',{abc,instrument:'synth',sound:'Glass'})
  assert.deepEqual(s.tune.notes[0][6].patch,shot.patch)
  l('mix',{instrument:'synth',level:0})
  assert.equal(musicDoc(s,'Leo').levels.synth,0)
  l('sound',{sound:'Glass',controls:{wave:'square'}})
  assert.equal(s.tune.notes[0][6].patch.wave,'sine')
  assert.throws(()=>n('mix',{instrument:'__proto__',level:.1}),/Choose/)
})
test('do not invent, transpose or silently simplify unplayable music',()=>{
  const {s,l,n}=session()
  l('take',{instrument:'guitar'})
  assert.throws(()=>n('take',{instrument:'guitar'}),/holding/)
  l('put',{instrument:'guitar'})
  assert.throws(()=>l('play',{abc:'C,,,8',instrument:'bass'}),/outside/)
  assert.equal(s.tune,undefined)
  l('write',{abc:'V:LH\n[C,ce]8'})
  assert.throws(()=>l('play'),/reach/)
  l('play',{simplify:true})
  assert.equal(s.tune.notes.length,1)
  assert.equal(arrangement(s.songbook.drafts.Leo).notes.length,3)
})
test('real activity path reports a bad bar, accepts a repair, plays and finishes',async()=>{
  const replies=[{action:'write',abc:'C10',then:'finished'},{action:'write',abc,title:'From the desk',then:'keep going'},
    {action:'save',then:'keep going'},{action:'studio',then:'finished'}]
  const m=mind({phrase:()=>replies.shift()})
  const {s,life,run}=rig({brain:m.brain})
  s.settings.auto=false
  life.direct('Leo',goalFor('music','',{host:true}))
  await run(40)
  const calls=m.asked.filter(([kind])=>kind==='phrase').map(([,q])=>q)
  assert.match(calls[1].done.join(' '),/5 beats of 4/)
  assert.equal(calls[2].music.draft.abc,abc)
  assert.equal(s.songbook.songs.length,1)
  assert.equal(s.tune?.title,'From the desk',JSON.stringify(calls.at(-1)?.done))
  assert.equal(s.tune.over,true)
})


test('two independently chosen music activities use the same beat and release their hands',async()=>{
  const m=mind({phrase:c=>c.name==='Leo'?
    {action:'play',abc:'Q:120\nK:C\nG8 | G8 | Z',title:'Held key',then:'finished'}:
    {action:'join',abc:'Q:120\nK:C\nC2 z6',instrument:'clap',then:'finished'}})
  const {s,life,run}=rig({brain:m.brain})
  s.settings.auto=false
  Object.assign(s.people.Leo,{x:-4.78,z:.9,yaw:-Math.PI/2})
  life.direct('Leo',goalFor('music','',{host:true}))
  await run(1)
  const at=s.tune?.at
  assert.ok(Number.isFinite(at))
  life.direct('Nia',goalFor('music','',{host:true}))
  await run(1)
  assert.equal(s.tune.at,at)
  assert.deepEqual(s.tune.players,['Leo','Nia'])
  assert.equal(s.tune.notes.find(q=>q[4]==='clap')[0],2)
  await run(6)
  assert.equal(s.tune.over,true)
  assert.ok(!s.people.Leo.motor.right.musicAim)
})

test('they hear their own piece before the next question about it, and a long one for 45 seconds',async()=>{
  const {musicTask,musicTurn}=await import('../web/band.js')
  for(const [tempo,bars,told] of [[120,2,/^You heard it to the end, 4 s\.$/],[24,12,/^You heard the first 45 s of 120 s, it is still playing\.$/]]){
    const s=createWorld(),a={kind:'music',log:[]},p=s.people.Leo
    Object.assign(p,{x:-5.22,z:-1.15});s.time=10
    musicTurn(s,'Leo',a,{action:'write',abc:'Q:'+tempo+'\nM:4/4\nL:1/4\nK:C\n'+'CEGE|'.repeat(bars),then:'keep going'})
    musicTurn(s,'Leo',a,{action:'studio',then:'keep going'})
    let asked=0
    for(let i=0;i<4000&&!asked;i++){if(musicTask(s,'Leo',a).need)asked=s.time;s.time+=.05}
    assert.match(a.log.at(-1),told)
    assert.ok(asked-s.tune.at>=Math.min(45,s.tune.length)-.1)
    assert.equal(musicTask(s,'Leo',a).need,'phrase');assert.equal(a.log.filter(t=>t.startsWith('You heard')).length,1,'told once')
    a.then='finished';s.time=s.tune.at+s.tune.length+1
    assert.equal(musicTask(s,'Leo',a).done,true)
    assert.match(a.told,/^It sounded to the end, \d+ s: \d+ bars, \d+ notes, piano\.$/)
  }
})
