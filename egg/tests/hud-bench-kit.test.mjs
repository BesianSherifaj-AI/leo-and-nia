import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {OrthographicCamera, PerspectiveCamera, Vector3} from '../web/vendor/three.module.min.js'
import {createObserver} from '../web/hud/index.js'
import {loadStudio} from './fixtures/hud-studio.mjs'
import {shotLists} from '../../tools/hud/bench/make-shots.mjs'
import {writeReport} from '../../tools/hud/bench/report.mjs'

const probe = readFileSync(new URL('../../tools/hud/bench/probe.js',import.meta.url),'utf8')
const sandbox = {}
new Function('window',probe)(sandbox)
const {percentile,project,overlap,unionArea,contrast} = sandbox.hudBench.helpers
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-8,`${a} ≈ ${b}`)

test('percentiles, rectangle area and WCAG luminance',() => {
  const list = [20,1,5,10,NaN]
  assert.equal(percentile(list,.5),7.5)
  close(percentile(list,.95),18.5)
  assert.equal(percentile([],.95),null)
  assert.deepEqual(list,[20,1,5,10,NaN])
  const a = {left:0,top:0,right:10,bottom:10}, b = {left:5,top:4,right:12,bottom:9}
  assert.equal(overlap(a,b),25)
  assert.equal(unionArea([a,b]),110)
  assert.equal(overlap(a,{...b,left:10}),0)
  close(contrast([0,0,0],[255,255,255]),21)
  close(contrast([255,0,0],[255,255,255]),3.9984767707539985)
  close(contrast([99,99,99],[99,99,99]),1)
})

test('independent projection matches three.js for 200 deterministic random points and cameras',() => {
  let seed = 37
  const rand = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32
  const point = () => new Vector3(rand()*12-6,rand()*8-4,rand()*12-6)
  for (let i = 0; i < 200; i++) {
    const cam = i%2 ? new PerspectiveCamera(30+rand()*55,1+rand()*2,.15,40) : new OrthographicCamera(-7,5,4,-3,.1,55)
    cam.position.copy(point()); cam.lookAt(point()); cam.updateMatrixWorld()
    const sample = point(), ndc = sample.clone().project(cam), local = sample.clone().applyMatrix4(cam.matrixWorldInverse)
    const viewport = {left:20+rand()*300,top:30+rand()*180,width:200+rand()*800,height:100+rand()*600}
    const result = project(sample.toArray(),cam.matrixWorldInverse.elements,cam.projectionMatrix.elements,viewport)
    close(result.x,viewport.left+(1+ndc.x)*viewport.width/2)
    close(result.y,viewport.top+(1-ndc.y)*viewport.height/2)
    assert.equal(result.behind,local.z >= 0)
    assert.equal(result.outside,ndc.toArray().some(value => Math.abs(value)>1))
  }
})

test('readability detects the two inspector ellipses and a floating Studio control from rectangles',t => {
  const bounds = (left,top,right,bottom) => ({left,top,right,bottom,width:right-left,height:bottom-top})
  const box = (id,rectangle,parentElement,textContent = '') => ({id,parentElement,textContent,
    clientLeft:0,clientTop:0,clientWidth:rectangle.width,clientHeight:rectangle.height,scrollWidth:rectangle.width,
    getBoundingClientRect:() => rectangle,getClientRects:() => [rectangle],closest:() => null,getAttribute:() => null})
  const root = box('observer',bounds(0,0,1440,900)), rail = box('observer-inspector',bounds(1180,240,1400,800),root)
  const button = box('newScreen',bounds(1310,750,1430,786),null,'New screen')
  root.querySelectorAll = selector => selector.startsWith(':scope') ? [rail] : []
  root.contains = node => !!node.parentElement
  const text = ['Last operation reported success','Build recorded · 113.02 world s']
  const lines = text.map((data,i) => {
    const y = 330+i*30, parentElement = box('line',bounds(1188,y,1378,y+22),rail)
    parentElement.scrollWidth = 220
    return {data,parentElement,glyphs:[bounds(1188,y,1408,y+21)]}
  })
  const globals = {NodeFilter:{SHOW_TEXT:4},getComputedStyle:node => ({visibility:'visible',opacity:'1',fontSize:'13px',
    backgroundImage:'none',backgroundColor:node === rail ? 'rgb(0,0,0)' : 'rgba(0,0,0,0)', color:'rgb(255,255,255)',
    overflowX:node.id === 'line' ? 'hidden' : 'visible',overflowY:'visible'}),document:{querySelectorAll:() => [button],
    createTreeWalker(){let i = 0; return {nextNode:() => lines[i++]}},
    createRange(){let node; return {selectNodeContents(value){node=value},getClientRects:() => node.glyphs}}}}
  for (const [name,value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{configurable:true,value})
    t.after(() => { if (old) Object.defineProperty(globalThis,name,old); else delete globalThis[name] })
  }
  const still = sandbox.hudBench.helpers.readable(root,null,null,[])
  assert.deepEqual(still.clipped.map(item => item.text),text)
  assert.deepEqual(still.collisions,[{hud:'observer-inspector',studio:'New screen',px2:3240}])
  assert.equal(still.minFont,13)
  assert.equal(still.worstFive[0].ratio,21)
})

