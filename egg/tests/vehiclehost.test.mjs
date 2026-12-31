import assert from 'node:assert/strict'
import {carKey,carFrame} from '../web/vehiclehost.js'
import {createWorld,tick,enqueue} from '../web/engine.js'
import {vehicleTool,legacySpeed,driveStep} from '../web/vehicle.js'
import {navigate} from '../web/vehicleactions.js'
import {compile} from '../web/agent.js'
const s=createWorld(),calls=[],shots=[],pad={connected:true,axes:[-.4,0,0,0],buttons:Array.from({length:8},(_,i)=>({pressed:false,value:i===7?.7:0}))}
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>[pad]}})
const t={id:'t3',vehicle:'electric',big:3.92,x:0,y:0,z:30,yaw:0}
const view={people:{You:{ride:t.id}},things:[t],gear:{t3:t}}
const room={s:view,h:{inside:true},send:(...args)=>calls.push(args)},scene={setShot:q=>shots.push(q)}
const key=code=>carKey({code},room,()=>{})
let now=0
const draw=()=>carFrame(view,room,scene,'Walk',()=>{},now+=100,new Set())
assert.equal(draw(),'Live')
assert.deepEqual(calls[0],['keys',[],[.7,-.4]])
key('KeyC');assert.equal(draw(),'Walk')
key('KeyC');assert.equal(draw(),'Live')
assert.equal(shots.at(-1).target.z,30)
pad.connected=false;draw();assert.deepEqual(calls.at(-1),['keys',[],null])
key('KeyB');assert.deepEqual(calls.at(-1),['car','honk'])
key('KeyX');assert.deepEqual(calls.at(-1),['body','off'])
const legacy={id:'t99',name:'Cart',rider:'Leo',does:['drive'],x:0,z:16,yaw:0,big:2.4,goalSpeed:4,v:4}
assert.equal(legacySpeed({people:{},animals:{cat:{x:0,z:14}}},legacy),0)
assert.equal(legacySpeed({people:{}},legacy),4)
const ready=vehicleTool(s,'You',{kind:'electric',x:-20,z:5})
assert.ok(ready.ok,ready.text)
const car=s.things.at(-1)
s.people.Leo.ride=car.id;car.rider='Leo'
const act=(step,seconds)=>{
  const {ops}=compile(s,'Leo',step)
  enqueue(s,'Leo',ops)
  for(let i=0;i<seconds*60;i++)tick(s,1/60)
}
act({do:'drive',command:'turn',degrees:45,kmh:9},5)
assert.ok(Math.abs(car.yaw-Math.PI/4)<.19,car.yaw)
assert.equal(car.v,0)
act({do:'drive',command:'left'},.4);assert.equal(car.signal,'left')
act({do:'drive',command:'lights'},.4);assert.ok(car.lights)
car.damage=.4;act({do:'drive',command:'repair'},.4);assert.equal(car.damage,0)
act({do:'drive',command:'park'},.4);assert.ok(s.people.Leo.touch.includes('Parked'))
console.log('Camera modes, simulated analog input, release, horn, exit, turn, indicator, lights, repair, park passed')

const driver={id:'t9',vehicle:'electric',rider:'Leo',x:0,z:0,yaw:0,v:0,turned:0}
const noEnd=()=>assert.fail('unexpected end of navigation')
const run=(world,car,action)=>navigate(world,'Leo',car,action,noEnd,{},()=>null)
const liningUp={...driver},spot={kind:'spot',x:1.5,z:0},route={command:'route',spot,way:[spot]}
run(s,liningUp,route)
assert.deepEqual(route.back?.untilClear,{x:1.5,z:0,near:.08})
const reloaded=JSON.parse(JSON.stringify(route))
run(s,liningUp,reloaded)
assert.ok(liningUp.goalSpeed<0)
liningUp.yaw=Math.PI/2
run(s,liningUp,reloaded)
assert.equal(liningUp.goalSpeed,0)
assert.equal(reloaded.back,undefined)

const course={...driver,yaw:Math.PI}
run({...s,roads:[{kind:'circuit',width:6,points:[[0,0],[0,-4],[4,-4],[0,0]]}]},course,{command:'circuit'})
assert.equal(Math.abs(course.steer),1)
const still={...driver,pitch:.02}
driveStep(s,still,0)
assert.equal(still.pitch,.02)
console.log('Reverse clearance survives JSON reload, wrong-way entry steers and zero-time drive leaves pitch finite')
