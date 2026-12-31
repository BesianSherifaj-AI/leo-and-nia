import test from 'node:test'
import assert from 'node:assert/strict'
import {adopt,createGraphics,detailFits,detailSize,pictureTier,readGraphics,resolveGraphics,startQuality,steps,sizes,shadowSteps} from '../web/graphics.js'
import {navigationMap} from '../web/panel-nav.js'
import {createPost} from '../web/post.js'
import {graphicsPanel} from '../web/graphicspanel.js'
import {createPanels} from '../web/panels.js'
import {controls} from '../web/ui.js'
import {growThin} from '../web/picture.js'
import {createLight} from '../web/light.js'
import {tiers as qualityTiers} from '../web/frame-governor.js'
import * as T from '../web/vendor/three.module.min.js'
import {readFile} from 'node:fs/promises'

test('legacy starts preserve quality tables and no-choice tiers',()=>{
  for(const [quality,expected,start] of [['low',sizes.low,'low'],['mid',sizes.mid,'high'],['high',sizes.high,'cinema'],[undefined,sizes.mid,'high']]){
    const prefs=quality===undefined?{}:{quality}
    assert.deepEqual(resolveGraphics(prefs).base,expected)
    assert.equal(startQuality(prefs),start)
    assert.equal(readGraphics(prefs).auto,true)
  }
  const tiers={low:{shadow:768,far:0},mid:{shadow:2048,far:1024},high:{shadow:3072,far:1536}}
  for(const key of Object.keys(tiers))assert.equal(pictureTier(tiers,key,key,null),tiers[key])
  assert.deepEqual(detailSize(320,180,1),[320,180])
})

test('steps, custom state, stale legacy controls and damaged values',()=>{
  assert.equal(readGraphics({quality:'mid'}).chosen,false)
  assert.deepEqual(readGraphics({quality:'low'}),{...steps.low,auto:true,chosen:false})
  assert.equal(startQuality({quality:'high'}),'cinema')
  const saved={...steps.medium,detail:3,auto:false,base:'mid'}
  assert.equal(readGraphics({quality:'mid',graphics:saved}).chosen,true)
  assert.equal(readGraphics({quality:'mid',graphics:saved}).detail,3)
  assert.equal(resolveGraphics({quality:'mid',graphics:saved}).picture.detail,3)
  assert.equal(readGraphics({quality:'mid',graphics:{...saved,base:'high'}}).chosen,false)
  const damaged=readGraphics({quality:'mid',graphics:{...saved,detail:8,shadows:'bad',auto:1}})
  assert.equal(damaged.detail,steps.medium.detail)
  assert.equal(damaged.shadows,steps.medium.shadows)
  assert.equal(damaged.auto,false)
  assert.equal(JSON.parse(JSON.stringify({quality:'mid',graphics:saved})).graphics.detail,3)
})

test('graphics edits roll back on failed apply and keep explicit auto choices',()=>{
  let calls=0,saves=0
  const prefs={quality:'mid'},api=createGraphics({prefs,save:()=>saves++,apply:()=>({ok:++calls!==1,asked:3,drawn:2})})
  const failed=api.set('detail',3)
  assert.equal(failed.ok,false)
  assert.equal(failed.now,2,'the answer names what is drawn after going back')
  assert.equal('graphics' in prefs,false)
  assert.equal(saves,0)
  assert.equal(calls,2)
  assert.equal(api.set('shadows','low').ok,true)
  assert.equal(prefs.graphics.auto,false)
  assert.equal(api.set('auto',true).ok,true)
  assert.equal(api.view().auto,true)
  assert.equal(api.step('medium').ok,true)
  assert.equal(prefs.quality,'mid')
  assert.equal('graphics' in prefs,false)
  assert.equal(api.set('unknown',1).invalid,true)
})

