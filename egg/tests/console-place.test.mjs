// The console set through the host's own commands only.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,reset,tick,upgrade} from '../web/engine.js'
import {god} from '../web/god.js'
import {gadgets,sets,spawnable} from '../web/kits.js'
import {surfaces} from '../web/places.js'
import {approachConsole} from '../web/world/console-approach.js'
import {consoleInstallChoices,installPlacedConsole} from '../web/world/console-install.js'
import {frame} from '../web/world/console-link.js'
import {consoleLink} from '../web/world/console-world.js'

const roles=['console','controller','controllerCable','powerLead1','powerLead2','supply','tv','videoCable']
const load=s=>upgrade(JSON.parse(JSON.stringify(s)))
function place(at){
  const s=createWorld(),host=god(s,{});s.people.You.away=true
  return {s,host,made:host.thing('spawn','console set',at)}
}
const ids=made=>Object.fromEntries(made.map(t=>[t.consoleProp,t.id]))
const chosen=(s,made)=>({name:'den',devices:ids(made),sourcePart:'output',screenPart:'screen'})

test('one button without a place puts all eight on one free surface, and the picker offers each by name',()=>{
  const {s,made}=place(),top=surfaces.bench
  assert.deepEqual(made.map(t=>t.consoleProp).sort(),roles)
  for(const t of made){
    const b=s.items[t.id]
    assert.ok(Math.abs(b.y-b.half[1]-top.top)<1e-9,t.name)
    assert.ok(Math.abs(b.x-top.x)+b.half[0]<=top.rx&&Math.abs(b.z-top.z)+b.half[2]<=top.rz,t.name)
  }
  const choices=consoleInstallChoices(s),of=role=>choices.find(q=>q.id===ids(made)[role])
  assert.equal(choices.length,8);assert.equal(new Set(choices.map(q=>q.name)).size,8)
  assert.ok(of('supply').sourceParts.includes('output'));assert.deepEqual(of('tv').screenParts,['screen'])
  assert.ok(installPlacedConsole(s,chosen(s,made)).ok)
})
test('a resident wires the set as it was placed, switches it on and plays; the solved supply feeds it',()=>{
  const {s,made}=place(),d=ids(made)
  const before=made.map(t=>({...s.items[t.id]}))
  for(let i=0;i<300;i++)tick(s,1/60)
  for(const [i,t] of made.entries())for(const k of ['x','y','z'])assert.ok(Math.abs(s.items[t.id][k]-before[i][k])<.015,t.name+' stays put, '+k)
  assert.ok(installPlacedConsole(s,chosen(s,made)).ok)
  const link=consoleLink(s,'den'),leo=s.people.Leo
  const run=what=>{
    for(let i=0;i<1500&&(leo.action||leo.queue.length);i++)tick(s,1/30)
    assert.ok(s.minds.Leo.practice.at(-1).ok,what+': '+leo.touch)
  }
  const use=event=>{assert.ok(approachConsole(s,'Leo','den',event),JSON.stringify(event));run(JSON.stringify(event))}
  for(const [lead,a,port,b,to] of [['powerLead1','supply','1','console','power'],['powerLead2','supply','2','tv','power'],
    ['controllerCable','controller','out','console','pad'],['videoCable','console','video','tv','video']]){
    enqueue(s,'Leo',[{op:'go',how:'walk',to:d[lead]},{op:'take',target:d[lead],hand:'right'}]);run('take '+lead)
    use({op:'plug',cableId:d[lead],end:0,deviceId:d[a],port});use({op:'plug',cableId:d[lead],end:1,deviceId:d[b],port:to})
    enqueue(s,'Leo',[{op:'drop',hand:'right'}]);run('drop '+lead)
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
test('a full surface is refused in plain words and nothing is left behind',()=>{
  const {s,host}=place(),count=s.things.length,items=Object.keys(s.items)
  assert.throws(()=>host.thing('spawn','console set'),/Clear one/)
  assert.throws(()=>host.thing('spawn','console set',{x:3.45,y:.78,z:1.05,support:true}),/Clear this table/)
  assert.throws(()=>host.thing('spawn','console set',{x:0,z:2}),/Click the top of a table/)
  assert.equal(s.things.length,count);assert.deepEqual(Object.keys(s.items),items)
})
test('a cleared table takes a second set, with names of its own',()=>{
  const {s,host}=place()
  for(const id of ['apple','orange','block'])Object.assign(s.items[id],{x:12,y:.1,z:12+id.length})
  const made=host.thing('spawn','console set',{x:3,y:.78,z:1,support:true})
  assert.equal(made.length,8);assert.equal(new Set(s.things.map(t=>t.name)).size,16)
  assert.equal(consoleInstallChoices(s).length,16)
})
test('the pieces keep their size through a save and a reset of the surroundings',()=>{
  const {s,made}=place(),again=load(s)
  for(const t of made)assert.deepEqual(again.items[t.id].half,t.half)
  reset(s,'Environment')
  for(const t of made)assert.deepEqual(s.items[t.id].half,t.half)
  assert.equal(consoleInstallChoices(s).length,8)
})
test('worlds without the set and the other gadgets are as before',()=>{
  const s=createWorld()
  assert.doesNotMatch(JSON.stringify(s),/consoleProp/)
  const t=god(s,{}).thing('spawn','lantern',{x:-14,z:9})
  assert.ok(!('consoleProp' in t)&&!('half' in t));assert.deepEqual(Object.keys(s.items[t.id]),['x','y','z','vx','vy','vz'])
  assert.deepEqual(Object.keys(spawnable),[...Object.keys(gadgets),...Object.keys(sets)])
})
