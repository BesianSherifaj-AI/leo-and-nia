// Exercise the real worker across a close and a second boot. Only the clock,
// rendering, recorder and wire endpoints are in memory (see eyes-worker).
//
// Evening at 7a13586, traced by reading. The tests below start at window.boot.
// Install-Desktop.ps1 $new.Save() targets Start Leo and Nia.cmd with no arguments.
// :batch runs the same file with Python -x. worlds.start_choice defaults to
// continue. open_world -> worlds.last_world resolves the saved path. claim
// precedes safe_copy for an idle world. runpy.run_path -> server.main gets
// --data and --settings, default port 18960. Explicit --data skips both checks.
// main -> Room.__init__ -> Runtime.start -> Runtime.run -> window.boot.
// main also calls open_window for the studio. The two windows can start in
// either order. Runtime.engine and Runtime.window send attach when paired.
// boot awaits Room.load {revision,state} and Room.status (Manual) together,
// then upgrade -> initPhysics. A migration can call Room.save before attach.
// app.keep omits liveMic but retains guiRepair, initially off. remote.connect
// uses Handler.do_POST for /api/connect. broadcast -> receive delivers snapshots.
//
// mind-picker.refresh -> Router.list_models lists loaded instances only.
// The picker counts 60000 ms from request start, Router allows 60 s from
// list completion. commit -> switchMind -> Router.select {provider,id}
// rechecks identity. Room.notify_model -> Runtime.push -> doors.model
// accepts a newer isolated generation. No provider choice is in the save.
// app.order -> remote.send -> Runtime.window -> input -> doors.chat passes
// [chat,channel,text,to,mode,optionalStopRevision]. god.chat -> life.hear -> offer -> dispatch -> brain
// sends T[id,kind,context,generation]. _eyeCapturedAt is Unix milliseconds.
// Runtime.engine -> Runtime.think -> Router.think -> life.think chooses
// inference.decide or deepthink.think -> inference.complete. The 150000 ms
// budget becomes seconds in life.js, then milliseconds in loaded_session._exchange.
// Borrowed.request -> Router.send -> loaded_session.generate -> _exchange
// -> loaded_session.cjs run checks the instance again before model.respond.
//
// Router.think -> doors.thought [thought,id,result,error] resolves brain.
// With a walk in the returned plan, order -> perform -> life.step -> agenda.next
// -> agent.work -> compile maps forward metres to walk.amount. enqueue ->
// engine.tick -> act runs on the next advance. The 15 ms worker loop passes
// real seconds to stage.advance. substeps applies pace, at most 1/60 world
// second per tick. openTick -> vehicleTick -> stepPhysics -> advance still
// steps the world when mapNewSoftBodies skips an empty set. life.step follows
// advance. The 465 ms camera and 2000 ms freshness checks use real time.
// toolbarStop -> stopAll -> doors.stop -> life.stop -> halt clears action
// and queue. The hold uses 30 world seconds. cancelQuestion -> Runtime.engine
// uses C plus the question number to cancel outstanding provider work.
//
// panels.make.settings -> doors.save -> save -> Room.save checks revision,
// replaces egg.json, then Room.remember -> worlds.remember_world if needed.
// quit.onclick -> doors.quit awaits save, then prepares /api/quit.
// The closed packet commits shutdown on the engine socket.
// Next icon -> last_world -> Room.load, same session but revision zero.
import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'

const flush=()=>new Promise(resolve=>setImmediate(resolve))
const manual={isolated:true,generation:0,provider:'manual',ready:false,sees:false}
const local={...manual,generation:1,provider:'local',ready:true,sees:true,room:8192}
const jpeg=label=>'data:image/jpeg;base64,'+Buffer.from(label).toString('base64')
let serial=0
async function evening(t,initial=manual,realRecorder=false){
  const url=new URL('../web/worker.js?evening='+(++serial),import.meta.url).href
  const substitutes={
    './recorder.js':'export const createRecorder=()=>({questionStart(){},questionEnd(){},host(){},tick(){},async close(){}})',
    './scene.js':'export const createSceneAsync=async()=>globalThis.testScene',
    './picture-tasks.js':'export const nextTask=()=>Promise.resolve()'
  }
  if(realRecorder)delete substitutes['./recorder.js']
  const hooks=registerHooks({resolve(name,context,next){
    const stub=context.parentURL===url&&substitutes[name]
    return stub?{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true}:next(name,context)
  }})
  let socket,loop,ms=0,record={revision:0},closed=false
  const packets=[],photos=[],old=new Map()
  const globals={
    window:{performance:{now:()=>ms}},performance:{now:()=>ms},setInterval(fn,period){if(period===15)loop=fn;return 1},
    clearInterval(){},setTimeout(){return 1},clearTimeout(){},
    document:{getElementById:()=>new EventTarget(),createElement:()=>({
      getContext:()=>({drawImage(){},fillRect(){},strokeRect(){},fillText(){},measureText:()=>({width:50})}),
      toDataURL:()=>jpeg('sheet')
    })},
    createImageBitmap:async()=>({close(){}}),
    testScene:{
      setScenery(){},prepareEyes(){},focusEyes(){},built:()=>true,dressed:()=>true,dispose(){},
      capture(s,name,scope,tags){
        photos.push({name,view:tags?.view,time:Date.now()})
        return Promise.resolve(jpeg(name+' '+ms))
      }
    },
    WebSocket:class{
      readyState=1
      constructor(){socket=this}
      send(packet){packets.push(packet);if(packet==='A{"closed":true}')closed=true}
    },
    async fetch(path,{body}){
      const data=JSON.parse(body)
      if(path==='/api/save'){
        assert.equal(data.revision,record.revision)
        record={state:data.state,revision:data.revision+1}
      }else if(path==='/api/quit')assert.equal(data.prepare,true)
      else assert.ok(['/api/load','/api/status','/api/stagefeed'].includes(path),path)
      return {ok:true,json:async()=>path==='/api/status'?{...initial}:path==='/api/load'?structuredClone(record):path==='/api/quit'?{ok:true}:{revision:record.revision}}
    }
  }
  t.mock.method(Date,'now',()=>1800000000000+ms)
  function disconnect(){
    if(socket?.readyState===1){socket.readyState=3;socket.onclose?.()}
  }
  t.after(async()=>{
    disconnect();await flush();hooks.deregister()
    for(const [key,desc] of old)if(desc)Object.defineProperty(globalThis,key,desc);else delete globalThis[key]
  })
  for(const [key,value] of Object.entries(globals)){
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key))
    Object.defineProperty(globalThis,key,{value,configurable:true,writable:true})
  }
  await import(url)
  const input=async(...command)=>{await socket.onmessage({data:JSON.stringify(command)});await flush()}
  async function boot(){
    packets.length=0
    await window.boot('','')
    await flush()
    await input('attach')
    return window.egg.s
  }
  const s=await boot()
  s.settings.auto=false;s.settings.voice=false
  for(const m of Object.values(s.minds))m.initiative=false
  const tick=async(count=1)=>{for(let i=0;i<count;i++){ms+=15;loop();await flush()}}
  const questions=()=>packets.filter(p=>p.startsWith('T')).map(p=>JSON.parse(p.slice(1)))
  async function restart(prepare=()=>{}){
    const session=window.egg.s.session
    await input('quit')
    assert.ok(closed)
    disconnect()
    record.revision=0 // New Room, same file.
    prepare(record.state)
    const resumed=await boot()
    assert.equal(resumed.session,session)
    return resumed
  }
  async function startThought(picture='none'){
    window.egg.life.converse('Leo','Room','Look around.')
    await flush()
    const [number,kind]=questions().at(-1)
    assert.equal(kind,'reply')
    await input('thought',number,{say:'',deepThink:{question:'What is nearby?',picture}})
    const thought=questions().at(-1)
    assert.equal(thought[1],'deepthink')
    return thought
  }
  return {s,input,tick,questions,photos,packets,restart,startThought,get revision(){return record.revision}}
}

