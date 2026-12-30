// Fictional room. All words and choices come from explicit fixture replies.
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {bodyRecord} from '../web/mind.js'
import {roomFor,floor,heardName,passFloor,joinTalk} from '../web/conversation.js'
import {finishDoing,next} from '../web/agenda.js'

function rig(reply){
  const s=createWorld(),calls=[],clips=[],tones=[],gestures=[]
  s.settings={auto:false,manner:'order'}
  const life=createLife(s,{ready:()=>true,demo:()=>false,model:()=>({ready:true,room:16000,sees:false}),
    brain:async(k,c,early)=>{calls.push([k,c]);return reply(k,c,early)},picture:()=>null,eyes:()=>null,engaged:()=>false,
    speak:(r,tone)=>{clips.push(r.text);tones.push(tone);return {timeline:{seconds:1.8,words:[0]}}},
    playCues:(s,n,cues,voice)=>gestures.push([voice.text,cues.map(q=>q.at)]),changed(){}})
  const run=async(seconds,until=()=>false)=>{
    for(let i=0;i<seconds*20&&!until();i++){tick(s,.05);life.step(.05);await null;await null}
  }
  return {s,calls,clips,life,run,tones,gestures}
}
{
  const {s,life,run,calls}=rig((kind,c)=>{
    if(kind!=='act')return {mode:'pass'}
    return c.considered?{steps:[],then:'stop'}:{mode:'attend',edits:[{slot:0,text:'Check the roof'}]}
  })
  life.order('Leo',{text:'Inspect the roof',steps:[],fin:false})
  await run(1)
  const acts=calls.filter(([k])=>k==='act')
  assert.equal(acts.length,2)
  assert.equal(acts[1][1].attention.working[0],'Check the roof')
  assert.equal(s.minds.Leo.working[0],'Check the roof')
}
{
  const room={members:['Leo','Nia']}
  for(const seconds of [3,6,12,24,30,30]){
    passFloor(room,floor(room),{},0)
    assert.equal(room.pause,seconds)
  }
  passFloor(room,'Leo',{say:'Rain.'},0)
  assert.equal(room.pause,0)
  passFloor(room,'Nia',{},0)
  assert.equal(room.pause,3)
}
{
  const turns=[]
  const {s,run}=rig((kind,c,first)=>{
    if(kind!=='line')return {mode:'pass'}
    turns.push(c.name)
    if(turns.length===1){first('Once.');throw Error('Bad tail')}
    return {say:'I heard that.',then:'finished'}
  })
  s.minds.Leo.doing={kind:'talk',mine:true,with:'Nia',at:s.time,idea:'rain'}
  s.minds.Nia.doing={kind:'talk',mine:true,with:'Leo',at:s.time,guest:true}
  await run(10)
  assert.deepEqual(turns,['Leo','Nia'])
}
{
  const turns=[]
  const {s,run}=rig((kind,c)=>{
    if(kind!=='line')return {mode:'pass'}
    turns.push(c.name)
    return turns.length===1?{say:'Do you hear it?',mode:'attend'}:{say:'Rain.',then:'finished'}
  })
  s.minds.Leo.doing={kind:'talk',mine:true,with:'Nia',at:s.time,idea:'rain'}
  s.minds.Nia.doing={kind:'talk',mine:true,with:'Leo',at:s.time,guest:true}
  await run(10)
  assert.deepEqual(turns,['Leo','Nia'])
}
{
  const turns=[]
  const {s,life,run}=rig((kind,c)=>{
    if(kind!=='line')return {mode:'pass'}
    turns.push(c.name)
    return [{say:'Rain?'},{mode:'pass'},{edits:[{focus:''}]},{mode:'decline'},{then:'finished'},{then:'finished'}][turns.length-1]
  })
  for(const name of ['Mia','Ari'])god(s,life).add({name,persona:'Visitor'})
  s.minds.Leo.doing={kind:'talk',mine:true,with:'Nia',at:s.time,idea:'rain'}
  s.minds.Nia.doing={kind:'talk',mine:true,with:'Leo',at:s.time,guest:true}
  for(const name of ['Mia','Ari'])assert.ok(joinTalk(s,name,roomFor(s,'Leo'),false))
  await run(10)
  assert.deepEqual(turns,['Leo','Nia','Mia','Ari','Leo','Nia'])
  assert.ok(Object.values(s.minds).every(m=>!m.doing))
}
{
  const {s,life,run,calls}=rig(k=>k==='hear'?{kind:'order',task:'short',steps:[{do:'start',activity:'rest',minutes:1}],finished:false}:{steps:[],then:'finished'})
  life.tell('Leo','Watch this.')
  assert.match(bodyRecord(s,'Leo'),/Watch this.*body results: none/)
  life.hear('Leo','Room','Rest for a minute and check the time.','Leo')
  await run(4)
  assert.equal(s.minds.Leo.doing.seconds,60)
  await run(67)
  assert.equal(calls.find(([k])=>k==='act')[1].instruction,'Rest for a minute and check the time.')
  life.order('Leo',{text:'jump',steps:[{do:'jump',times:1}],fin:true})
  await run(5)
  assert.match(bodyRecord(s,'Leo'),/jump/)
  assert.equal(bodyRecord(JSON.parse(JSON.stringify(s)),'Leo'),bodyRecord(s,'Leo'))
}
{
  const guests=['Mia','Ari','Bea','Cal'],turns=[],audible=[],counts=[]
  const {s,life,run,calls,clips}=rig((kind,c)=>{
    if(kind==='asked')return {answer:'yes, now',cutIn:c.talk}
    if(kind==='line'){
      const i=turns.length
      counts.push(c.members.length);turns.push(c.name);audible.push(s.caption?.who)
      if(i===1)assert.deepEqual(c.conversation,['Leo → Nia: First?'])
      if(i===7)assert.ok(c.talkNotes.some(l=>l.includes('First?')))
      if(i===8)assert.equal(c.invitees.length,0)
      if(i>=1&&i<=4)return {invite:guests[i-1],say:'turn '+i,then:'keep talking'}
      if(!i)return {to:'Nia',say:'First?',keep:'question',then:'keep talking',nextStep:'Revisit this tomorrow'}
      return {say:i===10||i>=20?'':'turn '+i,then:i>=19?'finished':'keep talking',pause:1}
    }
    if(kind==='memo')return {keep:''}
    return {mode:'pass'}
  })
  const host=god(s,life)
  for(const name of guests)host.add({name,persona:'Visitor'})
  for(const [i,n] of Object.keys(s.minds).entries())Object.assign(s.people[n],{x:(i%3-1)*1.05,z:1+Math.floor(i/3)})
  life.order('Leo',{text:'talk',steps:[{do:'start',activity:'talk',together:'Nia',idea:'garden'}],fin:true})
  await run(80)
  assert.equal(turns.length,24,JSON.stringify({turns,counts,errors:Object.values(s.minds).map(m=>m.error)}))
  assert.deepEqual(counts.slice(19),[6,5,4,3,2])
  assert.deepEqual(turns.slice(0,6),['Leo','Nia',...guests])
  assert.equal(Math.max(...counts),6)
  assert.equal(audible[1],'Leo')
  assert.equal(clips.length,19)
  assert.equal(s.minds.Leo.nextStep,'Revisit this tomorrow')
  assert.equal(s.minds.Mia.dialogue.some(l=>l.text==='First?'),false)
  assert.ok(Object.keys(s.minds).every(n=>!roomFor(s,n)&&!s.minds[n].doing))
  assert.equal(calls.filter(([k])=>k==='asked').length,5)
}
{
  const {s,life,run}=rig(()=>({steps:[],then:'finished',unmeasured:true}))
  life.order('Leo',{text:'inspect',steps:[],fin:false})
  await run(3)
  assert.equal(s.minds.Leo.tasks.at(-1).result,'closed without a measured result')
  assert.match(s.minds.Leo.story.join(' '),/closed without a measured result/)
}
{
  const {s,life}=rig(()=>assert.fail('No model calls needed'))
  for(const name of ['Mia','Ari'])god(s,life).add({name,persona:'Visitor'})
  const host=s.minds.Leo.doing={kind:'talk',mine:true,with:'Nia',idea:'rain',lines:[{who:'Leo',text:'Wet.'}],must:true}
  s.minds.Nia.doing={kind:'talk',mine:true,with:'Leo',guest:true}
  const room=roomFor(s,'Leo')
  for(const name of ['Mia','Ari'])assert.ok(joinTalk(s,name,room,false))
  passFloor(room,'Leo',{listen:0,cutIn:true,pause:30},s.time)
  assert.equal(room.pause,0)
  passFloor(room,'Nia',{listen:8},s.time)
  passFloor(room,'Mia',{listen:0},s.time)
  passFloor(room,'Ari',{listen:0},s.time)
  assert.equal(floor(room,s.time+7),undefined)
  assert.equal(floor(room,s.time+8),'Nia')
  heardName(room,'Leo','Cleopatra?')
  assert.equal(floor(room,s.time+8),'Nia')
  heardName(room,'Leo','And LEO?')
  assert.equal(floor(room,s.time+8),'Leo')
  passFloor(room,'Leo',{to:'Mia',then:'finished'},s.time)
  assert.ok(next(s,'Leo').done)
  finishDoing(s,'Leo')
  const second=roomFor(s,'Ari')
  assert.equal(second,s.minds.Nia.doing)
  assert.equal(second.id,host.id)
  assert.equal(second.idea,'rain')
  assert.deepEqual(second.lines,host.lines)
  assert.ok(!second.must&&!second.guest)
  assert.equal(floor(second,s.time),'Mia')
  passFloor(second,'Mia',{then:'finished'},s.time)
  finishDoing(s,'Mia')
  assert.deepEqual(second.members,['Nia','Ari'])
  passFloor(second,'Ari',{pause:23},s.time)
  assert.equal(second.pause,23)
  finishDoing(s,'Nia')
  assert.ok(!s.minds.Ari.doing)
}
{
  let finish
  const {s,life,run}=rig((kind,c)=>{
    if(kind==='line'&&c.name==='Nia'&&!finish)return new Promise(resolve=>{finish=resolve})
    return {listen:0,then:'keep talking'}
  })
  for(const name of ['Mia','Ari'])god(s,life).add({name,persona:'Visitor'})
  s.minds.Leo.doing={kind:'talk',mine:true,with:'Nia',at:s.time,idea:'rain',to:'Nia'}
  s.minds.Nia.doing={kind:'talk',mine:true,with:'Leo',at:s.time,guest:true}
  const room=roomFor(s,'Leo')
  for(const name of ['Mia','Ari'])assert.ok(joinTalk(s,name,room,false))
  await run(1)
  assert.ok(finish)
  life.stop('Leo')
  finish({say:'It stopped.',then:'keep talking',to:'Ari'})
  await run(3)
  const kept=roomFor(s,'Mia')
  assert.equal(kept.id,room.id)
  assert.deepEqual(kept.members,['Nia','Mia','Ari'])
  assert.ok(kept.lines.some(l=>l.who==='Nia'&&l.text==='It stopped.'))
}
{
  const turns=[]
  const {s,life,run}=rig((kind,c)=>{
    if(kind!=='line')return {mode:'pass'}
    turns.push(c.name)
    if(turns.length===1)return {mode:'later',seconds:12}
    if(turns.length===2)return {listen:0,cutIn:true,then:'keep talking'}
    if(turns.length===3)return {say:'Nia, did you hear the rain?',listen:0,then:'keep talking'}
    return {listen:0,then:'keep talking'}
  })
  god(s,life).add({name:'Mia',persona:'Visitor'})
  for(const [i,n] of ['Leo','Nia','Mia'].entries())Object.assign(s.people[n],{x:i-1,z:1})
  s.minds.Leo.doing={kind:'talk',mine:true,with:'Nia',at:s.time,idea:'rain'}
  s.minds.Nia.doing={kind:'talk',mine:true,with:'Leo',at:s.time,guest:true}
  assert.ok(joinTalk(s,'Mia',roomFor(s,'Leo'),false))
  await run(7)
  assert.deepEqual(turns,['Leo','Nia','Mia','Nia'])
  await run(8)
  assert.deepEqual(turns,['Leo','Nia','Mia','Nia','Leo'])
  await run(4)
  assert.equal(turns.length,5)
  life.tell('Leo','Mia?')
  await run(2)
  assert.equal(turns.at(-1),'Mia')
}
{
  const cue=at=>({at,after:0,seconds:.6,moves:[{name:'brows up',level:.5}],look:[],right:[],left:[]})
  const {life,run,clips,tones,gestures}=rig((k,c,first)=>{
    first({text:'Mirë je?',express:[cue('start')],tone:[{pitch:4}]})
    return {say:'Mirë je? Po, mirë.',express:[cue('start'),cue(4)],tone:[{pitch:4},{at:3,ms:300}],
      continuation:{express:[cue(2)],tone:[{at:1,ms:300}]}}
  })
  life.converse('Leo','Room','Hello')
  await run(5)
  assert.deepEqual(clips,['Mirë je?','Po, mirë.'])
  assert.deepEqual(gestures,[['Mirë je?',['start']],['Po, mirë.',[2]]])
  assert.deepEqual(tones,[[{pitch:4}],[{at:1,ms:300}]])
}
console.log('20 turns plus 4 departures, 6 consenting participants, 19 clips, fail 0')
{
  let finish,preview
  const {life,run,clips,s}=rig((k,c,first)=>new Promise(resolve=>{finish=resolve;preview=first}))
  life.converse('Leo','Room','How was it?')
  await run(.2)
  preview('The roof held.')
  assert.equal(s.caption.text,'The roof held.')
  preview('The roof held.')
  finish({say:'The roof held. What now?'})
  await run(4)
  assert.deepEqual(clips,['The roof held.','What now?'])
  life.converse('Leo','Room','Anything more?')
  await run(.2)
  life.stop('Leo')
  preview('Stale.')
  finish({say:'Stale.'})
  await run(1)
  assert.equal(clips.length,2)
  life.converse('Leo','Leo','Private?')
  await run(.2)
  preview('Private.')
  finish({say:'Private.'})
  await run(1)
  assert.equal(clips.length,2)
  assert.equal(s.chat.at(-1).channel,'Leo')
}
{
  const problem='That answer was unclear. Nothing was done.'
  const {s,life,run,clips}=rig(()=>({mode:'pass',problem}))
  life.hear('Leo','Room','Check the board.','Leo')
  // An order rests only after the third unclear answer.
  await run(8)
  assert.equal(s.minds.Leo.error,problem)
  assert.ok(s.minds.Leo.tasks.some(row=>row.result?.includes(problem)))
  assert.deepEqual(clips,[])
  assert.ok(!s.chat.some(row=>row.text.includes(problem)))
}
{
  const words='Which file did you mean?'
  const {life,run,calls,clips}=rig((kind,c)=>kind!=='code'?{mode:'pass'}:
    c.told?{do:'leave'}:{mode:'attend',say:words})
  life.direct('Leo',{kind:'computer',host:true})
  await run(40,()=>calls.filter(([k])=>k==='code').length>=2)
  const desk=calls.filter(([k])=>k==='code')
  assert.equal(desk.length,2)
  assert.equal(desk[1][1].told,words)
  assert.match(desk[1][1].feedback,/Nothing ran/)
  assert.doesNotMatch(desk[1][1].feedback,/private words/)
  assert.deepEqual(clips,[words])
}
