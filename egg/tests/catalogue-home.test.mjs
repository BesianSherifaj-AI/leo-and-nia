// The pantry, crops and fountain rows of knowledge.sql against the real engine. The refusals of cooking and garden are in knowledge.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createWorld,tick,enqueue,halt} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {compile} from '../web/agent.js'
import {god} from '../web/god.js'
import {fountainActions} from '../web/fountain.js'
import {cook,foods,touch} from '../web/senses.js'
import {larder,seeds} from '../web/places.js'

const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync(new URL('../knowledge.sql',import.meta.url),'utf8'))
const all=(sql,...v)=>db.prepare(sql).all(...v)
const steps=id=>all('select step,feedback from procedure where subject=? order by position',id)
const topic=id=>all('select * from topic where id=?',id)[0]
const says=(id,words)=>assert.ok(topic(id).basics.includes(words),id+': '+words)
const world=()=>{const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};return s}
const run=(s,seconds)=>{for(let t=0;t<seconds;t+=.05)tick(s,.05)}
const bed=(seed,grown,water=.5)=>({seed,grown,water,by:'Nia',at:0})

// Leo answers every turn with the next row, Nia takes what is offered to her.
async function perform(rows,prepare){
  const s=world(),log=[],left=rows.map(r=>({...r}))
  prepare?.(s)
  const add=line=>{if(line&&!log.includes(line))log.push(line)}
  const foot=()=>{const out=[];while(left.length){const r=left.shift();out.push(r);if(r.do==='start')break}return out}
  const life=createLife(s,{brain:async(kind,c)=>{
    if(c.name==='Nia')return kind==='asked'?{answer:'yes',say:''}:{mode:'pass'}
    c.done?.forEach(add)
    if(kind==='hear')return {kind:'order',steps:foot(),finished:false}
    if(kind==='act'){const list=foot();return {steps:list,then:list.length?'keep going':'finished'}}
    if(kind==='cook')return left.shift()||{mode:'pass'}
    if(kind==='step'){
      const r=left.shift()||{next:'finished here'}
      assert.ok(c.options.includes(r.next),r.next+' is offered: '+c.options)
      return r
    }
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,
    changed(){},eyes:()=>null,picture:()=>null,speak(){}})
  life.hear('Leo','Room','Leo, please do this.','Leo')
  for(let i=0,quiet=0;i<20000&&quiet<200;i++){
    tick(s,.05);life.step(.05);await new Promise(setImmediate)
    for(let a=s.minds.Leo.doing;a;a=a.under)a.log?.forEach(add)
    add(s.minds.Leo.result?.result)
    quiet=log.length&&!s.minds.Leo.doing?quiet+1:0
  }
  assert.deepEqual(left,[],log.join('\n'))
  return {s,log}
}
async function procedure(id,prepare){
  const {s,log}=await perform(steps(id).map(r=>JSON.parse(r.step)),prepare)
  let from=0
  for(const r of steps(id)){const at=log.findIndex((line,i)=>i>=from&&line.includes(r.feedback));assert.ok(at>=0,id+': '+r.feedback+' in '+log.join('\n'));from=at}
  return s
}
function act(s,step){
  const {ops,result,bad}=compile(s,'Leo',step)
  if(bad||!ops?.length)return {ok:false,text:result}
  enqueue(s,'Leo',ops)
  for(let i=0;i<1600&&(s.people.Leo.action||s.people.Leo.queue.length);i++)tick(s,.05)
  const r=s.minds.Leo.practice.at(-1);return {ok:r.ok,text:r.result}
}
const fountain=(s,on=true)=>{const f=god(s,{}).thing('spawn','fountain',{x:8.4,z:4});assert.equal(f.id,'t1');f.on=on;return f}
// Leo at the stove with this in the pot.
function pot(s,put,seconds=36){
  Object.assign(s.people.Leo,{x:3.2,z:4.56,y:0});enqueue(s,'Leo',[{op:'cook',put,seconds,dish:'dish'}])
}
const finish=s=>{for(let i=0;i<4000&&(s.people.Leo.action||s.people.Leo.queue.length);i++)tick(s,.05)}

test('the pantry procedure reads the stock, cooks a coffee and hands it over',async()=>{
  const s=await procedure('pantry')
  assert.equal(s.things.find(t=>t.id===s.people.Nia.held)?.name,'coffee')
  assert.equal(s.pantry.coffee,larder().coffee-1)
})
test('stock cannot be taken in the hand, and each piece alone makes a dish',()=>{
  says('pantry','Only an apple, an orange or a cooked dish fits in the hand')
  const s=world()
  for(const food of new Set([...Object.keys(larder()),...seeds])){
    assert.equal(act(s,{do:'take',what:food}).text,'There is no '+food+' to take')
    assert.ok(foods[food],food)
    assert.equal(cook([food],28).state,'done just right',food)
  }
  for(const fruit of ['apple','orange'])assert.ok(act(s,{do:'take',what:fruit}).ok)
  for(const word of ['Coffee','tea','bread','banana','cookies','chocolate'])assert.ok(topic('pantry').basics.includes(word)&&foods[word.toLowerCase().replace(/s$/,'')],word)
})
test('the pantry distinguishes resumable pauses from a bare stop that loses the pot',()=>{
  says('pantry','When a newer order pauses cooking, the pot cools. The ingredients and progress are kept, so no more stock is taken when the same dish resumes.')
  says('pantry','Using Stop or giving up the pot loses ingredients already added.')
  says('pantry','If a newer order pauses a bite of the dish just cooked, eating can resume with that dish if it is still available.')
  const s=world();pot(s,['potato','water']);for(let i=0;i<2000&&!s.pot;i++)tick(s,.05)
  run(s,5);assert.ok(s.pot);halt(s,'Leo');run(s,1)
  assert.equal(s.pot,null);assert.equal(s.pantry.potato,larder().potato-1);assert.ok(!s.things.some(t=>t.food))
})
test('a dish in the hand is hot for about 150 seconds',()=>{
  says('pantry','about 150 seconds')
  const s=world();pot(s,['potato','water']);finish(s)
  const felt=()=>touch(s,'Leo').find(t=>t.includes(' hand, about '))
  assert.match(felt(),/\bhot\b/)
  run(s,140);assert.match(felt(),/\bhot\b/);run(s,20);assert.match(felt(),/\bwarm\b/);run(s,900);assert.match(felt(),/\bcool\b/)
})
test('the crops procedure harvests a ripe bed into the pantry and empties it',async()=>{
  const s=await procedure('crops',s=>{s.garden[0]=bed('carrot',1)})
  assert.equal(s.garden[0],null);assert.equal(s.pantry.carrot,larder().carrot+5)
})
test('the harvest of every seed is the told one',()=>{
  const told={}
  for(const [,count,names] of topic('crops').basics.split('.')[0].matchAll(/(\d) ([a-z, ]+?)(?=, \d|$)/g))for(const name of names.split(/, | or /))told[name]=+count
  assert.deepEqual(Object.keys(told).sort(),[...seeds].sort())
  for(const seed of seeds){
    const s=world(),had=s.pantry[seed]||0;s.garden[0]=bed(seed,1);Object.assign(s.people.Leo,{x:3.58,z:2.68,y:0})
    enqueue(s,'Leo',[{op:'harvest',amount:1}]);finish(s)
    assert.equal(s.pantry[seed]-had,told[seed],seed)
  }
})
test('a new bed watered again when thirsty is ripe in about 200 seconds at noon, never with less water or in the dark',()=>{
  for(const words of ['about 200 seconds','one watering is too little','In the dark nothing grows','Rain outside waters no bed','several lit machine lamps about 25 cm above a bed','Room lamps help only that close'])says('crops',words)
  for(const [water,weather,hour,seconds] of [['again','clear',12,200],['once','clear',12,Infinity],['','clear',12,Infinity],['','rain',12,Infinity],['again','clear',0,Infinity]]){
    // A clock that stands still, because the sun of the real date would change the times.
    const s=world();Object.assign(s.people.Leo,{x:3.58,z:2.68,y:0});s.place=null;Object.assign(s.sky,{weather,hour,rate:0})
    enqueue(s,'Leo',[{op:'plant',target:'corn',amount:1},...(water?[{op:'water',amount:1}]:[])])
    for(let i=0;i<200&&!s.garden[0];i++)tick(s,.05)
    let t=0;for(;t<600&&s.garden[0].grown<1;t+=.05){s.sky.weather=weather;tick(s,.05);if(water==='again'&&s.garden[0].water<.4)s.garden[0].water=1}
    if(seconds<Infinity)assert.ok(Math.abs(t-seconds)<8,weather+' '+water+' '+t)
    else{assert.ok(s.garden[0].grown<1);if(!hour)assert.equal(s.garden[0].grown,.04);if(water!=='again')assert.equal(s.garden[0].water,0)}
  }
})
test('the fountain procedure drinks and waters, and a drink does not fill',async()=>{
  await procedure('water fountain',s=>{fountain(s);s.garden[0]=bed('corn',.2,.1)})
  const s=world();fountain(s);run(s,.1);const before=s.people.Leo.sense.food
  assert.ok(act(s,JSON.parse(topic('water fountain').example)).ok);assert.ok(s.people.Leo.sense.food<=before)
})
test('the plain name switches the fountain on and off, and the list is as told',()=>{
  const s=world(),f=fountain(s,false),use={do:'use',what:'Water Fountain',at:'nothing'}
  assert.deepEqual(fountainActions(s,{x:8.4,z:4},f),[])
  assert.ok(act(s,use).ok);assert.equal(f.on,true);assert.ok(act(s,use).ok);assert.equal(f.on,false)
  f.on=true;says('water fountain','within 16 metres')
  assert.deepEqual(fountainActions(s,{x:f.x-15.9,z:f.z},f),['drink from fountain t1']);assert.deepEqual(fountainActions(s,{x:f.x-16.1,z:f.z},f),[])
  s.garden[1]=bed('corn',.2)
  assert.deepEqual(fountainActions(s,{x:f.x,z:f.z},f),['drink from fountain t1','water bed 2 from fountain t1'])
  assert.equal(act(s,{do:'use',what:'water bed 1 from fountain t1'}).text,'Bed 1 is empty')
})
