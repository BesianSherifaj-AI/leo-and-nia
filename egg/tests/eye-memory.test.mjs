import test from 'node:test'
import assert from 'node:assert/strict'
import {createEyeMemory,motionSettings,selectEyes,stitchEyes} from '../web/eye-memory.js'
import {createWorld} from '../web/engine.js'

const jpeg=id=>'data:image/jpeg;base64,'+id
function rig(motion={mode:'both',cadence:'change'},stitch=async rows=>({image:rows.map(r=>r.image),legend:'sheet'})){
  const s={time:0,minds:{Leo:{},Nia:{}},people:{Leo:{},Nia:{}},settings:{motion}}
  let count=0,clock=0
  const capture=n=>{clock+=10;return jpeg(n+(++count))}
  const memory=createEyeMemory(s,capture,{now:()=>clock,stitch})
  const step=(t,moving=[])=>{s.time=t;clock=t*1000;memory.tick(['Leo','Nia'],new Set(moving))}
  return {s,memory,step}
}
test('two eyes have independent, private, bounded histories and fresh endpoints',async()=>{
  const {s,memory,step}=rig()
  step(0);step(.25)
  step(.5,['Leo']);step(.75,['Nia'])
  assert.equal(memory.stats().captures,4)
  const before=JSON.stringify(s)
  s.time=1
  const a=await memory.view('Leo',jpeg('Leo-current'),.1)
  assert.deepEqual(a.image,[jpeg('Leo3'),jpeg('Leo-current')])
  const b=await memory.view('Nia',jpeg('Nia-current'))
  assert.deepEqual(b.image,[jpeg('Nia2'),jpeg('Nia4'),jpeg('Nia-current')])
  s.time=.75
  assert.equal(JSON.stringify(s),before)
  assert.equal(memory.has('Leo'),false)
  memory.clear()
  assert.equal(memory.stats().chars,0)
})
test('motion latches through capture budget and cannot starve the second person',()=>{
  const {memory,step}=rig()
  step(0);step(.25);step(.3,['Nia']);step(.4,['Leo'])
  step(.5);step(.75)
  assert.equal(memory.stats().captures,4)
  step(1);step(2);step(4)
  assert.equal(memory.stats().captures,4)
  step(4.5);step(4.75)
  assert.equal(memory.stats().captures,6)
})
test('fixed sampling yields to wall-time budget, even at accelerated world speed',()=>{
  const {s,memory,step}=rig({mode:'both',cadence:'fixed'})
  step(0)
  for(let i=1;i<=5;i++){s.time=i;memory.tick(['Leo','Nia'])}
  assert.equal(memory.stats().captures,1)
  for(let i=21;i<=240;i++)step(i*.25)
  assert.equal(memory.stats().frames,80)
  s.time+=24
  assert.equal(memory.has('Leo'),false)
  assert.equal(memory.has('Nia'),false)
})
test('a failed camera does not block another resident or retry on each frame',()=>{
  const {s}=rig(),calls=[]
  const memory=createEyeMemory(s,n=>{
    calls.push(n)
    if(n==='Leo')throw Error('missing camera')
    return jpeg(n)
  },{now:()=>s.time*1000})
  for(let i=0;i<10;i++){s.time=i/10;memory.tick(['Leo','Nia'])}
  assert.deepEqual(calls,['Leo','Nia'])
  assert.equal(memory.has('Nia'),true)
  assert.equal(memory.has('Leo'),false)
})
test('shader compilation is amortized without leaving the other resident blind for several seconds',()=>{
  const {s}=rig()
  let clock=0
  const memory=createEyeMemory(s,n=>{clock+=n==='Leo'?270:8;return jpeg(n)},{now:()=>clock})
  memory.tick(['Leo','Nia'])
  s.time=1;clock=1000;memory.tick(['Leo','Nia'])
  assert.ok(memory.has('Nia'));assert.equal(memory.stats().cost,278)
})
test('all residents together have a fixed compressed-image budget',()=>{
  const {s,memory}=rig()
  for(let i=0;i<100;i++){
    s.time+=.5
    for(const n of ['Leo','Nia'])memory.keep(n,jpeg('x'.repeat(150000)))
  }
  assert.ok(memory.stats().chars<=8000000)
  assert.ok(memory.has('Nia')&&memory.has('Leo'))
})
test('disabled sight, sleeping, identity replacement, closed eyes and lost model purge history',async()=>{
  const {s,memory}=rig()
  for(const reason of ['vision','asleep','face','identity','mind','lost']){
    memory.keep('Leo',jpeg('one'))
    assert.equal(memory.has('Leo'),true)
    if(reason==='vision')s.minds.Leo.vision=false
    if(reason==='asleep')s.people.Leo.asleep=true
    if(reason==='face')s.people.Leo.face={lids:1}
    if(reason==='identity')s.people.Leo={}
    if(reason==='mind')s.minds.Leo={}
    if(reason==='lost')memory.tick([])
    assert.equal(memory.has('Leo'),false)
    if(['vision','asleep','face'].includes(reason))assert.deepEqual(await memory.view('Leo',jpeg('unseen')),{})
    s.minds.Leo={};s.people.Leo={}
  }
})
test('list-only and off purge old frames, off preserves a regular glance',async()=>{
  const {s,memory,step}=rig()
  step(0)
  s.settings.motion='list';step(1)
  assert.deepEqual(await memory.view('Leo',jpeg('still')),{})
  assert.equal(memory.stats().frames,0)
  s.settings.motion='off';step(2)
  assert.deepEqual(await memory.view('Leo',jpeg('still')),{image:jpeg('still')})
  assert.equal(memory.stats().captures,1)
  s.settings.motion={mode:'sheet',tiles:-1,width:20000,marks:'raw'}
  assert.equal(motionSettings(s).width,512)
  assert.equal(motionSettings(s).marks,'none')
})
test('a reset or loss of sight during bitmap decoding cannot release the old sheet',async()=>{
  for(const why of ['reset','vision','new mind','list']){
    let resolve
    const {s,memory,step}=rig('both',()=>new Promise(r=>{resolve=r}))
    step(0);s.time=1
    const pending=memory.view('Leo',jpeg('current'))
    if(why==='reset')memory.clear('Leo')
    if(why==='vision')s.minds.Leo.vision=false
    if(why==='new mind')s.minds.Leo={}
    if(why==='list')s.settings.motion='list'
    resolve({image:'expired'})
    assert.deepEqual(await pending,{})
  }
})
test('bad decode keeps current valid JPEG, failed capture cannot recycle a previous now',async()=>{
  const {s,memory,step}=rig('both',async()=>{throw Error('No decoder')})
  step(0);s.time=1
  assert.deepEqual(await memory.view('Leo',jpeg('latest')),{image:jpeg('latest')})
  const missing=createEyeMemory(s,()=>{throw Error('context lost')})
  missing.keep('Leo',jpeg('old'));s.time=2
  assert.deepEqual(await missing.view('Leo'),{})
  missing.tick(['Leo'],new Set(['Leo']))
  assert.equal(missing.has('Leo'),false)
  assert.equal(missing.stats().errors,2)
})
test('each layout keeps chronology and endpoints without filling empty tiles',async()=>{
  const rows=Array.from({length:41},(_,i)=>({at:i*.5,image:jpeg('tile'+i)}))
  for(const count of [4,6,9,12,20,40]){
    const out=selectEyes(rows,count)
    assert.equal(out.length,count);assert.equal(out[0],rows[0]);assert.equal(out.at(-1),rows.at(-1))
    assert.ok(out.slice(1).every((r,i)=>r.at>out[i].at))
    assert.deepEqual(selectEyes(rows.slice(0,2),count),rows.slice(0,2))
  }
  rows[11].motion=true
  assert.equal(selectEyes(rows,4,true)[1],rows[11])
  assert.equal(selectEyes(rows,4,false)[1],rows[13])
  assert.deepEqual(await stitchEyes([]),{})
})

