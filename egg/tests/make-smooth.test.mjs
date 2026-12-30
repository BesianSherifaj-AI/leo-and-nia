import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import * as lampsOf from '../web/lamps.js'
import {machineView} from '../web/workview.js'
import {litRender} from '../web/light.js'
import {createPrivateEyeMemory} from '../web/eye-memory.js'
import * as deskOf from '../web/desk.js'

const {createLamps,spotLamp,SPOTS}=lampsOf,{meanReader,screenPixels}=deskOf
const jpeg='data:image/jpeg;base64,/9j/2Q=='
// Three writes the number of lights into every shader: one more light means that the whole world is built again.
test('one more machine with a lamp never changes the number of lights in the world',()=>{
  const scene=new T.Scene(),lamps=createLamps();scene.add(...lamps.pool)
  const count=()=>{let n=0;scene.traverseVisible(o=>{if(o.isLight)n++});return n},before=count(),seen=[]
  for(let i=0;i<3;i++){
    machineView(scene,{id:'m'+i,parts:[{id:'l1',kind:'lamp',at:[i,0,0]}]},{},{spot:spotLamp}).update({signals:{l1:{lumens:200}}})
    lamps.update(scene,new T.Vector3());seen.push(count())
  }
  assert.deepEqual(seen,[before,before,before])
  lampsOf.disposeLamps(scene);lamps.dispose()
})

test('machine spots use a fixed visible pool and retain the strongest four',()=>{
  const scene=new T.Scene(),lamps=createLamps();scene.add(...lamps.pool)
  const views=[]
  const realCount=()=>{let n=0;scene.traverse(o=>{if(o.isLight&&o.visible)n++});return n}
  const fixed=realCount()
  for(let count=0;count<=6;count++){
    while(views.length<count){
      const i=views.length,view=machineView(scene,{id:'m'+i,parts:[
        {id:'battery',kind:'battery',at:[i*.5,0,0]},
        {id:'motor',kind:'motor',at:[i*.5,0,-.1]},
        {id:'l1',kind:'lamp',at:[i*.5,0,-.2]}]}, {},{spot:spotLamp})
      view.update({signals:{l1:{lumens:200}}});views.push(view)
    }
    scene.updateMatrixWorld(true);lamps.update(scene,new T.Vector3(0,0,0))
    assert.equal(realCount(),fixed)
    assert.equal(lamps.info().spots.known,count)
    assert.equal(lamps.info().spots.lit,Math.min(count,SPOTS))
  }
  const source=machineView(new T.Scene(),{parts:[{id:'l1',kind:'lamp',at:[0,0,0]}]})
  source.update({signals:{l1:{lumens:200}}})
  source.root.updateMatrixWorld(true)
  scene.updateMatrixWorld(true);lamps.update(scene,new T.Vector3())
  const actual=lamps.pool.filter(o=>o.isSpotLight&&o.intensity)
  assert.ok(actual.length)
  for(const p of actual){
    const pos=new T.Vector3().setFromMatrixPosition(p.matrixWorld)
    const expected=views.map(v=>v.root.children.find(o=>o.isSpotLight)).find(o=>o.getWorldPosition(new T.Vector3()).distanceTo(pos)<1e-8)
    assert.ok(expected)
    assert.ok(new T.Vector3().setFromMatrixPosition(p.target.matrixWorld).distanceTo(expected.target.getWorldPosition(new T.Vector3()))<1e-8)
    for(const key of ['r','g','b'])assert.ok(Math.abs(p.color[key]-expected.color[key])<1e-8)
    for(const key of ['intensity','angle','penumbra','distance','decay'])assert.equal(p[key],expected[key])
  }
  for(const view of views)view.dispose()
  assert.equal(lamps.info().spots.known,0)
  source.dispose();lamps.update(scene,new T.Vector3())
  assert.equal(lamps.info().spots.known,0)
  assert.equal(lamps.info().spots.lit,0)
  lamps.dispose()
})

