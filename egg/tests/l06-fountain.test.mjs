import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue} from '../web/engine.js'
import {god} from '../web/god.js'
import {compile,surroundings,scene} from '../web/agent.js'
import {gadgets} from '../web/kits.js'
const setup=()=>{const s=createWorld();s.people.You.away=true;s.garden[0]={seed:'carrot',grown:.2,water:.1};const f=god(s,{}).thing('spawn','fountain',{x:8.4,z:4});return {s,f}}
const run=(s,n,ops)=>{const before=s.minds[n].results||0;enqueue(s,n,ops);for(let i=0;i<2700;i++){tick(s,1/30);if((s.minds[n].results||0)>before&&!s.people[n].action&&!s.people[n].queue.length)return s.minds[n].result}throw Error('action timed out')}
test('fountain actions water and drink, with off state enforced',()=>{
  for(const n of ['Leo','Nia']){
    const {s,f}=setup();f.on=true
    let job=compile(s,n,{do:'use',what:'water bed 1 from fountain '+f.id,at:'nothing'});assert.ok(job.ops.length)
    let r=run(s,n,job.ops);assert.ok(r.ok,r.result);assert.ok(s.garden[0].water>.99);assert.match(r.result,/fountain/i)
    s.garden[0].water=.1;f.on=false;r=run(s,n,job.ops);assert.equal(r.ok,false);assert.match(r.result,/The fountain is off/);assert.ok(s.garden[0].water<.2)
    job=compile(s,n,{do:'use',what:'drink from fountain '+f.id,at:'nothing'});r=run(s,n,job.ops);assert.equal(r.ok,false);assert.match(r.result,/The fountain is off/)
    f.on=true;const fun=s.minds[n].mood.fun;r=run(s,n,job.ops);assert.ok(r.ok,r.result);assert.match(r.result,/drank/i);assert.ok(s.minds[n].mood.fun<=fun);assert.ok(s.events.some(e=>e.who===n&&/drank.*fountain/i.test(e.text)))
  }
})
test('residents can see fountain actions and state',()=>{
  const {s,f}=setup();f.on=true;const around=surroundings(s,'Leo');assert.ok(around.usable.includes('drink from fountain '+f.id));assert.ok(around.usable.includes('water bed 1 from fountain '+f.id));assert.match([...around.near,...around.behind].join(' '),/Water Fountain.*on/i)
})

test('ordinary gardening never selects a fountain, regardless of switch state',()=>{
  const {s,f}=setup();f.on=true
  let r=run(s,'Leo',[{op:'station',target:'garden'},{op:'water',amount:1}]);assert.ok(r.ok,r.result);assert.doesNotMatch(r.result,/fountain/i);assert.ok(s.garden[0].water>.99)
  f.on=false;s.garden[0].water=.1;r=run(s,'Leo',[{op:'water',amount:1}]);assert.ok(r.ok,r.result);assert.doesNotMatch(r.result,/fountain/i);assert.ok(s.garden[0].water>.99)
})
test('only nearby running fountains offer actions, even when the resident owns one',()=>{
  for(const n of ['Leo','Nia']){
    const {s,f}=setup(),p=s.people[n];f.by=n
    const choices=()=>[surroundings(s,n),scene(s,n,{targets:[]})].map(v=>v.usable.filter(a=>a.includes('from fountain')))
    assert.deepEqual(choices(),[[],[]])
    f.on=true
    for(const options of choices())assert.deepEqual(options,['drink from fountain '+f.id,'water bed 1 from fountain '+f.id])
    Object.assign(p,{x:0,z:25});assert.deepEqual(choices(),[[],[]])
    f.on=false;assert.deepEqual(choices(),[[],[]])
  }
})
test('F2 the Things description explains drinking and garden watering',()=>{
  assert.match(gadgets.fountain.what,/drink.*water the garden/i)
})
test('F2 explicit drinking walks from the Egg to a distant fountain while watering stays local to the garden',()=>{
  for(const n of ['Leo','Nia']){
    const {s,f}=setup(),p=s.people[n]
    Object.assign(f,{x:0,z:20,on:true})
    assert.ok(!surroundings(s,n).usable.includes('drink from fountain '+f.id))
    const cmd=what=>compile(s,n,{do:'use',what:what+' from fountain '+f.id})
    const drink=cmd('drink')
    assert.ok(drink.ops.length,drink.result)
    const r=run(s,n,drink.ops);assert.ok(r.ok,r.result);assert.match(r.result,/drank/i)
    assert.ok(Math.hypot(p.x-f.x,p.z-f.z)<3)
    assert.match(cmd('water bed 1').result,/too far from the garden/i)
    Object.assign(f,{x:8.4,z:4})
    const water=cmd('water bed 1')
    assert.ok(water.ops.length,water.result)
    const watered=run(s,n,water.ops);assert.ok(watered.ok,watered.result);assert.ok(s.garden[0].water>.99)
  }
})
