// What a resident is told about the moment is what is really there: who holds what, what lies
// where, which way they look and who has the thing they reach for.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue} from '../web/engine.js'
import {scene,whereText,compile} from '../web/agent.js'
import {attention} from '../web/attention.js'
import {eyeText,eyeInfo} from '../web/eyeframe.js'

function room(){
  const s=createWorld(),{Leo,Nia,You}=s.people
  Object.assign(Leo,{x:3.45,z:3,yaw:0});Object.assign(Nia,{x:4.6,z:-1.2,yaw:Math.PI});Object.assign(You,{x:3.45,z:5.4,yaw:0})
  return s
}
const told=s=>scene(s,'Leo',attention(s,'Leo'))
function run(s,action){
  enqueue(s,'Leo',[action])
  for(let i=0;i<1200;i++){tick(s,.05);if(!s.people.Leo.action&&!s.people.Leo.queue.length)break}
  return s.minds.Leo.practice.at(-1).result
}
function examine(s,to){
  return run(s,{op:'examine',to,name:to})
}

test('others: hands, posture, distance and side in view, only the rough place out of view',()=>{
  const s=room(),n=s.people.Nia
  n.held='orange';n.heldLeft='pen'
  let c=told(s)
  assert.match(c.others.find(t=>t.startsWith('Nia')),/^Nia: in view, \d.* m away, ahead.*, standing, holds orange in the right hand, holds pen in the left hand$/)
  assert.equal(c.others.find(t=>t.startsWith('Your host')),'Your host (You): in the Egg, not in view')
  n.seated='bench';n.held=n.heldLeft=null
  assert.match(told(s).others.join(),/seated on the bench, hands empty/)
  n.asleep=true
  assert.match(told(s).others.join(),/asleep/)
  Object.assign(s.people.You,{x:0,z:14})
  assert.match(told(s).others.join(),/You\): outside, not in view/)
  s.minds.Leo.vision=false
  assert.equal(told(s).others,undefined)
})

test('loose things in view stand under what they lie on, and a cut list says so',()=>{
  const s=room(),line=attention(s,'Leo').fringe[0]
  assert.match(line,/^Also in view \(only what you see now\) — /)
  const table=line.match(/On the table: ([^.]*)\./)[1]
  for(const name of ['apple','orange'])assert.ok(table.includes(name),line)
  assert.match(line,/Others: .*, \d+ more\.$/)
  assert.match(line,/On the floor: [^.]*basketball/)
})

test('the compass word follows the heading in degrees',()=>{
  const s=room()
  for(const [yaw,word] of [[0,'NORTH'],[Math.PI/2,'EAST'],[Math.PI,'SOUTH'],[-Math.PI/2,'WEST']]){
    s.people.Leo.yaw=yaw
    const h=Math.round(eyeInfo(s,'Leo').heading)
    assert.ok(eyeText(s,'Leo').includes('heading '+word+' '+h+'°'),eyeText(s,'Leo'))
  }
})

test('indoors the nearest place within reach is named',()=>{
  const s=room()
  Object.assign(s.people.Leo,{x:3.45,z:2})
  assert.match(whereText(s,'Leo'),/^You are standing inside the Egg, by the table\. It is /)
  Object.assign(s.people.Leo,{x:0,z:0})
  assert.match(whereText(s,'Leo'),/^You are standing inside the Egg\. It is /)
})

test('sit leaves the computer chair for the bench, and only the bench counts as seated there',()=>{
  const s=room(),p=s.people.Leo
  p.seated='computer'
  assert.deepEqual(compile(s,'Leo',{do:'sit'}).ops.map(q=>q.op),['stand','sit'])
  p.seated='bench'
  assert.equal(compile(s,'Leo',{do:'sit'}).result,'Already sitting')
})

test('the gaze line does not borrow the name of the focus gauge',()=>{
  const s=room()
  assert.match(attention(s,'Leo').detail[0],/^Gaze \d+% — /)
})

test('examine lists what lies on the table and what a person really does and holds',()=>{
  const s=room()
  const table=examine(s,'table')
  assert.match(table,/On it: .*apple.*orange/);assert.doesNotMatch(table,/It is table/)
  Object.assign(s.people.Nia,{held:null,heldLeft:'orange',seated:'bench'})
  let nia=examine(s,'Nia')
  assert.match(nia,/Nia is seated on the bench, holds orange in the left hand, looks/)
  s.people.Nia.asleep=true
  nia=examine(s,'Nia')
  assert.match(nia,/Nia is asleep/);assert.doesNotMatch(nia,/awake/)
})

test('a failed take names the holder in view and nobody out of view',()=>{
  const s=room(),{Leo,Nia}=s.people
  Object.assign(Leo,{x:3.45,z:2});Object.assign(Nia,{x:3.45,z:.2,held:'orange'})
  const take=()=>run(s,{op:'take',target:'orange',hand:'right'})
  assert.match(String(take()),/Nia has the orange \(right hand\)/)
  Leo.yaw=Math.PI
  Object.assign(Nia,{held:null,pocket:'orange'})
  assert.doesNotMatch(String(take()),/Nia/)
})
