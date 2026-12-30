import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {put} from '../web/grid.js'
import {begin} from '../web/agenda.js'
import {activeApp,createLife,named} from '../web/life.js'
import {compile,siteReading,siteView} from '../web/agent.js'
import {applyAttention} from '../web/attention.js'
import {responds} from './lab/mind_game.mjs'
import {checkMarks} from '../web/checkMarks.js'
import {workStream} from '../web/workStream.js'
import {musicCommand} from '../web/band.js'
import {openApp} from '../web/deskapps.js'

{
  const s=createWorld(),site={x:-3,z:2,w:3,d:3}
  put(s,-2,0,3,['stone'])
  put(s,-3,1,2,['door'])
  put(s,-1,3,4,['pane'])
  put(s,0,5,3,['stone']) // Another project.
  assert.match(siteReading(s,site),/count 3, including 1 door or gate cell and 1 clear or window cell.*0 columns/)
  put(s,-2,5,3,['stone'])
  assert.match(siteView(s,site),/blocks under cover in 1 column\./)
  put(s,-2,2,3,['stone'])
  assert.match(siteReading(s,site),/0 columns/)
}
{
  assert.equal(activeApp({}),'sky')
  const screen={at:4,id:20,work:true},desk={app:'games',at:1,screen:19}
  assert.equal(activeApp({desk,screen}),'workshop')
  assert.equal(activeApp({desk:{...desk,screen:20},screen}),'games')
  assert.equal(activeApp({screen:{...screen,work:false}}),'code')
  assert.equal(activeApp({screen:{...screen,off:true}}),'sky')
}
{
  const s=createWorld(),a={log:[]},stream=workStream(s,'Leo',a,'stroke')
  const stroke={d:'M1 1L2 2',repeat:24}
  for(let index=0;index<3;index++)stream.take({piece:'stroke',index,stroke})
  assert.equal(a.ops.length,48)
  assert.throws(()=>stream.finish({strokes:[stroke,stroke,stroke]}),/48 strokes/)
}
{
  // A face in a residents own notation. The mark that is already on the sheet
  // and the finished answer are the same drawing, however it was written.
  const s=createWorld(),a={log:[]},stream=workStream(s,'Leo',a,'stroke')
  const face={d:'circle cx 95 cy 45 r 30',color:'peachpuff',step:{},group:[{d:'circle cx 95 cy 45 r 30',fill:'peachpuff'},{d:'path d M 78 34 Q 84 30 90 34'},{d:'ellipse cx 84 cy 40 rx 5 ry 3.5'}]}
  const row={strokes:[structuredClone(face),{d:'path d="M10 10L20 20"'}]}
  stream.take({piece:'stroke',index:0,stroke:structuredClone(face)})
  assert.equal(stream.started,true)
  checkMarks(row,'Leo')
  assert.doesNotThrow(()=>stream.finish(row))
  const other=workStream(createWorld(),'Leo',{log:[]},'stroke')
  other.take({piece:'stroke',index:0,stroke:structuredClone(face)})
  assert.throws(()=>other.finish({strokes:[{d:'M1 1L2 2'}]}),/changed after the first mark/)
}

{
  const code='screen.size(100,100)\ndef frame(dt):\n    screen.clear("navy")\n    screen.circle(15 if key("left") else 30,15,5,"gold")'
  assert.equal(responds(code,'left'),true)
  assert.equal(responds(code,'space'),false)
  assert.equal(responds('print("left")','left'),false)
}

{
  const s=createWorld(),m=s.minds.Leo
  m.working=['one','','three','four']
  assert.deepEqual(applyAttention(s,'Leo',[{note:'two'}]),[])
  assert.match(applyAttention(s,'Leo',[{note:'five'}])[0],/full/)
  assert.deepEqual(m.working,['one','two','three','four'])
  assert.equal(named.music,'music')
  assert.match(named.draw,/painting/)
  assert.match(named.site,/blocks.*printer/)
  assert.match(named.computer,/workshop/)
  assert.deepEqual(compile(s,'Leo',{do:'lie down'}).ops.map(j=>j.op),['sitdown','lie'])
  assert.equal(compile(s,'Leo',{do:'catch',what:'football'}).ops.at(-1).op,'catch')
  s.things.push({id:'t1',name:'Kite'})
  for(const at of ['t1','Kite','Kite (t1)']){
    assert.equal(compile(s,'Leo',{do:'look',at}).ops.at(-1).to,'t1')
  }
}