test('world and phone views use the shared spot source',()=>{
  for(const file of ['outside.js','phoneview.js'])assert.doesNotMatch(readFileSync(new URL('../web/'+file,import.meta.url),'utf8'),/new T\.SpotLight\s*\(/)
})

test('spot shader uses one compact loop and preserves directionals',()=>{
  const before=T.ShaderChunk.lights_fragment_begin
  let changed
  litRender(()=>{changed=T.ShaderChunk.lights_fragment_begin})
  assert.equal((changed.match(/for\(int i=0;i<NUM_SPOT_LIGHTS;i\+\+\)/g)||[]).length,1)
  assert.doesNotMatch(changed,/#pragma unroll_loop_start\s*for\s*\(\s*int i = 0; i < NUM_SPOT_LIGHTS/)
  assert.match(changed,/for\s*\( int i = 0; i < NUM_DIR_LIGHTS/)
  assert.equal(T.ShaderChunk.lights_fragment_begin,before)
})

test('eye samples defer without dropping rows, then force after twenty seconds',()=>{
  const s={time:0,session:1,settings:{},people:{Leo:{}},minds:{Leo:{}}}
  let ms=0,ready=false,urgent=false,always=false
  const mem=createPrivateEyeMemory(s,(n,isUrgent)=>{urgent ||= !!isUrgent;return always||!ready?undefined:jpeg},{now:()=>ms})
  mem.keep('Leo',jpeg)
  for(ms=0;ms<1500;ms+=60){s.time=ms/1000;mem.tick(['Leo'])}
  assert.equal(mem.stats().errors,0);assert.equal(mem.stats().frames,1)
  ready=true
  for(;ms<2200;ms+=60){s.time=ms/1000;mem.tick(['Leo'])}
  assert.equal(mem.stats().frames,2)
  mem.clear();ready=false;always=true;urgent=false
  for(ms=5000;ms<26000;ms+=60){s.time=ms/1000;mem.tick(['Leo'])}
  assert.equal(urgent,true)
  mem.clear();always=false
  const failed=createPrivateEyeMemory(s,()=>null,{now:()=>ms})
  failed.keep('Leo',jpeg);failed.tick(['Leo']);ms+=600;failed.tick(['Leo'])
  assert.equal(failed.stats().errors,1);assert.equal(failed.stats().frames,0)
})

test('the next eye picture is not queued while one is still on its way',async()=>{
  const s={time:0,session:1,settings:{},people:{Leo:{},Nia:{}},minds:{Leo:{},Nia:{}}},asked=[]
  let ms=0,open=[],most=0
  const mem=createPrivateEyeMemory(s,n=>{asked.push(n);return new Promise(ok=>{open.push(ok);most=Math.max(most,open.length)})},{now:()=>ms})
  for(let i=0;i<400;i++){
    ms+=15;s.time=ms/1000;mem.tick(['Leo','Nia'],null,new Set(['Leo','Nia']))
    // Something quick goes on, so each looks ten times a second. A picture needs up to 195 ms.
    if(i%13===12){for(const ok of open.splice(0))ok(jpeg);await null;await null}
  }
  assert.equal(most,1)
  assert.ok(asked.filter(n=>n==='Leo').length>=10&&asked.filter(n=>n==='Nia').length>=10,asked.length+' samples in 6 s')
  assert.equal(mem.stats().errors,0);assert.ok(mem.has('Leo')&&mem.has('Nia'))
})

test('the page never reads the desk screen itself while a worker can',async()=>{
  const pixels=Uint8ClampedArray.from({length:84*4},(_,i)=>i%251),old=globalThis.createImageBitmap
  let reads=0,closed=0,made=0
  const context=()=>({drawImage(){},getImageData(){reads++;return {data:pixels}}})
  globalThis.createImageBitmap=async()=>({close(){closed++}})
  try{
    const good=meanReader(()=>({postMessage({id,bitmap},list){
      assert.equal(list[0],bitmap);queueMicrotask(()=>this.onmessage({data:{id,data:pixels}}))
    },terminate(){}}))
    const both=await Promise.all([screenPixels({},context,good),screenPixels({},context,good)])
    assert.deepEqual(both,[pixels,pixels]);assert.equal(reads,0)
    const refused=meanReader(()=>{made++;throw Error('no worker')})
    assert.equal(await screenPixels({},context,refused),pixels)
    assert.equal(await screenPixels({},context,refused),pixels)
    assert.equal(made,1);assert.equal(reads,2);assert.equal(closed,3)
    // An error while two desks wait: both still get their colour.
    let sent=0
    const breaks=meanReader(()=>({postMessage(){if(++sent===2)queueMicrotask(()=>this.onerror())},terminate(){}}))
    assert.deepEqual(await Promise.all([screenPixels({},context,breaks),screenPixels({},context,breaks)]),[pixels,pixels])
  }finally{globalThis.createImageBitmap=old}
})

test('a sampled view waits for unfinished programs, never for a new shape alone',()=>{
  const source=readFileSync(new URL('../web/picture-prepare.js',import.meta.url),'utf8')
  const from=source.indexOf('  const linkedAs='),to=source.indexOf('  // Eyes that open for the first time',from)
  assert.ok(from>0&&to>from)
  const prepared=new WeakSet(),ready=new WeakMap(),linked=new WeakMap()
  const make=new Function('ready','linked','variant','prepared','shapes','paint','state','let {started,primed}=state;'+source.slice(from,to)+';return {missing,linking}')
  const parts=[ready,linked,()=>0,prepared,{get(){}},{get:(o,m)=>m,depth(){}}]
  const {missing,linking}=make(...parts,{started:true,primed:true})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),known=new T.MeshBasicMaterial(),fresh=new T.MeshBasicMaterial()
  const finish=m=>{ready.set(m,new Set([0]));linked.set(m,m.customProgramCacheKey())}
  finish(known)
  const a=new T.Mesh(new T.BoxGeometry(),known);scene.add(a)
  assert.equal(missing(scene,camera).length,1);assert.equal(linking(scene,camera),false)
  const b=new T.Mesh(new T.BoxGeometry(),fresh);scene.add(b)
  assert.equal(linking(scene,camera),true)
  finish(fresh);assert.equal(linking(scene,camera),false)
  assert.equal(make(...parts,{started:true,primed:false}).linking(scene,camera),true)
})
