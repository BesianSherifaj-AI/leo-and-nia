import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'

// Use the production body and queue. A pending model call cannot rescue
// a missed step or invent the next one during these checks.
function room(s=createWorld()){
  s.settings.auto=false
  const m=s.minds.Leo,p=s.people.Leo
  const life=createLife(s,{ready:()=>true,demo:()=>false,engaged:()=>false,
    model:()=>({ready:true,room:16384,sees:false}),changed(){},brain:()=>new Promise(()=>{})})
  function until(check,bodyOnly=false){
    for(let i=0;i<400;i++){
      tick(s,.05)
      if(!bodyOnly)life.step(.05)
      if(check())return
    }
    assert.fail('Timed out waiting for '+check+' in '+m.doing?.kind+' '+m.error)
  }
  const order=(text,...steps)=>life.order('Leo',{text,steps,fin:true})
  const reload=()=>{const copy=JSON.parse(JSON.stringify(s));upgrade(copy);return room(copy)}
  const find=id=>m.tasks.find(q=>q.id===id)
  return {s,m,p,life,order,until,reload,find}
}
const turn=degrees=>({do:'turn',degrees})

for(const reload of [false,true]){
  const mode=reload?'after saving and reopening':'in one session'
  test('a completed step interrupted before readback runs once '+mode,()=>{
    let r=room()
    const first=r.order('Turn to inspect the room',turn(31),turn(19))
    r.until(()=>r.p.queue.length>0)
    r.until(()=>r.m.result?.op==='turn'&&!r.p.action&&!r.p.queue.length,true)
    assert.equal(r.m.result.ok,true)
    const other=r.order('Turn the other way',turn(-15))
    assert.equal(first.status,'paused')
    if(reload)r=r.reload()
    r.until(()=>r.find(first.id).status==='done')
    assert.equal(r.find(other.id).status,'done')
    assert.deepEqual(r.m.practice.filter(q=>q.op==='turn'&&q.ok).map(q=>q.amount),[31,-15,19])
  })

  test('an unfinished step survives a newer order '+mode,()=>{
    let r=room()
    const first=r.order('Scan the room',turn(135),turn(-23))
    r.until(()=>r.p.action?.op==='turn')
    assert.equal(r.m.results||0,0)
    r.order('Change direction',turn(12))
    if(reload)r=r.reload()
    r.until(()=>r.find(first.id).status==='done')
    assert.deepEqual(r.m.practice.filter(q=>q.op==='turn'&&q.ok).map(q=>q.amount),[12,135,-23])
  })

  test('a partial batch keeps only the remaining operations '+mode,()=>{
    let r=room()
    const first=r.order('Jump three times',{do:'jump',times:3})
    r.until(()=>r.m.result?.op==='jump'&&r.m.result.ok)
    const second=r.order('Check the horizon',turn(15))
    if(reload)r=r.reload()
    r.until(()=>r.find(first.id).status==='done')
    assert.equal(r.find(second.id).status,'done')
    assert.deepEqual(r.m.practice.filter(q=>q.ok).map(q=>q.op),['jump','turn','jump','jump'])
  })
}

for(const legacy of [false,true])test('a newer snack cannot satisfy the paused one'+(legacy?' in a legacy save':''),()=>{
  let r=room()
  const first=r.order('Have a snack',{do:'start',activity:'snack',target:'orange'})
  r.until(()=>r.m.doing?.from_eat===0)
  const second=r.order('Have something else',{do:'eat'})
  r.p.held='apple'
  r.until(()=>second.status==='done')
  if(legacy){
    first.state.from_eat=0 // Old saves retained the pre-interruption baseline.
    r=r.reload()
  }
  r.p.held='orange'
  r.until(()=>r.find(first.id).status==='done')
  assert.deepEqual(r.m.practice.filter(q=>q.op==='eat'&&q.ok).map(q=>q.result.split('.')[0]),['Ate the apple','Ate the orange'])
})

test('multiple paused orders resume in panel order without double dispatch',()=>{
  let r=room()
  const a=r.order('First',turn(12)),b=r.order('Second',turn(29)),c=r.order('Third',turn(-61))
  assert.deepEqual(r.m.tasks.map(q=>q.status),['active','paused','paused'])
  r.life.task('Leo','up',a.id)
  r=r.reload()
  r.until(()=>r.m.tasks.every(q=>q.status==='done'))
  assert.deepEqual(r.m.tasks.map(q=>q.id),[c.id,a.id,b.id])
  assert.deepEqual(r.m.practice.filter(q=>q.ok).map(q=>q.amount),[-61,12,29])
})

test('a reported failure cannot silently run again against a different hand',()=>{
  const r=room()
  const first=r.order('Try something',{do:'eat'})
  r.until(()=>r.p.queue.length>0)
  r.until(()=>r.m.result?.op==='eat'&&!r.p.action&&!r.p.queue.length,true)
  assert.equal(r.m.result.ok,false)
  const other=r.order('Check the surroundings',turn(17))
  r.p.held='orange'
  r.until(()=>other.status==='done'&&first.status==='active')
  r.until(()=>r.m.doing?.pending||r.p.queue.length||first.status==='done')
  assert.equal(r.m.doing?.lastFailed,true)
  assert.equal(r.m.doing?.job,null)
  assert.equal(r.p.held,'orange')
})

test('a completed nested activity keeps its own progress on interruption',()=>{
  const r=room()
  r.p.held='orange'
  const first=r.order('Take a break',{do:'start',activity:'snack',target:'orange'})
  r.until(()=>r.m.doing?.from_eat===0)
  r.until(()=>r.m.result?.op==='eat'&&r.m.result.ok,true)
  r.order('Look behind you',turn(164))
  r.until(()=>first.status==='done')
  assert.deepEqual(r.m.practice.filter(q=>q.ok).map(q=>q.op),['eat','turn'])
})
