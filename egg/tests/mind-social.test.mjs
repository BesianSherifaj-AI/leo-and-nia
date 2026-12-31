// A promise between Leo and Nia: asked, accepted, recalled by both while it is open, closed when the
// engine sees the deed. A third resident never sees it. Engine, store and prompt text are real.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {printerState} from '../web/printer.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const print={do:'operate',what:'printer',op:'print',name:'oak plank',count:2},take={do:'operate',what:'printer',op:'take'}
const pause=()=>new Promise(resolve=>setImmediate(resolve))
function evidence(turns){
  const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr)
  return JSON.parse(run.stdout)
}

test('Nia asks, Leo says yes: both recall the promise, it is kept when the print is taken',async()=>{
  const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false}
  const bridge=mindBridge(),seen=[]
  let phase='ask'
  const life=createLife(s,{mind:bridge.mind,brain:async(kind,c)=>{
    seen.push({kind,name:c.name,c:structuredClone(c)})
    if(c.name==='Nia'){
      if(kind==='hear'&&/ask Leo/.test(c.text))return {kind:'order',steps:[{do:'ask',who:'Leo',text:'Please print two oak planks for my shelf.'}],finished:true}
      if(kind==='hear')return {kind:'answer',answer:'I am waiting for the planks.',finished:true}
      return kind==='act'?{steps:[],then:'finished'}:{mode:'pass'}
    }
    if(kind==='asked')return {answer:'yes, after this',say:'I will.'}
    if(kind==='hear')return {kind:'answer',answer:'Yes.',finished:true}
    if(kind==='act'){
      const told=(c.done||[]).join(' ')
      if(/Took \d/.test(told))return {steps:[],then:'finished'}
      return /Queued #\d/.test(told)?{steps:[{do:'wait',seconds:9},take],then:'keep going'}:{steps:[print],then:'keep going'}
    }
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  const leo=()=>s.minds.Leo.residentId,nia=()=>s.minds.Nia.residentId
  const settle=async()=>{for(let i=0;i<400&&(s.minds.Leo.mindPending?.length||s.minds.Nia.mindPending?.length);i++)await new Promise(resolve=>setTimeout(resolve,10))}
  try{
    life.hear('Nia','Room','Nia, ask Leo to print two oak planks for your shelf.','Nia')
    for(let i=0;i<2000&&!s.minds.Leo.tasks.some(r=>r.promise);i++){tick(s,.05);life.step(.05);await pause()}
    assert.ok(s.minds.Leo.tasks.some(r=>r.promise),'Leo accepted')
    await settle()
    // Open: each side reads it in their own words, with who asked and when.
    const mine=(await bridge.peek(leo(),{words:'anything'})).social,hers=(await bridge.peek(nia(),{words:'anything'})).social
    assert.equal(mine.length,1);assert.equal(hers.length,1)
    assert.deepEqual([mine[0].kind,mine[0].status,mine[0].mine,hers[0].mine,hers[0].by],['promise','open',true,false,leo()])
    assert.match(mine[0].text,/print two oak planks/)
    // Both are spoken to about something else and are reminded.
    const before=seen.length
    life.hear('Nia','Room','Nia, how is your shelf coming along?','Nia')
    for(let i=0;i<600&&!seen.slice(before).some(q=>q.name==='Nia'&&q.kind==='hear');i++){tick(s,.05);life.step(.05);await pause()}
    const niaTurn=seen.slice(before).find(q=>q.name==='Nia'&&q.kind==='hear')
    assert.ok(niaTurn?.c.recall?.social?.length,'Nia is reminded')
    assert.match(evidence([niaTurn])[0],/Between you and the others:\nLeo promised: Please print two oak planks for my shelf\. \(still open\)/)
    const leoTurn=seen.find(q=>q.name==='Leo'&&q.kind==='act'&&q.c.recall?.social)
    for(let i=0;i<3000&&!s.people.Leo.bag?.['oak plank'];i++){tick(s,.05);life.step(.05);await pause()}
    const leoRead=seen.filter(q=>q.name==='Leo'&&q.c.recall?.social).at(0)
    assert.ok(leoRead,'Leo is reminded while he works on it')
    assert.match(evidence([leoRead])[0],/You promised: Please print two oak planks for my shelf\. \(still open\)/)
    // The deed: the engine closes the row, the promise is kept, for both.
    for(let i=0;i<600&&s.minds.Leo.tasks.some(r=>r.promise);i++){tick(s,.05);life.step(.05);await pause()}
    assert.equal(s.people.Leo.bag?.['oak plank'],2)
    await settle()
    assert.equal((await bridge.peek(leo(),{words:'print oak planks shelf'})).social[0].status,'kept')
    assert.equal((await bridge.peek(nia(),{words:'print oak planks shelf'})).social[0].status,'kept')
    assert.equal(printerState(s).tray,null)
    // Somebody else in the house has no part in it.
    const stranger='99999999-cccc-4ccc-8ccc-999999999999'
    assert.deepEqual((await bridge.peek(stranger,{words:'print oak planks shelf'})).social,[])
    void leoTurn
  }finally{await bridge.close()}
})
