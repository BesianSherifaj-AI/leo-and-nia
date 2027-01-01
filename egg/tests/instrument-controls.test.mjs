import test from 'node:test'
import assert from 'node:assert/strict'
import {createPanels} from '../web/panels.js'
import {controls} from '../web/ui.js'
import {makeDocument} from './screen-dom.mjs'

test('the Things panel keeps the model library and both console buttons beside the meter action',async t=>{
  const previous=globalThis.document
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document})
  globalThis.document=makeDocument('<body></body>')
  const sent=[],opens=[],requests=[]
  const room={s:{},h:{},send:(...args)=>sent.push(args),api:async(...args)=>{
    requests.push(args);return {ok:true,models:[{id:'listed',name:'Listed model',triangles:24}]}
  }}
  const panel=createPanels({room})
  document.body.append(...panel.make.things({...controls([]),onOpen:f=>opens.push(f),onClose(){}}))
  for(const open of opens)await open()
  const buttons=document.querySelectorAll('button')
  const click=label=>{const b=buttons.find(b=>b.getAttribute('data-en-label')===label);assert.ok(b,label);b.click()}
  assert.ok(document.body.textContent.includes('Listed model'))
  assert.deepEqual(requests,[['computer',{op:'libraryList'}]])
  click('Place');click('Place console props');click('Install console from placed props…');click('Install light meter…')
  assert.deepEqual(sent.slice(0,3),[['libraryPlace','listed'],['thing','spawn','console set'],['thing','console choices']])
  assert.deepEqual(sent[3].slice(0,2),['thing','instrument choices'])
  assert.match(sent[3][2],/^[a-f0-9-]{36}$/)
})
