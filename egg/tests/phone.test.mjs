import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,snapPose,upgrade} from '../web/engine.js'
import {compile} from '../web/agent.js'
import {phoneAction,phoneContext,calculate} from '../web/phone.js'
import {connectPhone} from '../web/phoneworld.js'
import {send,unread} from '../web/messages.js'

const s=createWorld(),p=s.people.Leo,d=s.phones.Leo
const tap=cmd=>phoneAction(s,'Leo',cmd)
function step(command){
  const j=compile(s,'Leo',{do:'phone',command})
  enqueue(s,'Leo',j.ops)
  for(let i=0;i<50&&(p.action||p.queue.length);i++)tick(s,.1)
  const r=s.minds.Leo.practice.at(-1)
  assert(r?.ok,command+' '+r?.result)
}
assert(!phoneContext(s,'Leo'))
assert(!tap('messages').ok)
step('take')
assert.equal(p.held,d.id)
assert.match(phoneContext(s,'Leo'),/Home/)
send(s,'You','Leo','A walk?')
step('messages');assert.equal(unread(s,'Leo').length,1)
step('read You');assert.equal(unread(s,'Leo').length,0)
assert.match(phoneContext(s,'Leo'),/A walk/)
step('send You,Nia By the garden')
assert.equal(unread(s,'You').length,1)
step('voice Nia Hello')
assert.equal(s.messages.at(-1).voice,true)
assert(!tap('snap').ok)
const jpeg='data:image/jpeg;base64,/9j/2Q=='
connectPhone(s,{camera:()=>jpeg})
for(const cmd of ['snap','selfie','drawing','album','show 2','photo Nia 2 Look','clock','alarm 12:30','note Journal','calendar 16:00 Walk','contacts','weather','game','game 5','case #336677','silent on','silent off','torch on','background sand','music'])assert(tap(cmd).ok,cmd)
assert.equal(s.messages.at(-1).picture,jpeg)
assert(tap('lights new').ok)
assert(!tap('lights 0').ok)
for(const cell of [1,5,8])assert(tap('lights '+cell).ok)
assert.match(d.screen,/Solved/)
assert(!tap('calc 1/0').ok)
assert.throws(()=>calculate('globalThis.x=5'))
assert.equal(calculate('2*(9-3)/4'),'3')
assert(!tap('map').text.includes('Nia'))
phoneAction(s,'Nia','take');phoneAction(s,'Nia','share Leo')
assert(tap('map').text.includes('Nia'))
s.things.push({id:'t72',name:'Chair',big:true,x:0,y:0,z:1})
assert.match(tap('world').text,/Chair/)
assert(!tap('select t72').ok)
let locked=true,count=0
connectPhone(s,{place:{canEdit:()=>!locked,moveThing:(state,n,id,patch)=>{
  count++;assert.equal(id,'t72');assert.deepEqual(patch,{x:1,y:0,z:2})
  return {ok:true,text:'Moved chair.'}
}}})
assert(!tap('select t72').ok)
locked=false;assert(tap('select t72').ok)
assert(tap('move 1 0 2').ok)
locked=true;assert(!tap('move 1 0 2').ok);assert.equal(count,1)
const edits=[],record=(op,...args)=>{edits.push([op,...args]);return {ok:true,text:op}}
connectPhone(s,{place:{
  canEdit:()=>({ok:!locked,text:'Locked.'}),
  moveThing:(_,n,id,patch)=>record('move',n,id,patch),
  copyThing:(_,n,id,at)=>record('copy',n,id,at),
  removeThing:(_,n,id)=>record('remove',n,id),
  undo:(_,n)=>record('undo',n)
},plans:{placeCommand:(_,n,cmd)=>record('place',n,cmd)}})
for(const cmd of ['turn 90','size 2','copy','delete'])assert(!tap(cmd).ok)
assert.equal(edits.length,0)
locked=false
for(const cmd of ['turn 90','size 2','copy','delete','undo','block oak 1 0 2','model cup 1 0 3','plan hut 2 0 4'])assert(tap(cmd).ok,cmd)
assert.deepEqual(edits,[
  ['move','Leo','t72',{yaw:Math.PI/2}],['move','Leo','t72',{size:2}],
  ['copy','Leo','t72',{x:1,y:0,z:1}],['remove','Leo','t72'],['undo','Leo'],
  ['place','Leo',{op:'block',name:'oak',at:{x:1,y:0,z:2}}],
  ['place','Leo',{op:'model',name:'cup',at:{x:1,y:0,z:3}}],
  ['place','Leo',{op:'plan',name:'hut',at:{x:2,y:0,z:4}}]
])
s.things.pop()
assert(tap('pocket').ok)
assert(!s.items[d.id]&&!p.held&&!d.on)
Object.assign(p,{x:3.45,z:2.1,yaw:0});snapPose(s,'Leo')
step('take')
d.battery=0
assert(tap('charge').ok)
tick(s,1);assert(d.battery>0)
step('table')
tick(s,1)
assert(!p.held)
assert(Math.abs(s.items[d.id].y-.786)<.005,'on the table')
assert(!tap('take').ok,'cannot teleport lost device')
const copy=upgrade(JSON.parse(JSON.stringify(s)))
assert.equal(copy.phones.Leo.id,d.id)
assert(copy.items[d.id])
enqueue(s,'Leo',[{op:'take',target:d.id}])
for(let i=0;i<50&&(p.action||p.queue.length);i++)tick(s,.1)
assert.equal(p.held,d.id,'pick up the real phone after finding it')
const loan=createWorld(),owner=loan.people.Leo,guest=loan.people.Nia
phoneAction(loan,'Leo','take')
enqueue(loan,'Leo',compile(loan,'Leo',{do:'phone',command:'lend Nia'}).ops)
for(let i=0;i<300&&!owner.offer;i++)tick(loan,.05)
assert.equal(owner.offer,'Nia')
assert(!guest.held)
enqueue(loan,'Nia',[{op:'accept',target:'Leo'}])
for(let i=0;i<60&&!guest.held;i++)tick(loan,.05)
assert.equal(guest.held,loan.phones.Leo.id)
assert(!owner.held)
assert(!phoneAction(loan,'Nia','read You').ok)
console.log('PASS · engine action to hand and table, battery, mail, media, apps, opt-in map, edit lock recheck, saved phone')
// The words of a photo command do not go out as if they were the picture.
{
  const before=s.messages.length,r=tap('send Nia photo Nia 1')
  assert.equal(r.ok,false);assert.match(r.text,/Nothing sent/);assert.equal(s.messages.length,before)
  assert(tap('send Nia I took a photo of you').ok)
}
