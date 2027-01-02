import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick,upgrade} from '../web/engine.js'
import {surfaces} from '../web/places.js'
import {god} from '../web/god.js'
import {carryPace} from '../web/weight.js'
import {walk} from '../web/open.js'
import {put} from '../web/grid.js'

function run(s,action,seconds=45){
  const p=s.people.Leo,m=s.minds.Leo,before=m.result
  enqueue(s,'Leo',[action])
  for(let i=0;i<seconds*10&&(p.queue.length||p.action);i++)tick(s,.1)
  if(m.result!==before)return m.result
}

function field(){
  const s=createWorld()
  s.people.You.away=true
  Object.assign(s.people.Leo,{x:0,z:15,yaw:Math.PI})
  return s
}

for(const [amount,load] of [[40,0],[30,24]])test('F6 a clear '+amount+' metre walk gets enough time'+(load?' carrying a heavy cube':''),()=>{
  const start=()=>{
    const s=field()
    if(load){
      s.items.cube.mass=load
      god(s).give('Leo','cube')
      assert.ok(carryPace(s,'Leo')<1)
    }
    return s
  }
  // Verify the same lane is passable in two shorter walks.
  const control=start()
  for(let i=0;i<2;i++)assert.ok(run(control,{op:'walk',amount:amount/2})?.ok,control.people.Leo.touch)
  assert.ok(Math.abs(control.people.Leo.z-15-amount)<.01)
  const s=start(),p=s.people.Leo
  const r=run(s,{op:'walk',amount})
  assert.ok(r?.ok&&Math.abs(p.z-15-amount)<.01,'Leo stops after '+(p.z-15).toFixed(2)+' of '+amount+' clear metres. '+r?.result)
})

test('F8 an exact target inside the table reports the furniture blocking it',()=>{
  const s=createWorld()
  s.people.You.away=true
  const {x,z}=surfaces.table
  const r=run(s,{op:'go',to:{x,z}})
  assert.equal(r?.ok,false)
  assert.match(r.result,/table/i,'The host cannot tell the table is in the way. '+r.result)
})

test('F8 a destination occupied by Nia names her when Leo cannot get there',()=>{
  const s=field(),p=s.people.Leo
  Object.assign(s.people.Nia,{x:0,z:18})
  p.z=15.9
  for(let x=-3;x<=3;x++)for(let z=33;z<=39;z++)if(Math.abs(x)===3||z===33||z===39)for(let y=0;y<4;y++)put(s,x,y,z,['stone',0])
  const r=run(s,{op:'go',to:{x:0,z:18}})
  assert.ok(r&&!r.ok&&/Nia/.test(r.result),'Nia occupies the destination. After '+s.time.toFixed(1)+' seconds Leo reports '+(r?.result||'nothing')+' at '+p.x+', '+p.z)
})

for(const from of [16.3,15.2])test('F8 Leo walks around a wall to a free spot beside Nia, starting '+(18-from).toFixed(1)+' m away',()=>{
  const s=field(),p=s.people.Leo,q=s.people.Nia
  Object.assign(q,{x:0,z:18})
  p.z=from
  for(let x=-6;x<=6;x++)for(let y=0;y<4;y++)put(s,x,y,34,['stone',0])
  const r=run(s,{op:'go',to:{x:0,z:18}})
  assert.equal(r?.result,'Stopped beside the spot: Nia is standing on it.')
  assert.ok(r.ok)
  assert.deepEqual([q.x,q.z],[0,18])
  assert.ok(p.z>17.5&&Math.abs(Math.hypot(p.x-q.x,p.z-q.z)-.64)<=.045,'Leo stands at '+p.x+', '+p.z)
})