test('captured series retain an absolute HH:MM:SS.t clock on every tile',async()=>{
  const s=createWorld(),memory=createEyeMemory(s,()=>jpeg('fresh'),{stitch:async rows=>({image:rows.map(row=>row.stamp)})})
  s.sky.sync=false;s.sky.hour=14+3/60+22/3600
  memory.keep('Leo',jpeg('one'))
  s.time=1;s.sky.hour+=1/3600
  memory.keep('Leo',jpeg('two'))
  const sheet=await memory.view('Leo')
  assert.deepEqual(sheet.image,['14:03:22.0','14:03:23.0'])
})

test('stitched tile overlays show each absolute time, including the newest frame',async()=>{
  const labels=[],ctx={fillRect(){},fillText(text){labels.push(text)},drawImage(){},measureText(text){return {width:text.length*7}}}
  globalThis.document={createElement:()=>({getContext:()=>ctx,toDataURL:()=>jpeg('sheet')})}
  globalThis.createImageBitmap=async()=>({close(){}})
  try{
    const out=await stitchEyes([
      {at:1,stamp:'14:03:22.1',image:jpeg('one')},
      {at:2,stamp:'14:03:23.4',image:jpeg('two')}
    ],{tiles:4})
    assert.ok(labels.includes('14:03:22.1'))
    assert.ok(labels.includes('14:03:23.4'))
    assert.match(out.legend,/HH:MM:SS\.t/)
  }finally{delete globalThis.document;delete globalThis.createImageBitmap}
})
