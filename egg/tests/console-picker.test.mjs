import test from 'node:test'
import assert from 'node:assert/strict'
import {openConsolePicker} from '../web/console-picker.js'

// Minimal DOM for exercising the real dialog handlers in Node.
class Element {
  constructor(tag) { this.tag=tag;this.children=[];this.value='';this.attributes={} }
  setAttribute(key,value) { this.attributes[key]=String(value) }
  append(...values) { this.children.push(...values);this.lastChild=this.children.at(-1) }
  replaceChildren(...values) { this.children=[];this.value='';this.append(...values) }
  focus() { document.activeElement=this }
  showModal() { this.open=true }
  close() { this.open=false;this.onclose() }
  remove() { document.body.children=document.body.children.filter(n=>n!==this) }
}

function picker(){
  const doc={body:new Element('body'),createElement:tag=>new Element(tag)}
  const launcher=new Element('button')
  launcher.isConnected=true
  doc.activeElement=launcher
  globalThis.document=doc
  const roles=['supply','console','tv','controller','powerLead1','powerLead2','controllerCable','videoCable']
  const choices=roles.map((role,i)=>({id:'t'+i,name:role==='console'?'<img onerror="bad">':role,
    sourceParts:role==='supply'?['cell']:[],screenParts:role==='tv'?['panel']:[]}))
  const requests=[]
  const dialog=openConsolePicker(choices,request=>requests.push(request))
  function descendants(node){
    return [node,...node.children.filter(n=>n instanceof Element).flatMap(descendants)]
  }
  const nodes=descendants(dialog)
  const fields=Object.fromEntries(nodes.filter(n=>n.attributes.name).map(n=>[n.attributes.name,n]))
  const [cancel,install]=nodes.filter(n=>n.tag==='button')
  const change=(name,value)=>{fields[name].value=value;fields[name].onchange?.()}
  return {doc,launcher,roles,choices,requests,dialog,nodes,fields,cancel,install,change}
}

test('opening, selecting, and cancelling never install; role names render as text',t=>{
  const prior=globalThis.document
  t.after(()=>{if(prior===undefined)delete globalThis.document;else globalThis.document=prior})
  const p=picker()
  assert.ok(p.dialog.open)
  assert.equal(p.doc.activeElement,p.fields.name)
  for(const field of Object.values(p.fields))assert.equal(field.value,'')
  assert.ok(p.fields.sourcePart.disabled&&p.fields.screenPart.disabled)
  assert.ok(p.fields.console.children.some(o=>o.children[0]==='<img onerror="bad"> (t1)'))
  assert.ok(!p.nodes.some(n=>n.tag==='img'))
  p.change('supply','t0')
  assert.equal(p.fields.sourcePart.value,'')
  assert.equal(p.fields.sourcePart.disabled,false)
  p.change('sourcePart','cell')
  p.change('supply','')
  assert.ok(p.fields.sourcePart.disabled)
  assert.equal(p.fields.sourcePart.value,'')
  p.cancel.onclick()
  assert.deepEqual(p.requests,[])
  assert.equal(p.doc.activeElement,p.launcher)
  assert.ok(!p.doc.body.children.includes(p.dialog))
})

test('missing and duplicate fields focus the offending control; Install sends exactly one explicit selection',t=>{
  const prior=globalThis.document
  t.after(()=>{if(prior===undefined)delete globalThis.document;else globalThis.document=prior})
  const p=picker()
  p.change('name','my-room')
  p.install.onclick()
  assert.equal(p.doc.activeElement,p.fields.supply)
  p.roles.forEach((role,i)=>p.change(role,'t'+i))
  p.change('videoCable','t6')
  p.install.onclick()
  assert.equal(p.doc.activeElement,p.fields.videoCable)
  p.change('videoCable','t7')
  p.install.onclick()
  assert.equal(p.doc.activeElement,p.fields.sourcePart)
  p.change('sourcePart','cell')
  p.install.onclick()
  assert.equal(p.doc.activeElement,p.fields.screenPart)
  assert.deepEqual(p.requests,[])
  p.change('screenPart','panel')
  p.install.onclick()
  p.install.onclick()
  assert.deepEqual(p.requests,[{name:'my-room',devices:Object.fromEntries(p.roles.map((role,i)=>[role,'t'+i])),
    sourcePart:'cell',screenPart:'panel'}])
  assert.equal(p.doc.activeElement,p.launcher)
})
