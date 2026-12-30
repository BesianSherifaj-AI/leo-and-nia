import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {orderParts,witness,judge} from '../web/orderbook.js'

function rig(brain){
  const s=createWorld();s.settings.auto=false;s.settings.manner='order';let now=0
  const model={provider:'local',isolated:true,slots:2,ready:true,sees:false,generation:1,room:48000}
  const life=createLife(s,{model:()=>model,ready:()=>true,demo:()=>false,monotonic:()=>now,changed(){},engaged:()=>false,eyes:()=>null,brain})
  const step=async dt=>{now+=dt;tick(s,dt);life.step(dt);await new Promise(resolve=>setImmediate(resolve))}
  return {s,life,step,model}
}

test('expired host questions return to the saved order line and retry',async()=>{
  const calls=[]
  const r=rig(async(kind,c)=>{calls.push([kind,c]);if(calls.length===1)throw Error('Eye picture expired before inference.');return {kind:'order',task:'Use the computer desk',steps:[{do:'wait',seconds:1}],finished:true}})
  r.life.hear('Leo','Room','Use the computer desk.')
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls.length,1)
  await r.step(.25)
  assert.equal(calls.length,2)
  assert.equal(calls[1][1].text,'Use the computer desk.')
  assert.equal(r.s.minds.Leo.orders.length,0)
})

test('ten host messages stay in their original order while a prior answer is open',async()=>{
  const pending=[],heard=[]
  const r=rig((kind,c)=>{heard.push([kind,c.text,c.item]);return new Promise(resolve=>pending.push(resolve))})
  for(let i=0;i<10;i++)r.life.hear('Leo','Room','Order '+i)
  assert.deepEqual(heard,[['hear','Order 0','w1']])
  for(let i=0;i<10;i++){
    pending.shift()({kind:'cannot',reason:'Cannot carry that out.'})
    await new Promise(resolve=>setImmediate(resolve));await r.step(.1)
    assert.equal(heard.filter(q=>q[0]==='hear')[i]?.[1],'Order '+i,JSON.stringify({heard,orders:r.s.minds.Leo.orders.map(q=>[q.id,q.text,q.state]),pending:pending.length}))
  }
  assert.deepEqual(heard.filter(q=>q[0]==='hear').map(q=>q[1]),['Order 0','Order 1','Order 2','Order 3','Order 4','Order 5','Order 6','Order 7','Order 8','Order 9'])
})

test('order checking distinguishes the requested surface and real sleep',()=>{
  const s=createWorld(),row={text:'Draw something on the tablet.',parts:[],saw:{from:0,near:Infinity,places:{},sat:[],slept:false,did:[{op:'draw',place:'board',ok:true}]}}
  assert.equal(orderParts(s,'Nia',row.text).parts[0].kind,'draw')
  assert.equal(judge(s,'Nia',row).miss,true)
  row.saw.did=[{op:'draw',place:'tablet',ok:true}]
  assert.equal(judge(s,'Nia',row).sure,true)
  assert.equal(orderParts(s,'Nia','Sit down and go to sleep for a minute.').parts.length,2)
  assert.equal(orderParts(s,'Nia','Come here, but do not follow Leo.').rest,true)
})

test('model loss and a JSON save both recover an order that was already asked',async()=>{
  const calls=[],pending=[]
  const r=rig((kind,c)=>{if(kind==='hear'){calls.push(c.text);return new Promise(resolve=>pending.push(resolve))}return {mode:'pass'}})
  r.life.hear('Leo','Room','Use the computer desk.')
  await new Promise(resolve=>setImmediate(resolve))
  r.model.ready=false;r.life.modelLost();await r.step(60)
  r.model.ready=true
  await r.step(.1)
  assert.deepEqual(calls,['Use the computer desk.','Use the computer desk.'])
  pending.at(-1)({kind:'cannot',reason:'Cannot carry that out.'})
  await new Promise(resolve=>setImmediate(resolve))

  const old=rig((kind,c)=>new Promise(()=>{}))
  old.life.hear('Nia','Room','Draw a circle on the tablet.')
  await new Promise(resolve=>setImmediate(resolve))
  const saved=upgrade(JSON.parse(JSON.stringify(old.s))),reloaded=[]
  const next=createLife(saved,{model:()=>old.model,ready:()=>true,demo:()=>false,changed(){},engaged:()=>false,eyes:()=>null,
    brain:async(kind,c)=>{if(kind==='hear')reloaded.push(c.text);return {kind:'cannot',reason:'Cannot carry that out.'}}})
  tick(saved,.1);next.step(.1);await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(reloaded,['Draw a circle on the tablet.'])
})

test('host wording, names, places and named drawing surfaces are parsed from the instruction',()=>{
  const s=createWorld();s.minds.Leo={};s.minds.Nia={}
  assert.deepEqual(orderParts(s,'Leo','Leo, come here please.').parts,[{kind:'come'}])
  assert.deepEqual(orderParts(s,'Leo','Hey Nia, sit down.').parts,[{kind:'sit'}])
  assert.deepEqual(orderParts(s,'Leo','Can you come here to me').parts,[{kind:'come'}])
  assert.deepEqual(orderParts(s,'Leo','Draw something simple on the tablet at the computer desk.').parts,[{kind:'draw',on:'tablet'}])
  assert.deepEqual(orderParts(s,'Leo','Draw on the garden board.').parts,[{kind:'draw',on:'garden board'}])
  assert.equal(orderParts(s,'Leo','Go to (1, 2).').parts.length,0)
  assert.equal(orderParts(s,'Leo','Draw on the wall.').rest,true)
  const row={text:'follow Nia',instruction:'Come here to me.',parts:[],saw:{near:7,sat:[],slept:false,did:[{op:'follow',to:'Nia',ok:true}]}}
  const judged=judge(s,'Leo',row)
  assert.equal(judged.miss,true)
  assert.match(judged.why,/Leo followed Nia instead/)
  assert.match(judged.fact,/you followed Nia/)
  assert.match(judged.fact,/7.0 m/)
})

