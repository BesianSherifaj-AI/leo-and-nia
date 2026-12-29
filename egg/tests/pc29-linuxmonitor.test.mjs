import assert from 'node:assert/strict'
import test from 'node:test'
import {setImmediate} from 'node:timers/promises'
import {createScreenLease} from '../web/desklease.js'
import {createLinuxDesktop} from '../web/linuxdesktop.js'
import {programInfo} from '../web/deskprogram.js'
import {deskScreens,withDesk} from '../web/deskstations.js'
import {desktopImage,createDesktop,apps} from '../web/desktop.js'
import {jobs,refreshPrinterWindows} from '../web/deskglance.js'
import {printerStep} from '../web/printer.js'

test('physical lease retries a rejected frame, serial reuse and visibility changes',async()=>{
  const meta={state:'on',n:2,epoch:1},events=[]
  let ok=true,now=0
  const lease=createScreenLease('nia',{headers:{},request:async path=>path.endsWith('.json')?
    {ok:true,json:()=>meta}:{ok,blob:()=>meta.epoch},bitmap:epoch=>({epoch,close(){}}),
    onFrame:image=>events.push(image.epoch),onStatus:label=>events.push(label)})
  const poll=async(visible=true)=>{lease.update(visible,now);now+=1600;await setImmediate()}
  await poll();await poll()
  meta.epoch++;ok=false;await poll()
  assert.match(events.at(-1),/waiting/i)
  ok=true;await poll()
  await poll(false);await poll()
  meta.state='off';await poll()
  assert.equal(events.at(-1),'off')
  meta.state='on';await poll()
  assert.deepEqual(events.filter(Number.isInteger),[1,2,2,2])
  lease.clear()
})

test('resident cancellation preserves same-serial retry and pending receipt',async t=>{
  const s={people:{Nia:{seated:'computer',seatAnchor:{desk:true,pc:'nia'}}},minds:{Nia:{}},pcs:{nia:{input:'linux'}}}
  let valid=true
  const desktop=createLinuxDesktop(s,{async api(route,q){
    assert.equal(route,'resident-pc')
    if(q.op==='context')return {ok:true,state:'on',installed:true}
    if(q.op==='windows')return {ok:true,windows:[{title:'fixture'}]}
    assert.equal(q.publicOnly,true)
    assert.equal(q.pc,'nia')
    valid=false
    return q.n===3?{ok:true,n:3,changed:false}:{ok:true,n:3,image:'data:image/jpeg;base64,/9j/2Q=='}
  }})
  t.after(()=>desktop.close())
  const screens=deskScreens(s,desktop,{})
  await desktop.run('Nia',[{op:'windows'}])
  assert.deepEqual(await screens.context('Nia',{image:true,valid:()=>valid}),{})
  const next=await screens.context('Nia',{image:true,valid:()=>true})
  assert.match(next.image,/^data:image\/jpeg/)
  assert.match(next.linux.text,/fixture/)
  assert.ok(!JSON.stringify(s).includes(next.image))
})

test('busy Egg workspace updates through completion and collection',()=>{
  const labels=[]
  const ctx=new Proxy({fillText:(v,x,y)=>labels.push([v,y]),measureText:()=>({width:10})},{get:(o,k)=>o[k]??(()=>({addColorStop(){}}))})
  const desktop=createDesktop({getContext:()=>ctx})
  const rows=Array.from({length:12},(_,i)=>({id:i+1,name:'Bed '+(i+1),seconds:10,elapsed:1,cost:1,used:0}))
  const s={desk:{app:'printer',rev:1,doc:{}},grid:{fabricator:{queue:rows,spools:[12,12],reserve:4},shots:[]},
    prints:rows.map(j=>({name:'Flight '+j.id,i:2,total:8})),printer:{name:'Flight 1'}}
  assert.ok(apps().some(a=>a.id==='paint'))
  assert.ok(desktop.update(s))
  for(const name of ['Flight 12','Bed 12'])assert.ok(labels.some(([v])=>String(v).includes(name)))
  assert.equal(jobs(s).match(/Flight 1 /g).length,1)
  assert.equal(desktop.update(s),false)
  s.pcs={nia:{desk:{app:'printer',summary:'old'}}}
  const read=pc=>withDesk(s,pc,()=>programInfo(s))
  refreshPrinterWindows(s)
  for(const pc of ['leo','nia'])assert.match(read(pc),/queue: Bed 1 /)
  printerStep(s,10)
  refreshPrinterWindows(s)
  for(const pc of ['leo','nia'])assert.match(read(pc),/tray: Bed 1\./)
  assert.match(jobs(s),/tray: Bed 1\./)
  labels.length=0
  assert.ok(desktop.update(s))
  assert.ok(labels.every(([,y])=>y<=1080))
  s.grid.fabricator.tray=null
  refreshPrinterWindows(s)
  assert.ok(desktop.update(s))
  assert.doesNotMatch(jobs(s),/tray:/)
  for(const pc of ['leo','nia'])assert.doesNotMatch(read(pc),/tray:/)
})

test('Egg compositor never substitutes a Linux picture',t=>{
  globalThis.document={createElement(){throw Error('Unexpected canvas')}}
  t.after(()=>delete globalThis.document)
  assert.equal(desktopImage({pcs:{leo:{input:'linux'}}}),'')
})

test('vision or input changes during capture discard late Linux pixels',async t=>{
  const s={people:{Leo:{seated:'computer',seatAnchor:{desk:true,pc:'leo'}}},minds:{Leo:{}},pcs:{leo:{input:'linux'}}}
  let change=()=>{s.minds.Leo.vision=false}
  const desktop=createLinuxDesktop(s,{async api(route,q){
    if(q.op==='context')return {ok:true,state:'on'}
    assert.equal(q.n,undefined)
    change()
    return {ok:true,n:1,image:'data:image/jpeg;base64,/9j/2Q=='}
  }})
  t.after(()=>desktop.close())
  const ask=()=>desktop.context('Leo',{image:true})
  assert.equal((await ask()).image,undefined)
  s.minds.Leo.vision=true
  change=()=>{desktop.switchInput('leo','egg');desktop.switchInput('leo','linux')}
  assert.deepEqual(await ask(),{})
  change=()=>{}
  assert.ok((await ask()).image)
})
