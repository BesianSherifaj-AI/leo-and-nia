import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld,upgrade,enqueue,tick,snapPose} from '../web/engine.js'
import {land,arenaSite,trees,treeMask,treeHidden,treeAt,courtPoint,courtLocal,lots,worldLandmarks} from '../web/places.js'
import {siteSurvey,siteAt} from '../web/arenaSite.js'
import {arenaCommand,arenaObstacle,arenaInfo} from '../web/arena.js'
import {track,gameTick} from '../web/arenaGames.js'
import {flightCommand,flightTick} from '../web/arenaFlight.js'
import {arenaShot} from '../web/arenaStream.js'
import {whereIs} from '../web/open.js'
import {mapDoc} from '../web/apps/map.js'
import {placeCommand} from '../web/plans.js'
import {transformSelection} from '../web/worldeditor.js'
import {canPlace} from '../web/grid.js'
import {roadTool} from '../web/roads.js'
import {populate} from './lab/arenaSite.mjs'

const restart=s=>upgrade(JSON.parse(JSON.stringify(s)))
const move=(s,n,at)=>placeCommand(s,n,{op:'move',id:'arena',at})
const first=siteAt(arenaSite.x,arenaSite.z),second=siteAt(7.51,-17.45)
const dist=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z)
function walk(s){
  const p=s.people.Leo
  s.people.You.away=true
  Object.assign(p,{x:0,z:6.9,yaw:Math.PI});snapPose(s,'Leo')
  enqueue(s,'Leo',[{op:'go',to:'arena',run:true}])
  for(let i=0;i<1800&&(p.queue.length||p.action);i++)tick(s,1/30)
  assert.equal(s.minds.Leo.result?.ok,true,s.minds.Leo.result?.result)
  assert.ok(dist(p,s.arenaSite)<1.23)
}
function check(s){
  const a=s.arenaSite
  assert.ok(Math.hypot(a.x,a.z)+11.3<=land.edge)
  // Measure to the nearest edge of each block, even on upper floors.
  for(const key in s.grid.cells){
    const [x,,z]=key.split(',').map(Number)
    assert.ok(Math.hypot(Math.max(x/2-a.x,a.x-(x+1)/2,0),Math.max(z/2-a.z,a.z-(z+1)/2,0))>11.3,key)
  }
  assert.ok(dist(whereIs(s,'Leo','arena'),a)<1e-6)
  assert.ok(dist(mapDoc(s,'arena').target,a)<1e-6)
  assert.ok(dist(worldLandmarks(s).arena,a)<1e-6)
  const shot=arenaShot(s,class {constructor(x,y,z){Object.assign(this,{x,y,z})}})
  assert.ok(dist(shot.target,a)<1e-6)
  const eye=courtLocal(a,shot.pos)
  assert.ok(Math.abs(eye.z-11.7)<1e-6&&eye.x>0)
  for(const [z,blocked] of [[7,false],[-7,true],[0,false]]){
    const p=courtPoint(a,0,z)
    assert.equal(arenaObstacle(s,p.x,p.z),blocked)
  }
  assert.ok(trees.every((t,i)=>treeHidden(s,i)||dist(t,a)>11.3))
  walk(s)
}
test('ten older worlds preserve all construction, choose once and walk from the door',()=>{
  assert.deepEqual(createWorld().arenaSite,first)
  for(let seed=0;seed<10;seed++){
    const raw=populate(createWorld(),seed),before=JSON.stringify(raw.grid.cells),felled=raw.grid.felled.slice()
    const s=restart(raw),a=s.arenaSite
    assert.equal(JSON.stringify(s.grid.cells),before)
    assert.deepEqual(s.grid.felled,felled)
    assert.ok(Object.hasOwn(s,'arenaSite'))
    const again=restart(s)
    assert.deepEqual(again.arenaSite,a)
    assert.deepEqual(again.grid.felled,felled)
    if(seed===9){
      assert.equal(a,null)
      assert.equal(whereIs(s,'Leo','arena'),null)
      assert.ok(!worldLandmarks(s).arena&&!arenaShot(s))
      assert.match(arenaInfo(s,'Leo').text,/no room/i)
      assert.ok(!arenaCommand(s,'Leo','invite Nia race').ok)
      assert.ok(!arenaObstacle(s,first.x,first.z-7))
      s.grid.cells={};s.grid.makes=[]
      assert.equal(restart(s).arenaSite,null)
      assert.ok(!move(s,'Leo',first).ok&&move(s,'You',first).ok)
      assert.deepEqual(restart(s).arenaSite,first)
      console.log(seed,Object.keys(again.grid.cells).length,'blocks, no site, host placement after clearing OK')
      continue
    }
    if(!seed)assert.deepEqual(a,first)
    else{
      assert.ok(dist(a,first)>11.3)
      const door=courtPoint(a,0,9)
      assert.ok(Math.hypot(door.x,door.z)<Math.hypot(a.x,a.z)-8.99)
    }
    if(seed===8)assert.ok(dist(a,{x:-25,z:-17})<1)
    check(again)
    console.log(seed,Object.keys(s.grid.cells).length,'blocks, site',a.x,a.z,'0 overlaps, walked')
  }
})
test('editor moves, protects active matches, respects rights, validates history and preserves tree IDs',()=>{
  const s=createWorld(),all=JSON.stringify(trees)
  const old=treeMask(s).filter(i=>dist(trees[i],second)>12)
  assert.ok(old.length>=2)
  s.grid.felled=[old[0]]
  assert.ok(!move(s,'Leo',{x:0,z:0}).ok)
  assert.ok(!move(s,'Leo',{x:NaN,z:0}).ok)
  assert.ok(!move(s,'Leo',{...second,size:2}).ok)
  const ops=transformSelection(s,['arena'],{dx:second.x-first.x,dz:second.z-first.z})
  assert.ok(placeCommand(s,'Leo',{op:'edit',ops}).ok)
  assert.ok(dist(s.arenaSite,second)<1e-8)
  assert.ok(treeHidden(s,old[0])&&!treeHidden(s,old[1]))
  assert.ok(treeAt(s,trees[old[1]].x,trees[old[1]].z))
  const copy=restart(s)
  assert.deepEqual(treeMask(copy),treeMask(s))
  assert.deepEqual(copy.grid.felled,[old[0]])
  assert.equal(JSON.stringify(trees),all)
  assert.ok(arenaCommand(s,'Leo','invite Nia race').ok)
  assert.ok(!move(s,'You',first).ok&&!placeCommand(s,'Leo',{op:'undo'}).ok)
  assert.ok(arenaCommand(s,'Nia','refuse').ok)
  assert.ok(placeCommand(s,'Leo',{op:'undo'}).ok)
  assert.deepEqual(s.arenaSite,first)
  s.grid.cells['15,0,-35']=['brick',0,0,0]
  assert.ok(!placeCommand(s,'Leo',{op:'redo'}).ok)
  assert.deepEqual(s.arenaSite,first)
  s.locks={items:{},denied:['Leo'],areas:[]}
  assert.ok(!move(s,'Leo',{x:-72,z:-28}).ok)
  assert.ok(move(s,'You',{x:-72,z:-28}).ok)
  check(restart(s))
})
test('footprints, road segments, future construction and an enclosed door are not free',()=>{
  const {x,z}=first
  const f={shape:'box',x:x-12,y:1,z,w:3,h:2,d:3,turn:45}
  const lot=lots.findIndex(t=>Math.hypot(t.x-x,t.z-z)<16.7)
  assert.ok(lot>=0)
  for(const data of [
    {forms:[f]},{preview:{forms:[f]}},{things:[{x:x-12,z,big:2}]},{world:[{lot}]},
    {grid:{makes:[{x:-50,z:-26,w:6,d:4}]}},{grid:{cells:{'-46,36,-26':['sign']}}},
    {plans:[{source:'room 0 0 4 4 3',x:x-12,z}]},{prints:[{list:[{f}]}]},
    {prints:[{list:[{c:[-23,2,-26,'brick']}]}]},{flag:{x,z}},{gardens:[{x,z}]},
    {roads:[{kind:'street',width:2,points:[[x-20,z-12],[x+20,z-12]]}]},
    {roomModels:[{x,z}]},{roads:[{kind:'sign',width:1,points:[[x,z]]}]}
  ])assert.ok(!siteSurvey(data).fits(x,z),JSON.stringify(data))
  const s=createWorld()
  delete s.arenaSite
  for(let i=-6;i<6;i++)for(let j=0;j<6;j++)s.grid.cells[[i,j,18]]=['brick',0,0,0]
  assert.equal(restart(s).arenaSite,null)
  assert.ok(!siteSurvey(s).fits(47,0))
  assert.ok(siteSurvey({...createWorld(),roads:[]}).fits(49,0))
})
test('new builds, previews, edits and roads respect the apron and give alternative ground',()=>{
  const s=createWorld(),{x,z}=first
  assert.match(canPlace(s,-46,0,-26,'brick'),/Try clear ground/)
  const build={op:'build',name:'new house',source:'room 0 0 4 4 3',x:x-12,z}
  for(const op of ['save','preview','build','hand']){
    const r=placeCommand(s,'Leo',{...build,op})
    assert.ok(!r.ok);assert.match(r.text,/11.3 m/)
  }
  assert.ok(!s.prints?.length&&!s.grid.makes.length)
  assert.ok(!roadTool(s,'Leo',{kind:'path',points:[[x-13,z],[x,z]]}).ok)
  s.things=[{id:'t1',x:23,z:-23,big:2}]
  assert.ok(!placeCommand(s,'You',{op:'move',id:'t1',at:{x:x-12,z}}).ok)
  assert.equal(s.things[0].x,23)
})
test('race checkpoints and a scored shot use the rotated court',()=>{
  const s=createWorld()
  assert.ok(move(s,'Leo',second).ok)
  const m={players:['Leo','Nia'],game:'race',phase:'play',score:[0,0],points:[0,0],results:[],round:1,rounds:1}
  s.arena={match:m}
  for(const p of track(s)){
    Object.assign(s.people.Leo,p)
    gameTick(s,m)
  }
  assert.equal(m.winner,0)
  const b={...m,phase:'play',game:'archery',score:[0,0],points:[0,0]}
  s.arena.match=b
  Object.assign(s.people.Leo,courtPoint(second,-2,0))
  Object.assign(s.people.Nia,courtPoint(second,2,1.5))
  assert.ok(flightCommand(s,b,0,'shoot',['12','10','0']).ok)
  for(let i=0;i<120&&b.ball;i++)flightTick(s,b,1/60)
  assert.equal(b.score[0],3)
})