test('F8 an occupied destination with a clear approach uses the adjacent spot',()=>{
  const s=field(),p=s.people.Leo,q=s.people.Nia
  Object.assign(q,{x:0,z:18})
  const r=run(s,{op:'go',to:{x:0,z:18}})
  assert.ok(r?.ok,r?.result)
  assert.equal(r.result,'Stopped beside the spot: Nia is standing on it.')
  assert.deepEqual([q.x,q.z],[0,18])
  assert.ok(Math.abs(Math.hypot(p.x-q.x,p.z-q.z)-.64)<=.045)
})

test('F8 following someone through a locked door reports the lock',()=>{
  const s=field()
  s.locked=true
  const r=run(s,{op:'follow',to:'Nia',seconds:2})
  assert.equal(r?.ok,false,'Leo reports following Nia through a locked door. '+r?.result)
  assert.match(r.result,/locked/i,'Leo could not follow but the host never learns the door was locked. '+r.result)
})

for(const reload of ['', 'reload', 'legacy reload'])test('F5 moving the apple invalidates the old table destination'+(reload?' across '+reload:''),()=>{
  let s=createWorld()
  s.people.You.away=true
  enqueue(s,'Leo',[{op:'go',to:'apple'}])
  tick(s,.4)
  assert.ok(s.people.Leo.action?.edge)
  god(s).item('apple',{x:0,z:16})
  if(reload==='legacy reload')delete s.people.Leo.action.edgeItem
  if(reload)s=upgrade(JSON.parse(JSON.stringify(s)))
  const p=s.people.Leo
  for(let i=0;i<450&&p.action;i++)tick(s,.1)
  const apple=s.items.apple,r=s.minds.Leo.result,d=Math.hypot(apple.x-p.x,apple.z-p.z)
  assert.ok(r?.ok&&d<1.5,'Leo reports “'+r?.result+'” with the apple '+d.toFixed(1)+' metres away')
})

test('F8 a short follow cannot claim success at a locked door before retries run out',()=>{
  const s=field()
  s.locked=true
  const r=run(s,{op:'follow',to:'Nia',seconds:.05})
  assert.equal(r?.ok,false)
  assert.match(r.result,/locked/i)
})

test('F8 a temporary obstruction does not spoil a later successful follow',()=>{
  const s=field(),p=s.people.Leo
  s.locked=true
  enqueue(s,'Leo',[{op:'follow',to:'Nia',seconds:1}])
  tick(s,.05)
  assert.match(p.action.walkFailure,/locked/i)
  s.locked=false
  for(let i=0;i<16&&p.action;i++)tick(s,.1)
  assert.ok(s.minds.Leo.result?.ok)
  assert.ok(p.z<15)
})

test('F8 separate door closures do not accumulate failed attempts while following',()=>{
  const s=field(),p=s.people.Leo
  Object.assign(p,{z:18,yaw:0})
  enqueue(s,'Leo',[{op:'follow',to:'Nia',seconds:3}])
  for(let i=0;i<7;i++){
    const z=p.z
    s.locked=true;tick(s,.025)
    assert.match(p.action?.walkFailure||'',/locked/i,'closure '+(i+1))
    s.locked=false;tick(s,.1)
    assert.ok(p.z<z,'no movement after closure '+(i+1))
  }
  for(let i=0;i<70&&p.action;i++)tick(s,.05)
  assert.ok(s.minds.Leo.result?.ok,s.minds.Leo.result?.result)
})

test('F4 a single circle cannot dodge forever when Nia occupies its starting point',()=>{
  const start=()=>{
    const s=field()
    Object.assign(s.people.You,{away:false,x:0,z:20})
    return s
  }
  const lap={op:'circle',to:'You',times:1}
  assert.ok(run(start(),lap,20)?.ok)
  const s=start(),p=s.people.Leo
  Object.assign(s.people.Nia,{x:0,z:18.7})
  const r=run(s,lap,100)
  assert.ok(r,'Leo is still trying to start one circle after 100 seconds. '+p.touch+' with timeout '+p.action?.limit+' seconds')
})

