// The host's console commands through the real worker: list, install, save, load again.
import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {upgrade} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {gear} from '../web/workshop.js'
import {consoleInstaller} from '../web/console-picker.js'
import {consoleLink} from '../web/world/console-world.js'
import {consoleInstallChoices} from '../web/world/console-install.js'

const roles=['supply','console','tv','controller','powerLead1','powerLead2','controllerCable','videoCable']
const flush=async()=>{for(let i=0;i<60;i++)await Promise.resolve()}
async function worker(t){
  const kernel=new URL('../web/worker.js?console',import.meta.url).href
  const stubs={
    './recorder.js':'export const createRecorder=()=>({questionStart(){},questionEnd(){},host(){},tick(){},async close(){}})',
    './scene.js':'export const createSceneAsync=()=>new Promise(()=>{})',
    './physics.js':'export const initPhysics=async()=>{}'
  }
  const hooks=registerHooks({resolve(specifier,context,next){
    const source=context.parentURL===kernel&&stubs[specifier]
    return source?{url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true}:next(specifier,context)
  }})
  let socket
  const packets=[],globals={
    window:{},setInterval(){return 1},clearInterval(){},setTimeout(){return 1},clearTimeout(){},
    document:{getElementById:()=>new EventTarget(),createElement:()=>({getContext:()=>({})})},
    WebSocket:class{readyState=1;constructor(){socket=this}send(packet){packets.push(packet)}},
    fetch:async path=>({ok:true,json:async()=>path==='/api/status'?{isolated:true,generation:0,provider:'manual',model:'same'}:{revision:0}})
  }
  const old=new Map()
  for(const [key,value] of Object.entries(globals)){
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key))
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
  }
  t.after(()=>{
    if(socket){socket.readyState=3;socket.onclose()}
    hooks.deregister()
    for(const [k,v] of old)if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]
  })
  await import(kernel)
  await window.boot('','')
  const {s}=window.egg
  socket.onmessage({data:'["attach"]'});await flush()
  return {s,packets,async send(...args){
    packets.length=0;socket.onmessage({data:JSON.stringify(args)});await flush()
    return packets.map(p=>[p[0],JSON.parse(p.slice(1))])
  }}
}

test('the host lists the placed props, installs a rig, and it is there after a save',async t=>{
  const {s,send}=await worker(t)
  assert.equal(s.worldSim?.consoleLinks,undefined)
  const devices=Object.fromEntries(roles.map((role,i)=>[role,spawnThing(s,{
    supply:{v:2,name:'Power pack',parts:[{id:'cell',kind:'battery'}],links:[]},
    tv:{v:2,name:'Television',parts:[{id:'panel',kind:'screen'}],links:[]}
  }[role]??{name:role,parts:[{shape:'box',size:[2,2,2]}]},{x:12+i*.6,y:.7,z:16}).id]))
  const listed=await send('thing','console choices')
  assert.deepEqual(listed.filter(([,data])=>'consoleInstallChoices' in data).map(([audience])=>audience),['D'],'only the private window hears of the props')
  const choices=listed.find(([,data])=>data.consoleInstallChoices)[1].consoleInstallChoices
  assert.deepEqual(choices.map(q=>q.id).sort(),Object.values(devices).sort())
  const request={name:'den',devices,sourcePart:'cell',screenPart:'panel'}
  const refused=await send('thing','install console',{...request,screenPart:'absent'})
  assert.ok(refused.some(([,data])=>/^Check that all eight/.test(data.note)))
  assert.equal(s.worldSim?.consoleLinks,undefined)
  const done=await send('thing','install console',request)
  assert.ok(done.some(([,data])=>data.note==='Installed console rig den.'))
  for(const world of [s,upgrade(JSON.parse(JSON.stringify(s)))]){
    assert.deepEqual(consoleLink(world,'den').devices,devices)
    assert.deepEqual(consoleInstallChoices(world),[])
    const {display}=gear(world,devices.tv)
    assert.equal(display.part,'panel');assert.equal(display.frame.visual,'console-tv/off')
  }
})

test('the Studio opens the picker only for its own fresh request',()=>{
  const sent=[],opened=[]
  let at=0
  const studio=consoleInstaller((...a)=>sent.push(a),{now:()=>at,open(list,send){const d={open:true,list,send};opened.push(d);return d}})
  studio.receive([]);assert.equal(opened.length,0)
  studio.ask();at=11000;studio.receive([]);assert.equal(opened.length,0,'a late answer opens nothing')
  studio.ask();at+=50;studio.receive([{id:'t1'}]);studio.receive([{id:'t1'}])
  assert.equal(opened.length,1)
  studio.ask();assert.equal(sent.length,2,'no second request while the picker is open')
  opened[0].send({name:'den'})
  assert.deepEqual(sent.at(-1),['thing','install console',{name:'den'}])
  opened[0].open=false;studio.ask();assert.equal(sent.length,4)
})
