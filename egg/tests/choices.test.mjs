// Loaded-world boundaries. These exercise the worker's actual policies with
// measured state and chosen instructions, without a renderer or a model.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {begin,finishDoing,next,targetsByActivity} from '../web/agenda.js'
import {compile,scene,siteFor,clearing} from '../web/agent.js'
import {attention} from '../web/attention.js'
import {stations} from '../web/places.js'
import {createLife} from '../web/life.js'
import {workContext,workApply} from '../web/workbench.js'

const who='Leo'
const start=(s,kind,data={})=>begin(s,who,{kind,mine:true,data})
function desk(){
  const s=createWorld()
  Object.assign(s.people.Leo,stations.computer[0])
  s.settings={auto:false}
  return s
}
function fake(){
  return {
    context(s,n,vision){return {rev:s.work.rev,choices:['new','look'],summary:n+' has a blank workbench',...(vision?{image:'data:image/jpeg;base64,AA=='}:{})}},
    apply(s,n,command){
      s.work.requests.push({n,command})
      ++s.work.rev
      s.screen={by:n,work:{revision:s.work.rev},text:'One plate'}
      return {text:'Plate saved',ok:true,rev:s.work.rev,faults:[]}
    }
  }
}
test('the computer sees the workbench and applies an explicit operation once in the worker',async()=>{
  const s=desk(),contexts=[]
  s.work={rev:4,requests:[]}
  await workContext(s,who,true,fake())
  const life=createLife(s,{ready:()=>true,model:()=>({sees:true,room:48000}),engaged:()=>false,changed(){},
    brain:async(kind,c)=>{
      assert.equal(kind,'code')
      contexts.push(c)
      return contexts.length===1?{do:'workshop',workshop:{rev:4,ops:[{op:'new'}],who:'Nia'},say:''}:{do:'leave',say:''}
    }})
  life.direct(who,{kind:'computer',host:true})
  for(let i=0;i<400;i++){tick(s,.05);life.step();await null}
  assert.equal(contexts.length,2)
  assert.equal(contexts[0].workshop.rev,4)
  assert.equal(contexts[0].image,'data:image/jpeg;base64,AA==')
  assert.equal(contexts[0].workshop.image,undefined)
  assert.equal(contexts[1].workshop.rev,5)
  assert.match(contexts[1].done.join(' '),/Plate saved/)
  assert.deepEqual(s.work.requests,[{n:who,command:{rev:4,ops:[{op:'new'}]}}])
  assert.equal(s.screen.work.revision,5)
  assert.equal(s.minds.Leo.doing,null)
})
test('unavailable workshop, no-op and stale decisions cause no editing or typing',async()=>{
  const s=desk()
  assert.equal((await workContext(s,who)).workshop.rev,0)
  delete s.work // Simulate the pre-workshop world for the absent-adapter case.
  assert.deepEqual(await workContext(s,who),{})
  assert.equal(workApply(s,who,{rev:1,ops:[{op:'save'}]}).ok,false)
  s.work={rev:3,requests:[]}
  const view=await workContext(s,who,false,fake())
  assert.equal(view.image,undefined)
  assert.equal(workApply(s,who,{rev:2,ops:[{op:'save'}]}).ok,false)
  for(const ops of [[],[{op:'leave'}],[{op:'refuse'}],[{op:'nothing'}]]){
    start(s,'computer',{next:{do:'workshop',workshop:{rev:3,ops}}})
    assert.equal(next(s,who).act,undefined)
    finishDoing(s,who)
  }
  assert.deepEqual(s.work.requests,[])
  let calls=0
  await workContext(s,who,false,{...fake(),apply(){calls++;throw Error('No confirmation')}})
  s.screen={by:who,work:{revision:3}}
  const a=start(s,'computer',{typed:true,next:{do:'workshop',workshop:{rev:3,ops:[{op:'save'}]}}})
  next(s,who)
  assert.deepEqual(next(s,who).act,[{op:'sit',target:'computer'}],'the body takes the chair before the next thought')
  s.people[who].seated='computer'
  assert.equal(next(s,who).need,'code')
  assert.match(a.log.at(-1),/No confirmation/)
  assert.equal(calls,1);assert.equal(s.screen.work.revision,3)
})
test('leaving, saving and opening a missing file never run the program or substitute a file',()=>{
  const s=desk(),program='print(1/0)'
  const a=start(s,'computer',{program,next:{do:'save it',name:'mine'},typed:true})
  next(s,who)
  assert.equal(s.files.mine.text,program)
  assert.doesNotMatch(s.screen.text,/ERROR/)
  a.program='print(2)';a.next={do:'open a file',name:'missing'};a.typed=true
  next(s,who)
  assert.match(s.screen.text,/No file/);assert.equal(a.program,'print(2)')
  a.next={do:'leave',program}
  assert.deepEqual(next(s,who),{done:true});assert.equal(a.program,'print(2)')
})
test('choice of person, object, posture and time survives the handoff to the engine',()=>{
  const s=createWorld(),p=s.people.Leo
  assert.equal(start(s,'talk',{with:'Nia'}),null)
  assert.ok(!s.minds.Nia.doing)
  start(s,'talk',{with:'Nia',authorizedPeer:true})
  assert.equal(s.minds.Nia.doing.with,who)
  finishDoing(s,who)
  const a=start(s,'rest',{seconds:1800,posture:'keep'})
  p.seated='bench'
  assert.ok(next(s,who).wait);s.time+=1700
  assert.ok(next(s,who).wait);s.time+=100
  assert.ok(next(s,who).done);assert.equal(p.seated,'bench')
  finishDoing(s,who)
  const walk=start(s,'outside')
  assert.equal(next(s,who).need,'step')
  walk.pick='pond'
  assert.equal(next(s,who).act.at(-1).to,'pond')
  assert.equal(a.seconds,1800)
})
test('watching preserves a seat and an explicit stand works from the ground',()=>{
  const s=createWorld(),p=s.people.Leo
  p.seated='bench'
  start(s,'watch',{pick:'Nia',posture:'keep'})
  assert.equal(next(s,who).act[0].op,'look')
  finishDoing(s,who)
  p.seated=null;p.ground=true
  start(s,'rest',{posture:'stand'})
  assert.equal(next(s,who).act[0].op,'getup')
})
test('a gallery choice survives identical titles and fails if the selected picture goes away',()=>{
  const s=createWorld()
  s.gallery=[1,2].map(id=>({id,title:'Sun',slot:id,by:'Nia'}))
  const [one,two]=targetsByActivity(s,who).gallery
  assert.notEqual(one,two)
  start(s,'gallery',{pick:two})
  s.gallery.pop()
  assert.match(next(s,who).fail,/no longer available/)
})
test('full hands and unavailable targets never discard or substitute an item',()=>{
  const s=createWorld(),p=s.people.Leo
  p.held='apple';p.heldLeft='pen'
  const missing=compile(s,who,{do:'take',what:'orange'})
  assert.ok(missing.bad);assert.deepEqual(missing.ops,[])
  start(s,'snack',{pick:'orange'})
  assert.match(next(s,who).fail,/occupied/)
  finishDoing(s,who)
  s.items.orange.hidden=500
  start(s,'snack',{pick:'orange'})
  assert.match(next(s,who).fail,/no longer available/)
  assert.deepEqual([p.held,p.heldLeft],['apple','pen'])
})
test('a chosen stop and a session limit never publish an unfinished project',()=>{
  const s=createWorld(),q=siteFor(s,s.people.Leo,[24],true)
  assert.deepEqual(clearing(s,q),[])
  const m={...q,id:1,open:true,turn:18,log:[]}
  s.grid.makes.push(m)
  const a=start(s,'site',{make:m.id,here:true})
  assert.ok(next(s,who).pause);assert.equal(m.open,true);assert.ok(!m.done)
  assert.equal(next(s,who).need,'site')
  a.then='finished'
  assert.match(next(s,who).fail,/empty/);assert.ok(!m.done);assert.equal(m.open,true)
  a.then='give up'
  assert.ok(next(s,who).fail);assert.equal(m.open,true);assert.ok(!m.done)
})
test('an individual exit leaves the shared rug available for a further decision',async()=>{
  const s=desk(),q=s.plot={at:1,by:'Nia',name:'House',done:1,cells:[[1,0,1,'wood']],open:true,turn:1,log:[]}
  const life=createLife(s,{ready:()=>true,model:()=>({sees:false,room:4096}),engaged:()=>false,changed(){},
    brain:async()=>({blocks:[],then:'give up',say:''})})
  start(s,'build',{on:1})
  for(let i=0;i<80;i++){tick(s,.05);life.step();await null}
  assert.equal(s.minds.Leo.doing,null);assert.equal(q.turn,2)
  assert.equal(s.plot,q);assert.equal(q.then,undefined)
  start(s,'build',{on:1})
  assert.equal(next(s,who).need,'blocks')
})
test('an action menu cannot restore unseen facts or another resident’s private work',()=>{
  const s=createWorld()
  s.grid.makes.push({id:6,by:'Nia',x:120,z:120,w:5,d:5,name:'Her hidden site'})
  s.minds.Nia.doing={kind:'task',idea:'private machine',secret:true}
  s.minds.Leo.vision=false
  s.people.Leo.held='apple'
  const c=scene(s,who,attention(s,who),'apple')
  assert.deepEqual(c.heldNames,['apple']);assert.ok(!c.small.includes('apple'))
  assert.equal(c.near,undefined);assert.equal(c.others,undefined)
  assert.match(c.helpByTarget.apple,/right hand/)
  assert.doesNotMatch(JSON.stringify(c),/private machine|Her hidden site/)
})