test('opt-in HUD timing reads the clock only while measuring and returns two copied 600-sample rings',async t => {
  const studio = await loadStudio()
  window.egg.observer.dispose()
  let frame,draw
  const observer = createObserver({root:studio.hud(),canvas:studio.$('world'),before:studio.$('help'),controls:() => [],
    storage:{getItem:() => '{"enabled":true,"labels":true,"inspector":false,"diagnostics":false,"dock":false}'},
    redraw(){},state:() => studio.room.s,picture:() => null,connection:() => studio.room,
    renderer:() => ({}),setFrame:(f,d) => { frame=f;draw=d }})
  t.after(() => observer.dispose())
  const original = Object.getOwnPropertyDescriptor(globalThis,'performance')
  let calls = 0, tick = 0
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:() => { calls++; return ++tick }}})
  t.after(() => Object.defineProperty(globalThis,'performance',original))
  const run = elapsed => { frame(0,false,false,true,17);draw(() => { tick+=elapsed }) }
  run(0)
  assert.equal(calls,0)
  assert.deepEqual(observer.samples(),{frame:[],draw:[],frameTotal:0,drawTotal:0,since:null})
  observer.measure(true)
  for (let i = 0; i < 605; i++) run(i)
  observer.measure(false)
  const before = calls
  run(600)
  assert.equal(calls,before)
  assert.equal(before,1+4*605)
  const measured = observer.samples()
  assert.equal(measured.since,1)
  assert.deepEqual([measured.frameTotal,measured.drawTotal],[605,605])
  assert.deepEqual(measured.frame,Array(600).fill(1))
  assert.equal(measured.draw.length,600)
  assert.deepEqual([measured.draw[0],measured.draw.at(-1)],[6,605])
  measured.frame[0] = -1
  measured.draw[0] = -1
  assert.equal(observer.samples().frame[0],1)
  assert.equal(observer.samples().draw[0],6)
  observer.measure(true)
  assert.deepEqual(observer.samples().draw,[])
})

test('picture lists embed the probe and retain separate ABBA and scale conditions',() => {
  const lists = JSON.parse(JSON.stringify(shotLists()))
  for (const [file,viewport,scale] of [['desktop.json',[1440,900],1],['narrow.json',[390,844],1],
    ['dpr2.json',[1440,900],2],['zoom200.json',[720,450],2]]) {
    assert.deepEqual(JSON.parse(readFileSync(new URL('../../docs/hud/bench/shots/'+file,import.meta.url),'utf8')),lists[file])
    const parsed = lists[file].map(entry => {
      assert.equal(entry.page,'studio'); assert.equal(entry.live,true)
      assert.deepEqual(entry.viewport,viewport); assert.equal(entry.scale,scale)
      assert.deepEqual(entry.steps[0],{wait_for:'.observer-master'})
      assert.equal(entry.steps[1].eval,probe+'\nreturn null')
      assert.equal(entry.steps[3].shot,entry.name)
      return JSON.parse(entry.steps[2].eval.match(/\.run\((.*)\)$/)[1])
    })
    for (const scenario of ['S1','S5','S4','S6']) {
      const runs = parsed.filter(run => run.scenario === scenario && run.phase === (['S1','S5'].includes(scenario) ? 'timing' : 'evidence'))
      if (['S1','S5'].includes(scenario)) assert.equal(parsed.filter(run => run.scenario === scenario && run.phase === 'evidence').length,runs.length)
      assert.equal(runs.map(run => run.variant).join(''),file === 'desktop.json' && ['S1','S5'].includes(scenario) ? 'ABBAAB' : 'AB')
      for (const run of runs) assert.deepEqual([run.warmup,run.window,run.condition],[10000,30000,file.slice(0,-5)])
    }
  }
})

