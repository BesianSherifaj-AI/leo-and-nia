import assert from 'node:assert/strict'
import {initPhysics,physics,stepPhysics} from '../web/physics.js'
import {lots,plot} from '../web/places.js'
import {freshGrid,put} from '../web/grid.js'
const s={grid:freshGrid(),world:[],people:{Pat:{x:0,z:15}}}
assert.equal(physics(s),null)
const p=await initPhysics(s)
assert.equal(await initPhysics(s),p)
const ball=p.body('arena:ball',{shape:'ball',radius:.25,x:0,y:2,z:17,mass:.6})
assert.equal(p.body('arena:ball'),ball)
let steps=0
const stop=p.after(h=>{assert.equal(h,1/60);steps++})
for(let i=0;i<60;i++)stepPhysics(s,1/120)
assert.equal(steps,30);stop()
assert.ok(ball.linvel().y< -4)
const loaded=JSON.parse(JSON.stringify(s)),again=await initPhysics(loaded)
const copy=again.body('arena:ball',{shape:'ball',radius:.25})
assert.equal(copy.linvel().y,ball.linvel().y)
assert.equal(copy.translation().y,ball.translation().y)
assert.ok(Math.abs(copy.mass()-.6)<1e-5)
again.dispose()
for(let i=0;i<240;i++)stepPhysics(s,1/60)
assert.ok(ball.isSleeping()&&s.physics.bodies['arena:ball'].sleep)
assert.ok(Math.abs(ball.translation().y-.25)<.005)
assert.ok(p.get('#person:Pat'))
s.people.Pat.ride='t1'
put(s,0,0,34,['stone'])
stepPhysics(s,1/60)
assert.ok(p.get('#cell0,0,34')&&!p.get('#person:Pat'))
put(s,0,0,34,null);stepPhysics(s,1/60)
assert.ok(!p.get('#cell0,0,34'))
console.log('60 Hz, ball y',ball.translation().y,'asleep, saved velocity',loaded.physics.bodies['arena:ball'].v.y,'mass',ball.mass(),'person and solid edits synced')
for(const [id,x,z] of [['person',0,15],['block',.25,16.25]]){
  if(id==='person')delete s.people.Pat.ride
  else put(s,0,0,32,['stone'])
  const test=p.body('test:'+id,{shape:'ball',radius:.16,x,y:2,z})
  for(let i=0;i<36;i++)stepPhysics(s,1/60)
  assert.ok(test.translation().y>(id==='person'?1.8:.64))
}
const lot=lots[0],u=plot.size*plot.far
s.world.push({lot:0,id:'cabin',cells:[[4,0,4],[5,0,4],[4,0,5],[5,0,5]]})
const roof=p.body('test:roof',{shape:'ball',radius:.18,x:lot.x,z:lot.z,y:2})
for(let i=0;i<190;i++)stepPhysics(s,1/60)
assert.ok(Math.abs(roof.translation().y-u-.18)<.006)
console.log('Building roof contact',roof.translation().y.toFixed(4))
p.remove('arena:ball');assert.ok(!s.physics.bodies['arena:ball']);p.dispose()
