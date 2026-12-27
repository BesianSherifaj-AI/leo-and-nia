import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createWorld,upgrade,tick,enqueue} from '../web/engine.js'
import {initPhysics} from '../web/physics.js'
import {land,lots,trees,treeMask,arenaSite} from '../web/places.js'
import {firstRoads,roadTool,onRoad} from '../web/roads.js'
import {siteSurvey} from '../web/arenaSite.js'
import {libraryAction,settle} from '../web/build.js'
import {fullValley,onLoop} from './lab/valley.mjs'

test('original geography and indices are unchanged, with room for villages and fields',()=>{
  const prefix={lots:lots.slice(0,53),trees:trees.slice(0,170),roads:firstRoads.slice(0,2)}
  // Byte comparison against the original unrounded coordinates in bc07b76.
  assert.equal(createHash('sha256').update(JSON.stringify(prefix)).digest('hex'),
    'fd0132f0ac725c8b7e2193247a39d8c0b8a50a9a9ddb6f4e243cfaa1b1f293a4')
  assert.ok(lots.length>=203&&trees.length>170)
  assert.equal(land.edge,130)
  for(const [i,l] of lots.entries()){
    assert.ok(Math.hypot(l.x,l.z)+5.4<land.edge)
    for(const q of lots.slice(0,i))assert.ok(Math.hypot(l.x-q.x,l.z-q.z)>10.5)
  }
  for(const [x,z,r] of [[25,-108,18],[-73,-28,16],[94,56,15]]){
    for(const q of [...lots,...trees])assert.ok(Math.hypot(x-q.x,z-q.z)>r)
  }
  const s=createWorld()
  assert.deepEqual(s.arenaSite,{x:arenaSite.x,z:arenaSite.z,yaw:0})
  const closed=firstRoads.find(r=>r.id==='outer')
  assert.deepEqual(closed.points[0],closed.points.at(-1))
  for(const r of firstRoads.filter(r=>r.id.startsWith('link'))){
    assert.equal(Math.round(10*Math.hypot(...r.points[0])),475)
    assert.ok(onRoad({roads:[closed]},...r.points[1]))
  }
  for(const road of firstRoads.slice(2)){
    for(let i=0;i<road.points.length;i++){
      const [x,z]=road.points[i],[u,v]=road.points[i+1]||[x,z]
      for(let j=0;j<=20;j++)for(const t of trees){
        const d=Math.hypot(x+(u-x)*j/20-t.x,z+(v-z)*j/20-t.z)
        assert.ok(d>road.width/2+.22,road.id)
      }
    }
  }
})
test('old null reconsidered once, no repaving, old and new tree indices survive restart',()=>{
  const s=fullValley(createWorld())
  const before=structuredClone(s.world),grid=structuredClone(s.grid)
  const t=performance.now()
  upgrade(s)
  console.log('First old-world survey and migration',Math.round((performance.now()-t)*10)/10,'ms')
  const a=s.arenaSite
  assert.ok(Math.hypot(a.x,a.z)>62+11.3&&siteSurvey(s).fits(a.x,a.z))
  assert.deepEqual(s.world,before);assert.deepEqual(s.grid,grid)
  for(const id of ['outer','link1','link2','arena-lane'])assert.ok(s.roads.some(r=>r.id===id),id)
  const spur=s.roads.find(r=>r.id==='arena-lane')
  assert.ok(onRoad({roads:s.roads.filter(r=>r.id==='outer')},...spur.points[0]))
  const [x,z]=spur.points.at(-1)
  assert.ok(Math.abs(Math.hypot(x-a.x,z-a.z)-13.4)<.01)
  assert.ok(roadTool(s,'You',{kind:'remove',id:'link2'}).ok)
  s.grid.felled.push(255)
  const saved=upgrade(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(saved.roads,s.roads);assert.deepEqual(saved.arenaSite,a)
  assert.deepEqual(treeMask(saved),treeMask(s))
  saved.arenaSite=null
  assert.equal(upgrade(saved).arenaSite,null)
  const blocked=fullValley(createWorld())
  blocked.grid.cells['0,1,113']=['brick',0,0,0]
  upgrade(blocked)
  assert.ok(!blocked.roads.some(r=>r.id==='link1'))
  assert.deepEqual(blocked.grid.cells['0,1,113'],['brick',0,0,0])
})
test('a house built on an unused plot keeps the plot',()=>{
  const s=createWorld(),l=lots[0]
  const key=[Math.floor(2*l.x),0,Math.floor(2*l.z)].join()
  s.grid.cells[key]=['brick',0,0,0]
  assert.equal(settle(s,{id:1,by:'Leo',name:'Model',cells:[[4,0,4,'#aaaaaa']]}),1)
  assert.deepEqual(s.grid.cells[key],['brick',0,0,0])
})
test('no automatic replacement, deliberate library moves require the maker or host',()=>{
  const s=createWorld()
  for(let i=0;i<400;i++)settle(s,{id:i,by:'Leo',name:'Tower '+i,cells:[[4,0,4,'#ababab']]})
  const copy=upgrade(JSON.parse(JSON.stringify(s)))
  assert.equal(libraryAction(copy,'Nia','shelve 0').ok,false)
  assert.equal(libraryAction(copy,'Leo','display 399').ok,false)
  assert.equal(copy.modelLibrary.length+copy.world.length,400)
  assert.ok(libraryAction(copy,'Leo','shelve 0').ok)
  assert.ok(libraryAction(copy,'Leo','display 399').ok)
  assert.equal(copy.world.at(-1).lot,0)
  assert.equal(copy.modelLibrary.at(-1).id,0)
})
test('full synthetic valley, actual walk from door to mat and a complete driven outer lap',async()=>{
  const s=upgrade(fullValley(createWorld())),p=s.people.Leo
  s.people.You.away=true
  Object.assign(p,{x:0,z:6.9,yaw:Math.PI})
  enqueue(s,'Leo',[{op:'go',to:'arena',run:true}])
  for(let i=0;i<2700&&(p.action||p.queue.length);i++)tick(s,1/30)
  assert.ok(s.minds.Leo.result.ok,p.touch)
  assert.ok(Math.hypot(p.x-s.arenaSite.x,p.z-s.arenaSite.z)<1.24)
  await initPhysics(s)
  const t=onLoop(s)
  let metres=0
  enqueue(s,'Leo',[{op:'drive',command:'outer',kmh:35}])
  for(let i=0;i<5400&&(p.action||p.queue.length);i++){
    const {x,z}=t
    tick(s,1/60)
    metres+=Math.hypot(t.x-x,t.z-z)
    assert.ok(onRoad(s,t.x,t.z))
  }
  assert.match(p.touch,/Completed the outer lap/)
  assert.ok(metres>570)
  console.log('Car travelled',metres.toFixed(2),'m')
})