test('opening a paused older world upgrades in memory without replacing its save',async t=>{
  const r=await evening(t)
  await r.input('pause',true)
  const resumed=await r.restart(state=>{delete state.pcs})
  assert.ok(resumed.paused&&resumed.pcs)
  assert.equal(r.revision,0,'Opening an older paused world rewrites the owner’s save before the first studio frame.')
})

test('leaving a reopened paused world untouched does not write a new save',async t=>{
  const r=await evening(t)
  await r.input('pause',true)
  const resumed=await r.restart()
  assert.ok(resumed.paused)
  assert.equal(r.revision,0)
  await r.tick(1001)
  assert.equal(r.revision,0,'An untouched paused world gets written back after 15 seconds just because the owner opened it.')
})

test('a longer thought with a live eye image carries its capture clock into the same queue as an order',async t=>{
  const {input,startThought,photos,questions}=await evening(t)
  await input('model',local)
  const [,,context]=await startThought('eyes')
  assert.ok(context.image)
  assert.equal(context.picture,'eyes')
  assert.ok(Number.isSafeInteger(questions()[0][2]._eyeCapturedAt))
  assert.equal(context._eyeCapturedAt,photos.at(-1).time,
    'Leo can get an old view as current after waiting for a model slot. His longer thought lost the camera timestamp.')
})

test('Save and close cancels and refunds an unanswered longer thought before saving focus',async t=>{
  const {s,input,startThought,restart}=await evening(t)
  await input('model',local)
  const before=s.minds.Leo.mood.focus
  await startThought()
  assert.equal(s.minds.Leo.mood.focus,before-8)
  const restored=await restart()
  assert.equal(restored.minds.Leo.longThoughts.length,0)
  assert.equal(restored.minds.Leo.mood.focus,before,
    'Leo starts the same world eight focus points poorer for a thought that was never answered.')
})

test('a chat order arriving just after disconnect cannot move a resident without a decision',async t=>{
  const {s,input,tick,questions,packets}=await evening(t)
  await input('model',local)
  await input('model',{...manual,generation:2})
  const leo=s.people.Leo
  await input('chat','Leo','Walk two steps forward.','Leo')
  await tick(12)
  assert.equal(questions().length,0)
  const notes=packets.filter(p=>p.startsWith('H')).map(p=>JSON.parse(p.slice(1)).note).filter(Boolean)
  t.diagnostic(JSON.stringify({op:leo.action?.op,amount:leo.action?.amount,notes}))
  assert.ok(leo.action?.op!=='walk'&&!leo.queue.some(op=>op.op==='walk'),
    'The model has disconnected, yet Leo walks on a private chat order without his mind receiving it.')
  assert.deepEqual(s.minds.Leo.orders.map(q=>[q.text,q.must,q.secret]),[['Walk two steps forward.',true,true]])
  await input('model',{...local,generation:3})
  await tick(3)
  const hearings=questions().filter(([,kind])=>kind==='hear')
  assert.equal(hearings.length,1)
  const [,,c]=hearings[0]
  assert.ok(c.must&&c.private&&c.name==='Leo'&&c.text==='Walk two steps forward.')
})

test('a live order paused before delivery survives Save and close',async t=>{
  const {s,input,tick,questions,restart}=await evening(t)
  await input('model',local)
  await input('pause',true)
  const order='Walk forward two steps.'
  await input('chat','Leo',order,'Leo')
  assert.equal(s.chat.at(-1).text,order)
  assert.equal(questions().length,0)
  const restored=await restart()
  assert.equal(restored.paused,true)
  await input('model',local)
  await input('pause',false)
  await tick(20)
  // The same route can deliver a new order once the world resumes.
  await input('chat','Nia','Look at the table.','Nia')
  assert.ok(questions().some(([,kind,c])=>kind==='hear'&&c.name==='Nia'&&c.must&&c.private))
  const asked=questions().some(([,kind,c])=>kind==='hear'&&c.name==='Leo'&&c.text===order&&c.must&&c.private)
  const resumable=restored.minds.Leo.tasks.some(row=>row.must&&row.text===order&&row.secret)
  assert.ok(asked||resumable,
    'The private order is in chat after reopening, but Leo never receives it and the host has no task to resume.')
})

test('a longer thought cannot change memory while the world is paused',async t=>{
  const {s,input,startThought,questions}=await evening(t)
  await input('model',local)
  const [id]=await startThought()
  await input('pause',true)
  const before=structuredClone(s.minds.Leo.longThoughts)
  await input('thought',id,{answer:'A result arriving after Pause.'})
  assert.equal(questions().length,2)
  assert.deepEqual(s.minds.Leo.longThoughts,before,
    'A completed longer thought enters Leo’s memories while the host has the game paused.')
})

test('Stop during an ordered walk keeps its remaining quiet time after reopening',async t=>{
  const {s,input,tick,questions,restart}=await evening(t)
  s.settings.auto=true;s.minds.Leo.initiative=true
  await input('model',local)
  await input('chat','Room','Walk forward two steps.','Leo')
  const [id,kind,c]=questions().at(-1)
  assert.equal(kind,'hear')
  assert.ok(c.must&&c.name==='Leo')
  await input('thought',id,{kind:'order',task:c.text,steps:[{do:'walk',forward:2}],finished:true})
  const p=s.people.Leo
  await tick(12)
  assert.equal(p.action?.op,'walk')
  await input('stop','Leo')
  assert.equal(p.action,null)
  assert.equal(p.queue.length,0)
  const stopped=s.time
  await tick(3)
  assert.equal(questions().length,1)
  const restored=await restart()
  await input('model',local)
  await tick(15)
  assert.ok(restored.time-stopped<1)
  assert.ok(!questions().some(([,k,d])=>k==='choose'&&d.name==='Leo'),
    'Stop ends the walk, but Leo starts choosing again less than a world second later instead of waiting the remaining 30 seconds.')
})

test('one lane queues a private order before taking its picture',async t=>{
  const r=await evening(t)
  await r.input('model',{...local,slots:1})
  const [busy]=await r.startThought(),queuedAt=Date.now()
  await r.input('chat','Nia',door,'Nia')
  await r.tick(136)
  assert.equal(hearings(r).length,0)
  assert.deepEqual(r.s.minds.Nia.orders.map(q=>q.text),[door])
  await r.input('thought',busy,{answer:'Done.'})
  const [id,,c]=hearings(r)[0]
  assert.ok(c.must&&c.private&&c.name==='Nia'&&c.text===door&&c.image)
  const newest=r.photos.findLast(p=>p.name==='Nia')
  assert.equal(c._eyeCapturedAt,newest.time)
  assert.ok(newest.time>queuedAt&&Date.now()-newest.time<500)
  await r.input('thought',id,plan)
  assert.deepEqual(niaRows(r.s),[[door,'active']])
})

