// These two ride along here, because this file is one of the fixed groups of the release check.
import '../graphics.test.mjs'
import '../graphics-picture.test.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createPixelController,viewerBuffer} from '../../web/render29/pixel-controller.js'

test('sustained slow frames lower pixel scale to a floor and recover with hysteresis',()=>{
  const c=createPixelController({floor:.62,targetMs:16.67})
  let changed=0
  for(let i=0;i<900;i++)if(c.observe(34,i*16.67))changed++
  assert.ok(changed>0)
  assert.equal(c.scale,.62)
  const held=c.scale
  // At a 30 FPS cap, real frame timing is ~33.3 ms; it cannot fall below
  // 72% of the 60 FPS render target even after the overload is gone.
  const paced=createPixelController({floor:.62,targetMs:1000/30})
  for(let i=0;i<900;i++)paced.observe(45,i*1000/30)
  assert.equal(paced.scale,.62)
  for(let i=0;i<600;i++)paced.observe(1000/30,30000+i*1000/30)
  assert.ok(paced.scale>0.62,'recovers while frames arrive at the capped target')
  for(let i=0;i<240;i++)c.observe(16.67,i*16.67+15000)
  assert.equal(c.scale,held)
  for(let i=0;i<900;i++)c.observe(8,i*16.67+20000)
  assert.ok(c.scale>held&&c.scale<=1)
  c.reset()
  assert.equal(c.scale,1)
})

test('a 45 FPS schedule on 60 Hz callbacks keeps resolution at zero cost and lowers it under load',()=>{
  const target=1000/45,tick=1000/60,c=createPixelController({targetMs:target})
  let deadline=0,last=0,frames=0
  for(let i=1;i<=1800;i++){
    const now=i*tick
    if(now<deadline+target)continue
    deadline+=target
    if(now-deadline>tick)deadline=now
    c.observe(now-last,now);last=now;frames++
  }
  assert.ok(Math.abs(frames-1350)<=1,`got ${frames} frames in 30 seconds`)
  assert.equal(c.scale,1,'unavoidable 1/2 display tick gaps are not overload')

  const slow=createPixelController({targetMs:target})
  for(let i=0;i<900;i++)slow.observe(45,i*target)
  assert.ok(slow.scale<1,'sustained rendering slower than the requested cadence lowers resolution')
})

test('adaptive scale applies after DPR and pixel-budget caps and reports buffer invalidation',()=>{
  const previous=globalThis.window
  globalThis.window={devicePixelRatio:1}
  try{
    let resizes=0
    const canvas={width:1280,height:720,get clientWidth(){throw Error('layout read')},get clientHeight(){throw Error('layout read')}}
    const scene={viewportSize:{width:1280,height:720},picture:{gl:{domElement:canvas},resize(w,h,ratio){
      resizes++
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
    }}}
    assert.equal(viewerBuffer(scene,1.5,2_600_000,.82),true)
    assert.equal(canvas.width,1050)
    assert.equal(viewerBuffer(scene,1.5,2_600_000,.82),false)
    assert.equal(viewerBuffer(scene,1.5,2_600_000),false)
    assert.equal(resizes,1)
    assert.equal(viewerBuffer(scene,1.5,2_600_000,.67),true)
    assert.equal(canvas.width,858)
    scene.viewportSize.width=1000
    assert.equal(viewerBuffer(scene,1.5,2_600_000),true)
    assert.equal(canvas.width,670)
    assert.equal(viewerBuffer(scene,1.5,2_600_000,.67),false)
    assert.equal(resizes,3)
    globalThis.window.devicePixelRatio=2
    assert.equal(viewerBuffer(scene,1.5,2_600_000),true)
    assert.equal(canvas.width,1005)
  } finally { globalThis.window=previous }
})

test('invalid and transient timing samples do not trigger a quality change',()=>{
  const c=createPixelController({targetMs:16.67})
  assert.equal(c.observe(NaN,0),false)
  assert.equal(c.observe(700,1),false)
  assert.equal(c.observe(40,2),false)
  assert.equal(c.scale,1)
})
