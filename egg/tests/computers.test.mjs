import test from 'node:test'
import assert from 'node:assert/strict'
import {createScreenLease} from '../web/desklease.js'
import {deskScreens} from '../web/deskstations.js'
import {createWorld,enqueue,snapPose,tick,upgrade} from '../web/engine.js'
import {freshGrid} from '../web/grid.js'
import {createLife} from '../web/life.js'
import {createLinuxDesktop} from '../web/linuxdesktop.js'
import {refund,refusal,spend} from '../web/powers.js'
import {dispose,support} from '../web/mechanics.js'
import {roomSolids,roomStations,solids} from '../web/places.js'
import {car,run} from './lab/hub-car.mjs'

test('old saves gain two independent computer inputs without changing their world data',()=>{
  const s=createWorld()
  s.files={Design:{by:'Leo',text:'oak brace'}}
  s.lines=[[0,0,.2,.3,'#345678',.01]]
  s.gallery=[{id:'old-art',title:'Roof plan',lines:[[1,2,3,4,'#abcdef',.01]]}]
  const defaultDesk=solids['nia computer']
  Object.assign(s.items.block,{x:defaultDesk.x,y:.12,z:defaultDesk.z})
  delete s.pcs
  const people=JSON.stringify(s.people),items=JSON.stringify(s.items)
  const files=JSON.stringify(s.files),lines=JSON.stringify(s.lines),gallery=JSON.stringify(s.gallery)

  upgrade(s)

  assert.deepEqual([s.pcs.leo.input,s.pcs.nia.input],['egg','egg'])
  const desk=roomSolids(s)['nia computer']
  assert.ok(desk)
  assert.ok(Math.abs(desk.x-defaultDesk.x)>desk.rx||Math.abs(desk.z-defaultDesk.z)>desk.rz)
  assert.equal(JSON.stringify(s.people),people)
  assert.equal(JSON.stringify(s.items),items)
  assert.equal(JSON.stringify(s.files),files)
  assert.equal(JSON.stringify(s.lines),lines)
  assert.equal(JSON.stringify(s.gallery),gallery)
})

const fakeImage='data:image/jpeg;base64,/9j/2Q=='
const fakePassword='fixture-password-only'
const fakeOutput='fixture-private-terminal-result'

function computerRig(t,respond=()=>{},options={}){
  const s=createWorld(),calls=[]
  const desktop=createLinuxDesktop(s,{
    async api(route,body){
      assert.equal(route,'resident-pc')
      calls.push({...body})
      return respond(body,calls)??{ok:true}
    },
    changed(){},
    ...options
  })
  t.after(()=>desktop.close())
  return {s,calls,desktop}
}

function atDesk(s,name,target){
  Object.assign(s.people[name],roomStations(s)[target][0])
  delete s.people[name].away
  snapPose(s,name)
}

function seat(s,name,target){
  atDesk(s,name,target)
  enqueue(s,name,[{op:'sit',target}])
}

function settle(s){
  for(let i=0;i<22;i++)tick(s,.05)
}

function stand(s,name){
  enqueue(s,name,[{op:'stand'}])
  settle(s)
  assert.equal(s.people[name].seated,null)
}

function deferred(){
  let resolve
  const promise=new Promise(done=>{resolve=done})
  return {promise,resolve}
}

test('the two physical chairs are independent and the host can use a free chair',()=>{
  const s=createWorld()
  for(const [name,target] of [['Leo','computer'],['Nia','nia computer']]){
    enqueue(s,name,[{op:'station',target},{op:'sit',target}])
  }
  for(let i=0;i<400&&[s.people.Leo,s.people.Nia].some(p=>p.seated!=='computer');i++)tick(s,.05)
  assert.equal(s.people.Leo.seated,'computer')
  assert.equal(s.people.Nia.seated,'computer')
  assert.equal(s.people.Leo.seatAnchor.pc,'leo')
  assert.equal(s.people.Nia.seatAnchor.pc,'nia')
  assert.ok(Math.hypot(s.people.Leo.x-s.people.Nia.x,s.people.Leo.z-s.people.Nia.z)>.88)

  seat(s,'You','nia computer')
  settle(s)
  assert.notEqual(s.people.You.seated,'computer')
  assert.match(s.people.You.touch,/occup|free/i)
  stand(s,'Nia')
  atDesk(s,'Nia','fabricator')
  seat(s,'You','nia computer')
  settle(s)
  assert.equal(s.people.You.seated,'computer')
  assert.equal(s.people.You.seatAnchor.pc,'nia')
  assert.equal(s.people.Leo.seatAnchor.pc,'leo')
})

