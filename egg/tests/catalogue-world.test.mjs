// The habitat, arena and workshop catalogue rows against the resident engine.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {animalCommand} from '../web/animals.js'
import {compile,scene} from '../web/agent.js'
import {god} from '../web/god.js'
import {apply,init} from '../web/workshop.js'

const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync(new URL('../knowledge.sql',import.meta.url),'utf8'))
const all=(sql,...args)=>db.prepare(sql).all(...args)
const ids=['animal','arena','control','material']
const rows=id=>all('select step,feedback from procedure where subject=? order by position',id)
const example=id=>JSON.parse(all('select example from topic where id=?',id)[0].example)
const world=()=>{
  const s=createWorld()
  s.settings={...s.settings,auto:false,manner:'order',voice:false}
  return s
}
const idle=p=>!p.action&&!p.queue.length
function perform(s,ops,who='Leo'){
  const prior=s.minds[who].practice.at(-1)
  enqueue(s,who,ops)
  for(let i=0;i<2400&&!idle(s.people[who]);i++)tick(s,.05)
  assert.ok(idle(s.people[who]),JSON.stringify(ops))
  const receipt=s.minds[who].practice.at(-1)
  assert.ok(receipt&&receipt!==prior,JSON.stringify(ops))
  return {ok:receipt.ok,text:receipt.result}
}
function act(s,step,who='Leo'){
  const {ops,bad,result}=compile(s,who,step)
  if(bad)return {ok:false,text:result}
  return perform(s,ops,who)
}
function done(r){
  assert.equal(r.ok,true,r.text)
  return r.text
}
function promised(s,id,run=(step)=>act(s,step)){
  const procedure=rows(id)
  assert.ok(procedure.some(r=>r.step===JSON.stringify(example(id))),id)
  for(const [i,{step,feedback}] of procedure.entries()){
    const text=done(run(JSON.parse(step),i))
    assert.ok(text.includes(feedback),id+' expected '+feedback+' in '+text)
  }
}
const tried=new Set()
function refusal(id,says,result,expected){
  assert.deepEqual(result,{ok:false,text:expected})
  assert.ok(expected.includes(says),expected)
  const matches=all('select machine,remedy from fault where instr(lower(?),lower(says))>0 order by length(says) desc',expected)
  assert.equal(matches[0]?.machine,id,expected)
  const row=all('select remedy from fault where machine=? and says=?',id,says)
  assert.equal(matches[0].remedy,row[0]?.remedy,says)
  tried.add(id+'|'+says)
}

function besideCat(s){
  const cat=s.wildlife.list.find(a=>a.name==='Juniper')
  Object.assign(s.people.Leo,{x:cat.x,y:0,z:cat.z+1})
  Object.assign(s.items.apple,{x:cat.x+.34,y:.04,z:cat.z+1.15})
  return cat
}
const animal=(action,word='')=>({do:'animal',animal:'Juniper',action,word})
test('animal: approach Juniper, pet and feed her, and read the refusal remedies',()=>{
  const s=world(),cat=besideCat(s)
  assert.ok(scene(s,'Leo').animals.includes(cat.name))
  const hunger=cat.hunger
  promised(s,'animal')
  assert.ok(cat.trust.Leo>.5&&cat.hunger<hunger)
  assert.equal(s.people.Leo.held,null)

  const p=world(),target=besideCat(p)
  Object.assign(p.people.Leo,{x:target.x+2,z:target.z})
  done(act(p,example('animal')))
  assert.ok(Math.hypot(p.people.Leo.x-target.x,p.people.Leo.z-target.z)<=1.45)

  const edge=world(),edgeCat=besideCat(edge)
  Object.assign(edge.people.Leo,{x:edgeCat.x,z:edgeCat.z+3})
  Object.assign(edge.items.apple,{x:0,y:1,z:0})
  // A walk ends inside the reach, from every side. The refusal is for a hand that did not walk.
  for(const [dx,dz] of [[0,3],[2,0],[-2,0],[0,-3],[1.5,2],[-2,2],[2,-2]]){
    const w=world(),c=besideCat(w)
    Object.assign(w.people.Leo,{x:c.x+dx,z:c.z+dz});Object.assign(w.items.apple,{x:0,y:1,z:0})
    done(act(w,example('animal')))
  }
  edge.people.Leo.z=edgeCat.z+1.46
  const {ok,text}=animalCommand(edge,'Leo',{action:'pet',animal:edgeCat.id})
  refusal('animal',' m away; pet reaches ',{ok,text},'Juniper is 1.5 m away; pet reaches 1.4 m, missing 0.0 m.')
  besideCat(edge)
  done(act(edge,example('animal')))

  const r=world()
  besideCat(r)
  refusal('animal','That animal is not here.',act(r,{...example('animal'),animal:'unknown'}),'That animal is not here.')
  refusal('animal','Hold suitable food to feed ',act(r,animal('feed')),'Hold suitable food to feed Juniper.')
  done(act(r,{do:'take',what:'apple'}))
  done(act(r,animal('feed')))
  refusal('animal',' is not a dog.',act(r,animal('tell','hello')),'Juniper is not a dog.')
  for(const [action,feedback] of [['call','Juniper heard Leo'],['lead','Juniper is following the lead'],['play','Juniper played'],['praise','You praised Juniper']]){
    assert.ok(done(act(r,animal(action))).startsWith(feedback))
  }
  r.wildlife.enabled=false
  refusal('animal','The animal simulation is off.',act(r,example('animal')),'The animal simulation is off.')
  r.wildlife.enabled=true
  done(act(r,example('animal')))
})