// With two advertised slots the server can still reject a stale picture.
test('a host order whose picture expired in the model queue still gets a chance to reach the mind',async t=>{
  const {s,input,tick,questions,startThought}=await evening(t)
  await input('model',{...local,room:3072,slots:2})
  const [busy]=await startThought()
  const text='Go to the door.'
  await input('chat','Nia',text,'Nia')
  const [first,kind,c]=questions().at(-1)
  assert.equal(kind,'hear')
  assert.ok(c.must&&c.private&&c.image)
  await tick(135)
  assert.ok(Date.now()-c._eyeCapturedAt>=2000)
  // providers.Router.think: Superseded, before inference ever started.
  await input('thought',first,null,'Eye picture expired before inference.')
  await input('thought',busy,{answer:'Finished.'})
  await tick(180)
  t.diagnostic(JSON.stringify({error:s.minds.Nia.error,tasks:s.minds.Nia.tasks}))
  const retry=questions().find(([id,k,d])=>id!==first&&k==='hear'&&d.name==='Nia'&&d.must&&d.private&&
    d.text===text&&d._eyeCapturedAt>c._eyeCapturedAt)
  assert.ok(retry,'Leo’s long thought held the slot. Nia’s private order expired with the photo and was never delivered when the slot freed up.')
  await input('thought',retry[0],{kind:'order',steps:[{do:'walk',amount:2}],finished:true})
  assert.deepEqual(s.minds.Nia.tasks.map(row=>[row.text,row.status]),[[text,'active']])
})

const door='Go to the door.'
async function expiredOrder(t,channel='Nia',text=door){
  const r=await evening(t)
  await r.input('model',{...local,slots:2})
  const [busy]=await r.startThought()
  await r.input('chat',channel,text,'Nia')
  const [id,kind,c]=r.questions().at(-1)
  assert.equal(c.text,text)
  assert.ok(kind==='hear'&&c.must&&c.private===(channel!=='Room')&&c.image)
  await r.tick(135)
  await r.input('thought',id,null,'Eye picture expired before inference.')
  return {...r,busy}
}

const expiry='Eye picture expired before inference.'
const plan={kind:'order',steps:[{do:'wait',seconds:18}],finished:true}
const niaRows=s=>s.minds.Nia.tasks.map(q=>[q.text,q.status])
// The Director receives detailed errors and state on D. H carries shared
// notices and receipts, including a redacted copy of some errors.
const hostsOf=(r,feeds='DH')=>r.packets.filter(p=>feeds.includes(p[0])).map(p=>JSON.parse(p.slice(1)))
const hearings=r=>r.questions().filter(([,k,c])=>k==='hear'&&c.name==='Nia')

for(const timing of ['pause first','expiry first','during retry','deferred'])for(const panel of [false,true]){
  test(timing+': a later '+(panel?'panel':'chat')+' order stays ahead of the door',async t=>{
    const r=await evening(t),{input,tick,s}=r
    await input('model',{...local,slots:1})
    if(timing==='pause first')await input('pause',true)
    await input('chat','Nia',door,'Nia')
    if(timing==='deferred')await input('thought',hearings(r).at(-1)[0],{mode:'later',seconds:1})
    if(['expiry first','during retry'].includes(timing)){
      await tick(136)
      await input('thought',hearings(r).at(-1)[0],null,expiry)
      if(timing==='expiry first')await input('pause',true)
    }
    if(timing.includes('first'))await input('pause',false)
    const garden='Check the garden.'
    const prior=hearings(r).at(-1)?.[0]
    if(panel)await input('task','Nia','add',null,garden)
    else{
      await input('chat','Nia',garden,'Nia')
      const [id,,c]=hearings(r).at(-1)
      assert.equal(c.text,garden)
      await input('thought',id,plan)
    }
    if(timing==='during retry')assert.ok(r.packets.includes('C'+prior))
    if(panel&&['during retry','deferred'].includes(timing)){
      await tick(5)
      const [id,k,c]=r.questions().at(-1)
      assert.equal(k,'act')
      assert.equal(c.task,garden)
      await input('thought',id,{steps:plan.steps,then:'finished'})
    }
    await tick(145)
    const [old,,context]=hearings(r).at(-1)
    assert.equal(context.text,door)
    if(timing==='pause first')await input('thought',old,null,expiry)
    await input('thought',hearings(r).at(-1)[0],plan)
    assert.deepEqual(niaRows(s),[[garden,'active'],[door,'waiting']])
    assert.ok(s.minds.Nia.tasks[1].secret)
  })
}

test('two expiries refresh once then omit the picture in the same turn',async t=>{
  const r=await expiredOrder(t),{input,tick,s,busy}=r
  await tick(3)
  assert.deepEqual(niaRows(s),[])
  assert.equal(hearings(r).length,1)
  await input('thought',busy,{answer:'Done.'})
  const [id,,c]=hearings(r).at(-1)
  assert.ok(c.image&&c._eyeCapturedAt>hearings(r)[0][2]._eyeCapturedAt)
  await tick(136)
  await input('thought',id,null,expiry)
  assert.deepEqual(niaRows(s),[])
  assert.equal(hearings(r).length,3)
  const [last,,q]=hearings(r).at(-1)
  assert.ok(q.must&&q.private&&q.text===door&&!q.image&&!q._eyeCapturedAt&&!q.motion?.legend)
  await input('thought',last,plan)
  assert.deepEqual(niaRows(s),[[door,'active']])
  assert.deepEqual(s.minds.Nia.pending,[])
})

test('Pause holds a slot retry, Stop cancels it even after Resume',async t=>{
  const r=await expiredOrder(t)
  await r.input('pause',true)
  await r.input('thought',r.busy,{answer:'Done.'})
  await r.tick(10)
  assert.equal(hearings(r).length,1)
  await r.input('pause',false)
  await r.tick(2)
  assert.equal(hearings(r).length,2)
  await r.input('stop','Nia')
  await r.input('thought',hearings(r).at(-1)[0],plan)
  await r.input('free','Nia')
  await r.tick(10)
  assert.deepEqual(niaRows(r.s),[[door,'stopped']])
  assert.equal(hearings(r).length,2)
})

for(const kind of ['stop','talk','cannot','yes'])test('a renewed picture accepts '+kind,async t=>{
  const r=await evening(t),{input,tick,s}=r
  await input('model',local)
  const p=s.people.Nia
  if(kind==='stop'){
    await input('chat','Nia','Walk ten metres.')
    await input('thought',hearings(r).at(-1)[0],{...plan,steps:[{do:'walk',forward:10}]})
    await tick(8)
  }
  await input('chat','Nia',kind==='stop'?'Please quit walking.':door)
  await tick(136)
  await input('thought',hearings(r).at(-1)[0],null,expiry)
  if(kind==='stop'){assert.equal(p.action,null);assert.equal(hearings(r).length,1)}
  await input('thought',hearings(r).at(-1)[0],kind==='talk'?{kind,reply:'Private answer.',finished:true}:
    kind==='yes'?{...plan,kind}:{kind,reason:'Unavailable'})
  if(kind==='stop'){
    assert.equal(p.action,null)
    assert.deepEqual(p.queue,[])
    assert.equal(s.minds.Nia.tasks[0].status,'stopped')
  }else if(kind==='talk'){
    assert.equal(s.chat.at(-1).text,'Private answer.')
    assert.equal(s.chat.at(-1).channel,'Nia')
    assert.deepEqual(niaRows(s),[])
  }else assert.deepEqual(niaRows(s),[[door,kind==='yes'?'active':'failed']])
})

