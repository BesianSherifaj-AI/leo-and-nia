import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {plan,straight} from '../web/nav.js'
import {surfaces} from '../web/places.js'

const table=surfaces.table,tau=2*Math.PI
const clear=(x,z)=>Math.abs(x-table.x)>=table.rx+.26||Math.abs(z-table.z)>=table.rz+.26
const angle=p=>Math.atan2(p.x-table.x,p.z-table.z)

test('a free 20 cm approach beside a corner remains reachable between grid centres',()=>{
  const s=createWorld(),from={x:2.8451,z:-.0351,y:0},goal={x:2.1177,z:.62}
  assert.equal(straight(s,'Leo',from,goal,clear),false)
  // The nearest usable half-metre grid centre is 39 cm from this point.
  const via={x:1.75,z:.75}
  assert.ok(Math.hypot(via.x-goal.x,via.z-goal.z)>.375)
  assert.ok(straight(s,'Leo',via,goal,clear))
  const {path}=plan(s,'Leo',from,goal,.2,clear,100)
  assert.ok(path)
  let p=from
  for(const q of path){
    assert.ok(straight(s,'Leo',p,q,clear))
    p=q
  }
  assert.ok(Math.hypot(p.x-goal.x,p.z-goal.z)<=.2)
  // A real wall still separates the goal from every free approach.
  const wall=(x,z)=>clear(x,z)&&(x<1.6||x>2.6||z<.1||z>1.2)
  assert.equal(plan(s,'Leo',from,goal,.2,wall,100).path,null)
})

test('a reachable approach beside a blocked goal never appends the blocked centre',()=>{
  const s=createWorld(),from={x:.25,z:.25,y:0},goal={x:.9,z:.25}
  const {path}=plan(s,'Leo',from,goal,.2,x=>x<.8,100)
  assert.deepEqual(path,[{x:.75,z:.25}])
})

const laps=[
  {name:'Leo',run:false,reverse:false},
  ...['Leo','Nia'].flatMap(name=>[false,true].map(reverse=>({name,run:true,reverse})))
]
for(const {name,run,reverse} of laps)test(name+' '+(run?'runs':'walks')+' three table laps '+(reverse?'in reverse':'forward'),t=>{
  const s=createWorld(),p=s.people[name]
  s.rng=3;s.settings.auto=false;s.settings.manner='order'
  enqueue(s,name,[{op:'circle',to:'table',times:3,run,reverse}])
  let on=false,turn=0,peak=0
  for(let i=0;i<800&&(p.queue.length||p.action);i++){
    const x=p.x,z=p.z,previous=angle(p)
    tick(s,.05)
    assert.ok(clear(p.x,p.z),'crossed the table')
    const step=Math.hypot(p.x-x,p.z-z)
    peak=Math.max(peak,step/.05)
    if(p.action?.on)on=true
    if(on){
      const d=angle(p)-previous
      turn+=Math.atan2(Math.sin(d),Math.cos(d))
    }
  }
  const turns=turn/tau*(reverse?-1:1)
  t.diagnostic(JSON.stringify({run,seconds:s.time,turns,peak}))
  assert.ok(s.minds[name].practice.at(-1)?.ok,p.touch)
  assert.ok(turns>2.98&&turns<3.03,'actual revolutions '+turns)
  assert.ok(peak<=(run?3.31:1.56),'step exceeded pace '+peak)
  if(run)assert.ok(peak>3)
})