test('a real mechanical vehicle rests on Nia’s saved desk surface',async t=>{
  const s={time:0,things:[],items:{},people:{},grid:freshGrid(),pcs:{nia:{input:'egg',layout:{x:-3.4,z:2.7}}}}
  t.after(()=>dispose(s))
  const {t:vehicle}=await car(s)
  const desk=roomSolids(s)['nia computer']
  Object.assign(vehicle,{x:desk.x,y:1.32,z:desk.z})
  Object.assign(s.items.car,{x:desk.x,y:1.32,z:desk.z})
  run(s,170)
  assert.ok(Math.abs(vehicle.y-desk.top)<.02)
  assert.equal(support(s,'car'),'nia computer')
})

test('resident commands follow the occupied desk and cannot select privileged operations',async t=>{
  const {s,calls,desktop}=computerRig(t,({op,pc})=>op==='context'?{ok:true,state:'on',user:pc,password:fakePassword,freeDisk:430}:undefined)
  assert.equal((await desktop.run('Leo',[{op:'key',keys:'a'}])).ok,false)
  assert.deepEqual(calls,[])
  seat(s,'Leo','nia computer')
  seat(s,'Nia','computer')
  settle(s)
  assert.equal((await desktop.run('Leo',[{op:'switch',input:'linux'}])).ok,true)
  assert.equal((await desktop.run('Nia',[{op:'switch',input:'linux'}])).ok,true)
  assert.equal((await desktop.run('Leo',[{op:'key',keys:'a',pc:'leo'}])).ok,true)
  assert.equal((await desktop.run('Nia',[{op:'key',keys:'b',pc:'nia'}])).ok,true)
  assert.deepEqual(calls.filter(c=>c.op==='key').map(c=>[c.pc,c.keys]),[['nia','a'],['leo','b']])
  const guest=await desktop.context('Leo',{image:false})
  assert.equal(guest.linux.pc,'nia')
  assert.ok(!JSON.stringify(guest).includes(fakePassword))

  const before=calls.length
  for(const step of [{op:'password',text:'fixture-invalid'},{op:'settings',internet:true},{op:'original'},
    {op:'put',path:'/drive/world/nope'},{op:'__proto__'},{op:'constructor'},{op:'click',x:NaN,y:18},
    {op:'click',x:1001,y:-1},{op:'wait',seconds:Infinity}]){
    assert.equal((await desktop.run('Leo',[step])).ok,false,step.op)
  }
  assert.equal((await desktop.run('Leo',Array.from({length:9},()=>({op:'key',keys:'a'})))).ok,false)
  assert.equal(calls.length,before)

  stand(s,'Leo')
  stand(s,'Nia')
  seat(s,'Leo','computer')
  seat(s,'Nia','nia computer')
  settle(s)
  const owner=await desktop.context('Leo',{image:false})
  assert.equal(owner.linux.pc,'leo')
  assert.equal(owner.linux.password,fakePassword)
  assert.ok(!JSON.stringify(s).includes(fakePassword))
})

test('a failed Linux command leaves the current monitor input selected',async t=>{
  let installed=false
  const {s,desktop}=computerRig(t,()=>installed?{ok:true}:{ok:false,why:'Linux is off.'})
  seat(s,'Leo','computer');settle(s)
  assert.equal((await desktop.run('Leo',[{op:'key',keys:'a'}])).ok,false)
  assert.equal(s.pcs.leo.input,'egg')
  installed=true
  assert.equal((await desktop.run('Leo',[{op:'key',keys:'a'}])).ok,true)
  assert.equal(s.pcs.leo.input,'linux')
})

