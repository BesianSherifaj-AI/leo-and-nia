import assert from 'node:assert/strict'
import test from 'node:test'
import {stageBasis,stageDrive,stagePanel,stagePull,stageStep} from '../web/stagepanel.js'
import {stageMoves} from '../web/stage.js'
import {controls} from '../web/ui.js'
import {flush,makeDocument} from './screen-dom.mjs'

let checks=0
function near(actual,expected){
  checks++
  for(const [key,value] of Object.entries(expected))assert.ok(Math.abs(actual[key]-value)<1e-8,key+' '+actual[key]+' should be '+value)
}
const origin={x:0,y:1,z:9.18},right={x:1,z:0,scale:200},pressed=(...keys)=>new Set(keys)
const project=(x,y,z)=>({x:.5+x*.2,y:.5-y*.2+z*.01})
near(stageBasis(project,origin,1000),right)
assert.equal(stageBasis(()=>null,origin,1000),null)
assert.equal(stageBasis(()=>({x:0,y:0}),origin,1000),null)
const side=stageBasis((x,y,z)=>({x:.5-z*.2,y:.5-y*.2}),origin,1000)
near(side,{x:0,z:-1,scale:200})
near(stagePull(right,50,-80,false),{x:.25,y:.4,z:0})
near(stagePull(right,50,-80,true),{x:.25,y:0,z:-.4})
near(stagePull(side,50,-80,true),{x:-.4,y:0,z:-.25})
near(stagePull(right,5000,9000,false),{x:1,y:-1,z:0})
near(stageDrive(pressed('up','right','cw'),null,null,right),{x:Math.SQRT1_2,z:-Math.SQRT1_2,turn:1})
near(stageDrive(pressed('up','ccw'),null,null,side),{x:-1,z:0,turn:-1})
near(stageDrive(pressed('up','down','ccw','cw'),null,null,right),{x:0,z:0,turn:0})
near(stageDrive(pressed(),{axes:[.17,-.15,.18]},null,right),{x:0,z:0,turn:0})
near(stageDrive(pressed(),{axes:[-.59,0,1]},null,right),{x:-.5,z:0,turn:1})
near(stageDrive(pressed(),null,{x:4,z:0,turn:-3},right),{x:1,z:0,turn:-1})
for(const move of stageMoves)assert.deepEqual(stageStep('move:'+move),{move})
assert.deepEqual(stageStep('crouch',.25),{op:'crouch',amount:.25})
assert.deepEqual(stageStep('pose:Wide: arms',2),{pose:'Wide: arms',seconds:2})
assert.deepEqual(stageStep('joint',40,'leftElbow'),{op:'pose',joint:'leftElbow',amount:40})
assert.deepEqual(stageStep('raise',1.4,'right'),{op:'raise',amount:1.4,target:'right'})
console.log('Stage panel ·',checks+6+stageMoves.length,'checks · fail 0')

test('Viewers has a default-off Orders switch and an independent Send to Orders button',async t=>{
  const before=globalThis.document,document=makeDocument('<body><div id="world"></div></body>')
  globalThis.document=document
  t.after(()=>{if(before===undefined)delete globalThis.document;else globalThis.document=before})
  const wish={id:'a1',who:'Leo',user:'River',text:'wave',mode:'ask'}
  const kept={...wish,id:'a2',held:true}
  let stage={enabled:true,autoOrders:false,queue:[wish,kept]}
  const callbacks=[],sent=[],c=controls(callbacks)
  const refresh=()=>callbacks.forEach(fn=>fn())
  const app={status:()=>({stage}),refresh,tone:()=>'',toast:msg=>assert.fail(msg),
    room:{s:{},h:{},async api(path,data){
      sent.push([path,data])
      return {...stage,...(data.op==='set'?{autoOrders:data.autoOrders}:{queue:[],current:{...wish,mode:'order',pending:true}})}
    }}}
  const [panel]=stagePanel(c,app)
  document.body.append(panel);refresh()
  const find=label=>panel.querySelector('[data-en-label="'+label+'"]')
  find('Viewers').click()
  const toggle=find('Viewer orders go to Orders by themselves').firstElementChild
  assert.ok(!toggle.checked)
  toggle.checked=true;toggle.onchange()
  await flush()
  assert.deepEqual(sent,[['stage',{op:'set',autoOrders:true}]])
  assert.ok(panel.querySelector('button[aria-label="Play this wish"]'))
  const marks=panel.querySelectorAll('.stage-request').map(row=>!!row.querySelector('[data-held]'))
  assert.deepEqual(marks,[false,true])
  stage={...stage,queue:[wish],poll:{options:[wish]}};refresh()
  assert.equal(find('Send to Orders'),null)
  stage={...stage,poll:null,current:{id:'busy'}};refresh()
  assert.equal(find('Send to Orders').disabled,true)
  stage={...stage,current:null};refresh()
  find('Send to Orders').click()
  await flush()
  assert.deepEqual(sent.at(-1),['stage',{op:'order',id:wish.id}])
  assert.equal(find('Send to Orders'),null)
})
