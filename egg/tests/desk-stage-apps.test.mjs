import test from 'node:test'
import assert from 'node:assert/strict'
import {publicView} from '../web/public-view.js'
import schema from '../web/public-schema.js'
import {createFilter} from '../web/screen-gate.js'
import {restoreProgram} from '../web/deskprogram.js'
import {withDesk} from '../web/deskstations.js'
import {menu} from '../web/deskshell.js'
import {apps,createDesktop,portrait,drawingKit} from '../web/desktop.js'
import {frameKit,bounds,windowMenu} from '../web/deskframe.js'

// Exercise the canvas renderers without a browser. Block Studio paints a separate thumbnail.
function canvas(){
  const labels=[]
  const pen=new Proxy({fillText:v=>labels.push(String(v)),measureText:()=>({width:12})},
    {get:(obj,k)=>obj[k]??(()=>({addColorStop(){}}))})
  return {labels,getContext:()=>pen}
}
const copy=q=>JSON.parse(JSON.stringify(q))
const hidden='PRIVATE-DESK-MARKER'
function saved(app){
  const desk={app,rev:7,at:80.3,by:'Nia',screen:8,title:hidden,summary:hidden,
    input:{text:hidden},ui:{pins:[hidden],notices:[hidden]},
    doc:{program:hidden,text:hidden,messages:[{text:hidden}],typing:{text:hidden},secret:hidden}}
  const pc={desk,screen:{id:8,at:80,program:hidden,title:hidden,text:hidden},
    monitor:{running:true,serial:1,out:hidden,vars:{secret:hidden}},work:{rev:2,screen:{name:hidden},solids:{draft:{name:hidden}}}}
  return {time:83,...pc,pcs:{leo:pc,nia:pc}}
}
function reload(state){
  const s=copy(state)
  restoreProgram(s)
  withDesk(s,'nia',()=>restoreProgram(s))
  assert.equal(s.pcs.nia.monitor.running,false)
  return s
}
function project(s){
  const first=publicView('A',{full:true,snap:s})
  const packet=publicView('A',copy(first))
  assert.deepEqual(packet,first)
  assert.ok(!JSON.stringify(packet).includes(hidden))
  return createFilter().state(packet.snap)
}
function draw(s,id){
  const main=canvas(),side=canvas(),screen=createDesktop(main)
  assert.equal(screen.update(s),true)
  assert.equal(screen.app,id)
  assert.ok(main.labels.includes(menu[id]),id+' title')
  assert.equal(screen.update(s),false)
  if(['database','slides','wiki','map'].includes(id)){
    screen.input({type:'pointerdown',x:1490,y:275},()=>assert.fail('redacted document received a click'))
  }
  portrait(side,s)
  assert.ok(side.labels.includes(menu[id]))
  assert.ok(![...main.labels,...side.labels].some(x=>x.includes(hidden)))
  assert.equal(screen.update({...s,desk:{...s.desk,rev:8,app:'files'}}),true)
  assert.equal(screen.app,'files')
}
test('S2D Nia Workshop still draws after a save and a fresh Stage projection',()=>{
  const snap=project(reload(saved('workshop')))
  draw({...snap,...snap.pcs.nia},'workshop')
})
test('every desk menu ID reaches the Stage, without adjacent private content, live and restored',async t=>{
  const before=globalThis.document
  globalThis.document={createElement:canvas}
  t.after(()=>{if(before===undefined)delete globalThis.document;else globalThis.document=before})
  const keys=Object.keys(menu).sort()
  assert.deepEqual(schema.desk.app.slice(1).split('|').sort(),keys)
  assert.deepEqual(apps().map(a=>a.id).sort(),keys)
  for(const id of keys)await t.test(id,()=>{
    const state=saved(id)
    const sparse=copy(state)
    delete sparse.pcs.nia.desk.doc
    for(const s of [state,reload(state),sparse]){
      const snap=project(s)
      for(const desk of [snap.desk,snap.pcs.leo.desk,snap.pcs.nia.desk])assert.equal(desk.app,id)
      draw(s===state?snap:{...snap,...snap.pcs.nia},id)
    }
  })
})
test('missing, future and inherited IDs stay private and draw a usable fallback in both window sizes',()=>{
  for(const app of [undefined,null,'','future.secret','constructor','__proto__','toString',{id:hidden}]){
    const snap=project(reload(saved(app)))
    assert.equal(snap.desk.app??null,null)
    draw(snap,'sky')
    for(const max of [true,false]){
      const c=canvas(),pen=c.getContext(),kit=frameKit(pen,drawingKit(pen))
      const d={app,ui:{max,pins:[app]}},b=bounds(d)
      if(!b.full)kit.background(d,b)
      kit.bar(d,b,'12:00','Idle','')
      kit.dock(d,b)
      assert.ok(c.labels.includes('Desktop'))
      assert.ok(Number.isFinite(windowMenu(app)))
      assert.ok(!c.labels.includes('future.secret'))
    }
  }
})

test('public map points still paint when the rest of a document is private',()=>{
  const s=saved('map'),c=canvas()
  s.desk.doc.points=[{name:'Public place',kind:'place',x:3,z:2,secret:hidden}]
  assert.ok(createDesktop(c).update(project(s)))
  assert.ok(c.labels.includes('Public place'))
})

test('private Studio keeps full app content and input when it has the document',()=>{
  const c=canvas(),screen=createDesktop(c),sent=[]
  const doc={fields:['Name'],result:[[hidden]]}
  assert.ok(screen.update({desk:{app:'database',rev:1,doc}}))
  assert.ok(c.labels.includes(hidden))
  screen.input({type:'pointerdown',x:290,y:275},(...args)=>sent.push(args))
  assert.deepEqual(sent,[['program','app','sort Name','database']])
})