test('report reads result files and reports signed deltas, 10% investigation, rejections and missing data',t => {
  const workspace = new URL('../../docs/hud/bench/',import.meta.url)
  const temp = mkdtempSync(fileURLToPath(new URL('.kit-test-',workspace)))
  const base = pathToFileURL(temp+'/'), paths = [], directories = []
  const dir = path => { directories.push(new URL(path,base)); mkdirSync(directories.at(-1)) }
  const save = (path,data) => { paths.push(new URL(path,base)); writeFileSync(paths.at(-1),data) }
  t.after(() => { for (const path of paths.reverse()) unlinkSync(path); for (const path of directories.reverse()) rmdirSync(path); rmdirSync(temp) })
  for (const path of ['docs/','docs/hud/','docs/hud/bench/','docs/hud/bench/runs/','docs/hud/bench/offline/']) dir(path)
  save('docs/hud/BENCHMARK.md',readFileSync(new URL('../../docs/hud/BENCHMARK.md',import.meta.url)))
  const state = {paused:false,speed:1,hour:12,weather:'clear',lights:'day',residents:[{name:'Leo',x:0,y:0,z:0}]}
  const page = {width:1440,height:900,dpr:1,runtime:'fixture',renderer:'fixture',frameCap:'native',quality:'mid',agentCount:2,dataset:'fixed',camera:{mode:'Orbit'},stateStart:state,stateMeasuredStart:state}
  const record = (variant,pair,values) => ({scenario:'S5',variant,phase:'timing',condition:'desktop',pair,run:pair,build:'test',page:{...page,initialSurfaces:variant==='B'?['labels']:[]},
    duration:1000,warmup:100,metrics:{frameP95Ms:900},samples:{hiddenSegments:0,
      labelWork:{placements:variant==='B'?10:0,raycasts:0},
      draws:Array.from({length:Math.floor(1000/values.frameP95Ms)+1},(_,i) => [i*values.frameP95Ms,0])}})
  const schedule = variant => ({...record(variant,1,{frameP95Ms:10}),phase:'evidence',
    samples:{labelWork:{placements:1,raycasts:0},panelSchedule:[{error:'failed'}]},metrics:{panelScheduleErrors:0}})
  const mismatched = {...record('B',4,{frameP95Ms:20}),page:{...page,renderer:'another',initialSurfaces:['labels']}}
  const unsampled = {...record('B',5,{frameP95Ms:20}),samples:undefined}
  const short = {...record('B',6,{frameP95Ms:20})}
  short.samples.draws.length=3
  const wrongState = record('B',7,{frameP95Ms:10})
  wrongState.page.stateMeasuredStart={...state,residents:[{name:'Leo',x:1,y:0,z:0}]}
  const unused = record('B',8,{frameP95Ms:10})
  unused.samples.labelWork.placements=0
  const hardware = (variant,offset) => {
    const run = record(variant,9+offset,{frameP95Ms:variant==='A'?16:17})
    run.page.renderer='GPU fixture'
    return run
  }
  const relativeInputs = [[10,12],[20,22],[10,11]]
  save('docs/hud/bench/runs/a.json',JSON.stringify([relativeInputs.map(([a],i) => record('A',i+1,{frameP95Ms:a})),schedule('A'),record('A',4,{frameP95Ms:10}),record('A',5,{frameP95Ms:10}),...([6,7,8].map(pair=>record('A',pair,{frameP95Ms:10})))]))
  save('docs/hud/bench/runs/b.json',JSON.stringify([relativeInputs.map(([,b],i) => record('B',i+1,{frameP95Ms:b})),schedule('B'),mismatched,unsampled,short,wrongState,unused]))
  save('docs/hud/bench/runs/hardware.json',JSON.stringify(['A','B'].flatMap(v => [0,1,2].map(i => hardware(v,i)))))
  save('docs/hud/bench/offline/s2.json',JSON.stringify({scenario:'S2',evidence:'measured offline, synthetic fixture',metrics:{crossResidentFrames:0},notes:[]}))
  const output = new URL('docs/hud/BENCHMARK.md',base)
  assert.deepEqual(writeReport(base),{runs:24,offline:1,issues:[]})
  const sheet = readFileSync(output,'utf8')
  writeReport(base)
  assert.equal(readFileSync(output,'utf8'),sheet)
  assert.match(sheet,/Frame interval p95 \(ms\) \| 10 \| 12 \| 2 \| 20% .*investigate — p95 regression above 10%/)
  assert.match(sheet,/Frame interval p95 \(ms\) \| 20 \| 22 \| 2 \| 10% .*recorded/)
  assert.match(sheet,/median of 3 matched pairs.*Frame interval p95 \(ms\) \| 10 \| 12 \| 2 \| 10% .*Matched WebGL renderer: fixture/)
  assert.match(sheet,/median of 3 matched pairs.*Frame interval p95 \(ms\) \| 16 \| 17 \| 1 \| 6.25% .*Matched WebGL renderer: GPU fixture/)
  assert.doesNotMatch(sheet,/median of 6 matched pairs/)
  assert.match(sheet,/pair timing 4.*Frame interval p95.*mismatched renderer/)
  for (const pair of [5,6,8])
    assert.match(sheet,new RegExp('pair timing '+pair+'.*Frame interval p95.*incomplete raw samples'))
  assert.match(sheet,/pair timing 7.*Frame interval p95.*mismatched stateMeasuredStart/)
  assert.match(sheet,/Scheduled actions failed.*reject — input gate failed/)
  assert.match(sheet,/unavailable: browser cannot enumerate retained listeners/)
  assert.match(sheet,/Cross-resident frames.*\| 0 .*measured offline, synthetic fixture/)
  assert.match(sheet,/not measured · defer — both runs missing/)
})

