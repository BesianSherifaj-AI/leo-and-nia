import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

const look='What do you see in front of you?'
const expire='Eye picture expired before inference.'
const flush=()=>new Promise(resolve=>setImmediate(resolve))
function setup(waitForSlot,sampled=true){
  const s=createWorld(),calls=[]
  s.settings.auto=false;s.settings.manner='order'
  const model={provider:'local',isolated:true,slots:2,ready:true,sees:true,generation:1,room:48000}
  let now=100,frame=0
  const next=()=> 'data:image/jpeg;base64,'+Buffer.from('frame'+ ++frame).toString('base64')
  const life=createLife(s,{model:()=>model,ready:()=>model.ready,demo:()=>false,monotonic:()=>now,
    changed(){},engaged:()=>false,eyes:next,sampleEyes:sampled?next:undefined,waitForSlot,
    brain:(kind,c,first,timeout,generation,stamp)=>new Promise((ok,no)=>{
      if(kind!=='hear')return ok({mode:'pass'})
      calls.push({at:now,c:structuredClone(c),stamp,ok,no})
    })})
  const step=async()=>{now+=.05;tick(s,.05);life.step(.05);await flush()}
  return {s,life,calls,step,now:()=>now}
}

for(const busy of [3,5,8,20])test('host visual order when the model stays busy for '+busy+' seconds',async()=>{
  const r=setup(),channel=busy===8?'Nia':'Room'
  for(let i=0;i<10;i++)await r.step()
  const free=r.now()+busy
  r.life.hear('Nia',channel,look)
  for(let i=0;i<20*(busy+3);i++){
    await r.step()
    const q=r.calls.at(-1)
    if(!q||q.retired)continue
    if(q.c.image&&r.now()-q.at>=2){q.retired=true;q.no(Error(expire));continue}
    if(r.now()>=free){q.answered=true;q.ok({kind:'cannot',reason:'No claim about this view.'});await flush();break}
  }
  const final=r.calls.at(-1)
  assert.ok(final?.answered,'the order reached the model')
  assert.ok(r.calls.every(q=>q.c.item===final.c.item&&q.c.text===look&&q.c.must&&q.c.private===(channel!=='Room')))
  const pictures=r.calls.filter(q=>q.c.image)
  assert.equal(new Set(pictures.map(q=>q.c.image)).size,pictures.length)
  assert.ok(pictures.every(q=>Number.isSafeInteger(q.stamp)))
  if(busy<=8){
    assert.ok(final.c.image,'the answered order needs a fresh picture')
    assert.ok(r.now()-final.at<2)
  }else{
    assert.ok(pictures.length<=5,'repeated refusal must eventually get an honest text response')
    assert.match(final.c.eyeLine,/No current eye picture.*Do not claim/)
    assert.ok(!final.c.image&&!final.c.phone&&!final.c.motion?.legend&&!final.stamp)
  }
})

for(const action of ['Stop','new order'])test(action+' during a later visual retry supersedes the old capture',async()=>{
  let wake,waits=0
  const r=setup(()=>++waits===1?undefined:new Promise(resolve=>{wake=resolve}))
  r.life.hear('Nia','Nia',look)
  await flush()
  for(let i=0;i<2;i++){
    for(let j=0;j<41;j++)await r.step()
    r.calls[i].no(Error(expire));await flush()
  }
  assert.equal(typeof wake,'function')
  assert.equal(r.calls.length,2)
  r.life.hear('Nia','Room',action==='Stop'?'Stop':'Go to the door.')
  wake();await flush()
  if(action==='Stop'){
    assert.equal(r.calls.length,2)
    assert.equal(r.s.minds.Nia.orders.length,0)
  }else{
    assert.equal(r.calls.length,3)
    assert.equal(r.calls[2].c.text,'Go to the door.')
    assert.equal(r.calls[2].c.private,false)
  }
})

for(const [text,delay] of [[look,0],['Go to the door.',41]]){
  test('two refused images still give an honest response for '+text,async()=>{
    const r=setup(undefined,false)
    r.life.hear('Nia','Room',text)
    await flush()
    for(let i=0;i<2;i++){
      for(let j=0;j<delay;j++)await r.step()
      assert.ok(r.calls[i].c.image)
      r.calls[i].no(Error(expire));await flush()
    }
    const q=r.calls[2]
    assert.equal(r.calls.length,3)
    assert.match(q.c.eyeLine,/No current eye picture.*Do not claim/)
    assert.ok(!q.c.image&&!q.c.phone&&!q.c.motion?.legend&&!q.stamp)
  })
}
