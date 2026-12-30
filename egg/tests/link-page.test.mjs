import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {connect} from '../web/remote.js'

async function fixture(run,studio=true){
  const sockets=[],timers=new Map(),notes=[];let now=0,id=0
  const names=['fetch','WebSocket','setTimeout','clearTimeout','setInterval','clearInterval','performance']
  const old=Object.fromEntries(names.map(k=>[k,globalThis[k]]))
  const timer=(fn,ms)=>{const key=++id;timers.set(key,{fn,ms});return key}
  const clear=key=>timers.delete(key)
  globalThis.performance={now:()=>now}
  globalThis.fetch=async()=>({json:async()=>({url:'mock://room',role:'host'})})
  globalThis.WebSocket=class{readyState=0;constructor(){sockets.push(this)}send(){}open(){this.readyState=1;this.onopen?.()}close(...args){this.closeArgs=args;this.readyState=3;this.onclose?.()}packet(value){this.onmessage?.({data:JSON.stringify(value)})}}
  Object.assign(globalThis,{setTimeout:timer,setInterval:timer,clearTimeout:clear,clearInterval:clear})
  const turn=async()=>{for(let i=0;i<5;i++)await Promise.resolve()}
  try{
    const room=connect('fixture',{studio:studio?Promise.resolve():undefined,note:s=>notes.push(s)})
    await turn();const socket=sockets[0];socket.open();socket.packet({full:true,engineId:'a',snap:{time:1,people:{},minds:{}}});await turn()
    const watch=[...timers.values()].find(t=>t.ms===2000).fn
    await run({room,socket,notes,watch,setNow:v=>now=v,get now(){return now},turn})
  }finally{Object.assign(globalThis,old)}
}

test('quiet line gives one hint after 12 seconds and remains open for 25 seconds',()=>fixture(f=>{
  for(let t=2000;t<=12000;t+=2000){f.setNow(t);f.watch()}
  assert.equal(f.notes.length,1);assert.match(f.notes[0],/world is busy/)
  for(let t=14000;t<=24000;t+=2000){f.setNow(t);f.watch()}
  assert.equal(f.socket.closeArgs,undefined)
}))
test('quiet line closes after 45 seconds with a reason',()=>fixture(f=>{
  for(let t=2000;t<=46000;t+=2000){f.setNow(t);f.watch()}
  assert.deepEqual(f.socket.closeArgs,[4000,'No picture of the world'])
}))
for(const gap of [25000,60000])test('a page frozen for '+gap/1000+' seconds gets grace before queued pictures',()=>fixture(async f=>{
  f.setNow(gap);f.watch();assert.equal(f.socket.closeArgs,undefined)
  f.socket.packet({snap:{time:2,people:{},minds:{}}});assert.equal(f.socket.closeArgs,undefined)
}))
test('stream page receives no stall hint',()=>fixture(f=>{for(let t=2000;t<=24000;t+=2000){f.setNow(t);f.watch()}assert.equal(f.notes.length,0)},false))

test('worker source keeps server timeout ordering and ignores offline to offline loss',()=>{
  const src=readFileSync(new URL('../web/worker.js',import.meta.url),'utf8')
  const line=src.split('\n').find(v=>v.includes("cancelQuestion(id,'The model took too long.')"))
  assert.ok(line)
  const expr=line.slice(line.indexOf('Math.max'),-1)
  const delay=runInNewContext(expr, {timeout:undefined,kind:'reply',model:{provider:'local'}})
  assert.equal(delay,480000)
  assert.equal(runInNewContext(expr,{timeout:undefined,kind:'reply',model:{provider:'vast'}}),180000)
  assert.equal(runInNewContext(expr,{timeout:1000,kind:'reply',model:{provider:'local'}}),3000)
  const start=src.indexOf('    model(v){'),end=src.indexOf('\n    sentence(',start)
  assert.ok(start>=0&&end>start)
  for(const [oldReady,newReady,lost,reset] of [[false,false,0,0],[false,true,1,0],[true,false,1,1],[true,true,1,1]]){
    const source=`(next,queued,quitting)=>{let isolated=true,model={generation:1,ready:${oldReady}};const calls=[];
      const speech={reset:()=>calls.push('reset')},life={modelLost:()=>calls.push('lost'),hasOrders:()=>queued};
      const touch=()=>calls.push('touch'),save=()=>calls.push('save')
      const door=({${src.slice(start,end)}}).model;door(next);return {model,calls}}`
    const update=runInNewContext(source,{})
    const next={isolated:true,generation:2,provider:newReady?'vast':'manual',ready:newReady}
    for(const [queued,quitting] of [[false,false],[true,false],[true,true]]){
      const {model,calls}=update(next,queued,quitting)
      assert.equal(model,next)
      assert.deepEqual([...calls],[
        ...(reset?['reset']:[]),...(lost?['lost']:[]),
        ...(!newReady&&queued&&!quitting?['touch','save']:[])
      ])
    }
  }
})
