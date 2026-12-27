import assert from 'node:assert/strict'
import {panelPages} from '../web/panel-pages.js'

let version='Leo',available=false,slot,serial=0
const queue=[],events=[]
const schedule=run=>{const task={run,cancelled:false};queue.push(task);return ()=>{task.cancelled=true}}
const slice=(remaining=10)=>{
  const task=queue.shift()
  if(!task.cancelled)task.run({timeRemaining:()=>remaining})
}
const root={replaceChildren(node){slot=node},scrollTop:100}
const pages=panelPages(id=>{
  const node={id,serial:++serial}
  events.push('build '+id)
  return {nodes:[node],enter:()=>events.push('enter '+id),leave:()=>events.push('leave '+id),refresh:()=>events.push('refresh '+id)}
},id=>id==='person'?version:null,{schedule,available:()=>available})

pages.warm(['stream','stage','stream','world'])
slice()
assert.deepEqual(events,[])
available=true
slice(2)
assert.deepEqual(events,[])
slice()
assert.deepEqual(events,['build stream'])
assert.equal(queue.length,1)
pages.open('stream',root)
const stream=slot
assert.equal(root.scrollTop,0)
assert.deepEqual(events,['build stream','enter stream','refresh stream'])
slice()
assert.equal(events.at(-1),'build stage')
pages.open('world',root)
assert.deepEqual(events.slice(-4),['build world','leave stream','enter world','refresh world'])
slice()
assert.equal(queue.length,0)
assert.equal(events.filter(v=>v==='build world').length,1)

pages.visible(false)
pages.refresh()
assert.equal(events.at(-1),'leave world')
pages.open('stream',root)
assert.equal(slot,stream)
assert.equal(events.at(-1),'leave world')
pages.visible(true)
assert.deepEqual(events.slice(-2),['enter stream','refresh stream'])
pages.open('person',root)
const leo=slot
version='Nia'
pages.open('person',root)
assert.notEqual(slot,leo)
assert.deepEqual(events.slice(-4),['build person','leave person','enter person','refresh person'])

pages.warm(['settings'])
pages.dispose()
slice()
pages.refresh()
assert.equal(events.at(-1),'leave person')
assert.equal(events.includes('build settings'),false)
console.log('Panel idle handoff, retained nodes, hidden work, context replacement and teardown passed')