test('witness counts only fresh practice, stores finite distances and keeps a set of seats',()=>{
  const s=createWorld(),p=s.people.Leo,host=s.people.You
  p.x=host.x+8;p.z=host.z;p.seated='bench';p.ground=false;p.asleep=false
  s.minds.Leo.results=0;s.minds.Leo.practice=[]
  const row={instruction:'Come here to me.',parts:[{kind:'come'}]}
  witness(s,'Leo',row)
  s.minds.Leo.results=1;s.minds.Leo.practice=[{op:'draw',target:'tablet',ok:true,result:'drew'}]
  witness(s,'Leo',row);witness(s,'Leo',row)
  assert.equal(row.saw.did.length,1)
  assert.equal(row.saw.near,8)
  assert.equal(JSON.stringify(row).includes('null'),false)
  p.seated='bench';witness(s,'Leo',row)
  assert.deepEqual(row.saw.sat,['bench'])
  s.minds.Leo.results=0;witness(s,'Leo',row)
  assert.equal(row.saw.seen,0)
})

test('judge uses witnessed sitting and sleep, and reports uncheckable orders without a miss',()=>{
  const s=createWorld(),p=s.people.Nia
  const row={instruction:'Sit on the bench.',text:'follow Leo',parts:[],saw:{sat:['bench'],slept:false,did:[]}}
  assert.equal(judge(s,'Nia',row).sure,true)
  row.instruction='Fall asleep.'
  assert.equal(judge(s,'Nia',row).why,'Nia did not fall asleep.')
  row.instruction='Stand up.';p.seated='';p.ground=true;p.asleep=false
  assert.equal(judge(s,'Nia',row).miss,true)
  row.instruction='Draw on the wall.'
  const wall=judge(s,'Nia',row)
  assert.equal(wall.sure,false);assert.equal(wall.miss,false)
})

test('a waiting must entry due within one second keeps the order given',async()=>{
  const heard=[],r=rig((kind,c)=>{heard.push(c.text);return new Promise(()=>{})})
  r.life.hear('Leo','Room','First order')
  await new Promise(resolve=>setImmediate(resolve))
  r.s.minds.Leo.orders[0].state='waiting';r.s.minds.Leo.orders[0].due=.5
  r.life.hear('Leo','Room','Second order')
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(heard,['First order'])
})

test('a long wait lets a newer due order be asked',async()=>{
  const heard=[],r=rig((kind,c)=>{heard.push(c.text);return new Promise(()=>{})})
  r.life.hear('Leo','Room','First order');await new Promise(resolve=>setImmediate(resolve))
  r.s.minds.Leo.orders[0].state='waiting';r.s.minds.Leo.orders[0].due=5;r.life.modelLost()
  r.life.hear('Leo','Room','Second order');await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(heard,['First order','Second order'])
})

test('a new Ask replaces the earlier Ask in the same channel and is not listed as an order',()=>{
  const r=rig(()=>new Promise(()=>{}));r.s.settings.manner='ask'
  r.life.hear('Leo','Room','First ask')
  r.life.hear('Leo','Room','Second ask')
  assert.deepEqual(r.s.minds.Leo.orders.map(q=>q.text),['Second ask'])
  assert.deepEqual(r.life.orderList('Leo'),[])
})

test('mind stop retains its order while the stopped follow up is decided',async()=>{
  const calls=[],pending=[],r=rig((kind,c)=>{calls.push(c);return new Promise(resolve=>pending.push(resolve))})
  r.life.hear('Leo','Room','Come here to me.')
  await new Promise(resolve=>setImmediate(resolve))
  pending.shift()({kind:'stop'});await new Promise(resolve=>setImmediate(resolve))
  assert.equal(r.s.minds.Leo.orders.length,1)
  assert.equal(r.s.minds.Leo.orders[0].stopped,true)
  assert.equal(r.s.minds.Leo.pending.at(-1).item,r.s.minds.Leo.orders[0].id)
  await r.step(.1)
  assert.equal(calls.at(-1).stopped,true)
})

test('finished talk about a recognized order gets one follow up, and silence closes it as words only',async()=>{
  const pending=[],r=rig((kind,c)=>kind==='hear'?new Promise(resolve=>pending.push({resolve,c})):({mode:'pass'}))
  r.life.hear('Leo','Room','Come here to me.')
  await new Promise(resolve=>setImmediate(resolve))
  pending.shift().resolve({kind:'talk',reply:'I will come.',finished:true})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(r.s.minds.Leo.pending.length,1)
  assert.equal(r.s.minds.Leo.pending[0].data.wordsOnly,'I will come.')
  await r.step(.1)
  assert.equal(pending.length,1)
  pending.shift().resolve({kind:'talk'})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(r.s.minds.Leo.orders.length,0)
  assert.ok(r.s.minds.Leo.tasks.some(q=>q.status==='failed'&&q.result==='Leo only answered with words.'))
})