test('screen serials are tracked per desk and a late shot is discarded on standing',{timeout:3000},async t=>{
  const serial={leo:8,nia:8},pending=deferred(),started=deferred()
  let stall=false
  const {s,calls,desktop}=computerRig(t,({op,pc,n})=>{
    if(op==='context')return {ok:true,state:'on',user:pc,password:fakePassword}
    if(op!=='shot')return
    if(stall&&pc==='leo'){
      started.resolve()
      return pending.promise
    }
    return n===serial[pc]?{ok:true,n,changed:false}:{ok:true,n:serial[pc],image:fakeImage,changed:true}
  })
  seat(s,'Leo','computer')
  seat(s,'Nia','nia computer')
  settle(s)
  desktop.switchInput('leo','linux')
  desktop.switchInput('nia','linux')
  assert.equal((await desktop.context('Leo',{image:false})).image,undefined)
  assert.equal(calls.filter(c=>c.op==='shot').length,0)
  assert.equal((await desktop.context('Leo',{image:true})).image,fakeImage)
  assert.equal((await desktop.context('Nia',{image:true})).image,fakeImage)
  const unchanged=await desktop.context('Leo',{image:true})
  assert.equal(unchanged.image,undefined)
  assert.equal(unchanged.linux.unchanged,true)
  const shots=calls.filter(c=>c.op==='shot')
  assert.deepEqual(shots.map(c=>c.pc),['leo','nia','leo'])
  assert.equal(shots[2].n,8)
  assert.ok(shots.every(c=>c.width===1024&&c.quality===82))

  serial.leo++
  assert.equal((await desktop.context('Leo',{image:true})).image,fakeImage)
  stall=true
  const late=desktop.context('Leo',{image:true})
  await started.promise
  stand(s,'Leo')
  pending.resolve({ok:true,n:10,image:fakeImage,changed:true})
  const gone=await late
  assert.equal(gone?.image,undefined)
  assert.ok(!JSON.stringify(gone??{}).includes(fakePassword))
  assert.ok(!JSON.stringify(s).includes(fakeImage))
})

test('guest context drops an in-flight screen when the owner hides it',{timeout:3000},async t=>{
  const started=deferred(),pending=deferred()
  let hidden=false
  const {s,calls,desktop}=computerRig(t,({op,pc,guest})=>{
    assert.equal(pc,'nia')
    assert.equal(guest,true)
    if(op==='context')return {ok:true,state:'on',password:fakePassword,hidden}
    if(op==='shot'){
      started.resolve()
      return pending.promise
    }
  })
  seat(s,'Leo','nia computer')
  settle(s)
  desktop.switchInput('nia','linux')
  const late=desktop.context('Leo',{image:true})
  await started.promise
  hidden=true
  pending.resolve({ok:true,n:0,changed:false,hidden:true,image:fakeImage})
  for(const prompt of [await late,await desktop.context('Leo',{image:true})]){
    assert.equal(prompt.image,undefined)
    assert.equal(prompt.linux.password,undefined)
    assert.match(prompt.linux.text,/private screen/i)
  }
  assert.deepEqual(calls.map(c=>c.op),['context','shot','context'])
})

test('the room monitor fetches only visible changed frames and closes a discarded decode',{timeout:3000},async t=>{
  const started=deferred(),decoded=deferred(),requested=[],drawn=[],closed=[],statuses=[]
  let serial=1,lateSignal,hidden=false
  const lease=createScreenLease('nia',{
    headers:{},
    async request(path,{signal}){
      requested.push(path)
      if(path.endsWith('.json'))return {ok:true,json:async()=>({state:'on',n:serial,hidden})}
      lateSignal=signal
      return {ok:true,blob:async()=>serial}
    },
    async bitmap(n){
      if(n===2){started.resolve();await decoded.promise}
      return {n,close:()=>closed.push(n)}
    },
    onFrame:image=>drawn.push(image.n),
    onStatus:status=>statuses.push(status)
  })
  t.after(()=>lease.clear())
  lease.update(false,0)
  assert.deepEqual(requested,[])
  lease.update(true,0)
  await new Promise(setImmediate)
  assert.deepEqual(requested,['/pc/nia.json','/pc/nia.jpg?n=1'])
  assert.deepEqual(drawn,[1])
  lease.update(true,349)
  assert.equal(requested.length,2)
  lease.update(true,350)
  await new Promise(setImmediate)
  assert.deepEqual(requested,['/pc/nia.json','/pc/nia.jpg?n=1','/pc/nia.json'])

  serial=2
  lease.update(true,700)
  await started.promise
  lease.update(false,701)
  assert.equal(lateSignal.aborted,true)
  decoded.resolve()
  await new Promise(setImmediate)
  assert.deepEqual(drawn,[1])
  assert.deepEqual(closed,[1,2])

  lease.update(true,702)
  await new Promise(setImmediate)
  assert.deepEqual(drawn,[1,2])
  assert.deepEqual(closed,[1,2,2])

  hidden=true
  lease.update(true,1052)
  await new Promise(setImmediate)
  assert.deepEqual(drawn,[1,2])
  assert.match(statuses.at(-1),/screen hidden/i)
})

