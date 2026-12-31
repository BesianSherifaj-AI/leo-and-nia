// Work at one machine is put aside for another and taken up again. The engine, the checkpoint in the
// real mind store and the text a resident reads are all the real ones; only the choices are scripted.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {printerState} from '../web/printer.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const sheet=(text,rev=0)=>({do:'workshop',workshop:{rev,ops:[{op:'sheet',text}]}})
const lamp=[sheet('new assembly tester hand; frame f .23 .015 .086 0 .092 0; frame grip .03 .146 .034 0 .012 0; mount f grip; add b battery on f top; add sw switch on f top -.085 0; add lp lamp on f top .084 0 size .054 .05 .054; power b sw lp; wire sw.out lp.in; test; save'),sheet('test',1),{do:'leave'}]
const print={do:'operate',what:'printer',op:'print',name:'oak plank',count:4},take={do:'operate',what:'printer',op:'take'}
const planks=s=>Object.values(s.people.Leo.bag||{}).reduce((a,b)=>a+b,0)
const queued=s=>s.minds.Leo.practice.filter(r=>r.op==='operate'&&r.cmd?.op==='print'&&r.ok).length
const pause=()=>new Promise(resolve=>setImmediate(resolve))
function evidence(turns){
  const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr)
  return JSON.parse(run.stdout)
}
// A resident who reads: it takes the print only because the text of the turn says one is queued.
function rig(s,bridge,seen,state){
  return createLife(s,{mind:bridge.mind,brain:async(kind,c)=>{
    seen.push({kind,c:structuredClone(c)})
    if(kind==='hear'){
      if(c.recall?.skills?.[0])return {kind:'order',steps:c.recall.skills[0].steps,finished:false}
      return /print/.test(c.text)?{kind:'order',steps:[print],finished:false}:{kind:'order',steps:[{do:'start',activity:'computer',idea:'Test a lamp'}],finished:false}
    }
    if(kind==='code')return {program:'',say:'',think:'',...lamp[state.code++]}
    if(kind==='act'){
      const told=[c.recall?.resume?.summary,...(c.done||[])].join(' ')
      if(/Took \d/.test(told))return {steps:[],then:'finished'}
      if(c.recall?.resume&&/Queued #\d/.test(c.recall.resume.summary))return {steps:[{do:'wait',seconds:14},take],then:'keep going'}
      if(/Queued #\d/.test(told))return {steps:[{do:'wait',seconds:20}],then:'keep going'}
      return /print/.test(c.task||'')?{steps:[print],then:'keep going'}:{steps:[],then:'finished'}
    }
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
}
async function story({restart}){
  let s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false}
  const bridge=mindBridge(),seen=[],state={code:0}
  let life=rig(s,bridge,seen,state),second=false,restarted=false
  life.hear('Leo','Room','Leo, print four oak planks.','Leo')
  for(let i=0;i<9000&&!(planks(s)&&s.minds.Leo.tasks.every(r=>r.status==='done'));i++){
    tick(s,.05);life.step(.05);await pause()
    if(!second&&queued(s)&&seen.some(q=>q.kind==='act')){second=true;life.hear('Leo','Room','Leo, test a lamp at the computer workshop.','Leo')}
    if(restart&&!restarted&&state.code===0&&s.minds.Leo.tasks.some(r=>r.status==='paused'&&r.ctx)&&!s.minds.Leo.mindPending?.length){
      // The game is closed while the print is put aside and opened again from its save.
      restarted=true
      for(let k=0;k<40;k++)await pause()
      s=JSON.parse(JSON.stringify(s))
      await bridge.reopen();await bridge.mind('rebase',{time:s.time})
      life=rig(s,bridge,seen,state)
    }
  }
  for(let i=0;i<400&&s.minds.Leo.mindPending?.length;i++)await new Promise(resolve=>setTimeout(resolve,10))  // The last rows are on their way.
  return {s,bridge,seen,restarted}
}

for(const restart of [false,true])test('a print is put aside for the workshop and taken up again'+(restart?', across a restart':''),async()=>{
  const {s,bridge,seen,restarted}=await story({restart})
  try{
    assert.equal(restarted,restart)
    assert.equal(planks(s),4,'the planks arrived')
    assert.equal(queued(s),1,'nothing was printed twice')
    assert.deepEqual(printerState(s).queue,[]);assert.equal(printerState(s).tray,null)
    assert.deepEqual(s.minds.Leo.tasks.map(r=>r.status),['done','done'])
    // While at the workshop the turns carried nothing of the printer work.
    const code=seen.filter(q=>q.kind==='code')
    assert.equal(code.length,3)
    for(const q of code)assert.equal(q.c.recall,undefined)
    // Back at the print: the checkpoint is there once, then gone.
    const back=seen.filter(q=>q.c.recall?.resume)
    assert.ok(back.length>=1&&back.length<=2,back.length+' turns carried the checkpoint')
    assert.match(back[0].c.recall.resume.summary,/Confirmed: Queued #1 4 oak plank/)
    assert.match(back[0].c.recall.resume.summary,/Queue #1 oak plank by Leo/)
    // What Leo read, from the real prompt code.
    const [read,away]=evidence([back[0],seen.filter(q=>q.kind==='act'&&!q.c.recall?.resume).at(-1)])
    assert.match(read,/You are back at work you had put aside: Leo, print four oak planks\.\nConfirmed: Queued #1 4 oak plank/)
    assert.match(read,/do not order it again/)
    assert.doesNotMatch(read,/tester|battery|workshop sheet/i,'nothing of the lamp is in the printer context')
    assert.doesNotMatch(read,/pause: Holds your own waiting job/,'the whole manual is not sent')
    assert.ok(read.length<6000,read.length+' characters')
    assert.doesNotMatch(away,/You are back at work/)
    assert.match(away,/Put aside for later: Leo, print four oak planks/)
    // The store: the context is closed, the confirmed sequence is kept, and only for Leo.
    assert.equal(s.minds.Leo.mindPending.length,0)
    const leo=await bridge.peek(s.minds.Leo.residentId,{machine:'printer',words:'print oak planks'})
    assert.deepEqual(leo.tasks,[])
    assert.deepEqual(leo.skills[0].steps.filter(q=>q.do!=='wait'),[print,take])
    assert.ok(leo.skills[0].steps.some(q=>q.do==='wait'&&q.seconds>0),'the waiting time between the steps is kept')
    const nia=await bridge.peek(s.minds.Nia.residentId,{machine:'printer',words:'print oak planks'})
    assert.deepEqual([nia.tasks,nia.skills],[[],[]])
  }finally{await bridge.close()}
})

test('a sequence the printer confirmed is offered for the same order and used in one decision',async()=>{
  const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false}
  const bridge=mindBridge(),seen=[],life=rig(s,bridge,seen,{code:0})
  try{
    await bridge.mind('event',{owner:(life,s.minds.Leo.residentId),rows:[{type:'skill',machine:'printer',intent:'Leo, print four oak planks.',steps:[print,{do:'wait',seconds:16},take],result:'Took 4 oak plank',at:1}]})
    life.hear('Leo','Room','Leo, print four oak planks again.','Leo')
    for(let i=0;i<3000&&!planks(s);i++){tick(s,.05);life.step(.05);await pause()}
    assert.equal(planks(s),4)
    assert.equal(seen[0].kind,'hear')
    assert.deepEqual(seen[0].c.recall.skills[0].steps.map(q=>q.op||q.do),['print','wait','take'])
    assert.equal(seen.filter(q=>q.kind==='hear').length,1)
    assert.match(evidence([seen[0]])[0],/This worked for you before at the printer/)
    // Nia is asked the same and is offered nothing of Leo's.
    life.hear('Nia','Room','Nia, print four oak planks.','Nia')
    for(let i=0;i<400&&!seen.some(q=>q.c.name==='Nia');i++){tick(s,.05);life.step(.05);await pause()}
    assert.equal(seen.find(q=>q.c.name==='Nia').c.recall?.skills,undefined)
  }finally{await bridge.close()}
})
