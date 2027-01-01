import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {create,dtMax,mend,read,scoreNeeds,step} from '../web/world/animal-ai.js'
import {initAnimals} from '../web/animals.js'

const choices=['shelter','roost','drink','forage','idle']
const mild={lux:20000,rainMmH:0,windMps:3,tempC:18,nearFoodM:2,nearWaterM:5,nearShelterM:3}
const calm={kind:'hen',hunger:20,sleep:0,thirst:10,trustMax:0}
const scores=(animal={},env={})=>scoreNeeds({...calm,...animal},{...mild,...env})
const best=q=>choices.reduce((a,b)=>q[b]>q[a]?b:a)
const one=(animal={},env={})=>({animals:[{id:(animal.kind||'hen')+'1',...calm,...animal,env:{...mild,...env}}]})
const saved=(thirst,lastChoice=null,holdS=0,id='hen1')=>({version:1,byId:{[id]:{thirst,lastChoice,holdS}}})
const choose=(state,view,dt=dtMax)=>step(state,view,dt).decisions[0].choice
const freeze=o=>{if(o&&typeof o==='object'){Object.values(o).forEach(freeze);Object.freeze(o)}return o}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' is not '+b)

test('weather, dusk, thirst and hunger each win where they should',()=>{
  const hungry={hunger:90,thirst:60}
  for(const env of [{rainMmH:5},{windMps:9}]){
    const q=scores(hungry,env);assert.ok(q.shelter>q.forage);assert.equal(best(q),'shelter')
  }
  assert.equal(best(scores({hunger:90},{lux:3})),'roost')
  assert.equal(best(scores({hunger:40,thirst:85})),'drink')
  assert.equal(best(scores({hunger:80})),'forage')
  assert.equal(best(scores()),'idle')
})

test('every score is between 0 and 1, and grows with its own need',()=>{
  for(const kind of ['hen','cock','dog','cat','bird','fish'])for(const need of [-5,0,35,70,100,900])
    for(const lux of [0,40,1e5])for(const tempC of [-60,15,60])for(const rainMmH of [0,2,200])for(const nearM of [null,0,7,1e6]){
      const q=scores({kind,hunger:need,sleep:need,thirst:need,trustMax:need},{lux,tempC,rainMmH,nearFoodM:nearM,nearWaterM:nearM,nearShelterM:nearM})
      assert.deepEqual(Object.keys(q).sort(),[...choices].sort())
      for(const k of choices)assert.ok(q[k]>=0&&q[k]<=1,kind+' '+k+' '+q[k])
    }
  const rising=(key,values,f)=>values.reduce((was,v)=>{const now=f(v)[key];assert.ok(now>=was,key+' fell');return now},-1)
  const up=[0,20,35,50,80,100]
  rising('forage',up,hunger=>scores({hunger}));rising('drink',up,thirst=>scores({thirst}))
  rising('shelter',[0,1,2,3,5],rainMmH=>scores({},{rainMmH}));rising('shelter',[3,6,8,12],windMps=>scores({},{windMps}))
  rising('roost',[1e5,300,100,30,0],lux=>scores({},{lux}))
  assert.ok(scores({trustMax:10},{windMps:8}).shelter<scores({},{windMps:8}).shelter,'a trusting animal is calmer in wind')
})

test('the limits that animals.js already uses for hunger and food distance still hold',()=>{
  for(const [kind,hunger,range] of [['hen',34,8],['cock',34,8],['dog',38,8],['cat',30,6]]){
    assert.equal(scores({kind,hunger}).forage,0,kind)
    assert.equal(best(scores({kind,hunger:hunger+1},{nearFoodM:range})),'forage',kind)
    assert.equal(scores({kind,hunger:90},{nearFoodM:range+.1}).forage,0,kind)
  }
  assert.equal(best(scores({kind:'bird',hunger:0},{nearFoodM:14})),'forage')
  assert.equal(best(scores({kind:'fish',hunger:0},{nearFoodM:7})),'forage')
  // A hen's sleep falls by day in animals.js, and even a high one must not send her to roost in sunshine.
  assert.equal(best(scores({sleep:100})),'idle')
  assert.equal(best(scores({kind:'cat',sleep:80})),'roost')
})

test('what is not there is never chosen, and a fish neither drinks nor hides from rain',()=>{
  const q=scores({hunger:100,thirst:100},{rainMmH:5,nearFoodM:null,nearWaterM:null,nearShelterM:null})
  assert.deepEqual([q.forage,q.drink,q.shelter],[0,0,0]);assert.equal(best(q),'idle')
  const fish=scores({kind:'fish',thirst:100},{rainMmH:5,windMps:12,lux:0})
  assert.deepEqual([fish.drink,fish.shelter,fish.roost],[0,0,0])
  assert.equal(read(step(undefined,one({kind:'fish'}),600).state,'fish1').thirst,0)
})

test('equal scores fall in the order shelter, roost, drink, forage, idle',()=>{
  const env={rainMmH:50,lux:0,nearShelterM:0},q=scores({},env)
  assert.equal(q.shelter,q.roost);assert.equal(choose(undefined,one({},env)),'shelter')
})