test('R5-18 | speed cleanup reads an uncertain result without retry and verifies a known restoration',async()=>{
  const {finishSpeed,acknowledgedPaceClick}=sandbox.hudBench.helpers
  const start={ownerEpoch:'fixture',revision:6,ownerTick:20,active:{speed:1}}
  const changed={...start,revision:7,ownerTick:21,active:{speed:3}}
  const writes=[], reads=[changed,changed,{...start,revision:8,ownerTick:22}]
  const send=()=>assert.fail('legacy speed command must not reach the wire')
  const room={send,settings:{
    read:async scope=>{assert.equal(scope,'world.sim'); return reads.shift()},
    apply:async (...args)=>{writes.push(args); return {ok:true,revisionAfter:8,appliedTick:22}}
  }}
  assert.deepEqual(await finishSpeed(room,start,true),{verified:false,speed:3,uncertain:true})
  assert.deepEqual(writes,[])
  assert.deepEqual(await finishSpeed(room,start,false),{verified:true,speed:1})
  assert.deepEqual(writes,[['world.sim',{speed:1},{expectedRevision:7}]])
  assert.throws(()=>acknowledgedPaceClick(room,()=>room.send('pause',false),3,8),/Unexpected pace button action/)
  assert.equal(room.send,send)
  assert.equal((await acknowledgedPaceClick(room,()=>room.send('setting','speed',3),3,8)).ok,true)
  assert.equal(room.send,send)
  assert.deepEqual(writes.at(-1),['world.sim',{speed:3},{expectedRevision:8}])
})

test('R5-17 | benchmark restores the exact saved HUD preference',async()=>{
  const raw=' { "enabled": false, "labels": false, "dock": true } '
  const studio=await loadStudio({},false,raw)
  const restore=window.egg.observer.saveBenchPreferences()
  studio.master().click()
  assert.notEqual(localStorage.getItem('egg.observer'),raw)
  restore()
  assert.equal(localStorage.getItem('egg.observer'),raw)
  assert.equal(studio.master().getAttribute('aria-pressed'),'false')
  assert.deepEqual(window.egg.picturePacing,{fps:60,maxInputSkips:2})
})
