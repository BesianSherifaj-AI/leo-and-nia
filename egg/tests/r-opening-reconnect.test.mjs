import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {connect} from '../web/remote.js'
import {createPixelController,viewerBuffer} from '../web/render29/pixel-controller.js'

async function socketFixture(run){
  const sockets=[],timers=new Map()
  let id=0
  const names=['fetch','WebSocket','setTimeout','clearTimeout','setInterval','clearInterval']
  const old=Object.fromEntries(names.map(k=>[k,globalThis[k]]))
  const timer=(fn,ms)=>{const key=++id;timers.set(key,{fn,ms});return key}
  const clear=key=>timers.delete(key)
  globalThis.fetch=async()=>({json:async()=>({url:'mock://room',role:'host'})})
  globalThis.WebSocket=class {
    sent=[];readyState=0
    constructor(){sockets.push(this)}
    send(value){this.sent.push(value)}
    open(){this.readyState=1;this.onopen?.()}
    close(){this.readyState=3;this.onclose?.()}
    packet(value){this.onmessage?.({data:JSON.stringify(value)})}
  }
  Object.assign(globalThis,{setTimeout:timer,setInterval:timer,clearTimeout:clear,clearInterval:clear})
  const turn=async()=>{for(let i=0;i<4;i++)await Promise.resolve()}
  const full=(line,time)=>line.packet({full:true,snap:{time,people:{},minds:{}}})
  async function retry(){
    const [key,task]=[...timers].find(([,t])=>t.ms===700)
    clear(key);task.fn();await turn()
    return sockets.at(-1)
  }
  try{await run({sockets,timers,turn,full,retry})}
  finally{Object.assign(globalThis,old)}
}

test('studio announces cover for every full connection and reveals after an offline expiry',()=>socketFixture(async f=>{
  let reveal
  const studio=new Promise(resolve=>{reveal=resolve})
  let first=0
  const room=connect('synthetic',{studio,ready(){first++}})
  await f.turn()
  const a=f.sockets[0]
  a.open();f.full(a,100)
  f.full(a,101)
  assert.deepEqual(a.sent.slice(1),['["studio",false]'])
  a.close()
  const b=await f.retry()
  b.open();f.full(b,0)
  assert.deepEqual(b.sent.slice(1),['["studio",false]'])
  b.close()
  reveal();await f.turn()
  assert.deepEqual(b.sent.slice(1),['["studio",false]'])
  const c=await f.retry()
  c.open();f.full(c,1)
  assert.deepEqual(c.sent.slice(1),['["studio",true]'])
  assert.equal(first,1)
  assert.equal(room.live,true)
}))

test('two studios announce their own cover and Live sends no studio command',()=>socketFixture(async f=>{
  let reveal
  const studio=new Promise(resolve=>{reveal=resolve})
  connect('synthetic',{studio})
  connect('synthetic',{studio:Promise.resolve()})
  connect('synthetic',{})
  await f.turn()
  for(const line of f.sockets){line.open();f.full(line,0)}
  assert.deepEqual(f.sockets.map(s=>s.sent.slice(1)),[['["studio",false]'],['["studio",true]'],[]])
  reveal();await f.turn()
  assert.deepEqual(f.sockets.map(s=>s.sent.slice(1)),[['["studio",false]','["studio",true]'],['["studio",true]'],[]])
}))

test('terminal close cancels watchdog, retry and stale socket handlers',()=>socketFixture(async f=>{
  let closed=0
  const room=connect('synthetic',{closed(){closed++}})
  await f.turn()
  const a=f.sockets[0]
  a.open();f.full(a,1)
  a.packet({closed:true})
  a.packet({closed:true})
  a.close()
  assert.equal(room.live,false)
  assert.equal(closed,1)
  assert.equal(f.timers.size,0)
  assert.equal(a.onmessage,null)
}))

test('a slate still prepares the covered world and stops drawing once visible',t=>{
  const live=readFileSync(new URL('../web/live.js',import.meta.url),'utf8')
  const start=live.indexOf('function frame(now){')
  const end=live.indexOf('\nanimation=requestAnimationFrame(frame)',start)
  assert.ok(start>=0&&end>start)
  const calls=[],resizes=[],canvas={clientWidth:800,clientHeight:450,width:800,height:450}
  const oldWindow=globalThis.window
  globalThis.window={devicePixelRatio:1}
  t.after(()=>{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow})
  const source={people:{}},scene={viewportSize:{width:800,height:450},picture:{loading:true,gl:{domElement:canvas},resize(width,height,ratio){
    resizes.push(ratio);canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)
  }},render(...args){calls.push(args)}}
  const pixelController=createPixelController({floor:.5,down:.8,targetMs:10})
  const context={
    document:{hidden:false},requestAnimationFrame(){},fps:60,last:0,room:{view:()=>source},
    buffer:{update(){},active:false},program:{screen:'break'},mutedProgram:true,
    $:()=>({hidden:true}),arenaCast:{hide(){}},stageCast:{update(){}},scene,pixelController,viewerBuffer,
    tiers:{high:[1.5,2_600_000],medium:[1,2_100_000],low:[1,950_000]},tier:'medium'
  }
  const frame=runInNewContext(live.slice(start,end).trim()+'\nframe',context)
  frame(17)
  assert.equal(calls.length,1)
  assert.equal(calls[0][0],source)
  assert.equal(resizes[0],1)
  scene.picture.loading=false
  frame(34)
  assert.equal(calls.length,1)
  for(let now=51;now<=170;now+=17)frame(now)
  assert.equal(calls.length,1)
  assert.ok(pixelController.scale<1)
  assert.ok(resizes.some(ratio=>ratio<1))
})

test('pause edits and engine changes never replay the previous pose',()=>socketFixture(async f=>{
  const edits=[]
  const room=connect('fixture',{redraw:()=>edits.push(room.s.blocks?.cell)})
  await f.turn()
  const line=f.sockets[0]
  line.open()
  function pose(time,x,paused,engineId){
    line.packet({full:!!engineId,engineId,snap:{time,paused,people:{You:{x,y:0,z:0}}}})
    return room.view().people.You.x
  }
  pose(10,0,false,'one')
  pose(10.03,.1,false)
  pose(10.06,.2,true)
  assert.equal(pose(10.06,4,true),4)
  line.packet({snap:{time:10.06,paused:true,people:room.s.people},blocks:[['cell',1]]})
  line.packet({host:{hud:{n:'old'}}})
  assert.equal(pose(10.08,4,false),4)
  assert.equal(edits.at(-1),1)
  assert.equal(pose(11,8,false,'two'),8)
  assert.equal(room.h.hud,undefined)
  room.dispose()
}))