test('two needs that take turns by a hair do not make the animal turn back and forth',()=>{
  // Find the hunger at which forage and drink are level, then push it a little to both sides.
  const thirst=70,goal=scores({thirst}).drink;let low=34.1,high=100
  for(let i=0;i<50;i++){const mid=(low+high)/2;if(scores({hunger:mid}).forage<goal)low=mid;else high=mid}
  let state=saved(thirst),turns=0,was=null;const winners=new Set()
  for(let i=0;i<60;i++){
    const hunger=low+(i%2?1:-1),out=step(state,one({hunger}),dtMax),{choice,scores:q}=out.decisions[0]
    if(was&&choice!==was)turns++;was=choice;state=out.state;winners.add(best(q))
  }
  assert.ok(winners.has('forage')&&winners.has('drink'));assert.equal(turns,0)
})

test('a choice is held for a while, but not against something urgent or something gone',()=>{
  let {state}=step(saved(10),one({hunger:40}),dtMax);const held=read(state,'hen1')
  assert.equal(held.lastChoice,'forage');assert.ok(held.holdS>0)
  // Thirst is clearly ahead, yet not by enough to break the hold.
  const thirsty=saved(50,'forage',held.holdS),view=one({hunger:40});let at=0
  for(state=thirsty;at<20;at+=dtMax){const out=step(state,view,dtMax);state=out.state;if(out.decisions[0].choice==='drink')break}
  assert.equal(at+dtMax,held.holdS)
  assert.equal(choose(thirsty,one({hunger:40},{rainMmH:5})),'shelter')
  assert.equal(choose(thirsty,one({hunger:40},{nearFoodM:null})),'drink')
  assert.equal(choose(saved(10,'forage',held.holdS),one({hunger:40},{nearFoodM:null})),'idle')
})

test('thirst rises with time and heat, falls only while drinking at the water, and stays within 0 and 100',()=>{
  const after=(tempC,dt=60)=>read(step(saved(10),one({},{tempC}),dt).state,'hen1').thirst
  assert.ok(after(18)>10);assert.ok(after(35)>after(18));assert.ok(after(-20)>10)
  assert.equal(read(step(saved(99.9),one({},{nearWaterM:null}),3600).state,'hen1').thirst,100)
  assert.ok(read(step(saved(60,'drink'),one({},{nearWaterM:5}),2).state,'hen1').thirst>60,'too far away to drink')
  let state=saved(60,'drink'),low=100
  for(let i=0;i<60;i++){state=step(state,one({},{nearWaterM:.2}),dtMax).state;const t=read(state,'hen1').thirst;assert.ok(t>=0);low=Math.min(low,t)}
  assert.ok(low<=5,'one visit quenches the thirst');assert.equal(read(state,'hen1').lastChoice,'idle')
  for(const t of [-50,500]){const q=read(step(saved(t),one(),0).state,'hen1').thirst;assert.ok(q>=0&&q<=100)}
})

test('a long step gives what the same time in steps of 0.5 s gives',()=>{
  for(const [view,start,dt] of [[one({hunger:60},{nearWaterM:.2}),saved(69),40],[one(),undefined,10.25],[one({},{nearWaterM:.2,tempC:33}),saved(29),90]]){
    const long=step(start,view,dt);let state=start,out
    for(let left=dt;left>0;left-=dtMax){out=step(state,view,Math.min(left,dtMax));state=out.state}
    const a=read(long.state,'hen1'),b=read(state,'hen1')
    close(a.thirst,b.thirst);close(a.holdS,b.holdS);assert.equal(a.lastChoice,b.lastChoice);assert.equal(long.decisions[0].choice,out.decisions[0].choice)
  }
})

test('same input, same output, and nothing handed in is changed',()=>{
  const view=freeze(one({hunger:70},{rainMmH:2})),state=freeze(saved(44,'drink',1))
  assert.deepEqual(step(state,view,3),step(state,view,3))
  const code=readFileSync(new URL('../web/world/animal-ai.js',import.meta.url),'utf8')
  assert.doesNotMatch(code,/Math\.random|Date\b|performance|^import/m)
})

test('numbers that are not finite or not possible are refused',()=>{
  const bad=[NaN,Infinity,-Infinity,undefined,'5']
  for(const v of bad){
    for(const k of ['hunger','sleep','trustMax'])assert.throws(()=>step(create(),one({[k]:v}),.5),RangeError,k)
    for(const k of Object.keys(mild))assert.throws(()=>step(create(),one({},{[k]:v}),.5),RangeError,k)
    assert.throws(()=>scores({thirst:v}),RangeError);assert.throws(()=>step(create(),one(),v===undefined?null:v),RangeError)
    assert.throws(()=>step(saved(v),one(),.5),RangeError);assert.throws(()=>step({version:1,byId:{hen1:{thirst:5,lastChoice:'idle',holdS:v}}},one(),.5),RangeError)
  }
  for(const k of ['lux','rainMmH','windMps','nearFoodM','nearWaterM','nearShelterM'])assert.throws(()=>scores({},{[k]:-1}),RangeError,k)
  for(const dt of [-1,1e9])assert.throws(()=>step(create(),one(),dt),RangeError)
})

