import {test} from 'node:test'
import assert from 'node:assert/strict'
import {loadStudio} from './fixtures/hud-studio.mjs'

test('M9 · a minute of bounded telemetry work with both panels open', async () => {
  let mutations
  globalThis.MutationObserver=class {
    constructor(callback){this.callback=callback}
    observe(node,options){if(options.attributeOldValue)mutations=this.callback} // the HUD's, not the Studio's own
    disconnect(){}
  }
  const studio = await loadStudio({observer:{enabled:true,labels:false,diagnostics:true,dock:false}})
  const {room,$,frame,scene} = studio
  const inspector = $('observer-inspector'), diagnostics = $('observer-diagnostics')
  diagnostics.querySelector('button').click()
  studio.choose('leo')
  const point={x:1,y:1,z:1}, pair={right:point,left:point}
  let picture=0
  scene.picture.info=()=>({quality:'high',pictures:picture,render:{calls:300},memory:{textures:4}})
  function tick() {
    picture++
    room.s.time=picture/60
    if(picture%2===0)room.s.people={...room.s.people,Leo:{
      residentId:'leo',x:picture/60,y:1,z:2,elbows:pair,knees:pair,feet:pair,hand:point,left:point,joints:{rightKnee:11}
    }}
    if(picture%24===0)room.s.minds=structuredClone(room.s.minds)
    studio.callbacks.snapshot?.(room.s)
    frame(1000/60)
  }
  room.s.minds.Leo.mood={energy:52,focus:5,fun:0,social:48,create:91}
  for(let i=0;i<150;i++)tick()
  assert.equal(inspector.hidden,false)
  assert.equal($('observer-diagnostics-readings').hidden,false)
  const measured=studio.measure()
  for(let i=0;i<3600;i++)tick()
  console.log('60 s (per second)',Object.fromEntries(Object.entries(measured).map(([key,count])=>[key,count/60])))
  assert.deepEqual(measured,{rects:0,sideRects:0,nodes:0})
  const afterResize=studio.measure()
  $('world').box={...$('world').box,width:1300}
  frame()
  assert.ok(afterResize.rects>0)
  const afterLayout=studio.measure()
  for(let i=0;i<60;i++)tick()
  assert.deepEqual(afterLayout,{rects:0,sideRects:0,nodes:0})

  const layer=document.createElement('div'), grip=document.createElement('i')
  layer.className='stage-grips'
  grip.box={left:100,top:70,width:32,height:32}
  layer.append(grip);$('stage').append(layer)
  mutations([{type:'childList',target:$('stage'),addedNodes:[layer],removedNodes:[]}])
  frame()
  const left=parseFloat(inspector.style.left), top=parseFloat(inspector.style.top)
  const moving=studio.measure()
  grip.style.transform=`translate(${left+4}px,${top+4}px)`
  grip.setAttribute('style',grip.style.transform)
  mutations([{type:'attributes',target:grip,attributeName:'style',oldValue:null}])
  frame()
  assert.ok(inspector.hidden || parseFloat(inspector.style.left)!==left || parseFloat(inspector.style.top)!==top)
  assert.deepEqual(moving,{rects:0,sideRects:0,nodes:0})
})

test('Look · settled reticles, disclosure, spine and trace reuse nodes and label sizes',async()=>{
  const start=performance.now()
  const s=await loadStudio({observer:{enabled:true,labels:true,diagnostics:true,dock:false}})
  const {room,scene,$,frame}=s
  // Supply the scene's existing camera ticket, isolating the HUD from the
  // fixture renderer which otherwise measures the canvas on every call.
  const ticket=scene.observerPicture()
  scene.observerPicture=()=>ticket
  $('observer-diagnostics').querySelector('button').click()
  room.s.people.Leo={residentId:'leo',x:1,y:0,z:1,speaking:true}
  room.s.events=[{kind:'score',who:'Leo',residentId:'leo',at:1}]
  s.callbacks.snapshot(room.s)
  s.choose('leo');frame()
  const detail=$('observer-field-event')
  detail.previousElementSibling.click()
  for(let i=0;i<60;i++)frame()
  const tags=$('observer-labels').children
  assert.equal(tags.length,2)
  let reads=0
  for(const node of tags){
    assert.ok(!node.hidden)
    for(const key of ['offsetWidth','offsetHeight']){
      const size=node[key]
      Object.defineProperty(node,key,{get(){reads++;return size}})
    }
  }
  const measured=s.measure()
  // Keep this picture's receipt clock in the same domain as frame().
  const real=performance.now
  let now=start+61*17
  try {
    performance.now=()=>now
    for(let i=0;i<3600;i++){
      now+=1000/60
      room.s.time+=1/60
      s.callbacks.snapshot(room.s)
      frame(1000/60)
    }
  } finally {performance.now=real}
  assert.equal(detail.hidden,false)
  assert.equal($('observer-diagnostics-readings').hidden,false)
  assert.ok(tags.every(n=>!n.hidden))
  assert.equal(reads,0)
  assert.deepEqual(measured,{rects:0,sideRects:0,nodes:0})
})