for(const stage of ['before expiry','during retry','paused','detached','dropout','dropout during retry']){
  test('one private hearing survives '+stage,async t=>{
    const r=await evening(t),{input,tick,restart}=r
    let world=r.s
    await input('model',local)
    await input('chat','Nia',door)
    await tick(136)
    const first=hearings(r)[0][0]
    if(stage.includes('retry'))await input('thought',first,null,expiry)
    if(stage==='paused')await input('pause',true)
    if(stage==='detached'){
      const before=r.revision
      await input('detach')
      assert.equal(r.revision,before+1)
      await input('attach')
    }
    if(stage.startsWith('dropout')){
      await input('model',{...manual,generation:2})
      await input('thought',first,null,expiry)
    }else{
      const gate=Promise.withResolvers(),original=fetch
      globalThis.fetch=async(path,o)=>{if(path==='/api/save')await gate.promise;return original(path,o)}
      const closing=restart()
      await flush()
      await input('thought',first,null,expiry)
      gate.resolve()
      world=await closing
    }
    const before=hearings(r).length
    await tick(5)
    assert.equal(hearings(r).length,before)
    await input('model',{...local,generation:3})
    await input('pause',false)
    await tick(4)
    assert.equal(hearings(r).length,before+1)
    const [id,,c]=hearings(r).at(-1)
    assert.ok(c.private&&c.must&&c.channel==='Nia'&&c.text===door)
    await input('thought',id,plan)
    await tick(40)
    assert.deepEqual(niaRows(world),[[door,'active']])
    assert.equal(hearings(r).length,before+1)
    assert.ok(!r.packets.some(p=>p.startsWith('A')&&p.includes(door)))
  })
}

for(const form of ['unsent','expired','manual','both'])test('migrate '+form+' once across two opens',async t=>{
  const r=await evening(t)
  await r.input('pause',true)
  await r.restart(s=>{
    const m=s.minds.Nia
    const old={kind:'hear',id:2,due:s.time,source:'host',channel:'Nia',must:true,unsent:true,data:{text:door}}
    if(['unsent','both'].includes(form))m.pending.push(old,old)
    if(form!=='unsent')m.tasks.push({id:'j1',text:door,instruction:door,from:'You',must:true,secret:true,
      status:'paused',[form==='manual'?'manual':'expired']:true,result:'Old marker'})
  })
  const world=await r.restart()
  await r.tick(1002)
  assert.equal(r.revision,0)
  assert.deepEqual(niaRows(world),[])
  assert.equal(world.minds.Nia.pending.length,1)
  assert.doesNotMatch(JSON.stringify(world.minds.Nia.pending),/unsent|expired|manual|Old marker/)
  await r.input('model',local)
  await r.input('pause',false)
  await r.tick(5)
  assert.equal(hearings(r).length,1)
  const [id,,c]=hearings(r)[0]
  assert.ok(c.private&&c.must&&c.text===door)
  await r.input('thought',id,plan)
  await r.tick(15)
  assert.deepEqual(niaRows(world),[[door,'active']])
  assert.equal(hearings(r).length,1)
  assert.deepEqual(world.minds.Nia.pending,[])
})

test('the host sees all waiting and paused orders past 24 rows',async t=>{
  const r=await evening(t)
  await r.input('model',local)
  await r.input('task','Nia','add',null,door)
  await r.input('chat','Nia','Check the garden.')
  await r.input('thought',hearings(r)[0][0],plan)
  for(let i=0;i<27;i++)await r.input('task','Nia','add',null,'Later '+i)
  await r.tick(35)
  const rows=hostsOf(r).findLast(p=>p.host?.minds).host.minds.Nia.tasks
  assert.deepEqual(rows.map(row=>[row.text,row.status]),niaRows(r.s))
  assert.ok(rows.some(row=>row.text===door&&row.status==='paused'))
})

test('a full disk keeps an older world visibly unsaved until a confirmed retry',async t=>{
  const {input,tick,restart,packets}=await evening(t)
  const original=fetch
  let full=true,writes=0
  const world=await restart(state=>{
    delete state.arenaSite
    globalThis.fetch=async(path,opts)=>{
      if(path==='/api/save'&&full){
        writes++
        return {ok:false,json:async()=>({error:'disk full'})}
      }
      return original(path,opts)
    }
  })
  const hosts=()=>hostsOf({packets})
  const view=()=>hosts().findLast(p=>p.host?.saved)?.host
  const phone=()=>hostsOf({packets},'P')
  await tick(1030)
  assert.equal(writes,1)
  assert.equal(world.paused,true)
  assert.equal(view().saved,'Save failed')
  assert.match(view().saveError,/cannot be saved.*disk full/i)
  assert.equal(phone().findLast(p=>p.host?.saved)?.host.saved,'Save failed')
  assert.doesNotMatch(JSON.stringify(hostsOf({packets},'AHSP')),/disk full/i)
  const received=phone().length
  await input('attach')
  await tick(2)
  assert.equal(phone().slice(received).findLast(p=>p.host?.phone)?.host.saved,'Save failed')
  const at=world.time
  await input('pause',false)
  await tick(1030)
  assert.ok(world.time>at)
  assert.equal(writes,2)
  assert.equal(world.paused,false)
  await input('save','retry')
  await input('quit')
  await tick(50)
  assert.equal(writes,4)
  assert.equal(world.paused,false)
  assert.ok(!packets.includes('A{"closed":true}'))
  assert.ok(!hosts().some(p=>p.note==='Saved.'||p.host?.saved==='Saved'))
  assert.ok(hosts().some(p=>p.error?.includes('room stays open')))
  assert.match(view().saveError,/cannot be saved.*disk full/i)
  full=false
  await input('save','success')
  await tick(50)
  assert.equal(view().saved,'Saved')
  assert.equal(view().saveError,'')
  assert.equal(phone().findLast(p=>p.host?.saved)?.host.saved,'Saved')
  assert.deepEqual(hosts().filter(p=>p.note==='Saved.').map(p=>p.saveId),['success'])
})

test('Manual and text-only modes skip gesture searches between camera deadlines',async t=>{
  const {s,input,tick,photos}=await evening(t)
  await input('detach')
  // Count only the camera's cast searches, excluding physics and publishing.
  let scans=0
  const entries=Object.entries
  t.mock.method(Object,'entries',value=>{
    if(value===s.people&&new Error().stack.includes('eye-memory.js:'))scans++
    return entries(value)
  })
  await input('setting','motion',{mode:'both'})
  async function measure(){
    await tick(3)
    scans=0
    await tick(30)
    return scans
  }
  const offline=await measure()
  await input('model',{...local,sees:false})
  const textOnly=await measure()
  assert.equal(photos.length,0)
  t.diagnostic(JSON.stringify({offline,textOnly}))
  assert.deepEqual({offline,textOnly},{offline:0,textOnly:0},
    'With no model that can see, keeping Pictures and changes selected makes the game repeatedly scan the whole cast for pictures it cannot use.')
})

