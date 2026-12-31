import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,obstacleAt,tick} from '../web/engine.js'
import {boardSpots} from '../web/places.js'
import {itemHeight} from '../web/item-spec.js'
import {rig,mind} from './life-rig.js'
import {goalFor} from '../web/life.js'

const dt=1/60
function fixture(who,id,s=createWorld()){
  const p=s.people[who],b=s.items[id]
  s.open=true
  for(const [n,q] of Object.entries(s.people))q.away=n!==who
  Object.assign(p,{x:b.x,z:b.z+1.35,yaw:0})
  if(id==='pen3'){
    const {yaw}=boardSpots[1]
    Object.assign(p,{x:b.x-1.35*Math.sin(yaw),z:b.z+1.35*Math.cos(yaw),yaw})
  }
  for(const m of Object.values(s.minds))m.asks=[]
  s.minds[who].map[id]={x:b.x,y:b.y,z:b.z,at:s.time}
  return {s,p,b}
}
function run(s,who,steps,sample=()=>{}){
  const p=s.people[who]
  enqueue(s,who,steps)
  for(let i=0;i<60*36&&(p.action||p.queue.length);i++){tick(s,dt);sample(p)}
  assert.ok(!p.action&&!p.queue.length,'action did not finish')
  return s.minds[who].result
}

test('each resident reaches each tray pen from the stance chosen by approach',t=>{
  const failures=[]
  for(const who of ['Leo','Nia'])for(const id of ['pen','pen2','pen3']){
    const {s,p,b}=fixture(who,id)
    const approach=run(s,who,id==='pen3'?[{op:'go',to:id,near:1.3},{op:'approach',target:id,board:'garden'}]:[{op:'approach',target:id}])
    let gap=Infinity,limit
    const stance=[p.x,p.z].map(v=>v.toFixed(3)).join(', ')
    const take=run(s,who,[{op:'take',target:id}],p=>{
      if(p.action?.contactAt!=null&&!p.held){
        gap=Math.min(gap,Math.hypot(p.hand.x-b.x,p.hand.y-b.y,p.hand.z-b.z))
        limit=p.motor.right.clipped
      }
    })
    t.diagnostic(who+' '+id+' at ('+stance+'): '+(gap*100).toFixed(2)+' cm, '+(limit||'clear')+'; '+take.result)
    if(!approach.ok||!take.ok||p.held!==id||gap>.015)failures.push([who,id,approach.result,take.result])
  }
  assert.deepEqual(failures,[])
})

test('a pen pickup attempts a different free stance when the obvious one is occupied',()=>{
  const who='Nia',id='pen2',{s,p,b}=fixture(who,id),peer=s.people.Leo
  Object.assign(peer,{away:false,x:b.x+.52,z:-3.40,yaw:0})
  Object.assign(p,{x:b.x-.7,z:-2.7})
  let closest=Infinity
  const result=run(s,who,[{op:'approach',target:id},{op:'take',target:id}],p=>{
    closest=Math.min(closest,Math.hypot(p.x-peer.x,p.z-peer.z))
  })
  assert.ok(closest>=.58-1e-6)
  assert.equal(result.ok,true,result.result)
  assert.equal(p.held,id)
})

test('a solved-arm shortfall retries at up to three distinct stances before a take fails',t=>{
  for(const who of ['Leo','Nia'])for(const tilt of [12,25]){
    const id='pen2',{s,p,b}=fixture(who,id)
    Object.assign(p,{x:b.x,z:b.z+.81,joints:{torsoPitch:tilt}})
    s.cast[who].look={...s.cast[who].look,height:1.95}
    const attempts=new Map()
    const result=run(s,who,[{op:'take',target:id}],p=>{
      if(p.action?.contactAt!=null&&!p.held){
        const stance=[p.x,p.z].map(v=>v.toFixed(3)).join(', ')
        const gap=Math.hypot(p.hand.x-b.x,p.hand.y-b.y,p.hand.z-b.z)
        attempts.set(stance,Math.min(attempts.get(stance)??Infinity,gap))
      }
    })
    t.diagnostic(who+' '+tilt+'°: '+[...attempts].map(([spot,gap])=>spot+' = '+(gap*100).toFixed(2)+' cm').join(' / ')+'; '+result.result)
    assert.ok(attempts.size>1&&attempts.size<=4)
    const gaps=[...attempts.values()]
    assert.ok(gaps[0]>.015)
    if(tilt===12){
      assert.equal(result.ok,true,result.result)
      assert.equal(p.held,id)
      assert.ok(gaps.at(-1)<=.015)
    }else{
      assert.equal(attempts.size,4)
      assert.equal(result.ok,false)
      assert.equal(p.held,null)
      assert.match(result.result,/Right hand stopped [\d.]+ cm short of pen2: arm at full reach/)
    }
  }
})

test('an occupied tray sends a bounded request and leaves the peer in control',()=>{
  const who='Nia',id='pen2',{s,p,b}=fixture(who,id),peer=s.people.Leo
  b.z=-4.12;s.minds[who].map[id].z=b.z
  Object.assign(peer,{away:false,x:b.x,z:-3.44,yaw:0})
  let asked=0
  const result=run(s,who,[{op:'approach',target:id},{op:'take',target:id}],p=>{
    asked=Math.max(asked,s.minds.Leo.asks.length)
    assert.notEqual(p.held,id)
    assert.equal(peer.z,-3.44)
    assert.notEqual(obstacleAt(s,who,p.x,p.z,p.y),'Leo')
  })
  assert.equal(asked,1)
  assert.equal(result.ok,false)
  assert.match(result.result,/Leo.*pen2/)
})

