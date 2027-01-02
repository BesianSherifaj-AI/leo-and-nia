// The bench tools by name: the scene, the compiled steps and the catalogue row against the resident engine.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {compile,scene} from '../web/agent.js'
import {attention} from '../web/attention.js'
import {god} from '../web/god.js'

const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync(new URL('../knowledge.sql',import.meta.url),'utf8'))
const all=(sql,...args)=>db.prepare(sql).all(...args)
const names=['wooden block','nail 1','hammer','screw 1','screwdriver']
function bench(){
  const s=createWorld(),host=god(s,{})
  s.settings={...s.settings,auto:false,voice:false};s.people.You.away=true
  host.thing('spawn','bench tool set',{x:3.45,y:.78,z:1.05,support:true})
  Object.assign(s.people.Leo,{x:3.43,z:3.1,yaw:0})
  tick(s,.05)
  s.people.Leo.z=2.7;tick(s,.05)
  return {s,host,id:name=>s.things.find(t=>t.name===name).id}
}
function act(s,step,who='Leo'){
  const {ops,bad,result}=compile(s,who,step),p=s.people[who]
  if(bad)return {ok:false,text:result}
  enqueue(s,who,ops)
  for(let i=0;i<2400&&(p.action||p.queue.length);i++)tick(s,.05)
  assert.ok(!p.action&&!p.queue.length,JSON.stringify(step))
  const r=s.minds[who].practice.at(-1)
  return {ok:r.ok,text:r.result}
}
const looks=s=>[scene(s,'Leo'),scene(s,'Leo',attention(s,'Leo',true))]

test('the scene lists the tools by name, and no raw id',()=>{
  const {s}=bench()
  for(const c of looks(s)){
    for(const name of names.slice(1)){assert.ok(c.small.includes(name),name);assert.ok(c.usable.includes(name),name)}
    assert.ok(c.usable.includes('reverse screwdriver'))
    assert.ok(c.places.includes('wooden block')&&!c.usable.includes('wooden block')&&!c.small.includes('wooden block'))
    for(const list of [c.small,c.usable,c.places]){assert.ok(!list.some(x=>/^(reverse )?t\d/.test(x)),list.join());assert.equal(new Set(list).size,list.length)}
    assert.deepEqual(c.bench,{tools:[{name:'nail 1',kind:'nail'},{name:'screw 1',kind:'screw'},{name:'hammer',kind:'hammer'},{name:'screwdriver',kind:'driver'}],seated:[],blocks:[{name:'wooden block',clamped:true}]})
  }
})
test('a loose block can be picked up, a seated nail is a place and not a thing to take',()=>{
  const {s,host,id}=bench()
  assert.equal(act(s,{do:'use',what:'nail 1',at:'wooden block'}).text,'Seated nail 1')
  for(const c of looks(s)){assert.ok(c.places.includes('nail 1')&&!c.small.includes('nail 1')&&!c.usable.includes('nail 1'));assert.equal(c.bench.seated[0].name,'nail 1')}
  host.thing('unclamp',id('wooden block'))
  for(const c of looks(s)){assert.ok(c.small.includes('wooden block'));assert.equal(c.bench.blocks[0].clamped,false)}
})
test('the procedure of the row works step by step, and the reverse turns the screw back',()=>{
  const {s}=bench()
  const rows=all("select step,feedback from procedure where subject='bench tools' order by position")
  assert.ok(rows.some(r=>r.step===all("select example from topic where id='bench tools'")[0].example))
  for(const {step,feedback} of rows){const r=act(s,JSON.parse(step));assert.ok(r.ok,r.text);assert.ok(r.text.includes(feedback),feedback+' in '+r.text)}
  act(s,{do:'use',what:'screwdriver',at:'screw 1'})
  assert.equal(act(s,{do:'use',what:'reverse screwdriver',at:'screw 1'}).text,'Screw depth 1.00 mm')
})
test('each remedy of the row answers a sentence of the engine',()=>{
  const seen=new Set()
  const refused=(r,says)=>{
    assert.equal(r.ok,false);assert.ok(r.text.includes(says),r.text)
    const found=all('select machine,says from fault where instr(lower(?),lower(says))>0 order by length(says) desc',r.text)
    assert.equal(found[0].machine,'bench tools');seen.add(found[0].says)
  }
  let {s,host,id}=bench()
  host.thing('unclamp',id('wooden block'));refused(act(s,{do:'use',what:'nail 1',at:'wooden block'}),'is not clamped and would slip')
  ;({s,host,id}=bench());act(s,{do:'use',what:'nail 1',at:'wooden block'})
  refused(act(s,{do:'use',what:'screwdriver',at:'nail 1'}),'Wrong tool for this fastening.')
  ;({s,host,id}=bench());refused(act(s,{do:'use',what:'hammer',at:'wooden block'}),'Need a fixed wooden workpiece.')
  refused(act(s,{do:'use',what:'nail 1',at:'block'}),'Need a fixed wooden workpiece.')
  // Another hand is on the nail at the moment of the blow.
  ;({s,host,id}=bench());act(s,{do:'use',what:'nail 1',at:'wooden block'});act(s,{do:'take',what:'hammer'})
  s.people.Nia.held=id('nail 1')
  refused(act(s,{do:'use',what:'hammer',at:'nail 1'}),'Workpiece occupied.')
  assert.deepEqual([...seen].sort(),all("select says from fault where machine='bench tools'").map(r=>r.says).sort())
})
test('the toy block of the room keeps its own name beside the wooden one',()=>{
  const {s}=bench()
  for(const c of looks(s))assert.ok(c.small.includes('block'))
  assert.equal(compile(s,'Leo',{do:'take',what:'block'}).ops.at(-1).target,'block')
})
test('a scene without the tools says nothing of them',()=>{
  const s=createWorld()
  for(const c of looks(s)){assert.ok(!('bench' in c));assert.ok(![c.small,c.usable,c.places].flat().some(x=>/hammer|screw|nail|wooden/.test(x)))}
})
