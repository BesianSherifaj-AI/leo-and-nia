import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {phoneAction,phoneContext} from '../web/phone.js'
import {phoneDisplays} from '../web/phonescreen.js'
import {send,call,callLine,tickPhones,unread} from '../web/messages.js'
import {phoneBars,contactLines} from '../web/phonebars.js'

const note='Signal bars are a game estimate. They change nothing about messages or calls.'
// Leo holds his phone at the origin, Nia carries hers in the pocket and shares her location with him.
// The open air between them is empty.
function pair(metres=6){
  const s=createWorld()
  s.grid.cells={}
  Object.assign(s.people.Leo,{x:0,y:0,z:0});Object.assign(s.people.Nia,{x:metres,y:0,z:0})
  assert(phoneAction(s,'Leo','take').ok)
  s.items[s.phones.Leo.id]={x:0,y:1.3,z:0}
  s.phones.Nia.share=['Leo']
  return s
}
const wall=(s,...xs)=>{for(const x of xs)for(let y=0;y<4;y++)s.grid.cells[x+','+y+',0']=['stone',0,0]}
const bars=s=>phoneBars(s,s.phones.Leo,s.phones.Nia)
const contacts=s=>phoneAction(s,'Leo','contacts')

test('Contacts shows the bars to the other phone and marks them as a game estimate',()=>{
  const s=pair(),r=contacts(s)
  assert.deepEqual(r,{ok:true,text:note+'\nYou\nNia · 4/4 bars'})
  assert.equal(s.phones.Leo.screen,r.text)
  assert.equal(phoneDisplays(s)[s.phones.Leo.id].screen,r.text)
  assert(phoneContext(s,'Leo').includes(r.text))
})

test('walls and distance lower the bars down to none',()=>{
  const s=pair()
  assert.equal(bars(s),4)
  wall(s,3,5,7)
  assert.equal(bars(s),3)
  assert.equal(bars(pair(200)),3)
  const far=pair(301)
  assert.equal(bars(far),0)
  assert.match(contacts(far).text,/^Nia · 0\/4 bars$/m)
})

test('the bars follow the phone, not its owner',()=>{
  const s=pair(),d=s.phones.Nia
  d.pocket=null;s.items[d.id]={x:301,y:.8,z:0}
  assert.equal(bars(s),0)
})

// The released answer: the other names and nothing else.
const released={ok:true,text:'You\nNia'}
const onMap=s=>/^Nia · /m.test(phoneAction(s,'Leo','map').text)
test('a contact who shares a location with the reader has bars, as on the Map',()=>{
  const s=pair()
  assert.equal(onMap(s),true)
  assert.match(contacts(s).text,/^Nia · 4\/4 bars$/m)
})
const hidden={
  'shares with nobody':s=>{s.phones.Nia.share=[]},
  'shares with somebody else only':s=>{s.phones.Nia.share=['You']},
  'is shared with but does not share back':s=>{s.phones.Nia.share=[];s.phones.Leo.share=['Nia']},
  'has left the sharing phone lying about':s=>{const d=s.phones.Nia;d.pocket=null;s.items[d.id]={x:3,y:.8,z:0}}
}
for(const [name,spoil] of Object.entries(hidden))for(const metres of [6,301])test('the released line exactly, at '+metres+' m, when the contact '+name,()=>{
  const s=pair(metres);spoil(s)
  assert.equal(onMap(s),false)
  assert.deepEqual(contacts(s),released)
  assert.equal(s.phones.Leo.screen,released.text)
})
test('sharing switched off takes the bars away at the next look',()=>{
  const s=pair()
  assert.match(contacts(s).text,/bars/)
  s.people.Nia.held=null
  assert(phoneAction(s,'Nia','take').ok);assert(phoneAction(s,'Nia','share off').ok)
  assert.deepEqual(contacts(s),released)
})
test('the released line where the Map itself is refused: a screen that is not seen, a borrowed phone',()=>{
  const blind=pair();blind.minds.Leo.vision=false
  assert.equal(phoneAction(blind,'Leo','map').ok,false)
  assert.deepEqual(contacts(blind),released)
  const shut=pair();shut.people.Leo.face={...shut.people.Leo.face,lids:1}
  assert.equal(phoneAction(shut,'Leo','map').ok,false)
  assert.deepEqual(contacts(shut),released)
  const s=pair(),d=s.phones.Leo
  s.people.Leo.held=s.people.Leo.heldLeft=null;s.people.Nia.held=d.id;d.share=['Nia']
  assert.equal(phoneAction(s,'Nia','map').ok,false)
  assert.deepEqual(phoneAction(s,'Nia','contacts'),{ok:true,text:'You\nLeo'})
})