test('boundary inputs through the normal action queue produce finite motion and a result',()=>{
  for(const action of [
    {op:'go',to:{x:0,z:15},speed:0},
    {op:'go',to:{x:0,z:16},speed:0},
    {op:'go',to:{x:Number.MAX_VALUE,z:Number.MAX_VALUE}},
    {op:'walk',amount:0}
  ]){
    const s=field(),p=s.people.Leo
    enqueue(s,'Leo',[action])
    for(let i=0;i<3000&&(p.action||p.queue.length);i++){
      tick(s,.1)
      assert.ok([p.x,p.z,p.yaw,p.action?.walkAllowance??0,p.action?.limit??0].every(Number.isFinite))
    }
    assert.ok(s.minds.Leo.result,JSON.stringify(action))
  }
})

test('a lying resident cannot walk and a plain saved route resumes',()=>{
  const s=field(),p=s.people.Leo
  assert.ok(run(s,{op:'sitdown'}).ok)
  assert.ok(run(s,{op:'lie'}).ok)
  assert.equal(run(s,{op:'walk',amount:1}).ok,false)
  assert.equal(p.z,15)
  assert.ok(run(s,{op:'getup'}).ok)
  enqueue(s,'Leo',[{op:'go',to:'0, 20'}])
  tick(s,.75)
  assert.ok(p.z>15&&p.action)
  const copy=upgrade(JSON.parse(JSON.stringify(s)))
  for(let i=0;i<60;i++){
    tick(s,.1)
    tick(copy,.1)
  }
  assert.ok(copy.minds.Leo.result.ok&&s.minds.Leo.result.ok)
  assert.equal(copy.people.Leo.z,p.z)
})

for(const target of ['telescope','gallery','board'])test('two walkers share '+target+' without sharing a stance',()=>{
  const s=createWorld(),names=['Leo','Nia']
  s.people.You.away=true
  for(const [i,n] of names.entries()){
    Object.assign(s.people[n],target==='board'?{x:0,z:-2+i*.8}:{x:3+i,z:0})
    enqueue(s,n,[{op:target==='board'?'approach':'station',target,...(target==='gallery'?{amount:2}:{})}])
  }
  for(let i=0;i<500&&names.some(n=>s.people[n].action||s.people[n].queue.length);i++)tick(s,.05)
  for(const n of names)assert.ok(s.minds[n].result?.ok,n+' '+JSON.stringify(s.minds[n].result))
  const {Leo:l,Nia:r}=s.people
  assert.ok(Math.hypot(l.x-r.x,l.z-r.z)>=.45)
})

test('a walker routes around an idle resident without moving them',()=>{
  const s=field(),q=s.people.Nia
  Object.assign(q,{x:0,z:16.5})
  const r=run(s,{op:'go',to:{x:0,z:19}},10)
  assert.ok(r?.ok,JSON.stringify(r))
  assert.ok(s.people.Leo.z>18.5)
  assert.deepEqual([q.x,q.z],[0,16.5])
})

test('a trapped walker reports the resident even when every lateral step fails',()=>{
  const s=field(),p=s.people.Leo,a={op:'go'},q=s.people.Nia
  Object.assign(q,{x:0,z:15.59})
  const k={rest(){},blocked:()=> 'Nia',move(){a.blocker='Nia';return false}}
  for(let i=0;i<40;i++){
    s.time+=.05
    if(walk(s,'Leo',p,a,{x:0,z:19},.1,.05,k)===false)break
  }
  assert.match(a.walkFailure||'',/Nia/)
})

test('the final telescope adjustment cannot walk through a resident',()=>{
  const s=createWorld(),p=s.people.Leo,q=s.people.Nia
  Object.assign(p,{x:5.02,z:-.75})
  Object.assign(q,{x:5.6,z:-.12})
  const r=run(s,{op:'scope',az:0,alt:20,fov:8})
  assert.equal(r?.ok,false)
  assert.equal(r.blocker,'Nia')
  assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>=.58)
})
