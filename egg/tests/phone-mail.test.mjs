import assert from 'node:assert/strict'
import {send,unread,mark,mailbox,call,connected,callLine,tickPhones,initPhones,thread} from '../web/messages.js'
import {createWorld} from '../web/engine.js'

const s=createWorld()
initPhones(s)
s.people.Nia.x=40
const m=send(s,'You',['Leo','Nia','Leo'],'Hello')
assert.equal(s.minds.Leo.heard.length,1)
assert(!s.minds.Leo.heard[0].what.includes('Hello'))
assert.deepEqual(s.minds.Nia.requests,{})
assert.equal(unread(s,'Leo')[0].id,m.id)
assert.equal(mark(s,'Nia',[m.id]),1)
assert.equal(unread(s,'Nia').length,0,'time zero counts')
assert.equal(unread(s,'Leo').length,1)
assert.equal(thread(send(s,'Nia',['You','Leo'],'Yes')),thread(m))
const privateMsg=send(s,'Nia','Leo','Private')
assert(!mailbox(s,'You').includes(privateMsg))
assert.equal(mark(s,'You',[privateMsg.id]),0)
assert.throws(()=>send(s,'Leo','Nobody','Oops'))
assert.throws(()=>send(s,'Leo','Nia','','https://invalid.test'))
assert.throws(()=>send(s,'Leo','Nia','','data:image/svg+xml;base64,aA=='))
const d=s.phones.Nia,heard=()=>s.minds.Nia.heard.length
s.minds.Nia.heard=[]
s.people.Nia.asleep=true
send(s,'Leo','Nia','sleep')
s.people.Nia.asleep=false;d.silent=true
send(s,'Leo','Nia','silenced')
d.silent=false;d.pocket=null
s.items[d.id]={x:0,y:.1,z:0}
send(s,'Leo','Nia','far')
d.pocket='Nia';d.battery=0
send(s,'Leo','Nia','off')
assert.throws(()=>send(s,'Nia','Leo','impossible'))
assert(!call(s,'Nia','call','Leo').ok)
assert.equal(heard(),0)
d.battery=25
assert(call(s,'You','call',['Leo','Nia']).ok)
assert(!connected(s,'You','Leo'))
assert(call(s,'Leo','reject').ok)
d.pocket=null
assert(!call(s,'Nia','accept').ok)
d.pocket='Nia'
assert(call(s,'Nia','accept').ok)
assert(connected(s,'Nia','You'))
assert(callLine(s,'You','Testing'))
assert.match(s.minds.Nia.heard.at(-1).what,/Testing/)
assert(call(s,'Nia','hang').ok)
assert(!callLine(s,'You','Testing'))
assert(call(s,'Nia','call','Leo').ok)
assert(call(s,'Leo','accept').ok)
assert(callLine(s,'Leo','Far away'))
assert.match(s.minds.Nia.heard.at(-1).what,/Far away/)
assert(call(s,'Leo','hang').ok)
assert(call(s,'Nia','call','Leo').ok)
const previous=s.grid.shots.length
d.battery=0;tickPhones(s,0);s.time=6;tickPhones(s,1)
assert.equal(s.grid.shots.length,previous)
d.battery=25
assert(call(s,'Nia','call','Leo').ok)
tickPhones(s,0);s.time=44;tickPhones(s,1)
assert.equal(s.calls.length,0)
assert(d.battery<25)
d.timer=s.time+5;s.time+=6;tickPhones(s,1)
assert.match(s.minds.Nia.heard.at(-1).what,/Timer/)
const saved=JSON.parse(JSON.stringify(s));initPhones(saved)
assert.deepEqual(saved.messages,s.messages)
console.log('PASS · grouped and private mail, receipts at t=0, media validation, no scripted tasks, sleep, mute, range, power, calls, timer, reload')
