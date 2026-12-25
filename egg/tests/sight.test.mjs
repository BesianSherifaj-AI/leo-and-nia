// Synthetic camera frames and model requests. Exercise the production controller.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {controller} from '../web/controller.js'

function rig(){
  const s=createWorld(), calls=[],shots=[]
  for(const m of Object.values(s.minds))m.initiative=false
  let labels
  const api=async(path,data)=>{
    assert.equal(path,'turn')
    calls.push(structuredClone(data))
    return {actions:[],reply:'',intent:'Observe',checkAgain:false}
  }
  const capture=(n,assist)=>{
    shots.push(n)
    const eye='test-'+n+'-'+shots.length
    return assist?{eye,visibleNow:labels}:eye
  }
  const c=controller(s,api,capture,()=>{},()=>{})
  c.setModel({ready:true,model:'synthetic'})
  async function ask(n,visibleNow={}){
    labels=visibleNow
    const start=calls.length
    c.chat(n,'What is in sight?')
    c.step()
    await Promise.resolve()
    assert.equal(calls.length,start+1,s.minds[n].error)
    const call=calls.at(-1)
    assert.deepEqual(c.frames[n].trace.context,call.context)
    assert.equal(c.frames[n].eye,call.eye)
    return call
  }
  return {s,c,shots,ask}
}

for(const name of ['Leo','Nia']){
  const peer=name==='Leo'?'Nia':'Leo'
  test(name+' remembers measured locations separately from current sight and ownership',async()=>{
    const {s,ask}=rig()
    // The apple's real place is out of view, so only the camera reports it here.
    Object.assign(s.items.apple,{x:-6,y:.11,z:.2})
    const hit={x:1,y:.95,z:-.3,at:0,bearing:'right',pixels:240,carriedBy:peer}
    const first=await ask(name,{apple:hit})
    assert.deepEqual(first.context.visibleNow,{apple:hit})
    assert.deepEqual(first.context.lastSeen,{})
    assert.deepEqual(s.minds[name].map.apple,{x:1,y:.95,z:-.3,at:0})
    assert.deepEqual((await ask(peer)).context.lastSeen,{})
    s.time=5
    const second=await ask(name)
    assert.deepEqual(second.context.visibleNow,{})
    assert.deepEqual(second.context.lastSeen,{apple:{x:1,y:.95,z:-.3,at:0}})
    assert.equal(second.context.self.right,null)
    const third=await ask(name,{apple:{...hit,at:5,carriedBy:null}})
    assert.deepEqual(third.context.lastSeen,{})
    assert.equal(third.context.visibleNow.apple.carriedBy,null)
    s.time=186
    assert.deepEqual((await ask(name)).context.lastSeen,{})
  })

  test(name+' treats own grip as body evidence, independent of the camera or assist',async()=>{
    const {s,ask,shots}=rig()
    const m=s.minds[name]
    s.people[name].held='pen'
    let r=await ask(name)
    assert.equal(r.context.self.right,'pen')
    assert.ok(!r.context.visibleNow.pen)
    assert.ok(!r.context.lastSeen.pen)
    m.assist=false
    r=await ask(name)
    assert.ok(r.eye)
    assert.equal(r.context.visibleNow,undefined)
    assert.equal(r.context.lastSeen,undefined)
    m.vision=false
    r=await ask(name)
    assert.equal(r.eye,null)
    assert.equal(r.context.visibleNow,undefined)
    assert.equal(r.context.lastSeen,undefined)
    assert.equal(r.context.self.right,'pen')
    m.assist=true
    r=await ask(name)
    assert.equal(r.eye,null)
    assert.match(r.context.sightSource,/geometry/i)
    assert.equal(r.context.visibleNow,undefined)
    assert.equal(r.context.lastSeen,undefined)
    assert.deepEqual(r.context.navigationEstimates.nearby,m.seen)
    assert.deepEqual(shots,[name,name])
  })
}
test('scene and mind resets clear camera observations, skill reset keeps them',async()=>{
  const {s,c,ask}=rig()
  const hit={apple:{x:0,y:1,z:-1,at:0,pixels:99}}
  await ask('Leo',hit)
  c.change('Skills')
  assert.ok((await ask('Leo')).context.lastSeen.apple)
  for(const kind of ['Minds','Environment','Everything']){
    await ask('Leo',hit)
    c.change(kind)
    assert.ok(!c.frames.Leo)
    assert.deepEqual((await ask('Leo')).context.lastSeen,{})
    assert.ok(!s.minds.Leo.observations.apple)
  }
})

