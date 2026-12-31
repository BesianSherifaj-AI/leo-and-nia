import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,move,tick} from '../web/engine.js'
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

test('a run bypasses a standing resident before using the destination stopping radius',()=>{
  const s=createWorld(),{Leo:p,Nia:q}=s.people
  s.people.You.away=true
  Object.assign(p,{x:0,z:15,yaw:Math.PI});Object.assign(q,{x:0,z:17})
  enqueue(s,'Leo',[{op:'go',to:{x:0,z:20},run:true,near:.65}])
  let bypass=false,nearest=Infinity
  for(let i=0;i<400&&(p.action||p.queue.length);i++){
    tick(s,.025)
    bypass||=!!p.action?.bypass?.length
    nearest=Math.min(nearest,Math.hypot(p.x-q.x,p.z-q.z))
  }
  assert.ok(bypass,'the runner used a side point')
  assert.ok(s.minds.Leo.result?.ok,s.minds.Leo.result?.result||'the runner did not finish')
  assert.ok(p.z>19.3&&nearest>=.58)
  assert.deepEqual([q.x,q.z],[0,17])
})

test('energy loss extends the circle approach once to allow finishing on foot',()=>{
  const s=createWorld(),p=s.people.Leo
  s.people.You.away=s.people.Nia.away=true
  enqueue(s,'Leo',[{op:'circle',to:'table',times:1,run:true}])
  tick(s,.05)
  const a=p.action,limit=a.entryLimit
  assert.ok(limit>0&&!a.on)
  a.t=limit-.01
  s.minds.Leo.mood.energy=0
  tick(s,.05)
  assert.equal(p.action,a)
  assert.equal(a.run,false)
  assert.ok(a.entryLimit>limit)
  const walkingLimit=a.entryLimit
  tick(s,.05)
  assert.equal(a.entryLimit,walkingLimit)
  for(let i=0;i<600&&p.action;i++)tick(s,.05)
  assert.ok(s.minds.Leo.result?.ok,s.minds.Leo.result?.result)
})

test('collision probes share the piano placement within a tick and refresh it the next tick',()=>{
  const s=createWorld()
  let lookups=0
  s.instruments=new Proxy({}, {get(target,key){if(key==='piano')lookups++;return target[key]}})
  for(let i=0;i<20;i++)assert.ok(move(s,'Leo',.002,0))
  assert.equal(lookups,1)
  s.time+=1/60
  assert.ok(move(s,'Leo',.002,0))
  assert.equal(lookups,2)
})
