import assert from 'node:assert/strict'
import {stageBasis,stageDrive,stagePull,stageStep} from '../web/stagepanel.js'
import {stageMoves} from '../web/stage.js'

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
