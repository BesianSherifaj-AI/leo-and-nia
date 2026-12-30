// MUTATION: egg/web/life.js, line 1685, old: if(row.must&&i>=0)m.tasks.splice(i,0,row);else m.tasks.push(row), new: if(false)m.tasks.splice(i,0,row);else m.tasks.push(row)
// MUTATION: egg/web/life.js, line 2033, old: for(const r of s.minds[n].tasks)if(ripe(r)&&r.from)closeRow(n,r.id,'stopped','Stopped'), new: for(const r of s.minds[n].tasks)if(false)closeRow(n,r.id,'stopped','Stopped')
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

function fixture(){
  const s=createWorld(),calls=[]
  s.settings={auto:false,manner:'order',voice:false}
  const life=createLife(s,{ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},
    model:()=>({ready:true,room:16384,sees:false}),
    brain(kind,context){
      const answer=Promise.withResolvers()
      calls.push({kind,context,answer})
      return answer.promise
    }})
  async function step(){
    tick(s,.05)
    life.step(.05)
    await new Promise(setImmediate)
  }
  return {life,calls,step,body:s.people.Leo,mind:s.minds.Leo}
}

test('the panel and the acting mind put waiting host orders ahead of an accepted peer request',async()=>{
  const {life,calls,step,mind}=fixture()
  life.task('Leo','add',null,'Inspect the lamp')
  life.order('Leo',{text:'Check the bench',from:'Nia',soft:true,when:'after'})
  life.task('Leo','add',null,'Check the gate')
  life.task('Leo','add',null,'Check the path')
  await step()
  assert.equal(calls.length,1)
  const [{kind,context}]=calls
  assert.deepEqual([kind,context.name,context.task,context.must],['act','Leo','Inspect the lamp',true])
  assert.deepEqual(context.queue,[
    'order from your host: Check the gate',
    'order from your host: Check the path',
    'Nia asked you: Check the bench'
  ])
  assert.deepEqual(mind.tasks.map(row=>row.text),['Inspect the lamp','Check the gate','Check the path','Check the bench'])
})

test('Stop retires waiting orders as well as the one already with the mind',async()=>{
  const {life,calls,step,mind}=fixture()
  life.task('Leo','add',null,'Inspect the lamp')
  life.task('Leo','add',null,'Check the gate')
  await step()
  assert.deepEqual(mind.tasks.map(row=>row.status),['active','waiting'])
  assert.equal(calls.length,1)
  life.stop('Leo')
  calls[0].answer.resolve({steps:[],then:'finished'})
  life.resume('Leo')
  await step()
  assert.deepEqual(mind.tasks.map(row=>row.status),['stopped','stopped'])
  assert.ok(!mind.doing)
  assert.equal(calls.length,1)
})

for(const finish of [false,true])test('late task commands cannot change a '+(finish?'finished':'stopped')+' row',async()=>{
  const {life,calls,step,mind}=fixture()
  life.order('Leo',{text:'Turn',steps:[{do:'turn',degrees:4}],fin:true})
  const row=mind.tasks[0]
  if(finish){
    for(let i=0;i<160&&row.status==='active';i++)await step()
    assert.equal(row.status,'done')
  }else life.stop('Leo')
  life.task('Leo','add',null,'Next')
  const before=structuredClone(mind.tasks)
  for(const what of ['now','now','edit','up','down','drop']){
    life.task('Leo',what,row.id,'Changed')
    assert.deepEqual(mind.tasks,before,what)
  }
  assert.equal(calls.length,0)
})

for(const active of [true,false])test('Remove on a '+(active?'walking':'finished')+' row removes it and leaves the body still',async()=>{
  const {life,mind,step,body}=fixture()
  life.order('Leo',{text:'Move',steps:[active?{do:'walk',forward:4}:{do:'turn',degrees:4}],fin:true})
  const [row]=mind.tasks
  for(let i=0;i<(active?10:100);i++)await step()
  assert.equal(row.status,active?'active':'done')
  life.task('Leo','drop',row.id)
  assert.deepEqual(mind.tasks,[])
  assert.equal(mind.doing,null)
  const {x,z}=body
  for(let i=0;i<40;i++)await step()
  assert.equal(Math.hypot(body.x-x,body.z-z),0)
})

test('only Stop and remove can change an active row from the panel',async()=>{
  const {life,mind,step}=fixture()
  life.task('Leo','add',null,'Check the gate')
  life.task('Leo','add',null,'Check the bench')
  await step()
  const [row]=mind.tasks,before=structuredClone(mind.tasks),work=mind.doing
  assert.equal(row.status,'active')
  for(const what of ['edit','down','now']){
    life.task('Leo',what,row.id,what==='edit'?'Changed':row.given)
    assert.deepEqual(mind.tasks,before,what)
    assert.equal(mind.doing,work)
  }
})
