import assert from 'node:assert/strict'
import test from 'node:test'
import {makeDocument} from './screen-dom.mjs'
import {openInstrumentPicker} from '../web/instrument-picker.js'

function setup(t,inventory){
  const doc=makeDocument('<html><body><button>Host tools</button></body></html>')
  const create=doc.createElement.bind(doc)
  t.mock.method(doc,'createElement',function(tag){
    const node=create(tag)
    if(tag==='dialog'){
      node.showModal=()=>{node.open=true}
      node.close=()=>{node.open=false;node.onclose()}
    }
    return node
  })
  globalThis.document=doc;t.after(()=>delete globalThis.document)
  const previous=doc.querySelector('button');previous.focus()
  const calls=[],choices={readers:[{id:'prop',name:'<img src=x>'}],
    lamps:[{thing:'lamp',part:'bulb',name:'Luminous bulb'}]}
  const dialog=openInstrumentPicker(inventory??choices,(...args)=>calls.push(args))
  const get=name=>dialog.querySelector('[name="'+name+'"]')
  const select=(name,value)=>{const node=get(name);node.value=value;node.onchange?.()}
  const submit=()=>dialog.querySelector('form').onsubmit({preventDefault(){}})
  return {dialog,get,select,submit,calls,previous}
}

test('light meter uses the explicit placed pair, escapes labels and restores focus',t=>{
  const {dialog,select,submit,calls,previous}=setup(t)
  assert.ok(dialog.open)
  assert.equal(document.activeElement.getAttribute('name'),'reader')
  assert.ok(dialog.textContent.includes('<img src=x>'))
  assert.equal(dialog.querySelector('img'),null)
  submit();select('reader','prop');submit()
  assert.deepEqual(calls,[])
  select('source','lamp.bulb');submit()
  assert.deepEqual(calls,[['meter-install',{readerItem:'prop',lamp:{thing:'lamp',part:'bulb'}}]])
  assert.equal(document.activeElement,previous)
})

test('a lamp on the reader itself cannot be submitted and Cancel sends nothing',t=>{
  const {dialog,select,submit,calls,get}=setup(t,{readers:[{id:'one',name:'Only prop'}],
    lamps:[{thing:'one',part:'bulb',name:'On the reader'}]})
  select('reader','one')
  assert.equal(get('source').disabled,true)
  assert.match(dialog.querySelector('[role="alert"]').textContent,/No eligible powered lamp/)
  select('source','one.bulb');submit()
  dialog.querySelectorAll('button').find(b=>b.textContent==='Cancel').click()
  assert.equal(dialog.open,false)
  assert.deepEqual(calls,[])
})
