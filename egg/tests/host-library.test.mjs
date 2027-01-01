import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {makeDocument} from './screen-dom.mjs'
import {createWorld} from '../web/engine.js'
import {god} from '../web/god.js'
import {lockArea} from '../web/locks.js'
import {modelLibraryPanel} from '../web/host-library-panel.js'
import {placeLibraryModel} from '../web/host-library.js'

// Real host metadata response and two ordinary library imports. No sockets or live services.
const proof=String.raw`
import io,json,tempfile,threading
from pathlib import Path
from types import SimpleNamespace
from pc_routes import computer_post
with tempfile.TemporaryDirectory() as d:
    room=SimpleNamespace(data=Path(d),made=None,computers=None,lock=threading.Lock(),origin='room')
    def call(data,role,resident):
        raw=json.dumps(data).encode()
        h=SimpleNamespace(server=room,headers={'Origin':'room','X-Room-Key':role},_key=lambda k:k,
                          rfile=io.BytesIO(raw),respond=lambda r,code=200:(code,r))
        return computer_post(h,len(raw),resident)
    _,listing=call({'op':'libraryList'},'host',False)
    forbidden,_=call({'op':'libraryList'},'stream',False)
    assert forbidden==403 and room.made is None
    assets={k:call({'op':'library','id':k},'worker',True)[1] for k in ['food_apple_01','street_rat']}
    print(json.dumps([listing,assets]))
`
const windows=process.platform==='win32'
const run=spawnSync(windows?'py':'python3',[...(windows?['-3']:[]),'-B','-c',proof],{
  cwd:fileURLToPath(new URL('../',import.meta.url)),encoding:'utf8'})
assert.equal(run.status,0,run.stderr)
const [listing,assets]=JSON.parse(run.stdout)
const api=async(path,data)=>{assert.equal(path,'resident-pc');assert.equal(data.op,'library');assert.ok(Array.isArray(data.used));return assets[data.id]}
function world(){
  const s=createWorld()
  s.people.You.away=true
  Object.assign(s.people.Leo,{x:15,y:0,z:15})
  return s
}

test('Director lists 50 models from metadata and sends only the chosen id',async()=>{
  globalThis.document=makeDocument('<html><body></body></html>')
  try{
    let open
    const calls=[],sent=[],room={s:{things:[{made:{},id:'t3',name:'Apple'}]},
      api:async(...args)=>{calls.push(args);return listing},send:(...args)=>sent.push(args)}
    const panel=modelLibraryPanel({onOpen:f=>{open=f},list:f=>{const ul=document.createElement('ul');ul.append(...f());return ul}},room)
    await open();await open()
    assert.deepEqual(calls,[['computer',{op:'libraryList'}]])
    const rows=panel.querySelector('ul.rows').children
    assert.equal(rows.length,50)
    for(const [i,m] of listing.models.entries()){
      assert.deepEqual(Object.keys(m).sort(),['id','name','triangles'])
      assert.ok(rows[i].textContent.includes(m.name))
      assert.ok(rows[i].textContent.includes(m.triangles.toLocaleString('en')+' triangles'))
    }
    rows[0].querySelector('button').click()
    panel.querySelectorAll('button').find(b=>b.textContent==='Remove').click()
    assert.deepEqual(sent,[['libraryPlace',listing.models[0].id],['thing','drop','t3']])
  }finally{delete globalThis.document}
})

test('away host places near a real resident, removing one frees the eighth slot',async()=>{
  const s=world(),place=()=>placeLibraryModel(s,'food_apple_01',api)
  for(let i=0;i<8;i++){
    const r=await place();assert.ok(r.ok,r.text)
    const thing=s.things.find(t=>t.id===r.id)
    assert.equal(thing.by,'You')
    assert.ok(Math.hypot(thing.x-s.people.Leo.x,thing.z-s.people.Leo.z)<2.4)
  }
  assert.match((await place()).text,/up to 8 imported objects/)
  const id=s.things[0].id
  god(s,{}).thing('drop',id)
  assert.equal(s.items[id],undefined)
  assert.ok((await place()).ok)
  assert.equal(s.things.length,8)
  assert.equal(s.people.You.away,true)
})

test('triangle cap, area locks and lack of a present anchor give explicit refusals',async()=>{
  const s=world(),place=()=>placeLibraryModel(s,'street_rat',api)
  let r
  for(let i=0;i<8;i++){r=await place();if(!r.ok)break}
  assert.match(r.text,/90000 imported triangles/)
  const q=world()
  lockArea(q,'You','Protected',{x:10,y:-1,z:10},{x:20,y:3,z:20})
  assert.match((await placeLibraryModel(q,'food_apple_01',api)).text,/locked the area/)
  for(const p of Object.values(q.people))p.away=true
  assert.match((await placeLibraryModel(q,'food_apple_01',api)).text,/resident to return/)
  assert.equal(q.things.length,0)
})

test('present owner is the anchor and a changed world discards a pending placement',async()=>{
  const s=world()
  Object.assign(s.people.You,{away:false,x:22,y:0,z:19})
  const r=await placeLibraryModel(s,'food_apple_01',api)
  assert.ok(r.ok,r.text)
  const p=s.items[r.id]
  assert.ok(Math.hypot(p.x-22,p.z-19)<2.4)
  const changed=await placeLibraryModel(s,'food_apple_01',async(...args)=>{
    s.session='another world'
    return api(...args)
  })
  assert.equal(changed.ok,false)
  assert.equal(s.things.length,1)
})