for(const tiles of [4,6,9])test('the local decision sheet respects '+tiles+' views across restart',async t=>{
  const {s,input,tick,photos,questions,restart}=await evening(t)
  await input('setting','motion',{mode:'sheet',tiles})
  assert.equal(s.settings.motion.tiles,tiles)
  assert.equal((await restart()).settings.motion.tiles,tiles)
  await input('model',local)
  await tick(126)
  const frames=photos.filter(p=>p.name==='Leo'&&p.view==='moment'&&Date.now()-p.time<2000)
  assert.equal(frames.length,5)
  await input('chat','Leo','What changed?','Leo')
  const [,,context]=questions().at(-1)
  assert.equal(context._eyeCapturedAt,frames.at(-1).time)
  assert.match(context.motion.legend,tiles===4?/^4 eye views/:/^5 eye views/)
})

test('reject the wrong revision immediately, including on quit',async t=>{
  const r=await evening(t),original=fetch
  globalThis.fetch=(path,o)=>path==='/api/save'?{ok:true,json:async()=>({revision:0})}:original(path,o)
  await r.input('save','bad')
  const status=()=>hostsOf(r).findLast(q=>q.host?.saved)?.host
  assert.match(status()?.saveError,/confirm/)
  await r.input('quit')
  assert.equal(status().saved,'Save failed')
  assert.ok(!r.packets.includes('A{"closed":true}'))
  assert.ok(!hostsOf(r).some(p=>p.note==='Saved.'))
  globalThis.fetch=original
  await r.input('save','good')
  assert.equal(status().saveError,'')
  assert.equal(status().saved,'Saved')
})

test('first failed migration quit keeps time paused until the host resumes',async t=>{
  const r=await evening(t),s=await r.restart(s=>delete s.pcs),original=fetch
  globalThis.fetch=(path,o)=>path==='/api/save'?{ok:false,json:async()=>({error:'disk full'})}:original(path,o)
  await r.input('quit')
  const at=s.time
  assert.match(hostsOf(r).findLast(q=>q.host?.saved)?.host.saveError,/disk full/)
  await r.tick(15)
  assert.equal(s.time,at)
  assert.equal(s.paused,true)
  await r.input('pause',false)
  await r.input('save')
  await r.tick(15)
  assert.ok(s.time>at&&!s.paused)
})

for(const late of [false,true])test('a model build finishing '+(late?'after':'during')+' the quit write is accounted for',async t=>{
  const r=await evening(t),original=fetch,gate=Promise.withResolvers(),writes=[]
  let worker
  const old=globalThis.Worker
  globalThis.Worker=class{constructor(){worker=this}terminate(){}postMessage(){}}
  t.after(()=>{if(old)globalThis.Worker=old;else delete globalThis.Worker})
  globalThis.fetch=async(path,o)=>{
    if(path==='/api/save'){writes.push(JSON.parse(o.body));await gate.promise}
    return original(path,o)
  }
  const edit=r.input('modelEdit',{op:'build',name:'next',source:'show(box(2,2,2))'})
  await flush()
  const closing=r.input('quit')
  await flush()
  if(late){gate.resolve();await closing}
  worker.onmessage({data:{model:{text:'ok'}}})
  await edit
  gate.resolve()
  await closing
  const closed=()=>r.packets.includes('A{"closed":true}')
  if(late){
    assert.ok(!closed())
    assert.match(hostsOf(r).findLast(p=>p.host?.saved).host.saveError,/model/i)
    await r.input('quit')
  }
  assert.ok(closed())
  assert.equal(writes.at(-1).state.modelDrafts.You.edit.name,'next')
  assert.equal(r.revision,writes.length)
})

test('a Stop and model loss during a refused quit still hold',async t=>{
  const r=await evening(t),gate=Promise.withResolvers(),original=fetch
  await r.input('model',local)
  await r.input('chat','Nia',door)
  await r.input('thought',hearings(r)[0][0],{...plan,steps:[{do:'walk',forward:10}]})
  await r.tick(8)
  globalThis.fetch=(path,o)=>path==='/api/save'?gate.promise:original(path,o)
  const closing=r.input('quit')
  await flush()
  await r.input('stop','Nia')
  await r.input('model',{...manual,generation:2})
  gate.resolve({ok:false,json:async()=>({error:'disk full'})})
  await closing
  await r.tick(10)
  assert.equal(r.s.people.Nia.action,null)
  await r.input('chat','Nia','What happened?')
  assert.equal(hearings(r).length,1)
})

test('a panel order taking over a live hearing gets the next planning turn',async t=>{
  const r=await expiredOrder(t,'Room')
  await r.input('task','Nia','add',null,'Garden')
  await r.input('thought',r.busy,{answer:'Done.'})
  await r.tick(6)
  const [id,kind,c]=r.questions().at(-1)
  assert.deepEqual([kind,c.task,c.queue],['act','Garden',[]])
  await r.input('thought',id,{steps:plan.steps,then:'finished'})
  await r.tick(5)
  assert.equal(hearings(r).length,2)
  await r.input('thought',hearings(r).at(-1)[0],plan)
  assert.deepEqual(niaRows(r.s),[['Garden','active'],[door,'waiting']])
})

test('a newer waiting order stays ahead of an older answer across a restart',async t=>{
  const r=await evening(t)
  await r.input('model',local)
  await r.input('task','Nia','add',null,'First')
  await r.input('pause',true)
  await r.input('chat','Nia',door)
  await r.input('task','Nia','add',null,'Garden')
  const s=await r.restart()
  await r.input('model',local)
  await r.input('pause',false)
  await r.tick(2)
  await r.input('thought',hearings(r).at(-1)[0],plan)
  assert.deepEqual(niaRows(s),[['First','active'],['Garden','waiting'],[door,'waiting']])
})

test('a private pending order is not discarded by manual movement during model loss',async t=>{
  const r=await evening(t)
  await r.input('model',local)
  await r.input('chat','Nia',door)
  await r.input('model',{...manual,generation:2,manualOrders:true})
  await r.input('chat','Nia','Turn right.')
  assert.ok(r.s.people.Nia.queue.some(op=>op.op==='turn'))
  await r.input('model',{...local,generation:3})
  await r.tick(100)
  assert.equal(hearings(r).length,2)
  assert.equal(hearings(r)[1][2].text,door)
})

test('a later Stop retires pending orders even if a saved retry is on disk',async t=>{
  const r=await evening(t),original=fetch
  let disk
  globalThis.fetch=(path,o)=>{
    if(path==='/api/save')disk=JSON.parse(o.body).state
    return original(path,o)
  }
  await r.input('model',local)
  await r.input('chat','Nia',door)
  await r.input('model',{...manual,generation:2})
  assert.deepEqual(disk.minds.Nia.orders.map(q=>q.text),[door])
  await r.input('stop','Nia')
  await r.input('detach')
  assert.deepEqual(disk.minds.Nia.pending,[]);assert.deepEqual(disk.minds.Nia.orders,[])
})

