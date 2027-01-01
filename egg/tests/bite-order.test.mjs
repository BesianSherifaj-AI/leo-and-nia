// An order arrives while a resident eats the dish he has just cooked. The order runs, the dish waits
// where it is, and he finishes the same dish once. Engine and life are the real ones; only the choices are scripted.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,halt,tick} from '../web/engine.js'
import {createLife,goalFor} from '../web/life.js'
import {checkpoint} from '../web/taskcontext.js'

const pause=()=>new Promise(r=>setImmediate(r))
// Fresh every time: the life step uses up the list it is given.
const turn=(text='Turn around.')=>({text,steps:[{do:'turn',degrees:45}],fin:true})
function kitchen({direct=false,recipe}={}){
  const s=createWorld(),turns=[],asked=[]
  s.settings={...s.settings,auto:false,manner:'order',voice:false};s.pantry.potato=3;s.pantry.carrot=1
  const open=world=>createLife(world,{brain:async(kind,c)=>{
    if(kind==='cook'){asked.push(c.name);return recipe?.(asked.length)||{put:['potato','water'],seconds:10,dish:'soup',then:'eat it'}}
    if(kind==='act'){turns.push(c);return {steps:[],then:'finished'}}
    if(kind==='asked')return {answer:'yes, now'}
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  const k={s,turns,asked,life:open(s),
    async run(done,what,frames=6000){
      for(let i=0;i<frames;i++){if(done(k.s))return;tick(k.s,.05);k.life.step(.05);await pause()}
      assert.fail('never happened: '+what+' '+JSON.stringify(k.s.minds.Leo.tasks.map(r=>[r.text,r.status,r.result,r.block?.reason])))
    },
    reload(){k.s=JSON.parse(JSON.stringify(k.s));k.life=open(k.s)},
    row:text=>k.s.minds.Leo.tasks.find(r=>r.text===text),
    get soup(){return k.row('Cook soup.')},
    get leo(){return k.s.people.Leo},
    did:op=>k.s.minds.Leo.practice.filter(r=>r.op===op),
    get dishes(){return k.s.things.filter(t=>t.food).map(t=>t.id)},
  }
  k.life.order('Leo',{text:'Cook soup.',...(direct?{goal:goalFor('cook','soup')}:{steps:[{do:'start',activity:'cook'}],fin:true})})
  return k
}
const biting=s=>s.people.Leo.action?.op==='eat'&&s.people.Leo.action.t>1
function eatenOnce(k,dish){
  assert.deepEqual(k.did('cook').map(r=>r.ok),[true]);assert.deepEqual(k.did('eat').map(r=>[r.ok,r.food]),[[true,dish]])
  assert.deepEqual([k.dishes,k.s.pantry.potato,k.asked.length,k.s.pot??null],[[],2,1,null])
  assert.equal(k.soup.status,'done');assert.match(k.soup.result,/Cooked “soup”.*Ate “soup”/)
  assert.deepEqual(k.s.minds.Leo.recent.filter(r=>r.kind==='cook').map(r=>r.ok),[true])
  assert.equal(k.s.events.filter(e=>e.kind==='cook').length,1)
  assert.doesNotMatch(JSON.stringify([k.s.minds.Leo,k.turns]),/No eating result|did not work/)
}

for(const direct of [false,true])for(const restart of [false,true])
test((direct?'a direct order to cook':'a cooking step')+' keeps its meal when an order stops the bite'+(restart?', across a save':''),async()=>{
  const k=kitchen({direct});await k.run(biting,'the bite')
  const [dish]=k.dishes
  k.life.order('Leo',turn())
  assert.deepEqual([k.soup.status,k.dishes,k.leo.held],['paused',[dish],dish])
  if(restart)k.reload()
  await k.run(()=>k.row('Turn around.').status==='done','the order')
  assert.deepEqual([k.did('turn').at(-1).ok,k.did('eat').length,k.dishes],[true,0,[dish]])
  await k.run(()=>k.soup.status==='done','the meal');eatenOnce(k,dish)
})
test('a save in the middle of the resumed bite still ends in one meal',async()=>{
  const k=kitchen();await k.run(biting,'the bite');const [dish]=k.dishes
  k.life.order('Leo',turn())
  await k.run(s=>k.soup.status==='active'&&biting(s),'the bite again');k.reload()
  await k.run(()=>k.soup.status==='done','the meal');eatenOnce(k,dish)
})
test('a bite stopped twice is still one meal',async()=>{
  const k=kitchen();await k.run(biting,'the bite');const [dish]=k.dishes
  k.life.order('Leo',turn());await k.run(s=>k.soup.status==='active'&&biting(s),'the bite again')
  k.life.order('Leo',turn('Turn again.'))
  await k.run(()=>k.soup.status==='done','the meal');eatenOnce(k,dish)
})
for(const between of [false,true])for(const restart of [false,true])
test('a dish put down for the order is fetched and eaten'+(between?', also when the order came before the first bite':'')+(restart?', across a save':''),async()=>{
  const k=kitchen()
  if(between)for(let i=0;i<6000&&!k.did('cook').length;i++){k.life.step(.05);await pause();tick(k.s,.05)}
  else await k.run(biting,'the bite')
  const [dish]=k.dishes;assert.ok(dish)
  k.life.order('Leo',{text:'Put it on the table.',steps:[{do:'put on',where:'table'}],fin:true})
  await k.run(()=>k.row('Put it on the table.').status==='done','the order')
  assert.deepEqual([k.leo.held??null,k.dishes],[null,[dish]])
  if(restart)k.reload()
  await k.run(()=>k.soup.status==='done','the meal');eatenOnce(k,dish)
})
test('fruit the order put in his other hand is not eaten instead of the dish',async()=>{
  const k=kitchen();await k.run(biting,'the bite');const [dish]=k.dishes
  k.life.order('Leo',turn());await k.run(()=>k.row('Turn around.').status==='done','the order')
  k.leo.held='apple';k.leo.heldLeft=dish
  await k.run(()=>k.soup.status==='done','the meal');eatenOnce(k,dish)
  assert.ok([k.leo.held,k.leo.heldLeft].includes('apple'))
})
test('another meal cooked and eaten in between is not taken for the first one',async()=>{
  const k=kitchen({recipe:i=>i===2?{put:['carrot','water'],seconds:10,dish:'carrots',then:'eat it'}:null})
  await k.run(biting,'the bite');const [dish]=k.dishes
  k.life.order('Leo',{text:'Cook carrots.',steps:[{do:'put on',where:'table'},{do:'start',activity:'cook'}],fin:true})
  await k.run(()=>k.soup.status==='done','both meals')
  assert.equal(k.row('Cook carrots.').status,'done')
  const eaten=k.did('eat');assert.deepEqual(eaten.map(r=>r.ok),[true,true]);assert.equal(eaten[1].food,dish);assert.notEqual(eaten[0].food,dish)
  assert.deepEqual([k.did('cook').length,k.dishes,k.s.pantry.potato,k.s.pantry.carrot],[2,[],2,0])
})
for(const [who,reason] of [['gone',/no longer here/],['Nia',/Nia has/]])
test('a dish '+(who==='gone'?'that is gone':'somebody else holds')+' when he returns is an honest failure',async()=>{
  const k=kitchen();await k.run(biting,'the bite');const [dish]=k.dishes
  k.life.order('Leo',turn())
  k.leo.held=null
  if(who==='Nia')k.s.people.Nia.held=dish
  else{k.s.things=k.s.things.filter(t=>t.id!==dish);delete k.s.items[dish]}
  await k.run(()=>k.soup.block,'the failure')
  assert.match(k.soup.block.reason,reason);assert.equal(k.did('eat').length,0);assert.notEqual(k.soup.status,'done')
  assert.deepEqual(k.s.minds.Leo.recent.filter(r=>r.kind==='cook').map(r=>r.ok),[false])
  if(who==='Nia')assert.equal(k.s.people.Nia.held,dish)
})
test('a resumed bite the body refuses stays a failure',async()=>{
  const k=kitchen();await k.run(biting,'the bite');k.life.order('Leo',turn())
  await k.run(s=>k.soup.status==='active'&&biting(s),'the bite again');k.leo.held=null
  await k.run(()=>k.soup.block,'the failure')
  assert.match(k.soup.block.reason,/food must be in my hand/);assert.deepEqual(k.did('eat').map(r=>r.ok),[false])
})
test('a handshake during the bite does not cost him the meal',async()=>{
  const k=kitchen();k.soup.must=false;k.soup.from=null;delete k.soup.sourceKind
  await k.run(biting,'the bite');const [dish]=k.dishes
  // She stands beside him, so that her hand is there before the bite ends.
  const r=Math.hypot(k.leo.x,k.leo.z);Object.assign(k.s.people.Nia,{x:k.leo.x*(1-1.1/r),z:k.leo.z*(1-1.1/r)})
  enqueue(k.s,'Nia',[{op:'greet',to:'Leo',kind:'handshake',seconds:30}])
  await k.run(s=>s.minds.Leo.aside,'the handshake');assert.deepEqual([k.did('eat').length,k.dishes],[0,[dish]])
  await k.run(()=>k.soup.status==='done','the meal');eatenOnce(k,dish)
})
test('a bite stopped without an order is a failure as before',async()=>{
  const k=kitchen();await k.run(biting,'the bite');halt(k.s,'Leo')
  await k.run(()=>k.soup.block,'the failure');assert.equal(k.soup.block.reason,'No eating result')
})
test('the checkpoint says that the meal is still to be eaten, not cooked',async()=>{
  const k=kitchen();await k.run(biting,'the bite');k.life.order('Leo',turn())
  assert.deepEqual(checkpoint(k.s,'Leo',k.soup,k.soup.state,{dry:true}).checkpoint.left,['eat “soup”'])
})
