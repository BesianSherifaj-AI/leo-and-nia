import test from 'node:test'
import assert from 'node:assert/strict'
import {upgradeMind,storyRow,archiveBatch,archiveAck,reviewDue,finishReview,forgetMemory,STORY_ROWS} from '../web/keep.js'
import {turnPage} from '../web/mind.js'

test('legacy and damaged memory state upgrades without dropping old rows',()=>{
  const m={story:['09:00 old row','09:01 next row'],rowTimes:'bad',archivePending:'bad',today:'bad',long:null}
  upgradeMind(m)
  assert.deepEqual(m.story,['09:00 old row','09:01 next row'])
  assert.deepEqual(m.rowTimes,[null,null])
  assert.deepEqual(m.archivePending,[])
  assert.deepEqual(m.today,[])
  assert.equal(m.long.length,0)
})

test('repeat rows update in place and report the measured count and time span',()=>{
  const m={story:[],reviewAt:1000}
  storyRow(m,'We planned a dawn walk by the pond.',0,'Monday','14:00')
  storyRow(m,'We planned a dawn walk by the pond.',60,'Monday','14:01')
  storyRow(m,'We planned a dawn walk by the pond.',120,'Monday','14:02')
  storyRow(m,'We planned a dawn walk by the pond.',180,'Monday','14:03')
  assert.equal(m.story.length,2)
  assert.match(m.story[1],/\(x4, last 14:03\)/)
  assert.match(m.repeatFacts[0].text,/4 times in 3 minutes/)
})

test('40,000 fast events stay bounded while old rows drain in finite batches',()=>{
  const m={story:[],reviewAt:1}
  let archived=0
  for(let i=0;i<40000;i++){
    storyRow(m,`Measured event number unique${i} completed at station ${i % 97}.`,i*2,'Day 60','08:00')
    if(m.archivePending.length>=80){const batch=archiveBatch(m);archived+=batch.length;archiveAck(m,batch.length)}
  }
  while(m.archivePending.length){const batch=archiveBatch(m);archived+=batch.length;archiveAck(m,batch.length)}
  assert.equal(m.story.length,STORY_ROWS)
  assert.equal(m.archivePending.length,0)
  assert.ok(archived>39800)
  assert.ok(JSON.stringify(m).length<50000)
})

test('page turns queue exact rows before removing them',()=>{
  const m={story:['08:00 one','08:01 two','08:02 three'],rowTimes:[1,2,3],rowFirstTimes:[1,2,3]}
  turnPage(m,2,'A short saved chapter.')
  assert.deepEqual(m.story,['08:02 three'])
  assert.deepEqual(m.archivePending.map(q=>q.text),['08:00 one','08:01 two'])
  assert.equal(m.past,'A short saved chapter.')
})

test('sleep and 90 real minutes schedule one quiet review, then keep/change/forget',()=>{
  const start=100000,m={story:[],reviewAt:start}
  storyRow(m,'I visited the pond.',1,'Monday','09:00')
  assert.equal(reviewDue(m,'Monday',start+90*60*1000-1,false),false)
  assert.equal(reviewDue(m,'Monday',start+90*60*1000,false),true)
  assert.equal(reviewDue(m,'Monday',start+90*60*1000,true),false)
  finishReview(m,'Monday',{keep:['I liked the quiet pond.'],change:['I learned the pond is shallow.'],letGo:['I guessed the water was deep.']},start+90*60*1000)
  assert.equal(m.reviewPending,false)
  assert.deepEqual(m.today,['I liked the quiet pond.'])
  assert.equal(m.long[0].text,'I learned the pond is shallow.')
  assert.equal(reviewDue(m,'Monday',start+91*60*1000,true),false)
  assert.equal(reviewDue(m,'Tuesday',start+91*60*1000,true),true)
  assert.ok(forgetMemory(m,'pond')>=2)
  assert.equal(m.today.length,0)
  assert.equal(m.long.length,0)
})