test('a background command keeps completing after a resident leaves, without sending their next step',{timeout:3000},async t=>{
  const requested=deferred(),terminal=deferred(),notification=deferred()
  const {s,calls,desktop}=computerRig(t,({op})=>{
    if(op==='run'){
      requested.resolve()
      return terminal.promise
    }
    if(op==='job')return {ok:true,done:true,code:0,text:fakeOutput}
  },{pollMs:1,notify:(name,text)=>notification.resolve({name,text})})
  seat(s,'Leo','computer')
  seat(s,'Nia','nia computer')
  settle(s)
  desktop.switchInput('leo','linux')
  desktop.switchInput('nia','linux')
  const command='printf fixture-only'
  const running=desktop.run('Leo',[{op:'run',command,wait:1},{op:'type',text:'fixture-must-not-type'}])
  await requested.promise
  assert.equal((await desktop.run('Leo',[{op:'key',keys:'a'}])).ok,false)
  assert.equal((await desktop.run('Nia',[{op:'key',keys:'b'}])).ok,true)
  stand(s,'Leo')
  terminal.resolve({ok:true,done:false,job:'fixture-job'})
  await running
  const done=await notification.promise
  assert.equal(done.name,'Leo')
  assert.match(done.text,/code 0/)
  assert.ok(!done.text.includes(fakeOutput))
  assert.ok(calls.some(c=>c.op==='job'&&c.pc==='leo'&&c.job==='fixture-job'))
  assert.ok(!calls.some(c=>c.op==='type'||c.pc==='leo'&&c.op==='key'))
  const saved=JSON.stringify(s)
  assert.ok(!saved.includes(command)&&!saved.includes(fakeOutput)&&!saved.includes('fixture-must-not-type'))
})

test('a late command does not start polling for a replaced resident mind',{timeout:3000},async t=>{
  const requested=deferred(),terminal=deferred(),notifications=[]
  const {s,calls,desktop}=computerRig(t,({op})=>{
    if(op==='run'){
      requested.resolve()
      return terminal.promise
    }
    if(op==='job')return {ok:true,done:true,code:0}
  },{pollMs:1,notify:(name,text)=>notifications.push({name,text})})
  seat(s,'Leo','computer')
  settle(s)
  const running=desktop.run('Leo',[{op:'run',command:'printf fixture-only',wait:1},{op:'key',keys:'a'}])
  await requested.promise
  s.minds.Leo={...s.minds.Leo}
  terminal.resolve({ok:true,done:false,job:'fixture-stale-job'})
  assert.equal((await running).ok,false)
  await new Promise(resolve=>setTimeout(resolve,20))
  assert.deepEqual(calls.map(c=>c.op),['run'])
  assert.deepEqual(notifications,[])
})

test('terminal results and failed input details reach just the next private question',async t=>{
  const secret='fixture-type-text'
  const {s,calls,desktop}=computerRig(t,({op})=>{
    if(op==='context')return {ok:true,state:'on'}
    if(op==='run')return {ok:true,code:17,done:true,text:fakeOutput}
    if(op==='type')return {ok:false,why:'The window is no longer focused.'}
  })
  seat(s,'Leo','computer')
  settle(s)
  const result=await desktop.run('Leo',[{op:'run',command:'printf fixture'},
    {op:'type',text:secret},{op:'key',keys:'a'}])
  assert.equal(result.ok,false)
  assert.deepEqual(calls.map(c=>c.op),['run','type'])
  assert.ok(!JSON.stringify(result).includes(fakeOutput))
  const next=await desktop.context('Leo',{image:false})
  assert.match(next.linux.text,/Terminal exit code 17/)
  assert.ok(next.linux.text.includes(fakeOutput))
  assert.match(next.linux.text,/Step 2 failed\. The window is no longer focused\./)
  assert.equal((await desktop.context('Leo',{image:false})).linux.text,'')
  assert.ok(!JSON.stringify(s).includes(fakeOutput)&&!JSON.stringify(s).includes(secret))
})

