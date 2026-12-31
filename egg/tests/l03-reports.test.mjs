import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {isDay} from '../web/sky-phase.js'
import {viewport} from '../web/picture-tasks.js'
import {viewerBuffer} from '../web/render29/pixel-controller.js'
const read=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8')
test('clean picture has a full-width stage grid',()=>{
  const css=read('studio.css')
  assert.match(css,/body\.clean\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\)[^}]*grid-template-areas:\s*"stage"/)
  assert.match(css,/body\.clean #stage\s*\{[^}]*grid-area:\s*stage/)
})
test('the Studio clock uses the shared day rule result',()=>{
  const app=read('app.js'),clock=app.slice(app.indexOf('  const day=',app.indexOf('function renderRefresh()')),app.indexOf('  const screens=status?'))
  const refresh=new Function('s','isDay','clock','localize','msg','dateMessage',clock)
  const sky={hour:16+44.25/60,sun:{alt:-4}},seen=[],label={dataset:{}}
  for(const isDay of [true,false])refresh({sky},input=>{assert.equal(input,sky);return isDay},label,(_,value)=>seen.push(value),key=>key.replace('{time}','16:44'),()=>{})
  assert.deepEqual(seen,['Day 16:44','Night 16:44'])
})

test('sun altitude takes precedence and clock fallback remains available',()=>{
  assert.equal(isDay({hour:16+44/60,sun:{alt:-4}}),false)
  assert.equal(isDay({hour:16+44/60,sun:{alt:0}}),true)
  assert.equal(isDay({hour:16+44/60}),true)
  assert.equal(isDay({hour:22}),false)
})

test('the catalog scanner can see each Studio Directing label',()=>{
  const part=read('app.js').split('function syncDirecting(){')[1].split('function cams(){')[0]
  const keys=[...part.matchAll(/\bmsg\('([^']+)'(?:\)|,)/g)].map(match=>match[1])
  for(const label of ['Building and object tools','Show directing','Directing','{name}’s eyes','Follow {name}','Orbit','Overhead','Telescope','Director','Reset'])assert.ok(keys.includes(label),label)
})

test('H gives the first Studio draw the new canvas dimensions and aspect before ResizeObserver',()=>{
  const app=read('app.js'),scene=read('scene.js')
  const clean=app.slice(app.indexOf('function clean(on)'),app.indexOf('function drive(dt)'))
  const syncViewport=scene.split('\n').find(line=>line.trimStart().startsWith('function syncViewport('))
  const drawLine=app.split('\n').find(line=>line.trimStart().startsWith('const draw=(!idle||repaint)'))
  const firstDraw=scene.slice(scene.indexOf('function render(state,chosen='),scene.indexOf('    animals?.update'))
  const setup=new Function('layout','screen','draws','canvas','viewerBuffer',`
    let cleanFrame=false,aspect=1,mode='Orbit',width=0,height=0,serial=0,latest,lastCam,eyeYaw,eyePitch,eyeZoom
    const clock={},decor=true,window={devicePixelRatio:1},options={},sync=()=>{},clearFrame=()=>{}
    const picture={due:()=>true,changeView(){},gl:{domElement:canvas},resize(w,h,ratio){draws.push([w,h]);canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)}}
    const viewer={picture,viewportSize:screen.size}
    const view=(s,mode,aspect)=>{draws.push(aspect)}
    let repaint=false
    const invalidate=()=>{repaint=true},toast=()=>{},msg=s=>s,observe=()=>{}
    ${syncViewport}
    const scene={syncViewport}
    ${clean}
    ${firstDraw}}
    function firstFrame(){
      const idle=true,now=1,pictures=()=>false,navigator={},document={hidden:false},asleep=screen.asleep
      ${drawLine}
      if(draw)render({})
      cleanFrame=repaint=false
    }
    return {clean,render,firstFrame}
  `)
  const old=globalThis.ResizeObserver,oldWindow=globalThis.window
  globalThis.window={devicePixelRatio:1}
  let resized
  globalThis.ResizeObserver=class {constructor(run){resized=run}observe(){}disconnect(){}}
  try{
    for(const [normal,full] of [[[720,540],[1300,790]],[[590,350],[590,760]]]){
      const canvas={clientWidth:normal[0],clientHeight:normal[1]},draws=[]
      const screen=viewport(canvas,()=>{}),layout={clean(on){[canvas.clientWidth,canvas.clientHeight]=on?full:normal}}
      const studio=setup(layout,screen,draws,canvas,viewerBuffer)
      studio.render({});assert.deepEqual(draws.splice(0),[normal,normal[0]/normal[1]])
      for(const [on,size] of [[true,full],[false,normal]]){
        studio.clean(on)
        studio.firstFrame()
        assert.deepEqual(draws.splice(0),[size,size[0]/size[1]])
        resized([{contentRect:{width:size[0],height:size[1]}}])
      }
      screen.dispose()
    }
  }finally{globalThis.ResizeObserver=old;if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow}
})
