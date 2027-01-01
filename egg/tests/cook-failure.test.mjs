import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,halt,tick} from '../web/engine.js'
import {createLife,goalFor} from '../web/life.js'

// The plan says it is finished. The body still has to produce the dish.
async function orderSoup({recipe,before=[],during,direct=false}={}){
  const s=createWorld(),m=s.minds.Leo,feedback=[]
  s.settings={...s.settings,auto:false,manner:'order',voice:false}
  s.pantry.potato=4
  const life=createLife(s,{brain:async(kind,c)=>{
    if(kind==='cook')return {put:['potato','water'],seconds:36,dish:'soup',then:'eat it',...recipe}
    if(kind==='act'){
      feedback.push({done:c.done,stepSucceeded:c.stepSucceeded})
      return {steps:[],then:'finished'}
    }
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  const plan=direct?{goal:goalFor('cook','soup')}:{steps:[...before,{do:'start',activity:'cook'}],fin:true}
  const row=life.order('Leo',{text:'Cook soup.',...plan})
  for(let i=0;i<2000&&!row.manual&&row.status!=='done';i++){
    tick(s,.05);during?.(s,life);life.step(.05);await new Promise(resolve=>setImmediate(resolve))
  }
  return {s,m,row,feedback,events:s.events.filter(e=>e.kind==='cook'),
    cook:m.practice.find(r=>r.op==='cook'),eat:m.practice.find(r=>r.op==='eat')}
}

function failed({m,row,feedback},reason){
  assert.deepEqual(m.recent.filter(a=>a.kind==='cook').map(a=>a.ok),[false])
  assert.equal(m.lastFail,reason)
  assert.ok(m.story.some(line=>line.includes('It did not work: cook')&&line.includes(reason)))
  assert.equal(feedback.length,1)
  assert.equal(feedback[0].stepSucceeded,false)
  assert.ok(feedback[0].done.some(line=>line.includes('cooking “soup”: did not work out. '+reason)))
  assert.equal(row.status,'paused')
  assert.equal(row.block.reason,reason)
  assert.equal(row.block.tries,1)
}

test('a shortage fails the cook and the order even after an earlier successful step',async()=>{
  const r=await orderSoup({recipe:{put:Array(5).fill('potato')},before:[{do:'wait',seconds:1}]})
  assert.equal(r.cook.ok,false)
  assert.match(r.cook.result,/There is not enough potato/)
  failed(r,r.cook.result)
  assert.equal(r.eat,undefined)
  assert.equal(r.events.length,0)
  assert.equal(r.s.pantry.potato,4)
})

test('a direct cooking order reports the refusal and pauses after one attempt',async()=>{
  const {m,row,cook,events}=await orderSoup({direct:true,recipe:{put:Array(5).fill('potato')}})
  assert.equal(cook.ok,false)
  assert.equal(row.status,'paused')
  assert.equal(row.block.reason,cook.result)
  assert.equal(row.block.tries,1)
  assert.equal(m.lastFail,cook.result)
  assert.ok(m.story.some(line=>line.includes('Cooking did not work out')&&line.includes(cook.result)))
  assert.equal(events.length,0)
})

test('a new order between the engine result and the life tick cannot hide the refusal',async()=>{
  let turn
  const r=await orderSoup({recipe:{put:Array(5).fill('potato')},during:(s,life)=>{
    if(!turn&&s.minds.Leo.result?.op==='cook')
      turn=life.order('Leo',{text:'Turn around.',steps:[{do:'turn',degrees:45}],fin:true})
  }})
  assert.equal(turn.status,'done')
  assert.equal(r.cook.ok,false)
  assert.equal(r.m.result.op,'turn')
  assert.equal(r.m.result.ok,true)
  failed(r,r.cook.result)
})

for(const op of ['station','turn'])test('an interrupted cook cannot claim success from '+op,async()=>{
  const r=await orderSoup({during:s=>{
    if(!s.pot)return
    halt(s,'Leo')
    // Leave the previous station result in place or supply a fresh, unrelated result.
    if(op==='turn')enqueue(s,'Leo',[{op:'turn',amount:45}])
  }})
  assert.equal(r.m.result.op,op)
  assert.equal(r.m.result.ok,true)
  assert.equal(r.cook,undefined)
  failed(r,'No cooking result')
  assert.equal(r.eat,undefined)
  assert.equal(r.events.length,0)
})

test('a successful cook and bite are reported together and cooking is recorded once',async()=>{
  const {m,row,cook,eat,events}=await orderSoup()
  assert.equal(cook.ok,true)
  assert.equal(eat.ok,true)
  assert.equal(row.status,'done')
  assert.ok(row.result.includes(cook.result)&&row.result.includes(eat.result))
  assert.equal(m.recent.find(a=>a.kind==='cook').ok,true)
  assert.equal(events.length,1)
})

test('a dish to take along counts when produced, even if still raw',async()=>{
  const {s,row,cook,eat,events}=await orderSoup({recipe:{seconds:5,then:'take it along'}})
  assert.equal(cook.ok,true)
  assert.equal(s.things.find(t=>t.id===s.people.Leo.held).food.state,'raw')
  assert.equal(row.status,'done')
  assert.ok(row.result.includes(cook.result))
  assert.equal(eat,undefined)
  assert.equal(events.length,1)
})

test('losing the dish before the bite reports the failed eat without erasing the cook',async()=>{
  const r=await orderSoup({during:s=>{if(s.people.Leo.action?.op==='eat')s.people.Leo.held=null}})
  assert.equal(r.cook.ok,true)
  assert.equal(r.events.length,1)
  assert.equal(r.eat.ok,false)
  assert.match(r.eat.result,/food must be in my hand/)
  failed(r,r.eat.result)
})