for(const stop of [true,false])test('second window cannot replay a turn after '+(stop?'Stop':'completion'),async t=>{
  const r=await evening(t),{input,s,tick}=r
  await input('model',local)
  await input('task','Nia','add',null,'Look around.')
  await input('task','Nia','add',null,'Turn four degrees.')
  const row=s.minds.Nia.tasks[1]
  assert.equal(row.status,'waiting')
  await input('task','Nia','now',row.id)
  const yaw=()=>s.people.Nia.yaw,initial=yaw()
  await tick(3)
  const [id,k,c]=r.questions().at(-1)
  assert.deepEqual([k,c.task],['act',row.text])
  if(stop)await input('stop','Nia')
  await input('thought',id,{steps:[{do:'turn',degrees:4}],then:'finished'})
  for(let i=0;i<150&&row.status==='active';i++)await tick()
  const angle=yaw(),status=stop?'stopped':'done'
  assert.equal(row.status,status)
  assert.ok(Math.abs(Math.abs(angle-initial)-(stop?0:4*Math.PI/180))<.001)
  await input('task','Nia','now',row.id)
  await tick(4)
  assert.equal(row.status,status)
  assert.equal(yaw(),angle)
  assert.equal(r.questions().filter(([,k,c])=>k==='act'&&c.task===row.text).length,1)
})

test('terminal legacy rows shed obsolete markers and are never heard again',async t=>{
  const r=await evening(t)
  const world=await r.restart(s=>{
    s.minds.Nia.tasks.push({from:'You',id:'j8',must:true,text:door,secret:true,status:'stopped',
      manual:true,expired:true,result:'Stopped'})
  })
  await r.input('model',local)
  await r.tick(3)
  const [row]=world.minds.Nia.tasks
  assert.deepEqual([row.status,row.result],['stopped','Stopped'])
  assert.ok(!('manual' in row)&&!('expired' in row))
  assert.equal(hearings(r).length,0)
})

test('a delayed Stop cancels only work older than the Stop',async t=>{
  const r=await evening(t),{s,input,tick}=r
  await input('model',local)
  await input('chat','Nia','Watch the door.')
  await input('thought',hearings(r).at(-1)[0],plan)
  await input('pause',true)
  await input('chat','Nia','Please quit watching.')
  await input('pause',false)
  await input('chat','Nia','Watch the garden.')
  await input('thought',hearings(r).at(-1)[0],plan)
  await tick(5)
  const [id,,c]=hearings(r).at(-1)
  assert.equal(c.text,'Watch the garden.')
  assert.equal(hearings(r).length,2)
  await input('thought',id,{kind:'stop'})
  assert.deepEqual(niaRows(s),[['Watch the garden.','active'],['Watch the door.','stopped']])
})

test('an unnumbered model reconnect also retires the old hearing',async t=>{
  const status={ready:true,sees:false,room:8192}
  const r=await evening(t,status)
  await r.input('chat','Nia',door,'Nia')
  const [old]=hearings(r)[0]
  await r.input('model',{...status,ready:false})
  await r.input('model',status)
  await r.input('thought',old,plan)
  await r.tick(4)
  // The route was retired. The order was never stopped and has no task until a decision.
  assert.deepEqual(niaRows(r.s),[])
  assert.deepEqual(r.s.minds.Nia.orders.map(q=>[q.text,q.state,q.must,q.secret]),[[door,'asked',true,true]])
  assert.equal(hearings(r).length,2)
  const [fresh,,q]=hearings(r)[1]
  assert.notEqual(fresh,old)
  assert.ok(q.must&&q.private&&q.text===door)
  await r.input('thought',fresh,plan)
  assert.deepEqual(r.s.minds.Nia.orders,[])
  assert.deepEqual(niaRows(r.s),[[door,'active']])
})

const walk={...plan,steps:[{do:'walk',forward:5}]}
const turn=degrees=>({...plan,steps:[{do:'turn',degrees}]})
const answerNia=(r,response)=>r.input('thought',hearings(r).at(-1)[0],response)
async function connected(t,realRecorder=false){
  const r=await evening(t,manual,realRecorder)
  await r.input('model',local)
  return r
}

test('a released deferred Stop is newer than the walking row on disk',async t=>{
  const r=await connected(t)
  await r.input('chat','Nia',door)
  await answerNia(r,walk)
  await r.tick(60)
  // Reconstruct an actual release pending record. New clients stop immediately.
  const s=await r.restart(data=>{
    const m=data.minds.Nia
    m.pending.push({kind:'hear',id:++data.serial,source:'host',channel:'Nia',at:data.time,due:data.time+1,must:true,data:{text:'Please quit walking.'}})
    // Release has j-prefixed task ids, rounded row.at, and no given fields.
    delete m.tasks[0].given
    delete m.pending[0].given
  })
  await r.input('model',local)
  await r.tick(80)
  assert.equal(hearings(r).length,0)
  const p=s.people.Nia,{x,z}=p
  await r.tick(42)
  assert.deepEqual(niaRows(s),[[door,'stopped']])
  assert.equal(Math.hypot(p.x-x,p.z-z),0)
})

test('a renewed 30 degree turn runs once across Save and close',async t=>{
  const text='Turn 30 degrees.',r=await expiredOrder(t,'Nia',text)
  await r.input('thought',r.busy,{answer:'Done.'})
  assert.equal(hearings(r).at(-1)[2].text,text)
  const yaw=r.s.people.Nia.yaw
  await answerNia(r,turn(30))
  await r.tick(5)
  assert.equal(r.s.people.Nia.action.op,'turn')
  const s=await r.restart()
  await r.input('model',local)
  await r.tick(200)
  assert.equal(Math.round((s.people.Nia.yaw-yaw)*180/Math.PI),30)
  assert.deepEqual(niaRows(s),[[text,'done']])
  assert.deepEqual(s.minds.Nia.orders,[])
})

test('a waiting walk checks the original heading after reopening',async t=>{
  const r=await connected(t)
  await r.input('pause',true)
  await r.input('chat','Nia',door)
  await r.input('pause',false)
  await r.input('chat','Nia','Turn around')
  await answerNia(r,turn(70))
  await r.tick()
  await answerNia(r,walk)
  assert.equal(r.s.minds.Nia.tasks[1].status,'waiting')
  const s=await r.restart(),p=s.people.Nia,{x,z}=p
  await r.input('model',local)
  await r.tick(210)
  assert.equal(Math.hypot(p.x-x,p.z-z),0)
  assert.ok(r.questions().some(([,k,c])=>k==='act'&&c.task===door&&c.feedback))
})

test('Stop and Pause during the real recorder flush reach the final save',async t=>{
  const r=await connected(t,true),gate=Promise.withResolvers(),original=fetch
  await r.input('chat','Nia',door)
  let rows=0
  globalThis.fetch=async(path,o)=>{
    if(path!=='/api/blackbox')return original(path,o)
    rows+=JSON.parse(o.body).rows.length
    await gate.promise
    return {ok:true,json:async()=>({ok:true})}
  }
  const closing=r.restart()
  await flush()
  assert.ok(rows>0)
  await r.input('stop','Nia')
  await r.input('pause',true)
  gate.resolve()
  const s=await closing
  assert.ok(s.paused)
  await r.input('model',local)
  await r.input('pause',false)
  await r.tick(10)
  assert.deepEqual(hearings(r),[])
  assert.deepEqual(s.minds.Nia.pending,[])
})

