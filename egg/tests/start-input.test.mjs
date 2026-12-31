import test from 'node:test'
import {msg} from '../web/lang.js'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createPictureGate} from '../web/picture-gate.js'

const gate=createPictureGate()
for(const hz of [60,90,120,144,165,240]){
  const render=createPictureGate()
  let count=0
  for(let i=0;i<hz*10;i++)if(render(Math.round(i*10000/hz)/10))count++
  assert.equal(count,600,'ten seconds at '+hz+' Hz')
}
assert.equal(gate(0),true)
assert.equal(gate(16),false)
assert.equal(gate(16.7),true)
assert.equal(gate(33.4),true)

const waiting=createPictureGate()
assert.equal(waiting(0),true)
assert.equal(waiting(16.7,true),false)
assert.equal(waiting(33.4,true),false)
assert.equal(waiting(50.1,true),true)
assert.equal(waiting(66.8,true),false)
assert.equal(waiting(83.5,false),true)

const mixed=createPictureGate()
assert.equal(mixed(0),true)
assert.equal(mixed(8,true),false)
assert.equal(mixed(16.7,true),false)
assert.equal(mixed(25,true),false)
assert.equal(mixed(33.4,true),true)
assert.equal(mixed(50.1,true),false)
assert.equal(mixed(66.8,true),false)
assert.equal(mixed(83.5,true),true)

const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8')
const hud=readFileSync(new URL('../web/hud.js',import.meta.url),'utf8')
const panels=readFileSync(new URL('../web/panels.js',import.meta.url),'utf8')
assert.ok(app.indexOf('drive(dt)')<app.indexOf('pictures(now'), 'movement input stays ahead of the picture gate')
assert.match(app,/else if\(asleep\)\{scene\.render\(/)
assert.match(app,/scene\.picture\?\.loading/)
assert.match(app,/now-lastPicture/)
assert.doesNotMatch(hud,/root\.client(?:Width|Height)/)
assert.match(hud,/resume\(\)\{resize\.observe\(root\)\}/)
assert.match(hud,/resize\.disconnect\(\)/)
// The chat log sticks to its end through the panel's scrollTo helper, which skips writes of less than a pixel.
assert.match(panels,/if\(stickBottom\)(?:log\.scrollTop=log\.scrollHeight|scrollTo\(log\.scrollHeight\))/)
console.log('start input pictures', '60 fps cap and two input skips passed')

test('toolbar Stop cancels pending input before sending and only confirms a sent stop',()=>{
  const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8')
  const top=html.split('<header id="top">')[1].split('</header>')[0]
  assert.deepEqual([...top.matchAll(/id="(\w+)"/g)].slice(0,3).map(m=>m[1]),['pace','toolbarStop','quit'])
  const sent=[],notices=[],order=[]
  let connected=true
  const buttons={toolbarStop:{},stopAll:{click(){this.onclick()}},freeAll:{},command:{cancelPending(){order.push('cancel')}}}
  const room={s:{minds:{Leo:{},Nia:{}}},send(...args){order.push('send');sent.push(args);return connected}}
  runInNewContext(app.split('\n').filter(l=>/^\$\('(toolbarStop|stopAll)'\)\.onclick=/.test(l)).join('\n'),
    {$:id=>buttons[id],room,msg,toast:message=>notices.push(String(message))})
  buttons.toolbarStop.onclick()
  assert.deepEqual(sent,[['stop','everyone']])
  assert.deepEqual(order,['cancel','send'])
  assert.deepEqual(notices,['Stopped: Leo, Nia'])
  connected=false
  buttons.toolbarStop.onclick()
  assert.deepEqual(order,['cancel','send','cancel','send'])
  assert.deepEqual(notices,['Stopped: Leo, Nia'])
})

// Drive Studio's frame body with a stationary room and no graphics context.
const s={paused:true,people:{You:{}}},scene={picture:{},render(){draws++}}
let draws=0,updates=0,now=0,pending=false
const fixture={
  pixelController:{observe(){},scale:1},pixelBase:[1,1300000],viewerBuffer:()=>false,
  scene,room:{view:()=>s,h:{}},view:'Orbit',app:{tool:{kind:'select'}},held:new Set(),
  sound:{update(){updates++}},pictures:createPictureGate(),drive(){},preview(){},panels:{preview:v=>v},showStepView(){},readGraphics:()=>({}),observerDraw:null,observerFrame:null,
  carFrame(){},lensOf(){},director:{},toast(){},prefs:{tags:true},$:()=>({hidden:true}),document:{hidden:false},
  navigator:{scheduling:{isInputPending:()=>pending}},requestAnimationFrame(){},performance:{now:()=>0}
}
const loop=runInNewContext(app.slice(app.indexOf('let repaint='),app.indexOf('const building='))+
  app.slice(app.indexOf('let last=performance.now()'),app.lastIndexOf('animation=requestAnimationFrame(frame)'))+
  '({frame,redraw})',fixture)
const tick=()=>loop.frame(now+=1000/60)
for(let i=0;i<720;i++)tick()
assert.equal(draws,1)
assert.equal(updates,720)
loop.redraw();pending=true;tick();tick();tick()
assert.equal(draws,2)
pending=false;fixture.document.hidden=true;loop.redraw();tick()
assert.equal(draws,2)
fixture.document.hidden=false;tick()
assert.equal(draws,3)
scene.picture.loading=true;tick();tick()
assert.equal(draws,5)
scene.picture.loading=false;s.paused=false
for(let i=0;i<60;i++)tick()
assert.equal(draws,65)