test('a computer retry waits and sends the same step again',async t=>{
  let attempts=0
  const pauses=[]
  const {s,calls,desktop}=computerRig(t,({op})=>{
    if(op==='run')return ++attempts===1
      ?{ok:false,why:'Another open Egg uses the two computers. Close it first. The computer connection will retry in 4 s.'}
      :{ok:true,done:true,code:0,text:'fixture retry succeeded'}
  },{pause:async ms=>pauses.push(ms)})
  seat(s,'Leo','computer')
  settle(s)
  const result=await desktop.run('Leo',[{op:'run',command:'echo retry'}])
  assert.equal(result.ok,true)
  assert.deepEqual(pauses,[4000])
  assert.equal(calls.filter(row=>row.op==='run').length,2)
  assert.ok(!desktop.takeRows('Leo').some(row=>row.told.includes('failed')))
})

test('a computer retry reports the reason after two waits',async t=>{
  const pauses=[],why='Another open Egg uses the two computers. Close it first. The computer connection will retry in 9 s.'
  const {s,calls,desktop}=computerRig(t,({op})=>op==='run'?{ok:false,why}:undefined,{pause:async ms=>pauses.push(ms)})
  seat(s,'Leo','computer')
  settle(s)
  const result=await desktop.run('Leo',[{op:'run',command:'echo retry'}])
  assert.equal(result.ok,false)
  assert.deepEqual(pauses,[9000,9000])
  assert.equal(calls.filter(row=>row.op==='run').length,3)
  const context=await desktop.context('Leo')
  assert.match(context.linux.text,/Step 1 failed\. Another open Egg uses the two computers\. Close it first\./)
})

test('a model decision reaches Linux and the next model question sees its private receipt and screen',async t=>{
  const privateInput='fixture-model-input'
  const {s,calls,desktop}=computerRig(t,({op,n})=>{
    if(op==='context')return {ok:true,state:'on',user:'leo',password:fakePassword}
    if(op==='shot')return n===1?{ok:true,n,changed:false}:{ok:true,n:1,image:fakeImage,changed:true}
    if(op==='run')return {ok:true,done:true,code:0,text:fakeOutput}
  })
  seat(s,'Leo','computer')
  settle(s)
  s.settings={auto:false}
  const choices=[{do:'linux',steps:[{op:'run',command:`printf ${privateInput}`}]},
    {do:'pc',steps:[{op:'type',text:fakePassword+'\n',private:true},{op:'key',keys:'Return'}],
      say:'My login is '+fakePassword,think:'I used '+fakePassword},{do:'leave'}]
  const prompts=[]
  const life=createLife(s,{desktop,ready:()=>true,model:()=>({sees:true}),engaged:()=>false,changed(){},
    async brain(kind,context){
      if(kind!=='code')return {say:''}
      prompts.push(context)
      return {say:'',...choices.shift()}
    }})
  life.direct('Leo',{kind:'computer',host:true})
  for(let i=0;i<400&&(prompts.length<3||s.people.Leo.seated);i++){
    tick(s,.05)
    life.step()
    await new Promise(setImmediate)
  }
  assert.equal(prompts.length,3)
  assert.equal(s.people.Leo.seated,null)
  assert.deepEqual(calls.filter(c=>['run','type','key'].includes(c.op)).map(c=>c.op),['run','type','key'])
  assert.equal(calls.find(c=>c.op==='type').text,fakePassword+'\n')
  assert.ok(!JSON.stringify(prompts).includes(fakePassword))
  assert.ok(prompts[1].linux.text.includes(fakeOutput))
  assert.equal(prompts[0].linux.input,'linux')
  assert.equal(prompts[0].image,fakeImage)
  assert.equal(prompts[1].linux.unchanged,true)
  assert.equal(prompts[2].linux.unchanged,true)
  assert.equal(prompts[2].image,undefined)
  const saved=JSON.stringify(s)
  assert.ok(saved.includes('[private]'))
  for(const privateValue of [privateInput,fakeOutput,fakePassword,fakeImage])assert.ok(!saved.includes(privateValue))
})

