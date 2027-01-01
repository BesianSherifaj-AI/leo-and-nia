// A hold ("sit", "down", "stay", "wait") has no end by time, so a word has to end it.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as E from '../web/engine.js'
import {animalCommand,stepAnimals} from '../web/animals.js'

const json=v=>JSON.parse(JSON.stringify(v))
// Milo alone, not hungry, with You and both residents near him.
function milo(){
  const s=E.createWorld();s.settings={auto:false};Object.assign(s.sky,{sync:false,rate:.001,hour:12,weather:'clear'})
  const dog=s.wildlife.list.find(a=>a.kind==='dog');s.wildlife.list=[dog];dog.hunger=10;Object.assign(dog.trust,{You:2,Leo:2,Nia:2})
  for(const id of ['apple','orange'])s.items[id].hidden=1e9
  Object.assign(s.people.You,{x:9,z:7,y:0,away:false});Object.assign(s.people.Leo,{x:11,z:7,y:0});Object.assign(s.people.Nia,{x:11,z:5,y:0});Object.assign(dog,{x:9,z:6});s.lines2=[];s.time+=1;stepAnimals(s,.5)
  return {s,dog}
}
const run=(s,seconds,each)=>{for(let t=0;t<seconds;t+=.5){s.time+=.5;stepAnimals(s,.5);each?.(t)}}
const tell=(s,word,by='You',action='tell')=>animalCommand(s,by,{action,animal:'dog',word})
let rows=0
const speak=(s,who,text)=>{s.lines2=[{id:'w'+ ++rows,who,text}];run(s,.5)}
const holds=['sit','down','stay','wait']
const held=(hold,by='You')=>{const q=milo();q.dog.learned.push('wait');assert.ok(tell(q.s,hold,by).ok);run(q.s,30);assert.equal(q.dog.cue,hold);return q}

test('"okay", "go on", "free" and the like end a hold at once, and he is free',()=>{
  for(const hold of holds)for(const word of ['okay','OK','go on','free','Release']){
    const {s,dog}=held(hold),r=tell(s,word);assert.ok(r.ok,r.text);assert.equal(dog.cue,'')
    run(s,.5);assert.ok(!holds.includes(dog.mode),hold+' '+word+' '+dog.mode)
    const at=[dog.x,dog.z];let moved=false;run(s,300,()=>moved||=Math.hypot(dog.x-at[0],dog.z-at[1])>.5);assert.ok(moved,'he walks about again')
  }
})
test('"come" and its other forms end a hold and bring him, told or called',()=>{
  for(const action of ['tell','call'])for(const word of ['come','here','come here','heel']){
    const {s,dog}=held('stay');s.people.You.x=12;assert.ok(tell(s,word,'You',action).ok,word);assert.equal(dog.cue,'come');run(s,9);assert.equal(dog.mode,'follow');assert.ok(Math.hypot(dog.x-12,dog.z-7)<1.6,action+' '+word)
  }
  const {s,dog}=held('stay');assert.ok(tell(s,'okay','You','call').ok);assert.equal(dog.cue,'')
})
test('a release needs trust and a hold, and a fetch is not one',()=>{
  const a=held('stay');a.dog.trust.Nia=0;assert.equal(tell(a.s,'okay','Nia').ok,false);assert.equal(tell(a.s,'here','Nia').ok,false);assert.equal(a.dog.cue,'stay')
  const b=milo();assert.equal(tell(b.s,'okay').ok,false);tell(b.s,'fetch');assert.equal(tell(b.s,'okay').ok,false);assert.equal(b.dog.cue,'fetch')
})
test('a word said during a fetch and taken back leaves the fetch itself as it is',()=>{
  const {s,dog}=milo();s.items.ball={x:13,y:.05,z:6,vx:1.2,vy:0,vz:0};tell(s,'fetch','Leo');run(s,.5);assert.equal(dog.fetching,'ball');s.items.ball.vx=0
  tell(s,'sit','Leo');assert.ok(tell(s,'okay','Leo').ok);assert.equal(dog.calling.by,'Leo');run(s,20)
  assert.ok(!dog.carrying&&!dog.fetching);assert.ok(Math.hypot(s.items.ball.x-11,s.items.ball.z-7)<2);assert.equal(dog.cue,'')
})
test('spoken aloud, his name and a release free him, and so does the bare word of whoever gave the hold',()=>{
  for(const text of ['Okay, Milo!','Milo, go on.','Good boy, Milo. You\'re free now!','Okay Milo, off you go']){const {s,dog}=held('stay','Leo');speak(s,'Nia',text);assert.equal(dog.cue,'',text)}
  {const {s,dog}=held('stay','Leo');speak(s,'Leo','Okay!');assert.equal(dog.cue,'')}
  {const {s,dog}=held('stay','Leo');speak(s,'Leo','Milo, here!');assert.equal(dog.cue,'come')}
})
test('ordinary talk does not end a hold',()=>{
  for(const [who,text] of [['Nia','Okay.'],['Nia','Go on, tell me more.'],['Leo','Okay, I will get the apple.'],['Leo','Are you free later?'],['Nia','Okay, Milo is hungry.'],['Nia','Good boy, Milo.'],['Leo','Here.'],['Nia','Stay, Milo, okay?']]){
    const {s,dog}=held('stay','Leo');speak(s,who,text);run(s,30);assert.equal(dog.cue,'stay',text)
  }
})

// ---------- Save and reload ----------
test('a hold survives save and reload, goes on the same, and still ends by a word',()=>{
  for(const hold of holds)for(const after of [1,30,600]){
    const {s,dog}=milo();dog.learned.push('wait');tell(s,hold);run(s,after);const t=E.upgrade(json(s)),other=t.wildlife.list[0]
    assert.equal(other.cue,hold);run(s,300);run(t,300);assert.deepEqual(json(t.wildlife),json(s.wildlife),hold+' '+after);assert.equal(other.cue,hold)
    assert.ok(tell(t,'okay').ok);assert.equal(other.cue,'')
  }
})
test('a damaged saved cue is skipped: he is free, and obeys the next word',()=>{
  for(const cue of [['stay'],{},5,true,null,'wait','fetchh','__proto__']){
    const {s}=held('stay'),c=json(s),d=c.wildlife.list[0];d.learned=d.learned.filter(w=>w!=='wait');d.cue=cue;d.calling.at=c.time
    const t=E.upgrade(c),dog=t.wildlife.list[0];assert.equal(dog.cue,'',JSON.stringify(cue));const at=[dog.x,dog.z];let moved=false
    run(t,300,()=>moved||=Math.hypot(dog.x-at[0],dog.z-at[1])>.5);assert.ok(moved);assert.ok(tell(t,'sit').ok);run(t,20);assert.equal(dog.mode,'sit')
  }
})
test('damaged learned words neither stop the animals nor lose a good hold',()=>{
  for(const learned of ['x',5,null,{},[null,5,'','sit','stay']]){
    const {s}=held('stay'),c=json(s);c.wildlife.list[0].learned=learned;const t=E.upgrade(c),dog=t.wildlife.list[0]
    assert.equal(dog.cue,'stay');speak(t,'Leo','Sit, Milo.');assert.equal(dog.cue,'sit');assert.ok(tell(t,'stay').ok)
  }
})
test('a whole save keeps every cue as it was',()=>{
  const {s,dog}=milo();dog.learned.push('Roll over')
  for(const word of dog.learned){assert.ok(tell(s,word).ok);const t=E.upgrade(json(s));assert.deepEqual(json(t.wildlife),json(s.wildlife),word)}
})
