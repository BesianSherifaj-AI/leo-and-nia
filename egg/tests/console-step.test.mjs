import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {compile,scene} from '../web/agent.js'
import {attention} from '../web/attention.js'
import {runDevices} from '../web/circuits.js'
import {spawnThing} from '../web/kits.js'
import {frame} from '../web/world/console-link.js'
import {consoleLink,installConsoleRig} from '../web/world/console-world.js'
import {fixture,name} from './fixtures/console-rig.mjs'

const who='Leo'
const own=(s,n=who)=>scene(s,n,attention(s,n,true))
function near(s,n=who){Object.assign(s.people[n],{x:3.3,z:2.2,yaw:0});tick(s,.03)}
function perform(s,step,n=who){
  const p=s.people[n],job=compile(s,n,step)
  assert.ok(!job.bad,JSON.stringify(step)+' '+job.result)
  enqueue(s,n,job.ops)
  for(let i=0;i<2400&&(p.action||p.queue.length);i++)tick(s,1/30)
  const last=s.minds[n].practice.at(-1)
  assert.ok(last.ok,JSON.stringify(step)+' '+last.result)
}

test('the turn offers a console only near a ready rig, with the live ids of that rig',()=>{
  const plain=createWorld()
  assert.ok(!Object.hasOwn(scene(plain,who),'console'))
  assert.ok(!Object.hasOwn(own(plain),'console'))
  const {s,devices}=fixture();near(s)
  for(const c of [scene(s,who),own(s)]){
    assert.equal(c.console.rig,name)
    assert.deepEqual(Object.fromEntries([...c.console.devices,...c.console.leads].map(d=>[d.role,d.id])),devices)
    for(const lead of c.console.leads)assert.ok(c.small.includes(lead.name),lead.name)
  }
  const lead=scene(s,who).console.leads[0]
  assert.deepEqual(lead.ends,[null,null])
  assert.deepEqual(lead.fits,[{deviceId:devices.supply,port:'1'},{deviceId:devices.supply,port:'2'},
    {deviceId:devices.console,port:'power'},{deviceId:devices.tv,port:'power'}])
  const before=JSON.stringify(s);scene(s,who);assert.equal(JSON.stringify(s),before)
  Object.assign(s.people.Leo,{x:3.3,z:30})
  assert.ok(!Object.hasOwn(scene(s,who),'console'))
  near(s);consoleLink(s,name).ready=false
  assert.ok(!Object.hasOwn(scene(s,who),'console'))
  assert.ok(compile(s,who,{do:'console',rig:name,op:'power',deviceId:devices.console,on:true}).bad)
})

test('compiling changes nothing and refuses foreign ids, a lead that is not held and full hands in words',()=>{
  const {s,devices}=fixture();near(s)
  const other=Object.fromEntries(Object.entries(devices).map(([role,id])=>{
    const item=s.items[id]
    return [role,spawnThing(s,s.things.find(t=>t.id===id),{x:item.x+20,y:item.y,z:item.z}).id]
  }))
  assert.ok(installConsoleRig(s,'other',{devices:other,sourcePart:'output',screenPart:'screen'}))
  const power={do:'console',rig:name,op:'power',deviceId:devices.console,on:true}
  const plug={do:'console',rig:name,op:'plug',cableId:devices.powerLead1,end:0,deviceId:devices.supply,port:'1'}
  const before=JSON.stringify(s)
  assert.ok(compile(s,who,power).ops.length)
  for(const step of [{...power,deviceId:other.console},{...power,deviceId:'apple'},{...power,rig:'missing'},{...power,rig:'constructor'},
    {...power,rig:null},{...power,op:'explode'},{...plug,cableId:other.powerLead1}]){
    const job=compile(s,who,step)
    assert.equal(job.bad,true,JSON.stringify(step));assert.ok(job.result.length>10);assert.deepEqual(job.ops,[])
  }
  assert.match(compile(s,who,plug).result,/Take .* first/)
  assert.equal(JSON.stringify(s),before)
  s.people.Leo.held='apple';s.people.Leo.heldLeft='orange'
  assert.match(compile(s,who,power).result,/Free a hand/)
  s.people.Leo.held=null
  assert.equal(compile(s,who,power).ops.at(-1).hand,'right')
  s.people.Leo.seated='bench'
  assert.match(compile(s,who,power).result,/Stand up/)
})

test('through ordinary steps a resident wires the rig and the TV goes from off to NO SIGNAL to the game',()=>{
  const {s,devices}=fixture({sameSide:true}),link=consoleLink(s,name);near(s)
  const picture=()=>frame(link,devices.tv).mode
  const take=role=>perform(s,{do:'take',what:scene(s,who).console.leads.find(l=>l.role===role).name})
  const plug=(role,end,device,port)=>perform(s,{do:'console',rig:name,op:'plug',cableId:devices[role],end,deviceId:devices[device],port})
  const lead=(role,a,ap,b,bp)=>{take(role);plug(role,0,a,ap);plug(role,1,b,bp);perform(s,{do:'drop'})}
  const power=device=>perform(s,{do:'console',rig:name,op:'power',deviceId:devices[device],on:true})
  runDevices(s,.1)
  assert.equal(picture(),'off')
  lead('powerLead2','supply','2','tv','power');power('tv');tick(s,1/30)
  assert.equal(picture(),'no-signal')
  lead('powerLead1','supply','1','console','power')
  lead('controllerCable','controller','out','console','pad')
  lead('videoCable','console','video','tv','video')
  power('console');tick(s,1/30)
  assert.equal(picture(),'play')
  const facts=scene(s,who).console
  assert.deepEqual(facts.leads.map(l=>l.fits),[[],[],[],[]])
  assert.equal(facts.picture,'play')
  const press=down=>perform(s,{do:'console',rig:name,op:'button',deviceId:devices.controller,key:'up',down})
  const y=link.kit.game.y
  press(true)
  assert.equal(link.kit.game.y,y-1)
})