test('both residents can use different Egg tools and Linux switching preserves each desktop',async t=>{
  const {s,calls,desktop}=computerRig(t)
  s.pcs.nia.layout={x:-3.4,z:2.7}
  seat(s,'Leo','computer')
  seat(s,'Nia','nia computer')
  settle(s)
  s.settings={auto:false}
  const apps={Leo:'calculator',Nia:'notes'},questions={Leo:[],Nia:[]}
  const life=createLife(s,{desktop,ready:()=>true,model:()=>({sees:false}),engaged:()=>false,changed(){},
    async brain(kind,context){
      if(kind!=='code')return {say:''}
      const asked=questions[context.name]
      asked.push(context)
      return asked.length===1?{do:'open app',name:apps[context.name],program:context.name==='Leo'?'2+2':'Remember the jar',say:''}:
        {do:'leave',say:''}
    }})
  for(const name of Object.keys(apps))life.direct(name,{kind:'computer',host:true,data:{deskScreen:'egg'}})
  for(let i=0;i<400&&Object.values(questions).some(asked=>asked.length<2);i++){
    tick(s,.05)
    life.step()
    await new Promise(setImmediate)
  }

  assert.equal(questions.Leo[1]?.app,'calculator')
  assert.equal(questions.Nia[1]?.app,'notes')
  assert.equal(questions.Leo[0]?.app,'home')
  assert.equal(questions.Nia[0]?.app,'home')
  assert.equal(s.desk?.app,'calculator')
  assert.equal(s.pcs.nia.desk?.app,'notes')
  desktop.switchInput('leo','linux')
  assert.deepEqual([s.pcs.leo.input,s.pcs.nia.input],['linux','egg'])
  desktop.switchInput('leo','egg')
  assert.equal(s.desk.app,'calculator')
  assert.equal(s.pcs.nia.desk.app,'notes')
  assert.deepEqual(calls,[])
})

test('a computer step selects Linux during boarding and the first command sees the booted desktop',async t=>{
  let state='off'
  const {s,calls,desktop}=computerRig(t,({op})=>{
    if(op==='context')return {ok:true,state,installed:true}
    if(op==='start'){state='on';return {ok:true,state}}
    if(op==='run')return {ok:true,done:true,code:0,text:'6.12-fixture'}
  })
  seat(s,'Leo','computer')
  settle(s);s.settings={auto:false}
  const prompts=[]
  const life=createLife(s,{desktop,ready:()=>true,model:()=>({sees:false}),engaged:()=>false,changed(){},
    async brain(kind,context){
      if(kind==='act')return {steps:[],then:'finished'}
      if(kind!=='code')return {}
      prompts.push(context)
      return prompts.length===1?{do:'linux',steps:[{op:'run',command:'uname -r',wait:5}]}:{do:'leave'}
    }})
  life.order('Leo',{text:'Read the kernel version.',steps:[{do:'start',activity:'computer',screen:'linux'}],fin:true})
  for(let i=0;i<500&&prompts.length<2;i++){
    tick(s,.05);life.step()
    await new Promise(setImmediate)
  }
  assert.equal(prompts[0]?.linux.state,'on')
  assert.equal(prompts[0]?.linux.input,'linux')
  assert.match(prompts[1]?.linux.text,/6\.12-fixture/)
  assert.deepEqual(calls.filter(c=>['start','run'].includes(c.op)).map(c=>c.op),['start','run'])
  const copy=upgrade(JSON.parse(JSON.stringify(s)))
  assert.equal(copy.pcs.leo.input,'linux')
  assert.equal(copy.pcs.leo.screenChosen,true)
  assert.equal(copy.pcs.nia.input,'egg')
})

