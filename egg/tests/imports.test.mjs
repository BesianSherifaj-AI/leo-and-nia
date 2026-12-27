import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,tick,enqueue,owner} from '../web/engine.js'
import {placeImported,readMadeMesh} from '../web/imports.js'
import {bounds} from '../web/locks.js'
import {copyThing,moveThing} from '../web/place.js'
import {putIn,takeOut} from '../web/store.js'
import {compile} from '../web/agent.js'

const shape={hash:'1'.repeat(64),kind:'mesh',format:'mesh',name:'New chair',bounds:[1,.5,.8],volume:.12,
  surface:3,sourceSize:.24,triangles:12,bytes:64}
const audio={hash:'2'.repeat(64),kind:'audio',format:'wav',name:'Sound',duration:1,bytes:44}
const src={hash:'3'.repeat(64),kind:'program',format:'py',name:'design.py',bytes:12,source:'print(2)\n'}
const image={hash:'4'.repeat(64),kind:'image',format:'png',name:'Color',bytes:128,width:128,height:256}
const floor=(s,p,seconds=1)=>{for(let i=0;i<60*seconds;i++)tick(s,1/60);return p}
function world(){
  const s=upgrade(createWorld())
  Object.assign(s.people.Leo,{x:-.6,y:0,z:1.75,yaw:0})
  Object.assign(s.people.Nia,{x:1.6,y:0,z:.8,yaw:0})
  return s
}
function put(s,a=shape,step={}){
  const result=placeImported(s,'Leo',a,step)
  assert.equal(result.ok,true,result.text)
  return result.id
}

test('measured import settles and interacts through the normal item entry points',()=>{
  const s=world()
  const id=put(s,shape,{place:[-.6,0,1.12],size:.24,material:'wood'})
  assert.equal(s.things[0].made.hash,shape.hash)
  const hit=s.items[id],box=bounds(s,s.things[0])
  assert.ok(Math.abs(hit.kg-1.0450944)<.001)
  assert.deepEqual(hit.half,[.12,.06,.096])
  assert.equal(box.lo[1],0)
  floor(s,hit)
  assert.equal(hit.y,.06)
  enqueue(s,'Leo',[{op:'approach',target:id},{op:'take',target:id}])
  floor(s,hit,9)
  assert.equal(owner(s,id),'Leo')
  enqueue(s,'Leo',[{op:'drop'}])
  floor(s,hit,4)
  assert.equal(owner(s,id),null)
  assert.ok(Math.abs(hit.y-.06)<.02)
  const saved=upgrade(JSON.parse(JSON.stringify(s)))
  assert.equal(saved.things[0].made.hash,shape.hash)
  assert.deepEqual(saved.items[id].half,hit.half)
  assert.equal(saved.madeAssets[shape.hash].name,shape.name)
})

test('copies preserve imported appearance and dimensions, and edits change the collision box',()=>{
  const s=world(),id=put(s,shape,{place:[0,0,1],size:.3})
  s.things[0].madePaint='#c18025'
  const copy=copyThing(s,'Leo',id,{x:.65,z:1,y:.075})
  assert.ok(copy.ok,copy.text)
  assert.equal(s.things[1].madePaint,'#c18025')
  assert.equal(s.things[1].made.hash,shape.hash)
  assert.deepEqual(s.items[copy.id].half,s.items[id].half)
  const store=putIn(s,'Leo','egg','',1)
  assert.equal(store.ok,false)
  s.people.Leo.held=copy.id
  assert.equal(putIn(s,'Leo','egg','',1).ok,true)
  assert.equal(s.items[copy.id].hidden,9e12)
  assert.equal(takeOut(s,'Leo','egg',copy.id,1).ok,true)
  assert.equal(s.people.Leo.held,copy.id)
  s.people.Leo.held=null
  const scale=moveThing(s,'Leo',copy.id,{x:.7,z:1,yaw:Math.PI/2,size:.5})
  assert.ok(scale.ok,scale.text)
  assert.ok(Math.abs(s.items[copy.id].half[0]-.06)<1e-6)
  assert.ok(Math.abs(s.items[copy.id].half[2]-.075)<1e-6)
})

test('library placement, sound, posters, texture blocks and source work without auto-running',()=>{
  const s=world()
  put(s,shape,{place:'library'})
  assert.equal(s.things.length,0)
  const command='made '+shape.hash.slice(0,12)
  const job=compile(s,'Leo',{do:'use',what:command})
  enqueue(s,'Leo',job.ops);floor(s,null)
  assert.equal(s.things[0].made.hash,shape.hash)
  put(s,audio,{place:s.things[0].id})
  enqueue(s,'Leo',compile(s,'Leo',{do:'use',what:shape.name}).ops)
  floor(s,null,3)
  assert.equal(s.madeSoundEvent.asset.hash,audio.hash)
  assert.equal(s.madeSoundEvent.id,1)
  const id=put(s,image,{place:'poster',size:.2})
  assert.deepEqual(s.items[id].half,[.05,.1,.0015])
  const block=put(s,image,{place:'block texture',size:.2})
  assert.deepEqual(s.items[block].half,[.1,.1,.1])
  put(s,src)
  assert.equal(s.files['design.py'].text,'print(2)\n')
  assert.ok(!s.monitor?.running)
  assert.equal(placeImported(s,'Leo',{...src,source:'print(3)\n'}).ok,false)
  assert.equal(placeImported(s,'Leo',{...shape,hash:'../file'}).ok,false)
  assert.equal(placeImported(s,'Leo',shape,{place:[10,0,0]}).ok,false)
})

test('imports stack on a measured top and refuse intersections',()=>{
  const s=world(),a=put(s,shape,{place:[-.8,0,.6],size:.4})
  const b=put(s,shape,{place:[-.8,.2,.6],size:.2})
  assert.equal(placeImported(s,'Leo',shape,{place:[-.8,0,.6],size:.4}).ok,false)
  floor(s,null,3)
  assert.ok(Math.abs(s.items[a].y-.1)<.005)
  assert.ok(Math.abs(s.items[b].y-.25)<.005)
})

test('canonical format reads packed RGB and rejects corrupt asset bytes',()=>{
  const data=new ArrayBuffer(64),v=new DataView(data)
  v.setUint32(0,0x45474d31);v.setUint32(4,1,true)
  v.setFloat32(16,-.5,true);v.setUint8(28,178)
  const model=readMadeMesh(data)
  assert.equal(model.positions[0],-.5)
  assert.equal(model.colors[0],178)
  v.setFloat32(16,1e7,true)
  assert.throws(()=>readMadeMesh(data),/coordinate/)
  assert.throws(()=>readMadeMesh(new ArrayBuffer(12)),/signature/)
})
