import test from 'node:test'
import assert from 'node:assert/strict'
import {createRecorder,watchViewer} from '../web/recorder.js'

test('worker rows contain bounded metadata and no private answer text',async()=>{
  const sent=[],state={time:12,place:{name:'Berlin'},people:{Nia:{x:1,y:0,z:2,yaw:.4,action:{op:'walk'}}},minds:{Nia:{mood:{energy:54,focus:82},results:0}}}
  const recorder=createRecorder(async(path,data)=>{sent.push({path,...data});return {written:data.rows.length}},()=>state)
  recorder.questionStart(7,'Nia','reply',{private:true,text:'SENSITIVE_CHAT'})
  recorder.questionEnd(7,'SENSITIVE_CHAT')
  recorder.questionStart(8,'Nia','choose',{private:false})
  recorder.questionEnd(8,{say:'Berlin api_key=SECRET_VALUE_123'})
  state.caption={id:1,who:'Nia',text:'A public line.'}
  recorder.tick(.015,1,300)
  state.people.Nia.action=null;state.minds.Nia.results=1;state.minds.Nia.result={ok:false,result:'Not enough reach'};state.caption=null
  recorder.tick(.015,1,600)
  await recorder.close()
  const rows=sent.flatMap(item=>item.rows)
  const raw=JSON.stringify(rows)
  assert.equal(raw.includes('SENSITIVE_CHAT'),false)
  assert.equal(raw.includes('Berlin'),false)
  assert.equal(raw.includes('SECRET_VALUE_123'),false)
  assert.ok(rows.some(row=>row.event==='question'&&row.phase==='end'&&row.private&&row.answerChars===14))
  assert.ok(rows.some(row=>row.event==='action'&&row.phase==='start'&&row.op==='walk'))
  assert.ok(rows.some(row=>row.event==='action'&&row.phase==='end'&&row.ok===false))
  assert.ok(rows.some(row=>row.event==='pose'&&row.name==='Nia'))
  assert.ok(rows.some(row=>row.event==='speech'&&row.phase==='start'&&row.hash))
  assert.ok(rows.some(row=>row.event==='speech'&&row.phase==='end'))
})

test('close drains retained rows in bounded batches without dropping starts',async()=>{
  const batches=[],recorder=createRecorder(async(path,data)=>{batches.push(data.rows);return {}},()=>({time:0}))
  for(let i=0;i<300;i++)recorder.host('setting','speed-'+i)
  await recorder.close()
  assert.deepEqual(batches.map(batch=>batch.length),[128,128,44])
  assert.deepEqual(batches.flat().map(row=>row.field),Array.from({length:300},(_,i)=>'speed-'+i))
})

test('public refusal detection stores a redacted answer',async()=>{
  const sent=[],recorder=createRecorder(async(path,data)=>{sent.push(...data.rows);return {}},()=>({time:1}))
  for(const [id,say] of ['No problem!','I can’t wait!'].entries()){
    recorder.questionStart(id,'Leo','choose',{private:false})
    recorder.questionEnd(id,{say})
  }
  recorder.questionStart(2,'Leo','choose',{private:false})
  recorder.questionEnd(2,{kind:'cannot',reply:'I cannot take that action because the surface is blocked.'})
  await recorder.close()
  assert.equal(sent.at(-1).refused,true)
  assert.match(sent.at(-1).answer,/cannot/)
  assert.equal(Object.hasOwn(sent.at(-1),'refused'),true)
  assert.deepEqual(sent.filter(row=>row.phase==='end').map(row=>[row.id,row.refused]),[[0,false],[1,false],[2,true]])
})

test('eight residents at speed ten record cancelled actions and old sparse saves',async()=>{
  const sent=[],people={},minds={}
  for(let i=0;i<8;i++){
    const name='Resident'+i
    people[name]={x:i,y:0,z:0,yaw:0,action:{op:'walk'}}
    minds[name]={results:0}
  }
  const state={time:120,settings:{speed:10},people,minds}
  const recorder=createRecorder(async(path,data)=>{sent.push(...data.rows);return {}},()=>state)
  recorder.tick(.15,1,performance.now()+300)
  for(const person of Object.values(people))person.action=null
  recorder.tick(.15,1,performance.now()+600)
  await recorder.close()
  assert.equal(sent.filter(row=>row.event==='action'&&row.phase==='start').length,8)
  assert.equal(sent.filter(row=>row.event==='action'&&row.phase==='end').length,8)
  const persisted=JSON.parse(JSON.stringify(sent))
  assert.ok(persisted.filter(row=>row.event==='action'&&row.phase==='end').every(row=>!Object.hasOwn(row,'ok')))
})

test('viewer monitor reports frame rate and removes its page listeners',async()=>{
  const old={raf:globalThis.requestAnimationFrame,cancel:globalThis.cancelAnimationFrame,add:globalThis.addEventListener,remove:globalThis.removeEventListener}
  const listeners=new Map(),sent=[]
  let nextFrame,cancelled=false
  globalThis.requestAnimationFrame=fn=>{nextFrame=fn;return 9}
  globalThis.cancelAnimationFrame=()=>{cancelled=true}
  globalThis.addEventListener=(kind,fn)=>listeners.set(kind,fn)
  globalThis.removeEventListener=kind=>listeners.delete(kind)
  try{
    const room={api:async(path,data)=>{sent.push({path,...data});return {}}},base=performance.now(),stop=watchViewer(room,'studio')
    for(let i=1;i<=601;i++){const frame=nextFrame;frame(base+i*16.7)}
    listeners.get('error')({error:new TypeError('PRIVATE MESSAGE'),message:'PRIVATE MESSAGE'})
    nextFrame(base+20_036)
    await Promise.resolve()
    const events=sent.flatMap(packet=>packet.rows),view=events.find(row=>row.event==='viewer'),error=events.find(row=>row.event==='error')
    assert.equal(view.page,'studio');assert.ok(view.fps>45);assert.ok(view.longestMs<30)
    assert.equal(error.category,'TypeError');assert.equal(error.characters,15)
    stop()
    assert.equal(cancelled,true);assert.equal(listeners.has('error'),false);assert.equal(listeners.has('unhandledrejection'),false)
  }finally{
    if(old.raf===undefined)delete globalThis.requestAnimationFrame;else globalThis.requestAnimationFrame=old.raf
    if(old.cancel===undefined)delete globalThis.cancelAnimationFrame;else globalThis.cancelAnimationFrame=old.cancel
    if(old.add===undefined)delete globalThis.addEventListener;else globalThis.addEventListener=old.add
    if(old.remove===undefined)delete globalThis.removeEventListener;else globalThis.removeEventListener=old.remove
  }
})

test('question failures retain only known categories, never error text',async()=>{
  const rows=[],r=createRecorder(async(_,batch)=>rows.push(...batch.rows),()=>({time:0}))
  for(const [i,message] of ['Invalid model decision.','Incomplete model decision.','Eye picture expired before inference.','private fixture'].entries()){
    r.questionStart(i,'Leo','asked',{private:true})
    r.questionEnd(i,Error(message))
  }
  await r.close()
  assert.deepEqual(rows.filter(x=>x.phase==='end').map(x=>x.errorType),['InvalidDecision','IncompleteDecision','ExpiredEye','Error'])
  assert.ok(!JSON.stringify(rows).includes('private fixture'))
})