test('a Linux task remembers its steps and closes when they succeeded, never when they failed',async t=>{
  const asked={Leo:[],Nia:[]},codes={Leo:[0],Nia:[1,0]}
  const {s,calls,desktop}=computerRig(t,({op,pc})=>{
    if(op==='context')return {ok:true,state:'on',installed:true}
    if(op==='run'){const code=codes[pc==='leo'?'Leo':'Nia'].shift();return code?{ok:false,why:'Command not found.'}:{ok:true,done:true,code:0,text:'fixture ~ $ echo hi\nhi'}}
  })
  s.pcs.nia.layout={x:-3.4,z:2.7}
  seat(s,'Leo','computer');seat(s,'Nia','nia computer');settle(s);s.settings={auto:false}
  for(const pc of ['leo','nia'])desktop.switchInput(pc,'linux')
  const life=createLife(s,{desktop,ready:()=>true,model:()=>({sees:false}),engaged:()=>false,changed(){},
    async brain(kind,context){
      if(kind!=='code')return {}
      asked[context.name].push(context)
      return {do:'linux',steps:[{op:'run',command:'echo hi'}],then:'finished'}
    }})
  for(const name of ['Leo','Nia'])life.direct(name,{kind:'computer',host:true,data:{idea:'Say hi',deskScreen:'linux'}})
  const tasks={Leo:s.minds.Leo.doing,Nia:s.minds.Nia.doing}
  for(let i=0;i<900&&['Leo','Nia'].some(n=>s.minds[n].doing===tasks[n]);i++){
    tick(s,.05);life.step()
    await new Promise(setImmediate)
  }
  assert.equal(asked.Leo.length,1,'one successful batch is enough')
  assert.equal(asked.Nia.length,2,'a failed batch asks again')
  assert.deepEqual(asked.Nia[0].linuxDone,[])
  assert.deepEqual(asked.Nia[1].linuxDone,['run echo hi → Step 1 failed. Command not found.'])
  assert.notEqual(s.minds.Leo.doing,tasks.Leo);assert.notEqual(s.minds.Nia.doing,tasks.Nia)
  assert.equal(calls.filter(c=>c.op==='run').length,3)
  assert.ok(!JSON.stringify(s).includes('Command not found.'),'the receipt stays outside the save')
})

// The first live hours: Leo ran the command, told his host the result and closed the session.
// The order behind it was never shown that answer. It opened the computer again, and he ran
// the same command twenty-six times.
test('the order behind a Linux session sees what its host was told, and closing runs nothing again',async t=>{
  const {s,calls,desktop}=computerRig(t,({op})=>{
    if(op==='context')return {ok:true,state:'on',installed:true}
    if(op==='run')return {ok:true,done:true,code:0,text:'fixture ~ $ echo hello\nhello'}
  })
  seat(s,'Leo','computer');settle(s);s.settings={auto:false}
  desktop.switchInput('leo','linux')
  const acts=[],codes=[]
  const life=createLife(s,{desktop,ready:()=>true,model:()=>({sees:false}),engaged:()=>false,changed(){},
    async brain(kind,context){
      if(kind==='act'){acts.push(context);return {steps:[],then:'finished'}}
      if(kind!=='code')return {}
      codes.push(context)
      // First the work. Then words alone, which closes nothing. Then closing with no new step.
      return codes.length===1?{do:'linux',steps:[{op:'run',command:'echo hello'}]}:
        codes.length===2?{mode:'attend',say:'It printed hello.'}:{do:'linux',steps:[],then:'finished',say:''}
    }})
  const row=life.order('Leo',{text:'Run echo hello and tell me the result.',steps:[{do:'start',activity:'computer',screen:'linux'}],fin:false})
  for(let i=0;i<1200&&row.status!=='done';i++){
    tick(s,.05);life.step()
    await new Promise(setImmediate)
  }
  assert.equal(row.status,'done','the order closed')
  assert.equal(codes.length,3)
  assert.equal(codes[0].told,undefined);assert.equal(codes[1].told,undefined)
  assert.equal(codes[2].told,'It printed hello.','the desk knows what its host already heard')
  assert.deepEqual(codes[2].linuxDone,['run echo hello → Terminal exit code 0, last line: hello'])
  assert.equal(calls.filter(c=>c.op==='run').length,1,'closing with no new step runs nothing again')
  assert.equal(acts.length,1,'one closing decision for the order')
  const results=acts[0].done
  assert.ok(results.includes('- said: “It printed hello.”'),results.join('\n'))
  assert.match(results.at(-1),/^- at the computer.*: finished/)
  assert.ok(results.indexOf('- said: “It printed hello.”')<results.length-1,'in the order it happened')
  assert.equal(acts[0].noWords,false);assert.equal(acts[0].onlyLooked,false)
  assert.deepEqual(acts[0].linuxDone,['run echo hello → Terminal exit code 0, last line: hello'])
  assert.ok(!JSON.stringify(s).includes('fixture ~'),'the terminal text stays outside the save')
})