function rig(kind){
  const s=createWorld(),answers=[]
  s.settings={auto:false}
  const life=createLife(s,{ready:()=>true,demo:()=>false,model:()=>({ready:true,room:48000,sees:false}),
    brain:(kind,c,first)=>new Promise(resolve=>answers.push({kind,first,resolve,c})),
    changed(){},engaged:()=>false,picture:()=>null,eyes:()=>null})
  const a=begin(s,'Leo',{kind,mine:true})
  async function run(until,max=25){
    for(let i=0;i<max*20&&!until();i++){tick(s,.05);life.step(.05);await null;await null}
    assert.ok(until(),JSON.stringify([s.minds.Leo.error,a.log,s.minds.Leo.result]))
  }
  return {s,a,life,run,answers}
}
{
  const {s,a,run,answers}=rig('draw')
  await run(()=>answers.length>0)
  const q=answers[0],stroke={d:'M10 15L35 15'}
  q.first({piece:'stroke',stroke,index:0})
  q.first({piece:'stroke',stroke,index:0})
  await run(()=>s.lines.length>0)
  assert.equal(a.pending,true)
  assert.equal(a.ops.length,1)
  q.resolve({strokes:[stroke],cut:{field:'strokes',count:1}})
  await run(()=>answers.length>1)
  assert.equal(a.ops.length,1)
  assert.match(JSON.stringify(answers[1].c),/Received 1 complete strokes/)
  q.first({piece:'stroke',stroke,index:1})
  assert.equal(a.ops.length,1)
}
{
  const {s,a,run,answers}=rig('music')
  await run(()=>answers.length>0)
  const q=answers[0],score={action:'studio',abc:'K:C\nC2 z6 |'}
  q.first({piece:'phrase',bars:1,score})
  await run(()=>!!s.tune)
  const at=s.tune.at
  assert.equal(a.pending,true)
  const full={...score,abc:score.abc+' z8 |'}
  q.first({piece:'phrase',bars:2,score:full})
  q.resolve({...full,then:'finished'})
  await run(()=>!a.pending)
  assert.equal(s.tune.at,at)
  assert.equal(s.tune.bars.length,2)
  assert.equal(s.tune.notes.length,1)
}
{
  const {s,a,run,answers}=rig('music')
  await run(()=>answers.length>0)
  const q=answers[0]
  let abc='K:C\nV:a instrument=piano\nC8 |\nV:b instrument=bass\nC,8 |'
  const send=()=>q.first({piece:'phrase',voices:2,score:{action:'studio',abc}})
  send()
  await run(()=>!!s.tune)
  const at=s.tune.at
  assert.equal(s.tune.notes.length,2)
  abc+='\nV:a\nz8 |'
  send()
  assert.equal(s.tune.bars.length,1)
  abc+='\nV:b\nz8 |'
  send()
  assert.equal(s.tune.bars.length,2)
  assert.equal(s.tune.at,at)
  q.resolve({action:'studio',abc,then:'finished'})
  await run(()=>!a.pending)
  assert.equal(s.tune.notes.length,2)
}
{
  const s=createWorld(),a={secret:true,log:[]},stream=workStream(s,'Leo',a,'phrase')
  const first={action:'play',instrument:'piano',title:'Private score',abc:'K:C\nC2 z6 |'}
  stream.take({piece:'phrase',score:first})
  musicCommand(s,'Leo',a.musicJob)
  delete a.musicJob
  stream.take({piece:'phrase',score:{...first,private:undefined,abc:first.abc+' z8 |'}})
  assert.equal(s.tune.bars.length,2)
  assert.equal(s.tune.title,'Untitled')
  assert.throws(()=>openApp(s,'Leo','music','play'),/Shared publishing is unavailable/)
}
{
  const {s,a,run,answers}=rig('task')
  await run(()=>answers.length>0)
  answers.shift().resolve({steps:[{do:'jump',times:1}]})
  await run(()=>answers.length>0)
  assert.equal(answers[0].c.stepSucceeded,true)
  answers.shift().resolve({steps:[],closeFromRecord:true})
  await run(()=>answers.length>0)
  assert.equal(s.minds.Leo.doing,a)
  assert.match(answers[0].c.done.at(-1),/Previous results stand/)
  assert.match(answers[0].c.done.at(-2),/jump/i)
  answers.shift().resolve({steps:[],then:'finished'})
  await run(()=>!s.minds.Leo.doing)
}
console.log('Checked streamed work, object names, private slots and measured closure.')
