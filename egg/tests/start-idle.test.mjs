import test from 'node:test'
import assert from 'node:assert/strict'
import {governor} from '../web/frame-governor.js'
import {createIdle} from '../web/picture-idle.js'

test('a covered governor waits three seconds and ignores three slow view-change samples',()=>{
  let time=0
  const g=governor('high',()=>time)
  g.cover(true)
  for(let i=0;i<50;i++)g.measure(80)
  assert.equal(g.tier,'high')
  g.cover(false)
  time=2999;g.measure(80)
  assert.equal(g.tier,'high')
  time=3000;g.measure(14)
  assert.equal(g.tier,'high')
  g.view()
  for(let i=0;i<3;i++){time+=16;g.measure(14)}
  assert.equal(g.tier,'high')
  for(let i=0;i<10;i++){time+=16;g.measure(14)}
  assert.equal(g.tier,'medium')
})

test('a covered governor returns one tier after five quiet seconds and respects its ceiling',()=>{
  let time=0
  const g=governor('high',()=>time)
  g.cover(true);g.cover(false);time=3000
  for(let i=0;i<10;i++){time+=16;g.measure(14)}
  assert.equal(g.tier,'medium')
  for(let i=0;i<80;i++){time+=100;g.measure(1)}
  assert.equal(g.tier,'high')
  g.set('low')
  for(let i=0;i<80;i++){time+=100;g.measure(1)}
  assert.equal(g.tier,'low')
})

test('pages without a cover keep the existing sample hysteresis',()=>{
  const g=governor('high')
  for(let i=0;i<20;i++)g.measure(14)
  assert.equal(g.tier,'high')
  for(let i=0;i<4;i++)g.measure(14)
  assert.equal(g.tier,'medium')
  for(let i=0;i<240;i++)g.measure(1)
  assert.equal(g.tier,'high')
  g.set('low')
  for(let i=0;i<240;i++)g.measure(1)
  assert.equal(g.tier,'low')
})

async function waitForIdle(idle){
  for(let i=0;i<1000&&idle.info().running;i++)await new Promise(resolve=>setTimeout(resolve,1))
  assert.equal(idle.info().running,false,'idle preparation completed')
}

test('idle preparation warms only unready leaves in bounded batches and is repeat-safe',async()=>{
  const leaves=Array.from({length:17},()=>({geometry:{},material:{},children:[]}))
  const scene={children:[{children:leaves.slice(0,8)},{children:leaves.slice(8)}]}
  const finished=new WeakSet([leaves[0]])
  const batches=[]
  const idle=createIdle(scene,async batch=>{
    batches.push(batch.length)
    for(const o of batch)finished.add(o)
  },o=>finished.has(o))
  try{
    idle.start()
    await waitForIdle(idle)
    assert.equal(batches.reduce((a,b)=>a+b,0),leaves.length-1)
    assert.ok(Math.max(...batches)<=4)
    assert.equal(idle.info().completed,leaves.length-1)
    idle.start()
    await waitForIdle(idle)
    assert.equal(batches.reduce((a,b)=>a+b,0),leaves.length-1)
  }finally{idle.dispose()}
})

test('idle preparation retries a failed warm batch on a later start and stops when disposed',async()=>{
  const leaf={geometry:{},material:{},children:[]},scene={children:[leaf]}
  let calls=0,ready=false
  const idle=createIdle(scene,async()=>{calls++;if(calls===1)throw Error('link failed');ready=true},()=>ready)
  try{
    idle.start();await waitForIdle(idle)
    assert.equal(idle.info().failed,1)
    idle.start();await waitForIdle(idle)
    assert.equal(calls,2)
    assert.equal(idle.info().completed,1)
  }finally{idle.dispose()}
  const skipped=createIdle(scene,()=>{throw Error('disposed task ran')},()=>false)
  skipped.start();skipped.dispose()
  await new Promise(resolve=>setTimeout(resolve,5))
})