test('Leo, Nia and every other resident are left alone',()=>{
  const env=mild,who=(id,kind)=>({id,kind,hunger:90,sleep:90,trustMax:0,env})
  const people=['Leo','Nia','You','Mira'].flatMap(id=>[who(id),who(id,'person'),who(id,'human'),who(id,'hen')])
  const out=step({version:1,byId:{Leo:{thirst:90,lastChoice:'drink',holdS:0}}},{animals:[...people,who('hen1','hen'),who('__proto__','hen')]},.5)
  assert.deepEqual(out.decisions.map(d=>d.id),['hen1']);assert.deepEqual(Object.keys(out.state.byId),['hen1'])
  for(const kind of [undefined,'person','human','Leo','worm','constructor'])assert.throws(()=>scores({kind}),RangeError)
})

test('the real animals of a new world fit as they are, and keep their own record',()=>{
  const s={time:0,sky:{hour:12,rate:1},people:{},items:{}};initAnimals(s);const list=s.wildlife.list,before=JSON.stringify(list)
  const out=step(undefined,{animals:list.map(a=>({...a,trustMax:Math.max(0,...Object.values(a.trust)),env:mild}))},.5)
  assert.deepEqual(out.decisions.map(d=>d.id),list.map(a=>a.id));assert.equal(JSON.stringify(list),before)
  for(const q of Object.values(out.state.byId))assert.deepEqual(Object.keys(q),['thirst','lastChoice','holdS'])
})

test('the side state holds the animals of the view only, each once and at most 40',()=>{
  const animals=Array.from({length:60},(_,i)=>({...one().animals[0],id:'hen'+(i+1)}))
  const full=step(create(),{animals:[animals[0],...animals]},.5);assert.equal(full.decisions.length,40);assert.equal(Object.keys(full.state.byId).length,40)
  assert.deepEqual(Object.keys(step(full.state,{animals:animals.slice(0,2)},.5).state.byId),['hen1','hen2'])
})

test('save and reload, a missing state and a newer version',()=>{
  const view=one({hunger:70}),s={worldSim:{version:1,animalAi:step(saved(44,'drink',1.5),view,1).state}},again=JSON.parse(JSON.stringify(s))
  assert.deepEqual(again,s);assert.deepEqual(read(again.worldSim.animalAi,'hen1'),read(s.worldSim.animalAi,'hen1'))
  assert.deepEqual(step(again.worldSim.animalAi,view,7),step(s.worldSim.animalAi,view,7))
  assert.deepEqual(create(),{version:1,byId:{}})
  for(const none of [undefined,null])assert.deepEqual(step(none,view,.5),step(create(),view,.5))
  const newer=freeze({version:2,byId:{hen1:{thirst:5,other:true}}}),out=step(newer,view,.5)
  assert.equal(out.state,newer);assert.deepEqual(out.decisions,[]);assert.equal(read(newer,'hen1'),undefined)
  assert.equal(read(undefined,'hen1'),undefined);assert.equal(read(create(),'constructor'),undefined)
})

test('the water is within reach at 0.49 m and not at 0.51 m',()=>{
  const after=nearWaterM=>read(step(saved(60,'drink'),one({},{nearWaterM}),dtMax).state,'hen1').thirst
  assert.ok(after(.49)<60);assert.ok(after(.51)>60)
})

test('no time decides nothing: a held choice and its hold stay, and a new animal is idle',()=>{
  const state=saved(60,'forage',2),out=step(state,one({hunger:0},{rainMmH:9}),0)
  assert.deepEqual(out.state,state);assert.equal(out.decisions[0].choice,'forage')
  const first=step(undefined,one({hunger:90}),0);assert.equal(first.decisions[0].choice,'idle');assert.equal(read(first.state,'hen1').lastChoice,null)
  assert.throws(()=>step(state,one({},{tempC:NaN}),0),RangeError)
})

test('a given night goes before the light, in both directions',()=>{
  assert.equal(best(scores({hunger:80},{lux:0,night:false})),'forage');assert.equal(best(scores({hunger:80},{night:true})),'roost')
  assert.equal(best(scores({hunger:80},{lux:undefined,night:false})),'forage')
})

test('mend keeps good records, drops broken ones and leaves a newer version alone',()=>{
  const good={thirst:5,lastChoice:'idle',holdS:1},newer={version:2,byId:{}}
  assert.deepEqual(mend({version:1,byId:{hen1:good,hen2:{thirst:NaN,holdS:0},hen3:null}}),{version:1,byId:{hen1:good}})
  assert.equal(mend(newer),newer);for(const bad of [undefined,null,7,'x',[],{},{version:'2'}])assert.deepEqual(mend(bad),create())
})
