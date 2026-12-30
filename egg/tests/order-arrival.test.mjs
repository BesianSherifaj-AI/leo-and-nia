import test from 'node:test'
import assert from 'node:assert/strict'
import {rig,mind} from './life-rig.js'
import {deliveredOrder} from '../web/orderbook.js'

const trip='Come here to me.',nap={do:'start',activity:'sleep',minutes:20}
const walk={do:'go',to:'You'},bench={do:'go',to:'bench'}
function setup(hear,continuation){
  const model=mind({hear,act:()=>({steps:continuation,then:'finished'}),choose:()=>({mode:'pass'})})
  const r=rig({brain:model.brain})
  r.s.settings.auto=false;r.s.settings.manner='order'
  return {...r,acts:()=>model.asked.filter(([kind])=>kind==='act').length}
}

test('074: after a real open walk reaches the host, a follow-up act cannot restart sleep',async()=>{
  for(const channel of ['Room','Leo']){
    const first='Lie down and take a nap.'
    const {s,life,run,acts}=setup(c=>({kind:'order',steps:c.text===first?[bench,nap]:[walk],finished:false}),[bench,nap])
    life.hear('Leo','Room',first,'Leo')
    await run(25)
    assert.ok(s.people.Leo.asleep)
    life.hear('Leo',channel,trip,'Leo')
    assert.equal(s.people.Leo.asleep,false)
    await run(65)
    const row=s.minds.Leo.tasks.find(q=>q.instruction===trip)
    assert.ok(s.minds.Leo.practice.some(q=>q.ok&&q.op==='go'&&q.to==='You'&&q.how==='walk'))
    assert.equal(acts(),0)
    assert.equal(row.status,'done')
    assert.equal(s.people.Leo.asleep,false)
  }
})

test('compound arrival orders keep their next decision, including an explicit sleep',async()=>{
  const {s,life,run,acts}=setup(()=>({kind:'order',steps:[walk],finished:false}),[bench,nap])
  life.hear('Leo','Room','Come here to me and then go to sleep.','Leo')
  await run(30)
  assert.ok(acts()>0)
  assert.equal(s.people.Leo.asleep,true)
})

test('a wrong destination still gets a correction for a single host visit',async()=>{
  const {s,life,run,acts}=setup(()=>({kind:'order',steps:[bench],finished:false}),[walk])
  life.hear('Leo','Room',trip,'Leo')
  await run(25)
  assert.equal(acts(),1)
  const row=s.minds.Leo.tasks.find(q=>q.instruction===trip)
  assert.deepEqual(s.minds.Leo.practice.filter(q=>q.ok&&q.op==='go').map(q=>q.to),['bench','You'])
  assert.equal(row.status,'done')
})

test('a host visit needs a successful, current and intentional arrival on the same single order',()=>{
  const {s}=rig()
  const host=s.people.You,p=s.people.Leo
  Object.assign(p,{x:host.x+1,z:host.z})
  const go={op:'go',to:'You',how:'walk',ok:true}
  const row={id:'j1',instruction:trip,status:'active',from:'You',must:true}
  const check=(did=[go],r={},a={})=>deliveredOrder(s,'Leo',{...row,saw:{near:1,did},...r},{kind:'task',row:'j1',...a})
  assert.equal(check(),true)
  for(const did of [[],[{...go,ok:false}],[go,{...go,ok:false}],[{...go,how:'teleport'}],[{...go,to:'bench'}]]){
    assert.equal(check(did),false)
  }
  for(const instruction of ['Come here twice.','Come here and say hello.','Come here, then Nia.','When I clap, come here.','Do not come here.']){
    assert.equal(check([go],{instruction}),false)
  }
  for(const r of [{fin:false},{goal:true},{check:true},{must:false},{status:'paused'},{from:'Nia'}]){
    assert.equal(check([go],r),false)
  }
  assert.equal(check([go],{},{row:'j2'}),false)
  assert.equal(check([go],{},{jobs:[nap]}),false)
  host.away=true
  assert.equal(check(),false)
  host.away=false;p.x+=4
  assert.equal(check(),false)
})
