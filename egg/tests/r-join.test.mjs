import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,tick} from '../web/engine.js'
import {roomStations} from '../web/places.js'
import {createLife} from '../web/life.js'
import {createLinuxDesktop} from '../web/linuxdesktop.js'
import {createStageRoom} from '../web/stageroom.js'
import {fixture as arena} from './lab/arena.mjs'

function seated(t,api,options={}){
  const s=createWorld()
  Object.assign(s.people.Leo,roomStations(s).computer[0],{away:false})
  snapPose(s,'Leo')
  enqueue(s,'Leo',[{op:'sit',target:'computer'}])
  for(let i=0;i<22;i++)tick(s,.05)
  assert.equal(s.people.Leo.seated,'computer')
  const desktop=createLinuxDesktop(s,{api:(_,data)=>api(data),...options})
  t.after(()=>desktop.close())
  desktop.switchInput('leo','linux')
  return {s,desktop}
}

test('an earlier server can seed the redaction guard but never the model prompt',async t=>{
  const sample='synthetic-only-value'
  const {s,desktop}=seated(t,()=>({ok:true,state:'on',password:sample}))
  s.settings={auto:false}
  const prompts=[]
  const life=createLife(s,{desktop,ready:()=>true,model:()=>({sees:false}),engaged:()=>false,changed(){},
    async brain(kind,context){
      if(kind==='code')prompts.push(JSON.stringify(context))
      return {do:'leave',say:sample}
    }})
  life.direct('Leo',{kind:'computer',host:true})
  for(let i=0;i<150&&!prompts.length;i++){
    tick(s,.05)
    life.step()
    await new Promise(setImmediate)
  }
  assert.equal(prompts.length,1)
  assert.equal(prompts[0].includes(sample),false)
  assert.equal(JSON.stringify(s).includes(sample),false)
})

test('owner requests credential typing without exposing letters or a private image',async t=>{
  const calls=[]
  const {s,desktop}=seated(t,body=>{
    calls.push(body)
    return {ok:true,state:'on',hidden:body.op==='context',hasPassword:true,image:'synthetic picture'}
  })
  assert.equal((await desktop.run('Leo',[{op:'credential'}])).ok,true)
  const q=await desktop.context('Leo',{image:true})
  assert.equal(q.linux.hasPassword,true)
  assert.equal(q.linux.privateScreen,true)
  assert.equal(q.image,undefined)
  assert.equal(s.pcs.leo.gesture,undefined)
  assert.deepEqual(calls,[{pc:'leo',guest:false,op:'credential'},{pc:'leo',guest:false,op:'context'}])
})

test('a terminal returning its final result after standing sends only a status',async t=>{
  const reply=Promise.withResolvers(),news=[],calls=[]
  const {s,desktop}=seated(t,body=>{calls.push(body);return reply.promise},{notify:(...args)=>news.push(args)})
  const task=desktop.run('Leo',[{op:'run',command:'fixture'},{op:'key',keys:'b'}])
  enqueue(s,'Leo',[{op:'stand'}])
  for(let i=0;i<22;i++)tick(s,.05)
  assert.equal(s.people.Leo.seated,null)
  reply.resolve({ok:true,done:true,code:14,text:'private output'})
  assert.equal((await task).ok,false)
  assert.equal(calls.length,1)
  assert.deepEqual(news,[['Leo','leo.lan terminal finished, code 14.']])
})

for(const [condition,speed] of [['sleep',0],['away',1],['stage',10],['arena',1]]){
  test('pending command in '+condition+' at speed '+speed+' never types the next step',async t=>{
    const calls=[],reply=Promise.withResolvers(),done=Promise.withResolvers()
    const {s,desktop}=seated(t,body=>{
      calls.push(body.op)
      return body.op==='run'?reply.promise:{ok:true,done:true,code:3,text:'fixture-only'}
    },{pollMs:1,notify:(...args)=>done.resolve(args)})
    s.settings={auto:false,speed}
    s.paused=speed===0
    const life=createLife(s,{ready:()=>false,engaged:()=>false,changed(){}})
    const stage=createStageRoom(s,life,()=>{},()=>false,()=>{})
    const task=desktop.run('Leo',[{op:'run',command:'fixture'},{op:'key',keys:'b'}])
    if(condition==='sleep')s.people.Leo.asleep=true
    if(condition==='away')s.people.Leo.away=true
    if(condition==='stage'){
      stage.command('bring',{who:'Leo'})
      assert.equal(s.stage.active,true)
    }
    if(condition==='arena'){
      enqueue(s,'Leo',[{op:'stand'}])
      for(let i=0;i<22;i++)tick(s,.05)
      arena(s,{tick,snapPose},'fencing',null)
      assert.equal(s.arena.match.phase,'play')
    }
    const before=s.time
    if(!s.paused)stage.advance(.015)
    assert.ok(Math.abs(s.time-before-.015*speed)<.0001)
    reply.resolve({ok:true,done:false,job:'synthetic job'})
    assert.equal((await task).ok,false)
    assert.deepEqual(await done.promise,['Leo','leo.lan terminal finished, code 3.'])
    assert.deepEqual(calls,['run','job'])
    assert.equal(JSON.stringify(s).includes('fixture-only'),false)
  })
}

test('a blocked desk rejects a stale saved seat before fetching any screen',async t=>{
  const calls=[]
  const {s,desktop}=seated(t,body=>{calls.push(body.op);return {ok:true,state:'on',image:'stale'}})
  s.people.Leo.seatAnchor.pc='nia'
  s.pcs.nia.layout={blocked:true}
  desktop.switchInput('nia','linux')
  assert.deepEqual(await desktop.context('Leo',{image:true}),{})
  assert.equal((await desktop.run('Leo',[{op:'key',keys:'b'}])).ok,false)
  assert.deepEqual(calls,[])
})
