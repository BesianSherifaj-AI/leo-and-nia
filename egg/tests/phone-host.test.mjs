import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {send,unread} from '../web/messages.js'
import {phoneAction,phoneContext} from '../web/phone.js'
import {hostInput,hostPhone} from '../web/phonebridge.js'
import {phoneDisplays} from '../web/phonescreen.js'
import {sendPhoto} from '../web/phonepanel.js'

const s=createWorld(),input=hostInput(s,()=>{}),p=s.people.Leo,q=s.people.Nia
const tap=command=>phoneAction(s,'Leo',command)
const jpeg='data:image/jpeg;base64,'+'A'.repeat(135000)
sendPhoto(r=>{
  assert(JSON.stringify(['phone',r]).length<=12000)
  assert(input(r).ok)
},['Nia','Leo'],'Local',jpeg)
assert.equal(s.messages[0].picture,jpeg)
assert(!input({action:'send',id:'incomplete',count:1,to:['Leo']}).ok)
send(s,'Nia','Leo','Private')
assert(!hostPhone(s).messages.some(m=>m.text==='Private'))
tap('take')
for(let i=0;i<11;i++)send(s,'You','Leo','item '+i)
p.face={lids:1}
assert.equal(tap('read You').ok,false)
assert.equal(unread(s,'Leo').length,13)
p.face.lids=0
for(let i=0;i<3;i++)assert(tap('read You').ok)
assert.equal(unread(s,'Leo').length,2)
assert(tap('read Nia').ok)
assert(phoneContext(s,'Leo').includes('Private'))
q.held=p.held;p.held=null
assert(!phoneContext(s,'Nia').includes('Private'))
assert(!JSON.stringify(phoneDisplays(s)).includes('Private'))
assert(!phoneAction(s,'Nia','alarm 11:00').ok)
assert(!tap('send You still here?').ok)
console.log('PASS · 135 KB image in checked chunks, missing parts rejected, private inbox, eye closure, 11 unread paged, borrower lock')
