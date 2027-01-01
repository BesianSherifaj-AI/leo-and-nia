import assert from 'node:assert/strict'
import test from 'node:test'
import {instrumentDialog} from '../web/instrument-dialog.js'

test('only a timely requested inventory opens the picker, and only its live callback forwards a host command',()=>{
  const sent=[],opened=[],choices={readers:[],lamps:[]}
  let time=0,sequence=0
  const wire=instrumentDialog((...args)=>{sent.push(args);return true},{
    now:()=>time,nonce:()=>String(++sequence),
    open:(rows,submit)=>{
      const dialog={open:true,close(){this.open=false}}
      opened.push({rows,submit,dialog})
      return dialog
    }
  })
  const reply=nonce=>wire.receive({nonce,choices})
  reply('unknown')
  wire.ask();wire.ask();reply('1')
  time=10001;reply('2')
  assert.equal(opened.length,0)
  wire.ask();reply('3');reply('3');wire.ask()
  assert.equal(opened.length,1)
  assert.equal(opened[0].rows,choices)
  assert.deepEqual(sent,[['thing','instrument choices','1'],['thing','instrument choices','2'],['thing','instrument choices','3']])
  wire.reset()
  assert.equal(opened[0].dialog.open,false)
  assert.equal(opened[0].submit('meter-install',{}),false)
  wire.ask();reply(String(sequence))
  const current=opened.at(-1),request={readerItem:'prop',lamp:{thing:'lamp',part:'bulb'}}
  assert.equal(current.submit('other',request),false)
  assert.equal(current.submit('meter-install',request),true)
  assert.deepEqual(sent.at(-1),['thing','meter-install',request])
  assert.equal(current.submit('meter-install',request),false)
})