const arena=command=>({do:'arena',command})
function atTable(s){
  for(const [who,dx] of [['Leo',-.8],['Nia',.8]]){
    Object.assign(s.people[who],{x:s.arenaSite.x+dx,y:0,z:s.arenaSite.z})
  }
}
test('arena: the invitee accepts, both players get ready, and both resume after a timeout',()=>{
  const s=world()
  assert.equal(done(act(s,arena('status'))),'Arena open. Invite a player or do nothing.')
  promised(s,'arena',(step,i)=>{
    if(i===2)atTable(s)
    return act(s,step,i%2===0?'Leo':'Nia')
  })
  assert.equal(s.arena.match.phase,'countdown')
  assert.equal(done(act(s,arena('timeout'))),'Leo called time. Both must resume.')
  assert.equal(s.arena.match.phase,'timeout')
  assert.equal(done(act(s,arena('resume'))),'Leo ready to resume.')
  assert.equal(s.arena.match.phase,'timeout')
  assert.equal(done(act(s,arena('resume'),'Nia')),'Both resumed.')
  for(let i=0;i<70;i++)tick(s,.05)
  assert.equal(s.arena.match.phase,'play')
  assert.equal(done(act(s,arena('quit'))),'Leo gave up. Leo 0 · Nia 0. Nia wins.')
  assert.equal(s.arena.match.phase,'ended')
})
test('arena: a site, a present player, a listed game and a valid time are required',()=>{
  const s=world(),site=s.arenaSite
  s.arenaSite=null
  const missing='There is no room for an arena yet. The host can place it in the world editor when space opens.'
  refusal('arena',missing,act(s,example('arena')),missing)
  s.arenaSite=site
  for(const [command,feedback] of [
    ['invite Leo chess','Choose another present player.'],
    ['invite Nia checkers','Choose a listed game.'],
    ['invite Nia chess 1 14','Choose 15–3600 seconds. One round, or up to five in sparring.']
  ])refusal('arena',feedback,act(s,arena(command)),feedback)
  done(act(s,example('arena')))
  done(act(s,arena('accept'),'Nia'))
  const placement='Stand on the mat with empty hands, near the table for boards.'
  refusal('arena',placement,act(s,arena('ready')),placement+' For cars be the driver. For robots register your machine.')
  atTable(s)
  done(act(s,arena('ready')))
})

function lamp(s){
  init(s)
  const {sheet}=JSON.parse(all("select example from topic where id='workshop'")[0].example)
  const result=apply(s,'You',{rev:0,ops:[{op:'sheet',text:sheet}]})
  assert.ok(result.ok&&result.job,result.text)
  done(perform(s,[result.job]))
}
test('control: a built switch powers its wired lamp, and the part, hand and value are checked',()=>{
  const s=world(),step=example('control')
  refusal('control','No available control ',act(s,step),'No available control t1.sw')
  lamp(s)
  promised(s,'control')
  assert.equal(s.work.devices.t1.controls.sw,1)
  assert.equal(s.work.devices.t1.signals.lp.lit,1)
  refusal('control','Use -1 to 1',act(s,{...step,value:2}),'sw got 2. Use -1 to 1')
  assert.equal(s.work.devices.t1.controls.sw,1)
  done(act(s,{...step,value:0}))
  tick(s,.05)
  assert.equal(s.work.devices.t1.signals.lp.lit,0)
  god(s,{}).give('Leo','apple')
  done(act(s,{do:'take',what:'orange'}))
  assert.deepEqual([s.people.Leo.held,s.people.Leo.heldLeft],['apple','orange'])
  Object.assign(s.people.Leo,{x:11,y:0,z:13})
  refusal('control','Stand with a free hand to reach ',act(s,step),'Stand with a free hand to reach t1.sw')
  done(act(s,{do:'drop'}))
  done(act(s,step))
})

const material=recipe=>({do:'material',recipe:JSON.stringify(recipe)})
test('material: list, preview, save, tap and give a recipe, with invalid requests refused',()=>{
  const s=world()
  promised(s,'material')
  assert.equal(s.materialSample.recipe.process,'lacquer 40%')
  assert.deepEqual(s.materials.shoreoak.givenTo,['Nia'])
  assert.equal(s.materials.shoreoak.by,'Leo')
  refusal('material','Use a JSON material recipe.',act(s,{do:'material',recipe:'bad'}),'Use a JSON material recipe.')
  refusal('material','Unknown base material.',act(s,material({action:'sample',base:'unknown'})),
    'Unknown base material. The recipe {"action":"list"} names them all.')
  refusal('material','Choose a recipe you own.',act(s,material({action:'give',name:'oak',to:'Nia'})),'Choose a recipe you own.')
  refusal('material','Choose another resident.',act(s,material({action:'give',name:'shore oak',to:'Leo'})),'Choose another resident.')
  assert.match(done(act(s,example('material'))),/710 kg\/m³ · 100\.0 MPa bending/)
})

test('every world fault was reproduced and the aliases are indexed',()=>{
  assert.deepEqual([...tried].sort(),ids.flatMap(id=>all('select says from fault where machine=?',id).map(r=>id+'|'+r.says)).sort())
  for(const id of ids){
    const found=all('select words from search where id=?',id)
    assert.equal(found.length,1,id)
    const aliases=all('select word from alias where machine=? order by rowid',id).map(r=>r.word)
    assert.equal(found[0].words,aliases.join(' '),id)
  }
})
