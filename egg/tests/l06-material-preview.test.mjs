import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {preview} from '../web/materialpanel.js'
import {lookup} from '../web/material-data.js'
import {programGuard} from '../web/picture-guard.js'

globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})}

function rig(mount=preview){
  const drawn=[],status=[],programs=new WeakMap()
  let target=null,draws=[],blank=false,allow,wait=false,miss=false,queued=0
  const ctx={createProgram(){}},guard=programGuard(ctx,()=>{queued++;return true})
  const gl={getRenderTarget:()=>target,setRenderTarget:t=>{target=t},autoClear:false,
    render(scene){
      draws=[];guard.begin(true)
      try{scene.traverseVisible(o=>{if(o.isMesh)guard.draw(()=>{
        if(!programs.get(o.material)?.has(o.geometry.type))ctx.createProgram()
        draws.push(o)
      },gl,null,scene,o.geometry,o.material,o)})}finally{if(guard.end())throw Error('A material program was not ready')}
    },
    readRenderTargetPixels(rt,x,y,w,h,pixels){
      pixels.fill(35)
      if(blank)return
      if(draws.length)pixels[0]=50
      const sample=draws.find(o=>o.geometry.type==='SphereGeometry')
      if(sample)pixels[4]=sample.material.color.r>.5?250:100
    }}
  const canvas={width:2,height:2,getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:f=>drawn.push([...f.data])})}
  const view=mount(canvas,{gl,light:{},async preparePreview(scene,camera,rt){
    assert.equal(target,null);assert.ok(rt)
    if(wait)await new Promise(resolve=>{allow=resolve})
    scene.traverseVisible(o=>{if(o.isMesh&&!(miss&&o.geometry.type==='SphereGeometry')){
      ctx.createProgram()
      if(!programs.has(o.material))programs.set(o.material,new Set())
      programs.get(o.material).add(o.geometry.type)
    }})
  }},text=>status.push(text))
  return {view,gl,drawn,status,blank:()=>{blank=true},wait:()=>{wait=true},resume:()=>{wait=false;allow()},miss:()=>{miss=true},get queued(){return queued}}
}
const oak=lookup('oak',{})
test('H7 a guarded preview draws on open and after preparation of a changed recipe',async()=>{
  const {view,gl,drawn,status,wait,resume}=rig()
  await view.draw({...oak,pattern:'checks'})
  assert.equal(status.at(-1),'Preview only');assert.equal(drawn.length,1)
  const first=drawn[0];assert.ok(first.includes(100)||first.includes(250))
  wait()
  const update=view.draw({...oak,color:'#ffffff',pattern:'stripes'})
  assert.equal(status.at(-1),'Preparing material preview…');assert.deepEqual(drawn,[first])
  resume();await update
  assert.equal(status.at(-1),'Preview only');assert.notDeepEqual(drawn[1],first)
  assert.equal(gl.getRenderTarget(),null);assert.equal(gl.autoClear,false)
  view.dispose()
})
test('F7 a preview finishing after a newer status updates the image without replacing the status',async()=>{
  const code=readFileSync(new URL('../web/materialpanel.js',import.meta.url),'utf8'),sent=[]
  const viewLine=code.split('\n').find(line=>line.includes('const view=preview('))
  const send=code.slice(code.indexOf('  function send(action)'),code.indexOf("  $('[data-tap]')"))
  const panel=Function('preview','$','app','localize','msg','field','dialog',
    'let workshopStatus=false,confirmed=false,frame=0,draft={},pending;'+viewLine+'\n'+send+'\nreturn {view,send}')
  let click
  const {view,status,drawn,wait,resume}=rig((canvas,picture,report)=>{
    const p=panel(preview,sel=>sel==='canvas'?canvas:null,{scene:{picture},room:{send:(...a)=>sent.push(a)}},
      (_,text)=>report(text),text=>text,()=>({value:'My oak'}),{sync(){}})
    click=p.send;return p.view
  })
  wait()
  const update=view.draw(oak)
  click('save')
  resume();await update
  assert.equal(drawn.length,1)
  assert.equal(status.at(-1),'Sent to the workshop')
  assert.deepEqual(sent,[['material',{action:'save',name:'My oak'}]])
  view.dispose()
})
test('H7 an all-background read-back is diagnosed and never replaces the previous preview',async()=>{
  const {view,drawn,status,blank}=rig()
  await view.draw(oak);blank();await view.draw(oak)
  assert.equal(drawn.length,1);assert.match(status.at(-1),/not drawn.*background/i)
  view.dispose()
})
test('H7 missing preview variants leave the previous image and never queue a main scene program',async()=>{
  const r=rig()
  await r.view.draw(oak);r.miss();await r.view.draw({...oak,pattern:'stripes'})
  assert.equal(r.drawn.length,1);assert.equal(r.queued,0);assert.match(r.status.at(-1),/program was not ready/)
  r.view.dispose()
})
