// py -3.11 -X utf8 egg/tests/r_speed.py [base|joined|fixed] [sample count] [seated|active]
// Exercise the worker's real 15 ms callback. No browser, saved world or model.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {performance as clock} from 'node:perf_hooks'

const [mode='fixed',size='4000',load]=process.argv.slice(2)
assert.ok(['base','joined','fixed'].includes(mode))
const sources=new Map()
const here=new URL('../../',import.meta.url)
if(mode!=='fixed')for(const [name,source] of Object.entries(JSON.parse(readFileSync(0,'utf8'))))
  sources.set(new URL(name,here).href,source)
sources.set(new URL('egg/web/scene.js',here).href,`
  export const createScene=()=>({prepareEyes(){},dressed:()=>true,built:()=>true,focusEyes(){},setScenery(){}})
  export const createSceneAsync=async()=>createScene()`)
registerHooks({load(url,context,next){
  if(sources.has(url))return {format:'module',shortCircuit:true,source:sources.get(url)}
  return next(url,context)
}})
let now=1000,step,socket,frames=0,seed=550
Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
globalThis.performance={now:()=>now}
globalThis.window=globalThis
globalThis.document={createElement:()=>({}),getElementById:()=>new EventTarget()}
globalThis.setInterval=(fn,ms)=>{if(ms===15)step=fn}
globalThis.setTimeout=()=>1
globalThis.fetch=async url=>({ok:true,json:async()=>url==='/api/status'?{ready:false,sees:false,demo:false}:{revision:1}})
globalThis.WebSocket=class{
  constructor(){socket=this}
  readyState=1
  bufferedAmount=0
  send(message){if(message[0]==='A')frames++}
}
await import('../web/worker.js')
const {housing,snapPose,enqueue}=await import('../web/engine.js')
const {addResident}=await import('../web/cast.js')
const {roomStations}=await import('../web/places.js')
const gesture=load==='active'?(await import('../web/deskgesture.js')).gesture:null
for(const count of [2,6,12]){
  await window.boot('fixture','mock')
  const {s}=window.egg
  for(let i=2;i<count;i++)addResident(s,'Runner'+i,{},housing(s))
  assert.equal(Object.keys(s.minds).length,count)
  await socket.onmessage({data:'["attach"]'})
  if(load)for(const [name,target] of [['Leo','computer'],['Nia','nia computer']]){
    Object.assign(s.people[name],roomStations(s)[target][0])
    snapPose(s,name)
    enqueue(s,name,[{op:'sit',target}])
    s.pcs[name.toLowerCase()].input='linux'
  }
  const samples=[]
  frames=0
  for(let i=-1000;i<Number(size);i++){
    if(i===0)frames=0
    now+=15
    if(gesture&&i%50===0)for(const name of ['Leo','Nia'])gesture(s,name.toLowerCase(),name,{op:'type',text:'Hello from the computer'})
    const start=clock.now()
    step()
    if(i>=0)samples.push(clock.now()-start)
    if(i%100===0)await new Promise(setImmediate)
  }
  assert.ok(frames>=samples.length/2&&s.time>samples.length*.014)
  if(load)for(const name of ['Leo','Nia'])assert.equal(s.people[name].seated,'computer')
  samples.sort((a,b)=>a-b)
  const pct=p=>samples[Math.ceil(samples.length*p)-1].toFixed(4)
  console.log(mode,load||'idle',count,'p50',pct(.5),'p99',pct(.99),'mean',(samples.reduce((a,b)=>a+b,0)/samples.length).toFixed(4))
  socket.onclose()
}
