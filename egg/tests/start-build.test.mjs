import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {pad} from '../web/arenaView.js'
import {treeMask,trees} from '../web/places.js'
import {createStageView} from '../web/stageview.js'
import {makeBody,makeBodyJob} from '../web/vehiclebody.js'
import {vehicleView} from '../web/vehicleview.js'

const stops={addColorStop(){}}
function context(canvas){
  const pixels=new Uint8ClampedArray(canvas.width*canvas.height*4)
  return new Proxy({canvas,getImageData(){return {data:pixels}},createRadialGradient(){return stops},createLinearGradient(){return stops}},
    {get:(o,k)=>k in o?o[k]:()=>{},set:(o,k,v)=>(o[k]=v,true)})
}
function canvas(){
  const c={width:0,height:0}
  c.getContext=()=>context(c)
  return c
}

{
  const c=canvas();c.width=c.height=1024
  const g=context(c),job=pad(g,'football')
  let slices=0,step
  do{step=job.next();if(!step.done)slices++}while(!step.done)
  assert.equal(slices,127)
  assert.equal(step.value,undefined)
}

{
  const felled=[0,3],s={grid:{felled},arenaSite:{x:trees[0].x,z:trees[0].z}}
  const first=treeMask(s)
  assert.ok(first.includes(0)&&first.includes(3))
  assert.equal(first.filter(i=>i===0).length,1)
  assert.equal(treeMask(s),first)
  felled.push(5)
  const second=treeMask(s)
  assert.notEqual(second,first);assert.ok(second.includes(5))
  felled[0]=6
  assert.ok(treeMask(s).includes(6))
}

{
  const oldDocument=globalThis.document
  globalThis.document={createElement:()=>canvas()}
  const scene=new T.Group(),view=createStageView(scene)
  const state={stage:{active:true,backdrop:'open',light:.7,marks:true,bpm:100,beat:false},sky:{light:12},time:0,people:{}}
  view.update(state,{position:{z:0,y:1}},false,false)
  for(let i=0;i<180&&!view.ready();i++)view.update(state,{position:{z:0,y:1}},false,false)
  assert.equal(view.ready(),true)
  assert.ok(scene.children.some(x=>x.name==='Terrace stage'))
  view.dispose()
  globalThis.document=oldDocument
}

{
  const mat=()=>new T.MeshStandardMaterial()
  const materials={paint:mat(),trim:mat(),metal:mat(),mirror:new T.MeshBasicMaterial(),glass:mat(),led:mat(),rear:mat(),left:mat(),right:mat(),leather:mat(),dial:mat()}
  const task=makeBodyJob(new T.Group(),{vehicle:'sports',id:'sliced'},materials,true)
  let steps=0,step
  do{step=task.next();if(!step.done)steps++}while(!step.done)
  assert.ok(steps>8,steps)
  assert.equal(step.value.root.visible,true)
  assert.equal(step.value.wheels.length,4)
  const sync=makeBody(new T.Group(),{vehicle:'sports',id:'sync'},materials,true)
  assert.equal(sync.wheels.length,4)

  const v=vehicleView(new T.Group(),{vehicle:'kart',id:'queued',x:0,y:0,z:0,yaw:0},undefined,{},undefined)
  assert.equal(v.ready(),true)
  v.update({vehicle:'kart',id:'queued',x:0,y:0,z:0,yaw:0},0,new T.Vector3(60,0,0))
  for(let i=0;i<120&&!v.ready();i++)v.update({vehicle:'kart',id:'queued',x:0,y:0,z:0,yaw:0},i/60,new T.Vector3(60,0,0))
  if(v.ready())assert.ok(v.root.children.some(x=>x.visible))
  else{
    for(let i=120;i<360&&!v.ready();i++)v.update({vehicle:'kart',id:'queued',x:0,y:0,z:0,yaw:0},i/60,new T.Vector3(60,0,0))
  }
  assert.equal(v.ready(),true)
  v.dispose()
}

console.log('start build slices, tree masks and visible vehicle preparation pass')
