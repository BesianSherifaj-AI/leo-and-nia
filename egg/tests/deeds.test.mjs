// What a resident reads about their own doing: measured, true, and gone as soon as it is no longer so.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {deeds,track,spoke,inARow,closeBy,openAsks} from '../web/deeds.js'
import {indoors} from '../web/agent.js'
import {createRecorder} from '../web/recorder.js'
import {evening} from './lab/turn_contexts.mjs'

const room=()=>{const s=createWorld();s.time=100;track(s,'Leo');track(s,'Nia');return s}
const later=(s,seconds,n='Leo')=>{s.time+=seconds;track(s,n)}

test('a body that stays on its spot reads for how long, and one that leaves does not',()=>{
  const s=room()
  later(s,30);assert.deepEqual(deeds(s,'Leo'),[])
  later(s,40);assert.match(deeds(s,'Leo').join(' '),/on the same spot for 70 seconds/)
  s.people.Leo.x+=2;later(s,1);assert.deepEqual(deeds(s,'Leo'),[])
})

test('a place they spoke of stays open until the body has been there',()=>{
  const s=room(),[x,z]=indoors.telescope
  spoke(s,'Leo','I might go and look through the telescope.');later(s,10)
  spoke(s,'Leo','The telescope, really. I should go instead of talking.');later(s,10)
  assert.match(deeds(s,'Leo').join(' '),/You spoke of the telescope 2 times in the last 20 seconds and have not been there since\./)
  assert.deepEqual(deeds(s,'Nia'),[],'it is nobody else’s fact')
  Object.assign(s.people.Leo,{x:x-1,z});later(s,5)
  assert.doesNotMatch(deeds(s,'Leo').join(' '),/telescope/)
  spoke(s,'Leo','My chest hurts a little.');later(s,20)
  assert.doesNotMatch(deeds(s,'Leo').join(' '),/chest/,'a body part is no place')
  spoke(s,'Leo','What a good telescope.');later(s,20)
  assert.doesNotMatch(deeds(s,'Leo').join(' '),/telescope/,'who stands there has nothing open')
  Object.assign(s.people.Leo,{x:0,z:0});spoke(s,'Leo','I was pianoing about telescopes.');later(s,20)
  assert.deepEqual(deeds(s,'Leo'),[],'a part of another word names no place')
})

test('the same step with the same result is counted, a new result ends the count',()=>{
  const s=room(),m=s.minds.Leo,look=result=>{m.practice.push({at:s.time,op:'scope',ok:true,result});m.results=(m.results||0)+1}
  look('Saw the Pleiades.');look('Saw the Pleiades.')
  assert.deepEqual(deeds(s,'Leo'),[])
  look('Saw the Pleiades.')
  assert.match(deeds(s,'Leo')[0],/^Your last 3 body steps were the same one with the same result: scope, Saw the Pleiades\./)
  look('Saw Venus.');assert.deepEqual(deeds(s,'Leo'),[])
  for(let i=0;i<4;i++)look('Saw Mars.')
  m.privateThrough=m.results
  assert.deepEqual(deeds(s,'Leo'),[],'private steps stay private')
})

test('no fact tells them what to do',()=>{
  const s=room();spoke(s,'Leo','The pond.')
  for(let i=0;i<4;i++)s.minds.Leo.practice.push({at:s.time,op:'face',ok:true,result:'Looked'})
  later(s,90)
  const text=deeds(s,'Leo').join(' ')
  assert.equal(deeds(s,'Leo').length,3)
  assert.doesNotMatch(text,/\b(?:should|must|try|go to|choose|better|instead|please)\b/i)
})

test('equal neighbours become one row with their number',()=>{
  assert.deepEqual(inARow(['a','a','b','a']),['a (2 times in a row, the same each time)','b','a'])
  assert.deepEqual(inARow(undefined),[])
  const at=(az,what)=>'- look: Direction west ('+az+'°), 37° high, field 8° wide. You really see: '+what
  assert.equal(inARow([at(359,'the Pleiades'),at(0,'the Pleiades'),at(2,'the Pleiades')]).length,1,'the sky turned a little')
  assert.equal(inARow([at(260,'nothing'),at(290,'nothing')]).length,2,'another direction is another look')
  assert.equal(inARow([at(260,'Venus'),at(260,'Mars')]).length,2)
})

test('what is close is measured from the body',()=>{
  const s=room(),[x,z]=indoors.telescope
  Object.assign(s.people.Leo,{x:x-1,z})
  assert.equal(closeBy(s,'Leo',['stargaze','music'],k=>k).steps.stargaze,1)
  s.minds.Leo.asks=[];s.minds.Leo.asks.push({from:'Nia',at:s.time,text:'Look with me?'})
  assert.deepEqual(openAsks(s,'Leo'),['Nia: Look with me?'])
  Object.assign(s.people.Leo,{x:30,z:0})
  assert.deepEqual(closeBy(s,'Leo',['stargaze']),{things:[],steps:{}})
  // Out on the land a thing in view at the feet counts as well.
  const p=s.people.Leo
  Object.assign(p,{yaw:Math.PI/2,pitch:-.7});Object.assign(s.items.cube,{x:31.8,z:0,y:p.y+.2})
  assert.match(closeBy(s,'Leo',['stargaze']).things.join(),/cube 1\.8 m/)
})

test('at the telescope the next question holds every earlier look',async()=>{
  const {seen}=await evening({seconds:60,answers:{
    choose:c=>c.name==='Leo'&&c.options.includes('telescope')?{do:'telescope'}:{do:'nothing',minutes:20},
    sky:(c,i)=>({look:c.up[0],fov:8,then:i>4?'leave':'look'})}})
  const sky=seen.filter(q=>q.kind==='sky').map(q=>q.c.done).slice(0,5)
  assert.deepEqual(sky[0],[])
  assert.equal(sky.length,5)
  for(const rows of sky.slice(1))assert.ok(rows.length,'a look is missing from the next question')
  assert.match(sky[4].join('\n'),/times in a row, the same each time/)
  const free=seen.find(q=>q.kind==='choose').c
  assert.ok(Number.isFinite(free.closeBy.steps.telescope))
  assert.ok(seen.some(q=>q.kind==='choose'&&q.c.closeBy.things.some(t=>/^(apple|orange|block|cube) \d/.test(t))),'the things on the table in view are named')
})

test('the black box counts the words of a question, not the bytes of its picture',async()=>{
  const rows=[],box=createRecorder(async(_,d)=>{rows.push(...d.rows)},()=>({time:1}))
  box.questionStart(1,'Leo','choose',{where:'here',image:'data:image/jpeg;base64,'+'A'.repeat(90000)})
  await box.close()
  assert.ok(rows.find(r=>r.phase==='start').promptChars<100)
})