test('a repeated Do this now cannot renew a paused row, a fresh click can',async t=>{
  const r=await connected(t)
  for(const text of ['First','Second'])await r.input('task','Nia','add',null,text)
  const row=r.s.minds.Nia.tasks[1],age=row.given
  const now=()=>r.input('task','Nia','now',row.id,age)
  await now()
  const renewed=row.given
  assert.ok(renewed>age)
  await r.input('chat','Nia','Garden')
  await answerNia(r,plan)
  await now()
  assert.equal(row.given,renewed)
  assert.equal(row.status,'paused')
  assert.equal(r.s.minds.Nia.tasks[0].text,'Garden')
  await r.input('task','Nia','now',row.id,renewed)
  assert.equal(row.status,'active')
})

test('an older hearing cannot starve Do this now of a planning turn',async t=>{
  const r=await connected(t)
  for(const text of ['First','Garden'])await r.input('task','Nia','add',null,text)
  await r.input('chat','Nia',door)
  await r.tick(136)
  await r.input('thought',hearings(r).at(-1)[0],null,expiry)
  await r.input('task','Nia','now',r.s.minds.Nia.tasks[1].id)
  await r.tick(3)
  for(let i=0;i<16&&r.questions().at(-1)[1]==='hear';i++){
    await answerNia(r,{mode:'attend'})
    await r.tick(30)
  }
  assert.ok(r.questions().some(([,k,c])=>k==='act'&&c.task==='Garden'))
  assert.deepEqual(r.s.minds.Nia.orders.map(q=>[q.text,q.must,q.secret]),[[door,true,true]])
})

test('a renewed promise gets its follow-up even behind four earlier hearings',async t=>{
  const r=await connected(t)
  await r.input('pause',true)
  for(let i=0;i<4;i++)await r.input('chat','Nia','Prior '+i)
  await r.input('pause',false)
  await r.input('chat','Nia','Garden')
  await r.tick(136)
  await r.input('thought',hearings(r).at(-1)[0],null,expiry)
  await answerNia(r,{kind:'talk',reply:'I will go.'})
  for(let i=0;i<5;i++){
    await r.tick(3)
    const c=hearings(r).at(-1)[2]
    if(c.wordsOnly){assert.equal(c.text,'Garden');await answerNia(r,walk)}
    else await answerNia(r,{kind:'talk',reply:'Done',finished:true})
  }
  assert.deepEqual(niaRows(r.s),[['Garden','active']])
  assert.equal(r.s.minds.Nia.pending.length,0)
})

test('second window chat and panel addition survive a refused quit',async t=>{
  const r=await connected(t),gate=Promise.withResolvers(),original=fetch
  globalThis.fetch=(path,o)=>path==='/api/save'?gate.promise:original(path,o)
  const closing=r.input('quit')
  await flush()
  await r.input('chat','Nia','Garden','Nia','order')
  await r.input('task','Nia','add',null,door)
  gate.resolve({ok:false,json:async()=>({error:'disk full'})})
  await closing
  await r.tick(5)
  assert.ok(r.s.chat.some(q=>q.channel==='Nia'&&q.text==='Garden'))
  assert.ok(r.s.minds.Nia.orders.some(q=>q.text==='Garden'&&q.secret))
  assert.ok(r.s.minds.Nia.tasks.some(q=>q.text===door))
  assert.ok(!r.packets.some(p=>p[0]==='A'&&p.includes('Garden')))
})

for(const mode of ['ask','order'])test('chat keeps its own '+mode+' after another studio changes mode',async t=>{
  const r=await connected(t)
  await r.input('setting','manner',mode==='ask'?'order':'ask')
  await r.input('chat','Nia','Walk forward.','Nia',mode)
  assert.equal(!!hearings(r)[0][2].must,mode==='order')
  await answerNia(r,walk)
  await r.tick(8)
  assert.equal(r.s.people.Nia.action?.op==='walk',mode==='order')
})

test('Stop notifies the private windows immediately and fences a transcript already in transit',async t=>{
  const r=await connected(t)
  await r.input('stop','Nia')
  assert.ok(hostsOf(r).at(-1).host.stops.Nia>0)
  await r.input('chat','Nia',door,'Nia','order',0)
  assert.deepEqual(hearings(r),[])
  assert.match(hostsOf(r,'D').at(-1).error,/Stop/)
  assert.equal(hostsOf(r,'H').at(-1).error,'That did not work. See Director.')
  await r.input('chat','Nia',door,'Nia','order')
  assert.equal(hearings(r).length,1)
})

for(const change of ['restart','switch','stop'])test('a private timed instruction after '+change,async t=>{
  const r=await connected(t),marker='Secret marker'
  await r.input('chat','Nia','Say a private word in three seconds.')
  await answerNia(r,{...plan,steps:[{do:'say',text:marker,timing:{in:3}}]})
  await r.tick(55)
  // The step is still to come, so its order is open.
  assert.equal(r.s.minds.Nia.tasks[0].status,'active')
  let s=r.s
  if(change==='restart'){s=await r.restart();await r.input('model',local)}
  if(change==='switch')await r.input('model',{...local,generation:2})
  if(change==='stop'){await r.input('stop','Nia');s=await r.restart();await r.input('model',local)}
  assert.ok(!s.chat.some(c=>c.text===marker))
  await r.tick(220)
  assert.deepEqual(s.chat.filter(c=>c.text===marker).map(c=>c.channel),change==='stop'?[]:['Nia'])
  assert.equal(s.minds.Nia.tasks[0].status,change==='stop'?'stopped':'done')
  assert.equal(s.minds.Nia.tasks[0].result,change==='stop'?'Stopped':'said: “'+marker+'”')
  assert.ok(!r.packets.some(p=>p[0]==='A'&&p.includes(marker)))
  s=await r.restart()
  await r.input('model',local)
  await r.tick(50)
  assert.equal(s.chat.filter(c=>c.text===marker).length,change==='stop'?0:1)
})

test('reset Skill counts preserves pending private work, practice history and the workshop',async t=>{
  const r=await expiredOrder(t),{s}=r
  s.skills.Nia.walk={ok:2,fail:1}
  s.minds.Nia.practice.push({op:'walk',ok:true})
  const rev=s.work.rev
  await r.input('reset','Skills')
  assert.deepEqual(s.skills.Nia,{})
  assert.equal(s.minds.Nia.orders[0].text,door)
  assert.equal(s.minds.Nia.practice.at(-1).op,'walk')
  assert.equal(s.work.rev,rev)
  await r.input('thought',r.busy,{answer:'Done.'})
  await r.tick(3)
  assert.equal(hearings(r).length,2)
  await answerNia(r,walk)
  assert.deepEqual(niaRows(s),[[door,'active']])
})

