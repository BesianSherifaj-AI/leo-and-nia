// The hand, the contact sense and the tongue word a dish from its one real temperature.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,tick} from '../web/engine.js'
import {touch} from '../web/senses.js'
import {stepTouch} from '../web/touch.js'
import {stirStation} from '../web/motion/stir.js'
import {read} from '../web/world/heat.js'
import {dishHeat,tasteOfHeat} from '../web/world/heat-words.js'

const world=()=>{const s=createWorld();s.sky.weather='snow';s.pantry.potato=9;return s}
const dish=s=>s.things.find(t=>t.food)
const run=(s,seconds)=>{for(let t=0;t<seconds;t+=.05)tick(s,.05)}
const hand=s=>touch(s,'Leo').find(t=>t.includes(' hand, about '))?.match(/\b(cold|cool|lukewarm|warm|hot)\b/)?.[0]
function contact(s){
  stepTouch(s,.05)
  return s.people.Leo.sense.body.contacts.find(c=>c.other===dish(s).id).heat
}
function act(s,action){
  enqueue(s,'Leo',[action])
  for(let i=0;i<4000;i++){tick(s,.05);if(!s.people.Leo.action&&!s.people.Leo.queue.length)break}
  return s.minds.Leo.result?.result
}
function stand(s,at){Object.assign(s.people.Leo,at,{y:0});snapPose(s,'Leo')}
function cook(s){
  stand(s,stirStation)
  act(s,{op:'cook',put:['potato','water'],seconds:5,dish:'soup'})
  assert.ok(dish(s),s.minds.Leo.result?.result)
  return dish(s).id
}
function taste(s){
  const said=act(s,{op:'eat'}),b=s.people.Leo.sense.taste.text
  assert.ok(said.endsWith(b.replace('soup: ','It tasted ')),said+' / '+b)
  return b
}

test('a dish that cooled outdoors before its timer ended is not still hot to the tongue',()=>{
  const s=world(),id=cook(s)
  stand(s,{x:14,z:14})
  while(read(s.thermal,id).tempC>38)run(s,1)
  assert.ok(dish(s).food.hot>s.time+5,'the old timer still says hot')
  assert.equal(hand(s),'warm');assert.equal(contact(s),'warm')
  const text=taste(s)
  assert.match(text,/still warm/);assert.doesNotMatch(text,/hot/)
})

test('hand, contact and tongue use the same word in every band',()=>{
  for(const [tempC,word] of [[60,'hot'],[33,'warm'],[18,'cool'],[3,'cold']])for(const timer of [-1,100]){
    const s=world(),id=cook(s)
    s.thermal.bodies.find(b=>b.id===id).tempC=tempC;dish(s).food.hot=s.time+timer
    assert.equal(hand(s),word);assert.equal(contact(s),word)
    assert.deepEqual(taste(s).match(/\b(cold|cool|lukewarm|warm|hot)\b/g),[word])
  }
})

test('the bands are those of the hand, edge for edge',()=>{
  const s=world(),id=cook(s)
  for(const t of [-5,9.999,10,24.999,25,39.999,40,90]){
    s.thermal.bodies.find(b=>b.id===id).tempC=t
    assert.equal(dishHeat(s,id,dish(s).food),hand(s),String(t))
  }
})

test('a texture that already names warmth is corrected, not contradicted',()=>{
  assert.equal(tasteOfHeat('sweet, warm and soupy','hot'),'sweet, warm and soupy, still hot')
  assert.equal(tasteOfHeat('sweet, warm and soupy','warm'),'sweet, warm and soupy')
  assert.equal(tasteOfHeat('sweet, warm and soupy','cold'),'sweet, cold and soupy')
  assert.equal(tasteOfHeat('sweet, mushy','cool'),'sweet, mushy, cool by now')
  assert.equal(tasteOfHeat('sweet, mushy',null),'sweet, mushy')
})

test('a dish without a heat body, or with a damaged one, keeps the words of its timer',()=>{
  for(const broken of [undefined,{bodies:[null]},{bodies:5}])for(const hot of [true,false]){
    const s=world();cook(s)
    if(broken)s.thermal=broken;else delete s.thermal
    const q=dish(s).food;q.hot=s.time+(hot?100:-1)
    assert.equal(hand(s),hot?'hot':'lukewarm');assert.equal(contact(s),hot?'hot':null)
    assert.equal(taste(s),'soup: '+q.text+(hot?', still hot':''))
  }
})

// Waits for examine.diff on open.js.
test('examine words the warmth of a dish from the same temperature',()=>{
  for(const [tempC,words] of [[60,'still hot'],[33,'still warm'],[18,'cool by now'],[3,'cold by now']])for(const timer of [-1,100]){
    const s=world(),id=cook(s);dish(s).food.hot=s.time+timer
    s.thermal.bodies.find(b=>b.id===id).tempC=tempC
    assert.ok(act(s,{op:'examine',to:id,name:id}).includes(' and '+words))
  }
  const s=world(),id=cook(s);delete s.thermal
  dish(s).food.hot=s.time-1;assert.match(act(s,{op:'examine',to:id,name:id}),/ and lukewarm/)
})

test('a burnt dish is still described as burnt',()=>{
  const s=world();cook(s);const q=dish(s).food;q.state='burnt'
  assert.equal(taste(s),'soup: '+q.text+', and burnt')
})