test('leaving a Linux session after commands ran is not reported as having run nothing',async t=>{
  for(const ran of [true,false]){
    const {s,desktop}=computerRig(t,({op})=>{
      if(op==='context')return {ok:true,state:'on',installed:true}
      if(op==='run')return {ok:true,done:true,code:0,text:'fixture ~ $ date\nMon'}
    })
    seat(s,'Leo','computer');settle(s);s.settings={auto:false}
    desktop.switchInput('leo','linux')
    const acts=[];let codes=0
    const life=createLife(s,{desktop,ready:()=>true,model:()=>({sees:false}),engaged:()=>false,changed(){},
      async brain(kind,context){
        if(kind==='act'){acts.push(context);return {steps:[],then:acts.length>1||ran?'finished':'stop'}}
        if(kind!=='code')return {}
        return ++codes===1&&ran?{do:'linux',steps:[{op:'run',command:'date'}]}:{do:'leave'}
      }})
    const row=life.order('Leo',{text:'Read the date.',steps:[{do:'start',activity:'computer',screen:'linux'}],fin:false})
    for(let i=0;i<1200&&!acts.length;i++){
      tick(s,.05);life.step()
      await new Promise(setImmediate)
    }
    const last=acts[0]?.done.at(-1)||''
    if(ran)assert.match(last,/^- at the computer.*: finished/,last)
    else assert.match(last,/Left the computer without running a command/,last)
    assert.ok(row)
  }
})

test('a focus shortfall stops the web step and later steps after preserving earlier output',async t=>{
  const {s,calls,desktop}=computerRig(t,({op})=>{
    if(op==='context')return {ok:true,state:'on',installed:true}
    if(op==='run')return {ok:true,done:true,code:0,text:'Observed earlier output'}
  })
  seat(s,'Leo','computer');settle(s)
  const valid=()=>true,reason='focus needs 3.00 points; 2.00 available, 1.00 short.'
  const screens=deskScreens(s,desktop,{meter:()=>reason})
  await screens.run('Leo',{do:'linux',steps:[{op:'run',command:'pwd'},{op:'search',words:'forecast'},{op:'run',command:'date'}]},valid)
  const context=await screens.context('Leo',{valid})
  assert.deepEqual(calls.filter(row=>['search','run'].includes(row.op)).map(row=>row.command),['pwd'])
  assert.ok(context.linux.text.startsWith(reason))
  assert.ok(context.linux.text.includes('Observed earlier output'))
})

test('the real internet takes focus: searching and reading are paid, a failed page is given back, an empty head has to wait',async t=>{
  let ok=true
  const {s,calls,desktop}=computerRig(t,body=>ok?{ok:true,title:'Gears',url:'https://example.org',text:'Teeth.',results:[]}:{ok:false,why:'The page did not open.'},{spend,refund,refusal})
  seat(s,'Leo','computer');settle(s)
  assert.equal(s.people.Leo.seated,'computer')
  s.minds={...s.minds,Leo:{...s.minds?.Leo,mood:{focus:10,energy:50}}}
  const mood=s.minds.Leo.mood,before=mood.energy
  assert.equal((await desktop.run('Leo',[{op:'search',words:'gear'},{op:'read'},{op:'windows'}])).ok,true)
  assert.equal(mood.focus,6)
  ok=false
  assert.equal((await desktop.run('Leo',[{op:'read'}])).ok,false)
  assert.equal(mood.focus,6)
  ok=true;mood.focus=2;calls.length=0
  assert.equal((await desktop.run('Leo',[{op:'search',words:'gear'}])).ok,false)
  assert.equal(mood.focus,2)
  assert.ok(!calls.some(c=>c.op==='search'))
  assert.match(JSON.stringify(await desktop.context('Leo')),/focus needs 3\.00 points/)
  assert.equal(mood.energy,before)
})