test('a loose pen can be approached again away from a tray',()=>{
  const who='Leo',id='pen2',{s,p,b}=fixture(who,id)
  Object.assign(b,{x:0,z:-1.5,y:itemHeight(id,b)})
  Object.assign(p,{x:0,z:-.61})
  let retried=false
  const result=run(s,who,[{op:'take',target:id}],p=>{retried||=!!p.action?.penShortfall})
  assert.ok(retried)
  assert.equal(result.ok,true,result.result)
  assert.equal(p.held,id)
})

test('a blocked pickup retries after the peer accepts through the request handler',async()=>{
  const reply=mind({asked:{answer:'yes, now',say:''},act:{steps:[{do:'walk',forward:0,right:1.4}],finished:true,then:'finished'}})
  const {s,run:simulate}=rig({brain:reply.brain})
  const who='Nia',id='pen2',{p,b}=fixture(who,id,s),peer=s.people.Leo
  s.settings.auto=false
  for(const m of Object.values(s.minds))m.initiative=false
  b.z=-4.12;s.minds[who].map[id].z=b.z
  Object.assign(peer,{away:false,x:b.x,z:-3.44,yaw:0})
  enqueue(s,who,[{op:'approach',target:id},{op:'take',target:id}])
  await simulate(10,()=>assert.ok(Math.hypot(p.x-peer.x,p.z-peer.z)>=.58-1e-6))
  assert.equal(reply.asked.filter(([kind])=>kind==='asked').length,1)
  assert.ok(Math.abs(peer.x-b.x)>1)
  assert.equal(s.minds.Nia.result?.ok,true,s.minds.Nia.result?.result)
  assert.equal(p.held,id)
})

test('the blocking resident can decline through the existing peer request path',async()=>{
  const reply=mind({asked:{answer:'no',say:''}}),{s,run}=rig({brain:reply.brain})
  const who='Nia',id='pen2',{p,b}=fixture(who,id,s),peer=s.people.Leo
  for(const m of Object.values(s.minds))m.initiative=false
  b.z=-4.12;s.minds[who].map[id].z=b.z
  Object.assign(peer,{away:false,x:b.x,z:-3.44,yaw:0})
  enqueue(s,who,[{op:'approach',target:id},{op:'take',target:id}])
  await run(8)
  const asks=reply.asked.filter(([kind])=>kind==='asked')
  assert.equal(asks.length,1)
  assert.equal(asks[0][1].name,'Leo')
  assert.equal(asks[0][1].from,'Nia')
  assert.match(asks[0][1].text,/step aside/)
  assert.equal(peer.z,-3.44)
  assert.equal(p.held,null)
  assert.match(s.minds.Nia.result.result,/Blocked by Leo.*pen2/)
})

test('a measured grip shortfall remains beside the named obstruction',()=>{
  const who='Nia',id='pen2',{s,p,b}=fixture(who,id)
  Object.assign(p,{x:b.x+.59,z:b.z+.55,joints:{torsoPitch:25}})
  s.cast.Nia.look={...s.cast.Nia.look,height:1.95}
  Object.assign(s.people.Leo,{away:false,x:b.x,z:-3.44})
  let measured
  const result=run(s,who,[{op:'take',target:id}],p=>{
    assert.notEqual(obstacleAt(s,who,p.x,p.z,p.y),'Leo')
    measured=p.action?.penShortfall||measured
  })
  assert.match(measured,/Right hand stopped [0-9.]+ cm short of pen2: arm at full reach/)
  assert.ok(result.result.includes(measured))
  assert.match(result.result,/Blocked by Leo/)
  assert.equal(p.held,null)
})

test('an accepted after-this request cannot move the peer once the pickup has expired',async()=>{
  const reply=mind({asked:{answer:'yes, after this',say:''},stroke:{mode:'later',seconds:180},
    act:{steps:[{do:'walk',forward:0,right:1.4}],finished:true,then:'finished'}})
  const {s,life,run:simulate}=rig({brain:reply.brain}),{p,b}=fixture('Nia','pen2',s),peer=s.people.Leo
  s.settings.speed=1;s.settings.auto=false
  for(const m of Object.values(s.minds))m.initiative=false
  b.z=-4.12;s.minds.Nia.map.pen2.z=b.z
  Object.assign(peer,{away:false,x:b.x,z:-3.44,yaw:0,held:'pen'})
  const row=life.order('Leo',{text:'Draw an apple',goal:goalFor('draw','apple')})
  enqueue(s,'Nia',[{op:'approach',target:'pen2'},{op:'take',target:'pen2'}])
  let tray
  await simulate(10,()=>{tray??=s.minds.Leo.tasks.find(q=>q!==row);assert.equal(peer.x,b.x)})
  assert.equal(reply.asked.filter(([kind])=>kind==='asked').length,1)
  assert.equal(tray?.status,'stopped')
  assert.match(tray.result,/pen tray expired/)
  life.task('Leo','drop',row.id,row.given)
  await simulate(5)
  assert.equal(peer.x,b.x)
  assert.equal(p.held,null)
  assert.equal(reply.asked.filter(([kind])=>kind==='act').length,0)
})

test('a pen in the hand of the other resident is named as that, not as a blocked way',()=>{
  const s=createWorld(),p=s.people.Leo
  Object.assign(s.people.Nia,{x:.6,z:-3.3,held:'pen'})
  for(const op of ['approach','take']){
    enqueue(s,'Leo',[{op,target:'pen'}])
    for(let i=0;i<200&&(p.action||p.queue.length);i++)tick(s,.05)
    assert.match(s.minds.Leo.result.result,/The pen is in Nia’s hand\./)
  }
})
