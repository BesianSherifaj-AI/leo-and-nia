import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {createLife} from '../web/life.js'
const ask={from:'Nia',pair:24,text:'Talk?',at:0}
function setup(s=createWorld(),active=false){
 const {Nia:m,Leo:l}=s.minds
 m.initiative=true
 m.pair??={id:24,goal:{kind:'talk',data:{with:'Leo'}},mate:'Leo'}
 const life=createLife(s,{ready:()=>true,brain:()=>new Promise(()=>{}),eyes:()=>null,engaged:n=>!active&&n==='Leo',changed(){},speak(){}})
 const step=t=>{s.time=t;life.step()}
 return {s,m,l,life,step}
}
test('legacy timer survives reload and frees choice',()=>{
 const a=setup();a.step(1200);assert.ok(a.m.pair)
 const b=setup(JSON.parse(JSON.stringify(a.s)));b.step(1244);assert.ok(b.m.pair)
 b.step(1245);assert.equal(b.m.pair,undefined);assert.equal(b.life.thinking('Nia'),'choose')
})
for(const kind of ['queued','pending','revisit','accepted','thinking'])test(kind,()=>{
 const {m,l,step,life}=setup(undefined,kind==='thinking')
 if(kind==='accepted'){m.pair.accepted=true;l.doing={kind:'task',mine:true}}
 else if(kind==='pending')l.pending.push({kind:'asked',data:ask,due:3000})
 else if(kind==='revisit')l.doing={kind:'task',mine:true,revisit:{kind:'asked',data:ask}}
 else l.asks.push(ask)
 step(1);step(1300)
 if(kind==='thinking')assert.equal(life.thinking('Leo'),'asked')
 assert.equal(m.pair?.id,24)
})
// Work that did not send the invitation. For the task that did, see release-r2.test.mjs.
test('preserves unrelated jobs and ignores unrelated ask',()=>{
 const {m,l,step,life}=setup()
 l.asks.push({...ask,pair:25})
 life.later('Nia',200)
 m.doing={kind:'task',mine:true,jobs:[1],fin:true,then:'finish'}
 step(1);step(50)
 assert.ok(!m.pair);assert.deepEqual(m.doing.jobs,[1]);assert.ok(m.doing.fin)
})
test('peer cancellation preserves unrelated sender jobs',()=>{
 const {m,life}=setup()
 m.doing={kind:'task',mine:true,jobs:[1],fin:true}
 life.cancel('Leo')
 assert.ok(!m.pair);assert.deepEqual(m.doing.jobs,[1]);assert.ok(m.doing.fin)
})
