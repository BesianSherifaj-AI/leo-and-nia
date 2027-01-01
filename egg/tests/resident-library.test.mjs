import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createWorld,enqueue,tick,owner} from '../web/engine.js'
import {compile} from '../web/agent.js'
import {god} from '../web/god.js'
import {init,context} from '../web/workshop.js'
import {workContext,workApply} from '../web/workbench.js'
import {placeLibraryModel} from '../web/host-library.js'

const windows=process.platform==='win32'
const run=spawnSync(windows?'py':'python3',[...(windows?['-3']:[]),'-B','-c',`
import json,tempfile,threading
from pathlib import Path
from types import SimpleNamespace
from pc_routes import computer_transfer
with tempfile.TemporaryDirectory() as folder:
    room=SimpleNamespace(data=Path(folder),made=None,computers=None,lock=threading.Lock())
    print(json.dumps([computer_transfer(room,'library',{'id':id,'used':[]}) for id in ('food_apple_01','street_rat')]))
`],{cwd:fileURLToPath(new URL('../',import.meta.url)),encoding:'utf8'})
assert.equal(run.status,0,run.stderr)
const [apple,rat]=JSON.parse(run.stdout)
async function setup(){
  const s=createWorld()
  Object.assign(s.people.Leo,{x:-5.22,y:0,z:-1.15,hand:{x:-5.4,y:.9,z:-1.15}})
  Object.assign(s.people.You,{away:false,x:15,y:0,z:15})
  init(s)
  const before=context(s,'Leo')
  const host=await placeLibraryModel(s,'food_apple_01',async()=>apple)
  assert.ok(host.ok,host.text)
  god(s,{}).thing('drop',host.id)
  assert.deepEqual(context(s,'Leo'),before)
  await workContext(s,'Leo')
  return s
}
const edit=(s,op)=>workApply(s,'Leo',{rev:context(s,'Leo').rev,ops:[op]})
function listing(s){
  const listed=edit(s,{op:'list',what:'library'})
  assert.ok(listed.ok,listed.text)
  assert.match(listed.text,/food_apple_01 \(mesh, You\)/)
  return listed.text.match(/made [a-f0-9]{12}/)[0]
}
const place=(s,ref)=>edit(s,{op:'sheet',text:'place '+ref})
function motor(s,step,each){
  const job=compile(s,'Leo',step)
  assert.ok(job.ops.length,JSON.stringify(job))
  enqueue(s,'Leo',job.ops)
  const p=s.people.Leo
  for(let i=0;i<1800&&(p.queue.length||p.action);i++){
    tick(s,.025)
    each?.()
  }
  assert.equal(p.queue.length,0)
  assert.ok(!p.action)
}

test('Leo lists a host-added model at the desk, places it, picks it up and gives it to Nia',async()=>{
  const s=await setup(),ref=listing(s),result=place(s,ref)
  assert.ok(result.ok,result.text)
  const id=result.text.match(/Placed food_apple_01 \((t\d+)\)/)[1]
  assert.equal(s.things.find(t=>t.id===id).by,'Leo')
  motor(s,{do:'take',what:id})
  assert.equal(owner(s,id),'Leo')
  motor(s,{do:'give',who:'Nia'},()=>{
    if(s.people.Leo.offer==='Nia'&&!s.people.Nia.action&&!s.people.Nia.queue.length)
      enqueue(s,'Nia',[{op:'accept',target:'Leo'}])
  })
  assert.equal(owner(s,id),'Nia')
  assert.ok(s.minds.Leo.practice.some(r=>r.ok&&r.op==='handover'))
})

test('a mixed sheet, unknown model or absent maker leaves the room untouched',async()=>{
  const s=await setup(),ref=listing(s)
  const bad=edit(s,{op:'sheet',text:'place '+ref+'; test'})
  assert.equal(bad.ok,false);assert.match(bad.text,/one line/)
  assert.match(place(s,'made 000000000000').text,/No unique imported library asset/)
  Object.assign(s.people.Leo,{x:15,z:15})
  assert.match(place(s,ref).text,/workbench is at the computer/)
  assert.equal(s.things.length,0)
})

test('resident placement preserves the room object cap and gives its reason',async()=>{
  const s=await setup(),ref=listing(s)
  for(let i=0;i<8;i++){
    const r=place(s,ref)
    assert.ok(r.ok,r.text)
  }
  const refusal=place(s,ref)
  assert.equal(refusal.ok,false)
  assert.match(refusal.text,/8 imported objects/)
  assert.equal(s.things.length,8)
})

test('a host-filled triangle budget refuses a resident copy before adding it',async()=>{
  const s=await setup(),count=Math.floor(90000/rat.asset.triangles)
  for(let i=0;i<count;i++){
    const r=await placeLibraryModel(s,'street_rat',async()=>rat)
    assert.ok(r.ok,r.text)
  }
  const listed=edit(s,{op:'list',what:'library'}),ref=listed.text.match(/(made [a-f0-9]{12}) street_rat/)[1]
  const r=place(s,ref)
  assert.equal(r.ok,false)
  assert.match(r.text,/90000 imported triangles/)
  assert.equal(s.things.length,count)
})