test('shadow steps respect the lowered tier and preserve object identity without a choice',()=>{
  const tiers={low:{shadow:768,far:0},mid:{shadow:2048,far:1024},high:{shadow:3072,far:1536}}
  for(const [name,expected] of Object.entries(shadowSteps)){
    const q=pictureTier(tiers,'mid','high',{shadows:name})
    assert.equal(q.shadow,Math.min(expected.shadow,tiers.mid.shadow))
    assert.equal(q.far,Math.min(expected.far,tiers.mid.far))
    assert.equal(q.cast,name==='off'?false:undefined)
  }
  assert.equal(detailFits(100,80,4,{side:200}),true)
  assert.equal(detailFits(100,80,4,{side:199}),false)
})

test('graphics navigation and stream isolation',async()=>{
  assert.equal(navigationMap(['graphics']).find(v=>v.id==='graphics').group,'settings')
  const live=await readFile(new URL('../web/live.js',import.meta.url),'utf8')
  const worker=await readFile(new URL('../web/worker.js',import.meta.url),'utf8')
  assert.doesNotMatch(live,/from ['"].*graphics\.js/)
  assert.doesNotMatch(worker,/from ['"].*graphics\.js/)
})

test('post scales its final pass and restores the capture uniforms',()=>{
  const records=[]
  let target=null
  const gl={extensions:{has:()=>true},capabilities:{maxSamples:4},
    setRenderTarget(value){target=value},render(mesh){
      const uniforms=mesh.material.uniforms
      records.push({target,width:target?.width,height:target?.height,px:uniforms.px?.value.toArray(),fine:uniforms.fine?.value.toArray(),snap:uniforms.snap?.value,
        contact:uniforms.contact?.value,halo:uniforms.halo?.value})
    }}
  const post=createPost(gl),q={samples:4,slices:2,probe:true}
  const camera={near:.1,far:100,isOrthographicCamera:false,projectionMatrix:{elements:[1,0,0,0,0,1]}}
  const run=(_,fn)=>fn()
  const input=post.frame(120,80,q,false)
  post.finish(input,camera,q,1,null,run,0,{w:60,h:40})
  const bigFinal=records.find(v=>v.target?.width===120&&v.target?.height===80)
  const shrink=records.at(-1)
  assert.ok(bigFinal)
  assert.equal(shrink.target,null)
  assert.equal(bigFinal.snap,true)
  assert.deepEqual(bigFinal.px,[1/60,1/40])
  assert.deepEqual(bigFinal.fine,[1/120,1/80])
  assert.equal(records.some(v=>v.width===30&&v.height===20),true)
  assert.equal(records.some(v=>v.width===15&&v.height===10),true)
  const before=records.length
  const eye=post.frame(32,24,{...q,samples:0},true)
  post.finish(eye,camera,q,1,null,run)
  const capture=records.slice(before)
  assert.equal(capture.length,4)
  assert.equal(capture.at(-1).snap,false)
  assert.deepEqual(capture.at(-1).px,[1/32,1/24])
  assert.deepEqual(capture.at(-1).fine,[1/32,1/24])
  post.dispose()
})

test('a x5 picture and capture leave later picture uniforms, targets, and passes stable',()=>{
  const records=[]
  let target=null
  const gl={extensions:{has:()=>true},capabilities:{maxSamples:0},setRenderTarget(value){target=value},render(mesh){
    const u=mesh.material.uniforms
    if(!u.px)return
    records.push({target:target?`${target.width}x${target.height}`:null,px:u.px.value.toArray(),fine:u.fine.value.toArray(),snap:u.snap.value,
      projection:u.projection.value.toArray(),clip:u.clip.value.toArray(),exposure:u.exposure.value,slices:u.slices.value,
      soften:u.soften.value,glow:u.glow.value})
  }}
  const post=createPost(gl),q={samples:0,slices:2,probe:false}
  const camera={near:.1,far:100,isOrthographicCamera:false,projectionMatrix:{elements:[1,0,0,0,0,1]}}
  const run=(_,fn)=>fn()
  const draw=(capture=false,out=null)=>{
    const input=post.frame(out?320:64,out?240:48,q,capture)
    post.finish(input,camera,q,1,capture,run,0,out)
  }
  draw(true)
  const captureBefore=records.splice(0)
  draw(false,{w:64,h:48})
  records.length=0
  draw(true)
  const captureAfter=records.splice(0)
  assert.deepEqual(captureAfter,captureBefore)
  draw()
  const plain=records.splice(0)
  draw(false,{w:64,h:48})
  records.length=0
  draw()
  const after=records.splice(0)
  assert.deepEqual(after,plain)
  post.dispose()
})

test('graphics place uses only its supplied container and reports a refused step',async()=>{
  class Node{
    constructor(tag){this.tagName=tag.toUpperCase();this.nodeType=1;this.children=[];this.attrs={};this.style={setProperty(){}}}
    append(...nodes){this.children.push(...nodes.map(n=>typeof n==='string'?{nodeType:3,data:n,get textContent(){return this.data}}:n))}
    get lastChild(){return this.children.at(-1)}
    replaceChildren(...nodes){this.children=[...nodes]}
    setAttribute(k,v){this.attrs[k]=String(v)}
    getAttribute(k){return this.attrs[k]??null}
    get textContent(){return this._text??this.children.map(n=>n.textContent??'').join('')}
    set textContent(value){this._text=String(value);this.children=[]}
  }
  const prior=globalThis.document
  globalThis.document={createElement:tag=>new Node(tag),activeElement:null,getElementById(){throw Error('unexpected page lookup')}}
  try{
    const state={detail:5,shadows:'medium',effects:'medium',surfaces:'medium',size:'medium',world:'full',auto:true,step:'medium'}
    const calls=[],messages=[],intervals=new Map()
    let detail={asked:5,drawn:4}
    let timerId=0
    const oldSet=globalThis.setInterval,oldClear=globalThis.clearInterval
    globalThis.setInterval=(fn,ms)=>{const id=++timerId;intervals.set(id,{fn,ms});return id}
    globalThis.clearInterval=id=>intervals.delete(id)
    const graphics={view:()=>state,step:name=>{calls.push(name);return {ok:false,asked:2,drawn:1,now:1}},set:(key,value)=>{calls.push([key,value]);return {ok:false,asked:value,drawn:2,now:1}}}
    const root=new Node('main'),place=graphicsPanel(root,{get:name=>state[name],
      set:(name,value)=>name==='step'?graphics.step(value):graphics.set(name,value),info:()=>({pictures:0,detail:{...detail,points:64000}}),toast:value=>messages.push(String(value))})
    const all=[]
    const walk=n=>{if(n.tagName==='BUTTON')all.push(n);for(const child of n.children||[])walk(child)}
    walk(root)
    const findNotice=()=>{
      let found
      const visit=n=>{if(n.tagName==='P'&&n.textContent.includes('Picture detail ×5 does not fit'))found=n;for(const child of n.children||[])visit(child)}
      visit(root)
      return found
    }
    all.find(n=>n.attrs['data-en-label']==='Low').onclick()
    await new Promise(setImmediate)
    assert.deepEqual(calls,['low'])
    assert.equal(messages.length,1)
    assert.match(messages[0],/×2/)
    assert.match(messages[0],/×1/)
    assert.equal(all.find(n=>n.attrs['data-en-label']==='Medium').getAttribute('aria-pressed'),'true')
    assert.equal(all.find(n=>n.attrs['data-en-label']==='Low').getAttribute('aria-pressed'),'false')
    const step=n=>all.find(b=>b.value===n)
    assert.equal(step(4).getAttribute('aria-pressed'),'true')
    assert.match(root.textContent,/Picture detail ×5 does not fit this window\. Drawn at ×4\./)
    step(3).onclick()
    await new Promise(setImmediate)
    assert.deepEqual(calls.at(-1),['detail',3])
    assert.equal(messages.length,2)
    assert.equal(step(3).getAttribute('aria-pressed'),'false','a refused step is not shown as chosen')
    assert.equal(step(4).getAttribute('aria-pressed'),'true')
    assert.equal(intervals.size,0)
    place.open()
    assert.equal(intervals.size,1)
    detail={asked:5,drawn:5}
    intervals.values().next().value.fn()
    assert.equal(step(5).getAttribute('aria-pressed'),'true')
    assert.equal(findNotice().hidden,true)
    place.close()
    assert.equal(intervals.size,0)
    place.dispose()
    assert.match(root.textContent,/Only the sun and the moon cast shadows/)
    globalThis.setInterval=oldSet
    globalThis.clearInterval=oldClear
  }finally{if(prior===undefined)delete globalThis.document;else globalThis.document=prior}
})

test('thin primitive growth is scoped, restored, and leaves other materials alone',()=>{
  let grow=1,calls=0
  const direct=function(camera,scene,geometry,material){calls++;assert.equal(this.tag,'renderer');return material}
  let wrapped=growThin(direct,()=>grow)
  const ctx={tag:'renderer'},ordinary=Object.freeze({opacity:.4}),mesh={isMesh:true}
  wrapped.call(ctx,null,null,null,ordinary,mesh)
  assert.equal(calls,1)
  const points={isPoints:true},pointMaterial={isPointsMaterial:true,size:4}
  const untouched={isPointsMaterial:true,size:4}
  wrapped.call(ctx,null,null,null,untouched,points)
  assert.equal(untouched.size,4)
  grow=3
  wrapped=growThin(function(camera,scene,geometry,material){calls++;assert.equal(material.size,12);return material},()=>grow)
  wrapped.call(ctx,null,null,null,pointMaterial,points)
  assert.equal(pointMaterial.size,4)
  assert.throws(()=>growThin(()=>{throw Error('draw failed')},()=>grow).call(ctx,null,null,null,pointMaterial,points),/draw failed/)
  assert.equal(pointMaterial.size,4)
  const line={isLine:true},lineMaterial={isLineBasicMaterial:true,transparent:true,opacity:.4}
  wrapped=growThin(function(camera,scene,geometry,material){calls++;assert.equal(material.opacity,1);return material},()=>grow)
  wrapped.call(ctx,null,null,null,lineMaterial,line)
  assert.equal(lineMaterial.opacity,.4)
  assert.equal(calls,4)
  grow=1
  wrapped=growThin(direct,()=>grow)
  assert.doesNotThrow(()=>wrapped.call(ctx,null,null,null,ordinary,mesh))
})

test('light shadow steps set intensity and stop refreshing an existing off map',async()=>{
  const priorFetch=globalThis.fetch,priorWarn=console.warn
  globalThis.fetch=async()=>{throw Error('no sky fetch in this test')}
  console.warn=()=>{}
  try{
    const light=createLight({extensions:{has:()=>false},info:{memory:{geometries:0}},shadowMap:{}})
    const scene=new T.Scene()
    const camera={position:new T.Vector3(0,1,4),getWorldDirection(out){return out.set(0,0,-1)}}
    light.set({s:{sky:{hour:10},people:{}}})
    light.prepare(scene,camera,1/60,{...qualityTiers.high,...shadowSteps.off},()=>{})
    assert.equal(light.sun.shadow.intensity,0)
    light.sun.shadow.map={dispose(){}}
    light.prepare(scene,camera,1/60,{...qualityTiers.high,...shadowSteps.off},()=>{})
    assert.equal(light.sun.shadow.needsUpdate,false)
    light.prepare(scene,camera,1/60,{...qualityTiers.low},()=>{})
    assert.equal(light.sun.shadow.intensity,1)
    assert.equal(light.sun.shadow.mapSize.x,768)
    await light.ready
    light.dispose()
  }finally{globalThis.fetch=priorFetch;console.warn=priorWarn}
})

test('studiopanel light graphics action uses the graphics step API',async()=>{
  const source=await readFile(new URL('../web/studiopanel.js',import.meta.url),'utf8')
  assert.match(source,/app\.graphics\.step\('low'\)/)
})

test('the programs of the bigger picture are ready before its first picture',()=>{
  let target='page'
  const compiled=[]
  const gl={extensions:{has:()=>true},capabilities:{maxSamples:0},getRenderTarget:()=>target,setRenderTarget(v){target=v},
    compile(mesh){compiled.push([target&&target.width,Boolean(mesh.material.uniforms.big)])}}
  const post=createPost(gl)
  post.buffers(60,40,{samples:0,slices:2,probe:false},[120,80])
  post.warmFine()
  assert.deepEqual(compiled,[[120,false],[null,true]])
  assert.equal(target,'page')
  post.dispose()
})

test('the place reaches every switch by its name',()=>{
  const prefs={quality:'mid'},g=createGraphics({prefs})
  for(const name of ['step','detail','shadows','effects','surfaces','size','world','auto'])assert.notEqual(g.get(name),undefined,name)
  g.change('shadows','off')
  assert.equal(g.get('shadows'),'off')
  assert.equal(g.get('step'),'custom')
  g.change('step','medium')
  assert.equal(g.get('step'),'medium')
  assert.equal(prefs.graphics.auto,false)
  const automatic={quality:'mid'},auto=createGraphics({prefs:automatic})
  auto.set('auto',true)
  auto.step('medium')
  assert.equal(automatic.graphics,undefined)
})

test('an unfit stored detail does not block other graphics changes',()=>{
  let saves=0
  const prefs={quality:'mid',graphics:{...steps.high,detail:5,auto:false,base:'mid'}}
  const g=createGraphics({prefs,save:()=>saves++,apply:()=>({ok:false,asked:5,drawn:3})})
  assert.equal(g.set('shadows','off').ok,true)
  assert.equal(prefs.graphics.shadows,'off')
  assert.equal(saves,1)
  const again=g.set('detail',5)
  assert.equal(again.ok,false)
  assert.equal(again.asked,5)
  assert.equal(again.now,3)
  assert.equal(prefs.graphics.detail,5)
  assert.equal(g.set('detail',4).ok,true)
  const lowPrefs={quality:'mid',graphics:{...steps.medium,detail:1,auto:false,base:'mid'}}
  const low=createGraphics({prefs:lowPrefs,apply:()=>({ok:false,drawn:1})})
  assert.equal(low.set('detail',5).ok,false)
  assert.equal(lowPrefs.graphics.shadows,'medium')
  const highPrefs={quality:'mid',graphics:{...steps.high,detail:5,auto:false,base:'mid'}}
  const high=createGraphics({prefs:highPrefs,apply:()=>({ok:false,drawn:1})})
  assert.equal(high.step('high').ok,true)
  assert.equal(highPrefs.graphics.detail,2)
})

test('medium preserves the player choice to keep automatic lowering off',()=>{
  const prefs={quality:'mid'},g=createGraphics({prefs})
  g.set('auto',false)
  g.step('high')
  g.step('medium')
  assert.equal(g.get('auto'),false)
  assert.equal(g.get('step'),'medium')
  assert.deepEqual(resolveGraphics(prefs).base,resolveGraphics({quality:'mid'}).base)
  assert.equal(resolveGraphics(prefs).picture.shadows,'medium')
  assert.equal(resolveGraphics(prefs).picture.detail,1)
})

test('adopt removes stale choices and keeps automatic lowering off',()=>{
  const custom={...steps.high,detail:5,auto:false,base:'low'}
  const prefs={quality:'mid',graphics:custom}
  assert.equal(adopt(prefs),true)
  assert.equal(prefs.graphics.base,'mid')
  assert.equal(prefs.graphics.auto,false)
  assert.equal(prefs.graphics.detail,1)
  assert.equal(adopt(prefs),false)
  const automatic={quality:'high',graphics:{...custom,auto:true}}
  assert.equal(adopt(automatic),true)
  assert.equal('graphics' in automatic,false)
  const old={quality:'high',graphics:custom}
  for(const quality of ['mid','high','mid']){
    old.quality=quality
    adopt(old)
    assert.notEqual(readGraphics(old).detail,5)
  }
})

test('Settings keeps the legacy picture quality list and opens Graphics',()=>{
  class Node{
    constructor(tag){this.tagName=tag.toUpperCase();this.nodeType=1;this.children=[];this.attrs={};this.style={setProperty(){}}}
    append(...nodes){this.children.push(...nodes.map(n=>typeof n==='string'?{nodeType:3,data:n,get textContent(){return this.data}}:n))}
    get lastChild(){return this.children.at(-1)}
    replaceChildren(...nodes){this.children=[...nodes]}
    setAttribute(k,v){this.attrs[k]=String(v)}
    getAttribute(k){return this.attrs[k]??null}
    get textContent(){return this._text??this.children.map(n=>n.textContent??'').join('')}
    set textContent(value){this._text=String(value);this.children=[]}
  }
  const prior=globalThis.document
  globalThis.document={createElement:tag=>new Node(tag),activeElement:null}
  try{
    let opened=0
    let hud=false
    const app={room:{s:{},h:{settings:{}},send(){},live:false},prefs:{quality:'mid',tags:true},keep(){},quality(){},openGraphics(){opened++},openVoices(){},hudNames:()=>hud}
    const updates=[],panels=createPanels(app),nodes=panels.make.settings(controls(updates)),all=[]
    const walk=n=>{if(n.tagName==='BUTTON'||n.tagName==='SELECT')all.push(n);for(const child of n.children||[])walk(child)}
    walk({children:nodes})
    const graphics=all.find(n=>n.tagName==='BUTTON'&&n.attrs['data-en-label']==='Graphics settings')
    assert.ok(graphics)
    graphics.onclick()
    assert.equal(opened,1)
    assert.ok(all.some(n=>n.tagName==='SELECT'&&n.children.map(o=>o.value).join(',')==='low,mid,high'))
    // Name tags says why it shows nothing while the HUD draws its own names.
    const find=n=>n.id==='tags-hud-note'?n:(n.children||[]).map(find).find(Boolean),hint=find({children:nodes})
    for(const on of [false,true,false]){hud=on;for(const update of updates)update();assert.equal(hint.hidden,!on)}
  }finally{if(prior===undefined)delete globalThis.document;else globalThis.document=prior}
})

test('only the pass that draws the canvas breaks up brightness bands, never eyes, thumbnails or the larger picture',()=>{
  const seen=[]
  let target=null
  const gl={extensions:{has:()=>true},capabilities:{maxSamples:0},setRenderTarget(value){target=value},render(mesh){
    const {uniforms,fragmentShader}=mesh.material
    if(fragmentShader.includes('ditherStep'))seen.push({canvas:!target,on:uniforms.dither?.value??true})
  }}
  const camera={near:.1,far:100,isOrthographicCamera:false,projectionMatrix:{elements:[1,0,0,0,0,1]}}
  const q={samples:0,slices:0,probe:false},run=(_,fn)=>fn()
  const post=createPost(gl),thumbnail=createPost(gl,true)
  const eye={width:64,height:48}
  post.finish(post.frame(64,48,q,false),camera,q,1,null,run)
  post.finish(post.frame(64,48,q,true),camera,q,1,eye,run)
  post.finish(post.frame(128,96,q,false),camera,q,1,null,run,0,{w:64,h:48})
  thumbnail.finish(thumbnail.frame(64,48,q,false),camera,q,1,null,run)
  assert.deepEqual(seen,[{canvas:true,on:true},{canvas:false,on:false},{canvas:false,on:false},{canvas:true,on:true},{canvas:true,on:false}])
  post.dispose();thumbnail.dispose()
})
