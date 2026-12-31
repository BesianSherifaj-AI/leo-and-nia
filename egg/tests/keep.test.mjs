import test from 'node:test'
import assert from 'node:assert/strict'
import {upgradeMind,storyRow,archiveBatch,archiveAck,queueArchive,reviewDue,finishReview,failReview,forgetMemory,STORY_ROWS} from '../web/keep.js'
import {turnPage} from '../web/mind.js'

test('legacy and damaged memory state upgrades without dropping old rows',()=>{
  const m={story:['09:00 old row','09:01 next row'],rowTimes:'bad',archivePending:'bad',today:'bad',long:null}
  upgradeMind(m)
  assert.deepEqual(m.story,['09:00 old row','09:01 next row'])
  assert.deepEqual(m.rowTimes,[null,null])
  assert.deepEqual(m.archivePending,[])
  assert.deepEqual(m.today,['09:00 old row','09:01 next row'])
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

test('a stale newer row cannot hide a refreshed repeat',()=>{
  const m={story:[],reviewAt:1000},line='We planned a dawn walk by the pond.'
  storyRow(m,line,0,'Monday','14:00')
  storyRow(m,'The telescope lens is clean.',1,'Monday','14:00')
  storyRow(m,line,500,'Monday','14:08')
  storyRow(m,line,600,'Monday','14:10')
  assert.equal(m.story.length,3)
  assert.match(m.story[1],/\(x3, last 14:10\)/)
  assert.match(m.repeatFacts[0].text,/3 times in 10 minutes/)
})

test('repeats repair chained suffixes from saves and keep second-resolution timestamps',()=>{
  const m={story:['— Monday —','14:22:01 I walked by the pond. (x2, last 14:22:05) (x2, last 14:22:09)'],
    rowTimes:[null,109],rowFirstTimes:[null,101],day:'Monday'}
  storyRow(m,'I walked by the pond.',121,'Monday','14:22:21')
  assert.deepEqual(m.story,['— Monday —','14:22:01 I walked by the pond. (x4, last 14:22:21)'])
  assert.match(m.repeatFacts[0].text,/4 times/)
})

test('a failed review can retry that day without overwriting an unrelated memory',()=>{
  const m={story:[],reviewAt:1000,long:[{text:'The fox sleeps in the bushes.'},{text:'The pond water is deep.'}]}
  storyRow(m,'I guessed that the pond was deep.',1,'Monday','09:00:01')
  assert.equal(reviewDue(m,'Monday',2000,true),true)
  failReview(m,2000)
  assert.equal(reviewDue(m,'Monday',302000,true),true)
  finishReview(m,'Monday',{keep:['I guessed that the pond was deep.','The pond water is shallow.'],
    change:['The pond water is shallow.'],letGo:['I guessed that the pond was deep.']},302000)
  assert.deepEqual(m.today,['The pond water is shallow.'])
  assert.ok(m.long.some(q=>q.text==='The fox sleeps in the bushes.'))
  assert.ok(m.long.some(q=>q.text==='The pond water is shallow.'))
})

test('40,000 fast events stay bounded while old rows drain in finite batches',()=>{
  const m={story:[],reviewAt:1}
  let archived=0
  for(let i=0;i<40000;i++){
    const day=`Day ${Math.floor(i/667)+1}`
    storyRow(m,`Measured event number unique${i} completed at station ${i % 97}.`,i*2,day,'08:00')
    if(i%667===666&&reviewDue(m,day,1000+i*1000,true)){
      queueArchive(m,m.today)
      finishReview(m,day,{keep:[`I kept a note from ${day}.`]},1000+i*1000)
    }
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

test('private rows stay tagged through today, page turns, and archive handoff',()=>{
  const m={story:[],reviewAt:1}
  storyRow(m,'A public garden note.',1,'Monday','09:00')
  storyRow(m,'Private amber exchange.',2,'Monday','09:01',true)
  assert.equal(m.today.length,1)
  assert.deepEqual(m.rowPrivate,[false,false,true])
  turnPage(m,m.story.length,'')
  assert.ok(m.archivePending.some(row=>row.text.includes('Private amber')&&row.private))
})

test('sleep and 90 real minutes schedule one quiet review, then keep/change/forget',()=>{
  const start=100000,m={story:[],reviewAt:start}
  storyRow(m,'I visited the pond.',1,'Monday','09:00')
  assert.equal(reviewDue(m,'Monday',start+90*60*1000-1,false),false)
  assert.equal(reviewDue(m,'Monday',start+90*60*1000,false),true)
  assert.equal(reviewDue(m,'Monday',start+90*60*1000,true),false)
  finishReview(m,'Monday',{keep:['I liked the quiet pond.'],change:['I learned the pond is shallow.'],letGo:['I guessed the water was deep.'],
    pages:{self:'I visited the pond.',people:['Nia met me at the pond.'],places:['The pond is beside the garden.'],skills:['I can sketch the pond.']}},start+90*60*1000)
  assert.equal(m.reviewPending,false)
  assert.deepEqual(m.today,['I liked the quiet pond.'])
  assert.ok(m.archivePending.some(row=>row.text.includes('I visited the pond.')))
  assert.equal(m.long[0].text,'I learned the pond is shallow.')
  assert.equal(m.pages.people.length,1)
  assert.equal(reviewDue(m,'Monday',start+91*60*1000,true),false)
  assert.equal(reviewDue(m,'Tuesday',start+91*60*1000,true),true)
  assert.ok(forgetMemory(m,'pond')>=2)
  assert.equal(m.today.length,0)
  assert.equal(m.long.length,0)
  assert.equal(m.pages.people.length,0)
})

test('a failed sleeping review does not ask again every engine tick',()=>{
  const m={story:[],reviewAt:1000}
  storyRow(m,'I watched the clouds.',1,'Monday','09:00')
  assert.equal(reviewDue(m,'Monday',2000,true),true)
  failReview(m)
  assert.equal(reviewDue(m,'Monday',3000,true),false)
  assert.equal(reviewDue(m,'Tuesday',3000,true),true)
})

test('an old save keeps its life, and a day that was never reviewed survives midnight', () => {
  const m = upgradeMind({day:'Sunday', past:'', story:['— Saturday —','20:00 We built a bridge','20:05 Your host told only you, private: “secret one”','— Sunday —','09:00 I made tea','09:10 You answered your host, private: “secret two”','09:20 Nia said: “Good morning”']})
  assert.deepEqual(m.today, ['09:00 I made tea','09:20 Nia said: “Good morning”'])
  assert.match(m.past, /We built a bridge/)
  assert.doesNotMatch(m.past + m.today.join(), /secret/)
  assert.equal(m.privateHistoryUncertain, undefined)
  storyRow(m, 'A new day begins', 90000, 'Monday', '08:00')
  assert.deepEqual(m.today, ['08:00 A new day begins'])
  assert.match(m.past, /We built a bridge.*I made tea.*Good morning/)
  assert.doesNotMatch(m.past, /secret/)
})