test('ordinary Save confirms the model edit completed during its write',async t=>{
  const r=await connected(t),gate=Promise.withResolvers(),original=fetch,old=globalThis.Worker
  let worker
  globalThis.Worker=class{constructor(){worker=this}terminate(){}postMessage(){}}
  t.after(()=>{if(old)globalThis.Worker=old;else delete globalThis.Worker})
  const writes=[]
  globalThis.fetch=async(path,o)=>{
    if(path==='/api/save'){writes.push(JSON.parse(o.body).state.modelDrafts.You.edit.name);await gate.promise}
    return original(path,o)
  }
  const edit=r.input('modelEdit',{op:'build',name:'next',source:'show(box(2,2,2))'})
  await flush()
  const saving=r.input('save','proof')
  await flush()
  worker.onmessage({data:{model:{text:'ok'}}})
  await edit
  gate.resolve()
  await saving
  assert.equal(writes.at(-1),'next')
  assert.equal(hostsOf(r).find(p=>p.saveId==='proof')?.note,'Saved.')
})

test('expiry takes a new picture even with a populated motion camera',async t=>{
  const r=await connected(t)
  await r.tick(120)
  await r.input('chat','Nia',door)
  await r.tick(136)
  assert.ok(r.photos.some(p=>p.name==='Nia'&&p.view==='moment'&&Date.now()-p.time<500))
  const before=r.photos.length
  await r.input('thought',hearings(r)[0][0],null,expiry)
  const c=hearings(r)[1][2]
  assert.ok(r.photos.slice(before).some(p=>p.name==='Nia'&&p.view!=='moment'))
  assert.equal(c._eyeCapturedAt,Date.now())
  assert.notEqual(c.image,jpeg('sheet'))
})

for(const stop of [false,true])test('an older '+(stop?'Stop':'plan')+' preserves a newer pending hearing',async t=>{
  const r=await connected(t)
  await r.input('chat','Nia','Old work')
  await answerNia(r,plan)
  await r.input('chat','Nia',stop?'Please quit watching.':door)
  await r.input('chat','Nia','Garden')
  if(!stop){
    // FIFO starts Door first. Defer both, then let Door answer while Garden still waits.
    assert.equal(hearings(r).at(-1)[2].text,door)
    await answerNia(r,{mode:'later',seconds:.5})
    await r.tick(3)
  }
  assert.equal(hearings(r).at(-1)[2].text,'Garden')
  await answerNia(r,{mode:'later',seconds:1})
  await r.tick(stop?3:36)
  if(!stop){assert.equal(hearings(r).at(-1)[2].text,door);await answerNia(r,walk)}
  else assert.equal(hearings(r).at(-1)[2].text,'Garden')
  assert.deepEqual(r.s.minds.Nia.pending.map(q=>q.data.text),['Garden'])
  assert.deepEqual(niaRows(r.s),stop?[['Old work','stopped']]:[['Old work','active'],[door,'waiting']])
  await r.tick(85)
  assert.equal(hearings(r).at(-1)[2].text,'Garden')
  await answerNia(r,plan)
  assert.deepEqual(niaRows(r.s)[0],['Garden','active'])
})

for(const expired of [true,false])test('released manual row after '+(expired?'camera expiry':'no executable plan'),async t=>{
  const r=await connected(t)
  await r.input('chat','Nia',door)
  await answerNia(r,walk)
  await r.tick(75)
  await r.input('chat','Nia','Another instruction.')
  await answerNia(r,{kind:'no'})
  const s=await r.restart(data=>{
    const [active,manual]=data.minds.Nia.tasks
    delete active.given
    manual.text=manual.instruction='Please quit walking.'
    delete manual.given
    if(expired)manual.result='No decision: '+expiry
  })
  await r.input('model',local)
  await r.tick(5)
  if(!expired){
    assert.equal(hearings(r).length,0)
    assert.equal(s.minds.Nia.tasks[1].status,'paused')
    return
  }
  assert.equal(hearings(r).length,0)
  await r.tick(42)
  assert.equal(s.people.Nia.action,null)
  assert.deepEqual(niaRows(s),[[door,'stopped']])
})

test('a queued private sentence needs no new movement observation on reload',async t=>{
  const r=await connected(t)
  await r.input('chat','Nia','Turn around')
  await answerNia(r,turn(30))
  await r.input('chat','Nia','Then answer me.')
  await answerNia(r,{...plan,when:'after',steps:[{do:'say',text:'Private answer'}]})
  assert.equal(r.s.minds.Nia.tasks[1].status,'waiting')
  const s=await r.restart()
  await r.input('model',local)
  await r.tick(210)
  assert.equal(s.chat.filter(c=>c.channel==='Nia'&&c.text==='Private answer').length,1)
  assert.ok(!r.packets.some(p=>p.startsWith('A')&&p.includes('Private answer')))
})

test('a panel addition survives a refused close even if the model disconnects first',async t=>{
  const r=await connected(t),gate=Promise.withResolvers(),original=fetch
  globalThis.fetch=(path,o)=>path==='/api/save'?gate.promise:original(path,o)
  const closing=r.input('quit')
  await flush()
  await r.input('model',{...manual,generation:2})
  await r.input('task','Nia','add',null,door)
  gate.resolve({ok:false,json:async()=>({error:'disk full'})})
  await closing
  assert.ok(r.s.minds.Nia.tasks.some(q=>q.text===door))
  assert.equal(r.questions().length,0)
  await r.input('model',{...local,generation:3})
  await r.tick(5)
  assert.ok(r.questions().some(([,kind,c])=>kind==='act'&&c.task===door))
})

test('Stop and remove holds off free choices, including after reopening',async t=>{
  const r=await connected(t)
  r.s.settings.auto=true
  r.s.minds.Nia.initiative=true
  await r.input('chat','Nia',door)
  await answerNia(r,walk)
  await r.tick(10)
  const [row]=r.s.minds.Nia.tasks
  await r.input('task','Nia','drop',row.id,row.given)
  await r.tick(10)
  assert.ok(!r.questions().some(([,kind])=>kind==='choose'))
  const s=await r.restart()
  await r.input('model',local)
  await r.tick(10)
  assert.ok(!r.questions().some(([,kind])=>kind==='choose'))
  assert.deepEqual(niaRows(s),[])
  await r.input('free','Nia')
  await r.tick(40)
  assert.ok(r.questions().some(([,kind])=>kind==='choose'))
})

test('a refused final write keeps the room open, paused and stopped for retry',async t=>{
  const r=await connected(t,true),gate=Promise.withResolvers(),original=fetch
  await r.input('chat','Nia',door)
  let flushing=false,writes=0
  globalThis.fetch=async(path,o)=>{
    if(path==='/api/blackbox'){
      flushing=true
      await gate.promise
      return {ok:true,json:async()=>({ok:true})}
    }
    if(path==='/api/save'&&++writes===2)return {ok:false,json:async()=>({error:'disk full'})}
    return original(path,o)
  }
  const closing=r.input('quit')
  await flush()
  assert.ok(flushing)
  await r.input('stop','Nia')
  await r.input('pause',true)
  gate.resolve()
  await closing
  assert.equal(writes,2)
  assert.ok(!r.packets.includes('A{"closed":true}'))
  assert.ok(hostsOf(r).some(p=>p.host?.saveError?.includes('disk full')))
  const s=await r.restart()
  assert.ok(s.paused)
  assert.deepEqual(s.minds.Nia.pending,[])
})