const broken={
  'no grid':s=>{delete s.grid},
  'no cells':s=>{delete s.grid.cells},
  'no phone':s=>{delete s.phones.Nia},
  'an empty battery':s=>{s.phones.Nia.battery=0},
  'nobody carries it and it lies nowhere':s=>{s.phones.Nia.pocket=null},
  'a pocket of somebody who left':s=>{s.phones.Nia.pocket='Nobody'},
  'an invalid position':s=>{s.people.Nia.x=NaN},
  'a missing position':s=>{delete s.people.Nia.z},
  'an invalid height':s=>{s.people.Nia.y=Infinity},
  'a distance the model refuses':s=>{s.people.Nia.x=1e9},
  'somebody away':s=>{s.people.Nia.away=true},
  'a hidden phone':s=>{const d=s.phones.Nia;d.pocket=null;s.items[d.id]={x:3,y:1,z:0,hidden:true}}
}
for(const [name,spoil] of Object.entries(broken))test('no bars and no error with '+name,()=>{
  const s=pair();spoil(s)
  assert.equal(bars(s),null)
  assert.deepEqual(contactLines(s,'Leo',s.phones.Leo,['You','Nia']),['You','Nia'])
})

test('Contacts still answers with names alone when nothing can be estimated',()=>{
  const s=pair();delete s.grid
  assert.deepEqual(contacts(s),{ok:true,text:'You\nNia'})
})

test('reading the bars changes nothing in the world',()=>{
  const s=pair();wall(s,3)
  const before=JSON.stringify(s)
  contactLines(s,'Leo',s.phones.Leo,['You','Nia'])
  assert.equal(JSON.stringify(s),before)
})

// The same messages and calls, once with full bars and once with none.
function exchange(metres,look){
  const s=pair(metres),seen=[]
  const check=()=>{if(look)contacts(s)}
  const log=()=>seen.push({unread:unread(s,'Nia').map(m=>m.text),calls:structuredClone(s.calls),buzz:s.phones.Nia.buzz??null})
  check()
  for(const text of ['one','two','three']){send(s,'Leo','Nia',text);log();check()}
  assert(phoneAction(s,'Leo','send Nia four').ok);log()
  send(s,'Nia','Leo','back');log()
  assert(call(s,'Leo','call','Nia').ok);log();check()
  for(let i=0;i<20;i++){s.time+=.25;tickPhones(s,.25);log()}
  assert(call(s,'Nia','accept').ok);log();check()
  assert.equal(callLine(s,'Leo','Can you hear me?'),true)
  assert.equal(callLine(s,'Nia','Yes.'),true);log()
  assert(call(s,'Leo','hang').ok);log()
  const heard=n=>(s.minds[n].heard||[]).map(h=>({what:h.what,at:h.at}))
  return {bars:bars(s),seen,messages:s.messages,heard:{Leo:heard('Leo'),Nia:heard('Nia')}}
}
test('messages and calls are delivered exactly the same at zero bars',()=>{
  const {bars:full,...near}=exchange(6,true),{bars:none,...far}=exchange(301,true),{bars:_,...unseen}=exchange(301,false)
  assert.equal(full,4);assert.equal(none,0)
  assert.deepEqual(far,near)
  assert.deepEqual(far,unseen)
  assert.deepEqual(far.messages.map(m=>m.text),['one','two','three','four','back'])
  assert.deepEqual(far.seen.slice(0,4).map(q=>q.unread.length),[1,2,3,4],'each message is there at once')
  assert(far.heard.Nia.some(h=>h.what==='Leo on the phone: Can you hear me?'))
  assert(far.heard.Leo.some(h=>h.what==='Nia on the phone: Yes.'))
})
