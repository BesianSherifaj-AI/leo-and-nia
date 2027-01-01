import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {god} from '../web/god.js'
import {surfaces} from '../web/places.js'
import {approachConsole} from '../web/world/console-approach.js'
import {installPlacedConsole} from '../web/world/console-install.js'
import {frame} from '../web/world/console-link.js'
import {consoleLink} from '../web/world/console-world.js'

for(const who of ['Leo','Nia'])test(who+' walks to wire and play the host console set on the cleared table',()=>{
  const s=createWorld(),host=god(s,{})
  s.people.You.away=true
  for(const id of ['apple','orange','block'])Object.assign(s.items[id],{x:12,y:.1,z:12+id.length})
  const top=surfaces.table
  const made=host.thing('spawn','console set',{x:top.x,y:top.top,z:top.z,support:true})
  const d=Object.fromEntries(made.map(t=>[t.consoleProp,t.id]))
  for(const t of made){
    const b=s.items[t.id]
    assert.ok(Math.abs(b.x-top.x)+b.half[0]<=top.rx&&Math.abs(b.z-top.z)+b.half[2]<=top.rz)
    const c=Math.abs(Math.cos(t.yaw)),r=Math.abs(Math.sin(t.yaw))
    assert.ok(Math.abs(b.x-top.x)+c*b.half[0]+r*b.half[2]<=top.rx,t.name+' rotated width')
    assert.ok(Math.abs(b.z-top.z)+r*b.half[0]+c*b.half[2]<=top.rz,t.name+' rotated depth')
    assert.ok(Math.abs(b.y-b.half[1]-top.top)<1e-8)
  }
  const before=made.map(t=>({...s.items[t.id]}))
  for(let i=0;i<300;i++)tick(s,1/60)
  for(const [i,t] of made.entries())for(const k of ['x','y','z'])assert.ok(Math.abs(s.items[t.id][k]-before[i][k])<.015,t.name+' stays put, '+k)
  assert.ok(installPlacedConsole(s,{name:'den',devices:d,sourcePart:'output',screenPart:'screen'}).ok)
  const link=consoleLink(s,'den'),me=s.people[who]
  const run=what=>{
    for(let i=0;i<1500&&(me.action||me.queue.length);i++)tick(s,1/30)
    assert.ok(!me.action&&!me.queue.length,what+' completed')
    assert.ok(s.minds[who].practice.at(-1).ok,what+': '+me.touch)
  }
  const use=event=>{assert.ok(approachConsole(s,who,'den',event),JSON.stringify(event));run(JSON.stringify(event))}
  for(const [lead,a,port,b,to] of [['powerLead1','supply','1','console','power'],['powerLead2','supply','2','tv','power'],
    ['controllerCable','controller','out','console','pad'],['videoCable','console','video','tv','video']]){
    enqueue(s,who,[{op:'go',how:'walk',to:d[lead]},{op:'take',target:d[lead],hand:'right'}]);run('take '+lead)
    const ends=[{op:'plug',cableId:d[lead],end:0,deviceId:d[a],port},{op:'plug',cableId:d[lead],end:1,deviceId:d[b],port:to}]
    for(const event of ends)use(event)
    if(lead==='videoCable'){
      // Walk back to the console's rear edge before lowering the lead clear of the TV.
      const box=s.items[d.console]
      enqueue(s,who,[{op:'go',how:'walk',to:{x:box.x+.30,z:box.z-.83,yaw:Math.PI},near:.03}])
      run('walk to console with video lead')
      assert.equal(me.held,d.videoCable)
    }
    enqueue(s,who,[{op:'drop',hand:'right'}]);run('drop '+lead)
  }
  for(const role of ['console','tv'])use({op:'power',deviceId:d[role],on:true})
  use({op:'input',deviceId:d.tv,input:'video'})
  assert.equal(frame(link,d.tv).mode,'play')
  const spots=new Set()
  for(const key of ['left','right','up','down','light','restart']){
    use({op:'button',deviceId:d.controller,key,down:true});spots.add(link.kit.game.x+','+link.kit.game.y)
    for(let i=0;i<30;i++)tick(s,1/30)
  }
  assert.ok(spots.size>1,'the keys move the player in the game')
  assert.equal(frame(link,d.tv).mode,'play')
})
